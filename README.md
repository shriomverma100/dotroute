# dotroute — AI-Based Last-Mile Delivery Optimization

**Live Demo (GitHub Pages):** https://shriomverma100.github.io/dotroute/

> On GitHub Pages, `dotroute` runs in static snapshot mode backed by real pre-computed PyVRP `0.14.1` routes, 4 real VRPLIB benchmark solutions, the exact exported Ridge Regression dwell-time weights, local CSV/export handling, and `localStorage` persistence. Running `.\start.ps1` locally connects to the live FastAPI + C++ PyVRP backend.

**dotroute** combines a vendored **PyVRP** (`https://github.com/PyVRP/PyVRP.git`) Iterated Local Search (ILS) routing engine with an AI travel-time & dwell-time prediction layer and an industrial, dot-matrix React frontend.

## Architecture

```text
tnp/
├── vendor/PyVRP/          # Shallow clone of https://github.com/PyVRP/PyVRP.git (VRPLIB instances & reference source)
├── backend/
│   ├── app/
│   │   ├── main.py            # FastAPI server (solve, AI command, dwell predictor, benchmarks, CSV, exports, SQLite)
│   │   ├── config.py          # Paths & PyVRP vendor metadata
│   │   ├── schemas.py         # Pydantic v2 models
│   │   ├── db.py              # SQLite persistence for run history & QR proof-of-delivery toggles
│   │   ├── data/scenarios.py  # 4 urban scenarios (Nagpur, Bengaluru EV, Cold-Chain Stress, Dual-Depot Hybrid)
│   │   ├── ai/
│   │   │   ├── traffic_model.py  # Diurnal congestion, weather friction, urban road tortuosity & asymmetry
│   │   │   ├── dwell_model.py    # Pure-NumPy Ridge Regression stop dwell-time predictor (R² ≈ 0.97)
│   │   │   └── assistant.py      # Deterministic NL dispatch parser & route diagnostics explainer
│   │   └── solver/
│   │       ├── pyvrp_engine.py   # PyVRP 0.14.x Model + SolveParams wrapper & convergence telemetry
│   │       ├── baseline.py       # Naive greedy nearest-neighbor + EDD baseline for honest comparisons
│   │       └── benchmarks.py     # Loads & solves real VRPLIB/Solomon instances from vendor/PyVRP
│   ├── requirements.txt
│   └── .venv/                 # Python 3.14 virtualenv with pyvrp==0.14.1
├── frontend/
│   ├── src/
│   │   ├── components/        # Curved obsidian TopNav, RouteMap (vector dot-grid), SVG charts & icons
│   │   └── views/             # Explore, Dispatch, Engine & AI Lab, Driver Manifest, Watchtower
│   └── package.json
├── sample_orders.csv      # Ready-to-upload CSV sample manifest
└── start.ps1              # One-command launcher for Windows PowerShell
```

## Quick Start

Run the bundled PowerShell launcher:

```powershell
.\start.ps1
```

Or start each service manually:

```powershell
# Terminal 1 — Backend (http://127.0.0.1:8000)
cd backend
.\.venv\Scripts\python.exe -m uvicorn app.main:app --host 127.0.0.1 --port 8000

# Terminal 2 — Frontend (http://localhost:5173)
cd frontend
npm.cmd run dev
```

Open **http://localhost:5173** in your browser. Interactive OpenAPI docs live at **http://127.0.0.1:8000/docs**.

## Key Features

- **Explore**: Architectural overview, 4-stage pipeline, live PyVRP KPI counters, and fleet summary table.
- **Dispatch**: Interactive dot-matrix spatial vector map (click-to-pin stops, route isolation, light/obsidian canvas toggle), AI natural-language command bar, CSV manifest upload (`sample_orders.csv`), weather & shift departure sliders, solver presets, pre-flight check rail, and expandable route sequence table.
- **Engine & AI Lab**: PyVRP ILS convergence curve, honest before-vs-after savings vs greedy baseline, AI route diagnostics, interactive Ridge Regression dwell-time simulator with feature contributions, diurnal congestion curve, native `SolveParams` tuner, and VRPLIB/Solomon benchmark runner loading directly from `vendor/PyVRP`.
- **Manifest**: Print-ready per-vehicle driver cards with deterministic SVG QR proof hashes and persistent SQLite delivery confirmation toggles.
- **Watchtower**: Time-window slack histogram, capacity utilization bars, zone distribution, historical run ledger, and one-click CSV / JSON / GeoJSON exports.

## Renaming the Project

The brand name `dotroute` can be updated in `backend/app/config.py` (`APP_NAME`), `frontend/src/components/TopNav.tsx`, `frontend/src/App.tsx`, and `frontend/index.html`.
