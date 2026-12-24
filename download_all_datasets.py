"""Download real datasets into data_raw/ without touching existing project code."""

from __future__ import annotations

import argparse
import os
import shutil
import subprocess
import time
from datetime import date, timedelta
from pathlib import Path

import pandas as pd
import pyarrow.parquet as pq
import requests
from huggingface_hub import hf_hub_download, list_repo_files

DATA_RAW = Path("data_raw")
KYZYLORDA_LAT = 44.8488
KYZYLORDA_LON = 65.4823
TIMEZONE = "Asia/Qyzylorda"
DAILY_VARS = [
    "temperature_2m_max",
    "temperature_2m_min",
    "temperature_2m_mean",
    "precipitation_sum",
    "wind_speed_10m_max",
    "weather_code",
]


def request_with_retry(url: str, params: dict, max_retries: int = 5, timeout: int = 30) -> dict:
    """GET JSON with retry handling for HTTP 429 (Retry-After) and transient errors."""
    for attempt in range(1, max_retries + 1):
        resp = requests.get(url, params=params, timeout=timeout)
        if resp.status_code == 429:
            retry_after = resp.headers.get("Retry-After")
            wait_s = float(retry_after) if retry_after and retry_after.replace(".", "", 1).isdigit() else 2.0 * attempt
            print(f"[Open-Meteo] HTTP 429, ждём {wait_s:.1f}s (попытка {attempt}/{max_retries})...")
            time.sleep(wait_s)
            continue
        if resp.status_code >= 500 and attempt < max_retries:
            wait_s = 2.0 * attempt
            print(f"[Open-Meteo] HTTP {resp.status_code}, повтор через {wait_s:.1f}s...")
            time.sleep(wait_s)
            continue
        resp.raise_for_status()
        return resp.json()
    raise RuntimeError(f"Не удалось получить ответ от {url} после {max_retries} попыток")


def download_freshretailnet() -> list[dict]:
    """List repo files, download train parquet from Dingdong-Inc/FreshRetailNet-50K, inspect ParquetFile metadata."""
    repo_id = "Dingdong-Inc/FreshRetailNet-50K"
    out_dir = DATA_RAW / "freshretailnet50k"
    out_dir.mkdir(parents=True, exist_ok=True)

    print(f"\n=== 1. Hugging Face: {repo_id} ===")
    files = list_repo_files(repo_id=repo_id, repo_type="dataset")
    print("Файлы в репозитории:")
    for f in files:
        print(f"  - {f}")

    # Priority: data/train.parquet, otherwise any .parquet with 'train' in its path
    target = next((f for f in files if f.lower() == "data/train.parquet"), None)
    if not target:
        target = next((f for f in files if f.lower().endswith(".parquet") and "train" in f.lower()), None)
    if not target:
        raise FileNotFoundError(f"В {repo_id} не найден train .parquet файл")

    print(f"Выбран файл для скачивания: {target}")
    local_path = Path(
        hf_hub_download(
            repo_id=repo_id,
            filename=target,
            repo_type="dataset",
            local_dir=str(out_dir),
        )
    )

    pf = pq.ParquetFile(local_path)
    num_rows = pf.metadata.num_rows
    size_mb = local_path.stat().st_size / (1024 * 1024)
    print(f"Скачан: {local_path} ({size_mb:.2f} МБ), строк: {num_rows:,}")
    print("Схема колонок:")
    print(pf.schema_arrow)

    return [{"path": str(local_path), "size_mb": size_mb, "rows": num_rows}]


def _daily_json_to_df(payload: dict) -> pd.DataFrame:
    daily = payload.get("daily", {})
    dates = daily.get("time", [])
    if not dates:
        return pd.DataFrame(columns=DAILY_VARS)
    df = pd.DataFrame({"date": dates, **{v: daily.get(v) for v in DAILY_VARS}})
    df["date"] = pd.to_datetime(df["date"]).dt.strftime("%Y-%m-%d")
    return df.drop_duplicates(subset=["date"]).set_index("date")


