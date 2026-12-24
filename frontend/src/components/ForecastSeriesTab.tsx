import React, { useMemo, useState } from 'react'
import {
  ResponsiveContainer,
  ComposedChart,
  Area,
  Line,
  XAxis,
  YAxis,
  CartesianGrid,
  Tooltip,
} from 'recharts'
import { Cpu } from 'lucide-react'
import type { QorBundle } from '../lib/dataLoader'
import { predictLive, type LivePredictResponse } from '../lib/mlApi'
import { QOR_DICT, type Lang } from '../lib/i18n'

export default function ForecastSeriesTab({
  bundle,
  lang,
  apiOnline,
}: {
  bundle: QorBundle
  lang: Lang
  apiOnline: boolean
}) {
  const t = QOR_DICT[lang]
  const stores = useMemo(
    () => Array.from(new Set(bundle.forecasts14d.map((r) => r.store_id))).sort(),
    [bundle.forecasts14d],
  )
  const [storeId, setStoreId] = useState(stores[0] || '')

  const skusForStore = useMemo(
    () =>
      Array.from(
        new Set(bundle.forecasts14d.filter((r) => r.store_id === storeId).map((r) => r.sku_id)),
      ).sort((a, b) => Number(a) - Number(b)),
    [bundle.forecasts14d, storeId],
  )
  const [skuId, setSkuId] = useState(skusForStore[0] || '')
  const activeSku = skusForStore.includes(skuId) ? skuId : (skusForStore[0] || '')

  const [tempC, setTempC] = useState(25)
  const [promoFlag, setPromoFlag] = useState(0)
  const [holidayFlag, setHolidayFlag] = useState(0)
  const [liveRes, setLiveRes] = useState<LivePredictResponse | null>(null)
  const [liveErr, setLiveErr] = useState('')
  const [liveLoading, setLiveLoading] = useState(false)

  const chartData = useMemo(() => {
    const actualMap = new Map(
      bundle.holdoutActuals
        .filter((a) => a.store_id === storeId && a.sku_id === activeSku)
        .map((a) => [a.date, a]),
    )
    return bundle.forecasts14d
      .filter((f) => f.store_id === storeId && f.sku_id === activeSku)
      .sort((a, b) => a.date.localeCompare(b.date))
      .map((f) => {
        const act = actualMap.get(f.date)
        return {
          date: f.date,
          label: f.date.slice(5),
          h: f.h,
          actual: act ? act.sales_qty : null,
          stockoutFlag: act ? act.stockout_flag : 0,
          p50: f.p50,
          band: [f.p10, f.p90],
        }
      })
  }, [bundle, storeId, activeSku])

  const runLivePredict = async () => {
    setLiveLoading(true)
    setLiveErr('')
    try {
      const res = await predictLive({
        store_id: storeId,
        sku_id: activeSku,
        date: chartData[0]?.date || '2024-06-12',
        temperature_c: tempC,
        promo_flag: promoFlag,
        holiday_flag: holidayFlag,
      })
      setLiveRes(res)
    } catch (e: any) {
      setLiveErr(e.message || 'API error')
    } finally {
      setLiveLoading(false)
    }
  }

  return (
    <div className="space-y-6">
      <div>
        <h1 className="text-2xl font-bold tracking-tight">{t.forecastTab.title}</h1>
        <p className="text-sm mt-1" style={{ color: 'var(--text-secondary)' }}>
          {t.forecastTab.sub}
        </p>
      </div>

      <div className="glass-card p-4 grid grid-cols-1 sm:grid-cols-2 gap-4">
        <div>
          <label className="block text-xs mb-1" style={{ color: 'var(--text-muted)' }}>
            {t.forecastTab.storeLabel}
          </label>
          <select
            value={storeId}
            onChange={(e) => setStoreId(e.target.value)}
            className="glass-input w-full px-3 py-2 text-sm"
          >
            {stores.map((s) => (
              <option key={s} value={s}>Store #{s}</option>
            ))}
          </select>
        </div>

        <div>
          <label className="block text-xs mb-1" style={{ color: 'var(--text-muted)' }}>
            {t.forecastTab.skuLabel}
          </label>
          <select
            value={activeSku}
            onChange={(e) => setSkuId(e.target.value)}
            className="glass-input w-full px-3 py-2 text-sm"
          >
            {skusForStore.map((k) => (
              <option key={k} value={k}>SKU #{k}</option>
            ))}
          </select>
        </div>
      </div>

      {/* Live ML API Panel */}
      <div className="glass-card p-5 space-y-4">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <div className="flex items-center gap-2">
            <Cpu className="w-4 h-4 text-[#38BDF8]" />
            <h2 className="text-sm font-bold">{t.forecastTab.liveTitle}</h2>
          </div>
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

        {!apiOnline ? (
          <div className="text-xs" style={{ color: 'var(--text-muted)' }}>
            {t.forecastTab.liveOfflineNote}
          </div>
        ) : (
          <>
            <div className="grid grid-cols-1 sm:grid-cols-4 gap-3 items-end">
              <div>
                <div className="flex justify-between text-xs mb-1">
                  <span style={{ color: 'var(--text-muted)' }}>{t.forecastTab.tempInput}</span>
                  <span className="font-bold tabular-nums text-[#FBBF24]">{tempC}°C</span>
                </div>
                <input type="range" min={-15} max={45} step={1} value={tempC} onChange={(e) => setTempC(Number(e.target.value))} className="w-full accent-[#FBBF24]" />
              </div>

              <div>
                <label className="block text-xs mb-1" style={{ color: 'var(--text-muted)' }}>{t.forecastTab.promoInput}</label>
                <select value={promoFlag} onChange={(e) => setPromoFlag(Number(e.target.value))} className="glass-input w-full px-3 py-2 text-xs">
                  <option value={0}>0 (нет)</option>
                  <option value={1}>1 (акция)</option>
                </select>
              </div>

              <div>
                <label className="block text-xs mb-1" style={{ color: 'var(--text-muted)' }}>{t.forecastTab.holidayInput}</label>
                <select value={holidayFlag} onChange={(e) => setHolidayFlag(Number(e.target.value))} className="glass-input w-full px-3 py-2 text-xs">
                  <option value={0}>0</option>
                  <option value={1}>1 (праздник)</option>
                </select>
              </div>

              <button
                type="button"
                onClick={runLivePredict}
                disabled={liveLoading}
                className="glow-btn-cyan px-4 py-2 rounded-xl text-xs font-bold bg-[#38BDF8]/25 text-[#38BDF8] border border-[#38BDF8]/50 hover:bg-[#38BDF8]/35"
              >
                {liveLoading ? '...' : t.forecastTab.liveRunBtn}
              </button>
            </div>

            {liveErr && <div className="text-xs text-[#FB7185]">{liveErr}</div>}

            {liveRes && (
              <div className="grid grid-cols-2 sm:grid-cols-5 gap-3 text-xs pt-1">
                <div className="rounded-xl p-3 bg-white/[0.04] border" style={{ borderColor: 'var(--glass-border)' }}>
                  <div style={{ color: 'var(--text-muted)' }}>lgbm_point</div>
                  <div className="text-base font-extrabold tabular-nums text-[#818CF8]">{liveRes.lgbm_point}</div>
                </div>
                <div className="rounded-xl p-3 bg-white/[0.04] border" style={{ borderColor: 'var(--glass-border)' }}>
                  <div style={{ color: 'var(--text-muted)' }}>P10 (CQR)</div>
                  <div className="text-base font-extrabold tabular-nums">{liveRes.p10_calibrated}</div>
                </div>
                <div className="rounded-xl p-3 bg-white/[0.04] border" style={{ borderColor: 'var(--glass-border)' }}>
                  <div style={{ color: 'var(--text-muted)' }}>P50</div>
                  <div className="text-base font-extrabold tabular-nums text-[#38BDF8]">{liveRes.p50}</div>
                </div>
                <div className="rounded-xl p-3 bg-white/[0.04] border" style={{ borderColor: 'var(--glass-border)' }}>
                  <div style={{ color: 'var(--text-muted)' }}>P90 (CQR)</div>
                  <div className="text-base font-extrabold tabular-nums">{liveRes.p90_calibrated}</div>
                </div>
                <div className="rounded-xl p-3 bg-white/[0.04] border" style={{ borderColor: 'var(--glass-border)' }}>
                  <div style={{ color: 'var(--text-muted)' }}>q_adj / mode</div>
                  <div className="text-xs font-bold tabular-nums text-[#34D399] mt-1">{liveRes.q_adj} · {liveRes.inference_mode}</div>
                </div>
              </div>
            )}
          </>
        )}
      </div>

      {/* Holdout 14d Chart */}
      <div className="glass-card p-5">
        <div className="flex flex-wrap gap-4 text-xs mb-4">
          <span className="inline-flex items-center gap-1.5">
            <span className="w-3 h-0.5 bg-[#818CF8]" /> {t.forecastTab.actual}
          </span>
          <span className="inline-flex items-center gap-1.5">
            <span className="w-3 h-0.5 bg-[#38BDF8]" /> {t.forecastTab.p50}
          </span>
          <span className="inline-flex items-center gap-1.5">
            <span className="w-3 h-3 rounded bg-[#38BDF8]/25 border border-[#38BDF8]/40" /> {t.forecastTab.band}
          </span>
        </div>

        <div className="h-[340px] w-full">
          <ResponsiveContainer width="100%" height="100%">
            <ComposedChart data={chartData} margin={{ top: 10, right: 16, left: 0, bottom: 0 }}>
              <CartesianGrid stroke="var(--grid-line)" strokeDasharray="3 3" vertical={false} />
              <XAxis dataKey="label" tick={{ fill: 'var(--text-muted)', fontSize: 11 }} axisLine={false} tickLine={false} />
              <YAxis tick={{ fill: 'var(--text-muted)', fontSize: 11 }} axisLine={false} tickLine={false} />
              <Tooltip
                contentStyle={{
                  background: 'var(--tooltip-bg)',
                  border: '1px solid var(--glass-border)',
                  borderRadius: '14px',
                  fontSize: '12px',
                }}
              />
              <Area type="monotone" dataKey="band" stroke="none" fill="rgba(56, 189, 248, 0.20)" name={t.forecastTab.band} />
              <Line type="monotone" dataKey="p50" stroke="#38BDF8" strokeWidth={2.8} dot={{ r: 3 }} name={t.forecastTab.p50} />
              <Line type="monotone" dataKey="actual" stroke="#818CF8" strokeWidth={2.4} dot={{ r: 3 }} name={t.forecastTab.actual} />
            </ComposedChart>
          </ResponsiveContainer>
        </div>
      </div>
    </div>
  )
}
