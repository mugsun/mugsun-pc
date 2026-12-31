import { resolveChartColor } from '@/config/modules/chartColors'
import type { WorkbenchChartItem, WorkbenchLastLogin, WorkbenchOverview } from '@/api/workbench'

export type UserStatusKind = 'enabled' | 'disabled' | 'other'

export interface NormalizedStatusItem {
  kind: UserStatusKind
  key: string
  rawName: string
  value: number
  percent: number
}

export interface NormalizedUserStatus {
  total: number | null
  enabled: number | null
  disabled: number | null
  activeRate: number | null
  /** 图表实际渲染切片（仅保留 value > 0 的项） */
  slices: NormalizedStatusItem[]
  /** 右侧明细行（有数据时固定保底「启用 / 停用」两项，确保单切片场景也对称饱满） */
  breakdown: NormalizedStatusItem[]
}

export interface RankedBarItem {
  name: string
  key: string
  value: number
  sharePercent: number
  barPercent: number
  rank: number
}

export type RoleTone = 'super' | 'admin' | 'member'

export interface RoleBadgeInfo {
  labelKey: string
  tone: RoleTone
}

export type HttpMethodTone = 'get' | 'post' | 'put' | 'delete' | 'other'

/** 按当前小时返回分时段问候 i18n key */
export function getGreetingKey(hour: number): string {
  if (hour >= 5 && hour < 9) return 'pages.dashboard.console.greetingMorning'
  if (hour >= 9 && hour < 12) return 'pages.dashboard.console.greetingForenoon'
  if (hour >= 12 && hour < 18) return 'pages.dashboard.console.greetingAfternoon'
  return 'pages.dashboard.console.greetingEvening'
}

/** 解析用户最高角色身份徽章 */
export function resolveRoleBadge(roles?: string[] | null): RoleBadgeInfo {
  const list = Array.isArray(roles) ? roles : []
  if (list.includes('R_SUPER')) {
    return { labelKey: 'pages.dashboard.console.roleSuper', tone: 'super' }
  }
  if (list.includes('R_ADMIN')) {
    return { labelKey: 'pages.dashboard.console.roleAdmin', tone: 'admin' }
  }
  return { labelKey: 'pages.dashboard.console.roleMember', tone: 'member' }
}

/** 识别用户状态语义种类：避免顺序色盘把「停用」误染成绿色 */
export function classifyUserStatus(item: { key?: unknown; name?: unknown }): UserStatusKind {
  const key = String(item?.key ?? '')
    .trim()
    .toLowerCase()
  const raw = String(item?.name ?? '').trim()
  const lower = raw.toLowerCase()
  if (key === 'enabled' || raw === '启用' || lower === 'enabled') return 'enabled'
  if (key === 'disabled' || raw === '停用' || raw === '禁用' || lower === 'disabled') {
    return 'disabled'
  }
  return 'other'
}

/** 固定语义色板：启用=主蓝，停用=中性冷灰（绝不染绿！） */
export function getUserStatusColor(kind: UserStatusKind, isDark: boolean): string {
  if (kind === 'enabled') return resolveChartColor('primary', isDark)
  if (kind === 'disabled') return resolveChartColor('muted', isDark)
  return resolveChartColor('secondary', isDark)
}

