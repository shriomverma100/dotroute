from __future__ import annotations

import csv
import io
import json
from contextlib import asynccontextmanager
from typing import Any, Literal

from fastapi import FastAPI, File, HTTPException, Response, UploadFile
from fastapi.middleware.cors import CORSMiddleware

from app.ai.assistant import parse_dispatch_command
from app.ai.dwell_model import BUILDING_ENCODING, dwell_predictor
from app.ai.traffic_model import congestion_profile_series
from app.config import APP_NAME, APP_TAGLINE, get_vendor_pyvrp_info
from app.data.scenarios import get_scenario, list_scenarios
from app.db import get_latest_run, get_run, init_db, list_runs, save_run, set_delivery_status
from app.schemas import (
    AICommandRequest,
    BenchmarkRunRequest,
    DeliveryToggleRequest,
    DwellPredictRequest,
    SolveRequest,
)
from app.solver.benchmarks import list_benchmarks, run_benchmark
from app.solver.pyvrp_engine import PRESETS, solve_scenario


@asynccontextmanager
async def lifespan(_app: FastAPI):
    init_db()
    # Pre-seed an initial Nagpur demo run so Overview & Watchtower have rich data instantly
    if get_latest_run() is None:
        try:
            scen = get_scenario("nagpur-hub")
            result = solve_scenario(
                scenario=scen,
                preset_id="fast",
                weather=scen["default_weather"],
                departure_minute=scen["default_departure_min"],
                ai_traffic=True,
                ai_dwell=True,
                seed=42,
            )
            save_run(result["run_id"], scen["id"], scen["name"], result)
        except Exception:
            pass
    yield


app = FastAPI(
    title=f"{APP_NAME} API",
    description=APP_TAGLINE,
    version="1.0.0",
    lifespan=lifespan,
)

app.add_middleware(
    CORSMiddleware,
    allow_origins=["*"],
    allow_credentials=True,
    allow_methods=["*"],
    allow_headers=["*"],
)


@app.get("/api/health")
def health() -> dict[str, Any]:
    return {
        "status": "ok",
        "app": APP_NAME,
        "pyvrp": get_vendor_pyvrp_info(),
        "ai_dwell": dwell_predictor.model_summary(),
    }


@app.get("/api/scenarios")
def api_list_scenarios() -> dict[str, Any]:
    return {
        "scenarios": list_scenarios(),
        "presets": list(PRESETS.values()),
        "congestion_curve": congestion_profile_series(),
    }


@app.get("/api/scenarios/{scenario_id}")
def api_get_scenario(scenario_id: str) -> dict[str, Any]:
    return get_scenario(scenario_id)


@app.post("/api/solve")
def api_solve(req: SolveRequest) -> dict[str, Any]:
    try:
        scen = get_scenario(req.scenario_id)
        custom = [s.model_dump() for s in req.custom_stops] if req.custom_stops else None
        result = solve_scenario(
            scenario=scen,
            preset_id=req.preset_id,
            weather=req.weather,
            departure_minute=req.departure_minute,
            ai_traffic=req.ai_traffic,
            ai_dwell=req.ai_dwell,
            enforce_tw=req.enforce_tw,
            enforce_capacity=req.enforce_capacity,
            allow_optional_drop=req.allow_optional_drop,
            vehicle_count_override=req.vehicle_count_override,
            prefer_ev=req.prefer_ev,
            seed=req.seed,
            max_runtime_override=req.max_runtime_override,
            nb_granular_override=req.nb_granular_override,
            penalty_increase_override=req.penalty_increase_override,
            custom_stops=custom,
            start_depot_override=req.start_depot_override.model_dump() if req.start_depot_override else None,
            end_depot_override=req.end_depot_override.model_dump() if req.end_depot_override else None,
        )
        save_run(result["run_id"], scen["id"], scen["name"], result)
        return result
    except Exception as exc:
        raise HTTPException(status_code=400, detail=str(exc)) from exc


