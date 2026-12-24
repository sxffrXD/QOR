import Papa from 'papaparse'
import type { ForecastRow, HistStatRow, HoldoutRow } from './qorMath'

export interface InventoryPlanRow {
  date: string
  store_id: string
  sku_id: string
  h: number
  forecast_qty: number
  p10: number
  p50: number
  p90: number
  source_dataset: string
  units: string
  mean_sales: number
  ABC: 'A' | 'B' | 'C'
  XYZ: 'X' | 'Y' | 'Z'
  assumed_init_stock: number
  safety_stock: number
  rop: number
  order_qty: number
  moq_exceeds_shelf_life_demand: boolean
  price_is_assumed: boolean
  stock_is_assumed: boolean
  assumed_unit_price_kzt: number
  status_code: 'CRITICAL' | 'REORDER' | 'OVERSTOCK' | 'OK'
  status_ru: string
  status_kz: string
  status_color: string
}

export interface FeatureImportanceRow {
  feature: string
  gain: number
  split: number
}

export interface StressTestRow {
  scenario: string
  date: string
  store_id: string
  sku_id: string
  forecast_qty: number
  temp_input_c: number
  is_local_stress_test: boolean
  source_dataset: string
}

export interface Daily90Row {
  date: string
  total_sales: number
  stockout_rate: number
}

export interface QorBundle {
  ready: boolean
  errorMessage?: string
  manifest: { source_zip: string; generated_at: string; files: string[]; charts: string[] }
  dataQuality: any
  metricsComparison: any
  ablationReport: any
  backtestSavings: any
  localValidation: any
  conformalParams: any
  featureCols: string[]
  forecasts14d: ForecastRow[]
  inventoryPlan: InventoryPlanRow[]
  featureImportance: FeatureImportanceRow[]
  stressTest: StressTestRow[]
  daily90d: Daily90Row[]
  histStats: HistStatRow[]
  holdoutActuals: HoldoutRow[]
}

async function fetchJson<T>(url: string): Promise<T> {
  const res = await fetch(url)
  if (!res.ok) throw new Error(`Missing artifact: ${url} (HTTP ${res.status})`)
  return res.json() as Promise<T>
}

async function fetchCsv<T>(url: string): Promise<T[]> {
  const res = await fetch(url)
  if (!res.ok) throw new Error(`Missing artifact: ${url} (HTTP ${res.status})`)
  const text = await res.text()
  const parsed = Papa.parse<T>(text, {
    header: true,
    dynamicTyping: true,
    skipEmptyLines: true,
  })
  return parsed.data
}

export async function loadQorData(): Promise<QorBundle> {
  const base = '/data'
  const manifest = await fetchJson<QorBundle['manifest']>(`${base}/manifest.json`)
  const [
    dataQuality,
    metricsComparison,
    ablationReport,
    backtestSavings,
    localValidation,
    conformalParams,
    featureCols,
    forecasts14d,
    inventoryPlan,
    featureImportance,
    stressTest,
    daily90d,
    histStats,
    holdoutActuals,
  ] = await Promise.all([
    fetchJson(`${base}/data_quality_report.json`),
    fetchJson(`${base}/metrics_comparison.json`),
    fetchJson(`${base}/ablation_report.json`),
    fetchJson(`${base}/backtest_savings.json`),
    fetchJson(`${base}/local_validation_report.json`),
    fetchJson(`${base}/conformal_params.json`),
    fetchJson<string[]>(`${base}/feature_cols.json`),
    fetchCsv<ForecastRow>(`${base}/forecasts_14d.csv`),
    fetchCsv<InventoryPlanRow>(`${base}/inventory_plan.csv`),
    fetchCsv<FeatureImportanceRow>(`${base}/feature_importance.csv`),
    fetchCsv<StressTestRow>(`${base}/stress_test_kyzylorda.csv`),
    fetchJson<Daily90Row[]>(`${base}/daily_90d.json`),
    fetchJson<HistStatRow[]>(`${base}/hist_stats.json`),
    fetchJson<HoldoutRow[]>(`${base}/holdout_actuals.json`),
  ])

  return {
    ready: true,
    manifest,
    dataQuality,
    metricsComparison,
    ablationReport,
    backtestSavings,
    localValidation,
    conformalParams,
    featureCols,
    forecasts14d: forecasts14d.map((r) => ({
      ...r,
      store_id: String(r.store_id),
      sku_id: String(r.sku_id),
    })),
    inventoryPlan: inventoryPlan.map((r) => ({
      ...r,
      store_id: String(r.store_id),
      sku_id: String(r.sku_id),
    })),
    featureImportance,
    stressTest,
    daily90d,
    histStats: histStats.map((r) => ({
      ...r,
      store_id: String(r.store_id),
      sku_id: String(r.sku_id),
    })),
    holdoutActuals: holdoutActuals.map((r) => ({
      ...r,
      store_id: String(r.store_id),
      sku_id: String(r.sku_id),
    })),
  }
}
