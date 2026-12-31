import type { RateLimitRule } from '@/api/rate-limit'

export interface SimulatorRule {
  maxRequests: number
  windowSeconds: number
  limitType: string
  enabled: boolean
  pathPattern?: string
  httpMethod?: string
}

export interface TrafficProbe {
  burstRequests: number
  sustainedQps: number
  probeSeconds: number
}

export function simulatorRule(rule: Omit<RateLimitRule, 'id'>): SimulatorRule {
  return {
    maxRequests: rule.limitCount,
    windowSeconds: rule.windowSeconds,
    limitType: rule.limitType,
    enabled: rule.status === 1,
    pathPattern: rule.pathPattern.trim(),
    httpMethod: rule.httpMethod
  }
}

export function ruleChanges(before: SimulatorRule | undefined, after: SimulatorRule) {
  if (!before) return []
  const fields = [
    'pathPattern',
    'httpMethod',
    'limitType',
    'maxRequests',
    'windowSeconds',
    'enabled'
  ] as const
  return fields
    .filter((field) => before[field] !== after[field])
    .map((field) => ({
      field,
      before: before[field],
      after: after[field]
    }))
}

export type Scenario = 'normal' | 'spike' | 'overload'
export function scenario(rule: SimulatorRule, kind: Scenario): TrafficProbe {
  const window = Math.max(1, rule.windowSeconds || 1)
  const quota = Math.max(1, rule.maxRequests || 1)
  const rate = quota / window
  return {
    burstRequests: kind === 'spike' ? quota * 2 : 0,
    sustainedQps: kind === 'overload' ? Math.ceil(2 * rate) : Math.floor(rate * 500) / 1000,
    probeSeconds: kind === 'spike' ? Math.max(1, Math.ceil(window / 2)) : window
  }
}

function bounded(value: number, min: number, max: number) {
  return Number.isFinite(value) ? Math.max(min, Math.min(max, value)) : min
}

// One dimension key, an empty fixed window at t=0, one initial burst.
// Cumulative integer arrivals preserve fractional QPS across window boundaries.
export function simulateRateLimit(rule: SimulatorRule, probe: TrafficProbe) {
  const quota = Math.floor(bounded(rule.maxRequests, 1, 1_000_000))
  const window = Math.floor(bounded(rule.windowSeconds, 1, 86_400))
  const seconds = Math.floor(bounded(probe.probeSeconds, 1, 86_400))
  const burst = Math.floor(bounded(probe.burstRequests, 0, 10_000_000))
  const milliQps = Math.round(bounded(probe.sustainedQps, 0, 10_000_000) * 1000)
  const arrivals = (time: number) => Math.floor((time * milliQps) / 1000)
  const total = burst + arrivals(seconds)
  const windows = Math.ceil(seconds / window)
  const first = burst + arrivals(Math.min(seconds, window))
  const lastStart = (windows - 1) * window
  const last = windows === 1 ? first : arrivals(seconds) - arrivals(lastStart)
  // Each full middle window gets either floor or ceil(QPS × window) requests.
  const middle =
    windows > 2 ? Math.min((windows - 2) * quota, arrivals(lastStart) - arrivals(window)) : 0
  const allowed = !rule.enabled
    ? total
    : Math.min(quota, first) + middle + (windows > 1 ? Math.min(quota, last) : 0)
  const blocked = total - allowed
  const status = !rule.enabled ? 'disabled' : blocked ? 'limited' : 'allowed'
  const remaining = rule.enabled ? Math.max(0, quota - last) : null
  return {
    status,
    effectiveRate: rule.enabled ? quota / window : null,
    total,
    allowed,
    blocked,
    remaining,
    blockedPercent: total ? (blocked / total) * 100 : 0,
    burstHeadroom: rule.enabled ? Math.max(0, quota - first) : null,
    recoverySeconds: remaining === 0 ? windows * window - seconds : 0
  } as const
}