@app.get("/api/runs")
def api_list_runs() -> dict[str, Any]:
    return {"runs": list_runs(limit=15)}


@app.get("/api/runs/latest")
def api_latest_run() -> dict[str, Any]:
    latest = get_latest_run()
    if not latest:
        scen = get_scenario("nagpur-hub")
        latest = solve_scenario(
            scenario=scen,
            preset_id="fast",
            weather=scen["default_weather"],
            departure_minute=scen["default_departure_min"],
            seed=42,
        )
        save_run(latest["run_id"], scen["id"], scen["name"], latest)
    return latest


@app.get("/api/runs/{run_id}")
def api_get_run(run_id: str) -> dict[str, Any]:
    data = get_run(run_id)
    if not data:
        raise HTTPException(status_code=404, detail="Run not found")
    return data


@app.post("/api/manifest/{run_id}/deliver")
def api_toggle_delivery(run_id: str, req: DeliveryToggleRequest) -> dict[str, Any]:
    data = get_run(run_id)
    if not data:
        raise HTTPException(status_code=404, detail="Run not found")
    proof = req.proof_hash or f"0x{run_id[-4:].lower()}{req.stop_id[-2:].lower()}"
    return set_delivery_status(run_id, req.stop_id, req.delivered, proof)


@app.post("/api/ai/predict-dwell")
def api_predict_dwell(req: DwellPredictRequest) -> dict[str, Any]:
    return dwell_predictor.predict(
        packages=req.packages,
        weight_kg=req.weight_kg,
        building_type=req.building_type,
        floor_level=req.floor_level,
        parking_difficulty=req.parking_difficulty,
        cold_chain=req.cold_chain,
        weather=req.weather,
        signature_required=req.signature_required,
        baseline_min=req.baseline_min,
    )


@app.get("/api/ai/model-info")
def api_ai_model_info() -> dict[str, Any]:
    return {
        "dwell_model": dwell_predictor.model_summary(),
        "congestion_curve": congestion_profile_series(),
    }


@app.post("/api/ai/command")
def api_ai_command(req: AICommandRequest) -> dict[str, Any]:
    return parse_dispatch_command(req.prompt, req.current_config)


@app.get("/api/benchmarks")
def api_list_benchmarks() -> dict[str, Any]:
    return {
        "benchmarks": list_benchmarks(),
        "pyvrp": get_vendor_pyvrp_info(),
    }


@app.post("/api/benchmarks/run")
def api_run_benchmark(req: BenchmarkRunRequest) -> dict[str, Any]:
    try:
        return run_benchmark(req.benchmark_id, runtime_s=req.runtime_s, seed=req.seed)
    except Exception as exc:
        raise HTTPException(status_code=400, detail=str(exc)) from exc


@app.post("/api/upload-csv")
async def api_upload_csv(file: UploadFile = File(...)) -> dict[str, Any]:
    raw = (await file.read()).decode("utf-8", errors="ignore")
    reader = csv.DictReader(io.StringIO(raw))
    stops: list[dict[str, Any]] = []
    valid_btypes = set(BUILDING_ENCODING.keys())
    for i, row in enumerate(reader):
        norm = {str(k).strip().lower(): str(v).strip() for k, v in row.items() if k}
        try:
            lat = float(norm.get("lat") or norm.get("latitude") or 0)
            lng = float(norm.get("lng") or norm.get("lon") or norm.get("longitude") or 0)
        except ValueError:
            continue
        if abs(lat) < 0.001 and abs(lng) < 0.001:
            continue
        demand = int(float(norm.get("demand") or norm.get("packages") or 3))
        btype = norm.get("building_type", "commercial").lower()
        if btype not in valid_btypes:
            btype = "commercial"
        stops.append(
            {
                "id": norm.get("id") or f"CSV-{i+1:02d}",
                "name": norm.get("name") or f"Uploaded Stop {i+1}",
                "zone": norm.get("zone") or "Imported",
                "lat": round(lat, 6),
                "lng": round(lng, 6),
                "demand": max(1, min(30, demand)),
                "packages": max(1, min(30, demand)),
                "weight_kg": float(norm.get("weight_kg") or demand * 2.1),
                "tw_early_min": int(float(norm.get("tw_early_min") or 510)),
                "tw_late_min": int(float(norm.get("tw_late_min") or 960)),
                "building_type": btype,
                "floor_level": int(float(norm.get("floor_level") or 0)),
                "parking_difficulty": float(norm.get("parking_difficulty") or 0.45),
                "cold_chain": norm.get("cold_chain", "").lower() in {"1", "true", "yes"},
                "signature_required": norm.get("signature_required", "").lower() in {"1", "true", "yes"},
                "priority": norm.get("priority") if norm.get("priority") in {"standard", "high", "urgent"} else "standard",
                "required": True,
                "prize": 4000,
                "density": 0.6,
                "base_service_min": 5,
            }
        )
    if not stops:
        raise HTTPException(status_code=400, detail="No valid stops with lat/lng columns found in CSV.")
    return {"count": len(stops), "stops": stops}


