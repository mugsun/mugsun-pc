import type { FailureReason } from '../message/requestFailure'

export type DeliveryOutcome = { success: true } | { success: false; reason: FailureReason }

export interface MessageSendMetrics {
  total: number
  succeeded: number
  failed: number
  successRate: number
  color: string
  topReasons: { reason: FailureReason; count: number }[]
}

/** One outcome per submitted batch. The send endpoint has no recipient receipts. */
export function messageSendMetrics(outcomes: readonly DeliveryOutcome[]): MessageSendMetrics {
  const counts = new Map<FailureReason, number>()
  let succeeded = 0
  for (const outcome of outcomes) {
    if (outcome.success) succeeded++
    else counts.set(outcome.reason, (counts.get(outcome.reason) ?? 0) + 1)
  }
  const total = outcomes.length
  const failed = total - succeeded
  const tone = !total ? 'info' : !failed ? 'success' : !succeeded ? 'danger' : 'warning'
  return {
    total,
    succeeded,
    failed,
    successRate: total ? Math.round((succeeded * 1000) / total) / 10 : 0,
    color: `var(--el-color-${tone})`,
    topReasons: Array.from(counts, ([reason, count]) => ({ reason, count }))
      .sort((a, b) => b.count - a.count)
      .slice(0, 3)
  }
}
