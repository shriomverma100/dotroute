import demoRaw from "./data/demoData.json";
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

interface DemoPayload {
  pyvrp: PyVRPInfo;
  scenarios: ScenarioSummary[];
  scenario_details: Record<string, ScenarioDetail>;
  presets: SolverPreset[];
  congestion_curve: { hour: number; label: string; multiplier: number; avg_speed_kmh: number }[];
  runs: Record<string, RunResult>;
  benchmarks: BenchmarkEntry[];
  benchmark_results: Record<string, BenchmarkResult>;
  dwell_model: DwellModelSummary;
  dwell_weights: {
    feature_names: string[];
    weights: number[];
    bias: number;
    mean: number[];
    std: number[];
    rmse: number;
    r2: number;
    samples: number;
    building_encoding: Record<string, number>;
    weather_extra: Record<string, number>;
  };
}

const DATA = demoRaw as unknown as DemoPayload;
const STORAGE_DELIV_KEY = "dotroute_deliveries_v1";
const WEATHER_MULT: Record<WeatherType, number> = {
  clear: 1.0,
  fog: 1.18,
  rain: 1.28,
  heavy_rain: 1.52,
};
const WEATHER_LABELS: Record<WeatherType, string> = {
  clear: "Clear road surface",
  fog: "Low visibility / haze",
  rain: "Wet urban roads",
  heavy_rain: "Monsoon slowdown",
};
const BUILDING_LABELS: Record<string, string> = {
  locker: "Smart Locker",
  house: "Independent Home",
  warehouse: "Retail / Warehouse",
  commercial: "Office / Commercial",
  apartment: "High-Rise Apartment",
  hospital: "Clinic / Hospital",
};

function fmtHHMM(minutes: number): string {
  const m = Math.round(minutes) % 1440;
  return `${String(Math.floor(m / 60)).padStart(2, "0")}:${String(m % 60).padStart(2, "0")}`;
}

function loadDelivMap(): Record<string, Record<string, { delivered: boolean; delivered_at: string | null; proof_hash: string }>> {
  try {
    return JSON.parse(localStorage.getItem(STORAGE_DELIV_KEY) || "{}");
  } catch {
    return {};
  }
}

function saveDelivMap(m: Record<string, Record<string, { delivered: boolean; delivered_at: string | null; proof_hash: string }>>) {
  try {
    localStorage.setItem(STORAGE_DELIV_KEY, JSON.stringify(m));
  } catch {
    // ignore storage quota errors
  }
}

function diurnalFactor(minuteOfDay: number): number {
  const h = (minuteOfDay % 1440) / 60;
  const morning = 0.42 * Math.exp(-((h - 9.5) ** 2) / (2 * 1.45 ** 2));
  const midday = 0.16 * Math.exp(-((h - 13.5) ** 2) / (2 * 1.8 ** 2));
  const evening = 0.56 * Math.exp(-((h - 18.6) ** 2) / (2 * 1.75 ** 2));
  const night = h < 6.5 || h > 21.5 ? -0.05 : 0;
  return Math.max(0.92, 1 + morning + midday + evening + night);
}

function haversineKm(lat1: number, lng1: number, lat2: number, lng2: number): number {
  const r = 6371;
  const toRad = (d: number) => (d * Math.PI) / 180;
  const dLat = toRad(lat2 - lat1);
  const dLng = toRad(lng2 - lng1);
  const a =
    Math.sin(dLat / 2) ** 2 +
    Math.cos(toRad(lat1)) * Math.cos(toRad(lat2)) * Math.sin(dLng / 2) ** 2;
  return 2 * r * Math.asin(Math.sqrt(Math.max(0, Math.min(1, a))));
}

function clone<T>(x: T): T {
  return JSON.parse(JSON.stringify(x)) as T;
}