/** 聚合规范化用户状态分布数据，供 KPI 启用率条 + 中空环形图 + 右侧明细共源使用 */
export function normalizeUserStatus(
  raw: WorkbenchChartItem[] | undefined | null
): NormalizedUserStatus {
  const rows = Array.isArray(raw) ? raw : []
  let enabled: number | null = 0
  let disabled: number | null = 0
  let unknownOther = false
  const others: Array<{ key: string; rawName: string; value: number }> = []

  for (const item of rows) {
    const val = workbenchCount(item?.value)
    const kind = classifyUserStatus(item)
    if (kind === 'enabled') {
      enabled = enabled == null || val == null ? null : enabled + val
    } else if (kind === 'disabled') {
      disabled = disabled == null || val == null ? null : disabled + val
    } else if (val == null) {
      unknownOther = true
    } else if (val > 0) {
      others.push({
        key: String(item?.key ?? item?.name ?? 'other'),
        rawName: String(item?.name ?? ''),
        value: val
      })
    }
  }

  // 聚合接口可省略零值分组，但显式未知的分项不能用于计算总数或占比。
  if (enabled == null || disabled == null || unknownOther) {
    return { total: null, enabled, disabled, activeRate: null, slices: [], breakdown: [] }
  }

  const otherTotal = others.reduce((acc, o) => acc + o.value, 0)
  const total = enabled + disabled + otherTotal
  const pct = (v: number) => (total > 0 ? Math.round((v / total) * 100) : 0)

  if (total === 0) {
    return {
      total: 0,
      enabled: 0,
      disabled: 0,
      activeRate: 0,
      slices: [],
      breakdown: []
    }
  }

  const enabledItem: NormalizedStatusItem = {
    kind: 'enabled',
    key: 'enabled',
    rawName: '启用',
    value: enabled,
    percent: pct(enabled)
  }
  const disabledItem: NormalizedStatusItem = {
    kind: 'disabled',
    key: 'disabled',
    rawName: '停用',
    value: disabled,
    percent: pct(disabled)
  }
  const otherItems: NormalizedStatusItem[] = others.map((o) => ({
    kind: 'other',
    key: o.key,
    rawName: o.rawName,
    value: o.value,
    percent: pct(o.value)
  }))

  const breakdown = [enabledItem, disabledItem, ...otherItems]
  const slices = breakdown.filter((b) => b.value > 0)

  return {
    total,
    enabled,
    disabled,
    activeRate: enabledItem.percent,
    slices,
    breakdown
  }
}

/** 计算横向排名进度条数据（消除单租户 28px 细蓝条与中文截断） */
export function buildRankedBars(
  raw: WorkbenchChartItem[] | undefined | null,
  limit = 6
): RankedBarItem[] {
  const rows = (Array.isArray(raw) ? raw : [])
    .flatMap((item) => {
      const value = workbenchCount(item?.value)
      if (value == null) return []
      return [
        {
          name: String(item?.name ?? '').trim(),
          key: String(item?.key ?? item?.name ?? '').trim(),
          value
        }
      ]
    })
    .filter((r) => r.name.length > 0 || r.value > 0)

  if (!rows.length) return []

  const sorted = [...rows].sort((a, b) => b.value - a.value)
  const total = sorted.reduce((acc, r) => acc + r.value, 0)
  const top = sorted.slice(0, limit)
  const max = Math.max(...top.map((r) => r.value), 1)

  return top.map((r, idx) => ({
    name: r.name || r.key || '-',
    key: r.key || `${idx}`,
    value: r.value,
    sharePercent: total > 0 ? Math.round((r.value / total) * 100) : 0,
    barPercent: r.value > 0 ? Math.max(4, Math.round((r.value / max) * 100)) : 0,
    rank: idx + 1
  }))
}

/** 计算平均每部门人数（保留 1 位小数，避免除以 0） */
export function calcAvgUsersPerDept(userCount: number | null, deptCount: number | null): string {
  if (userCount == null || !deptCount || deptCount <= 0) return ''
  return (Math.max(0, userCount) / deptCount).toFixed(1)
}

/** 安全解析后端时间字符串（支持 'YYYY-MM-DD HH:mm:ss' 与 ISO 格式） */
export function parseDateTime(raw?: string | null): Date | null {
  if (!raw) return null
  const normalized = String(raw).trim().replace(' ', 'T')
  const dt = new Date(normalized)
  return Number.isNaN(dt.getTime()) ? null : dt
}

