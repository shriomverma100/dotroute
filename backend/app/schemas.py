from __future__ import annotations

from typing import Any, Literal

from pydantic import BaseModel, Field

from app.ai.dwell_model import BuildingType
from app.ai.traffic_model import WeatherType


class StopInput(BaseModel):
    id: str
    name: str
    zone: str = "Central"
    lat: float
    lng: float
    demand: int = Field(ge=1, le=50, default=3)
    packages: int = Field(ge=1, le=50, default=3)
    weight_kg: float = Field(ge=0.5, le=200, default=6.0)
    tw_early_min: int = Field(ge=0, le=1440, default=480)
    tw_late_min: int = Field(ge=0, le=1440, default=1020)
    building_type: BuildingType = "commercial"
    floor_level: int = Field(ge=0, le=40, default=0)
    parking_difficulty: float = Field(ge=0.0, le=1.0, default=0.45)
    cold_chain: bool = False
    signature_required: bool = False
    priority: Literal["standard", "high", "urgent"] = "standard"
    required: bool = True
    prize: int = 4000
    density: float = Field(ge=0.1, le=1.0, default=0.55)
    base_service_min: int = Field(ge=1, le=45, default=5)


class DepotInput(BaseModel):
    id: str = "D-01"
    name: str = "Start Hub"
    zone: str = "Origin"
    lat: float
    lng: float
    tw_early_min: int = Field(ge=0, le=1440, default=480)
    tw_late_min: int = Field(ge=0, le=1440, default=1140)


class SolveRequest(BaseModel):
    scenario_id: str = "nagpur-hub"
    preset_id: Literal["fast", "balanced", "deep"] = "balanced"
    weather: WeatherType = "clear"
    departure_minute: int = Field(ge=300, le=1320, default=510)
    ai_traffic: bool = True
    ai_dwell: bool = True
    enforce_tw: bool = True
    enforce_capacity: bool = True
    allow_optional_drop: bool = True
    vehicle_count_override: int | None = Field(default=None, ge=1, le=20)
    prefer_ev: bool = False
    seed: int = Field(default=42, ge=0, le=999999)
    max_runtime_override: float | None = Field(default=None, ge=0.3, le=15.0)
    nb_granular_override: int | None = Field(default=None, ge=5, le=60)
    penalty_increase_override: float | None = Field(default=None, ge=1.05, le=3.0)
    custom_stops: list[StopInput] | None = None
    start_depot_override: DepotInput | None = None
    end_depot_override: DepotInput | None = None


class DwellPredictRequest(BaseModel):
    packages: int = Field(ge=1, le=30, default=4)
    weight_kg: float = Field(ge=0.5, le=120.0, default=9.5)
    building_type: BuildingType = "apartment"
    floor_level: int = Field(ge=0, le=40, default=5)
    parking_difficulty: float = Field(ge=0.0, le=1.0, default=0.6)
    cold_chain: bool = False
    weather: WeatherType = "clear"
    signature_required: bool = True
    baseline_min: float = Field(ge=1.0, le=30.0, default=5.0)


class AICommandRequest(BaseModel):
    prompt: str = Field(min_length=2, max_length=500)
    current_config: dict[str, Any] = Field(default_factory=dict)


class BenchmarkRunRequest(BaseModel):
    benchmark_id: str = "C201R0.25"
    runtime_s: float = Field(default=1.5, ge=0.3, le=10.0)
    seed: int = Field(default=42, ge=0, le=999999)


class DeliveryToggleRequest(BaseModel):
    stop_id: str
    delivered: bool
    proof_hash: str = ""
