# -*- coding: utf-8 -*-
import time
import numpy as np
import pandas as pd
import requests

# Официальные праздники Республики Казахстан
# ВНИМАНИЕ по 2027 г.: религиозные праздники (Ораза айт / Құрбан айт) в 2027 году
# НЕ вписаны наугад — перед продом/защитой сверьте их с официальным
# производственным календарём РК на https://adilet.zan.kz
KZ_HOLIDAYS = {
    2024: [
        "2024-01-01", "2024-01-02", "2024-03-08", "2024-03-21", "2024-03-22", "2024-03-23",
        "2024-05-01", "2024-05-07", "2024-05-09", "2024-07-06", "2024-08-30", "2024-10-25", "2024-12-16",
    ],
    2025: [
        "2025-01-01", "2025-01-02", "2025-03-08", "2025-03-21", "2025-03-22", "2025-03-23",
        "2025-03-24", "2025-03-25", "2025-05-01", "2025-05-07", "2025-05-09", "2025-06-06",
        "2025-07-06", "2025-08-30", "2025-10-25", "2025-12-16",
    ],
    2026: [
        "2026-01-01", "2026-01-02", "2026-03-08", "2026-03-15", "2026-03-20", "2026-03-21",
        "2026-03-22", "2026-03-23", "2026-05-01", "2026-05-07", "2026-05-09", "2026-05-27",
        "2026-07-06", "2026-10-25", "2026-12-16",
    ],
    # 2027: только фиксированные гос. праздники; Ораза айт / Құрбан айт нужно сверить по adilet.zan.kz
    2027: [
        "2027-01-01", "2027-01-02", "2027-03-08", "2027-03-21", "2027-03-22", "2027-03-23",
        "2027-05-01", "2027-05-07", "2027-05-09", "2027-07-06", "2027-08-30", "2027-10-25", "2027-12-16",
    ],
}


def get_holidays_set():
    h_set = set()
    for dates in KZ_HOLIDAYS.values():
        h_set.update(dates)
    return h_set


def load_kyzylorda_weather(start_date, end_date=None, include_forecast=True):
    if end_date is None:
        end_date = pd.Timestamp.now(tz="Asia/Qyzylorda").strftime("%Y-%m-%d")

    params_arch = {
        "latitude": 44.8488,
        "longitude": 65.4823,
        "start_date": start_date,
        "end_date": end_date,
        "daily": "temperature_2m_max,temperature_2m_min,temperature_2m_mean,precipitation_sum,rain_sum,snowfall_sum,precipitation_hours,wind_speed_10m_max,shortwave_radiation_sum",
        "timezone": "Asia/Qyzylorda",
    }

    def fetch_with_retry(url, p):
        for attempt in range(3):
            try:
                r = requests.get(url, params=p, timeout=30)
                if r.status_code == 429:
                    retry_after = int(r.headers.get("Retry-After", 5))
                    time.sleep(retry_after)
                    continue
                r.raise_for_status()
                return r.json()
            except Exception:
                if attempt == 2:
                    return None
                time.sleep(2)
        return None

    data_arch = fetch_with_retry("https://archive-api.open-meteo.com/v1/archive", params_arch)
    df_arch = pd.DataFrame()
    if data_arch and "daily" in data_arch:
        df_arch = pd.DataFrame(data_arch["daily"])
        if not df_arch.empty:
            df_arch = df_arch.set_index("time")
            weather_fields = [c for c in df_arch.columns]
            if weather_fields:
                df_arch = df_arch.dropna(subset=weather_fields, how="all")

    df_fore = pd.DataFrame()
    if include_forecast:
        params_fore = params_arch.copy()
        params_fore["start_date"] = (pd.to_datetime(end_date) - pd.Timedelta(days=2)).strftime("%Y-%m-%d")
        params_fore["end_date"] = (pd.to_datetime(end_date) + pd.Timedelta(days=14)).strftime("%Y-%m-%d")
        data_fore = fetch_with_retry("https://api.open-meteo.com/v1/forecast", params_fore)
        if data_fore and "daily" in data_fore:
            df_fore = pd.DataFrame(data_fore["daily"])
            if not df_fore.empty:
                df_fore = df_fore.set_index("time")

    if df_arch.empty and df_fore.empty:
        cols = [
            "date", "temp_max_c", "temp_min_c", "temp_mean_c",
            "precip_mm", "rain_sum", "snowfall_sum", "precip_hours", "wind_max", "radiation",
        ]
        return pd.DataFrame(columns=cols)

    if not df_arch.empty and not df_fore.empty:
        df_combined = df_arch.combine_first(df_fore)
    elif not df_arch.empty:
        df_combined = df_arch
    else:
        df_combined = df_fore

    df_combined = df_combined[~df_combined.index.duplicated(keep="first")].reset_index().rename(columns={"time": "date"})
    df_combined.rename(
        columns={
            "temperature_2m_max": "temp_max_c",
            "temperature_2m_min": "temp_min_c",
            "temperature_2m_mean": "temp_mean_c",
            "precipitation_sum": "precip_mm",
            "wind_speed_10m_max": "wind_max",
            "shortwave_radiation_sum": "radiation",
        },
        inplace=True,
    )
    return df_combined.reset_index(drop=True)


