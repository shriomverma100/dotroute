from __future__ import annotations

import math
from typing import Literal

WeatherType = Literal["clear", "rain", "heavy_rain", "fog"]

WEATHER_MULTIPLIERS: dict[str, float] = {
    "clear": 1.0,
    "fog": 1.18,
    "rain": 1.28,
    "heavy_rain": 1.52,
}

WEATHER_LABELS: dict[str, str] = {
    "clear": "Clear road surface",
    "fog": "Low visibility / haze",
    "rain": "Wet urban roads",
    "heavy_rain": "Monsoon slowdown",
}


def haversine_km(lat1: float, lng1: float, lat2: float, lng2: float) -> float:
    r = 6371.0
    phi1 = math.radians(lat1)
    phi2 = math.radians(lat2)
    dphi = math.radians(lat2 - lat1)
    dl = math.radians(lng2 - lng1)
    a = math.sin(dphi / 2) ** 2 + math.cos(phi1) * math.cos(phi2) * math.sin(dl / 2) ** 2
    return 2.0 * r * math.asin(math.sqrt(max(0.0, min(1.0, a))))


def diurnal_congestion_factor(minute_of_day: int) -> float:
    """
    Smooth bimodal urban congestion profile (08:00-22:00).
    Morning peak ~09:30, lunch plateau ~13:30, evening peak ~18:30.
    Returns multiplier in [0.95, 1.62].
    """
    hour = (minute_of_day % 1440) / 60.0
    morning = 0.42 * math.exp(-((hour - 9.5) ** 2) / (2 * 1.45**2))
    midday = 0.16 * math.exp(-((hour - 13.5) ** 2) / (2 * 1.8**2))
    evening = 0.56 * math.exp(-((hour - 18.6) ** 2) / (2 * 1.75**2))
    night_relief = -0.05 if (hour < 6.5 or hour > 21.5) else 0.0
    return round(max(0.92, 1.0 + morning + midday + evening + night_relief), 3)


def congestion_profile_series() -> list[dict[str, float | str | int]]:
    series = []
    for hour in range(6, 23):
        minute = hour * 60
        factor = diurnal_congestion_factor(minute)
        speed_kmh = round(29.0 / factor, 1)
        series.append(
            {
                "hour": hour,
                "label": f"{hour:02d}:00",
                "multiplier": factor,
                "avg_speed_kmh": speed_kmh,
            }
        )
    return series


def road_tortuosity(
    lat1: float,
    lng1: float,
    lat2: float,
    lng2: float,
    center_lat: float,
    center_lng: float,
) -> float:
    """
    Models real urban street-network detour factor: denser intersections near the
    city core have higher tortuosity than outer ring-road legs.
    """
    mid_lat = 0.5 * (lat1 + lat2)
    mid_lng = 0.5 * (lng1 + lng2)
    radial_km = haversine_km(mid_lat, mid_lng, center_lat, center_lng)
    core_factor = math.exp(-(radial_km / 4.5) ** 2)
    return 1.24 + 0.18 * core_factor


def build_matrices(
    locations: list[dict],
    *,
    ai_traffic: bool = True,
    weather: WeatherType = "clear",
    departure_minute: int = 540,
    base_speed_kmh: float = 28.0,
) -> dict:
    """
    Computes integer road distance matrix (meters) and duration matrix (seconds)
    for PyVRP, plus human-readable telemetry metadata.
    """
    n = len(locations)
    center_lat = sum(loc["lat"] for loc in locations) / max(n, 1)
    center_lng = sum(loc["lng"] for loc in locations) / max(n, 1)

    weather_mult = WEATHER_MULTIPLIERS.get(weather, 1.0) if ai_traffic else 1.0
    time_mult = diurnal_congestion_factor(departure_minute) if ai_traffic else 1.0

    # Slight directional asymmetry representing one-way corridors & rush-hour inbound/outbound flow
    distance_m: list[list[int]] = [[0] * n for _ in range(n)]
    duration_s: list[list[int]] = [[0] * n for _ in range(n)]

    total_mults: list[float] = []

    for i in range(n):
        for j in range(n):
            if i == j:
                continue
            li, lj = locations[i], locations[j]
            crow_km = haversine_km(li["lat"], li["lng"], lj["lat"], lj["lng"])
            tort = road_tortuosity(li["lat"], li["lng"], lj["lat"], lj["lng"], center_lat, center_lng)
            road_km = max(0.18, crow_km * tort)

            # One-way corridor asymmetry: ~+/-4% deterministic based on coordinate deltas
            if ai_traffic:
                d_center_i = haversine_km(li["lat"], li["lng"], center_lat, center_lng)
                d_center_j = haversine_km(lj["lat"], lj["lng"], center_lat, center_lng)
                inbound_bias = 1.06 if (d_center_j < d_center_i and departure_minute < 720) else 1.0
                outbound_bias = 1.07 if (d_center_j > d_center_i and departure_minute >= 990) else 1.0
                zone_friction = 1.0 + 0.08 * min(1.0, (li.get("density", 0.5) + lj.get("density", 0.5)) * 0.5)
                dir_mult = time_mult * weather_mult * inbound_bias * outbound_bias * zone_friction
            else:
                dir_mult = 1.0

            effective_speed_kmh = max(9.0, base_speed_kmh / dir_mult)
            seconds = (road_km / effective_speed_kmh) * 3600.0
            # Small urban intersection wait per leg when AI traffic is enabled
            if ai_traffic:
                seconds += 28.0 + 18.0 * weather_mult

            distance_m[i][j] = int(round(road_km * 1000.0))
            duration_s[i][j] = int(round(seconds))
            total_mults.append(dir_mult)

    avg_mult = sum(total_mults) / max(len(total_mults), 1)
    effective_speed = round(base_speed_kmh / max(avg_mult, 0.5), 1)

    return {
        "distance_m": distance_m,
        "duration_s": duration_s,
        "ai_traffic_enabled": ai_traffic,
        "weather": weather,
        "weather_label": WEATHER_LABELS.get(weather, "Clear"),
        "departure_minute": departure_minute,
        "diurnal_multiplier": round(time_mult, 3),
        "weather_multiplier": round(weather_mult, 3),
        "avg_total_multiplier": round(avg_mult, 3),
        "effective_speed_kmh": effective_speed,
        "congestion_curve": congestion_profile_series(),
    }
