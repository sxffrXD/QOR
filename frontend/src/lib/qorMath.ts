export type StatusCode = 'CRITICAL' | 'REORDER' | 'OVERSTOCK' | 'OK'

export interface OrderDecision {
  safetyStock: number
  rop: number
  orderQty: number
  statusCode: StatusCode
  statusRu: string
  statusKz: string
  statusColor: string
}

const round2 = (n: number) => Math.round(n * 100) / 100

export function calcOrderDecision(params: {
  forecastQty: number
  p50: number
  p90: number
  assumedInitStock: number
  safetyMult: number
  leadTimeDays: number
  shelfLifeDays: number
}): OrderDecision {
  const {
    forecastQty,
    p50,
    p90,
    assumedInitStock,
    safetyMult,
    leadTimeDays,
    shelfLifeDays,
  } = params

  const safetyStock = round2(Math.max(0, (p90 - p50) * safetyMult))
  const rop = round2(forecastQty * leadTimeDays + safetyStock)
  const rawOrder = forecastQty * (leadTimeDays + 1) + safetyStock - assumedInitStock
  const orderQty = round2(Math.min(Math.max(0, rawOrder), forecastQty * shelfLifeDays))

  let statusCode: StatusCode = 'OK'
  let statusRu = 'НОРМА'
  let statusKz = 'ҚАЛЫПТЫ'
  let statusColor = '#34D399'

  if (assumedInitStock <= safetyStock) {
    statusCode = 'CRITICAL'
    statusRu = 'КРИТИЧНО: срочный заказ'
    statusKz = 'ҚАУІПТІ: шұғыл тапсырыс'
    statusColor = '#FB7185'
  } else if (assumedInitStock <= rop) {
    statusCode = 'REORDER'
    statusRu = 'НУЖЕН ДОЗАКАЗ'
    statusKz = 'ТАПСЫРЫС БЕРУ КЕРЕК'
    statusColor = '#FBBF24'
  } else if (assumedInitStock > forecastQty * shelfLifeDays * 1.1) {
    statusCode = 'OVERSTOCK'
    statusRu = 'ИЗБЫТОК: риск списания'
    statusKz = 'АРТЫҚ ҚОР: есептен шығару қаупі'
    statusColor = '#818CF8'
  }

  return {
    safetyStock,
    rop,
    orderQty,
    statusCode,
    statusRu,
    statusKz,
    statusColor,
  }
}

export interface FifoPolicyResult {
  soldUnits: number
  stockoutUnits: number
  expiredUnits: number
  wasteLossKzt: number
  stockoutLossKzt: number
  totalLossKzt: number
}

export function runFifoPolicy(params: {
  actualQty: number[]
  orderTargets: number[]
  initStock: number
  shelfLife?: number
  leadTime?: number
  unitPrice?: number
  grossMargin?: number
  capToShelf?: boolean
  forecastSeries?: number[]
}): FifoPolicyResult {
  const {
    actualQty,
    orderTargets,
    initStock,
    shelfLife = 5,
    leadTime = 1,
    unitPrice = 500,
    grossMargin = 0.2,
    capToShelf = false,
    forecastSeries,
  } = params

  let batches: Array<[number, number]> = initStock > 0 ? [[initStock, shelfLife - 1]] : []
  const pipeline: number[] = Array(leadTime).fill(0)
  let soldTotal = 0
  let stockoutTotal = 0
  let expiredTotal = 0

  for (let t = 0; t < actualQty.length; t++) {
    // 1. Write off expired batches (expiry < t)
    const keep: Array<[number, number]> = []
    for (const [q, exp] of batches) {
      if (exp < t) {
        expiredTotal += q
      } else {
        keep.push([q, exp])
      }
    }
    batches = keep

    // 2. Receive arrived shipment
    const arrived = leadTime > 0 ? (pipeline.shift() ?? 0) : 0
    if (arrived > 0) {
      batches.push([arrived, t + shelfLife - 1])
    }

    // 3. Fulfill demand FIFO
    let rem = actualQty[t]
    for (let i = 0; i < batches.length; i++) {
      if (rem <= 0) break
      const take = Math.min(batches[i][0], rem)
      batches[i][0] -= take
      rem -= take
      soldTotal += take
    }
    batches = batches.filter((b) => b[0] > 1e-9)
    stockoutTotal += Math.max(0, rem)

    // 4. Place replenishment order
    const onHand = batches.reduce((acc, b) => acc + b[0], 0)
    const onOrder = pipeline.reduce((acc, q) => acc + q, 0)
    let tgt = orderTargets[t]
    if (capToShelf && forecastSeries) {
      const shelfCap = forecastSeries[t] * shelfLife
      tgt = Math.min(tgt, shelfCap)
    }
    const orderQ = Math.max(0, tgt - onHand - onOrder)
    pipeline.push(orderQ)
  }

  const wasteLossKzt = expiredTotal * unitPrice * (1 - grossMargin)
  const stockoutLossKzt = stockoutTotal * unitPrice * grossMargin

  return {
    soldUnits: soldTotal,
    stockoutUnits: stockoutTotal,
    expiredUnits: expiredTotal,
    wasteLossKzt,
    stockoutLossKzt,
    totalLossKzt: wasteLossKzt + stockoutLossKzt,
  }
}

export interface HoldoutRow {
  date: string
  store_id: string
  sku_id: string
  sales_qty: number
  stockout_flag: number
}

export interface ForecastRow {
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
}

export interface HistStatRow {
  store_id: string
  sku_id: string
  ma7: number
  mean_sales: number
}

