import React, { useState } from 'react'
import Papa from 'papaparse'
import { AlertTriangle, CloudSun, Download, ShieldAlert, UploadCloud, CheckCircle2, Cpu } from 'lucide-react'
import type { QorBundle } from '../lib/dataLoader'
import { FORBIDDEN_PII_COLS } from '../lib/qorMath'
import { predictCsvLive, predictLive, type LiveCsvPredictResponse, type LivePredictResponse } from '../lib/mlApi'
import { QOR_DICT, type Lang } from '../lib/i18n'

interface LiveWeatherState {
  tempC: number
  tempMax: number
  tempMin: number
  windMax: number
  precipMm: number
  badgeRu: string
  badgeKz: string
  badgeColor: string
}

function getWeatherBadge(tempMax: number, tempMin: number, precipMm: number, windMax: number, code: number) {
  if (tempMax >= 35) return { ru: 'Жара ≥35°C', kz: 'Аномалды ыстық', color: '#FBBF24' }
  if (tempMin <= -15) return { ru: 'Мороз ≤−15°C', kz: 'Қатты аяз', color: '#FB7185' }
  if ((code >= 71 && code <= 77) || code === 85 || code === 86) return { ru: 'Снегопад', kz: 'Қар жаууы', color: '#38BDF8' }
  if (precipMm >= 1 || (code >= 51 && code <= 67) || (code >= 80 && code <= 82) || code >= 95) {
    return { ru: 'Дождь', kz: 'Жаңбыр', color: '#818CF8' }
  }
  if (windMax >= 30) return { ru: 'Сильный ветер', kz: 'Қатты жел', color: '#FBBF24' }
  return { ru: 'Норма', kz: 'Қалыпты', color: '#34D399' }
}

