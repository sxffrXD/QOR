import React, { useState } from 'react'
import { motion } from 'framer-motion'
import {
  ResponsiveContainer,
  ComposedChart,
  Area,
  Line,
  XAxis,
  YAxis,
  CartesianGrid,
  Tooltip,
  ReferenceLine,
} from 'recharts'
import { ArrowRight, AlertCircle, ShieldCheck, BarChart3, Image as ImageIcon } from 'lucide-react'
import { VERIFIED_SNAPSHOT } from '../lib/verifiedSnapshot'
import type { QorBundle } from '../lib/dataLoader'
import { fmtKzt, QOR_DICT, type Lang } from '../lib/i18n'

const CHART_TITLES = [
  { id: '01_wape_comparison', ru: '01. Сравнение WAPE (1-step & 14d)', kz: '01. WAPE салыстыру (1-step & 14d)' },
  { id: '02_forecast_interval', ru: '02. Прогноз и коридор P10–P90', kz: '02. Болжам және P10–P90 дәлізі' },
  { id: '03_conformal_coverage', ru: '03. Конформное покрытие CQR (82% / 83%)', kz: '03. CQR конформды жабыны (82% / 83%)' },
  { id: '04_ablation_stockout', ru: '04. Ablation & цензурирование stockout', kz: '04. Ablation & stockout цензурасы' },
  { id: '05_feature_importance', ru: '05. Важность признаков LightGBM', kz: '05. LightGBM белгі маңыздылығы' },
  { id: '06_backtest_savings', ru: '06. Сценарный FIFO-бэктест потерь', kz: '06. Сценарлық FIFO шығын бэктесті' },
  { id: '07_kyzylorda_stress_test', ru: '07. Стресс-тест температуры Кызылорды', kz: '07. Қызылорда температура стресс-тесті' },
]

