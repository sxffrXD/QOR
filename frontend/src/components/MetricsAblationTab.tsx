import React from 'react'
import { AlertCircle, Shield, ExternalLink } from 'lucide-react'
import type { QorBundle } from '../lib/dataLoader'
import { fmtPct, QOR_DICT, type Lang } from '../lib/i18n'

export default function MetricsAblationTab({ bundle, lang }: { bundle: QorBundle; lang: Lang }) {
  const t = QOR_DICT[lang]
  const m = bundle.metricsComparison
  const ab = bundle.ablationReport
  const topFi = bundle.featureImportance.slice(0, 15)
  const maxGain = topFi[0]?.gain || 1

  const oneStepRows = Object.entries(m?.one_step_ahead || {})

  return (
    <div className="space-y-6">
      <div>
        <h1 className="text-2xl font-bold tracking-tight">{t.ablationTab.title}</h1>
      </div>

      {/* One-step + Recursive 14d Table */}
      <div className="glass-card p-5 overflow-x-auto">
        <h2 className="text-base font-bold mb-3">{t.ablationTab.oneStepTitle}</h2>
        <table className="w-full text-xs text-left border-collapse">
          <thead>
            <tr className="border-b uppercase" style={{ borderColor: 'var(--glass-border)', color: 'var(--text-muted)' }}>
              <th className="py-2 pr-3">Model</th>
              <th className="py-2 px-3 text-right">WAPE (all)</th>
              <th className="py-2 px-3 text-right">WAPE (uncensored)</th>
              <th className="py-2 px-3 text-right">MAE (uncensored)</th>
              <th className="py-2 pl-3 text-right">RMSE (uncensored)</th>
            </tr>
          </thead>
          <tbody>
            {oneStepRows.map(([name, val]: [string, any]) => (
              <tr key={name} className="border-b" style={{ borderColor: 'var(--grid-line)' }}>
                <td className="py-2.5 pr-3 font-bold">{name}</td>
                <td className="py-2.5 px-3 text-right tabular-nums">{fmtPct(val.all.wape)}</td>
                <td className="py-2.5 px-3 text-right tabular-nums text-[#38BDF8] font-bold">{fmtPct(val.uncensored.wape)}</td>
                <td className="py-2.5 px-3 text-right tabular-nums">{val.uncensored.mae.toFixed(3)}</td>
                <td className="py-2.5 pl-3 text-right tabular-nums">{val.uncensored.rmse.toFixed(3)}</td>
              </tr>
            ))}
            {m?.recursive_14d?.lgbm_point_l1 && (
              <tr className="bg-white/[0.03]">
                <td className="py-2.5 pr-3 font-bold text-[#818CF8]">recursive_14d (lgbm_point_l1)</td>
                <td className="py-2.5 px-3 text-right tabular-nums">{fmtPct(m.recursive_14d.lgbm_point_l1.all.wape)}</td>
                <td className="py-2.5 px-3 text-right tabular-nums text-[#818CF8] font-bold">{fmtPct(m.recursive_14d.lgbm_point_l1.uncensored.wape)}</td>
                <td className="py-2.5 px-3 text-right tabular-nums">{m.recursive_14d.lgbm_point_l1.uncensored.mae.toFixed(3)}</td>
                <td className="py-2.5 pl-3 text-right tabular-nums">{m.recursive_14d.lgbm_point_l1.uncensored.rmse.toFixed(3)}</td>
              </tr>
            )}
          </tbody>
        </table>
      </div>

      {/* Ablation + Feature Importance */}
      <div className="grid grid-cols-1 lg:grid-cols-2 gap-6">
        <div className="glass-card p-5 space-y-3">
          <h2 className="text-base font-bold">{t.ablationTab.ablationTitle}</h2>
          <div className="space-y-2 text-xs">
            {Object.entries(ab || {}).map(([k, v]: [string, any]) => (
              <div key={k} className="flex items-center justify-between py-1.5 border-b" style={{ borderColor: 'var(--grid-line)' }}>
                <span className="font-semibold">
                  {k} {v.n_features ? `(${v.n_features} feat.)` : ''}
                </span>
                <span className="tabular-nums font-bold text-[#38BDF8]">{fmtPct(v.uncensored.wape)}</span>
              </div>
            ))}
          </div>
          <div className="p-3 rounded-xl bg-[#FBBF24]/12 border border-[#FBBF24]/30 text-xs flex items-start gap-2" style={{ color: 'var(--text-secondary)' }}>
            <AlertCircle className="w-4 h-4 text-[#FBBF24] shrink-0 mt-0.5" />
            <span>{t.ablationTab.ablationNote}</span>
          </div>
        </div>

        <div className="glass-card p-5 space-y-3">
          <h2 className="text-base font-bold">{t.ablationTab.fiTitle}</h2>
          <div className="space-y-2">
            {topFi.map((f) => (
              <div key={f.feature}>
                <div className="flex justify-between text-xs mb-0.5">
                  <span className="font-medium">{f.feature}</span>
                  <span className="tabular-nums text-[#38BDF8] font-bold">{Math.round(f.gain).toLocaleString('ru-RU')}</span>
                </div>
                <div className="h-2 rounded-full bg-white/10 overflow-hidden">
                  <div
                    className="h-full rounded-full bg-gradient-to-r from-[#38BDF8] to-[#818CF8]"
                    style={{ width: `${Math.max(4, (f.gain / maxGain) * 100)}%` }}
                  />
                </div>
              </div>
            ))}
          </div>
        </div>
      </div>

      {/* Honest Licenses Block */}
      <div className="glass-card p-5 space-y-4">
        <div className="flex items-center gap-2">
          <Shield className="w-4 h-4 text-[#34D399]" />
          <h2 className="text-base font-bold">{t.ablationTab.licensesTitle}</h2>
        </div>
        <div className="grid grid-cols-1 md:grid-cols-3 gap-4 text-xs">
          <div className="rounded-2xl p-4 bg-white/[0.04] border space-y-2" style={{ borderColor: 'var(--glass-border)' }}>
            <div className="flex items-center justify-between gap-2 font-bold text-sm">
              <span>{t.ablationTab.datasetSource}</span>
              <a href="https://huggingface.co/datasets/Dingdong-Inc/FreshRetailNet-50K" target="_blank" rel="noreferrer" className="text-[#38BDF8]">
                <ExternalLink className="w-4 h-4" />
              </a>
            </div>
            <div className="px-2.5 py-1 rounded-lg bg-[#34D399]/18 text-[#34D399] border border-[#34D399]/40 font-bold">
              {t.ablationTab.datasetLicenseNotice}
            </div>
          </div>

          <div className="rounded-2xl p-4 bg-white/[0.04] border space-y-2" style={{ borderColor: 'var(--glass-border)' }}>
            <div className="flex items-center justify-between gap-2 font-bold text-sm">
              <span>{t.ablationTab.weatherSource}</span>
              <a href="https://open-meteo.com" target="_blank" rel="noreferrer" className="text-[#38BDF8]">
                <ExternalLink className="w-4 h-4" />
              </a>
            </div>
            <p style={{ color: 'var(--text-secondary)' }}>{t.ablationTab.weatherNote}</p>
          </div>

          <div className="rounded-2xl p-4 bg-white/[0.04] border space-y-2" style={{ borderColor: 'var(--glass-border)' }}>
            <div className="font-bold text-sm">{t.ablationTab.localLaw}</div>
            <p style={{ color: 'var(--text-secondary)' }}>{t.ablationTab.localLawNote}</p>
          </div>
        </div>
      </div>
    </div>
  )
}