export default function KyzylordaStressCsvTab({
  bundle,
  lang,
  apiOnline,
}: {
  bundle: QorBundle
  lang: Lang
  apiOnline: boolean
}) {
  const t = QOR_DICT[lang]
  const lv = bundle.localValidation
  const [liveWeather, setLiveWeather] = useState<LiveWeatherState | null>(null)
  const [weatherErr, setWeatherErr] = useState('')
  const [liveStress, setLiveStress] = useState<{ comfort: LivePredictResponse; heat: LivePredictResponse; frost: LivePredictResponse } | null>(null)
  const [csvPred, setCsvPred] = useState<LiveCsvPredictResponse | null>(null)
  const [csvErr, setCsvErr] = useState('')
  const [csvStaticCheck, setCsvStaticCheck] = useState<{
    filename: string
    rows: number
    blockedPiiCols: string[]
    missingRequired: string[]
  } | null>(null)

  const fetchOpenMeteo = async () => {
    setWeatherErr('')
    try {
      const url =
        'https://api.open-meteo.com/v1/forecast?latitude=44.8488&longitude=65.4823&current=temperature_2m,wind_speed_10m,weather_code&daily=temperature_2m_max,temperature_2m_min,precipitation_sum,wind_speed_10m_max,weather_code&timezone=Asia%2FAlmaty&forecast_days=1'
      const res = await fetch(url)
      if (!res.ok) throw new Error(`HTTP ${res.status}`)
      const data = await res.json()
      const tmax = Number(data.daily?.temperature_2m_max?.[0] ?? data.current?.temperature_2m ?? 20)
      const tmin = Number(data.daily?.temperature_2m_min?.[0] ?? tmax - 8)
      const precip = Number(data.daily?.precipitation_sum?.[0] ?? 0)
      const wind = Number(data.daily?.wind_speed_10m_max?.[0] ?? data.current?.wind_speed_10m ?? 0)
      const code = Number(data.daily?.weather_code?.[0] ?? data.current?.weather_code ?? 0)
      const badge = getWeatherBadge(tmax, tmin, precip, wind, code)
      setLiveWeather({
        tempC: Number(data.current?.temperature_2m ?? tmax),
        tempMax: tmax,
        tempMin: tmin,
        windMax: wind,
        precipMm: precip,
        badgeRu: badge.ru,
        badgeKz: badge.kz,
        badgeColor: badge.color,
      })
    } catch (e: any) {
      setWeatherErr(e.message || 'Open-Meteo unavailable')
    }
  }

  const runLiveStressCompare = async () => {
    if (!apiOnline) return
    const first = bundle.forecasts14d[0]
    if (!first) return
    const [comfort, heat, frost] = await Promise.all([
      predictLive({ store_id: first.store_id, sku_id: first.sku_id, date: first.date, temperature_c: 20.0 }),
      predictLive({ store_id: first.store_id, sku_id: first.sku_id, date: first.date, temperature_c: 41.6 }),
      predictLive({ store_id: first.store_id, sku_id: first.sku_id, date: first.date, temperature_c: -11.7 }),
    ])
    setLiveStress({ comfort, heat, frost })
  }

  const handleCsvUpload = async (file: File | undefined) => {
    if (!file) return
    setCsvErr('')
    setCsvPred(null)
    setCsvStaticCheck(null)

    if (apiOnline) {
      try {
        const res = await predictCsvLive(file, true)
        setCsvPred(res)
      } catch (e: any) {
        setCsvErr(e.message || 'Ошибка проверки CSV')
      }
      return
    }

    Papa.parse<Record<string, any>>(file, {
      header: true,
      skipEmptyLines: true,
      complete: (res) => {
        const cols = res.meta.fields || []
        const blocked = cols.filter((c) => FORBIDDEN_PII_COLS.has(c.toLowerCase().trim()))
        const req = ['date', 'store_id', 'sku_id', 'sales_qty']
        const missing = req.filter((r) => !cols.includes(r))
        setCsvStaticCheck({
          filename: file.name,
          rows: res.data.length,
          blockedPiiCols: blocked,
          missingRequired: missing,
        })
      },
    })
  }

  const downloadSampleCsv = () => {
    const rows = [
      'date,store_id,sku_id,sales_qty',
      '2024-06-01,18,4,2.10',
      '2024-06-02,18,4,1.85',
      '2024-06-03,18,4,2.40',
      '2024-06-04,18,4,1.95',
      '2024-06-05,18,4,2.25',
    ].join('\n')
    const blob = new Blob([rows + '\n'], { type: 'text/csv;charset=utf-8;' })
    const url = URL.createObjectURL(blob)
    const a = document.createElement('a')
    a.href = url
    a.download = 'kyzylorda_anonymized_sample.csv'
    a.click()
    URL.revokeObjectURL(url)
  }

  const sc = lv?.scenarios || {}

  return (
    <div className="space-y-6">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <h1 className="text-2xl font-bold tracking-tight">{t.kyzylordaTab.title}</h1>
        <span
          className={`px-2.5 py-0.5 rounded-full text-[11px] font-bold border ${
            apiOnline
              ? 'bg-[#34D399]/18 text-[#34D399] border-[#34D399]/40'
              : 'bg-[#FBBF24]/15 text-[#FBBF24] border-[#FBBF24]/35'
          }`}
        >
          {apiOnline ? t.apiLiveBadge : t.apiOfflineBadge}
        </span>
      </div>

      {/* Strict Stress-Test Disclaimer */}
      <div className="glass-card p-4 border border-[#FBBF24]/40 flex items-start gap-3">
        <AlertTriangle className="w-5 h-5 text-[#FBBF24] shrink-0 mt-0.5" />
        <div className="text-xs sm:text-sm font-semibold text-[#FBBF24]">
          {t.kyzylordaTab.disclaimer}
        </div>
      </div>

      {/* 3 Stress-Test Scenario Cards */}
      <div className="grid grid-cols-1 md:grid-cols-3 gap-4">
        <div className="glass-card p-5 border border-[#34D399]/30">
          <div className="text-xs" style={{ color: 'var(--text-muted)' }}>{t.kyzylordaTab.comfort}</div>
          <div className="text-2xl font-extrabold tabular-nums text-[#34D399] mt-1">
            {sc.comfort_20C?.sum_forecast_qty?.toLocaleString('ru-RU')}
          </div>
          <div className="text-xs mt-1 tabular-nums" style={{ color: 'var(--text-secondary)' }}>
            mean: {sc.comfort_20C?.mean_forecast_qty} · {sc.comfort_20C?.temp_c}°C
          </div>
        </div>

        <div className="glass-card p-5 border border-[#FBBF24]/35">
          <div className="text-xs" style={{ color: 'var(--text-muted)' }}>{t.kyzylordaTab.heat}</div>
          <div className="text-2xl font-extrabold tabular-nums text-[#FBBF24] mt-1">
            {sc.kyzylorda_summer_heat?.sum_forecast_qty?.toLocaleString('ru-RU')}
          </div>
          <div className="text-xs mt-1 tabular-nums" style={{ color: 'var(--text-secondary)' }}>
            +{lv?.heat_vs_comfort_pct}% vs 20°C · mean: {sc.kyzylorda_summer_heat?.mean_forecast_qty}
          </div>
        </div>

        <div className="glass-card p-5 border border-[#38BDF8]/35">
          <div className="text-xs" style={{ color: 'var(--text-muted)' }}>{t.kyzylordaTab.frost}</div>
          <div className="text-2xl font-extrabold tabular-nums text-[#38BDF8] mt-1">
            {sc.kyzylorda_winter_frost?.sum_forecast_qty?.toLocaleString('ru-RU')}
          </div>
          <div className="text-xs mt-1 tabular-nums" style={{ color: 'var(--text-secondary)' }}>
            +{lv?.frost_vs_comfort_pct}% vs 20°C · mean: {sc.kyzylorda_winter_frost?.mean_forecast_qty}
          </div>
        </div>
      </div>

      {/* Live .predict() Temperature Comparison (only when FastAPI is running) */}
      {apiOnline && (
        <div className="glass-card p-5 space-y-3">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <div className="flex items-center gap-2 text-sm font-bold">
              <Cpu className="w-4 h-4 text-[#38BDF8]" />
              <span>Live `.predict()` Stress-Check (Store #{bundle.forecasts14d[0]?.store_id} · SKU #{bundle.forecasts14d[0]?.sku_id})</span>
            </div>
            <button
              type="button"
              onClick={runLiveStressCompare}
              className="px-3.5 py-1.5 rounded-xl text-xs font-bold bg-[#38BDF8]/20 text-[#38BDF8] border border-[#38BDF8]/45"
            >
              Run 20°C / 41.6°C / −11.7°C
            </button>
          </div>
          {liveStress && (
            <div className="grid grid-cols-1 sm:grid-cols-3 gap-3 text-xs tabular-nums">
              <div className="p-3 rounded-xl bg-white/[0.04] border" style={{ borderColor: 'var(--glass-border)' }}>
                20.0°C: P50 = <b>{liveStress.comfort.p50}</b> [{liveStress.comfort.p10_calibrated} – {liveStress.comfort.p90_calibrated}]
              </div>
              <div className="p-3 rounded-xl bg-white/[0.04] border" style={{ borderColor: 'var(--glass-border)' }}>
                41.6°C: P50 = <b>{liveStress.heat.p50}</b> [{liveStress.heat.p10_calibrated} – {liveStress.heat.p90_calibrated}]
              </div>
              <div className="p-3 rounded-xl bg-white/[0.04] border" style={{ borderColor: 'var(--glass-border)' }}>
                −11.7°C: P50 = <b>{liveStress.frost.p50}</b> [{liveStress.frost.p10_calibrated} – {liveStress.frost.p90_calibrated}]
              </div>
            </div>
          )}
        </div>
      )}

      {/* Live Open-Meteo Kyzylorda + Wind Scale Warning */}
      <div className="glass-card p-5 space-y-4">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <div className="flex items-center gap-2">
            <CloudSun className="w-5 h-5 text-[#38BDF8]" />
            <span className="font-bold text-sm">Open-Meteo · Қызылорда (44.8488°N, 65.4823°E)</span>
          </div>
          <button
            type="button"
            onClick={fetchOpenMeteo}
            className="glow-btn-cyan px-4 py-2 rounded-xl text-xs font-bold bg-[#38BDF8]/20 text-[#38BDF8] border border-[#38BDF8]/45"
          >
            {t.kyzylordaTab.liveWeatherBtn}
          </button>
        </div>

        {liveWeather && (
          <div className="flex flex-wrap items-center gap-4 text-xs">
            <span className="font-extrabold text-lg tabular-nums">{liveWeather.tempC}°C</span>
            <span className="tabular-nums">max {liveWeather.tempMax}° / min {liveWeather.tempMin}°</span>
            <span className="tabular-nums">wind_max: {liveWeather.windMax} km/h</span>
            <span
              className="px-2.5 py-0.5 rounded-full font-bold border"
              style={{
                color: liveWeather.badgeColor,
                borderColor: `${liveWeather.badgeColor}66`,
                backgroundColor: `${liveWeather.badgeColor}1F`,
              }}
            >
              {lang === 'kz' ? liveWeather.badgeKz : liveWeather.badgeRu}
            </span>
          </div>
        )}
        {weatherErr && <div className="text-xs text-[#FB7185]">{weatherErr}</div>}

        <div className="rounded-xl p-3 bg-[#FB7185]/10 border border-[#FB7185]/30 text-xs text-[#FB7185] font-medium">
          {t.kyzylordaTab.windWarning}
        </div>
      </div>

      {/* Local CSV Uploader with RK PII Guard + Live /api/predict-csv */}
      <div className="glass-card p-5 space-y-4">
        <div className="flex items-start gap-3">
          <ShieldAlert className="w-5 h-5 text-[#34D399] shrink-0 mt-0.5" />
          <div>
            <h2 className="text-base font-bold">{t.kyzylordaTab.piiTitle}</h2>
            <p className="text-xs mt-0.5" style={{ color: 'var(--text-secondary)' }}>{t.kyzylordaTab.piiSub}</p>
          </div>
        </div>

        <div className="flex flex-wrap gap-3">
          <label className="cursor-pointer inline-flex items-center gap-2 px-4 py-2.5 rounded-2xl text-xs font-bold bg-[#38BDF8]/20 text-[#38BDF8] border border-[#38BDF8]/40">
            <UploadCloud className="w-4 h-4" />
            {t.kyzylordaTab.uploadBtn}
            <input type="file" accept=".csv" className="hidden" onChange={(e) => handleCsvUpload(e.target.files?.[0])} />
          </label>
          <button
            type="button"
            onClick={downloadSampleCsv}
            className="glass-input px-4 py-2.5 text-xs font-bold inline-flex items-center gap-2"
          >
            <Download className="w-4 h-4 text-[#34D399]" />
            {t.kyzylordaTab.downloadSampleBtn}
          </button>
        </div>

        {csvErr && (
          <div className="p-3 rounded-xl bg-[#FB7185]/15 border border-[#FB7185]/40 text-xs text-[#FB7185] font-bold">
            {csvErr}
          </div>
        )}

        {csvPred && (
          <div className="space-y-3 pt-2">
            <div className="flex items-center gap-2 text-xs text-[#34D399] font-bold">
              <CheckCircle2 className="w-4 h-4" />
              {csvPred.filename} · {csvPred.rows} rows · {csvPred.inference_mode} (q_adj={csvPred.q_adj})
            </div>
            <div className="overflow-x-auto">
              <table className="w-full text-xs text-left border-collapse">
                <thead>
                  <tr className="border-b uppercase" style={{ borderColor: 'var(--glass-border)', color: 'var(--text-muted)' }}>
                    <th className="py-2 pr-3">date</th>
                    <th className="py-2 px-2">store / sku</th>
                    <th className="py-2 px-2 text-right">sales_qty</th>
                    <th className="py-2 px-2 text-right">forecast_qty</th>
                    <th className="py-2 pl-2 text-right">CQR P10 – P50 – P90</th>
                  </tr>
                </thead>
                <tbody>
                  {csvPred.predictions.slice(0, 15).map((r, i) => (
                    <tr key={i} className="border-b last:border-b-0" style={{ borderColor: 'var(--grid-line)' }}>
                      <td className="py-2 pr-3 tabular-nums">{r.date}</td>
                      <td className="py-2 px-2 tabular-nums">{r.store_id} / {r.sku_id}</td>
                      <td className="py-2 px-2 text-right tabular-nums">{r.sales_qty}</td>
                      <td className="py-2 px-2 text-right tabular-nums font-bold text-[#38BDF8]">{r.forecast_qty}</td>
                      <td className="py-2 pl-2 text-right tabular-nums">{r.p10} – <b>{r.p50}</b> – {r.p90}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          </div>
        )}

        {csvStaticCheck && (
          <div className="space-y-3 pt-2">
            {csvStaticCheck.blockedPiiCols.length > 0 && (
              <div className="p-3 rounded-xl bg-[#FB7185]/15 border border-[#FB7185]/40 text-xs text-[#FB7185] font-bold">
                Закон РК о ПДн: заблокированы запрещённые поля: {csvStaticCheck.blockedPiiCols.join(', ')}
              </div>
            )}
            {csvStaticCheck.missingRequired.length > 0 ? (
              <div className="p-3 rounded-xl bg-[#FBBF24]/15 border border-[#FBBF24]/40 text-xs text-[#FBBF24] font-bold">
                Не хватает обязательных колонок: {csvStaticCheck.missingRequired.join(', ')}
              </div>
            ) : (
              <div className="flex items-center gap-2 text-xs text-[#34D399] font-bold">
                <CheckCircle2 className="w-4 h-4" />
                {csvStaticCheck.filename} · {csvStaticCheck.rows} строк проверено ({t.apiOfflineBadge})
              </div>
            )}
          </div>
        )}
      </div>
    </div>
  )
}