def download_kyzylorda_weather() -> list[dict]:
    """Download Kyzylorda historical archive + 16d forecast from Open-Meteo and merge via combine_first."""
    DATA_RAW.mkdir(parents=True, exist_ok=True)
    yesterday = (date.today() - timedelta(days=1)).isoformat()
    print(f"\n=== 2. Open-Meteo Погода Кызылорды ({KYZYLORDA_LAT}, {KYZYLORDA_LON}, tz={TIMEZONE}) ===")

    archive_url = "https://archive-api.open-meteo.com/v1/archive"
    archive_params = {
        "latitude": KYZYLORDA_LAT,
        "longitude": KYZYLORDA_LON,
        "start_date": "2022-01-01",
        "end_date": yesterday,
        "daily": ",".join(DAILY_VARS),
        "timezone": TIMEZONE,
    }
    archive_json = request_with_retry(archive_url, archive_params, timeout=30)
    df_archive = _daily_json_to_df(archive_json)
    before_drop = len(df_archive)
    df_archive = df_archive.dropna(subset=DAILY_VARS, how="all")
    print(f"Archive строк до/после отбрасывания полностью NaN: {before_drop} -> {len(df_archive)}")

    forecast_url = "https://api.open-meteo.com/v1/forecast"
    forecast_params = {
        "latitude": KYZYLORDA_LAT,
        "longitude": KYZYLORDA_LON,
        "daily": ",".join(DAILY_VARS),
        "timezone": TIMEZONE,
        "forecast_days": 16,
    }
    forecast_json = request_with_retry(forecast_url, forecast_params, timeout=30)
    df_forecast = _daily_json_to_df(forecast_json)
    print(f"Forecast (16 дн.) строк: {len(df_forecast)}")

    # Archive has priority over forecast; no duplicate dates
    merged = df_archive.combine_first(df_forecast).sort_index()
    merged = merged[~merged.index.duplicated(keep="first")].reset_index()

    out_csv = DATA_RAW / "kyzylorda_weather_daily.csv"
    merged.to_csv(out_csv, index=False, encoding="utf-8")
    size_mb = out_csv.stat().st_size / (1024 * 1024)
    print(f"Сохранено: {out_csv} ({size_mb:.4f} МБ), строк: {len(merged)}")
    return [{"path": str(out_csv), "size_mb": size_mb, "rows": len(merged)}]


def download_optional_kaggle() -> list[dict]:
    """Download Kaggle datasets only if credentials exist; skip cleanly on missing token or unaccepted rules."""
    print("\n=== 3a. Опционально: Kaggle ===")
    kaggle_json = Path.home() / ".kaggle" / "kaggle.json"
    has_env = bool(os.environ.get("KAGGLE_USERNAME") and os.environ.get("KAGGLE_KEY"))
    if not kaggle_json.exists() and not has_env:
        print("Пропуск Kaggle: не найден ~/.kaggle/kaggle.json и не заданы KAGGLE_USERNAME / KAGGLE_KEY.")
        return []

    kaggle_cli = shutil.which("kaggle")
    if not kaggle_cli:
        print("Пропуск Kaggle: CLI `kaggle` не установлен.")
        return []

    out_dir = DATA_RAW / "kaggle"
    out_dir.mkdir(parents=True, exist_ok=True)
    downloaded: list[dict] = []
    for comp in ("demand-forecasting-kernels-only", "m5-forecasting-accuracy"):
        comp_dir = out_dir / comp
        comp_dir.mkdir(parents=True, exist_ok=True)
        try:
            subprocess.run(
                [kaggle_cli, "competitions", "download", "-c", comp, "-p", str(comp_dir)],
                check=True,
                capture_output=True,
                text=True,
            )
            for p in comp_dir.glob("*"):
                if p.is_file():
                    downloaded.append({"path": str(p), "size_mb": p.stat().st_size / (1024 * 1024), "rows": None})
            print(f"Скачан Kaggle competition: {comp}")
        except subprocess.CalledProcessError as exc:
            err = (exc.stderr or exc.stdout or "").strip()
            print(f"Пропуск {comp}: ошибка доступа или не приняты правила соревнования ({err[:180]})")
    return downloaded


def download_optional_uci(force_with_uci: bool) -> list[dict]:
    """Download UCI Online Retail II (id=502) if ucimlrepo is installed or --with-uci is passed."""
    print("\n=== 3b. Опционально: UCI Online Retail II (id=502) ===")
    try:
        from ucimlrepo import fetch_ucirepo  # type: ignore
    except ImportError:
        if force_with_uci:
            print("Пропуск UCI: пакет `ucimlrepo` не установлен (передан --with-uci, но модуля нет).")
        else:
            print("Пропуск UCI: пакет `ucimlrepo` не установлен.")
        return []

    out_dir = DATA_RAW / "uci"
    out_dir.mkdir(parents=True, exist_ok=True)
    try:
        ds = fetch_ucirepo(id=502)
        df = ds.data.original if ds.data.original is not None else ds.data.features
        out_csv = out_dir / "online_retail_ii.csv"
        df.to_csv(out_csv, index=False, encoding="utf-8")
        size_mb = out_csv.stat().st_size / (1024 * 1024)
        print(f"Скачан UCI Online Retail II: {out_csv} ({size_mb:.2f} МБ), строк: {len(df):,}")
        return [{"path": str(out_csv), "size_mb": size_mb, "rows": len(df)}]
    except Exception as exc:
        print(f"Пропуск UCI из-за ошибки загрузки: {exc}")
        return []


def main() -> None:
    parser = argparse.ArgumentParser(description="Download real datasets into data_raw/")
    parser.add_argument("--with-uci", action="store_true", help="Attempt to fetch UCI Online Retail II (id=502)")
    args = parser.parse_args()

    results: list[dict] = []
    results.extend(download_freshretailnet())
    results.extend(download_kyzylorda_weather())
    results.extend(download_optional_kaggle())
    results.extend(download_optional_uci(args.with_uci))

    print("\n================ ИТОГОВАЯ СВОДКА ================")
    for item in results:
        rows_str = f"{item['rows']:,}" if item["rows"] is not None else "n/a (архив)"
        print(f"• {item['path']} | {item['size_mb']:.2f} МБ | строк: {rows_str}")


if __name__ == "__main__":
    main()
