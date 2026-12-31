const hour = 3600000
const day = 24 * hour
type Expiry = string | number | Date | null | undefined
export const keyTone = {
  permanent: 'info',
  expired: 'danger',
  expiring: 'warning',
  healthy: 'success'
} as const
export type KeyState = keyof typeof keyTone

function duration(ms: number) {
  const days = Math.floor(ms / day)
  const hours = Math.floor((ms % day) / hour)
  if (days) return days + 'd' + (hours ? ' ' + hours + 'h' : '')
  if (hours) return hours + 'h'
  if (ms < 60000 && ms > 0) return '<1m'
  return Math.floor(ms / 60000) + 'm'
}

export function apiKeyHealth(expiry: Expiry, now = Date.now()) {
  if (expiry == null || (typeof expiry === 'string' && !expiry.trim())) {
    return { state: 'permanent', type: keyTone.permanent, countdown: '' } as const
  }
  if (typeof expiry === 'string') {
    const parts = /^(\d{4})-(\d{2})-(\d{2})(?:$|[T ])/.exec(expiry.trim())
    if (!parts) return null
    const [, year, month, date] = parts.map(Number)
    if (
      month < 1 ||
      month > 12 ||
      date < 1 ||
      date > new Date(Date.UTC(year, month, 0)).getUTCDate()
    )
      return null
  }
  const end =
    typeof expiry === 'string' ? Date.parse(expiry.trim().replace(' ', 'T')) : Number(expiry)
  if (!Number.isFinite(end)) return null
  const delta = end - now
  const state = delta <= 0 ? 'expired' : delta <= 7 * day ? 'expiring' : 'healthy'
  const countdown = state === 'healthy' ? Math.floor(delta / day) + 'd' : duration(Math.abs(delta))
  return { state, type: keyTone[state], countdown } as const
}

export function keyHealthCounts(rows: readonly { expireTime?: Expiry }[], now = Date.now()) {
  const counts = { permanent: 0, expiring: 0, expired: 0, healthy: 0 }
  for (const row of rows) {
    const health = apiKeyHealth(row.expireTime, now)
    if (health) counts[health.state]++
  }
  return counts
}
