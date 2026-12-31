export type QuotaHealthLevel = 'normal' | 'warning' | 'critical' | 'unlimited'
type QuotaValue = number | string | null
export interface QuotaRow {
  id?: number | string
  scopeType?: string
  scopeId?: string | number
  scopeName?: string
  period?: string
  tokenLimit?: QuotaValue
  amountLimit?: QuotaValue
  usedTokens?: QuotaValue
  usedAmount?: QuotaValue
  warnPercent?: QuotaValue
  overAction?: string
}

function percentage(used?: QuotaValue, limit?: QuotaValue): number | null {
  const cap = Number(limit)
  if (!(cap > 0) || !Number.isFinite(cap)) return null
  const value = Number(used)
  if (!Number.isFinite(value) || value <= 0) return 0
  return Number(((value / cap) * 100).toFixed(8))
}

export function quotaLevel(pct: number): Exclude<QuotaHealthLevel, 'unlimited'> {
  return pct > 90 ? 'critical' : pct >= 70 ? 'warning' : 'normal'
}

export function evaluateQuotaHealth(row: QuotaRow) {
  const tokenPct = percentage(row.usedTokens, row.tokenLimit)
  const amountPct = percentage(row.usedAmount, row.amountLimit)
  const peakPct = Math.max(tokenPct ?? 0, amountPct ?? 0)
  const level: QuotaHealthLevel =
    tokenPct === null && amountPct === null ? 'unlimited' : quotaLevel(peakPct)
  return {
    tokenPct,
    amountPct,
    peakPct,
    level,
    isOverrun: peakPct >= 100,
    overAction: row.overAction
  }
}

export function summarizeQuotaRows(rows: QuotaRow[]) {
  const counts: Record<QuotaHealthLevel, number> = {
    normal: 0,
    warning: 0,
    critical: 0,
    unlimited: 0
  }
  const critical: { row: QuotaRow; health: ReturnType<typeof evaluateQuotaHealth> }[] = []
  for (const row of rows) {
    const health = evaluateQuotaHealth(row)
    counts[health.level]++
    if (health.level === 'critical') critical.push({ row, health })
  }
  critical.sort((a, b) => b.health.peakPct - a.health.peakPct)
  return { counts, critical, overruns: critical.filter(({ health }) => health.isOverrun) }
}
