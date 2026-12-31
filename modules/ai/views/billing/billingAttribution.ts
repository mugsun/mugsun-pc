type Metric = number | string | null

export interface BillingRow {
  modelName?: string
  model?: string
  appName?: string
  bizType?: string
  appId?: string | number
  promptTokens?: Metric
  completionTokens?: Metric
  totalTokens?: Metric
  tokens?: Metric
  amount?: Metric
  totalAmount?: Metric
  callCount?: Metric
}

export type AttributionDimension = 'model' | 'app'
export type AttributionMetric = 'totalTokens' | 'totalAmount'

function quantity(value: Metric | undefined): number {
  const parsed = Number(value)
  return Number.isFinite(parsed) && parsed > 0 ? parsed : 0
}

function emptyTotals() {
  return { totalTokens: 0, promptTokens: 0, completionTokens: 0, totalAmount: 0, callCount: 0 }
}

type Totals = ReturnType<typeof emptyTotals>
function accumulate(total: Totals, row: Totals) {
  total.promptTokens += row.promptTokens
  total.completionTokens += row.completionTokens
  total.totalTokens += row.totalTokens
  total.totalAmount += row.totalAmount
  total.callCount += row.callCount
  return total
}

export function buildBillingAttribution(
  records: BillingRow[],
  dimension: AttributionDimension,
  metric: AttributionMetric = 'totalTokens'
) {
  const groups = new Map<string, Totals>()
  const totals = emptyTotals()
  for (const row of records) {
    const key = (
      dimension === 'model'
        ? row.modelName || row.model || ''
        : row.appName || row.bizType || String(row.appId ?? '')
    ).trim()
    const promptTokens = quantity(row.promptTokens)
    const completionTokens = quantity(row.completionTokens)
    const usage = {
      promptTokens,
      completionTokens,
      totalTokens: quantity(row.totalTokens ?? row.tokens ?? promptTokens + completionTokens),
      totalAmount: quantity(row.totalAmount ?? row.amount),
      callCount: quantity(row.callCount ?? 1)
    }
    groups.set(key, accumulate(groups.get(key) ?? emptyTotals(), usage))
    accumulate(totals, usage)
  }
  const ranked = [...groups].sort(([, a], [, b]) => b[metric] - a[metric])
  function item(key: string, group: Totals, isOther = false) {
    return {
      key,
      isOther,
      ...group,
      tokenShare: totals.totalTokens ? (group.totalTokens / totals.totalTokens) * 100 : 0,
      amountShare: totals.totalAmount ? (group.totalAmount / totals.totalAmount) * 100 : 0
    }
  }
  const items = ranked.slice(0, 6).map(([key, group]) => item(key, group))
  if (ranked.length > 6) {
    const other = ranked.slice(6).reduce((sum, [, group]) => accumulate(sum, group), emptyTotals())
    items.push(item('', other, true))
  }
  return { items, totals }
}
