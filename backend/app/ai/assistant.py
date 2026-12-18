from __future__ import annotations

import re
from typing import Any


def parse_dispatch_command(prompt: str, current_config: dict[str, Any]) -> dict[str, Any]:
    """
    Deterministic natural-language dispatch parser that converts plain-English
    operator instructions into structured PyVRP & AI simulation updates.
    """
    text = prompt.strip().lower()
    actions: list[dict[str, str]] = []
    patch: dict[str, Any] = {}
    new_stops: list[dict[str, Any]] = []

    # Weather detection
    if any(k in text for k in ["heavy rain", "monsoon", "storm", "flood", "downpour"]):
        patch["weather"] = "heavy_rain"
        actions.append({"label": "Weather set to Monsoon slowdown (1.52x travel)", "kind": "weather"})
    elif any(k in text for k in ["rain", "wet", "drizzle", "shower"]):
        patch["weather"] = "rain"
        actions.append({"label": "Weather set to Wet urban roads (1.28x travel)", "kind": "weather"})
    elif any(k in text for k in ["fog", "haze", "mist"]):
        patch["weather"] = "fog"
        actions.append({"label": "Weather set to Low visibility / fog (1.18x travel)", "kind": "weather"})
    elif any(k in text for k in ["clear", "sunny", "dry", "normal weather"]):
        patch["weather"] = "clear"
        actions.append({"label": "Weather cleared to baseline surface (1.00x)", "kind": "weather"})

    # Time of day detection
    m_time = re.search(r"\b(\d{1,2})(?::(\d{2}))?\s*(am|pm)?\b", text)
    if any(k in text for k in ["rush", "evening peak", "peak hour"]):
        patch["departure_minute"] = 1110  # 18:30
        actions.append({"label": "Departure shifted to 18:30 evening peak", "kind": "time"})
    elif any(k in text for k in ["morning peak", "morning rush"]):
        patch["departure_minute"] = 570  # 09:30
        actions.append({"label": "Departure shifted to 09:30 morning peak", "kind": "time"})
    elif any(k in text for k in ["lunch", "midday", "afternoon"]):
        patch["departure_minute"] = 810  # 13:30
        actions.append({"label": "Departure shifted to 13:30 midday plateau", "kind": "time"})
    elif m_time and any(k in text for k in ["at ", "start", "depart", "leave", "shift", "am", "pm"]):
        hr = int(m_time.group(1))
        mn = int(m_time.group(2) or 0)
        ampm = m_time.group(3)
        if ampm == "pm" and hr < 12:
            hr += 12
        elif ampm == "am" and hr == 12:
            hr = 0
        if 5 <= hr <= 22 and 0 <= mn < 60:
            patch["departure_minute"] = hr * 60 + mn
            actions.append({"label": f"Departure shifted to {hr:02d}:{mn:02d}", "kind": "time"})

    # Solver preset / runtime budget
    if any(k in text for k in ["deep", "thorough", "max quality", "convergence", "best"]):
        patch["preset"] = "deep"
        actions.append({"label": "Solver preset switched to Deep Convergence (8s)", "kind": "solver"})
    elif any(k in text for k in ["fast", "quick", "preview", "instant"]):
        patch["preset"] = "fast"
        actions.append({"label": "Solver preset switched to Fast Preview (1.5s)", "kind": "solver"})
    elif any(k in text for k in ["balanced", "default", "standard"]):
        patch["preset"] = "balanced"
        actions.append({"label": "Solver preset switched to Balanced Search (3.5s)", "kind": "solver"})

    # Vehicle count override
    m_veh = re.search(r"\b(\d{1,2})\s*(?:ev\s*)?(?:van|vans|vehicle|vehicles|truck|trucks|scooter|scooters|bike|bikes)\b", text)
    if m_veh:
        count = max(1, min(14, int(m_veh.group(1))))
        patch["vehicle_count_override"] = count
        actions.append({"label": f"Fleet limit adjusted to {count} vehicles", "kind": "fleet"})

    # EV preference
    if any(k in text for k in ["ev only", "electric", "zero emission", "green"]):
        patch["prefer_ev"] = True
        actions.append({"label": "Prioritizing EV fleet profile & low CO2", "kind": "fleet"})

    # Constraints toggles
    if any(k in text for k in ["disable ai", "no ai", "static time", "without ai"]):
        patch["ai_traffic"] = False
        patch["ai_dwell"] = False
        actions.append({"label": "AI traffic & dwell predictors disabled (static matrix)", "kind": "ai"})
    elif any(k in text for k in ["enable ai", "with ai", "smart traffic", "predict dwell"]):
        patch["ai_traffic"] = True
        patch["ai_dwell"] = True
        actions.append({"label": "AI traffic & dwell predictors enabled", "kind": "ai"})

    if any(k in text for k in ["ignore time window", "no time window", "relax window", "drop tw"]):
        patch["enforce_tw"] = False
        actions.append({"label": "Time-window constraints relaxed", "kind": "constraint"})
    elif any(k in text for k in ["strict time window", "enforce tw", "enforce window", "tight sla"]):
        patch["enforce_tw"] = True
        actions.append({"label": "Time-window constraints strictly enforced", "kind": "constraint"})

    # Scenario switch
    if "bengaluru" in text or "koramangala" in text:
        patch["scenario_id"] = "bengaluru-ev"
        actions.append({"label": "Scenario switched to Bengaluru Koramangala EV", "kind": "scenario"})
    elif "stress" in text or "medical" in text or "cold-chain scenario" in text:
        patch["scenario_id"] = "tw-stress"
        actions.append({"label": "Scenario switched to Cold-Chain SLA Stress", "kind": "scenario"})
    elif "dual" in text or "multi-depot" in text or "hybrid" in text:
        patch["scenario_id"] = "mixed-fleet"
        actions.append({"label": "Scenario switched to Dual-Depot Hybrid Fleet", "kind": "scenario"})
    elif "nagpur" in text:
        patch["scenario_id"] = "nagpur-hub"
        actions.append({"label": "Scenario switched to Nagpur Central Hub", "kind": "scenario"})

    # Add synthetic urgent stop(s)
    m_add = re.search(
        r"add\s+(\d)?\s*((?:(?:urgent|cold-chain|cold chain|priority|express)\s+)*)stops?",
        text,
    )
    if m_add:
        qty = int(m_add.group(1) or 1)
        qty = max(1, min(5, qty))
        tags = (m_add.group(2) or "").strip()
        is_urgent = any(t in tags for t in ("urgent", "priority", "express"))
        is_cold = ("cold" in text) or ("pharma" in text) or ("clinic" in text)
        base_lat = float(current_config.get("center_lat", 21.1458))
        base_lng = float(current_config.get("center_lng", 79.0882))
        dep_min = int(patch.get("departure_minute", current_config.get("departure_minute", 540)))
        zone = "East" if "east" in text else "West" if "west" in text else "North" if "north" in text else "South" if "south" in text else "Central"
        offsets = {
            "East": (0.004, 0.032),
            "West": (0.002, -0.031),
            "North": (0.028, 0.005),
            "South": (-0.029, -0.004),
            "Central": (0.009, 0.008),
        }
        dlat, dlng = offsets[zone]
        for k in range(qty):
            new_stops.append(
                {
                    "id": f"AI-{k+1:02d}",
                    "name": f"Priority {zone} Drop #{k+1}" if is_urgent else f"Dynamic {zone} Stop #{k+1}",
                    "zone": zone,
                    "lat": round(base_lat + dlat + (k - 0.5) * 0.007, 6),
                    "lng": round(base_lng + dlng + ((k % 2) - 0.5) * 0.008, 6),
                    "demand": 4 if is_urgent else 3,
                    "packages": 4 if is_urgent else 3,
                    "weight_kg": 9.5 if is_cold else 7.2,
                    "tw_early_min": dep_min + 25,
                    "tw_late_min": dep_min + (105 if is_urgent else 210),
                    "building_type": "hospital" if is_cold else "commercial",
                    "floor_level": 2 if is_cold else 3,
                    "parking_difficulty": 0.65,
                    "cold_chain": is_cold,
                    "signature_required": is_urgent,
                    "priority": "urgent" if is_urgent else "standard",
                    "required": True,
                    "prize": 6000 if is_urgent else 3500,
                    "density": 0.72,
                    "base_service_min": 5,
                }
            )
        actions.append(
            {
                "label": f"Added {qty} {'cold-chain ' if is_cold else ''}{'urgent ' if is_urgent else ''}stop(s) in {zone} zone",
                "kind": "stop",
            }
        )

    should_solve = any(k in text for k in ["run", "solve", "optimize", "recompute", "dispatch", "simulate"])

    if not actions:
        return {
            "understood": False,
            "summary": "Try instructions like: 'Simulate heavy rain at 6pm with 5 vans and solve' or 'Add 2 urgent cold-chain stops in east zone'.",
            "actions": [],
            "patch": {},
            "new_stops": [],
            "should_solve": False,
        }

    return {
        "understood": True,
        "summary": f"Applied {len(actions)} operational directive{'s' if len(actions) != 1 else ''}" + (" and queued PyVRP re-solve." if should_solve else "."),
        "actions": actions,
        "patch": patch,
        "new_stops": new_stops,
        "should_solve": should_solve,
    }


