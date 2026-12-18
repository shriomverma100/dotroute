from __future__ import annotations

import math
from typing import Literal

import numpy as np

BuildingType = Literal["apartment", "commercial", "hospital", "house", "locker", "warehouse"]

BUILDING_ENCODING: dict[str, float] = {
    "locker": 0.0,
    "house": 1.0,
    "warehouse": 1.6,
    "commercial": 2.4,
    "apartment": 3.1,
    "hospital": 3.8,
}

BUILDING_LABELS: dict[str, str] = {
    "locker": "Smart Locker",
    "house": "Independent Home",
    "warehouse": "Retail / Warehouse",
    "commercial": "Office / Commercial",
    "apartment": "High-Rise Apartment",
    "hospital": "Clinic / Hospital",
}

WEATHER_DWELL_EXTRA: dict[str, float] = {
    "clear": 0.0,
    "fog": 0.4,
    "rain": 0.85,
    "heavy_rain": 1.5,
}


class DwellTimePredictor:
    """
    Lightweight pure-NumPy Ridge Regression model trained on 1,200 realistic
    synthetic last-mile delivery logs at startup. Predicts stop dwell / service
    duration (in minutes) and exposes exact feature attributions for transparency.
    """

    FEATURE_NAMES = [
        "packages",
        "weight_kg",
        "building_complexity",
        "floor_level",
        "parking_difficulty",
        "cold_chain",
        "weather_friction",
        "signature_required",
    ]

    def __init__(self, seed: int = 42) -> None:
        self.rng = np.random.default_rng(seed)
        self.weights: np.ndarray = np.zeros(len(self.FEATURE_NAMES))
        self.bias: float = 0.0
        self.feat_mean: np.ndarray = np.zeros(len(self.FEATURE_NAMES))
        self.feat_std: np.ndarray = np.ones(len(self.FEATURE_NAMES))
        self.train_rmse_min: float = 0.0
        self.train_r2: float = 0.0
        self.samples_trained: int = 1200
        self._train()

    def _featurize(
        self,
        *,
        packages: float,
        weight_kg: float,
        building_type: str,
        floor_level: float,
        parking_difficulty: float,
        cold_chain: bool,
        weather: str,
        signature_required: bool,
    ) -> np.ndarray:
        return np.array(
            [
                packages,
                weight_kg,
                BUILDING_ENCODING.get(building_type, 1.8),
                floor_level,
                parking_difficulty,
                1.0 if cold_chain else 0.0,
                WEATHER_DWELL_EXTRA.get(weather, 0.0),
                1.0 if signature_required else 0.0,
            ],
            dtype=np.float64,
        )

    def _train(self) -> None:
        n = self.samples_trained
        packages = self.rng.integers(1, 14, size=n).astype(float)
        weight_kg = np.clip(packages * self.rng.uniform(1.1, 4.2, size=n), 0.5, 65.0)
        b_keys = list(BUILDING_ENCODING.keys())
        b_vals = np.array([BUILDING_ENCODING[b_keys[i]] for i in self.rng.integers(0, len(b_keys), size=n)])
        floors = np.where(b_vals >= 2.3, self.rng.integers(1, 12, size=n), self.rng.integers(0, 2, size=n)).astype(float)
        parking = np.clip(self.rng.normal(0.45 + 0.1 * (b_vals / 3.8), 0.24, size=n), 0.0, 1.0)
        cold = (self.rng.random(size=n) < 0.16).astype(float)
        weather = self.rng.choice([0.0, 0.4, 0.85, 1.5], size=n, p=[0.6, 0.12, 0.18, 0.10])
        sig = (self.rng.random(size=n) < 0.42).astype(float)

        X = np.column_stack([packages, weight_kg, b_vals, floors, parking, cold, weather, sig])

        # Ground-truth generating relationship with realistic urban noise
        true_w = np.array([0.36, 0.075, 1.05, 0.34, 2.35, 1.65, 0.92, 0.95])
        noise = self.rng.normal(0.0, 0.58, size=n)
        y = np.clip(1.45 + X @ true_w + noise, 1.5, 22.0)

        self.feat_mean = X.mean(axis=0)
        self.feat_std = np.where(X.std(axis=0) < 1e-6, 1.0, X.std(axis=0))
        Xs = (X - self.feat_mean) / self.feat_std

        # Closed-form Ridge regression with intercept
        l2 = 1.5
        eye = np.eye(Xs.shape[1])
        self.bias = float(y.mean())
        yc = y - self.bias
        self.weights = np.linalg.solve(Xs.T @ Xs + l2 * eye, Xs.T @ yc)

        preds = self.bias + Xs @ self.weights
        residuals = y - preds
        self.train_rmse_min = round(float(np.sqrt(np.mean(residuals**2))), 3)
        ss_tot = float(np.sum((y - y.mean()) ** 2))
        self.train_r2 = round(float(1.0 - np.sum(residuals**2) / max(ss_tot, 1e-6)), 4)

    def predict(
        self,
        *,
        packages: int = 2,
        weight_kg: float = 4.0,
        building_type: str = "house",
        floor_level: int = 0,
        parking_difficulty: float = 0.4,
        cold_chain: bool = False,
        weather: str = "clear",
        signature_required: bool = False,
        baseline_min: float = 5.0,
    ) -> dict:
        x = self._featurize(
            packages=float(packages),
            weight_kg=float(weight_kg),
            building_type=building_type,
            floor_level=float(floor_level),
            parking_difficulty=float(parking_difficulty),
            cold_chain=cold_chain,
            weather=weather,
            signature_required=signature_required,
        )
        xs = (x - self.feat_mean) / self.feat_std
        raw_pred = self.bias + float(xs @ self.weights)
        pred_min = round(max(1.5, min(22.0, raw_pred)), 1)
        low_min = round(max(1.0, pred_min - self.train_rmse_min * 1.45), 1)
        high_min = round(min(25.0, pred_min + self.train_rmse_min * 1.45), 1)

        contributions = []
        raw_contribs = xs * self.weights
        labels = [
            "Package volume",
            "Cargo weight",
            "Building access",
            "Floor climb / lift",
            "Parking friction",
            "Cold-chain check",
            "Weather impact",
            "Proof / signature",
        ]
        for idx, (fname, label, val) in enumerate(zip(self.FEATURE_NAMES, labels, raw_contribs)):
            contributions.append(
                {
                    "feature": fname,
                    "label": label,
                    "delta_min": round(float(val), 2),
                    "input_value": round(float(x[idx]), 2),
                }
            )
        contributions.sort(key=lambda item: abs(item["delta_min"]), reverse=True)

        return {
            "predicted_min": pred_min,
            "predicted_sec": int(round(pred_min * 60)),
            "confidence_low_min": low_min,
            "confidence_high_min": high_min,
            "baseline_min": baseline_min,
            "delta_vs_static_min": round(pred_min - baseline_min, 1),
            "building_label": BUILDING_LABELS.get(building_type, building_type.title()),
            "model_rmse_min": self.train_rmse_min,
            "model_r2": self.train_r2,
            "samples_trained": self.samples_trained,
            "attributions": contributions,
        }

    def model_summary(self) -> dict:
        norm_weights = np.abs(self.weights)
        total = float(norm_weights.sum()) or 1.0
        importances = [
            {
                "feature": f,
                "importance_pct": round(float(w / total * 100.0), 1),
                "standardized_coef": round(float(raw), 3),
            }
            for f, w, raw in zip(self.FEATURE_NAMES, norm_weights, self.weights)
        ]
        importances.sort(key=lambda item: item["importance_pct"], reverse=True)
        return {
            "algorithm": "Ridge Regression (Pure NumPy, L2=1.5)",
            "samples_trained": self.samples_trained,
            "train_rmse_min": self.train_rmse_min,
            "train_r2": self.train_r2,
            "base_dwell_min": round(self.bias, 2),
            "feature_importances": importances,
        }


dwell_predictor = DwellTimePredictor()