export default function LandingShowcase({
  bundle,
  lang,
  onOpenApp,
}: {
  bundle: QorBundle | null
  lang: Lang
  onOpenApp: () => void
}) {
  const t = QOR_DICT[lang]
  const [chartMode, setChartMode] = useState<'dark_preview' | 'glass_transparent'>('dark_preview')

  const bt = bundle?.backtestSavings
  const lossPct = bt?.loss_reduction_pct ?? VERIFIED_SNAPSHOT.fifoScenario.lossReductionPct
  const stockoutPct = bt?.stockout_reduction_pct ?? VERIFIED_SNAPSHOT.fifoScenario.stockoutReductionPct
  const wastePct = bt?.waste_reduction_pct ?? VERIFIED_SNAPSHOT.fifoScenario.wasteReductionPct
  const calAll = bundle?.conformalParams?.cal_coverage_all ?? VERIFIED_SNAPSHOT.cqr.calAll
  const calUnc = bundle?.conformalParams?.cal_coverage_uncensored ?? VERIFIED_SNAPSHOT.cqr.calUnc

  const dailyChart = (bundle?.daily90d || []).map((d) => ({
    ...d,
    label: d.date.slice(5),
    stockoutPct: Math.round(d.stockout_rate * 1000) / 10,
  }))

  return (
    <div className="space-y-8">
      {/* Hero Glass Card */}
      <motion.section
        initial={{ opacity: 0, y: 14 }}
        animate={{ opacity: 1, y: 0 }}
        className="glass-card p-6 sm:p-8 relative overflow-hidden"
      >
        <div className="max-w-4xl space-y-4">
          <div className="inline-flex flex-wrap items-center gap-2">
            <span className="px-3 py-1 rounded-full text-xs font-bold bg-[#38BDF8]/18 text-[#38BDF8] border border-[#38BDF8]/40">
              {t.hero.eyebrow}
            </span>
            <span className="px-3 py-1 rounded-full text-xs font-bold bg-[#FBBF24]/15 text-[#FBBF24] border border-[#FBBF24]/35">
              {t.assumptionBadge}: 500 ₸ · 20% · 5 {lang === 'kz' ? 'күн' : 'дн.'}
            </span>
          </div>

          <h1 className="text-3xl sm:text-4xl font-extrabold tracking-tight leading-tight">
            {t.hero.title}
          </h1>
          <p className="text-sm sm:text-base leading-relaxed" style={{ color: 'var(--text-secondary)' }}>
            {t.hero.subtitle}
          </p>

          <div className="pt-2 flex flex-wrap items-center gap-3">
            <button
              type="button"
              onClick={onOpenApp}
              className="glow-btn-cyan inline-flex items-center gap-2 px-5 py-3 rounded-2xl text-sm font-extrabold bg-[#38BDF8]/25 text-[#38BDF8] border border-[#38BDF8]/55 hover:bg-[#38BDF8]/35 transition-all"
            >
              <span>{t.openAppCta}</span>
              <ArrowRight className="w-4 h-4" />
            </button>
            <div className="text-xs tabular-nums" style={{ color: 'var(--text-muted)' }}>
              {VERIFIED_SNAPSHOT.nStores} stores · {VERIFIED_SNAPSHOT.nSkus} SKUs · {VERIFIED_SNAPSHOT.nSeries} series · {VERIFIED_SNAPSHOT.cleanRows.toLocaleString('ru-RU')} rows
            </div>
          </div>
        </div>
      </motion.section>

      {/* 4 Verified KPI Cards */}
      <section className="grid grid-cols-1 sm:grid-cols-2 xl:grid-cols-4 gap-4">
        <div className="glass-card glass-card-hover p-5 border border-[#34D399]/30">
          <div className="text-xs font-semibold" style={{ color: 'var(--text-muted)' }}>{t.hero.kpi1Label}</div>
          <div className="text-3xl font-extrabold tabular-nums text-[#34D399] mt-2">−{lossPct}%</div>
          <div className="text-xs mt-1.5 tabular-nums" style={{ color: 'var(--text-secondary)' }}>
            {t.hero.kpi1Sub}
          </div>
          <span className="inline-block mt-2.5 px-2 py-0.5 rounded-full text-[10px] font-bold bg-[#FBBF24]/15 text-[#FBBF24] border border-[#FBBF24]/30">
            {t.assumptionBadge}
          </span>
        </div>

        <div className="glass-card glass-card-hover p-5 border border-[#38BDF8]/30">
          <div className="text-xs font-semibold" style={{ color: 'var(--text-muted)' }}>{t.hero.kpi2Label}</div>
          <div className="text-3xl font-extrabold tabular-nums text-[#38BDF8] mt-2">−{stockoutPct}%</div>
          <div className="text-xs mt-1.5 tabular-nums" style={{ color: 'var(--text-secondary)' }}>
            {t.hero.kpi2Sub}
          </div>
        </div>

        <div className="glass-card glass-card-hover p-5 border border-[#FB7185]/35">
          <div className="text-xs font-semibold" style={{ color: 'var(--text-muted)' }}>{t.hero.kpi3Label}</div>
          <div className="text-3xl font-extrabold tabular-nums text-[#FB7185] mt-2">
            +{Math.abs(wastePct).toFixed(2).replace('.', ',')}%
          </div>
          <div className="text-xs mt-1.5 tabular-nums" style={{ color: 'var(--text-secondary)' }}>
            {t.hero.kpi3Sub}
          </div>
        </div>

        <div className="glass-card glass-card-hover p-5 border border-[#818CF8]/35">
          <div className="text-xs font-semibold" style={{ color: 'var(--text-muted)' }}>{t.hero.kpi4Label}</div>
          <div className="text-3xl font-extrabold tabular-nums text-[#818CF8] mt-2">
            {(calAll * 100).toFixed(1).replace('.', ',')}% / {(calUnc * 100).toFixed(1).replace('.', ',')}%
          </div>
          <div className="text-xs mt-1.5 tabular-nums" style={{ color: 'var(--text-secondary)' }}>
            {t.hero.kpi4Sub}
          </div>
        </div>
      </section>

      {/* Honest WAPE Banner */}
      <section className="glass-card p-5 border border-[#FBBF24]/35 flex items-start gap-3">
        <AlertCircle className="w-5 h-5 text-[#FBBF24] shrink-0 mt-0.5" />
        <div className="space-y-1">
          <div className="text-sm font-bold text-[#FBBF24]">{t.hero.honestBannerTitle}</div>
          <p className="text-xs sm:text-sm leading-relaxed" style={{ color: 'var(--text-secondary)' }}>
            {t.hero.honestBannerText}
          </p>
        </div>
      </section>

      {/* Live 90-Day Dynamics Chart (Strictly from public/data/daily_90d.json) */}
      <section className="glass-card p-5">
        <div className="flex flex-wrap items-center justify-between gap-2 mb-4">
          <div>
            <div className="flex items-center gap-2">
              <BarChart3 className="w-4 h-4 text-[#38BDF8]" />
              <h2 className="text-base font-bold">{t.hero.dynamicsTitle}</h2>
            </div>
            <p className="text-xs mt-0.5" style={{ color: 'var(--text-muted)' }}>
              {t.hero.dynamicsSub}
            </p>
          </div>
          <div className="text-xs tabular-nums" style={{ color: 'var(--text-muted)' }}>
            Leakage T0: {VERIFIED_SNAPSHOT.leakageTestT0}
          </div>
        </div>

        {dailyChart.length === 0 ? (
          <div className="p-6 rounded-2xl bg-[#FB7185]/10 border border-[#FB7185]/30 text-xs text-[#FB7185]">
            {t.missingDataBody}
          </div>
        ) : (
          <div className="h-[300px] w-full">
            <ResponsiveContainer width="100%" height="100%">
              <ComposedChart data={dailyChart} margin={{ top: 10, right: 16, left: 0, bottom: 0 }}>
                <defs>
                  <linearGradient id="salesGrad" x1="0" y1="0" x2="0" y2="1">
                    <stop offset="5%" stopColor="#38BDF8" stopOpacity={0.32} />
                    <stop offset="95%" stopColor="#38BDF8" stopOpacity={0.0} />
                  </linearGradient>
                </defs>
                <CartesianGrid stroke="var(--grid-line)" strokeDasharray="3 3" vertical={false} />
                <XAxis dataKey="label" tick={{ fill: 'var(--text-muted)', fontSize: 11 }} axisLine={false} tickLine={false} />
                <YAxis yAxisId="left" tick={{ fill: 'var(--text-muted)', fontSize: 11 }} axisLine={false} tickLine={false} />
                <YAxis yAxisId="right" orientation="right" unit="%" tick={{ fill: '#FB7185', fontSize: 11 }} axisLine={false} tickLine={false} />
                <Tooltip
                  contentStyle={{
                    background: 'var(--tooltip-bg)',
                    border: '1px solid var(--glass-border)',
                    borderRadius: '14px',
                    fontSize: '12px',
                  }}
                />
                <ReferenceLine yAxisId="left" x="05-29" stroke="#818CF8" strokeDasharray="4 4" />
                <ReferenceLine yAxisId="left" x="06-12" stroke="#34D399" strokeDasharray="4 4" />
                <Area yAxisId="left" type="monotone" dataKey="total_sales" stroke="#38BDF8" strokeWidth={2.5} fill="url(#salesGrad)" name="Total Sales" />
                <Line yAxisId="right" type="monotone" dataKey="stockoutPct" stroke="#FB7185" strokeWidth={1.8} dot={false} name="Stockout %" />
              </ComposedChart>
            </ResponsiveContainer>
          </div>
        )}
      </section>

      {/* 7 Pairs of 300 DPI Colab Charts */}
      <section className="glass-card p-5 space-y-4">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <div>
            <div className="flex items-center gap-2">
              <ImageIcon className="w-4 h-4 text-[#818CF8]" />
              <h2 className="text-base font-bold">{t.hero.galleryTitle}</h2>
            </div>
            <p className="text-xs mt-0.5" style={{ color: 'var(--text-muted)' }}>
              {t.hero.gallerySub}
            </p>
          </div>

          <div className="flex gap-2">
            {(['dark_preview', 'glass_transparent'] as const).map((m) => (
              <button
                key={m}
                type="button"
                onClick={() => setChartMode(m)}
                className={`px-3 py-1.5 rounded-xl text-xs font-bold border transition-all ${
                  chartMode === m
                    ? 'bg-[#818CF8]/22 text-[#818CF8] border-[#818CF8]/45'
                    : 'bg-white/5 border-transparent hover:bg-white/10'
                }`}
              >
                {m === 'dark_preview' ? t.hero.modeDarkPreview : t.hero.modeGlassTransparent}
              </button>
            ))}
          </div>
        </div>

        <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
          {CHART_TITLES.map((c) => (
            <div
              key={c.id}
              className="rounded-2xl p-3 bg-white/[0.03] border space-y-2"
              style={{ borderColor: 'var(--glass-border)' }}
            >
              <div className="text-xs font-bold">{lang === 'kz' ? c.kz : c.ru}</div>
              <img
                src={`/data/charts/${c.id}_${chartMode}.png`}
                alt={c.ru}
                loading="lazy"
                className="w-full rounded-xl border border-white/10 bg-[#0B1020]/60"
              />
            </div>
          ))}
        </div>
      </section>
    </div>
  )
}
