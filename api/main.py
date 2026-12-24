"""Thin FastAPI runtime serving live LightGBM + CQR predictions for QOR."""

from __future__ import annotations

import json
import os
import sys
from contextlib import asynccontextmanager
from pathlib import Path
from typing import Any

import joblib
import numpy as np
import pandas as pd
from fastapi import FastAPI, File, Form, HTTPException, UploadFile
from fastapi.middleware.cors import CORSMiddleware
from pydantic import BaseModel, Field

ROOT_DIR = Path(__file__).resolve().parent.parent
ML_RUNTIME_DIR = ROOT_DIR / "ml_runtime"
MODELS_DIR = ML_RUNTIME_DIR / "models"
CHECKPOINTS_DIR = ML_RUNTIME_DIR / "checkpoints"

if str(ML_RUNTIME_DIR) not in sys.path:
    sys.path.insert(0, str(ML_RUNTIME_DIR))

import adapt_to_local_shop  # noqa: E402
import forecast_core  # noqa: E402

try:
    from catboost import CatBoostRegressor  # type: ignore
except ImportError:
    CatBoostRegressor = None  # type: ignore


class RuntimeState:
    def __init__(self) -> None:
        self.models: dict[str, Any] = {}
        self.feature_cols: list[str] = []
        self.categories_map: dict[str, list[Any]] = {}
        self.conformal_params: dict[str, Any] = {}
        self.q_adj: float = 0.0
        self.frn_df: pd.DataFrame | None = None
        self.loaded: bool = False

    def load(self) -> None:
        with open(MODELS_DIR / "feature_cols.json", "r", encoding="utf-8") as f:
            self.feature_cols = json.load(f)
        with open(MODELS_DIR / "categories_map.json", "r", encoding="utf-8") as f:
            self.categories_map = json.load(f)
        with open(MODELS_DIR / "conformal_params.json", "r", encoding="utf-8") as f:
            self.conformal_params = json.load(f)
        self.q_adj = float(self.conformal_params["q_adj"])

        for key, fname in (
            ("lgbm_point", "lgbm_point.joblib"),
            ("lgbm_p10", "lgbm_p10.joblib"),
            ("lgbm_p50", "lgbm_p50.joblib"),
            ("lgbm_p90", "lgbm_p90.joblib"),
        ):
            p = MODELS_DIR / fname
            self.models[key] = joblib.load(p) if p.exists() else None

        cb_path = MODELS_DIR / "catboost_p50.cbm"
        if CatBoostRegressor is not None and cb_path.exists():
            cb = CatBoostRegressor()
            cb.load_model(str(cb_path))
            self.models["catboost_p50"] = cb
        else:
            self.models["catboost_p50"] = None

        pq_path = CHECKPOINTS_DIR / "frn_sample.parquet"
        if pq_path.exists():
            df = pd.read_parquet(pq_path)
            df["date"] = pd.to_datetime(df["date"])
            df["store_id_str"] = df["store_id"].astype(str)
            df["sku_id_str"] = df["sku_id"].astype(str)
            self.frn_df = df.sort_values(["store_id_str", "sku_id_str", "date"]).reset_index(drop=True)
        self.loaded = True


state = RuntimeState()


@asynccontextmanager
async def lifespan(_app: FastAPI):
    state.load()
    yield


app = FastAPI(title="QOR Live ML API", version="1.0.0", lifespan=lifespan)

default_origins = [
    "http://localhost:5173",
    "http://127.0.0.1:5173",
    "http://localhost:4173",
    "http://127.0.0.1:4173",
]
extra_origins = [o.strip() for o in os.environ.get("ALLOWED_ORIGINS", "").split(",") if o.strip()]
app.add_middleware(
    CORSMiddleware,
    allow_origins=sorted(set(default_origins + extra_origins)),
    allow_credentials=True,
    allow_methods=["GET", "POST", "OPTIONS"],
    allow_headers=["*"],
)


