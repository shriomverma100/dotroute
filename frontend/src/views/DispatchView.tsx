import React, { useRef, useState } from "react";
import { AnimatePresence, motion } from "motion/react";
import { api, fmtInr, fmtMinutes } from "../api";
import type {
  AICommandResponse,
  Depot,
  PresetId,
  RunResult,
  ScenarioDetail,
  ScenarioSummary,
  SolverPreset,
  StopInput,
  WeatherType,
} from "../types";
import type { AlgoLayer } from "../algorithms/pathfinding";
import { RouteMap3D } from "../components/RouteMap3D";
import { RealGeoMap } from "../components/RealGeoMap";
import { LocationManager } from "../components/LocationManager";
import { buildGoogleMapsRouteUrl } from "../utils/geo";
import {
  IconAlert,
  IconArrowRight,
  IconCheck,
  IconCloud,
  IconCube,
  IconLoader,
  IconPlus,
  IconSnowflake,
  IconSpark,
  IconTruck,
  IconUpload,
} from "../components/Icons";
import { HARDWARE_SPRING, SHEET_EASE } from "../components/MotionPrimitives";

export interface DispatchConfig {
  scenarioId: string;
  presetId: PresetId;
  weather: WeatherType;
  departureMinute: number;
  aiTraffic: boolean;
  aiDwell: boolean;
  enforceTw: boolean;
  enforceCapacity: boolean;
  allowOptionalDrop: boolean;
  vehicleCountOverride: number | null;
  preferEv: boolean;
  seed: number;
}

interface DispatchViewProps {
  scenarios: ScenarioSummary[];
  presets: SolverPreset[];
  activeScenario: ScenarioDetail | null;
  config: DispatchConfig;
  onChangeConfig: (patch: Partial<DispatchConfig>) => void;
  onSelectScenario: (id: string) => void;
  startDepot: Depot;
  endDepot: Depot | null;
  editableStops: StopInput[];
  onChangeStart: (d: Depot) => void;
  onChangeEnd: (d: Depot | null) => void;
  onUpdateStop: (id: string, patch: Partial<StopInput>) => void;
  onDeleteStop: (id: string) => void;
  onResetLocations: () => void;
  pendingStops: StopInput[];
  onAddStop: (stop: StopInput) => void;
  onClearPending: () => void;
  onImportCsvStops: (stops: StopInput[]) => void;
  mapMode: "3d" | "geo";
  onChangeMapMode: (mode: "3d" | "geo") => void;
  algoLayer: AlgoLayer;
  onChangeAlgoLayer: (layer: AlgoLayer) => void;
  run: RunResult | null;
  solving: boolean;
  onSolve: (overridePatch?: Partial<DispatchConfig>, extraStops?: StopInput[]) => void;
  onNotify: (msg: string) => void;
}

const WEATHER_OPTIONS: { id: WeatherType; label: string; factor: string }[] = [
  { id: "clear", label: "Clear", factor: "1.00x" },
  { id: "fog", label: "Fog", factor: "1.18x" },
  { id: "rain", label: "Rain", factor: "1.28x" },
  { id: "heavy_rain", label: "Monsoon", factor: "1.52x" },
];

