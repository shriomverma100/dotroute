import React, { useCallback, useEffect, useMemo, useState } from "react";
import { AnimatePresence, MotionConfig, motion } from "motion/react";
import { api, IS_STATIC_DEMO } from "./api";
import type {
  Depot,
  PyVRPInfo,
  RunResult,
  RunSummary,
  ScenarioDetail,
  ScenarioSummary,
  SolverPreset,
  StopInput,
  ViewId,
} from "./types";
import type { AlgoLayer } from "./algorithms/pathfinding";
import { TopNav } from "./components/TopNav";
import { CommandPalette, type CommandItem } from "./components/CommandPalette";
import { ErrorBoundary } from "./components/ErrorBoundary";
import { OverviewView } from "./views/OverviewView";
import { DispatchView, type DispatchConfig } from "./views/DispatchView";
import { EngineView } from "./views/EngineView";
import { ManifestView } from "./views/ManifestView";
import { WatchtowerView } from "./views/WatchtowerView";
import { IconAlert, IconCheck, IconLoader } from "./components/Icons";
import { SHEET_EASE, VIEW_TRANSITION } from "./components/MotionPrimitives";

interface ToastMsg {
  id: number;
  text: string;
}

const DEFAULT_DEPOT: Depot = {
  id: "D-01",
  name: "Sitabuldi Fulfillment Hub",
  zone: "Central Core",
  lat: 21.1458,
  lng: 79.0882,
  tw_early_min: 480,
  tw_late_min: 1140,
};