export interface PortfolioFifoSummary {
  naive: FifoPolicyResult
  qor: FifoPolicyResult
  netSavingsKzt: number
  lossReductionPct: number
  wasteReductionPct: number
  stockoutReductionPct: number
}

export function simulatePortfolioFifo(params: {
  forecasts: ForecastRow[]
  holdoutActuals: HoldoutRow[]
  histStats: HistStatRow[]
  unitPriceKzt: number
  grossMargin: number
  shelfLifeDays: number
  leadTimeDays: number
  safetyMult: number
}): PortfolioFifoSummary {
  const {
    forecasts,
    holdoutActuals,
    histStats,
    unitPriceKzt,
    grossMargin,
    shelfLifeDays,
    leadTimeDays,
    safetyMult,
  } = params

  const ma7Map = new Map<string, number>()
  for (const row of histStats) {
    ma7Map.set(`${row.store_id}__${row.sku_id}`, Number(row.ma7))
  }

  const actualMap = new Map<string, number>()
  for (const row of holdoutActuals) {
    actualMap.set(`${row.store_id}__${row.sku_id}__${row.date}`, Number(row.sales_qty))
  }

  // Group matched (store_id, sku_id) sorted by date
  const grouped = new Map<
    string,
    Array<{ date: string; actual: number; forecast: number; p50: number; p90: number }>
  >()

  for (const fc of forecasts) {
    const act = actualMap.get(`${fc.store_id}__${fc.sku_id}__${fc.date}`)
    if (act === undefined) continue
    const key = `${fc.store_id}__${fc.sku_id}`
    const arr = grouped.get(key) || []
    arr.push({
      date: fc.date,
      actual: act,
      forecast: Number(fc.forecast_qty),
      p50: Number(fc.p50),
      p90: Number(fc.p90),
    })
    grouped.set(key, arr)
  }

  const accNaive: FifoPolicyResult = {
    soldUnits: 0,
    stockoutUnits: 0,
    expiredUnits: 0,
    wasteLossKzt: 0,
    stockoutLossKzt: 0,
    totalLossKzt: 0,
  }
  const accQor: FifoPolicyResult = {
    soldUnits: 0,
    stockoutUnits: 0,
    expiredUnits: 0,
    wasteLossKzt: 0,
    stockoutLossKzt: 0,
    totalLossKzt: 0,
  }

  for (const [key, series] of grouped.entries()) {
    series.sort((a, b) => a.date.localeCompare(b.date))
    const actualQty = series.map((s) => s.actual)
    const meanAct = actualQty.reduce((a, b) => a + b, 0) / Math.max(1, actualQty.length)
    const ma7 = ma7Map.get(key) ?? meanAct
    const initStock = ma7 * 1.5

    const naiveTargets = Array(series.length).fill(ma7 * (leadTimeDays + 1))
    const rNaive = runFifoPolicy({
      actualQty,
      orderTargets: naiveTargets,
      initStock,
      shelfLife: shelfLifeDays,
      leadTime: leadTimeDays,
      unitPrice: unitPriceKzt,
      grossMargin,
      capToShelf: false,
    })

    const forecastSeries = series.map((s) => s.forecast)
    const qorTargets = series.map((s) => {
      const ss = Math.max(0, (s.p90 - s.p50) * safetyMult)
      return s.forecast * (leadTimeDays + 1) + ss
    })
    const rQor = runFifoPolicy({
      actualQty,
      orderTargets: qorTargets,
      initStock,
      shelfLife: shelfLifeDays,
      leadTime: leadTimeDays,
      unitPrice: unitPriceKzt,
      grossMargin,
      capToShelf: true,
      forecastSeries,
    })

    accNaive.soldUnits += rNaive.soldUnits
    accNaive.stockoutUnits += rNaive.stockoutUnits
    accNaive.expiredUnits += rNaive.expiredUnits
    accNaive.wasteLossKzt += rNaive.wasteLossKzt
    accNaive.stockoutLossKzt += rNaive.stockoutLossKzt
    accNaive.totalLossKzt += rNaive.totalLossKzt

    accQor.soldUnits += rQor.soldUnits
    accQor.stockoutUnits += rQor.stockoutUnits
    accQor.expiredUnits += rQor.expiredUnits
    accQor.wasteLossKzt += rQor.wasteLossKzt
    accQor.stockoutLossKzt += rQor.stockoutLossKzt
    accQor.totalLossKzt += rQor.totalLossKzt
  }

  for (const k of Object.keys(accNaive) as Array<keyof FifoPolicyResult>) {
    accNaive[k] = round2(accNaive[k])
    accQor[k] = round2(accQor[k])
  }

  const netSavingsKzt = round2(accNaive.totalLossKzt - accQor.totalLossKzt)
  const lossReductionPct =
    accNaive.totalLossKzt > 0
      ? round2((netSavingsKzt / accNaive.totalLossKzt) * 100)
      : 0
  const wasteReductionPct =
    accNaive.wasteLossKzt > 0
      ? round2(((accNaive.wasteLossKzt - accQor.wasteLossKzt) / accNaive.wasteLossKzt) * 100)
      : 0
  const stockoutReductionPct =
    accNaive.stockoutLossKzt > 0
      ? round2(((accNaive.stockoutLossKzt - accQor.stockoutLossKzt) / accNaive.stockoutLossKzt) * 100)
      : 0

  return {
    naive: accNaive,
    qor: accQor,
    netSavingsKzt,
    lossReductionPct,
    wasteReductionPct,
    stockoutReductionPct,
  }
}

export const FORBIDDEN_PII_COLS = new Set([
  'fio',
  'full_name',
  'name',
  'phone',
  'telephone',
  'iin',
  'bin',
  'card',
  'card_number',
  'email',
  'address',
  'receipt_id',
])
