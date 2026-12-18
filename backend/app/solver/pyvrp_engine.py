from __future__ import annotations

import hashlib
import math
from time import perf_counter
from typing import Any

from pyvrp import IteratedLocalSearchParams, Model, PenaltyParams, SolveParams, stop
from pyvrp.search import NeighbourhoodParams

from app.ai.assistant import generate_route_explanation
from app.ai.dwell_model import dwell_predictor
from app.ai.traffic_model import WeatherType, build_matrices
from app.solver.baseline import solve_greedy_baseline

PRESETS: dict[str, dict[str, Any]] = {
    "fast": {
        "id": "fast",
        "label": "Fast Preview",
        "subtitle": "1.2s runtime budget · rapid route check",
        "max_runtime_s": 1.2,
        "num_iters_no_improvement": 8000,
        "nb_granular": 18,
    },
    "balanced": {
        "id": "balanced",
        "label": "Balanced ILS",
        "subtitle": "3.0s runtime budget · ideal for live dispatch",
        "max_runtime_s": 3.0,
        "num_iters_no_improvement": 45000,
        "nb_granular": 25,
    },
    "deep": {
        "id": "deep",
        "label": "Deep Convergence",
        "subtitle": "7.0s runtime budget · tighter global optimum",
        "max_runtime_s": 7.0,
        "num_iters_no_improvement": 120000,
        "nb_granular": 35,
    },
}

ROUTE_PALETTE = [
    "#181817",  # Obsidian Black
    "#6B8400",  # Acid Olive (high-contrast variant of volt on light stone)
    "#D71921",  # Nothing Signal Red
    "#4B5563",  # Slate Graphite
    "#0F766E",  # Industrial Teal
    "#9A3412",  # Burnt Amber
    "#3730A3",  # Deep Indigo
    "#57534E",  # Warm Stone
]


def _fmt_hhmm(minutes_float: float) -> str:
    total = int(round(minutes_float)) % 1440
    h, m = divmod(total, 60)
    return f"{h:02d}:{m:02d}"