/** 相对时间 / 紧凑时间戳格式化 */
export function formatRelativeTime(
  raw: string | undefined | null,
  t: (key: string, named?: Record<string, unknown>) => string,
  now: Date = new Date()
): string {
  if (!raw) return ''
  const dt = parseDateTime(raw)
  if (!dt) return String(raw).replace('T', ' ').slice(0, 16)

  const diffMs = now.getTime() - dt.getTime()
  if (diffMs < -120_000) {
    return String(raw).replace('T', ' ').slice(0, 16)
  }
  const mins = Math.floor(Math.max(0, diffMs) / 60_000)
  if (mins < 1) return t('pages.dashboard.console.justNow')
  if (mins < 60) return t('pages.dashboard.console.minutesAgo', { n: mins })
  const hours = Math.floor(mins / 60)
  if (hours < 24) return t('pages.dashboard.console.hoursAgo', { n: hours })
  const days = Math.floor(hours / 24)
  if (days < 7) return t('pages.dashboard.console.daysAgo', { n: days })

  const formatted = String(raw).replace('T', ' ')
  if (dt.getFullYear() === now.getFullYear()) {
    return formatted.slice(5, 16)
  }
  return formatted.slice(0, 10)
}

/** 格式化今日完整日期与星期（作为无上次登录记录时的优雅降级） */
export function formatTodayDate(locale: string, now: Date = new Date()): string {
  try {
    const tag = locale === 'en' ? 'en-US' : 'zh-CN'
    return new Intl.DateTimeFormat(tag, {
      year: 'numeric',
      month: 'long',
      day: 'numeric',
      weekday: 'long'
    }).format(now)
  } catch {
    return now.toISOString().slice(0, 10)
  }
}

const LOOPBACK_HOSTS = new Set([
  '0:0:0:0:0:0:0:1',
  '0000:0000:0000:0000:0000:0000:0000:0001',
  '::1',
  '127.0.0.1',
  '::ffff:127.0.0.1',
  'localhost'
])

/** 规范化回环地址显示，避免裸露 IPv6 0:0:0:0:0:0:0:1 */
export function normalizeIpLabel(ip?: string | null, localhostLabel = '本机'): string {
  const trimmed = String(ip ?? '').trim()
  if (!trimmed) return ''
  return LOOPBACK_HOSTS.has(trimmed.toLowerCase()) ? localhostLabel : trimmed
}

/** 仅当角色标签与展示名不相同时才显示角色徽章，避免「超级管理员 [超级管理员]」重复 */
export function shouldShowRoleBadge(displayName: string, roleLabel: string): boolean {
  const name = String(displayName ?? '')
    .trim()
    .toLowerCase()
  const role = String(roleLabel ?? '')
    .trim()
    .toLowerCase()
  if (!role) return false
  if (!name) return true
  return name !== role
}

// 缺省、空串和非法值都不能当作统计值 0。
export function workbenchCount(value: unknown): number | null {
  if (typeof value !== 'number' && !(typeof value === 'string' && /^\d+$/.test(value.trim())))
    return null
  const count = Number(value)
  return Number.isSafeInteger(count) && count >= 0 ? count : null
}

/** 可选图表允许缺行。剔除破损行，避免异步渲染或租户名称补全时访问空对象。 */
export function workbenchRows<T extends object>(rows?: T[] | null): T[] {
  return Array.isArray(rows)
    ? rows.filter((row) => row !== null && typeof row === 'object' && !Array.isArray(row))
    : []
}

export function formatCalendarDate(now: Date, timeZone?: string): string {
  try {
    return new Intl.DateTimeFormat('sv-SE', {
      ...(timeZone ? { timeZone } : {}),
      year: 'numeric',
      month: '2-digit',
      day: '2-digit'
    }).format(now)
  } catch {
    const year = now.getFullYear()
    const month = String(now.getMonth() + 1).padStart(2, '0')
    const day = String(now.getDate()).padStart(2, '0')
    return `${year}-${month}-${day}`
  }
}

