# -*- coding: utf-8 -*-
"""Адаптер для обезличенного локального CSV магазина Кызылорды (Закон РК о ПДн)."""

from __future__ import annotations

import json
import os
import re
from typing import Any

import joblib
import numpy as np
import pandas as pd

import forecast_core

FORBIDDEN_PII_COLS = {
    "fio", "full_name", "name", "phone", "telephone", "tel", "mobile",
    "iin", "bin", "card", "card_number", "email", "e_mail", "mail",
    "address", "receipt_id", "iban", "passport",
    "фио", "имя", "аты", "жөні", "иин", "жсн", "бин", "бсн",
    "телефон", "нөмір", "сот", "почта", "адрес", "мекенжай", "карта",
    "чек", "удостоверение", "клиент", "покупатель", "сатып_алушы",
    "customer", "client", "name_client",
}

SAFE_ID_COLS = {
    "date", "dt", "store_id", "sku_id", "product_id", "barcode", "ean",
    "category", "city_id", "sales_qty", "qty", "price", "discount",
    "holiday_flag", "activity_flag",
}

PII_VALUE_PATTERNS: list[tuple[str, re.Pattern[str], bool]] = [
    # (pattern_name, compiled_regex, skip_on_safe_id_cols)
    ("kz_phone", re.compile(r"(?:\+?7|8)[\s\-\(]?\d{3}[\s\-\)]?\d{3}[\s\-]?\d{2}[\s\-]?\d{2}"), False),
    ("kz_phone_compact", re.compile(r"(?<!\d)(?:\+?7|8)7\d{9}(?!\d)"), True),
    ("iin_bin_12digits", re.compile(r"(?<!\d)\d{12}(?!\d)"), True),
    ("email", re.compile(r"[A-Za-z0-9._%+-]+@[A-Za-z0-9.-]+\.[A-Za-z]{2,}"), False),
    ("card_16digits", re.compile(r"(?<!\d)(?:\d{4}[\s\-]?){3}\d{4}(?!\d)"), True),
]

WIND_SCALE_WARNING = (
    "avg_wind_level установлен в NaN: шкала wind_max Open-Meteo (км/ч) несовместима "
    "с безразмерной шкалой avg_wind_level (~1.36) из FreshRetailNet-50K."
)


class PiiViolationError(ValueError):
    """Raised when forbidden PII columns or value patterns are detected (without exposing values)."""

    def __init__(self, triggered_columns: list[str], triggered_patterns: list[str]):
        self.triggered_columns = sorted(set(triggered_columns))
        self.triggered_patterns = sorted(set(triggered_patterns))
        parts = []
        if self.triggered_columns:
            parts.append(f"колонки: {self.triggered_columns}")
        if self.triggered_patterns:
            parts.append(f"паттерны в значениях: {self.triggered_patterns}")
        super().__init__(
            "Обнаружены запрещённые поля или значения ПДн (Закон РК): "
            + "; ".join(parts)
            + ". Удалите или обезличьте их до загрузки."
        )


def _normalize_col(col: Any) -> str:
    return re.sub(r"[\s\-]+", "_", str(col or "").strip().lower())


def validate_no_pii(df: pd.DataFrame, max_rows: int = 10000) -> None:
    """Block dataframe if forbidden PII column names or PII value patterns are present."""
    triggered_cols: list[str] = []
    for c in df.columns:
        norm = _normalize_col(c)
        if norm in FORBIDDEN_PII_COLS:
            triggered_cols.append(str(c))

    triggered_patterns: list[str] = []
    sample_df = df.head(max_rows)

    for c in sample_df.columns:
        norm = _normalize_col(c)
        is_safe_id = norm in SAFE_ID_COLS
        col_series = sample_df[c].dropna()
        if col_series.empty:
            continue
        # Avoid false positives on numeric prices/floats containing decimals for digit-only rules
        is_float_col = pd.api.types.is_float_dtype(sample_df[c])
        text_vals = col_series.astype(str).tolist()
        for pat_name, rx, skip_on_safe in PII_VALUE_PATTERNS:
            if skip_on_safe and is_safe_id:
                continue
            if is_float_col and pat_name in ("iin_bin_12digits", "card_16digits", "kz_phone_compact"):
                continue
            for val in text_vals:
                if "." in val and pat_name in ("iin_bin_12digits", "card_16digits"):
                    continue
                if rx.search(val):
                    triggered_patterns.append(f"{pat_name}@{c}")
                    break

    if triggered_cols or triggered_patterns:
        raise PiiViolationError(triggered_cols, triggered_patterns)


