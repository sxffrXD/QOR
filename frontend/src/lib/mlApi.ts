const API_BASE = (import.meta.env.VITE_API_URL as string | undefined)?.replace(/\/$/, '') || '/api'

export interface HealthResponse {
  status: string
  inference_mode: string
  models: Record<string, boolean>
  n_features: number
  q_adj: number
  source_dataset: string
  version: string
}

export interface LivePredictResponse {
  inference_mode: string
  store_id: string
  sku_id: string
  date: string
  lgbm_point: number
  p10_raw: number
  p50: number
  p90_raw: number
  p10_calibrated: number
  p90_calibrated: number
  q_adj: number
  catboost_p50: number | null
  n_features: number
  inputs: {
    avg_temperature: number
    holiday_flag: number
    activity_flag: number
    discount: number
    history_days_used: number
  }
}

export interface LiveCsvPredictResponse {
  inference_mode: string
  filename: string
  rows: number
  q_adj: number
  wind_scale_warning: string
  predictions: Array<{
    date: string
    store_id: string | number
    sku_id: string | number
    sales_qty: number
    forecast_qty: number
    p10: number
    p50: number
    p90: number
    source_dataset: string
  }>
}

export async function checkApiHealth(): Promise<HealthResponse | null> {
  const controller = new AbortController()
  const timer = setTimeout(() => controller.abort(), 2500)
  try {
    const res = await fetch(`${API_BASE}/health`, { signal: controller.signal })
    if (!res.ok) return null
    return (await res.json()) as HealthResponse
  } catch {
    return null
  } finally {
    clearTimeout(timer)
  }
}

export async function predictLive(payload: {
  store_id: string
  sku_id: string
  date?: string
  temperature_c?: number
  promo_flag?: number
  holiday_flag?: number
}): Promise<LivePredictResponse> {
  const res = await fetch(`${API_BASE}/predict`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify(payload),
  })
  if (!res.ok) {
    const text = await res.text()
    throw new Error(text || `HTTP ${res.status}`)
  }
  return (await res.json()) as LivePredictResponse
}

export async function predictCsvLive(file: File, useOpenMeteo = true): Promise<LiveCsvPredictResponse> {
  const fd = new FormData()
  fd.append('file', file)
  fd.append('use_open_meteo', String(useOpenMeteo))
  const res = await fetch(`${API_BASE}/predict-csv`, {
    method: 'POST',
    body: fd,
  })
  const data = await res.json().catch(() => ({}))
  if (!res.ok) {
    const detail = data?.detail
    if (detail && typeof detail === 'object' && detail.message) {
      throw new Error(detail.message)
    }
    throw new Error(typeof detail === 'string' ? detail : `HTTP ${res.status}`)
  }
  return data as LiveCsvPredictResponse
}