/** 优先采用后端显式统计；日志服务降级（logAvailable=false）时不伪造 0；趋势回填按日期匹配，不假定最后一项即今日。 */
export function workbenchSummary(
  data: WorkbenchOverview = {},
  now = new Date(),
  timeZone?: string
) {
  const logAvailable = data.logAvailable !== false
  const activity = data.charts?.activity7d
  const today = formatCalendarDate(now, timeZone)
  const todayRow = Array.isArray(activity) ? activity.find((day) => day?.date === today) : undefined
  return {
    userCount: workbenchCount(data.userCount),
    deptCount: workbenchCount(data.deptCount),
    roleCount: workbenchCount(data.roleCount),
    todoCount: workbenchCount(data.pendingTodoCount) ?? workbenchCount(data.todoCount),
    noticeUnread: workbenchCount(data.unreadNoticeCount) ?? workbenchCount(data.noticeUnread),
    todayLoginCount: logAvailable
      ? (workbenchCount(data.todayLoginCount) ?? workbenchCount(todayRow?.loginCount))
      : null,
    todayOperCount: logAvailable
      ? (workbenchCount(data.todayOperCount) ?? workbenchCount(todayRow?.operCount))
      : null,
    logAvailable,
    currentTenantId: data.currentTenantId,
    currentTenantName: data.currentTenantName,
    tenantViewAll: data.tenantViewAll,
    myLastLogin: data.myLastLogin
  }
}

/** 概览优先；不同租户之间不拼接名称和编号，显式 false 不能被身份里的 true 覆盖。 */
export function resolveTenantView(info: Partial<Api.Auth.UserInfo>, data: WorkbenchOverview) {
  const id = String(data.currentTenantId ?? '').trim()
  const name = String(data.currentTenantName ?? '').trim()
  const sameTenant = id
    ? id === String(info.tenantId ?? '').trim()
    : !name || name === info.tenantName
  return {
    tenantId: id || (sameTenant ? info.tenantId : null),
    tenantName: name || (sameTenant ? info.tenantName : null),
    tenantViewAll: data.tenantViewAll ?? (sameTenant && info.tenantViewAll)
  }
}

/** 格式化当前租户上下文徽章 */
export function formatTenantBadge(
  input: {
    tenantId?: string | null
    tenantName?: string | null
    tenantViewAll?: boolean
  },
  labels: { platformTenant: string; allTenants: string; unknownTenant?: string }
): string {
  if (input.tenantViewAll) {
    return labels.allTenants
  }
  const id = String(input.tenantId ?? '').trim()
  const rawName = String(input.tenantName ?? '').trim()
  const resolvedName = rawName || (id === '000000' ? labels.platformTenant : '')
  if (resolvedName && id) {
    return `${resolvedName} · ${id}`
  }
  return resolvedName || id || labels.unknownTenant || '—'
}

/** 格式化 Hero Strip 上次登录元信息 */
export function formatLastLoginMeta(
  lastLogin: WorkbenchLastLogin | null | undefined,
  prefixLabel: string,
  localhostLabel = '本机',
  now: Date = new Date()
): string {
  if (!lastLogin?.loginTime) return ''
  const raw = String(lastLogin.loginTime).replace('T', ' ')
  const dt = parseDateTime(raw)
  const timePart =
    dt && dt.getFullYear() === now.getFullYear() ? raw.slice(5, 16) : raw.slice(0, 16)

  const rawLoc = String(lastLogin.loginLocation ?? '').trim()
  const validLoc =
    rawLoc && rawLoc !== 'XX' && rawLoc !== 'XX XX' && rawLoc !== '未知' ? rawLoc : ''
  const placePart = validLoc || normalizeIpLabel(lastLogin.ip, localhostLabel)

  return [prefixLabel, timePart, placePart].filter(Boolean).join(' · ')
}

/** HTTP 请求方法语义色调 */
export function getHttpMethodTone(method?: string | null): HttpMethodTone {
  const m = String(method ?? '')
    .trim()
    .toUpperCase()
  if (m === 'GET') return 'get'
  if (m === 'POST') return 'post'
  if (m === 'PUT' || m === 'PATCH') return 'put'
  if (m === 'DELETE') return 'delete'
  return 'other'
}

/**
 * 判断操作日志（SysOperLog.status）是否成功：
 * 后端约定 1 = 成功、0 = 失败（见 AutoAuditAspect / OperationLogAspect / system/log）。
 */
export function isOperLogSuccess(status?: number | null): boolean {
  return Number(status) === 1
}
