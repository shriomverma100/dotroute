from __future__ import annotations

from typing import Any


def solve_greedy_baseline(
    *,
    num_depots: int,
    stops: list[dict[str, Any]],
    fleet: list[dict[str, Any]],
    distance_m: list[list[int]],
    duration_s: list[list[int]],
    service_s: list[int],
    shift_start_min: int,
    enforce_tw: bool = True,
    enforce_capacity: bool = True,
) -> dict[str, Any]:
    """
    Honest Naive Baseline: Earliest-Deadline + Nearest-Neighbor greedy insertion.
    Used strictly as the before-optimization benchmark against PyVRP on the EXACT
    same AI distance/duration matrix and constraints.
    """
    unvisited = [idx for idx, st in enumerate(stops) if st.get("required", True)]
    # Expand individual vehicle slots
    vehicles: list[dict[str, Any]] = []
    for vt in fleet:
        for k in range(int(vt["num_available"])):
            vehicles.append(
                {
                    "vt": vt,
                    "slot": k,
                    "depot_idx": int(vt.get("depot_index", 0)),
                    "load": 0,
                    "cur_loc": int(vt.get("depot_index", 0)),
                    "cur_time_s": int(max(shift_start_min, vt.get("tw_early_min", shift_start_min)) * 60),
                    "dist_m": 0,
                    "late_stops": 0,
                    "late_min": 0.0,
                    "stop_indices": [],
                }
            )

    total_dist_m = 0
    total_cost = 0.0
    total_co2_g = 0.0
    total_late_stops = 0
    total_late_min = 0.0
    used_vehicles = 0

    for v in vehicles:
        if not unvisited:
            break
        cap = int(v["vt"]["capacity"]) if enforce_capacity else 10**6
        max_dur_s = int(v["vt"].get("max_duration_min", 480)) * 60
        start_time_s = v["cur_time_s"]

        while unvisited:
            cur = v["cur_loc"]
            best_pos = -1
            best_score = float("inf")

            for pos, s_idx in enumerate(unvisited):
                st = stops[s_idx]
                loc_idx = num_depots + s_idx
                if enforce_capacity and v["load"] + int(st["demand"]) > cap:
                    continue

                travel_s = duration_s[cur][loc_idx]
                dist = distance_m[cur][loc_idx]
                arr_s = v["cur_time_s"] + travel_s
                tw_early_s = int(st["tw_early_min"]) * 60
                tw_late_s = int(st["tw_late_min"]) * 60
                start_svc_s = max(arr_s, tw_early_s) if enforce_tw else arr_s
                return_s = start_svc_s + service_s[s_idx] + duration_s[loc_idx][v["depot_idx"]]
                if return_s - start_time_s > max_dur_s and v["stop_indices"]:
                    continue

                lateness_s = max(0, arr_s - tw_late_s) if enforce_tw else 0
                # Naive weighted score: distance + small urgency nudge (no lookahead or 2-opt)
                score = dist * 1.0 + (tw_late_s - start_time_s) * 0.04 + lateness_s * 1.8
                if score < best_score:
                    best_score = score
                    best_pos = pos

            if best_pos == -1:
                break

            s_idx = unvisited.pop(best_pos)
            st = stops[s_idx]
            loc_idx = num_depots + s_idx
            travel_s = duration_s[cur][loc_idx]
            dist = distance_m[cur][loc_idx]
            arr_s = v["cur_time_s"] + travel_s
            tw_early_s = int(st["tw_early_min"]) * 60
            tw_late_s = int(st["tw_late_min"]) * 60
            if enforce_tw and arr_s > tw_late_s:
                v["late_stops"] += 1
                v["late_min"] += (arr_s - tw_late_s) / 60.0
            start_svc_s = max(arr_s, tw_early_s) if enforce_tw else arr_s

            v["dist_m"] += dist
            v["load"] += int(st["demand"])
            v["cur_time_s"] = start_svc_s + service_s[s_idx]
            v["cur_loc"] = loc_idx
            v["stop_indices"].append(s_idx)

        if v["stop_indices"]:
            # Return leg
            v["dist_m"] += distance_m[v["cur_loc"]][v["depot_idx"]]
            v["cur_time_s"] += duration_s[v["cur_loc"]][v["depot_idx"]]
            route_km = v["dist_m"] / 1000.0
            route_dur_min = (v["cur_time_s"] - start_time_s) / 60.0
            used_vehicles += 1
            total_dist_m += v["dist_m"]
            total_late_stops += v["late_stops"]
            total_late_min += v["late_min"]
            total_co2_g += route_km * float(v["vt"].get("co2_g_per_km", 160))
            total_cost += (
                float(v["vt"].get("fixed_cost", 800))
                + route_km * float(v["vt"].get("unit_distance_cost", 12))
                + route_dur_min * float(v["vt"].get("unit_duration_cost", 2))
                + v["late_min"] * 25.0
            )

    return {
        "method": "Naive Greedy (Nearest-Neighbor + EDD)",
        "vehicles_used": used_vehicles,
        "stops_served": sum(len(v["stop_indices"]) for v in vehicles),
        "stops_unassigned": len(unvisited),
        "total_distance_km": round(total_dist_m / 1000.0, 2),
        "total_cost_inr": round(total_cost, 0),
        "co2_kg": round(total_co2_g / 1000.0, 2),
        "late_stops": total_late_stops,
        "late_minutes": round(total_late_min, 1),
    }
