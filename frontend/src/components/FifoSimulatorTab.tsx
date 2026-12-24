import React, { useMemo, useState } from 'react'
import { RotateCcw } from 'lucide-react'
import type { QorBundle } from '../lib/dataLoader'
import { simulatePortfolioFifo } from '../lib/qorMath'
import { fmtKzt, QOR_DICT, type Lang } from '../lib/i18n'

export default function FifoSimulatorTab({ bundle, lang }: { bundle: QorBundle; lang: Lang }) {
  const t = QOR_DICT[lang]
  const [unitPriceKzt, setUnitPriceKzt] = useState(500)
  const [grossMargin, setGrossMargin] = useState(0.2)
  const [shelfLifeDays, setShelfLifeDays] = useState(5)
  const [leadTimeDays, setLeadTimeDays] = useState(1)
  const [safetyMult, setSafetyMult] = useState(0.5)

  const sim = useMemo(
    () =>
      simulatePortfolioFifo({
        forecasts: bundle.forecasts14d,
        holdoutActuals: bundle.holdoutActuals,
        histStats: bundle.histStats,
        unitPriceKzt,
        grossMargin,
        shelfLifeDays,
        leadTimeDays,
        safetyMult,
      }),
    [bundle, unitPriceKzt, grossMargin, shelfLifeDays, leadTimeDays, safetyMult],
  )

  const resetDefaults = () => {
    setUnitPriceKzt(500)
    setGrossMargin(0.2)
    setShelfLifeDays(5)
    setLeadTimeDays(1)
    setSafetyMult(0.5)
  }

  const sensitivityRows = bundle.backtestSavings?.safety_mult_sensitivity || []

  return (
    <div className="space-y-6">
      <div className="flex flex-wrap items-start justify-between gap-3">
        <div>
          <div className="flex flex-wrap items-center gap-2">
            <h1 className="text-2xl font-bold tracking-tight">{t.fifoSim.title}</h1>
            <span className="px-2.5 py-0.5 rounded-full text-[11px] font-bold bg-[#FBBF24]/18 text-[#FBBF24] border border-[#FBBF24]/40">
              {t.assumptionBadge}
            </span>
          </div>
          <p className="text-sm mt-1" style={{ color: 'var(--text-secondary)' }}>
            {t.fifoSim.sub}
          </p>
        </div>

        <button
          type="button"
          onClick={resetDefaults}
          className="glass-input px-3.5 py-2 text-xs font-bold inline-flex items-center gap-1.5 hover:border-[#38BDF8]"
        >
          <RotateCcw className="w-3.5 h-3.5 text-[#38BDF8]" />
          {t.fifoSim.resetBtn}
        </button>
      </div>

      {/* Live Sliders */}
      <div className="glass-card p-5 grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-5 gap-4">
        <div>
          <div className="flex justify-between text-xs mb-1">
            <span style={{ color: 'var(--text-muted)' }}>{t.fifoSim.price}</span>
            <span className="font-bold tabular-nums text-[#38BDF8]">{unitPriceKzt} ₸</span>
          </div>
          <input type="range" min={200} max={1500} step={50} value={unitPriceKzt} onChange={(e) => setUnitPriceKzt(Number(e.target.value))} className="w-full accent-[#38BDF8]" />
        </div>

        <div>
          <div className="flex justify-between text-xs mb-1">
            <span style={{ color: 'var(--text-muted)' }}>{t.fifoSim.margin}</span>
            <span className="font-bold tabular-nums text-[#34D399]">{Math.round(grossMargin * 100)}%</span>
          </div>
          <input type="range" min={0.1} max={0.4} step={0.05} value={grossMargin} onChange={(e) => setGrossMargin(Number(e.target.value))} className="w-full accent-[#34D399]" />
        </div>

        <div>
          <div className="flex justify-between text-xs mb-1">
            <span style={{ color: 'var(--text-muted)' }}>{t.fifoSim.shelf}</span>
            <span className="font-bold tabular-nums text-[#FBBF24]">{shelfLifeDays}</span>
          </div>
          <input type="range" min={2} max={10} step={1} value={shelfLifeDays} onChange={(e) => setShelfLifeDays(Number(e.target.value))} className="w-full accent-[#FBBF24]" />
        </div>

        <div>
          <div className="flex justify-between text-xs mb-1">
            <span style={{ color: 'var(--text-muted)' }}>{t.fifoSim.lead}</span>
            <span className="font-bold tabular-nums text-[#818CF8]">{leadTimeDays}</span>
          </div>
          <input type="range" min={1} max={4} step={1} value={leadTimeDays} onChange={(e) => setLeadTimeDays(Number(e.target.value))} className="w-full accent-[#818CF8]" />
        </div>

        <div>
          <div className="flex justify-between text-xs mb-1">
            <span style={{ color: 'var(--text-muted)' }}>{t.fifoSim.safety}</span>
            <span className="font-bold tabular-nums text-[#38BDF8]">{safetyMult.toFixed(2)}</span>
          </div>
          <input type="range" min={0} max={1} step={0.25} value={safetyMult} onChange={(e) => setSafetyMult(Number(e.target.value))} className="w-full accent-[#38BDF8]" />
        </div>
      </div>

      {/* Naive vs QOR Live Comparison Cards */}
      <div className="grid grid-cols-1 lg:grid-cols-3 gap-4">
        <div className="glass-card p-5 border border-[#FB7185]/30 space-y-2">
          <div className="text-sm font-bold text-[#FB7185]">{t.fifoSim.naiveTitle}</div>
          <div className="flex justify-between text-xs">
            <span style={{ color: 'var(--text-muted)' }}>{t.fifoSim.sold}</span>
            <span className="font-semibold tabular-nums">{sim.naive.soldUnits.toLocaleString('ru-RU')}</span>
          </div>
          <div className="flex justify-between text-xs">
            <span style={{ color: 'var(--text-muted)' }}>{t.fifoSim.stockout}</span>
            <span className="font-semibold tabular-nums">{sim.naive.stockoutUnits} / {fmtKzt(sim.naive.stockoutLossKzt)}</span>
          </div>
          <div className="flex justify-between text-xs">
            <span style={{ color: 'var(--text-muted)' }}>{t.fifoSim.expired}</span>
            <span className="font-semibold tabular-nums">{sim.naive.expiredUnits} / {fmtKzt(sim.naive.wasteLossKzt)}</span>
          </div>
          <div className="pt-2 border-t flex justify-between text-sm font-extrabold" style={{ borderColor: 'var(--grid-line)' }}>
            <span>{t.fifoSim.totalLoss}</span>
            <span className="tabular-nums text-[#FB7185]">{fmtKzt(sim.naive.totalLossKzt)}</span>
          </div>
        </div>

        <div className="glass-card p-5 border border-[#38BDF8]/35 space-y-2">
          <div className="text-sm font-bold text-[#38BDF8]">{t.fifoSim.qorTitle}</div>
          <div className="flex justify-between text-xs">
            <span style={{ color: 'var(--text-muted)' }}>{t.fifoSim.sold}</span>
            <span className="font-semibold tabular-nums">{sim.qor.soldUnits.toLocaleString('ru-RU')}</span>
          </div>
          <div className="flex justify-between text-xs">
            <span style={{ color: 'var(--text-muted)' }}>{t.fifoSim.stockout}</span>
            <span className="font-semibold tabular-nums text-[#34D399]">{sim.qor.stockoutUnits} / {fmtKzt(sim.qor.stockoutLossKzt)}</span>
          </div>
          <div className="flex justify-between text-xs">
            <span style={{ color: 'var(--text-muted)' }}>{t.fifoSim.expired}</span>
            <span className="font-semibold tabular-nums text-[#FBBF24]">{sim.qor.expiredUnits} / {fmtKzt(sim.qor.wasteLossKzt)}</span>
          </div>
          <div className="pt-2 border-t flex justify-between text-sm font-extrabold" style={{ borderColor: 'var(--grid-line)' }}>
            <span>{t.fifoSim.totalLoss}</span>
            <span className="tabular-nums text-[#38BDF8]">{fmtKzt(sim.qor.totalLossKzt)}</span>
          </div>
        </div>

        <div className="glass-card p-5 border border-[#34D399]/35 flex flex-col justify-between">
          <div>
            <div className="text-xs font-semibold" style={{ color: 'var(--text-muted)' }}>{t.fifoSim.netSavings}</div>
            <div className={`text-3xl font-extrabold tabular-nums mt-2 ${sim.netSavingsKzt >= 0 ? 'text-[#34D399]' : 'text-[#FB7185]'}`}>
              {sim.netSavingsKzt >= 0 ? '+' : ''}{fmtKzt(sim.netSavingsKzt)}
            </div>
            <div className="text-xs mt-1 tabular-nums" style={{ color: 'var(--text-secondary)' }}>
              Total loss delta: {sim.lossReductionPct >= 0 ? `−${sim.lossReductionPct}%` : `+${Math.abs(sim.lossReductionPct)}%`}
            </div>
          </div>
          <div className="pt-3 border-t text-xs space-y-1 tabular-nums" style={{ borderColor: 'var(--grid-line)' }}>
            <div className="text-[#34D399]">Stockout Δ: {sim.stockoutReductionPct >= 0 ? `−${sim.stockoutReductionPct}%` : `+${Math.abs(sim.stockoutReductionPct)}%`}</div>
            <div className="text-[#FB7185]">Waste Δ (waste_reduction_pct): {sim.wasteReductionPct}%</div>
          </div>
        </div>
      </div>

      {/* Exact Sensitivity Table from backtest_savings.json */}
      <div className="glass-card p-5 overflow-x-auto">
        <h2 className="text-base font-bold mb-3">{t.fifoSim.sensitivityTitle}</h2>
        <table className="w-full text-xs text-left border-collapse">
          <thead>
            <tr className="border-b uppercase" style={{ borderColor: 'var(--glass-border)', color: 'var(--text-muted)' }}>
              <th className="py-2 pr-3">safety_mult</th>
              <th className="py-2 px-3 text-right">sold_units</th>
              <th className="py-2 px-3 text-right">stockout_units</th>
              <th className="py-2 px-3 text-right">expired_units</th>
              <th className="py-2 px-3 text-right">waste_loss_kzt</th>
              <th className="py-2 px-3 text-right">stockout_loss_kzt</th>
              <th className="py-2 pl-3 text-right">total_loss_kzt</th>
            </tr>
          </thead>
          <tbody>
            {sensitivityRows.map((r: any) => (
              <tr
                key={r.safety_mult}
                className={`border-b last:border-b-0 ${r.safety_mult === 0.5 ? 'bg-[#38BDF8]/10' : ''}`}
                style={{ borderColor: 'var(--grid-line)' }}
              >
                <td className="py-2.5 pr-3 font-bold tabular-nums">{r.safety_mult}</td>
                <td className="py-2.5 px-3 text-right tabular-nums">{r.sold_units}</td>
                <td className="py-2.5 px-3 text-right tabular-nums text-[#38BDF8]">{r.stockout_units}</td>
                <td className="py-2.5 px-3 text-right tabular-nums text-[#FBBF24]">{r.expired_units}</td>
                <td className="py-2.5 px-3 text-right tabular-nums">{fmtKzt(r.waste_loss_kzt)}</td>
                <td className="py-2.5 px-3 text-right tabular-nums">{fmtKzt(r.stockout_loss_kzt)}</td>
                <td className="py-2.5 pl-3 text-right tabular-nums font-bold">{fmtKzt(r.total_loss_kzt)}</td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>
    </div>
  )
}
