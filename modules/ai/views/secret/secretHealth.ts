import type { AiId } from '../../api'

export const DEFAULT_ROTATION_DAYS = 90
export const WARNING_DAYS = 7
const DAY_MS = 86400000

type DateValue = string | number | null
export interface RotationInfo {
  status?: number
  createTime?: DateValue
  lastRotateTime?: DateValue
  expireTime?: DateValue
  rotationDays?: number
}

export interface SecretRow extends RotationInfo {
  id: AiId
  description?: string
  apiKeyMask?: string
  scopeType?: string
  scopeId?: AiId
  rateLimit?: number
  usedCount?: number
  allowIps?: string
  expireTime?: string
}

export interface SecretRecord extends SecretRow {
  scope?: string
  createdAt?: DateValue
  lastRotatedAt?: DateValue
  rotateTime?: DateValue
  rotationPeriodDays?: number
}

function timestamp(raw?: DateValue) {
  if (raw == null || raw === '') return
  const time =
    typeof raw === 'number' ? raw : Date.parse(raw.trim().replace(/^(\d{4}-\d\d-\d\d) /, '$1T'))
  return Number.isFinite(time) ? time : undefined
}

export type RotationState = 'healthy' | 'due_soon' | 'overdue' | 'expired' | 'disabled'

/** Dates are elapsed 24-hour periods. Missing timestamps are never presented as a new key. */
export function secretHealth(row: RotationInfo, now = Date.now()) {
  const start = timestamp(row.lastRotateTime) ?? timestamp(row.createTime)
  const expiry = timestamp(row.expireTime)
  const cycle =
    row.rotationDays && Number.isSafeInteger(row.rotationDays) && row.rotationDays > 0
      ? row.rotationDays
      : DEFAULT_ROTATION_DAYS
  const days = start === undefined || start > now ? null : Math.floor((now - start) / DAY_MS)
  let state: RotationState | null = null
  if (row.status === 0) state = 'disabled'
  else if (expiry !== undefined && expiry <= now) state = 'expired'
  else if (days !== null && days >= cycle) state = 'overdue'
  else if (
    (days !== null && cycle - days <= WARNING_DAYS) ||
    (expiry !== undefined && expiry - now <= WARNING_DAYS * DAY_MS)
  )
    state = 'due_soon'
  else if (days !== null) state = 'healthy'
  return { state, days, cycle }
}

export function scopeBadge(scope?: string) {
  switch (scope?.trim().toLowerCase()) {
    case 'tenant':
      return { label: 'aiSecret.scopeTenant', type: 'primary' } as const
    case 'user':
      return { label: 'aiSecret.scopeUser', type: 'success' } as const
    case 'app':
      return { label: 'aiSecret.scopeApp', type: 'warning' } as const
    default:
      return { label: 'c6AiGen.secret.unknown', type: 'info' } as const
  }
}