class PredictRequest(BaseModel):
    store_id: str | int
    sku_id: str | int
    date: str | None = None
    history: list[float] | None = None
    temperature_c: float | None = None
    promo_flag: int | None = Field(default=None, ge=0, le=1)
    discount: float | None = Field(default=None, ge=0.0, le=1.0)
    holiday_flag: int | None = Field(default=None, ge=0, le=1)


def _ensure_loaded() -> None:
    if not state.loaded:
        state.load()


@app.get("/api/health")
def health() -> dict[str, Any]:
    _ensure_loaded()
    return {
        "status": "ok",
        "inference_mode": "live_ml_api",
        "models": {k: (v is not None) for k, v in state.models.items()},
        "n_features": len(state.feature_cols),
        "q_adj": state.q_adj,
        "source_dataset": "freshretailnet50k",
        "version": app.version,
    }


@app.post("/api/predict")
def predict(req: PredictRequest) -> dict[str, Any]:
    _ensure_loaded()
    if state.models.get("lgbm_p50") is None or state.models.get("lgbm_point") is None:
        raise HTTPException(status_code=503, detail="LightGBM models are not loaded")

    target_dt = pd.to_datetime(req.date) if req.date else pd.Timestamp("2024-06-12")
    st_str = str(req.store_id)
    sk_str = str(req.sku_id)

    # Pull recent history & metadata from frn_sample.parquet if available
    series_hist = pd.DataFrame()
    if state.frn_df is not None:
        sub = state.frn_df[
            (state.frn_df["store_id_str"] == st_str) & (state.frn_df["sku_id_str"] == sk_str)
        ]
        before = sub[sub["date"] < target_dt]
        series_hist = before if not before.empty else sub

    if req.history is not None and len(req.history) > 0:
        hist_vals = [float(v) for v in req.history[-14:]]
    elif not series_hist.empty:
        hist_vals = [float(v) for v in series_hist["sales_qty"].tail(14).tolist()]
    else:
        raise HTTPException(
            status_code=404,
            detail=f"Нет истории продаж для store_id={st_str}, sku_id={sk_str}. Передайте history в запросе.",
        )

    last_row = series_hist.iloc[-1] if not series_hist.empty else None
    category_val = last_row["category"] if last_row is not None else np.nan
    base_temp = float(last_row["avg_temperature"]) if last_row is not None else 22.0
    base_hum = float(last_row["avg_humidity"]) if last_row is not None else 50.0
    base_precpt = float(last_row["precpt"]) if last_row is not None else 0.0
    base_wind = float(last_row["avg_wind_level"]) if last_row is not None else np.nan
    base_discount = float(last_row["discount"]) if last_row is not None else 0.0
    base_activity = float(last_row["activity_flag"]) if last_row is not None else 0.0

    # Build exact 30-feature row in feature_cols order
    kz_holidays = forecast_core.get_holidays_set()
    default_holiday = 1.0 if target_dt.strftime("%Y-%m-%d") in kz_holidays else 0.0

    row: dict[str, Any] = {
        "store_id": req.store_id,
        "sku_id": req.sku_id,
        "category": category_val,
        "holiday_flag": float(req.holiday_flag) if req.holiday_flag is not None else default_holiday,
        "activity_flag": float(req.promo_flag) if req.promo_flag is not None else base_activity,
        "discount": float(req.discount) if req.discount is not None else (0.15 if req.promo_flag == 1 else base_discount),
        "precpt": base_precpt,
        "avg_temperature": float(req.temperature_c) if req.temperature_c is not None else base_temp,
        "avg_humidity": base_hum,
        "avg_wind_level": base_wind,
        "dayofweek": float(target_dt.dayofweek),
        "month": float(target_dt.month),
        "day": float(target_dt.day),
    }

    # Lags: lag_1 is the most recent historical day
    rev_hist = list(reversed(hist_vals))
    for lag in range(1, 15):
        row[f"sales_qty_lag_{lag}"] = float(rev_hist[lag - 1]) if lag - 1 < len(rev_hist) else np.nan

    w7 = hist_vals[-7:]
    w14 = hist_vals[-14:]
    row["sales_roll_mean_7"] = float(np.mean(w7))
    row["sales_roll_std_7"] = float(np.std(w7, ddof=1)) if len(w7) > 1 else np.nan
    row["sales_roll_mean_14"] = float(np.mean(w14))

    row_df = pd.DataFrame([row])
    row_df = forecast_core.encode_categoricals(
        row_df, ["store_id", "sku_id", "category"], state.categories_map
    )
    X = row_df[state.feature_cols]

    lgbm_point = float(max(0.0, state.models["lgbm_point"].predict(X)[0]))
    p10_raw = float(max(0.0, state.models["lgbm_p10"].predict(X)[0]))
    p50_raw = float(max(0.0, state.models["lgbm_p50"].predict(X)[0]))
    p90_raw = float(max(0.0, state.models["lgbm_p90"].predict(X)[0]))

    # Enforce monotonicity p10 <= p50 <= p90 and apply CQR conformal adjustment from conformal_params.json
    p50 = max(p50_raw, p10_raw)
    p90 = max(p90_raw, p50)
    p10_cal = max(0.0, p10_raw - state.q_adj)
    p90_cal = p90 + state.q_adj

    cb_pred = None
    if state.models.get("catboost_p50") is not None:
        cb_pred = round(float(max(0.0, state.models["catboost_p50"].predict(X)[0])), 4)

    return {
        "inference_mode": "live_ml_api",
        "store_id": st_str,
        "sku_id": sk_str,
        "date": target_dt.strftime("%Y-%m-%d"),
        "lgbm_point": round(lgbm_point, 4),
        "p10_raw": round(p10_raw, 4),
        "p50": round(p50, 4),
        "p90_raw": round(p90, 4),
        "p10_calibrated": round(p10_cal, 4),
        "p90_calibrated": round(p90_cal, 4),
        "q_adj": round(state.q_adj, 6),
        "catboost_p50": cb_pred,
        "n_features": len(state.feature_cols),
        "inputs": {
            "avg_temperature": row["avg_temperature"],
            "holiday_flag": row["holiday_flag"],
            "activity_flag": row["activity_flag"],
            "discount": row["discount"],
            "history_days_used": len(hist_vals),
        },
    }


