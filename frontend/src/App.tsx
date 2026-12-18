import React, { useCallback, useEffect, useState } from "react";
import { AnimatePresence, MotionConfig, motion } from "motion/react";
import { api, IS_STATIC_DEMO } from "./api";
import type {
  PyVRPInfo,
  RunResult,
  RunSummary,
  ScenarioDetail,
  ScenarioSummary,
  SolverPreset,
  StopInput,
  ViewId,
} from "./types";
import { TopNav } from "./components/TopNav";
import { OverviewView } from "./views/OverviewView";
import { DispatchView, type DispatchConfig } from "./views/DispatchView";
import { EngineView } from "./views/EngineView";
import { ManifestView } from "./views/ManifestView";
import { WatchtowerView } from "./views/WatchtowerView";
import { IconAlert, IconLoader } from "./components/Icons";
import { VIEW_TRANSITION } from "./components/MotionPrimitives";

export function App() {
  const [activeView, setActiveView] = useState<ViewId>("overview");
  const [pyvrpInfo, setPyvrpInfo] = useState<PyVRPInfo | null>(null);
  const [scenarios, setScenarios] = useState<ScenarioSummary[]>([]);
  const [presets, setPresets] = useState<SolverPreset[]>([]);
  const [activeScenario, setActiveScenario] = useState<ScenarioDetail | null>(null);
  const [pendingStops, setPendingStops] = useState<StopInput[]>([]);
  const [importedStops, setImportedStops] = useState<StopInput[] | null>(null);
  const [run, setRun] = useState<RunResult | null>(null);
  const [history, setHistory] = useState<RunSummary[]>([]);
  const [booting, setBooting] = useState(true);
  const [solving, setSolving] = useState(false);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);

  const [config, setConfig] = useState<DispatchConfig>({
    scenarioId: "nagpur-hub",
    presetId: "balanced",
    weather: "clear",
    departureMinute: 510,
    aiTraffic: true,
    aiDwell: true,
    enforceTw: true,
    enforceCapacity: true,
    allowOptionalDrop: true,
    vehicleCountOverride: null,
    preferEv: false,
    seed: 42,
  });

  const refreshHistory = useCallback(() => {
    api.listRuns().then((r) => setHistory(r.runs)).catch(() => {});
  }, []);

  useEffect(() => {
    let alive = true;
    async function bootstrap() {
      try {
        const [health, scenList, latest, runsRes] = await Promise.all([
          api.health(),
          api.listScenarios(),
          api.latestRun(),
          api.listRuns(),
        ]);
        if (!alive) return;
        setPyvrpInfo(health.pyvrp);
        setScenarios(scenList.scenarios);
        setPresets(scenList.presets);
        setRun(latest);
        setHistory(runsRes.runs);

        const detail = await api.getScenario(latest.scenario_id || "nagpur-hub");
        if (!alive) return;
        setActiveScenario(detail);
        setConfig((prev) => ({
          ...prev,
          scenarioId: detail.id,
          weather: latest.config.weather,
          departureMinute: latest.config.departure_minute,
          presetId: latest.config.preset_id,
          aiTraffic: latest.config.ai_traffic,
          aiDwell: latest.config.ai_dwell,
          enforceTw: latest.config.enforce_tw,
          enforceCapacity: latest.config.enforce_capacity,
          allowOptionalDrop: latest.config.allow_optional_drop,
          vehicleCountOverride: latest.config.vehicle_count_override,
          preferEv: latest.config.prefer_ev,
          seed: latest.config.seed,
        }));
      } catch (err) {
        if (alive) {
          setErrorMsg(
            err instanceof Error
              ? `Backend unreachable: ${err.message}. Start FastAPI on port 8000.`
              : "Failed to connect to dotroute backend."
          );
        }
      } finally {
        if (alive) setBooting(false);
      }
    }
    bootstrap();
    return () => {
      alive = false;
    };
  }, []);

  const handleSelectScenario = useCallback(async (scenarioId: string) => {
    try {
      setErrorMsg(null);
      const detail = await api.getScenario(scenarioId);
      setActiveScenario(detail);
      setPendingStops([]);
      setImportedStops(null);
      setConfig((prev) => ({
        ...prev,
        scenarioId: detail.id,
        weather: detail.default_weather,
        departureMinute: detail.default_departure_min,
        vehicleCountOverride: null,
      }));
    } catch (err) {
      setErrorMsg(err instanceof Error ? err.message : "Failed to load scenario");
    }
  }, []);

  const handleSolve = useCallback(
    async (
      overridePatch?: Partial<DispatchConfig>,
      extraStops?: StopInput[],
      advanced?: { runtime: number; nbGranular: number; penaltyInc: number }
    ) => {
      setSolving(true);
      setErrorMsg(null);
      try {
        const merged = { ...config, ...(overridePatch ?? {}) };
        let baseStops: StopInput[] | null = null;
        if (overridePatch?.scenarioId && overridePatch.scenarioId !== activeScenario?.id) {
          const fresh = await api.getScenario(overridePatch.scenarioId);
          setActiveScenario(fresh);
          baseStops = extraStops?.length ? [...fresh.stops, ...extraStops] : null;
        } else {
          const currentBase = importedStops ?? activeScenario?.stops ?? [];
          const additions = [...pendingStops, ...(extraStops ?? [])];
          if (importedStops !== null || additions.length > 0) {
            baseStops = [...currentBase, ...additions];
          }
        }

        const result = await api.solve({
          scenario_id: merged.scenarioId,
          preset_id: merged.presetId,
          weather: merged.weather,
          departure_minute: merged.departureMinute,
          ai_traffic: merged.aiTraffic,
          ai_dwell: merged.aiDwell,
          enforce_tw: merged.enforceTw,
          enforce_capacity: merged.enforceCapacity,
          allow_optional_drop: merged.allowOptionalDrop,
          vehicle_count_override: merged.vehicleCountOverride,
          prefer_ev: merged.preferEv,
          seed: merged.seed,
          max_runtime_override: advanced?.runtime ?? null,
          nb_granular_override: advanced?.nbGranular ?? null,
          penalty_increase_override: advanced?.penaltyInc ?? null,
          custom_stops: baseStops,
        });
        setRun(result);
        refreshHistory();
      } catch (err) {
        setErrorMsg(err instanceof Error ? err.message : "Optimization failed");
      } finally {
        setSolving(false);
      }
    },
    [activeScenario, config, importedStops, pendingStops, refreshHistory]
  );

  const handleToggleDelivery = useCallback(
    async (stopId: string, delivered: boolean, proofHash: string) => {
      if (!run) return;
      try {
        const updated = await api.toggleDelivery(run.run_id, stopId, delivered, proofHash);
        setRun((prev) =>
          prev
            ? {
                ...prev,
                deliveries: {
                  ...prev.deliveries,
                  [stopId]: {
                    delivered: updated.delivered,
                    delivered_at: updated.delivered_at,
                    proof_hash: updated.proof_hash,
                  },
                },
              }
            : prev
        );
      } catch (err) {
        setErrorMsg(err instanceof Error ? err.message : "Could not update delivery status");
      }
    },
    [run]
  );

  const handleLoadRun = useCallback(async (runId: string) => {
    try {
      const data = await api.getRun(runId);
      setRun(data);
    } catch (err) {
      setErrorMsg(err instanceof Error ? err.message : "Failed to load historical run");
    }
  }, []);

  return (
    <MotionConfig reducedMotion="user">
      <div className="min-h-screen bg-[#EFEFEA] text-[#141413]">
        <TopNav
          activeView={activeView}
          onChangeView={setActiveView}
          scenarioName={activeScenario?.name ?? run?.scenario_name ?? "Nagpur Central Hub"}
          runId={run?.run_id}
          solving={solving}
          onQuickSolve={() => {
            handleSolve();
            if (activeView === "overview") setActiveView("dispatch");
          }}
          pyvrpVersion={pyvrpInfo?.installed_version ?? "0.14"}
        />

        <main className="mx-auto w-full max-w-[1440px] px-5 sm:px-8">
          <AnimatePresence>
            {errorMsg && (
              <motion.div
                initial={{ opacity: 0, y: -10, scale: 0.98 }}
                animate={{ opacity: 1, y: 0, scale: 1 }}
                exit={{ opacity: 0, y: -8, scale: 0.98 }}
                className="mt-4 flex items-center justify-between gap-3 rounded-2xl border border-[#F0B7B9] bg-[#FBE8E9] px-4 py-3 text-[13px] text-[#9A1118]"
              >
                <div className="flex items-center gap-2">
                  <IconAlert size={15} />
                  <span>{errorMsg}</span>
                </div>
                <button
                  type="button"
                  onClick={() => setErrorMsg(null)}
                  className="font-mono-num text-[11px] font-semibold underline cursor-pointer"
                >
                  dismiss
                </button>
              </motion.div>
            )}
          </AnimatePresence>

          {booting ? (
            <div className="flex h-[60vh] flex-col items-center justify-center gap-3">
              <IconLoader size={26} />
              <div className="font-mono-num text-[12px] uppercase tracking-[0.14em] text-[#6E6E67]">
                Initializing PyVRP engine & ML dwell model…
              </div>
            </div>
          ) : (
            <AnimatePresence mode="wait">
              {activeView === "overview" && (
                <motion.div key="overview" {...VIEW_TRANSITION}>
                  <OverviewView
                    run={run}
                    pyvrpInfo={pyvrpInfo}
                    onNavigate={setActiveView}
                    onRunDemo={() => handleSolve()}
                    solving={solving}
                  />
                </motion.div>
              )}
              {activeView === "dispatch" && (
                <motion.div key="dispatch" {...VIEW_TRANSITION}>
                  <DispatchView
                    scenarios={scenarios}
                    presets={presets}
                    activeScenario={activeScenario}
                    config={config}
                    onChangeConfig={(patch) => setConfig((prev) => ({ ...prev, ...patch }))}
                    onSelectScenario={handleSelectScenario}
                    pendingStops={pendingStops}
                    onAddStop={(st) => setPendingStops((prev) => [...prev, st])}
                    onClearPending={() => setPendingStops([])}
                    onImportCsvStops={(stops) => {
                      setImportedStops(stops);
                      setPendingStops([]);
                    }}
                    run={run}
                    solving={solving}
                    onSolve={(patch, extra) => handleSolve(patch, extra)}
                  />
                </motion.div>
              )}
              {activeView === "engine" && (
                <motion.div key="engine" {...VIEW_TRANSITION}>
                  <EngineView
                    run={run}
                    pyvrpInfo={pyvrpInfo}
                    onRunCustomParams={(adv) => handleSolve(undefined, undefined, adv)}
                    solving={solving}
                  />
                </motion.div>
              )}
              {activeView === "manifest" && (
                <motion.div key="manifest" {...VIEW_TRANSITION}>
                  <ManifestView run={run} onToggleDelivery={handleToggleDelivery} />
                </motion.div>
              )}
              {activeView === "watchtower" && (
                <motion.div key="watchtower" {...VIEW_TRANSITION}>
                  <WatchtowerView run={run} history={history} onLoadRun={handleLoadRun} />
                </motion.div>
              )}
            </AnimatePresence>
          )}
        </main>

        <footer className="no-print border-t border-[#DADAD2] mt-6">
          <div className="mx-auto flex w-full max-w-[1440px] flex-wrap items-center justify-between gap-3 px-6 sm:px-8 py-5 font-mono-num text-[11px] text-[#6E6E67]">
            <div className="flex items-center gap-2">
              <span className="h-1.5 w-1.5 rounded-full bg-[#181817]" />
              <span className="font-semibold text-[#141413]">dotroute</span>
              <span>· AI-Based Last-Mile Delivery Optimization</span>
            </div>
            <div>
              Powered by PyVRP {pyvrpInfo?.installed_version ?? "0.14.1"} (MIT) · Ridge Dwell Predictor
              {IS_STATIC_DEMO ? " · GitHub Pages static snapshot mode" : " · Live local solver"}
            </div>
          </div>
        </footer>
      </div>
    </MotionConfig>
  );
}

export default App;