def _downsample_convergence(stats: Any, max_points: int = 120) -> list[dict[str, Any]]:
    data = getattr(stats, "data", [])
    runtimes = getattr(stats, "runtimes", [])
    total = len(data)
    if total == 0:
        return []

    cumulative_t: list[float] = []
    acc = 0.0
    for dt in runtimes:
        acc += float(dt)
        cumulative_t.append(acc)

    step = max(1, total // max_points)
    indices = list(range(0, total, step))
    if indices[-1] != total - 1:
        indices.append(total - 1)

    points: list[dict[str, Any]] = []
    for idx in indices:
        d = data[idx]
        t_ms = round((cumulative_t[idx] if idx < len(cumulative_t) else 0.0) * 1000.0, 1)
        points.append(
            {
                "iter": idx + 1,
                "time_ms": t_ms,
                "best_cost": round(float(d.best_cost), 1),
                "current_cost": round(float(d.current_cost), 1),
                "candidate_cost": round(float(d.candidate_cost), 1),
                "best_feasible": bool(d.best_feas),
                "current_feasible": bool(d.current_feas),
            }
        )
    return points


def _proof_hash(run_id: str, stop_id: str) -> str:
    digest = hashlib.sha256(f"{run_id}:{stop_id}:dotroute".encode("utf-8")).hexdigest()
    return f"0x{digest[:10]}"


def solve_scenario(
    *,
    scenario: dict[str, Any],
    preset_id: str = "balanced",
    weather: WeatherType = "clear",
    departure_minute: int = 510,
    ai_traffic: bool = True,
    ai_dwell: bool = True,
    enforce_tw: bool = True,
    enforce_capacity: bool = True,
    allow_optional_drop: bool = True,
    vehicle_count_override: int | None = None,
    prefer_ev: bool = False,
    seed: int = 42,
    max_runtime_override: float | None = None,
    nb_granular_override: int | None = None,
    penalty_increase_override: float | None = None,
    custom_stops: list[dict[str, Any]] | None = None,
    start_depot_override: dict[str, Any] | None = None,
    end_depot_override: dict[str, Any] | None = None,
) -> dict[str, Any]:
    depots = [dict(d) for d in scenario["depots"]]
    if start_depot_override is not None:
        if depots:
            depots[0] = {**depots[0], **start_depot_override}
        else:
            depots = [dict(start_depot_override)]
    end_depot_idx: int | None = None
    if end_depot_override is not None:
        end_copy = dict(end_depot_override)
        end_copy.setdefault("id", "D-END")
        end_copy.setdefault("name", "End Destination Hub")
        end_copy.setdefault("zone", "Destination")
        end_depot_idx = len(depots)
        depots.append(end_copy)

    stops = list(custom_stops) if custom_stops is not None else list(scenario["stops"])
    fleet = [dict(v) for v in scenario["fleet"]]
    shift_start_min = int(scenario.get("shift_start_min", 480))
    shift_end_min = int(scenario.get("shift_end_min", 1080))

    if not stops:
        raise ValueError("Cannot optimize an empty stop list.")

    # Optional vehicle fleet override from UI or AI command
    if vehicle_count_override is not None and vehicle_count_override >= 1:
        remaining = int(vehicle_count_override)
        # Distribute slots prioritizing EVs if requested
        order = sorted(range(len(fleet)), key=lambda i: fleet[i].get("co2_g_per_km", 150) if prefer_ev else -fleet[i].get("capacity", 30))
        new_counts = [0] * len(fleet)
        idx_cursor = 0
        while remaining > 0:
            fi = order[idx_cursor % len(order)]
            new_counts[fi] += 1
            remaining -= 1
            idx_cursor += 1
        for i, c in enumerate(new_counts):
            fleet[i]["num_available"] = c
        fleet = [v for v in fleet if v["num_available"] > 0]
    elif prefer_ev:
        # Boost EV count and mildly penalize high-emission fixed cost
        for v in fleet:
            if v.get("co2_g_per_km", 150) <= 35:
                v["num_available"] = int(v["num_available"]) + 2
                v["fixed_cost"] = max(200, int(v["fixed_cost"] * 0.85))

    # Build combined location list (depots first, then clients)
    all_locs = [
        {"lat": d["lat"], "lng": d["lng"], "density": 0.65, "is_depot": True}
        for d in depots
    ] + [
        {"lat": s["lat"], "lng": s["lng"], "density": s.get("density", 0.55), "is_depot": False}
        for s in stops
    ]

    # Step 1: AI Traffic & Travel-Time Matrix
    traffic_meta = build_matrices(
        all_locs,
        ai_traffic=ai_traffic,
        weather=weather,
        departure_minute=departure_minute,
    )
    distance_m = traffic_meta.pop("distance_m")
    duration_s = traffic_meta.pop("duration_s")

    # Step 2: AI Dwell-Time Predictions per stop
    dwell_predictions: list[dict[str, Any]] = []
    service_s: list[int] = []
    for st in stops:
        base_min = float(st.get("base_service_min", 5.0))
        pred = dwell_predictor.predict(
            packages=int(st.get("packages", st.get("demand", 2))),
            weight_kg=float(st.get("weight_kg", st.get("demand", 2) * 2.1)),
            building_type=str(st.get("building_type", "house")),
            floor_level=int(st.get("floor_level", 0)),
            parking_difficulty=float(st.get("parking_difficulty", 0.4)),
            cold_chain=bool(st.get("cold_chain", False)),
            weather=weather if ai_dwell else "clear",
            signature_required=bool(st.get("signature_required", False)),
            baseline_min=base_min,
        )
        dwell_predictions.append(pred)
        chosen_sec = pred["predicted_sec"] if ai_dwell else int(round(base_min * 60))
        service_s.append(chosen_sec)

    # Step 3: Build PyVRP Model (0.14.x API)
    # Time units: integer seconds from midnight. Distance units: integer meters.
    # To keep cost numbers readable & accurate: unit_distance_cost scaled per km via edge cost,
    # Wait: PyVRP computes distance * unit_distance_cost, where distance is integer meters.
    # So we feed distance in **meters / 100 = tenths of km (0.1 km units)** OR scale fixed_cost by 1000!
    # Scaling fixed_cost by 1000 and unit_duration_cost by 1000/60 preserves exact INR values to 0.001 precision!
    model = Model()
    depot_locs = []
    pyvrp_depots = []
    dep_start_s = int(max(departure_minute, shift_start_min) * 60)
    dep_end_s = int(max(shift_end_min + 120, departure_minute + 600) * 60)

    for d in depots:
        loc = model.add_location(x=int(round(d["lng"] * 100000)), y=int(round(d["lat"] * 100000)), name=d["id"])
        depot_locs.append(loc)
        dep = model.add_depot(
            location=loc,
            tw_early=dep_start_s,
            tw_late=max(dep_end_s, int(d.get("tw_late_min", 1140)) * 60),
            name=d["name"],
        )
        pyvrp_depots.append(dep)

    client_locs = []
    for idx, st in enumerate(stops):
        loc = model.add_location(x=int(round(st["lng"] * 100000)), y=int(round(st["lat"] * 100000)), name=st["id"])
        client_locs.append(loc)
        is_req = True if not allow_optional_drop else bool(st.get("required", True))
        tw1 = int(st.get("tw_early_min", shift_start_min)) * 60 if enforce_tw else dep_start_s
        tw2 = int(st.get("tw_late_min", shift_end_min)) * 60 if enforce_tw else dep_end_s
        model.add_client(
            location=loc,
            delivery=int(st["demand"]),
            service_duration=service_s[idx],
            tw_early=tw1,
            tw_late=max(tw1 + 60, tw2),
            prize=int(st.get("prize", 4000)) * 1000 if not is_req else 0,
            required=is_req,
            name=st["name"],
        )

    # Register edges (full asymmetric matrix in meters & seconds)
    all_pyvrp_locs = depot_locs + client_locs
    n_locs = len(all_pyvrp_locs)
    for i in range(n_locs):
        for j in range(n_locs):
            if i == j:
                continue
            model.add_edge(
                all_pyvrp_locs[i],
                all_pyvrp_locs[j],
                distance=max(1, int(distance_m[i][j])),
                duration=max(1, int(duration_s[i][j])),
            )

    # Add vehicle types (scaled cost units: 1 unit = 0.001 INR so INR/km maps directly to int!)
    total_demand = sum(int(st["demand"]) for st in stops)
    for vt in fleet:
        dep_idx = int(vt.get("depot_index", 0))
        dep_idx = max(0, min(len(pyvrp_depots) - 1, dep_idx))
        target_end_idx = end_depot_idx if end_depot_idx is not None else dep_idx
        cap = int(vt["capacity"]) if enforce_capacity else max(total_demand + 10, 500)
        fixed_scaled = int(round(float(vt.get("fixed_cost", 800)) * 1000))
        dist_cost_per_m = int(round(float(vt.get("unit_distance_cost", 12))))  # 1 INR/km == 1 * 0.001 INR/m
        dur_cost_per_s = int(round(float(vt.get("unit_duration_cost", 2)) * 1000 / 60.0))
        vt_tw_early = max(dep_start_s, int(vt.get("tw_early_min", shift_start_min)) * 60)
        vt_tw_late = max(vt_tw_early + 3600, int(vt.get("tw_late_min", shift_end_min)) * 60)
        shift_s = int(vt.get("max_duration_min", 420)) * 60

        model.add_vehicle_type(
            num_available=int(vt["num_available"]),
            capacity=cap,
            start_depot=pyvrp_depots[dep_idx],
            end_depot=pyvrp_depots[target_end_idx],
            fixed_cost=fixed_scaled,
            tw_early=vt_tw_early,
            tw_late=vt_tw_late,
            shift_duration=shift_s,
            unit_distance_cost=max(1, dist_cost_per_m),
            unit_duration_cost=max(0, dur_cost_per_s),
            name=vt["name"],
        )

    # Step 4: Configure PyVRP Iterated Local Search params
    preset = PRESETS.get(preset_id, PRESETS["balanced"])
    runtime_budget = float(max_runtime_override if max_runtime_override is not None else preset["max_runtime_s"])
    runtime_budget = max(0.3, min(15.0, runtime_budget))
    nb_gran = int(nb_granular_override if nb_granular_override is not None else preset["nb_granular"])
    nb_gran = max(5, min(60, nb_gran))
    pen_inc = float(penalty_increase_override if penalty_increase_override is not None else 1.5)
    pen_inc = max(1.05, min(3.0, pen_inc))

    solve_params = SolveParams(
        ils=IteratedLocalSearchParams(
            num_iters_no_improvement=int(preset["num_iters_no_improvement"]),
        ),
        penalty=PenaltyParams(
            penalty_increase=pen_inc,
            max_penalty=10_000_000.0,
        ),
        neighbourhood=NeighbourhoodParams(
            num_neighbours=min(nb_gran, max(1, len(stops))),
        ),
    )

    t0 = perf_counter()
    res = model.solve(
        stop=stop.MaxRuntime(runtime_budget),
        seed=int(seed),
        params=solve_params,
        collect_stats=True,
        display=False,
    )
    elapsed_s = round(perf_counter() - t0, 3)

    # Step 5: Compute Naive Greedy Baseline on EXACT SAME matrix for honest comparison
    baseline = solve_greedy_baseline(
        num_depots=len(depots),
        stops=stops,
        fleet=fleet,
        distance_m=distance_m,
        duration_s=duration_s,
        service_s=service_s,
        shift_start_min=departure_minute,
        enforce_tw=enforce_tw,
        enforce_capacity=enforce_capacity,
    )

    # Step 6: Extract detailed routes, stop schedules, SLA slack, CO2 & cost
    scen_key = scenario["id"]
    raw_run_key = f"{scen_key}:{seed}:{departure_minute}:{weather}:{perf_counter()}".encode()
    run_id = f"RUN-{hashlib.md5(raw_run_key).hexdigest()[:6].upper()}"

    visited_stop_indices: set[int] = set()
    routes_out: list[dict[str, Any]] = []
    total_dist_m = 0
    total_dur_s = 0
    total_cost_inr = 0.0
    total_co2_g = 0.0
    total_wait_min = 0.0
    total_late_stops = 0
    total_late_min = 0.0
    on_time_stops = 0
    total_stops_served = 0
    zone_counts: dict[str, int] = {}
    slack_values: list[float] = []

    best_sol = res.best
    for r_idx, route in enumerate(best_sol.routes()):
        vt_idx = route.vehicle_type()
        vt = fleet[vt_idx]
        dep_idx = route.start_depot()
        end_dep_idx = route.end_depot()
        depot_info = depots[dep_idx]
        end_depot_info = depots[end_dep_idx] if 0 <= end_dep_idx < len(depots) else depot_info
        color = ROUTE_PALETTE[r_idx % len(ROUTE_PALETTE)]

        schedule = route.schedule()
        r_stops: list[dict[str, Any]] = []
        polyline: list[dict[str, float]] = [
            {"lat": depot_info["lat"], "lng": depot_info["lng"], "kind": "depot"}
        ]
        cum_load = 0
        r_late = 0
        r_tight = 0
        r_cold = 0

        for seq_i, visit in enumerate(schedule):
            if not visit.is_client():
                continue
            c_idx = int(visit.idx)
            if c_idx < 0 or c_idx >= len(stops):
                continue
            visited_stop_indices.add(c_idx)
            st = stops[c_idx]
            pred = dwell_predictions[c_idx]
            arr_min = visit.start_time / 60.0
            end_min = visit.end_time / 60.0
            wait_min = visit.wait_duration / 60.0
            warp_min = visit.time_warp / 60.0
            svc_min = service_s[c_idx] / 60.0
            tw_early = float(st["tw_early_min"])
            tw_late = float(st["tw_late_min"])
            slack_min = round(tw_late - (arr_min + warp_min), 1) if enforce_tw else 120.0
            if warp_min > 0.05 or (enforce_tw and slack_min < 0):
                status = "delayed"
                r_late += 1
                total_late_stops += 1
                total_late_min += max(warp_min, abs(min(0.0, slack_min)))
            elif enforce_tw and slack_min <= 15.0:
                status = "tight"
                r_tight += 1
                on_time_stops += 1
            else:
                status = "on_time"
                on_time_stops += 1

            cum_load += int(st["demand"])
            if st.get("cold_chain"):
                r_cold += 1
            total_wait_min += wait_min
            total_stops_served += 1
            zone = str(st.get("zone", "Core"))
            zone_counts[zone] = zone_counts.get(zone, 0) + 1
            slack_values.append(round(slack_min, 1))

            polyline.append({"lat": st["lat"], "lng": st["lng"], "kind": "stop"})

            r_stops.append(
                {
                    "seq": len(r_stops) + 1,
                    "id": st["id"],
                    "name": st["name"],
                    "zone": zone,
                    "lat": st["lat"],
                    "lng": st["lng"],
                    "demand": int(st["demand"]),
                    "cumulative_load": cum_load,
                    "weight_kg": st.get("weight_kg", 0.0),
                    "building_type": st.get("building_type", "house"),
                    "cold_chain": bool(st.get("cold_chain", False)),
                    "priority": st.get("priority", "standard"),
                    "signature_required": bool(st.get("signature_required", False)),
                    "tw_early_min": int(tw_early),
                    "tw_late_min": int(tw_late),
                    "tw_label": f"{_fmt_hhmm(tw_early)}–{_fmt_hhmm(tw_late)}",
                    "arrival_min": round(arr_min, 1),
                    "arrival_label": _fmt_hhmm(arr_min),
                    "departure_min": round(end_min, 1),
                    "departure_label": _fmt_hhmm(end_min),
                    "service_min": round(svc_min, 1),
                    "base_service_min": float(st.get("base_service_min", 5.0)),
                    "ai_dwell_delta_min": round(svc_min - float(st.get("base_service_min", 5.0)), 1),
                    "wait_min": round(wait_min, 1),
                    "slack_min": slack_min,
                    "status": status,
                    "proof_hash": _proof_hash(run_id, st["id"]),
                    "dwell_confidence": [pred["confidence_low_min"], pred["confidence_high_min"]],
                }
            )

        polyline.append({"lat": end_depot_info["lat"], "lng": end_depot_info["lng"], "kind": "depot"})

        r_dist_m = int(route.distance())
        r_dist_km = r_dist_m / 1000.0
        r_dur_s = int(route.duration())
        r_dur_min = r_dur_s / 60.0
        r_load = sum(route.delivery()) if route.delivery() else cum_load
        r_cap = int(vt["capacity"])
        util_pct = round((r_load / max(r_cap, 1)) * 100.0, 1)
        r_co2_kg = round(r_dist_km * float(vt.get("co2_g_per_km", 160)) / 1000.0, 2)
        r_cost_inr = round(
            float(vt.get("fixed_cost", 800))
            + r_dist_km * float(vt.get("unit_distance_cost", 12))
            + r_dur_min * float(vt.get("unit_duration_cost", 2)),
            0,
        )

        # Dominant zone for table label
        zones_in_route = [s["zone"] for s in r_stops]
        dom_zone = max(set(zones_in_route), key=zones_in_route.count) if zones_in_route else depot_info["zone"]

        route_status = "delayed" if r_late > 0 else "tight" if r_tight > 0 else "optimal"

        total_dist_m += r_dist_m
        total_dur_s += r_dur_s
        total_cost_inr += r_cost_inr
        total_co2_g += r_co2_kg * 1000.0

        routes_out.append(
            {
                "route_id": f"R-{r_idx + 1:02d}",
                "route_index": r_idx,
                "vehicle_type": vt["name"],
                "vehicle_code": vt["id"],
                "vehicle_label": f"{vt['id'].replace('VT-', '')}-{r_idx + 1:02d}",
                "depot_id": depot_info["id"],
                "depot_name": depot_info["name"],
                "end_depot_id": end_depot_info["id"],
                "end_depot_name": end_depot_info["name"],
                "primary_zone": dom_zone,
                "color": color,
                "is_ev": float(vt.get("co2_g_per_km", 160)) <= 35,
                "is_feasible": bool(route.is_feasible()),
                "status": route_status,
                "load": int(r_load),
                "capacity": r_cap,
                "utilization_pct": util_pct,
                "distance_km": round(r_dist_km, 2),
                "duration_min": round(r_dur_min, 1),
                "travel_min": round(route.travel_duration() / 60.0, 1),
                "service_min": round(route.service_duration() / 60.0, 1),
                "wait_min": round(route.wait_duration() / 60.0, 1),
                "start_label": _fmt_hhmm(route.start_time() / 60.0),
                "end_label": _fmt_hhmm(route.end_time() / 60.0),
                "cost_inr": r_cost_inr,
                "co2_kg": r_co2_kg,
                "cold_chain_stops": r_cold,
                "late_stops": r_late,
                "tight_stops": r_tight,
                "stop_count": len(r_stops),
                "stops": r_stops,
                "polyline": polyline,
            }
        )

    unassigned = [
        {
            "id": st["id"],
            "name": st["name"],
            "zone": st["zone"],
            "demand": st["demand"],
            "lat": st["lat"],
            "lng": st["lng"],
            "prize": st.get("prize", 0),
            "reason": "Optional stop skipped (detour cost exceeded prize)" if not st.get("required", True) else "Capacity or shift limit reached",
        }
        for i, st in enumerate(stops)
        if i not in visited_stop_indices
    ]

    total_dist_km = round(total_dist_m / 1000.0, 2)
    total_co2_kg = round(total_co2_g / 1000.0, 2)
    sla_pct = round((on_time_stops / max(total_stops_served, 1)) * 100.0, 1)
    avg_util = round(sum(r["utilization_pct"] for r in routes_out) / max(len(routes_out), 1), 1)

    # Honest deltas vs Greedy Baseline
    dist_saved_km = round(baseline["total_distance_km"] - total_dist_km, 2)
    dist_saved_pct = round((dist_saved_km / max(baseline["total_distance_km"], 0.01)) * 100.0, 1)
    cost_saved_inr = round(baseline["total_cost_inr"] - total_cost_inr, 0)
    cost_saved_pct = round((cost_saved_inr / max(baseline["total_cost_inr"], 1.0)) * 100.0, 1)
    co2_saved_kg = round(baseline["co2_kg"] - total_co2_kg, 2)
    veh_saved = baseline["vehicles_used"] - len(routes_out)

    comparison = {
        "baseline": baseline,
        "distance_saved_km": dist_saved_km,
        "distance_saved_pct": dist_saved_pct,
        "cost_saved_inr": cost_saved_inr,
        "cost_saved_pct": cost_saved_pct,
        "co2_saved_kg": co2_saved_kg,
        "vehicles_saved": veh_saved,
        "late_stops_delta": baseline["late_stops"] - total_late_stops,
    }

    convergence = _downsample_convergence(res.stats)
    # Rescale PyVRP raw cost (0.001 INR units) to INR for clean chart axes
    for pt in convergence:
        pt["best_cost"] = round(pt["best_cost"] / 1000.0, 0)
        pt["current_cost"] = round(pt["current_cost"] / 1000.0, 0)
        pt["candidate_cost"] = round(pt["candidate_cost"] / 1000.0, 0)

    # Build slack histogram buckets
    slack_buckets = [
        {"label": "Late (<0m)", "count": sum(1 for x in slack_values if x < 0), "tone": "alert"},
        {"label": "0–15m", "count": sum(1 for x in slack_values if 0 <= x <= 15), "tone": "warn"},
        {"label": "15–45m", "count": sum(1 for x in slack_values if 15 < x <= 45), "tone": "ok"},
        {"label": "45–90m", "count": sum(1 for x in slack_values if 45 < x <= 90), "tone": "ok"},
        {"label": "90m+", "count": sum(1 for x in slack_values if x > 90), "tone": "ok"},
    ]

    solver_meta = {
        "engine": "PyVRP 0.14.1",
        "algorithm": "Iterated Local Search (Granular 2-opt/Swap/Relocate)",
        "preset_id": preset["id"],
        "preset_label": preset["label"],
        "runtime_s": elapsed_s,
        "runtime_budget_s": runtime_budget,
        "num_iterations": int(res.num_iterations),
        "is_feasible": bool(res.is_feasible()),
        "seed": int(seed),
        "seed_fingerprint": f"0x{hashlib.sha1(f'{seed}:{nb_gran}:{pen_inc}'.encode()).hexdigest()[:8]}",
        "nb_granular": nb_gran,
        "penalty_increase": pen_inc,
        "objective_cost_inr": round(total_cost_inr, 0),
    }

    kpis = {
        "vehicles_used": len(routes_out),
        "vehicles_available": sum(int(v["num_available"]) for v in fleet),
        "stops_served": total_stops_served,
        "stops_total": len(stops),
        "stops_unassigned": len(unassigned),
        "total_distance_km": total_dist_km,
        "total_duration_hr": round(total_dur_s / 3600.0, 2),
        "total_cost_inr": round(total_cost_inr, 0),
        "cost_per_stop_inr": round(total_cost_inr / max(total_stops_served, 1), 0),
        "co2_kg": total_co2_kg,
        "avg_utilization_pct": avg_util,
        "sla_compliance_pct": sla_pct,
        "late_stops": total_late_stops,
        "late_minutes": round(total_late_min, 1),
        "total_wait_min": round(total_wait_min, 1),
        "avg_dwell_min": round(sum(service_s) / max(len(service_s), 1) / 60.0, 1),
    }

    explainer = generate_route_explanation(
        routes=routes_out,
        unassigned=unassigned,
        comparison=comparison,
        traffic_meta=traffic_meta,
        ai_dwell_enabled=ai_dwell,
        solver_meta=solver_meta,
    )

    return {
        "run_id": run_id,
        "scenario_id": scenario["id"],
        "scenario_name": scenario["name"],
        "city": scenario["city"],
        "config": {
            "preset_id": preset["id"],
            "weather": weather,
            "departure_minute": departure_minute,
            "departure_label": _fmt_hhmm(departure_minute),
            "ai_traffic": ai_traffic,
            "ai_dwell": ai_dwell,
            "enforce_tw": enforce_tw,
            "enforce_capacity": enforce_capacity,
            "allow_optional_drop": allow_optional_drop,
            "vehicle_count_override": vehicle_count_override,
            "prefer_ev": prefer_ev,
            "seed": seed,
        },
        "depots": depots,
        "fleet": fleet,
        "routes": routes_out,
        "unassigned": unassigned,
        "kpis": kpis,
        "comparison": comparison,
        "solver": solver_meta,
        "traffic": traffic_meta,
        "convergence": convergence,
        "explainer": explainer,
        "analytics": {
            "slack_histogram": slack_buckets,
            "zone_distribution": [
                {"zone": z, "stops": c}
                for z, c in sorted(zone_counts.items(), key=lambda x: -x[1])
            ],
            "fleet_breakdown": [
                {
                    "vehicle": r["vehicle_label"],
                    "type": r["vehicle_type"],
                    "utilization_pct": r["utilization_pct"],
                    "distance_km": r["distance_km"],
                    "stops": r["stop_count"],
                    "cost_inr": r["cost_inr"],
                    "co2_kg": r["co2_kg"],
                }
                for r in routes_out
            ],
        },
        "ai_dwell_model": dwell_predictor.model_summary(),
        "deliveries": {},
    }
