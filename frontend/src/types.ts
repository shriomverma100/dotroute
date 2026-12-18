export type ViewId = "overview" | "dispatch" | "engine" | "manifest" | "watchtower";
export type WeatherType = "clear" | "fog" | "rain" | "heavy_rain";
export type PresetId = "fast" | "balanced" | "deep";
export type BuildingType = "locker" | "house" | "warehouse" | "commercial" | "apartment" | "hospital";

export interface Depot {
  id: string;
  name: string;
  zone: string;
  lat: number;
  lng: number;
  tw_early_min: number;
  tw_late_min: number;
}

export interface FleetType {
  id: string;
  name: string;
  num_available: number;
  capacity: number;
  fixed_cost: number;
  unit_distance_cost: number;
  unit_duration_cost: number;
  co2_g_per_km: number;
  max_duration_min: number;
  tw_early_min: number;
  tw_late_min: number;
  depot_index?: number;
  profile_color?: string;
}

export interface StopInput {
  id: string;
  name: string;
  zone: string;
  lat: number;
  lng: number;
  demand: number;
  packages: number;
  weight_kg: number;
  tw_early_min: number;
  tw_late_min: number;
  building_type: BuildingType;
  floor_level: number;
  parking_difficulty: number;
  cold_chain: boolean;
  signature_required: boolean;
  priority: "standard" | "high" | "urgent";
  required: boolean;
  prize: number;
  density: number;
  base_service_min: number;
}

export interface ScenarioSummary {
  id: string;
  name: string;
  city: string;
  description: string;
  num_stops: number;
  num_depots: number;
  num_vehicles: number;
  total_demand: number;
  cold_chain_stops: number;
  default_weather: WeatherType;
  default_departure_min: number;
}

export interface ScenarioDetail {
  id: string;
  name: string;
  city: string;
  description: string;
  shift_start_min: number;
  shift_end_min: number;
  default_weather: WeatherType;
  default_departure_min: number;
  depots: Depot[];
  fleet: FleetType[];
  stops: StopInput[];
}

export interface SolverPreset {
  id: PresetId;
  label: string;
  subtitle: string;
  max_runtime_s: number;
  num_iters_no_improvement: number;
  nb_granular: number;
}

export interface RouteStop {
  seq: number;
  id: string;
  name: string;
  zone: string;
  lat: number;
  lng: number;
  demand: number;
  cumulative_load: number;
  weight_kg: number;
  building_type: BuildingType;
  cold_chain: boolean;
  priority: "standard" | "high" | "urgent";
  signature_required: boolean;
  tw_early_min: number;
  tw_late_min: number;
  tw_label: string;
  arrival_min: number;
  arrival_label: string;
  departure_min: number;
  departure_label: string;
  service_min: number;
  base_service_min: number;
  ai_dwell_delta_min: number;
  wait_min: number;
  slack_min: number;
  status: "on_time" | "tight" | "delayed";
  proof_hash: string;
  dwell_confidence: [number, number];
}

export interface RoutePlan {
  route_id: string;
  route_index: number;
  vehicle_type: string;
  vehicle_code: string;
  vehicle_label: string;
  depot_id: string;
  depot_name: string;
  end_depot_id?: string;
  end_depot_name?: string;
  primary_zone: string;
  color: string;
  is_ev: boolean;
  is_feasible: boolean;
  status: "optimal" | "tight" | "delayed";
  load: number;
  capacity: number;
  utilization_pct: number;
  distance_km: number;
  duration_min: number;
  travel_min: number;
  service_min: number;
  wait_min: number;
  start_label: string;
  end_label: string;
  cost_inr: number;
  co2_kg: number;
  cold_chain_stops: number;
  late_stops: number;
  tight_stops: number;
  stop_count: number;
  stops: RouteStop[];
  polyline: { lat: number; lng: number; kind: "depot" | "stop" }[];
}

export interface ConvergencePoint {
  iter: number;
  time_ms: number;
  best_cost: number;
  current_cost: number;
  candidate_cost: number;
  best_feasible: boolean;
  current_feasible: boolean;
}