@app.get("/api/export/{run_id}/{fmt}")
def api_export_run(run_id: str, fmt: Literal["json", "csv", "geojson"]) -> Response:
    data = get_run(run_id)
    if not data:
        raise HTTPException(status_code=404, detail="Run not found")

    if fmt == "json":
        return Response(
            content=json.dumps(data, indent=2),
            media_type="application/json",
            headers={"Content-Disposition": f'attachment; filename="{run_id}.json"'},
        )

    if fmt == "csv":
        buf = io.StringIO()
        writer = csv.writer(buf)
        writer.writerow([
            "route_id", "vehicle", "vehicle_type", "seq", "stop_id", "stop_name",
            "zone", "lat", "lng", "demand", "arrival", "departure", "tw_window",
            "service_min", "slack_min", "status", "cold_chain", "proof_hash"
        ])
        for r in data["routes"]:
            for s in r["stops"]:
                writer.writerow([
                    r["route_id"], r["vehicle_label"], r["vehicle_type"], s["seq"],
                    s["id"], s["name"], s["zone"], s["lat"], s["lng"], s["demand"],
                    s["arrival_label"], s["departure_label"], s["tw_label"],
                    s["service_min"], s["slack_min"], s["status"], s["cold_chain"],
                    s["proof_hash"],
                ])
        return Response(
            content=buf.getvalue(),
            media_type="text/csv",
            headers={"Content-Disposition": f'attachment; filename="{run_id}-manifest.csv"'},
        )

    # GeoJSON export
    features: list[dict[str, Any]] = []
    for d in data["depots"]:
        features.append({
            "type": "Feature",
            "properties": {"kind": "depot", "id": d["id"], "name": d["name"]},
            "geometry": {"type": "Point", "coordinates": [d["lng"], d["lat"]]},
        })
    for r in data["routes"]:
        features.append({
            "type": "Feature",
            "properties": {
                "kind": "route",
                "route_id": r["route_id"],
                "vehicle": r["vehicle_label"],
                "distance_km": r["distance_km"],
                "color": r["color"],
            },
            "geometry": {
                "type": "LineString",
                "coordinates": [[p["lng"], p["lat"]] for p in r["polyline"]],
            },
        })
        for s in r["stops"]:
            features.append({
                "type": "Feature",
                "properties": {
                    "kind": "stop",
                    "route_id": r["route_id"],
                    "seq": s["seq"],
                    "id": s["id"],
                    "name": s["name"],
                    "arrival": s["arrival_label"],
                    "status": s["status"],
                },
                "geometry": {"type": "Point", "coordinates": [s["lng"], s["lat"]]},
            })
    gj = {"type": "FeatureCollection", "features": features}
    return Response(
        content=json.dumps(gj, indent=2),
        media_type="application/geo+json",
        headers={"Content-Disposition": f'attachment; filename="{run_id}.geojson"'},
    )
