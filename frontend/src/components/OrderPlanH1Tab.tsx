import React, { useMemo, useState } from 'react'
import { Download, Info } from 'lucide-react'
import type { QorBundle } from '../lib/dataLoader'
import { calcOrderDecision, type StatusCode } from '../lib/qorMath'
import { QOR_DICT, type Lang } from '../lib/i18n'

export default function OrderPlanH1Tab({ bundle, lang }: { bundle: QorBundle; lang: Lang }) {
  const t = QOR_DICT[lang]
  const [statusFilter, setStatusFilter] = useState<'ALL' | StatusCode>('ALL')
  const [storeFilter, setStoreFilter] = useState('ALL')
  const [safetyMult, setSafetyMult] = useState(0.5)
  const [leadTimeDays, setLeadTimeDays] = useState(1)
  const [shelfLifeDays, setShelfLifeDays] = useState(5)

  // Strictly horizon h = 1 (tomorrow) because assumed_init_stock does not decay for h = 2..14
  const h1Rows = useMemo(() => {
    return bundle.inventoryPlan
      .filter((r) => Number(r.h) === 1)
      .filter((r) => storeFilter === 'ALL' || r.store_id === storeFilter)
      .map((r) => {
        const calc = calcOrderDecision({
          forecastQty: Number(r.forecast_qty),
          p50: Number(r.p50),
          p90: Number(r.p90),
          assumedInitStock: Number(r.assumed_init_stock),
          safetyMult,
          leadTimeDays,
          shelfLifeDays,
        })
        return { ...r, ...calc }
      })
      .filter((r) => statusFilter === 'ALL' || r.statusCode === statusFilter)
  }, [bundle.inventoryPlan, storeFilter, statusFilter, safetyMult, leadTimeDays, shelfLifeDays])

  const stores = useMemo(
    () => Array.from(new Set(bundle.inventoryPlan.map((r) => r.store_id))).sort(),
    [bundle.inventoryPlan],
  )

  const exportCsv = () => {
    const header = 'date,store_id,sku_id,h,ABC,XYZ,assumed_init_stock,forecast_qty,p50,p90,safety_stock,rop,order_qty,status_code\n'
    const lines = h1Rows.map((r) =>
      [r.date, r.store_id, r.sku_id, 1, r.ABC, r.XYZ, r.assumed_init_stock, r.forecast_qty, r.p50, r.p90, r.safetyStock, r.rop, r.orderQty, r.statusCode].join(','),
    )
    const blob = new Blob(['\ufeff' + header + lines.join('\n')], { type: 'text/csv;charset=utf-8;' })
    const url = URL.createObjectURL(blob)
    const a = document.createElement('a')
    a.href = url
    a.download = 'qor_order_plan_h1.csv'
    a.click()
    URL.revokeObjectURL(url)
  }

  return (
    <div className="space-y-6">
      <div className="flex flex-wrap items-start justify-between gap-3">
        <div>
          <div className="flex flex-wrap items-center gap-2">
            <h1 className="text-2xl font-bold tracking-tight">{t.ordersTab.title}</h1>
            <span className="px-2.5 py-0.5 rounded-full text-[11px] font-bold bg-[#FBBF24]/18 text-[#FBBF24] border border-[#FBBF24]/40">
              {t.assumptionBadge}
            </span>
          </div>
          <p className="text-sm mt-1 flex items-start gap-1.5" style={{ color: 'var(--text-secondary)' }}>
            <Info className="w-4 h-4 text-[#38BDF8] shrink-0 mt-0.5" />
            <span>{t.ordersTab.sub}</span>
          </p>
        </div>

        <button
          type="button"
          onClick={exportCsv}
          className="glow-btn-cyan inline-flex items-center gap-2 px-4 py-2.5 rounded-2xl text-sm font-bold bg-[#38BDF8]/20 text-[#38BDF8] border border-[#38BDF8]/45 hover:bg-[#38BDF8]/30"
        >
          <Download className="w-4 h-4" />
          {t.ordersTab.exportCsv}
        </button>
      </div>

      {/* Filters + Live Policy Parameters */}
      <div className="glass-card p-4 grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-5 gap-4">
        <div>
          <label className="block text-xs mb-1" style={{ color: 'var(--text-muted)' }}>Store</label>
          <select value={storeFilter} onChange={(e) => setStoreFilter(e.target.value)} className="glass-input w-full px-3 py-2 text-sm">
            <option value="ALL">All (3 stores)</option>
            {stores.map((s) => <option key={s} value={s}>Store #{s}</option>)}
          </select>
        </div>

        <div>
          <label className="block text-xs mb-1" style={{ color: 'var(--text-muted)' }}>{t.ordersTab.filterStatus}</label>
          <select value={statusFilter} onChange={(e) => setStatusFilter(e.target.value as any)} className="glass-input w-full px-3 py-2 text-sm">
            <option value="ALL">{t.ordersTab.allStatuses}</option>
            <option value="CRITICAL">CRITICAL</option>
            <option value="REORDER">REORDER</option>
            <option value="OVERSTOCK">OVERSTOCK</option>
            <option value="OK">OK</option>
          </select>
        </div>

        <div>
          <div className="flex justify-between text-xs mb-1">
            <span style={{ color: 'var(--text-muted)' }}>safety_mult</span>
            <span className="font-bold tabular-nums text-[#38BDF8]">{safetyMult.toFixed(2)}</span>
          </div>
          <input type="range" min={0} max={1} step={0.25} value={safetyMult} onChange={(e) => setSafetyMult(Number(e.target.value))} className="w-full accent-[#38BDF8]" />
        </div>

        <div>
          <div className="flex justify-between text-xs mb-1">
            <span style={{ color: 'var(--text-muted)' }}>lead_time_days</span>
            <span className="font-bold tabular-nums text-[#818CF8]">{leadTimeDays}</span>
          </div>
          <input type="range" min={1} max={4} step={1} value={leadTimeDays} onChange={(e) => setLeadTimeDays(Number(e.target.value))} className="w-full accent-[#818CF8]" />
        </div>

        <div>
          <div className="flex justify-between text-xs mb-1">
            <span style={{ color: 'var(--text-muted)' }}>shelf_life_days</span>
            <span className="font-bold tabular-nums text-[#FBBF24]">{shelfLifeDays}</span>
          </div>
          <input type="range" min={2} max={10} step={1} value={shelfLifeDays} onChange={(e) => setShelfLifeDays(Number(e.target.value))} className="w-full accent-[#FBBF24]" />
        </div>
      </div>

      {/* Table */}
      <div className="glass-card p-5 overflow-x-auto">
        <div className="text-xs mb-3 tabular-nums" style={{ color: 'var(--text-muted)' }}>
          Rows (h = 1): {h1Rows.length}
        </div>
        <table className="w-full text-xs text-left border-collapse">
          <thead>
            <tr className="border-b uppercase" style={{ borderColor: 'var(--glass-border)', color: 'var(--text-muted)' }}>
              <th className="py-2.5 pr-3">{t.ordersTab.colStoreSku}</th>
              <th className="py-2.5 px-2">{t.ordersTab.colAbcXyz}</th>
              <th className="py-2.5 px-2 text-right">{t.ordersTab.colStock}</th>
              <th className="py-2.5 px-2 text-right">{t.ordersTab.colForecast}</th>
              <th className="py-2.5 px-2 text-right">{t.ordersTab.colSafetyRop}</th>
              <th className="py-2.5 px-2 text-right">{t.ordersTab.colOrder}</th>
              <th className="py-2.5 pl-2">{t.ordersTab.colStatus}</th>
            </tr>
          </thead>
          <tbody>
            {h1Rows.slice(0, 120).map((r) => (
              <tr key={`${r.store_id}-${r.sku_id}`} className="border-b last:border-b-0 hover:bg-white/[0.03]" style={{ borderColor: 'var(--grid-line)' }}>
                <td className="py-2.5 pr-3 font-semibold tabular-nums">Store {r.store_id} · SKU {r.sku_id}</td>
                <td className="py-2.5 px-2 font-bold">{r.ABC}{r.XYZ}</td>
                <td className="py-2.5 px-2 text-right tabular-nums">{r.assumed_init_stock}</td>
                <td className="py-2.5 px-2 text-right tabular-nums">{r.p50} / {r.p90}</td>
                <td className="py-2.5 px-2 text-right tabular-nums">{r.safetyStock} / {r.rop}</td>
                <td className="py-2.5 px-2 text-right tabular-nums font-extrabold text-[#38BDF8]">{r.orderQty}</td>
                <td className="py-2.5 pl-2">
                  <span
                    className="inline-block px-2.5 py-0.5 rounded-full text-[11px] font-bold border"
                    style={{
                      color: r.statusColor,
                      borderColor: `${r.statusColor}66`,
                      backgroundColor: `${r.statusColor}1F`,
                    }}
                  >
                    {lang === 'kz' ? r.statusKz : r.statusRu}
                  </span>
                </td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>
    </div>
  )
}
