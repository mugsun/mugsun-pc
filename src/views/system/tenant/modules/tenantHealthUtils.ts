type Count = string | number | null
export interface TenantQuota {
  accountCount?: Count
  usedAccountCount?: Count
  userCount?: Count
  currentAccountCount?: Count
  accountUsed?: Count
}

function numberOf(value: Count | undefined) {
  if (value == null || String(value).trim() === '') return null
  const n = Number(value)
  return Number.isFinite(n) ? n : null
}

export function quotaHealth(row: TenantQuota) {
  const limit = numberOf(row.accountCount)
  const used =
    [row.usedAccountCount, row.userCount, row.currentAccountCount, row.accountUsed]
      .map(numberOf)
      .find((n): n is number => n !== null && n >= 0) ?? null
  if (limit === null || limit < 0) {
    return { status: 'unlimited', limit: null, used, percent: null } as const
  }
  // A missing usage measurement must not be reported as zero used.
  const ratio = limit === 0 ? 100 : used === null ? null : (used * 100) / limit
  const status =
    ratio !== null && ratio >= 95 ? 'danger' : ratio !== null && ratio >= 80 ? 'warning' : 'normal'
  const percent = ratio === null ? null : Math.min(100, Math.floor(ratio))
  return { status, limit, used, percent } as const
}

export type ExpiryTime = string | Date | number | null | undefined

export function expiryHealth(expireTime: ExpiryTime, now: number | Date = Date.now()) {
  if (expireTime == null || String(expireTime).trim() === '') {
    return { status: 'never', days: null } as const
  }
  const raw = typeof expireTime === 'string' ? expireTime.trim() : expireTime
  const time =
    typeof raw === 'string' && !/^\d{13}$/.test(raw)
      ? Date.parse(raw.replace(/^(\d{4}-\d\d-\d\d) /, '$1T'))
      : Number(raw)
  const delta = time - Number(now)
  if (!Number.isFinite(delta)) return { status: 'unknown', days: null } as const
  const days = Math.ceil(Math.abs(delta) / 86_400_000)
  const status = delta <= 0 ? 'expired' : days <= 7 ? 'expiring' : 'normal'
  return { status, days } as const
}

interface PackageNode {
  value: string
  label: string
  children?: PackageNode[]
}

export function packageImpact(
  baseline: readonly string[],
  draft: readonly string[],
  tree: readonly PackageNode[]
) {
  const labels = new Map<string, string>()
  function index(nodes: readonly PackageNode[]) {
    for (const node of nodes) {
      labels.set(node.value, node.label)
      if (node.children) index(node.children)
    }
  }
  index(tree)
  const before = new Set(baseline)
  const after = new Set(draft)
  function difference(a: Set<string>, b: Set<string>) {
    return [...a]
      .filter((key) => !b.has(key))
      .map((key) => ({ key, label: labels.get(key) || key }))
  }
  return { added: difference(after, before), removed: difference(before, after) }
}

export interface TenantTarget {
  tenantName?: string
  tenantCode?: string | number
  dsUrl?: string
  schemaName?: string
  isolationType?: number
  status?: number
}

// Use the parsed endpoint only. Credentials, query parameters and arbitrary JDBC
// connection properties must never enter a confirmation message.
export function connectionLabel(value?: string) {
  if (!value) return ''
  try {
    const url = new URL(value.replace(/^jdbc:/i, ''))
    if (!url.host || !/^[a-z0-9.:[\]_-]+$/i.test(url.host)) return ''
    const database = /^\/[a-z0-9_-]+$/i.test(url.pathname) ? url.pathname : ''
    return url.protocol.slice(0, -1) + ' · ' + url.host + database
  } catch {
    return ''
  }
}

export function targetSummary(target: TenantTarget, action: string) {
  const name = [target.tenantName, target.tenantCode]
    .filter((v) => v != null && v !== '')
    .join(' · ')
  return [
    name,
    connectionLabel(target.dsUrl),
    target.isolationType === 2 ? target.schemaName : '',
    action
  ]
    .filter(Boolean)
    .join(' — ')
}
