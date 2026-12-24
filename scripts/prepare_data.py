import io
import json
import os
import sys
import zipfile
from datetime import datetime, timezone

import pandas as pd

OUT = os.path.join("frontend", "public", "data")
CHARTS = os.path.join(OUT, "charts")
ML_RUNTIME = "ml_runtime"
ML_MODELS = os.path.join(ML_RUNTIME, "models")
ML_CHECKPOINTS = os.path.join(ML_RUNTIME, "checkpoints")

for d in (CHARTS, ML_MODELS, ML_CHECKPOINTS):
    os.makedirs(d, exist_ok=True)

candidates = (
    [sys.argv[1]]
    if len(sys.argv) > 1
    else ["hackathon_artifacts (1).zip", "hackathon_artifacts.zip"]
)
zip_path = next((p for p in candidates if os.path.exists(p)), None)
if not zip_path:
    raise FileNotFoundError("Положи hackathon_artifacts (1).zip в корень проекта!")


def match(names: list[str], suffix: str) -> str | None:
    s = suffix.lower()
    for n in names:
        if n.replace("\\", "/").lower().endswith(s):
            return n
    return None


with zipfile.ZipFile(zip_path, "r") as zf:
    names = zf.namelist()

    # 1. Browser static JSON/CSV outputs -> frontend/public/data/ (NO binary models here)
    for rel in [
        "outputs/data_quality_report.json",
        "outputs/metrics_comparison.json",
        "outputs/ablation_report.json",
        "outputs/backtest_savings.json",
        "outputs/local_validation_report.json",
        "outputs/forecasts_14d.csv",
        "outputs/inventory_plan.csv",
        "outputs/feature_importance.csv",
        "outputs/stress_test_kyzylorda.csv",
        "models/conformal_params.json",
        "models/feature_cols.json",
    ]:
        k = match(names, rel)
        if k:
            with open(os.path.join(OUT, os.path.basename(rel)), "wb") as f:
                f.write(zf.read(k))

    # 2. Trained model artifacts -> ml_runtime/models/ (kept server-side only)
    for rel in [
        "models/lgbm_point.joblib",
        "models/lgbm_p10.joblib",
        "models/lgbm_p50.joblib",
        "models/lgbm_p90.joblib",
        "models/catboost_p50.cbm",
        "models/categories_map.json",
        "models/feature_cols.json",
        "models/conformal_params.json",
    ]:
        k = match(names, rel)
        if k:
            with open(os.path.join(ML_MODELS, os.path.basename(rel)), "wb") as f:
                f.write(zf.read(k))

    # Copy Python runtime helpers only if not yet present in ml_runtime/ (preserves local fixes)
    for py_mod in ("forecast_core.py", "adapt_to_local_shop.py"):
        dst = os.path.join(ML_RUNTIME, py_mod)
        if not os.path.exists(dst):
            k = match(names, py_mod)
            if k:
                with open(dst, "wb") as f:
                    f.write(zf.read(k))

    # 3. 7 pairs of 300 DPI charts -> frontend/public/data/charts/
    chart_files = []
    for n in names:
        norm = n.replace("\\", "/")
        if "outputs/charts/" in norm and norm.endswith(".png"):
            fname = os.path.basename(norm)
            with open(os.path.join(CHARTS, fname), "wb") as f:
                f.write(zf.read(n))
            chart_files.append(fname)

    # 4. frn_sample.parquet -> ml_runtime/checkpoints/ + compact browser JSONs
    pq_key = match(names, "checkpoints/frn_sample.parquet")
    if pq_key:
        pq_bytes = zf.read(pq_key)
        with open(os.path.join(ML_CHECKPOINTS, "frn_sample.parquet"), "wb") as f:
            f.write(pq_bytes)

        raw = pd.read_parquet(io.BytesIO(pq_bytes))
        raw["date"] = pd.to_datetime(raw["date"])
        raw["store_id"] = raw["store_id"].astype(str)
        raw["sku_id"] = raw["sku_id"].astype(str)

        fc = pd.read_csv(os.path.join(OUT, "forecasts_14d.csv"))
        hold_start = pd.to_datetime(fc["date"]).min()

        daily = raw.groupby("date", as_index=False).agg(
            total_sales=("sales_qty", "sum"),
            stockout_rate=("stockout_flag", "mean"),
        )
        daily["date"] = daily["date"].dt.strftime("%Y-%m-%d")
        daily["total_sales"] = daily["total_sales"].round(2)
        daily["stockout_rate"] = daily["stockout_rate"].round(4)
        daily.to_json(os.path.join(OUT, "daily_90d.json"), orient="records", force_ascii=False)

        hist = raw[raw["date"] < hold_start].sort_values("date")
        ma7 = hist.groupby(["store_id", "sku_id"])["sales_qty"].apply(
            lambda s: round(float(s.tail(7).mean()), 6)
        )
        mean_s = hist.groupby(["store_id", "sku_id"])["sales_qty"].mean().round(6)
        hist_stats = pd.DataFrame({"ma7": ma7, "mean_sales": mean_s}).reset_index()
        hist_stats.to_json(os.path.join(OUT, "hist_stats.json"), orient="records", force_ascii=False)

        hold = raw[raw["date"] >= hold_start][
            ["date", "store_id", "sku_id", "sales_qty", "stockout_flag"]
        ].copy()
        hold["date"] = hold["date"].dt.strftime("%Y-%m-%d")
        hold["sales_qty"] = hold["sales_qty"].round(4)
        hold.to_json(os.path.join(OUT, "holdout_actuals.json"), orient="records", force_ascii=False)

data_files = sorted(
    f for f in os.listdir(OUT) if os.path.isfile(os.path.join(OUT, f)) and f != "manifest.json"
)
manifest = {
    "source_zip": os.path.basename(zip_path),
    "generated_at": datetime.now(timezone.utc).isoformat(timespec="seconds"),
    "files": data_files,
    "charts": sorted(chart_files),
    "ml_models": sorted(os.listdir(ML_MODELS)),
}
with open(os.path.join(OUT, "manifest.json"), "w", encoding="utf-8") as f:
    json.dump(manifest, f, ensure_ascii=False, indent=2)

print("OK: frontend/public/data:", sorted(os.listdir(OUT)))
print("OK: ml_runtime/models:", sorted(os.listdir(ML_MODELS)))