def read_csv_auto(csv_path_or_buffer: Any) -> pd.DataFrame:
    """Read CSV with UTF-8-SIG / UTF-8 encoding and auto-detected ';' or ',' delimiter."""
    if isinstance(csv_path_or_buffer, (bytes, bytearray)):
        raw_bytes = bytes(csv_path_or_buffer)
    elif hasattr(csv_path_or_buffer, "read"):
        raw_bytes = csv_path_or_buffer.read()
    else:
        with open(csv_path_or_buffer, "rb") as f:
            raw_bytes = f.read()

    text = None
    for enc in ("utf-8-sig", "utf-8"):
        try:
            text = raw_bytes.decode(enc)
            break
        except UnicodeDecodeError:
            continue
    if text is None:
        text = raw_bytes.decode("utf-8", errors="replace")

    sample = text[:4096]
    sep = ";" if sample.count(";") > sample.count(",") else ","
    import io
    return pd.read_csv(io.StringIO(text), sep=sep)


def predict_local_shop(
    csv_path_or_buffer: Any,
    work_dir: str,
    use_open_meteo: bool = True,
) -> pd.DataFrame:
    df = read_csv_auto(csv_path_or_buffer)
    validate_no_pii(df)

    required = {"date", "store_id", "sku_id", "sales_qty"}
    miss = required - set(df.columns)
    if miss:
        raise ValueError(f"Не хватает обязательных колонок: {sorted(miss)}")

    df["date"] = pd.to_datetime(df["date"])
    weather_df = None
    if use_open_meteo:
        weather_df = forecast_core.load_kyzylorda_weather(
            df["date"].min().strftime("%Y-%m-%d"), include_forecast=True
        )
        if not weather_df.empty and "temp_mean_c" in weather_df.columns:
            # NOTE: wind_max (km/h) is NOT mapped to avg_wind_level (~1.36 dimensionless FRN scale)
            weather_df = weather_df.rename(
                columns={"temp_mean_c": "avg_temperature", "precip_mm": "precpt"}
            )

    feat = forecast_core.build_features(df, weather_df=weather_df, max_lag=14, use_kz_calendar=True)
    # Explicitly leave avg_wind_level as NaN due to scale incompatibility with Open-Meteo wind_max
    feat["avg_wind_level"] = np.nan

    models_dir = os.path.join(work_dir, "models")
    with open(os.path.join(models_dir, "categories_map.json"), "r", encoding="utf-8") as f:
        cats = json.load(f)
    with open(os.path.join(models_dir, "feature_cols.json"), "r", encoding="utf-8") as f:
        fcols = json.load(f)

    conformal_path = os.path.join(models_dir, "conformal_params.json")
    q_adj = 0.0
    if os.path.exists(conformal_path):
        with open(conformal_path, "r", encoding="utf-8") as f:
            q_adj = float(json.load(f).get("q_adj", 0.0))

    feat = forecast_core.encode_categoricals(
        feat, [c for c in ["store_id", "sku_id", "category", "city_id"] if c in feat.columns], cats
    )
    for c in fcols:
        if c not in feat.columns:
            feat[c] = np.nan

    X = feat[fcols]
    point_model = joblib.load(os.path.join(models_dir, "lgbm_point.joblib"))
    feat["forecast_qty"] = np.maximum(0.0, point_model.predict(X))

    p10_path = os.path.join(models_dir, "lgbm_p10.joblib")
    p50_path = os.path.join(models_dir, "lgbm_p50.joblib")
    p90_path = os.path.join(models_dir, "lgbm_p90.joblib")
    if os.path.exists(p10_path) and os.path.exists(p50_path) and os.path.exists(p90_path):
        p10_raw = np.maximum(0.0, joblib.load(p10_path).predict(X))
        p50_raw = np.maximum(0.0, joblib.load(p50_path).predict(X))
        p90_raw = np.maximum(0.0, joblib.load(p90_path).predict(X))

        # Monotonicity p10 <= p50 <= p90 and CQR calibration
        p50 = np.maximum(p50_raw, p10_raw)
        p90 = np.maximum(p90_raw, p50)
        feat["p10"] = np.maximum(0.0, p10_raw - q_adj)
        feat["p50"] = p50
        feat["p90"] = p90 + q_adj
    else:
        feat["p10"] = feat["forecast_qty"]
        feat["p50"] = feat["forecast_qty"]
        feat["p90"] = feat["forecast_qty"]

    feat["source_dataset"] = "local_store_kyzylorda"
    return feat[
        ["date", "store_id", "sku_id", "sales_qty", "forecast_qty", "p10", "p50", "p90", "source_dataset"]
    ]
