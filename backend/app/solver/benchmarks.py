from __future__ import annotations

from pathlib import Path
from time import perf_counter
from typing import Any

from pyvrp import read, solve, stop

from app.config import INSTANCES_DIR, TESTS_DATA_DIR

BENCHMARK_CATALOG: list[dict[str, Any]] = [
    {
        "id": "C201R0.25",
        "filename": "C201R0.25.vrp",
        "source": "tests",
        "name": "Solomon C201 (Release Times)",
        "category": "VRPTW-R",
        "description": "Clustered time-window instance from the PyVRP repo with staggered release times.",
    },
    {
        "id": "lrc206",
        "filename": "lrc206.vrp",
        "source": "tests",
        "name": "Li & Lim LRC206",
        "category": "PDPTW / VRPTW",
        "description": "Mixed random-clustered instance challenging neighborhood search diversity.",
    },
    {
        "id": "E-n22-k4",
        "filename": "E-n22-k4.txt",
        "source": "tests",
        "name": "Christofides E-n22-k4",
        "category": "CVRP",
        "description": "Classic 22-node, 4-vehicle capacitated benchmark bundled in PyVRP.",
    },
    {
        "id": "OkSmall",
        "filename": "OkSmall.txt",
        "source": "tests",
        "name": "OkSmall Diagnostic",
        "category": "VRPTW",
        "description": "Compact reference instance used by PyVRP CI for exact feasibility verification.",
    },
    {
        "id": "X115-HVRP",
        "filename": "X115-HVRP.vrp",
        "source": "instances",
        "name": "X115 Heterogeneous Fleet",
        "category": "HVRP",
        "description": "Large 115-node heterogeneous fleet benchmark from vendor/PyVRP/instances.",
    },
    {
        "id": "RC208",
        "filename": "RC208.vrp",
        "source": "instances",
        "name": "Solomon RC208",
        "category": "VRPTW",
        "description": "Mixed random/clustered 100-client VRPTW benchmark with wide horizon.",
    },
]


def _resolve_path(entry: dict[str, Any]) -> Path:
    base = INSTANCES_DIR if entry["source"] == "instances" else TESTS_DATA_DIR
    return base / entry["filename"]


def list_benchmarks() -> list[dict[str, Any]]:
    out = []
    for entry in BENCHMARK_CATALOG:
        p = _resolve_path(entry)
        out.append({**entry, "available": p.exists(), "path": str(p)})
    return out


def run_benchmark(benchmark_id: str, runtime_s: float = 1.5, seed: int = 42) -> dict[str, Any]:
    entry = next((b for b in BENCHMARK_CATALOG if b["id"] == benchmark_id), None)
    if not entry:
        raise ValueError(f"Unknown benchmark id: {benchmark_id}")
    path = _resolve_path(entry)
    if not path.exists():
        raise FileNotFoundError(f"Benchmark file not found at {path}")

    runtime_s = max(0.3, min(10.0, float(runtime_s)))
    data = read(path, round_func="round")
    t0 = perf_counter()
    res = solve(data, stop=stop.MaxRuntime(runtime_s), seed=int(seed), collect_stats=True, display=False)
    elapsed_s = round(perf_counter() - t0, 3)

    locs = data.locations()
    depots = [
        {"idx": i, "x": float(locs[d.location].x), "y": float(locs[d.location].y)}
        for i, d in enumerate(data.depots())
    ]

    routes_vis = []
    for r_idx, route in enumerate(res.best.routes()):
        pts = []
        d_start = data.depot(route.start_depot())
        pts.append({"x": float(locs[d_start.location].x), "y": float(locs[d_start.location].y), "kind": "depot"})
        for v in route.schedule():
            if v.is_client():
                loc = locs[data.client(v.idx).location]
                pts.append({"x": float(loc.x), "y": float(loc.y), "kind": "client"})
        d_end = data.depot(route.end_depot())
        pts.append({"x": float(locs[d_end.location].x), "y": float(locs[d_end.location].y), "kind": "depot"})
        routes_vis.append(
            {
                "route_id": f"B-{r_idx+1:02d}",
                "stops": route.num_clients(),
                "distance": int(route.distance()),
                "load": sum(route.delivery()),
                "points": pts,
            }
        )

    raw_stats = getattr(res.stats, "data", [])
    step = max(1, len(raw_stats) // 80) if raw_stats else 1
    conv = [
        {
            "iter": i + 1,
            "best_cost": round(float(raw_stats[i].best_cost), 1),
            "current_cost": round(float(raw_stats[i].current_cost), 1),
        }
        for i in range(0, len(raw_stats), step)
    ]
    if raw_stats and (len(raw_stats) - 1) % step != 0:
        conv.append(
            {
                "iter": len(raw_stats),
                "best_cost": round(float(raw_stats[-1].best_cost), 1),
                "current_cost": round(float(raw_stats[-1].current_cost), 1),
            }
        )

    return {
        "benchmark": entry,
        "num_clients": data.num_clients,
        "num_depots": data.num_depots,
        "num_vehicle_types": data.num_vehicle_types,
        "is_feasible": bool(res.is_feasible()),
        "cost": round(float(res.cost()), 1),
        "num_routes": res.best.num_routes(),
        "num_iterations": int(res.num_iterations),
        "runtime_s": elapsed_s,
        "depots": depots,
        "routes": routes_vis,
        "convergence": conv,
    }
