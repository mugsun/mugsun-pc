import type { workbenchSummary } from '../workbenchUtils'

export type KpiDirection = 'up' | 'down' | 'flat'
export type KpiTone = 'success' | 'danger' | 'neutral'
export interface KpiDelta {
  direction: KpiDirection
  change: number
  percent: number | null
  tone: KpiTone
}

type Count = number | null | undefined

/** Missing observations are not zero. A non-zero change from zero has no finite rate. */
export function calculateKpiDelta(
  current: Count,
  previous: Count,
  lowerIsBetter = false
): KpiDelta | null {
  if (
    current == null ||
    previous == null ||
    !Number.isFinite(current) ||
    !Number.isFinite(previous)
  )
    return null
  const change = current - previous
  if (!Number.isFinite(change)) return null
  if (change === 0) return { direction: 'flat', change: 0, percent: 0, tone: 'neutral' }
  const rate = previous === 0 ? null : (change / Math.abs(previous)) * 100
  return {
    direction: change > 0 ? 'up' : 'down',
    change,
    percent: rate != null && Number.isFinite(rate) ? Number(rate.toFixed(1)) : null,
    tone: change < 0 === lowerIsBetter ? 'success' : 'danger'
  }
}

type Summary = ReturnType<typeof workbenchSummary>
export type OverviewDeltas = Record<'user' | 'dept' | 'role' | 'todo', KpiDelta | null>

export function overviewDeltas(current: Summary, previous?: Summary): OverviewDeltas {
  // Never compare snapshots from different tenant scopes.
  const baseline =
    previous &&
    previous.currentTenantId === current.currentTenantId &&
    previous.tenantViewAll === current.tenantViewAll
      ? previous
      : undefined
  return {
    user: calculateKpiDelta(current.userCount, baseline?.userCount),
    dept: calculateKpiDelta(current.deptCount, baseline?.deptCount),
    role: calculateKpiDelta(current.roleCount, baseline?.roleCount),
    todo: calculateKpiDelta(current.todoCount, baseline?.todoCount, true)
  }
}

export function isStale(lastSuccess: number | null, now: number, thresholdMs: number): boolean {
  return lastSuccess !== null && now - lastSuccess >= thresholdMs
}