function DotrouteApp() {
  const [activeView, setActiveView] = useState<ViewId>("overview");
  const [pyvrpInfo, setPyvrpInfo] = useState<PyVRPInfo | null>(null);
  const [scenarios, setScenarios] = useState<ScenarioSummary[]>([]);
  const [presets, setPresets] = useState<SolverPreset[]>([]);
  const [activeScenario, setActiveScenario] = useState<ScenarioDetail | null>(null);

  // Full editable Start Hub, optional End Hub (open A→B route), and Stops
  const [startDepot, setStartDepot] = useState<Depot>(DEFAULT_DEPOT);
  const [endDepot, setEndDepot] = useState<Depot | null>(null);
  const [editableStops, setEditableStops] = useState<StopInput[]>([]);
  const [pendingStops, setPendingStops] = useState<StopInput[]>([]);
  const [stopsDirty, setStopsDirty] = useState(false);

  const [mapMode, setMapMode] = useState<"3d" | "geo">("3d");
  const [algoLayer, setAlgoLayer] = useState<AlgoLayer>("all");
  const [paletteOpen, setPaletteOpen] = useState(false);
  const [toasts, setToasts] = useState<ToastMsg[]>([]);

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

  const notify = useCallback((text: string) => {
    const id = Date.now() + Math.floor(Math.random() * 1000);
    setToasts((prev) => [...prev.slice(-2), { id, text }]);
    setTimeout(() => {
      setToasts((prev) => prev.filter((t) => t.id !== id));
    }, 3200);
  }, []);

  // Global Ctrl+K / Cmd+K listener for Command Palette
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === "k") {
        e.preventDefault();
        setPaletteOpen((v) => !v);
      }
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, []);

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
        setStartDepot(detail.depots[0] ?? DEFAULT_DEPOT);
        setEndDepot(null);
        setEditableStops(detail.stops);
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
      setStartDepot(detail.depots[0] ?? DEFAULT_DEPOT);
      setEndDepot(null);
      setEditableStops(detail.stops);
      setPendingStops([]);
      setStopsDirty(false);
      setConfig((prev) => ({
        ...prev,
        scenarioId: detail.id,
        weather: detail.default_weather,
        departureMinute: detail.default_departure_min,
        vehicleCountOverride: null,
      }));
      notify(`Loaded scenario: ${detail.name}`);
    } catch (err) {
      setErrorMsg(err instanceof Error ? err.message : "Failed to load scenario");
    }
  }, [notify]);

  const handleUpdateStop = useCallback((stopId: string, patch: Partial<StopInput>) => {
    setStopsDirty(true);
    setEditableStops((prev) => prev.map((s) => (s.id === stopId ? { ...s, ...patch } : s)));
    setPendingStops((prev) => prev.map((s) => (s.id === stopId ? { ...s, ...patch } : s)));
  }, []);

  const handleDeleteStop = useCallback(
    (stopId: string) => {
      setStopsDirty(true);
      setEditableStops((prev) => prev.filter((s) => s.id !== stopId));
      setPendingStops((prev) => prev.filter((s) => s.id !== stopId));
      notify(`Removed stop ${stopId}`);
    },
    [notify]
  );

  const handleResetLocations = useCallback(() => {
    if (!activeScenario) return;
    setStartDepot(activeScenario.depots[0] ?? DEFAULT_DEPOT);
    setEndDepot(null);
    setEditableStops(activeScenario.stops);
    setPendingStops([]);
    setStopsDirty(false);
    notify("Reset Start, End, and all stops to scenario defaults");
  }, [activeScenario, notify]);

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
        let startOverride: Depot | null = startDepot;
        if (overridePatch?.scenarioId && overridePatch.scenarioId !== activeScenario?.id) {
          const fresh = await api.getScenario(overridePatch.scenarioId);
          setActiveScenario(fresh);
          setStartDepot(fresh.depots[0] ?? DEFAULT_DEPOT);
          setEndDepot(null);
          setEditableStops(fresh.stops);
          setPendingStops([]);
          startOverride = fresh.depots[0] ?? null;
          baseStops = extraStops?.length ? [...fresh.stops, ...extraStops] : null;
        } else {
          const additions = [...pendingStops, ...(extraStops ?? [])];
          if (stopsDirty || additions.length > 0) {
            baseStops = [...editableStops, ...additions];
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
          start_depot_override: startOverride,
          end_depot_override: endDepot,
        });
        setRun(result);
        refreshHistory();
        notify(
          `Optimized ${result.kpis.stops_served} stops · ${result.kpis.total_distance_km} km (${result.comparison.distance_saved_pct.toFixed(1)}% saved)`
        );
      } catch (err) {
        setErrorMsg(err instanceof Error ? err.message : "Optimization failed");
      } finally {
        setSolving(false);
      }
    },
    [activeScenario, config, editableStops, endDepot, notify, pendingStops, refreshHistory, startDepot, stopsDirty]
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
        notify(delivered ? `Confirmed delivery ${stopId}` : `Reverted ${stopId} to pending`);
      } catch (err) {
        setErrorMsg(err instanceof Error ? err.message : "Could not update delivery status");
      }
    },
    [notify, run]
  );

  const handleLoadRun = useCallback(
    async (runId: string) => {
      try {
        const data = await api.getRun(runId);
        setRun(data);
        notify(`Loaded run ${data.run_id}`);
      } catch (err) {
        setErrorMsg(err instanceof Error ? err.message : "Failed to load historical run");
      }
    },
    [notify]
  );

  const commandItems = useMemo<CommandItem[]>(() => {
    const items: CommandItem[] = [
      { id: "v-explore", group: "Navigate", label: "Go to Explore Overview", hint: "View", run: () => setActiveView("overview") },
      { id: "v-dispatch", group: "Navigate", label: "Go to Dispatch Workspace", hint: "View", run: () => setActiveView("dispatch") },
      { id: "v-engine", group: "Navigate", label: "Go to Engine & AI Lab", hint: "View", run: () => setActiveView("engine") },
      { id: "v-manifest", group: "Navigate", label: "Go to Driver Manifest", hint: "View", run: () => setActiveView("manifest") },
      { id: "v-watchtower", group: "Navigate", label: "Go to Watchtower Analytics", hint: "View", run: () => setActiveView("watchtower") },
      { id: "m-3d", group: "Map Engine", label: "Switch to 3D Spatial Engine", hint: "3D", run: () => { setActiveView("dispatch"); setMapMode("3d"); } },
      { id: "m-geo", group: "Map Engine", label: "Switch to Real Street Map (Leaflet + Google Maps)", hint: "Geo", run: () => { setActiveView("dispatch"); setMapMode("geo"); } },
      { id: "a-solve", group: "Solver", label: "Run Optimization Now", hint: "PyVRP", run: () => { setActiveView("dispatch"); handleSolve(); } },
      ...(
        [
          ["all", "All Layers (3D Combined)"],
          ["ils", "PyVRP 0.14.1 ILS (Granular)"],
          ["bi_astar", "Bidirectional A* (Dual Beam)"],
          ["astar", "A* Heuristic Search"],
          ["dijkstra", "Dijkstra Uniform-Cost Wave"],
          ["best_first", "Greedy Best-First Search"],
          ["bfs", "BFS Level-Order Search"],
          ["dfs", "DFS Backtracking Search"],
          ["floyd", "Floyd-Warshall All-Pairs Matrix"],
          ["greedy", "Greedy NN VRP Baseline"],
        ] as [AlgoLayer, string][]
      ).map(([id, label]) => ({
        id: `alg-${id}`,
        group: "Algorithm Visualizer",
        label,
        hint: "3D",
        run: () => { setActiveView("dispatch"); setMapMode("3d"); setAlgoLayer(id); notify(`Active 3D layer: ${label}`); },
      })),
      ...scenarios.map((s) => ({
        id: `sc-${s.id}`,
        group: "Scenario",
        label: `Load ${s.name}`,
        hint: s.city,
        run: () => { handleSelectScenario(s.id); setActiveView("dispatch"); },
      })),
    ];
    return items;
  }, [handleSelectScenario, handleSolve, notify, scenarios]);

  return (
    <ErrorBoundary>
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
            onOpenPalette={() => setPaletteOpen(true)}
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
                      startDepot={startDepot}
                      endDepot={endDepot}
                      editableStops={editableStops}
                      onChangeStart={(d) => setStartDepot(d)}
                      onChangeEnd={(d) => setEndDepot(d)}
                      onUpdateStop={handleUpdateStop}
                      onDeleteStop={handleDeleteStop}
                      onResetLocations={handleResetLocations}
                      pendingStops={pendingStops}
                      onAddStop={(st) => {
                        setStopsDirty(true);
                        setPendingStops((prev) => [...prev, st]);
                      }}
                      onClearPending={() => setPendingStops([])}
                      onImportCsvStops={(stops) => {
                        setStopsDirty(true);
                        setEditableStops(stops);
                        setPendingStops([]);
                        notify(`Imported ${stops.length} stops from CSV`);
                      }}
                      mapMode={mapMode}
                      onChangeMapMode={setMapMode}
                      algoLayer={algoLayer}
                      onChangeAlgoLayer={setAlgoLayer}
                      run={run}
                      solving={solving}
                      onSolve={(patch, extra) => handleSolve(patch, extra)}
                      onNotify={notify}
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
                Powered by PyVRP {pyvrpInfo?.installed_version ?? "0.14.1"} (MIT) · Press Ctrl+K for commands
                {IS_STATIC_DEMO ? " · GitHub Pages static snapshot" : " · Live local solver"}
              </div>
            </div>
          </footer>

          {/* Ctrl+K Command Palette */}
          <CommandPalette open={paletteOpen} onClose={() => setPaletteOpen(false)} items={commandItems} />

          {/* Animated Hardware Toast Stack */}
          <div className="no-print fixed bottom-5 right-5 z-[60] flex flex-col gap-2 pointer-events-none">
            <AnimatePresence>
              {toasts.map((t) => (
                <motion.div
                  key={t.id}
                  initial={{ opacity: 0, y: 12, scale: 0.96 }}
                  animate={{ opacity: 1, y: 0, scale: 1 }}
                  exit={{ opacity: 0, y: 8, scale: 0.95 }}
                  transition={{ duration: 0.2, ease: SHEET_EASE }}
                  className="flex items-center gap-2.5 rounded-full border border-[#32322E] bg-[#181817]/95 px-4 py-2 text-[12px] font-medium text-[#F8F8F5] shadow-2xl"
                >
                  <span className="flex h-4 w-4 items-center justify-center rounded-full bg-[#E7F72E] text-[#141413]">
                    <IconCheck size={10} />
                  </span>
                  <span>{t.text}</span>
                </motion.div>
              ))}
            </AnimatePresence>
          </div>
        </div>
      </MotionConfig>
    </ErrorBoundary>
  );
}

export function App() {
  return <DotrouteApp />;
}

export default App;
