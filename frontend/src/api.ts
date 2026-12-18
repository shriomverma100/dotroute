import { demoApi } from "./demoFallback";
import type {
  AICommandResponse,
  BenchmarkEntry,
  BenchmarkResult,
  BuildingType,
  Depot,
  DwellModelSummary,
  DwellPrediction,
  PresetId,
  PyVRPInfo,
  RunResult,
  RunSummary,
  ScenarioDetail,
  ScenarioSummary,
  SolverPreset,
  StopInput,
  WeatherType,
} from "./types";

const API_BASE = (import.meta.env.VITE_API_BASE as string | undefined) || "/api";
const FORCE_STATIC =
  import.meta.env.VITE_STATIC_MODE === "true" ||
  (typeof window !== "undefined" && window.location.hostname.endsWith("github.io"));

export const IS_STATIC_DEMO = FORCE_STATIC;

async function jsonReq<T>(url: string, init?: RequestInit): Promise<T> {
  const res = await fetch(`${API_BASE}${url}`, init);
  if (!res.ok) {
    let msg = `Request failed (${res.status})`;
    try {
      const err = await res.json();
      if (err?.detail) msg = String(err.detail);
    } catch {
      // ignore parse errors
    }
    throw new Error(msg);
  }
  return res.json() as Promise<T>;
}

export const api = {
  health: () =>
    FORCE_STATIC
      ? demoApi.health()
      : jsonReq<{ status: string; app: string; pyvrp: PyVRPInfo; ai_dwell: DwellModelSummary }>("/health"),

  listScenarios: () =>
    FORCE_STATIC
      ? demoApi.listScenarios()
      : jsonReq<{
          scenarios: ScenarioSummary[];
          presets: SolverPreset[];
          congestion_curve: { hour: number; label: string; multiplier: number; avg_speed_kmh: number }[];
        }>("/scenarios"),

  getScenario: (id: string) =>
    FORCE_STATIC ? demoApi.getScenario(id) : jsonReq<ScenarioDetail>(`/scenarios/${id}`),

  latestRun: () => (FORCE_STATIC ? demoApi.latestRun() : jsonReq<RunResult>("/runs/latest")),

  listRuns: () => (FORCE_STATIC ? demoApi.listRuns() : jsonReq<{ runs: RunSummary[] }>("/runs")),

  getRun: (runId: string) => (FORCE_STATIC ? demoApi.getRun(runId) : jsonReq<RunResult>(`/runs/${runId}`)),

  solve: (payload: {
    scenario_id: string;
    preset_id: PresetId;
    weather: WeatherType;
    departure_minute: number;
    ai_traffic: boolean;
    ai_dwell: boolean;
    enforce_tw: boolean;
    enforce_capacity: boolean;
    allow_optional_drop: boolean;
    vehicle_count_override: number | null;
    prefer_ev: boolean;
    seed: number;
    max_runtime_override?: number | null;
    nb_granular_override?: number | null;
    penalty_increase_override?: number | null;
    custom_stops?: StopInput[] | null;
    start_depot_override?: Depot | null;
    end_depot_override?: Depot | null;
  }) =>
    FORCE_STATIC
      ? demoApi.solve(payload)
      : jsonReq<RunResult>("/solve", {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify(payload),
        }),

  toggleDelivery: (runId: string, stopId: string, delivered: boolean, proofHash: string) =>
    FORCE_STATIC
      ? demoApi.toggleDelivery(runId, stopId, delivered, proofHash)
      : jsonReq<{ run_id: string; stop_id: string; delivered: boolean; delivered_at: string | null; proof_hash: string }>(
          `/manifest/${runId}/deliver`,
          {
            method: "POST",
            headers: { "Content-Type": "application/json" },
            body: JSON.stringify({ stop_id: stopId, delivered, proof_hash: proofHash }),
          }
        ),

  predictDwell: (payload: {
    packages: number;
    weight_kg: number;
    building_type: BuildingType;
    floor_level: number;
    parking_difficulty: number;
    cold_chain: boolean;
    weather: WeatherType;
    signature_required: boolean;
    baseline_min: number;
  }) =>
    FORCE_STATIC
      ? demoApi.predictDwell(payload)
      : jsonReq<DwellPrediction>("/ai/predict-dwell", {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify(payload),
        }),

  aiCommand: (prompt: string, current_config: Record<string, unknown>) =>
    FORCE_STATIC
      ? demoApi.aiCommand(prompt, current_config)
      : jsonReq<AICommandResponse>("/ai/command", {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({ prompt, current_config }),
        }),

  listBenchmarks: () =>
    FORCE_STATIC
      ? demoApi.listBenchmarks()
      : jsonReq<{ benchmarks: BenchmarkEntry[]; pyvrp: PyVRPInfo }>("/benchmarks"),

  runBenchmark: (benchmark_id: string, runtime_s: number, seed = 42) =>
    FORCE_STATIC
      ? demoApi.runBenchmark(benchmark_id)
      : jsonReq<BenchmarkResult>("/benchmarks/run", {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({ benchmark_id, runtime_s, seed }),
        }),

  uploadCsv: async (file: File) => {
    if (FORCE_STATIC) return demoApi.uploadCsv(file);
    const fd = new FormData();
    fd.append("file", file);
    const res = await fetch(`${API_BASE}/upload-csv`, { method: "POST", body: fd });
    if (!res.ok) {
      const err = await res.json().catch(() => ({ detail: "CSV upload failed" }));
      throw new Error(err.detail || "CSV upload failed");
    }
    return res.json() as Promise<{ count: number; stops: StopInput[] }>;
  },

  exportUrl: (runId: string, fmt: "json" | "csv" | "geojson") =>
    FORCE_STATIC ? demoApi.exportBlob(runId, fmt) : `${API_BASE}/export/${runId}/${fmt}`,
};

export function fmtMinutes(min: number): string {
  const m = Math.round(min) % 1440;
  const hh = Math.floor(m / 60);
  const mm = m % 60;
  return `${String(hh).padStart(2, "0")}:${String(mm).padStart(2, "0")}`;
}

export function fmtInr(val: number): string {
  return `₹${Math.round(val).toLocaleString("en-IN")}`;
}