def encode_categoricals(df, cat_cols, categories_map):
    df_encoded = df.copy()
    for c in cat_cols:
        if c in df_encoded.columns:
            cats = categories_map.get(c, [])
            series = df_encoded[c]
            if cats and isinstance(cats[0], (int, np.integer)):
                series = pd.to_numeric(series, errors="coerce")
            codes = pd.Categorical(series, categories=cats).codes.astype("float32")
            codes[codes < 0] = np.nan
            df_encoded[c] = codes
    return df_encoded


def build_features(df, weather_df=None, max_lag=14, use_kz_calendar=True):
    df = df.copy()
    df["date"] = pd.to_datetime(df["date"])
    df = df.sort_values(by=["store_id", "sku_id", "date"]).reset_index(drop=True)

    df["dayofweek"] = df["date"].dt.dayofweek
    df["month"] = df["date"].dt.month
    df["day"] = df["date"].dt.day

    ramadan_mask = ((df["date"] >= "2026-02-19") & (df["date"] <= "2026-03-19")) | (
        (df["date"] >= "2027-02-08") & (df["date"] <= "2027-03-08")
    )
    df["is_ramadan"] = ramadan_mask.astype(np.float32)

    if use_kz_calendar:
        holidays = get_holidays_set()
        h_dates = pd.to_datetime(list(holidays))
        df["holiday_flag"] = df["date"].isin(h_dates).astype(np.float32)
        dates_idx = df["date"].drop_duplicates().sort_values()
        days_to_h = []
        days_after_h = []
        for d in dates_idx:
            diffs = (h_dates - d).days
            future_diffs = diffs[diffs >= 0]
            past_diffs = diffs[diffs < 0]
            days_to_h.append(int(future_diffs.min()) if len(future_diffs) > 0 else 999)
            days_after_h.append(int(abs(past_diffs.max())) if len(past_diffs) > 0 else 999)
        dist_df = pd.DataFrame({"date": dates_idx, "days_to_holiday": days_to_h, "days_after_holiday": days_after_h})
        df = df.merge(dist_df, on="date", how="left")
        df["is_school_start"] = (((df["month"] == 8) & (df["day"] >= 25)) | ((df["month"] == 9) & (df["day"] <= 3))).astype(np.float32)
        df["is_payday"] = df["day"].isin([1, 2, 3, 10, 15, 25, 30]).astype(np.float32)
        df["is_salary_week"] = df["day"].isin(list(range(25, 32)) + list(range(1, 6))).astype(np.float32)
    else:
        if "holiday_flag" in df.columns:
            df["holiday_flag"] = df["holiday_flag"].astype(np.float32)
        else:
            df["holiday_flag"] = 0.0
        df["days_to_holiday"] = 999.0
        df["days_after_holiday"] = 999.0
        df["is_school_start"] = 0.0
        df["is_payday"] = 0.0
        df["is_salary_week"] = 0.0

    if weather_df is not None and use_kz_calendar and not weather_df.empty:
        w = weather_df.copy()
        w["date"] = pd.to_datetime(w["date"])
        df = df.merge(w, on="date", how="left")

    # Compute shift and rolling strictly inside transform per (store_id, sku_id) to guarantee zero cross-group leakage
    df = df.sort_values(by=["store_id", "sku_id", "date"]).reset_index(drop=True)
    grp = df.groupby(["store_id", "sku_id"], sort=False)["sales_qty"]
    for lag in range(1, max_lag + 1):
        df[f"sales_qty_lag_{lag}"] = grp.transform(lambda s, l=lag: s.shift(l))

    df["sales_roll_mean_7"] = grp.transform(lambda s: s.shift(1).rolling(7, min_periods=1).mean())
    df["sales_roll_std_7"] = grp.transform(lambda s: s.shift(1).rolling(7, min_periods=1).std())
    df["sales_roll_mean_14"] = grp.transform(lambda s: s.shift(1).rolling(14, min_periods=1).mean())
    return df


def assert_no_leakage(feature_df, original_df, t0):
    t0 = pd.to_datetime(t0)
    corrupted_df = original_df.copy()
    corrupted_df["date"] = pd.to_datetime(corrupted_df["date"])
    corrupted_df.loc[corrupted_df["date"] >= t0, "sales_qty"] = (
        corrupted_df.loc[corrupted_df["date"] >= t0, "sales_qty"] * 100 + 999
    )
    corrupted_features = build_features(corrupted_df, max_lag=14, use_kz_calendar=False)
    feat_before = feature_df[feature_df["date"] < t0].sort_values(by=["store_id", "sku_id", "date"]).reset_index(drop=True)
    corr_before = corrupted_features[corrupted_features["date"] < t0].sort_values(by=["store_id", "sku_id", "date"]).reset_index(drop=True)
    weather_cols = [
        "temp_max_c", "temp_min_c", "temp_mean_c", "precip_mm",
        "rain_sum", "snowfall_sum", "precip_hours", "wind_max", "radiation",
    ]
    check_cols = [c for c in feat_before.columns if (c in corr_before.columns) and (c not in ["sales_qty"] + weather_cols)]
    pd.testing.assert_frame_equal(feat_before[check_cols], corr_before[check_cols], check_dtype=False)