export interface RunResult {
  run_id: string;
  scenario_id: string;
  scenario_name: string;
  city: string;
  config: {
    preset_id: PresetId;
    weather: WeatherType;
    departure_minute: number;
    departure_label: string;
    ai_traffic: boolean;
    ai_dwell: boolean;
    enforce_tw: boolean;
    enforce_capacity: boolean;
    allow_optional_drop: boolean;
    vehicle_count_override: number | null;
    prefer_ev: boolean;
    seed: number;
  };
  depots: Depot[];
  fleet: FleetType[];
  routes: RoutePlan[];
  unassigned: {
    id: string;
    name: string;
    zone: string;
    demand: number;
    lat: number;
    lng: number;
    prize: number;
    reason: string;
  }[];
  kpis: {
    vehicles_used: number;
    vehicles_available: number;
    stops_served: number;
    stops_total: number;
    stops_unassigned: number;
    total_distance_km: number;
    total_duration_hr: number;
    total_cost_inr: number;
    cost_per_stop_inr: number;
    co2_kg: number;
    avg_utilization_pct: number;
    sla_compliance_pct: number;
    late_stops: number;
    late_minutes: number;
    total_wait_min: number;
    avg_dwell_min: number;
  };
  comparison: {
    baseline: {
      method: string;
      vehicles_used: number;
      stops_served: number;
      stops_unassigned: number;
      total_distance_km: number;
      total_cost_inr: number;
      co2_kg: number;
      late_stops: number;
      late_minutes: number;
    };
    distance_saved_km: number;
    distance_saved_pct: number;
    cost_saved_inr: number;
    cost_saved_pct: number;
    co2_saved_kg: number;
    vehicles_saved: number;
    late_stops_delta: number;
  };
  solver: {
    engine: string;
    algorithm: string;
    preset_id: PresetId;
    preset_label: string;
    runtime_s: number;
    runtime_budget_s: number;
    num_iterations: number;
    is_feasible: boolean;
    seed: number;
    seed_fingerprint: string;
    nb_granular: number;
    penalty_increase: number;
    objective_cost_inr: number;
  };
  traffic: {
    ai_traffic_enabled: boolean;
    weather: WeatherType;
    weather_label: string;
    departure_minute: number;
    diurnal_multiplier: number;
    weather_multiplier: number;
    avg_total_multiplier: number;
    effective_speed_kmh: number;
    congestion_curve: { hour: number; label: string; multiplier: number; avg_speed_kmh: number }[];
  };
  convergence: ConvergencePoint[];
  explainer: {
    headline: string;
    highlights: string[];
    warnings: string[];
    load_spread_pct: number;
    tight_stop_count: number;
    late_stop_count: number;
  };
  analytics: {
    slack_histogram: { label: string; count: number; tone: "alert" | "warn" | "ok" }[];
    zone_distribution: { zone: string; stops: number }[];
    fleet_breakdown: {
      vehicle: string;
      type: string;
      utilization_pct: number;
      distance_km: number;
      stops: number;
      cost_inr: number;
      co2_kg: number;
    }[];
  };
  ai_dwell_model: DwellModelSummary;
  deliveries: Record<string, { delivered: boolean; delivered_at: string | null; proof_hash: string }>;
}

export interface DwellModelSummary {
  algorithm: string;
  samples_trained: number;
  train_rmse_min: number;
  train_r2: number;
  base_dwell_min: number;
  feature_importances: { feature: string; importance_pct: number; standardized_coef: number }[];
}

export interface DwellPrediction {
  predicted_min: number;
  predicted_sec: number;
  confidence_low_min: number;
  confidence_high_min: number;
  baseline_min: number;
  delta_vs_static_min: number;
  building_label: string;
  model_rmse_min: number;
  model_r2: number;
  samples_trained: number;
  attributions: { feature: string; label: string; delta_min: number; input_value: number }[];
}

export interface PyVRPInfo {
  repo_url: string;
  vendored: boolean;
  path: string;
  commit: string;
  commit_summary: string;
  installed_version: string;
  instance_count: string;
}

export interface BenchmarkEntry {
  id: string;
  filename: string;
  source: string;
  name: string;
  category: string;
  description: string;
  available: boolean;
}

export interface BenchmarkResult {
  benchmark: BenchmarkEntry;
  num_clients: number;
  num_depots: number;
  num_vehicle_types: number;
  is_feasible: boolean;
  cost: number;
  num_routes: number;
  num_iterations: number;
  runtime_s: number;
  depots: { idx: number; x: number; y: number }[];
  routes: {
    route_id: string;
    stops: number;
    distance: number;
    load: number;
    points: { x: number; y: number; kind: "depot" | "client" }[];
  }[];
  convergence: { iter: number; best_cost: number; current_cost: number }[];
}

export interface RunSummary {
  id: string;
  created_at: string;
  scenario_id: string;
  scenario_name: string;
  vehicles_used: number;
  total_distance_km: number;
  total_cost_inr: number;
  sla_pct: number;
  distance_saved_pct: number;
  is_feasible: boolean;
  runtime_s: number;
  weather: WeatherType;
}

export interface AICommandResponse {
  understood: boolean;
  summary: string;
  actions: { label: string; kind: string }[];
  patch: Record<string, unknown>;
  new_stops: StopInput[];
  should_solve: boolean;
}