@app.post("/api/predict-csv")
async def predict_csv(
    file: UploadFile = File(...),
    use_open_meteo: bool = Form(default=True),
) -> dict[str, Any]:
    _ensure_loaded()
    raw_bytes = await file.read()
    if not raw_bytes:
        raise HTTPException(status_code=400, detail="Загруженный CSV пуст")

    try:
        df_pred = adapt_to_local_shop.predict_local_shop(
            raw_bytes, work_dir=str(ML_RUNTIME_DIR), use_open_meteo=use_open_meteo
        )
    except adapt_to_local_shop.PiiViolationError as exc:
        raise HTTPException(
            status_code=400,
            detail={
                "error": "pii_detected",
                "message": str(exc),
                "triggered_columns": exc.triggered_columns,
                "triggered_patterns": exc.triggered_patterns,
            },
        ) from exc
    except ValueError as exc:
        raise HTTPException(status_code=400, detail=str(exc)) from exc

    records = df_pred.copy()
    records["date"] = pd.to_datetime(records["date"]).dt.strftime("%Y-%m-%d")
    for col in ("sales_qty", "forecast_qty", "p10", "p50", "p90"):
        records[col] = records[col].round(4)

    return {
        "inference_mode": "live_ml_api",
        "filename": file.filename,
        "rows": len(records),
        "q_adj": round(state.q_adj, 6),
        "wind_scale_warning": adapt_to_local_shop.WIND_SCALE_WARNING,
        "predictions": records.head(200).to_dict(orient="records"),
    }
