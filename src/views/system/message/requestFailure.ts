export type FailureReason = 'timeout' | 'network' | 'denied' | 'business' | 'server' | 'unknown'

/** Only retain a category and a numeric code, never provider responses or recipient details. */
export function describeRequestFailure(error: unknown): {
  reason: FailureReason
  code: number | null
} {
  const detail = error && typeof error === 'object' ? (error as Record<string, unknown>) : {}
  const status = detail.bizCode ?? detail.code
  const code =
    typeof status === 'number' && Number.isSafeInteger(status) && status > 0 ? status : null
  if (detail.timedOut || code === 408 || code === 504) return { reason: 'timeout', code }
  if (detail.errorKind === 'network' || detail.code === 0) return { reason: 'network', code }
  if (code === 401 || code === 403) return { reason: 'denied', code }
  if (detail.errorKind === 'business') return { reason: 'business', code }
  if (code && code >= 500 && code < 600) return { reason: 'server', code }
  return { reason: 'unknown', code }
}
