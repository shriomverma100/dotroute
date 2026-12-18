from __future__ import annotations

import json
import sqlite3
from datetime import datetime, timezone
from typing import Any

from app.config import DB_PATH


def _conn() -> sqlite3.Connection:
    conn = sqlite3.connect(DB_PATH)
    conn.row_factory = sqlite3.Row
    return conn


def init_db() -> None:
    with _conn() as conn:
        conn.execute(
            """
            CREATE TABLE IF NOT EXISTS runs (
                id TEXT PRIMARY KEY,
                created_at TEXT NOT NULL,
                scenario_id TEXT NOT NULL,
                scenario_name TEXT NOT NULL,
                summary_json TEXT NOT NULL,
                payload_json TEXT NOT NULL
            )
            """
        )
        conn.execute(
            """
            CREATE TABLE IF NOT EXISTS deliveries (
                run_id TEXT NOT NULL,
                stop_id TEXT NOT NULL,
                delivered INTEGER NOT NULL DEFAULT 0,
                delivered_at TEXT,
                proof_hash TEXT NOT NULL,
                PRIMARY KEY (run_id, stop_id)
            )
            """
        )
        conn.commit()


def save_run(run_id: str, scenario_id: str, scenario_name: str, result: dict[str, Any]) -> None:
    now = datetime.now(timezone.utc).isoformat()
    summary = {
        "id": run_id,
        "created_at": now,
        "scenario_id": scenario_id,
        "scenario_name": scenario_name,
        "vehicles_used": result["kpis"]["vehicles_used"],
        "total_distance_km": result["kpis"]["total_distance_km"],
        "total_cost_inr": result["kpis"]["total_cost_inr"],
        "sla_pct": result["kpis"]["sla_compliance_pct"],
        "distance_saved_pct": result["comparison"]["distance_saved_pct"],
        "is_feasible": result["solver"]["is_feasible"],
        "runtime_s": result["solver"]["runtime_s"],
        "weather": result["traffic"]["weather"],
    }
    with _conn() as conn:
        conn.execute(
            """
            INSERT OR REPLACE INTO runs (id, created_at, scenario_id, scenario_name, summary_json, payload_json)
            VALUES (?, ?, ?, ?, ?, ?)
            """,
            (run_id, now, scenario_id, scenario_name, json.dumps(summary), json.dumps(result)),
        )
        # Keep recent 20 runs tidy for local demo
        conn.execute(
            """
            DELETE FROM runs WHERE id NOT IN (
                SELECT id FROM runs ORDER BY created_at DESC LIMIT 20
            )
            """
        )
        conn.commit()


def list_runs(limit: int = 12) -> list[dict[str, Any]]:
    with _conn() as conn:
        rows = conn.execute(
            "SELECT summary_json FROM runs ORDER BY created_at DESC LIMIT ?",
            (limit,),
        ).fetchall()
    return [json.loads(r["summary_json"]) for r in rows]


def get_run(run_id: str) -> dict[str, Any] | None:
    with _conn() as conn:
        row = conn.execute("SELECT payload_json FROM runs WHERE id = ?", (run_id,)).fetchone()
        if not row:
            return None
        data = json.loads(row["payload_json"])
        deliv_rows = conn.execute(
            "SELECT stop_id, delivered, delivered_at, proof_hash FROM deliveries WHERE run_id = ?",
            (run_id,),
        ).fetchall()
    deliv_map = {
        r["stop_id"]: {
            "delivered": bool(r["delivered"]),
            "delivered_at": r["delivered_at"],
            "proof_hash": r["proof_hash"],
        }
        for r in deliv_rows
    }
    data["deliveries"] = deliv_map
    return data


def get_latest_run() -> dict[str, Any] | None:
    with _conn() as conn:
        row = conn.execute("SELECT id FROM runs ORDER BY created_at DESC LIMIT 1").fetchone()
    if not row:
        return None
    return get_run(row["id"])


def set_delivery_status(run_id: str, stop_id: str, delivered: bool, proof_hash: str) -> dict[str, Any]:
    now = datetime.now(timezone.utc).isoformat() if delivered else None
    with _conn() as conn:
        conn.execute(
            """
            INSERT INTO deliveries (run_id, stop_id, delivered, delivered_at, proof_hash)
            VALUES (?, ?, ?, ?, ?)
            ON CONFLICT(run_id, stop_id) DO UPDATE SET
                delivered = excluded.delivered,
                delivered_at = excluded.delivered_at,
                proof_hash = excluded.proof_hash
            """,
            (run_id, stop_id, 1 if delivered else 0, now, proof_hash),
        )
        conn.commit()
    return {
        "run_id": run_id,
        "stop_id": stop_id,
        "delivered": delivered,
        "delivered_at": now,
        "proof_hash": proof_hash,
    }