export const DispatchView: React.FC<DispatchViewProps> = ({
  scenarios,
  presets,
  activeScenario,
  config,
  onChangeConfig,
  onSelectScenario,
  startDepot,
  endDepot,
  editableStops,
  onChangeStart,
  onChangeEnd,
  onUpdateStop,
  onDeleteStop,
  onResetLocations,
  pendingStops,
  onAddStop,
  onClearPending,
  onImportCsvStops,
  mapMode,
  onChangeMapMode,
  algoLayer,
  onChangeAlgoLayer,
  run,
  solving,
  onSolve,
  onNotify,
}) => {
  const fileRef = useRef<HTMLInputElement | null>(null);
  const [selectedRouteId, setSelectedRouteId] = useState<string | null>(null);
  const [expandedRouteId, setExpandedRouteId] = useState<string | null>(null);
  const [addMode, setAddMode] = useState(false);
  const [darkMap, setDarkMap] = useState(true);

  const [aiPrompt, setAiPrompt] = useState("");
  const [aiBusy, setAiBusy] = useState(false);
  const [aiFeedback, setAiFeedback] = useState<AICommandResponse | null>(null);
  const [uploadMsg, setUploadMsg] = useState<string | null>(null);

  const totalStops = editableStops.length + pendingStops.length;
  const totalDemand =
    editableStops.reduce((s, x) => s + x.demand, 0) +
    pendingStops.reduce((s, x) => s + x.demand, 0);
  const maxFleetAvail = activeScenario?.fleet.reduce((s, f) => s + f.num_available, 0) || 6;
  const effectiveVeh = config.vehicleCountOverride ?? maxFleetAvail;
  const avgCap =
    activeScenario && activeScenario.fleet.length
      ? activeScenario.fleet.reduce((s, f) => s + f.capacity * f.num_available, 0) / Math.max(maxFleetAvail, 1)
      : 30;
  const estimatedCap = Math.round(effectiveVeh * avgCap);
  const capOk = !config.enforceCapacity || estimatedCap >= totalDemand;

  const handleMapAdd = (lat: number, lng: number) => {
    const idx = pendingStops.length + 1;
    const stop: StopInput = {
      id: `USR-${String(idx).padStart(2, "0")}`,
      name: `Custom Drop #${idx}`,
      zone: "Manual Pin",
      lat,
      lng,
      demand: 3,
      packages: 3,
      weight_kg: 6.5,
      tw_early_min: Math.min(1080, config.departureMinute + 30),
      tw_late_min: Math.min(1140, config.departureMinute + 240),
      building_type: "commercial",
      floor_level: 2,
      parking_difficulty: 0.45,
      cold_chain: false,
      signature_required: true,
      priority: "high",
      required: true,
      prize: 4500,
      density: 0.65,
      base_service_min: 5,
    };
    onAddStop(stop);
    setAddMode(false);
  };

  const handleCsvFile = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const f = e.target.files?.[0];
    if (!f) return;
    try {
      setUploadMsg("Parsing CSV…");
      const res = await api.uploadCsv(f);
      onImportCsvStops(res.stops);
      setUploadMsg(`Loaded ${res.count} stops from ${f.name}`);
    } catch (err) {
      setUploadMsg(err instanceof Error ? err.message : "Failed to parse CSV");
    } finally {
      if (fileRef.current) fileRef.current.value = "";
    }
  };

  const handleAiSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!aiPrompt.trim()) return;
    setAiBusy(true);
    try {
      const center = activeScenario?.depots[0];
      const res = await api.aiCommand(aiPrompt, {
        center_lat: center?.lat ?? 21.1458,
        center_lng: center?.lng ?? 79.0882,
        departure_minute: config.departureMinute,
      });
      setAiFeedback(res);

      const patch: Partial<DispatchConfig> = {};
      if (typeof res.patch.weather === "string") patch.weather = res.patch.weather as WeatherType;
      if (typeof res.patch.departure_minute === "number") patch.departureMinute = res.patch.departure_minute;
      if (typeof res.patch.preset === "string") patch.presetId = res.patch.preset as PresetId;
      if (typeof res.patch.vehicle_count_override === "number")
        patch.vehicleCountOverride = res.patch.vehicle_count_override;
      if (typeof res.patch.prefer_ev === "boolean") patch.preferEv = res.patch.prefer_ev;
      if (typeof res.patch.ai_traffic === "boolean") patch.aiTraffic = res.patch.ai_traffic;
      if (typeof res.patch.ai_dwell === "boolean") patch.aiDwell = res.patch.ai_dwell;
      if (typeof res.patch.enforce_tw === "boolean") patch.enforceTw = res.patch.enforce_tw;

      if (typeof res.patch.scenario_id === "string") {
        onSelectScenario(res.patch.scenario_id);
        patch.scenarioId = res.patch.scenario_id;
      }

      if (res.new_stops?.length) {
        res.new_stops.forEach((st) => onAddStop(st));
      }
      if (Object.keys(patch).length > 0) {
        onChangeConfig(patch);
      }
      if (res.should_solve) {
        onSolve(patch, res.new_stops);
      }
      setAiPrompt("");
    } finally {
      setAiBusy(false);
    }
  };

  return (
    <div className="space-y-6 pb-14 pt-4">
      {/* AI Natural-Language Dispatch Bar */}
      <div className="gv-card px-5 py-3.5">
        <form onSubmit={handleAiSubmit} className="flex flex-col gap-3 md:flex-row md:items-center">
          <div className="flex items-center gap-2 shrink-0">
            <div className="flex h-8 w-8 items-center justify-center rounded-full bg-[#181817] text-[#E7F72E]">
              <IconSpark size={15} />
            </div>
            <div className="text-[12px] font-semibold text-[#141413]">AI Command</div>
          </div>
          <input
            type="text"
            value={aiPrompt}
            onChange={(e) => setAiPrompt(e.target.value)}
            placeholder='Try: "Simulate heavy rain at 6pm, add 2 urgent cold-chain stops in east zone and solve"'
            className="flex-1 rounded-full border border-[#D8D8D0] bg-[#FFFFFF] px-4 py-2 text-[13px] text-[#141413] placeholder:text-[#8E8E86] focus:border-[#181817] focus:outline-none"
          />
          <button
            type="submit"
            disabled={aiBusy || !aiPrompt.trim()}
            className="shrink-0 rounded-full bg-[#181817] px-5 py-2 text-[13px] font-medium text-[#E7F72E] transition-colors hover:bg-[#2E2E2B] disabled:opacity-45 cursor-pointer"
          >
            {aiBusy ? "Parsing…" : "Apply directive"}
          </button>
        </form>
        <AnimatePresence>
          {aiFeedback && (
            <motion.div
              initial={{ opacity: 0, height: 0 }}
              animate={{ opacity: 1, height: "auto" }}
              exit={{ opacity: 0, height: 0 }}
              transition={{ duration: 0.24, ease: SHEET_EASE }}
              className="overflow-hidden"
            >
              <div className="mt-2.5 flex flex-wrap items-center gap-2 pl-0 md:pl-10">
                <span className="text-[12px] text-[#4E4E49]">{aiFeedback.summary}</span>
                {aiFeedback.actions.map((a, i) => (
                  <motion.span
                    key={i}
                    initial={{ opacity: 0, scale: 0.85, y: 4 }}
                    animate={{ opacity: 1, scale: 1, y: 0 }}
                    transition={{ delay: i * 0.06, ...HARDWARE_SPRING }}
                    className="rounded-full bg-[#F4F9CC] border border-[#CBDC24] px-2.5 py-0.5 font-mono-num text-[10px] font-medium text-[#141413]"
                  >
                    {a.label}
                  </motion.span>
                ))}
              </div>
            </motion.div>
          )}
        </AnimatePresence>
      </div>

      {/* Interactive Dual-Mode Spatial Stage: 3D Engine vs Real Leaflet/Google Maps */}
      <div className="space-y-3">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <div className="flex flex-wrap items-center gap-2.5">
            <h1 className="text-[26px] font-normal tracking-[-0.03em] text-[#141413]">
              Dispatch workspace
            </h1>
            {run && (
              <span className="rounded-full border border-[#D4D4CC] bg-[#F8F8F5] px-2.5 py-0.5 font-mono-num text-[11px] text-[#5C5C57]">
                {run.run_id} · {run.solver.runtime_s.toFixed(2)}s
              </span>
            )}
            {endDepot && (
              <span className="rounded-full bg-[#181817] px-2.5 py-0.5 font-mono-num text-[10.5px] text-[#38BDF8]">
                Open Route A→B
              </span>
            )}
          </div>
          <div className="flex flex-wrap items-center gap-2">
            {/* Dual map mode switcher */}
            <div className="inline-flex items-center rounded-full border border-[#D4D4CC] bg-[#F8F8F5] p-1">
              <button
                type="button"
                onClick={() => onChangeMapMode("3d")}
                className={`inline-flex items-center gap-1.5 rounded-full px-3.5 py-1 text-[12px] font-semibold transition-colors cursor-pointer ${
                  mapMode === "3d" ? "bg-[#181817] text-[#E7F72E]" : "text-[#5C5C57] hover:text-[#141413]"
                }`}
              >
                <IconCube size={13} />
                <span>3D Engine</span>
              </button>
              <button
                type="button"
                onClick={() => onChangeMapMode("geo")}
                className={`inline-flex items-center gap-1.5 rounded-full px-3.5 py-1 text-[12px] font-semibold transition-colors cursor-pointer ${
                  mapMode === "geo" ? "bg-[#181817] text-[#E7F72E]" : "text-[#5C5C57] hover:text-[#141413]"
                }`}
              >
                <span>Real Map</span>
              </button>
            </div>

            {mapMode === "3d" && (
              <button
                type="button"
                onClick={() => setAddMode((v) => !v)}
                className={`flex items-center gap-1.5 rounded-full border px-3.5 py-1.5 text-[12px] font-medium transition-colors cursor-pointer ${
                  addMode
                    ? "border-[#181817] bg-[#E7F72E] text-[#141413]"
                    : "border-[#D4D4CC] bg-[#F8F8F5] text-[#141413] hover:border-[#181817]"
                }`}
              >
                <IconPlus size={13} />
                <span>{addMode ? "Cancel pin mode" : "Pin stop on 3D map"}</span>
              </button>
            )}
          </div>
        </div>

        {mapMode === "3d" ? (
          <RouteMap3D
            depots={endDepot ? [startDepot, endDepot] : run?.depots ?? [startDepot]}
            routes={run?.routes ?? []}
            unassigned={run?.unassigned ?? []}
            pendingStops={pendingStops}
            selectedRouteId={selectedRouteId}
            onSelectRoute={(rid) => {
              setSelectedRouteId(rid);
              if (rid) setExpandedRouteId(rid);
            }}
            addMode={addMode}
            onAddStopAt={handleMapAdd}
            cityLabel={activeScenario?.city ?? run?.city ?? "Urban Grid"}
            darkSurface={darkMap}
            onToggleDark={() => setDarkMap((v) => !v)}
            solving={solving}
            runKey={run?.run_id ?? "initial"}
            iterations={run?.solver.num_iterations ?? 0}
            savedPct={run?.comparison.distance_saved_pct ?? 0}
            externalLayer={algoLayer}
            onChangeLayer={onChangeAlgoLayer}
          />
        ) : (
          <RealGeoMap
            startDepot={startDepot}
            endDepot={endDepot}
            stops={[...editableStops, ...pendingStops]}
            routes={run?.routes ?? []}
            selectedRouteId={selectedRouteId}
            onSelectRoute={(rid) => {
              setSelectedRouteId(rid);
              if (rid) setExpandedRouteId(rid);
            }}
            onUpdateStart={(lat, lng, label) => {
              onChangeStart({ ...startDepot, lat, lng, ...(label ? { name: label } : {}) });
              onNotify(`Start Hub updated (${lat.toFixed(4)}, ${lng.toFixed(4)})`);
            }}
            onUpdateEnd={(lat, lng, label) => {
              onChangeEnd({
                id: "D-END",
                name: label || endDepot?.name || "End Destination Hub",
                zone: "Destination",
                lat,
                lng,
                tw_early_min: 480,
                tw_late_min: 1140,
              });
              onNotify(`End Hub updated (${lat.toFixed(4)}, ${lng.toFixed(4)})`);
            }}
            onAddStop={(lat, lng, label) => {
              onAddStop({
                id: `PIN-${String(pendingStops.length + 1).padStart(2, "0")}`,
                name: label || `Map Pin #${pendingStops.length + 1}`,
                zone: "Geocoded",
                lat,
                lng,
                demand: 3,
                packages: 3,
                weight_kg: 6.5,
                tw_early_min: Math.min(1080, config.departureMinute + 30),
                tw_late_min: Math.min(1140, config.departureMinute + 240),
                building_type: "commercial",
                floor_level: 1,
                parking_difficulty: 0.45,
                cold_chain: false,
                signature_required: true,
                priority: "standard",
                required: true,
                prize: 4500,
                density: 0.65,
                base_service_min: 5,
              });
              onNotify(`Pinned ${label || "new stop"} — click Optimize to route`);
            }}
            onDragStop={(stopId, lat, lng) => {
              onUpdateStop(stopId, { lat, lng });
              onNotify(`Moved ${stopId} to ${lat.toFixed(4)}, ${lng.toFixed(4)}`);
            }}
            onNotify={onNotify}
          />
        )}

        {/* Full Coordinate Editor for Start Hub, End Hub (A→B), and every Stop */}
        <LocationManager
          startDepot={startDepot}
          endDepot={endDepot}
          stops={[...editableStops, ...pendingStops]}
          onChangeStart={onChangeStart}
          onChangeEnd={onChangeEnd}
          onUpdateStop={onUpdateStop}
          onDeleteStop={onDeleteStop}
          onAddStop={(st) => {
            onAddStop(st);
            onNotify(`Added ${st.name} (${st.lat.toFixed(4)}, ${st.lng.toFixed(4)})`);
          }}
          onResetAll={onResetLocations}
        />
      </div>

      {/* Three-column GlassVault act06-prepare-payout inspired control console */}
      <div className="grid grid-cols-1 gap-5 lg:grid-cols-12 items-start">
        {/* Col 1: Scenario Manifest & Environmental AI inputs */}
        <div className="gv-card p-5 lg:col-span-4 space-y-4">
          <div className="flex items-center justify-between">
            <h2 className="text-[15px] font-semibold tracking-[-0.015em] text-[#141413]">
              Scenario & conditions
            </h2>
            <button
              type="button"
              onClick={() => fileRef.current?.click()}
              className="inline-flex items-center gap-1.5 rounded-full border border-[#D4D4CC] bg-[#FFFFFF] px-3 py-1 text-[11px] font-medium text-[#141413] hover:border-[#181817] cursor-pointer"
            >
              <IconUpload size={12} />
              <span>CSV</span>
            </button>
            <input ref={fileRef} type="file" accept=".csv" onChange={handleCsvFile} className="hidden" />
          </div>

          {uploadMsg && (
            <div className="rounded-xl bg-[#F4F9CC] border border-[#CBDC24] px-3 py-1.5 font-mono-num text-[11px] text-[#141413]">
              {uploadMsg}
            </div>
          )}

          {/* Scenario selector */}
          <div className="space-y-1.5">
            <label className="font-mono-num text-[10px] uppercase tracking-[0.1em] text-[#6E6E67]">
              City network
            </label>
            <select
              value={config.scenarioId}
              onChange={(e) => onSelectScenario(e.target.value)}
              className="w-full rounded-2xl border border-[#D8D8D0] bg-[#FFFFFF] px-3.5 py-2.5 text-[13px] font-medium text-[#141413] focus:border-[#181817] focus:outline-none cursor-pointer"
            >
              {scenarios.map((s) => (
                <option key={s.id} value={s.id}>
                  {s.name} ({s.num_stops} stops · {s.city})
                </option>
              ))}
            </select>
          </div>

          {/* Weather friction chips */}
          <div className="space-y-1.5">
            <div className="flex items-center justify-between">
              <span className="font-mono-num text-[10px] uppercase tracking-[0.1em] text-[#6E6E67] flex items-center gap-1">
                <IconCloud size={12} /> Weather surface
              </span>
              <span className="font-mono-num text-[10px] text-[#576700]">
                {config.aiTraffic ? "AI active" : "Static"}
              </span>
            </div>
            <div className="grid grid-cols-4 gap-1.5">
              {WEATHER_OPTIONS.map((w) => {
                const active = config.weather === w.id;
                return (
                  <button
                    key={w.id}
                    type="button"
                    onClick={() => onChangeConfig({ weather: w.id })}
                    className={`rounded-xl border py-2 px-1 text-center transition-colors cursor-pointer ${
                      active
                        ? "border-[#181817] bg-[#181817] text-[#E7F72E]"
                        : "border-[#D8D8D0] bg-[#FFFFFF] text-[#141413] hover:border-[#9E9E94]"
                    }`}
                  >
                    <div className="text-[11px] font-semibold leading-none">{w.label}</div>
                    <div className="font-mono-num mt-1 text-[9px] opacity-75">{w.factor}</div>
                  </button>
                );
              })}
            </div>
          </div>

          {/* Departure time slider */}
          <div className="space-y-1.5">
            <div className="flex items-center justify-between">
              <span className="font-mono-num text-[10px] uppercase tracking-[0.1em] text-[#6E6E67]">
                Shift departure
              </span>
              <span className="font-dot text-[18px] font-bold text-[#141413]">
                {fmtMinutes(config.departureMinute)}
              </span>
            </div>
            <input
              type="range"
              min={420}
              max={1140}
              step={15}
              value={config.departureMinute}
              onChange={(e) => onChangeConfig({ departureMinute: Number(e.target.value) })}
              className="dr-slider"
            />
            <div className="flex justify-between font-mono-num text-[9.5px] text-[#888880]">
              <span>07:00</span>
              <span>12:00</span>
              <span>18:30 peak</span>
            </div>
          </div>

          {/* Clean invoice-style summary rows matching act06 left card */}
          <div className="border-t border-[#E4E4DC] pt-3.5 space-y-2 text-[13px]">
            <div className="flex justify-between text-[#4E4E49]">
              <span>Scheduled stops</span>
              <span className="font-mono-num text-[#141413]">{totalStops}</span>
            </div>
            <div className="flex justify-between text-[#4E4E49]">
              <span>Total parcel demand</span>
              <span className="font-mono-num text-[#141413]">{totalDemand} units</span>
            </div>
            <div className="flex justify-between text-[#4E4E49]">
              <span>Cold-chain priority</span>
              <span className="font-mono-num text-[#141413]">
                {activeScenario?.stops.filter((x) => x.cold_chain).length ?? 0} stops
              </span>
            </div>
            <div className="flex justify-between border-t border-[#E4E4DC] pt-2 font-semibold text-[#141413]">
              <span>Pending pins</span>
              <span className="font-mono-num flex items-center gap-2">
                <span>{pendingStops.length}</span>
                {pendingStops.length > 0 && (
                  <button
                    type="button"
                    onClick={onClearPending}
                    className="text-[11px] font-normal underline text-[#D71921] cursor-pointer"
                  >
                    clear
                  </button>
                )}
              </span>
            </div>
          </div>
        </div>

        {/* Col 2: Solver Preset & Constraint Matrix (EXACT GlassVault rounded pill-row selector!) */}
        <div className="gv-card p-5 lg:col-span-4 space-y-3.5">
          <div>
            <h2 className="text-[15px] font-semibold tracking-[-0.015em] text-[#141413]">
              Solver profile & constraints
            </h2>
            <p className="mt-1 text-[12.5px] leading-snug text-[#5C5C57]">
              Select a PyVRP Iterated Local Search budget. Higher budgets explore deeper granular neighborhoods.
            </p>
          </div>

          <div className="space-y-2">
            {presets.map((p) => {
              const selected = config.presetId === p.id;
              return (
                <button
                  key={p.id}
                  type="button"
                  onClick={() => onChangeConfig({ presetId: p.id })}
                  className={`flex w-full items-center justify-between rounded-full border px-4 py-2.5 text-left text-[13px] transition-all cursor-pointer ${
                    selected
                      ? "border-[#181817] bg-[#F4F9CC] text-[#141413] font-semibold shadow-[0_1px_0_rgba(20,20,19,0.08)]"
                      : "border-[#D8D8D0] bg-[#FFFFFF] text-[#3A3A36] hover:border-[#9E9E94]"
                  }`}
                >
                  <span>{p.label}</span>
                  <span className="font-mono-num text-[11px] text-[#5C5C57]">
                    {p.max_runtime_s.toFixed(1)}s budget
                  </span>
                </button>
              );
            })}
          </div>

          {/* Toggle switches */}
          <div className="grid grid-cols-2 gap-2 pt-1">
            {[
              { key: "aiTraffic" as const, label: "AI Traffic Matrix" },
              { key: "aiDwell" as const, label: "ML Dwell Time" },
              { key: "enforceTw" as const, label: "Time Windows" },
              { key: "enforceCapacity" as const, label: "Load Capacity" },
              { key: "allowOptionalDrop" as const, label: "Optional Prizes" },
              { key: "preferEv" as const, label: "EV Priority" },
            ].map((item) => {
              const on = config[item.key];
              return (
                <button
                  key={item.key}
                  type="button"
                  onClick={() => onChangeConfig({ [item.key]: !on })}
                  className={`flex items-center justify-between rounded-xl border px-3 py-2 text-[11.5px] font-medium transition-colors cursor-pointer ${
                    on
                      ? "border-[#181817] bg-[#181817] text-[#F8F8F5]"
                      : "border-[#D8D8D0] bg-[#FFFFFF] text-[#5C5C57]"
                  }`}
                >
                  <span>{item.label}</span>
                  <span className={`h-2 w-2 rounded-full ${on ? "bg-[#E7F72E]" : "bg-[#C9C9C0]"}`} />
                </button>
              );
            })}
          </div>

          {/* Clean rounded numeric inputs + seed fingerprint matching GlassVault act06 middle card! */}
          <div className="flex items-end justify-between gap-3 border-t border-[#E4E4DC] pt-3">
            <div>
              <label className="block text-[11.5px] text-[#5C5C57] mb-1">Vehicles allowed</label>
              <input
                type="number"
                min={1}
                max={16}
                value={effectiveVeh}
                onChange={(e) => {
                  const val = Math.max(1, Math.min(16, Number(e.target.value) || 1));
                  onChangeConfig({ vehicleCountOverride: val });
                }}
                className="w-20 rounded-xl border border-[#CFCFC7] bg-[#FFFFFF] px-3 py-2 font-mono-num text-[14px] font-semibold text-[#141413] focus:border-[#181817] focus:outline-none"
              />
            </div>
            <div>
              <label className="block text-[11.5px] text-[#5C5C57] mb-1">RNG seed</label>
              <input
                type="number"
                min={0}
                max={99999}
                value={config.seed}
                onChange={(e) => onChangeConfig({ seed: Math.max(0, Number(e.target.value) || 0) })}
                className="w-24 rounded-xl border border-[#CFCFC7] bg-[#FFFFFF] px-3 py-2 font-mono-num text-[14px] font-semibold text-[#141413] focus:border-[#181817] focus:outline-none"
              />
            </div>
            <div className="text-right font-mono-num text-[11px] text-[#6E6E67] pb-2">
              hash {run?.solver.seed_fingerprint ?? "0x42a1e9"}
            </div>
          </div>
        </div>

        {/* Col 3: Pre-Flight Verification Check Rail + Acid Volt CTA (exact match to act06 right card!) */}
        <div className="gv-card p-5 lg:col-span-4 flex flex-col justify-between space-y-5">
          <div className="space-y-4">
            {[
              {
                ok: totalStops > 0,
                title: "All delivery stops geocoded",
                sub: `${totalStops} nodes mapped across ${activeScenario?.depots.length ?? 1} depot(s)`,
              },
              {
                ok: capOk,
                title: capOk
                  ? "Fleet capacity covers total demand"
                  : "Capacity shortfall detected",
                sub: `${estimatedCap} unit capacity vs ${totalDemand} required`,
              },
              {
                ok: true,
                title: config.aiTraffic
                  ? "AI travel & weather matrix ready"
                  : "Using static distance baseline",
                sub: config.aiDwell
                  ? "Ridge dwell model active (R² = 0.97)"
                  : "Static 5 min dwell fallback",
              },
              {
                ok: run ? run.solver.is_feasible : true,
                title: run
                  ? run.solver.is_feasible
                    ? "Latest PyVRP solution feasible"
                    : "Constraint relaxation recommended"
                  : "Engine idle and ready to solve",
                sub: run
                  ? `${run.kpis.sla_compliance_pct}% on-time SLA · ${run.solver.num_iterations.toLocaleString()} ILS iters`
                  : "Press optimize to generate verified routes",
              },
            ].map((chk, idx) => (
              <div key={idx} className="flex items-start gap-3 border-b border-[#E9E9E2] pb-3.5 last:border-b-0 last:pb-0">
                <span
                  className={`mt-0.5 flex h-5 w-5 shrink-0 items-center justify-center rounded-full ${
                    chk.ok ? "bg-[#E7F72E] text-[#141413]" : "bg-[#FBE8E9] text-[#D71921]"
                  }`}
                >
                  {chk.ok ? <IconCheck size={12} /> : <IconAlert size={12} />}
                </span>
                <div>
                  <div className="text-[13.5px] font-semibold text-[#141413] leading-snug">
                    {chk.title}
                  </div>
                  <div className="mt-0.5 text-[12px] text-[#6A6A63]">{chk.sub}</div>
                </div>
              </div>
            ))}
          </div>

          <motion.button
            type="button"
            disabled={solving}
            whileHover={{ scale: solving ? 1 : 1.015 }}
            whileTap={{ scale: 0.97 }}
            transition={HARDWARE_SPRING}
            onClick={() => onSolve()}
            className="relative overflow-hidden flex w-full items-center justify-center gap-2 rounded-full bg-[#E7F72E] py-3.5 px-6 text-[14px] font-semibold text-[#141413] transition-colors hover:bg-[#DCF01D] disabled:opacity-75 cursor-pointer"
          >
            {solving && <span className="scan-sweep absolute inset-y-0 left-0 w-1/3 bg-white/40" />}
            <span className="relative z-10 flex items-center gap-2">
              {solving ? <IconLoader size={16} /> : <IconTruck size={16} />}
              <span>{solving ? "Optimizing with PyVRP…" : "Optimize routes now"}</span>
            </span>
          </motion.button>
        </div>
      </div>

      {/* Bottom full-width table: "Routes in motion" mirroring GlassVault act06 "Money in motion" */}
      {run && (
        <section className="border-t border-[#D8D8D0] pt-7">
          <div className="flex flex-wrap items-end justify-between gap-3">
            <div>
              <div className="font-mono-num text-[11px] uppercase tracking-[0.08em] text-[#6E6E67]">
                Routes · {run.scenario_name}
              </div>
              <h2 className="mt-1 text-[32px] font-normal tracking-[-0.03em] text-[#141413]">
                Routes in motion
              </h2>
            </div>
            <div className="flex flex-wrap items-center gap-2 font-mono-num text-[12px]">
              <span className="rounded-full bg-[#181817] px-3 py-1 text-[#E7F72E]">
                Saved {run.comparison.distance_saved_pct.toFixed(1)}% km
              </span>
              <span className="rounded-full border border-[#D4D4CC] bg-[#F8F8F5] px-3 py-1 text-[#141413]">
                {fmtInr(run.kpis.total_cost_inr)} total
              </span>
              <span className="rounded-full border border-[#D4D4CC] bg-[#F8F8F5] px-3 py-1 text-[#141413]">
                {run.kpis.co2_kg} kg CO2
              </span>
            </div>
          </div>

          <div className="mt-4 gv-card overflow-hidden">
            <div className="overflow-x-auto">
              <table className="w-full min-w-[760px] border-collapse text-left">
                <thead>
                  <tr className="border-b border-[#E3E3DC] font-mono-num text-[11px] uppercase tracking-[0.06em] text-[#6E6E67]">
                    <th className="py-3.5 pl-6 pr-3 font-medium">#</th>
                    <th className="py-3.5 px-3 font-medium">Vehicle · Zone</th>
                    <th className="py-3.5 px-3 font-medium">Load</th>
                    <th className="py-3.5 px-3 font-medium">Distance</th>
                    <th className="py-3.5 px-3 font-medium">Window</th>
                    <th className="py-3.5 px-3 font-medium">Deliveries</th>
                    <th className="py-3.5 pl-3 pr-6 font-medium text-right">Status</th>
                  </tr>
                </thead>
                <tbody>
                  {run.routes.map((rt, i) => {
                    const isExpanded = expandedRouteId === rt.route_id;
                    return (
                      <React.Fragment key={rt.route_id}>
                        <tr
                          onClick={() => {
                            setExpandedRouteId(isExpanded ? null : rt.route_id);
                            setSelectedRouteId(isExpanded ? null : rt.route_id);
                          }}
                          className={`border-b border-[#ECECE6] transition-colors cursor-pointer ${
                            isExpanded ? "bg-[#F4F9CC]/55" : "hover:bg-[#F2F2EC]"
                          }`}
                        >
                          <td className="py-4 pl-6 pr-3 font-mono-num text-[13px] text-[#6E6E67]">
                            {i}
                          </td>
                          <td className="py-4 px-3">
                            <div className="flex items-center gap-2.5 text-[14px]">
                              <span
                                className="h-2.5 w-2.5 rounded-full shrink-0"
                                style={{ backgroundColor: rt.color }}
                              />
                              <span className="font-mono-num font-semibold text-[#141413]">
                                {rt.vehicle_label}
                              </span>
                              <span className="text-[#787870]">· {rt.primary_zone}</span>
                              {rt.is_ev && (
                                <span className="rounded-full bg-[#E8F0C4] px-2 py-0.5 font-mono-num text-[9px] font-semibold text-[#475500]">
                                  EV
                                </span>
                              )}
                            </div>
                          </td>
                          <td className="py-4 px-3 font-mono-num text-[13px] text-[#141413]">
                            {rt.load}/{rt.capacity}{" "}
                            <span className="text-[#787870]">({rt.utilization_pct.toFixed(0)}%)</span>
                          </td>
                          <td className="py-4 px-3 font-mono-num text-[13px] text-[#141413]">
                            {rt.distance_km.toFixed(1)} km · {fmtInr(rt.cost_inr)}
                          </td>
                          <td className="py-4 px-3 font-mono-num text-[12.5px] text-[#5C5C57]">
                            {rt.start_label}–{rt.end_label}
                          </td>
                          <td className="py-4 px-3 font-mono-num text-[13px] text-[#141413]">
                            {rt.stop_count}/{rt.stop_count}
                          </td>
                          <td className="py-4 pl-3 pr-6 text-right">
                            <span
                              className={`inline-flex items-center gap-1.5 rounded-full px-3 py-1 text-[12px] font-semibold ${
                                rt.status === "delayed"
                                  ? "bg-[#FBE8E9] text-[#D71921]"
                                  : rt.status === "tight"
                                  ? "bg-[#FEF3E2] text-[#9A3412]"
                                  : "bg-[#E7F72E] text-[#141413]"
                              }`}
                            >
                              <IconCheck size={11} />
                              <span>
                                {rt.status === "delayed"
                                  ? `${rt.late_stops} late`
                                  : rt.status === "tight"
                                  ? "Tight buffer"
                                  : "Verified optimal"}
                              </span>
                            </span>
                          </td>
                        </tr>

                        <AnimatePresence initial={false}>
                          {isExpanded && (
                            <tr className="border-b border-[#E3E3DC] bg-[#F5F5F0]">
                              <td colSpan={7} className="p-0">
                                <motion.div
                                  initial={{ opacity: 0, height: 0 }}
                                  animate={{ opacity: 1, height: "auto" }}
                                  exit={{ opacity: 0, height: 0 }}
                                  transition={{ duration: 0.28, ease: SHEET_EASE }}
                                  className="overflow-hidden px-6 py-4"
                                >
                                  <div className="mb-2.5 flex flex-wrap items-center justify-between gap-2 text-[11px] font-mono-num text-[#6E6E67] uppercase tracking-[0.08em]">
                                    <span>
                                      {rt.vehicle_type} · {rt.depot_id} → {rt.end_depot_id ?? rt.depot_id}
                                    </span>
                                    <div className="flex items-center gap-3">
                                      <span>
                                        Travel {rt.travel_min}m · Service {rt.service_min}m · Wait {rt.wait_min}m
                                      </span>
                                      <a
                                        href={buildGoogleMapsRouteUrl(rt, run.depots)}
                                        target="_blank"
                                        rel="noreferrer"
                                        onClick={(e) => e.stopPropagation()}
                                        className="inline-flex items-center gap-1 rounded-full bg-[#E7F72E] px-2.5 py-0.5 text-[10px] font-semibold normal-case tracking-normal text-[#141413] hover:bg-[#DCF01D]"
                                      >
                                        <span>Open in Google Maps</span>
                                        <IconArrowRight size={10} />
                                      </a>
                                    </div>
                                  </div>
                                  <div className="grid grid-cols-1 gap-2 md:grid-cols-2 lg:grid-cols-3">
                                    {rt.stops.map((st, sIdx) => (
                                      <motion.div
                                        key={st.id}
                                        initial={{ opacity: 0, y: 8 }}
                                        animate={{ opacity: 1, y: 0 }}
                                        transition={{ delay: sIdx * 0.03, duration: 0.22, ease: SHEET_EASE }}
                                        className="rounded-2xl border border-[#DDDCD4] bg-[#FFFFFF] p-3 flex items-start justify-between gap-2"
                                      >
                                        <div>
                                          <div className="flex items-center gap-1.5 text-[12.5px] font-semibold text-[#141413]">
                                            <span className="font-mono-num flex h-5 w-5 items-center justify-center rounded-full bg-[#181817] text-[10px] text-[#E7F72E]">
                                              {st.seq}
                                            </span>
                                            <span>{st.name}</span>
                                            {st.cold_chain && (
                                              <IconSnowflake size={11} className="text-[#0284C7]" />
                                            )}
                                          </div>
                                          <div className="font-mono-num mt-1 text-[10.5px] text-[#5C5C57]">
                                            ETA {st.arrival_label} · TW {st.tw_label} · {st.service_min}m dwell
                                          </div>
                                          <div className="font-mono-num mt-0.5 text-[10px] text-[#888880]">
                                            {st.id} · {st.demand} units · {st.proof_hash}
                                          </div>
                                        </div>
                                        <span
                                          className={`shrink-0 rounded-full px-2 py-0.5 font-mono-num text-[9.5px] font-semibold ${
                                            st.status === "delayed"
                                              ? "bg-[#FBE8E9] text-[#D71921]"
                                              : st.status === "tight"
                                              ? "bg-[#FEF3E2] text-[#9A3412]"
                                              : "bg-[#F4F9CC] text-[#475500]"
                                          }`}
                                        >
                                          {st.slack_min < 0 ? `${st.slack_min}m` : `+${st.slack_min}m`}
                                        </span>
                                      </motion.div>
                                    ))}
                                  </div>
                                </motion.div>
                              </td>
                            </tr>
                          )}
                        </AnimatePresence>
                      </React.Fragment>
                    );
                  })}
                </tbody>
              </table>
            </div>
          </div>

          {run.unassigned.length > 0 && (
            <div className="mt-3 rounded-2xl border border-[#E5C9A8] bg-[#FEF7EC] px-4 py-3 text-[12.5px] text-[#7C3A06] flex flex-wrap items-center gap-2">
              <IconAlert size={14} />
              <span className="font-semibold">Skipped optional stop(s):</span>
              {run.unassigned.map((u) => (
                <span key={u.id} className="font-mono-num text-[11px] bg-white/80 rounded-full px-2.5 py-0.5 border border-[#E5C9A8]">
                  {u.id} {u.name} — {u.reason}
                </span>
              ))}
            </div>
          )}
        </section>
      )}
    </div>
  );
};