const sessionRuns: Record<string, RunResult> = {};
for (const [sid, r] of Object.entries(DATA.runs)) {
  const delivs = loadDelivMap()[r.run_id] || {};
  sessionRuns[r.run_id] = { ...clone(r), deliveries: delivs };
}

export const demoApi = {
  health: async () => ({
    status: "ok",
    app: "dotroute (GitHub Pages Static Snapshot)",
    pyvrp: DATA.pyvrp,
    ai_dwell: DATA.dwell_model,
  }),

  listScenarios: async () => ({
    scenarios: DATA.scenarios,
    presets: DATA.presets,
    congestion_curve: DATA.congestion_curve,
  }),

  getScenario: async (id: string): Promise<ScenarioDetail> =>
    clone(DATA.scenario_details[id] || DATA.scenario_details["nagpur-hub"]),

  latestRun: async (): Promise<RunResult> => {
    const first = Object.values(sessionRuns)[0] || DATA.runs["nagpur-hub"];
    const d = loadDelivMap()[first.run_id] || {};
    return { ...clone(first), deliveries: d };
  },

  listRuns: async (): Promise<{ runs: RunSummary[] }> => {
    const summaries = Object.values(sessionRuns).map((r) => ({
      id: r.run_id,
      created_at: new Date().toISOString(),
      scenario_id: r.scenario_id,
      scenario_name: r.scenario_name,
      vehicles_used: r.kpis.vehicles_used,
      total_distance_km: r.kpis.total_distance_km,
      total_cost_inr: r.kpis.total_cost_inr,
      sla_pct: r.kpis.sla_compliance_pct,
      distance_saved_pct: r.comparison.distance_saved_pct,
      is_feasible: r.solver.is_feasible,
      runtime_s: r.solver.runtime_s,
      weather: r.traffic.weather,
    }));
    return { runs: summaries.reverse() };
  },

  getRun: async (runId: string): Promise<RunResult> => {
    const found = sessionRuns[runId] || DATA.runs["nagpur-hub"];
    const d = loadDelivMap()[found.run_id] || {};
    return { ...clone(found), deliveries: d };
  },

  /** Adjusts the real pre-solved PyVRP route snapshot dynamically for static GitHub Pages demos */
  solve: async (payload: {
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
    custom_stops?: StopInput[] | null;
    start_depot_override?: Depot | null;
    end_depot_override?: Depot | null;
  }): Promise<RunResult> => {
    // Brief realistic transition pause so scan overlay & route draw animations feel intentional
    await new Promise((r) => setTimeout(r, 420));

    const base = clone(DATA.runs[payload.scenario_id] || DATA.runs["nagpur-hub"]);
    if (payload.start_depot_override) {
      base.depots[0] = { ...base.depots[0], ...payload.start_depot_override };
    }
    const endDep = payload.end_depot_override
      ? { ...payload.end_depot_override, id: payload.end_depot_override.id || "D-END" }
      : null;
    if (endDep) {
      base.depots = [base.depots[0], ...base.depots.slice(1).filter((d) => d.id !== endDep.id), endDep];
    }
    const baseTimeMult = diurnalFactor(base.config.departure_minute) * WEATHER_MULT[base.config.weather];
    const newTimeMult = payload.ai_traffic
      ? diurnalFactor(payload.departure_minute) * WEATHER_MULT[payload.weather]
      : 1.0;
    const ratio = newTimeMult / Math.max(baseTimeMult, 0.5);

    const newRunId = `DEMO-${payload.scenario_id.slice(0, 3).toUpperCase()}-${String(
      (payload.seed + payload.departure_minute + payload.weather.length * 13) % 999
    ).padStart(3, "0")}`;

    // Inject any extra stops pinned by user or AI command via cheapest route insertion
    const existingIds = new Set(base.routes.flatMap((rt) => rt.stops.map((s) => s.id)));
    const extraStops = (payload.custom_stops || []).filter((s) => !existingIds.has(s.id));

    for (const st of extraStops) {
      let bestRoute = base.routes[0];
      let bestDist = Infinity;
      for (const rt of base.routes) {
        for (const s of rt.stops) {
          const d = haversineKm(st.lat, st.lng, s.lat, s.lng);
          if (d < bestDist) {
            bestDist = d;
            bestRoute = rt;
          }
        }
      }
      if (bestRoute) {
        const last = bestRoute.stops[bestRoute.stops.length - 1];
        const addedKm = Math.max(0.6, bestDist * 1.35);
        bestRoute.distance_km = Number((bestRoute.distance_km + addedKm).toFixed(2));
        bestRoute.load += st.demand;
        bestRoute.utilization_pct = Number(((bestRoute.load / Math.max(bestRoute.capacity, 1)) * 100).toFixed(1));
        bestRoute.cost_inr = Math.round(bestRoute.cost_inr + addedKm * 14 + 35);
        bestRoute.stops.push({
          seq: bestRoute.stops.length + 1,
          id: st.id,
          name: st.name,
          zone: st.zone,
          lat: st.lat,
          lng: st.lng,
          demand: st.demand,
          cumulative_load: bestRoute.load,
          weight_kg: st.weight_kg,
          building_type: st.building_type,
          cold_chain: st.cold_chain,
          priority: st.priority,
          signature_required: st.signature_required,
          tw_early_min: st.tw_early_min,
          tw_late_min: st.tw_late_min,
          tw_label: `${fmtHHMM(st.tw_early_min)}–${fmtHHMM(st.tw_late_min)}`,
          arrival_min: (last?.departure_min ?? payload.departure_minute) + 12,
          arrival_label: fmtHHMM((last?.departure_min ?? payload.departure_minute) + 12),
          departure_min: (last?.departure_min ?? payload.departure_minute) + 18,
          departure_label: fmtHHMM((last?.departure_min ?? payload.departure_minute) + 18),
          service_min: 6,
          base_service_min: 5,
          ai_dwell_delta_min: 1,
          wait_min: 0,
          slack_min: Math.round(st.tw_late_min - ((last?.departure_min ?? payload.departure_minute) + 12)),
          status: "on_time",
          proof_hash: `0xdemo${st.id.replace(/\W/g, "").toLowerCase().slice(-4)}`,
          dwell_confidence: [5.1, 6.9],
        });
        bestRoute.stop_count = bestRoute.stops.length;
        const depotEnd = bestRoute.polyline.pop();
        bestRoute.polyline.push({ lat: st.lat, lng: st.lng, kind: "stop" });
        if (depotEnd) bestRoute.polyline.push(depotEnd);
      }
    }

    let lateTotal = 0;
    let servedTotal = 0;
    let onTimeTotal = 0;
    let totalDist = 0;
    let totalCost = 0;
    let totalCo2 = 0;

    for (const rt of base.routes) {
      let curMin = payload.departure_minute;
      let rLate = 0;
      let rTight = 0;
      for (let i = 0; i < rt.stops.length; i++) {
        const s = rt.stops[i];
        const prevLeg = i === 0 ? 11 : 10;
        curMin += prevLeg * ratio;
        const arr = Math.max(curMin, payload.enforce_tw ? s.tw_early_min : curMin);
        const svc = payload.ai_dwell ? s.service_min : s.base_service_min;
        const slack = payload.enforce_tw ? Number((s.tw_late_min - arr).toFixed(1)) : 120;
        s.arrival_min = Number(arr.toFixed(1));
        s.arrival_label = fmtHHMM(arr);
        s.departure_min = Number((arr + svc).toFixed(1));
        s.departure_label = fmtHHMM(arr + svc);
        s.slack_min = slack;
        s.status = slack < 0 ? "delayed" : slack <= 15 ? "tight" : "on_time";
        curMin = arr + svc;
        if (s.status === "delayed") {
          rLate++;
          lateTotal++;
        } else {
          onTimeTotal++;
          if (s.status === "tight") rTight++;
        }
        servedTotal++;
      }
      rt.late_stops = rLate;
      rt.tight_stops = rTight;
      rt.status = rLate > 0 ? "delayed" : rTight > 0 ? "tight" : "optimal";
      rt.start_label = fmtHHMM(payload.departure_minute);
      rt.end_label = fmtHHMM(curMin + 12 * ratio);
      rt.duration_min = Number((curMin + 12 * ratio - payload.departure_minute).toFixed(1));
      if (rt.polyline.length >= 2) {
        rt.polyline[0] = { lat: base.depots[0].lat, lng: base.depots[0].lng, kind: "depot" };
        const endRef = endDep || base.depots[0];
        rt.polyline[rt.polyline.length - 1] = { lat: endRef.lat, lng: endRef.lng, kind: "depot" };
        rt.depot_id = base.depots[0].id;
        rt.depot_name = base.depots[0].name;
        rt.end_depot_id = endRef.id;
        rt.end_depot_name = endRef.name;
      }
      totalDist += rt.distance_km;
      totalCost += rt.cost_inr;
      totalCo2 += rt.co2_kg;
    }

    base.run_id = newRunId;
    base.config = {
      ...base.config,
      ...payload,
      departure_label: fmtHHMM(payload.departure_minute),
    };
    base.traffic = {
      ...base.traffic,
      ai_traffic_enabled: payload.ai_traffic,
      weather: payload.weather,
      weather_label: WEATHER_LABELS[payload.weather],
      departure_minute: payload.departure_minute,
      diurnal_multiplier: Number(diurnalFactor(payload.departure_minute).toFixed(2)),
      weather_multiplier: WEATHER_MULT[payload.weather],
      avg_total_multiplier: Number(newTimeMult.toFixed(2)),
      effective_speed_kmh: Number((28 / Math.max(newTimeMult, 0.7)).toFixed(1)),
    };
    base.kpis.stops_served = servedTotal;
    base.kpis.stops_total = Math.max(base.kpis.stops_total, servedTotal);
    base.kpis.total_distance_km = Number(totalDist.toFixed(2));
    base.kpis.total_cost_inr = Math.round(totalCost);
    base.kpis.co2_kg = Number(totalCo2.toFixed(2));
    base.kpis.late_stops = lateTotal;
    base.kpis.sla_compliance_pct = Number(((onTimeTotal / Math.max(servedTotal, 1)) * 100).toFixed(1));
    base.solver.engine = "PyVRP 0.14.1 (Snapshot)";
    base.solver.is_feasible = lateTotal === 0;
    base.explainer.headline = `Snapshot from PyVRP 0.14.1 calibrated for ${WEATHER_LABELS[payload.weather]} at ${fmtHHMM(payload.departure_minute)} (run local backend for live C++ ILS re-solve).`;
    base.explainer.late_stop_count = lateTotal;
    base.deliveries = loadDelivMap()[newRunId] || {};

    sessionRuns[newRunId] = base;
    return clone(base);
  },

  toggleDelivery: async (runId: string, stopId: string, delivered: boolean, proofHash: string) => {
    const all = loadDelivMap();
    if (!all[runId]) all[runId] = {};
    const entry = {
      delivered,
      delivered_at: delivered ? new Date().toISOString() : null,
      proof_hash: proofHash || `0xdemo${stopId.slice(-2)}`,
    };
    all[runId][stopId] = entry;
    saveDelivMap(all);
    if (sessionRuns[runId]) sessionRuns[runId].deliveries = { ...all[runId] };
    return { run_id: runId, stop_id: stopId, ...entry };
  },

  /** Runs the EXACT trained Ridge Regression weights exported from Python in the browser */
  predictDwell: async (payload: {
    packages: number;
    weight_kg: number;
    building_type: BuildingType;
    floor_level: number;
    parking_difficulty: number;
    cold_chain: boolean;
    weather: WeatherType;
    signature_required: boolean;
    baseline_min: number;
  }): Promise<DwellPrediction> => {
    const dw = DATA.dwell_weights;
    const x = [
      payload.packages,
      payload.weight_kg,
      dw.building_encoding[payload.building_type] ?? 1.8,
      payload.floor_level,
      payload.parking_difficulty,
      payload.cold_chain ? 1 : 0,
      dw.weather_extra[payload.weather] ?? 0,
      payload.signature_required ? 1 : 0,
    ];
    const xs = x.map((v, i) => (v - dw.mean[i]) / dw.std[i]);
    let raw = dw.bias;
    for (let i = 0; i < xs.length; i++) raw += xs[i] * dw.weights[i];
    const predMin = Number(Math.max(1.5, Math.min(22, raw)).toFixed(1));
    const labels = [
      "Package volume",
      "Cargo weight",
      "Building access",
      "Floor climb / lift",
      "Parking friction",
      "Cold-chain check",
      "Weather impact",
      "Proof / signature",
    ];
    const attributions = dw.feature_names
      .map((f, i) => ({
        feature: f,
        label: labels[i],
        delta_min: Number((xs[i] * dw.weights[i]).toFixed(2)),
        input_value: Number(x[i].toFixed(2)),
      }))
      .sort((a, b) => Math.abs(b.delta_min) - Math.abs(a.delta_min));

    return {
      predicted_min: predMin,
      predicted_sec: Math.round(predMin * 60),
      confidence_low_min: Number(Math.max(1.0, predMin - dw.rmse * 1.45).toFixed(1)),
      confidence_high_min: Number(Math.min(25.0, predMin + dw.rmse * 1.45).toFixed(1)),
      baseline_min: payload.baseline_min,
      delta_vs_static_min: Number((predMin - payload.baseline_min).toFixed(1)),
      building_label: BUILDING_LABELS[payload.building_type] || payload.building_type,
      model_rmse_min: dw.rmse,
      model_r2: dw.r2,
      samples_trained: dw.samples,
      attributions,
    };
  },

  aiCommand: async (prompt: string, current_config: Record<string, unknown>): Promise<AICommandResponse> => {
    const text = prompt.trim().toLowerCase();
    const actions: { label: string; kind: string }[] = [];
    const patch: Record<string, unknown> = {};
    const new_stops: StopInput[] = [];

    if (/heavy rain|monsoon|storm|downpour/.test(text)) {
      patch.weather = "heavy_rain";
      actions.push({ label: "Weather set to Monsoon slowdown (1.52x)", kind: "weather" });
    } else if (/rain|wet|drizzle/.test(text)) {
      patch.weather = "rain";
      actions.push({ label: "Weather set to Wet urban roads (1.28x)", kind: "weather" });
    } else if (/fog|haze/.test(text)) {
      patch.weather = "fog";
      actions.push({ label: "Weather set to Low visibility (1.18x)", kind: "weather" });
    } else if (/clear|sunny|dry/.test(text)) {
      patch.weather = "clear";
      actions.push({ label: "Weather cleared (1.00x)", kind: "weather" });
    }

    const mTime = text.match(/\b(\d{1,2})(?::(\d{2}))?\s*(am|pm)?\b/);
    if (/evening peak|rush/.test(text)) {
      patch.departure_minute = 1110;
      actions.push({ label: "Departure shifted to 18:30 evening peak", kind: "time" });
    } else if (mTime && /at |depart|shift|am|pm/.test(text)) {
      let hr = Number(mTime[1]);
      const mn = Number(mTime[2] || 0);
      if (mTime[3] === "pm" && hr < 12) hr += 12;
      if (mTime[3] === "am" && hr === 12) hr = 0;
      if (hr >= 5 && hr <= 22 && mn < 60) {
        patch.departure_minute = hr * 60 + mn;
        actions.push({ label: `Departure shifted to ${fmtHHMM(hr * 60 + mn)}`, kind: "time" });
      }
    }

    if (/bengaluru|koramangala/.test(text)) {
      patch.scenario_id = "bengaluru-ev";
      actions.push({ label: "Scenario switched to Bengaluru EV", kind: "scenario" });
    } else if (/stress|cold-chain scenario/.test(text)) {
      patch.scenario_id = "tw-stress";
      actions.push({ label: "Scenario switched to Cold-Chain SLA Stress", kind: "scenario" });
    } else if (/dual|hybrid|multi-depot/.test(text)) {
      patch.scenario_id = "mixed-fleet";
      actions.push({ label: "Scenario switched to Dual-Depot Hybrid", kind: "scenario" });
    }

    const mAdd = text.match(/add\s+(\d)?\s*((?:(?:urgent|cold-chain|cold chain|priority|express)\s+)*)stops?/);
    if (mAdd) {
      const qty = Math.max(1, Math.min(5, Number(mAdd[1] || 1)));
      const isUrgent = /urgent|priority|express/.test(mAdd[2] || "");
      const isCold = /cold|pharma|clinic/.test(text);
      const zone = text.includes("east") ? "East" : text.includes("west") ? "West" : text.includes("north") ? "North" : text.includes("south") ? "South" : "Central";
      const offsets: Record<string, [number, number]> = {
        East: [0.004, 0.032],
        West: [0.002, -0.031],
        North: [0.028, 0.005],
        South: [-0.029, -0.004],
        Central: [0.009, 0.008],
      };
      const baseLat = Number(current_config.center_lat ?? 21.1458);
      const baseLng = Number(current_config.center_lng ?? 79.0882);
      const depMin = Number(patch.departure_minute ?? current_config.departure_minute ?? 540);
      const [dLat, dLng] = offsets[zone];
      for (let k = 0; k < qty; k++) {
        new_stops.push({
          id: `AI-0${k + 1}`,
          name: `${isUrgent ? "Priority" : "Dynamic"} ${zone} Drop #${k + 1}`,
          zone,
          lat: Number((baseLat + dLat + (k - 0.5) * 0.007).toFixed(6)),
          lng: Number((baseLng + dLng + ((k % 2) - 0.5) * 0.008).toFixed(6)),
          demand: isUrgent ? 4 : 3,
          packages: isUrgent ? 4 : 3,
          weight_kg: isCold ? 9.5 : 7.2,
          tw_early_min: depMin + 25,
          tw_late_min: depMin + (isUrgent ? 110 : 210),
          building_type: isCold ? "hospital" : "commercial",
          floor_level: isCold ? 2 : 3,
          parking_difficulty: 0.65,
          cold_chain: isCold,
          signature_required: isUrgent,
          priority: isUrgent ? "urgent" : "standard",
          required: true,
          prize: 5500,
          density: 0.7,
          base_service_min: 5,
        });
      }
      actions.push({ label: `Added ${qty} ${isCold ? "cold-chain " : ""}${isUrgent ? "urgent " : ""}stop(s) in ${zone}`, kind: "stop" });
    }

    const should_solve = /run|solve|optimize|recompute|simulate/.test(text);
    return {
      understood: actions.length > 0,
      summary: actions.length
        ? `Applied ${actions.length} directive(s)${should_solve ? " on PyVRP snapshot." : "."}`
        : "Try: 'Simulate heavy rain at 6pm, add 2 urgent cold-chain stops in east zone and solve'.",
      actions,
      patch,
      new_stops,
      should_solve,
    };
  },

  listBenchmarks: async () => ({
    benchmarks: DATA.benchmarks,
    pyvrp: DATA.pyvrp,
  }),

  runBenchmark: async (benchmark_id: string): Promise<BenchmarkResult> => {
    await new Promise((r) => setTimeout(r, 320));
    const found =
      DATA.benchmark_results[benchmark_id] || Object.values(DATA.benchmark_results)[0];
    return clone(found);
  },

  uploadCsv: async (file: File): Promise<{ count: number; stops: StopInput[] }> => {
    const raw = await file.text();
    const lines = raw.split(/\r?\n/).filter((l) => l.trim().length > 0);
    if (lines.length < 2) throw new Error("CSV has no data rows.");
    const headers = lines[0].split(",").map((h) => h.trim().toLowerCase());
    const stops: StopInput[] = [];
    for (let i = 1; i < lines.length; i++) {
      const cols = lines[i].split(",").map((c) => c.trim());
      const row: Record<string, string> = {};
      headers.forEach((h, idx) => {
        row[h] = cols[idx] || "";
      });
      const lat = Number(row.lat || row.latitude || 0);
      const lng = Number(row.lng || row.lon || row.longitude || 0);
      if (!lat && !lng) continue;
      const demand = Math.max(1, Math.min(30, Number(row.demand || row.packages || 3)));
      stops.push({
        id: row.id || `CSV-${String(i).padStart(2, "0")}`,
        name: row.name || `Uploaded Stop ${i}`,
        zone: row.zone || "Imported",
        lat,
        lng,
        demand,
        packages: demand,
        weight_kg: Number(row.weight_kg || demand * 2.1),
        tw_early_min: Number(row.tw_early_min || 510),
        tw_late_min: Number(row.tw_late_min || 960),
        building_type: (row.building_type as BuildingType) || "commercial",
        floor_level: Number(row.floor_level || 0),
        parking_difficulty: Number(row.parking_difficulty || 0.45),
        cold_chain: ["1", "true", "yes"].includes((row.cold_chain || "").toLowerCase()),
        signature_required: ["1", "true", "yes"].includes((row.signature_required || "").toLowerCase()),
        priority: row.priority === "urgent" || row.priority === "high" ? row.priority : "standard",
        required: true,
        prize: 4000,
        density: 0.6,
        base_service_min: 5,
      });
    }
    if (!stops.length) throw new Error("No valid lat/lng rows found in CSV.");
    return { count: stops.length, stops };
  },

  exportBlob: (runId: string, fmt: "json" | "csv" | "geojson"): string => {
    const run = sessionRuns[runId] || DATA.runs["nagpur-hub"];
    if (fmt === "json") {
      return URL.createObjectURL(new Blob([JSON.stringify(run, null, 2)], { type: "application/json" }));
    }
    if (fmt === "csv") {
      const rows = [
        "route_id,vehicle,vehicle_type,seq,stop_id,stop_name,zone,lat,lng,demand,arrival,departure,tw_window,service_min,slack_min,status,cold_chain,proof_hash",
      ];
      for (const r of run.routes) {
        for (const s of r.stops) {
          rows.push(
            [
              r.route_id, r.vehicle_label, r.vehicle_type, s.seq, s.id, `"${s.name}"`,
              s.zone, s.lat, s.lng, s.demand, s.arrival_label, s.departure_label,
              s.tw_label, s.service_min, s.slack_min, s.status, s.cold_chain, s.proof_hash,
            ].join(",")
          );
        }
      }
      return URL.createObjectURL(new Blob([rows.join("\n")], { type: "text/csv" }));
    }
    const features = [
      ...run.depots.map((d) => ({
        type: "Feature",
        properties: { kind: "depot", id: d.id, name: d.name },
        geometry: { type: "Point", coordinates: [d.lng, d.lat] },
      })),
      ...run.routes.map((r) => ({
        type: "Feature",
        properties: { kind: "route", route_id: r.route_id, vehicle: r.vehicle_label, distance_km: r.distance_km },
        geometry: { type: "LineString", coordinates: r.polyline.map((p) => [p.lng, p.lat]) },
      })),
    ];
    return URL.createObjectURL(
      new Blob([JSON.stringify({ type: "FeatureCollection", features }, null, 2)], {
        type: "application/geo+json",
      })
    );
  },
};