def generate_route_explanation(
    *,
    routes: list[dict[str, Any]],
    unassigned: list[dict[str, Any]],
    comparison: dict[str, Any],
    traffic_meta: dict[str, Any],
    ai_dwell_enabled: bool,
    solver_meta: dict[str, Any],
) -> dict[str, Any]:
    """
    Produces concise, engineering-grade explanations of what PyVRP did and why.
    """
    highlights: list[str] = []
    warnings: list[str] = []

    dist_pct = comparison.get("distance_saved_pct", 0.0)
    cost_pct = comparison.get("cost_saved_pct", 0.0)
    veh_delta = comparison.get("vehicles_saved", 0)
    co2_kg = comparison.get("co2_saved_kg", 0.0)

    if dist_pct > 0:
        highlights.append(
            f"PyVRP cut total route distance by {dist_pct:.1f}% ({comparison.get('distance_saved_km', 0):.1f} km saved) relative to the greedy nearest-neighbor baseline."
        )
    else:
        highlights.append(
            "Solution matched tight feasibility boundaries; distance is bounded by strict time-window sequencing."
        )

    if veh_delta > 0:
        highlights.append(
            f"Consolidated workload onto {veh_delta} fewer active vehicle(s), cutting fixed dispatch overhead and total cost by {cost_pct:.1f}%."
        )
    elif cost_pct > 0:
        highlights.append(f"Lowered total dispatch cost by {cost_pct:.1f}% through tighter stop clustering and balanced vehicle assignment.")

    if co2_kg > 0:
        highlights.append(f"Reduced projected fleet emissions by {co2_kg:.2f} kg CO2 on this run.")

    if traffic_meta.get("ai_traffic_enabled"):
        highlights.append(
            f"Applied diurnal + {traffic_meta.get('weather', 'clear')} traffic multiplier ({traffic_meta.get('avg_total_multiplier', 1.0):.2f}x avg, ~{traffic_meta.get('effective_speed_kmh', 25)} km/h effective speed)."
        )

    if ai_dwell_enabled:
        highlights.append("Service durations were dynamically predicted by the Ridge Regression dwell model using building type, floor, cargo weight, and parking friction.")

    # Identify tightest route & SLA risks
    tight_stops = []
    late_stops = []
    for r in routes:
        for st in r["stops"]:
            if st["slack_min"] < 0:
                late_stops.append((r["vehicle_label"], st["name"], abs(st["slack_min"])))
            elif st["slack_min"] <= 15:
                tight_stops.append((r["vehicle_label"], st["name"], st["slack_min"]))

    if late_stops:
        worst = max(late_stops, key=lambda x: x[2])
        warnings.append(
            f"{len(late_stops)} stop(s) breached their time window; worst delay is {worst[2]:.1f} min at {worst[1]} ({worst[0]})."
        )
    if tight_stops:
        warnings.append(
            f"{len(tight_stops)} stop(s) operate within a 15-minute SLA buffer — weather spikes could push them late."
        )
    if unassigned:
        warnings.append(
            f"{len(unassigned)} optional stop(s) were skipped because their marginal detour exceeded their assigned prize/capacity."
        )

    max_util = max((r["utilization_pct"] for r in routes), default=0)
    min_util = min((r["utilization_pct"] for r in routes), default=0)
    if max_util >= 92:
        warnings.append(f"Peak vehicle load reached {max_util:.0f}% capacity — consider reserving 10% buffer for ad-hoc pickups.")

    return {
        "headline": f"Solved {solver_meta.get('num_iterations', 0):,} iterations in {solver_meta.get('runtime_s', 0):.2f}s via {solver_meta.get('algorithm', 'PyVRP')}",
        "highlights": highlights,
        "warnings": warnings,
        "load_spread_pct": round(max_util - min_util, 1),
        "tight_stop_count": len(tight_stops),
        "late_stop_count": len(late_stops),
    }
