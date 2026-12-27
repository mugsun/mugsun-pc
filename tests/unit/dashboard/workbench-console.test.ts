import { readFileSync } from 'node:fs'
import { resolve } from 'node:path'
import { describe, expect, it } from 'vitest'
import zh from '@/locales/langs/zh.json'
import en from '@/locales/langs/en.json'
import {
  buildRankedBars,
  calcAvgUsersPerDept,
  classifyUserStatus,
  formatLastLoginMeta,
  formatRelativeTime,
  formatTenantBadge,
  formatTodayDate,
  getGreetingKey,
  getHttpMethodTone,
  getUserStatusColor,
  isOperLogSuccess,
  normalizeIpLabel,
  normalizeUserStatus,
  resolveRoleBadge,
  shouldShowRoleBadge
} from '@/views/dashboard/console/workbenchUtils'

const root = resolve(__dirname, '../../../')
const read = (f: string) => readFileSync(resolve(root, f), 'utf-8')
const get = (pack: any, key: string) => key.split('.').reduce((o, k) => o?.[k], pack)
const fill = (s: string, named?: Record<string, unknown>) =>
  s.replace(/\{(\w+)\}/g, (_, k) => String(named?.[k] ?? ''))
const tOf = (pack: any) => (k: string, named?: Record<string, unknown>) => fill(get(pack, k), named)

describe('工作台 Option A 工具函数与语义守卫', () => {
  it('分时段问候覆盖凌晨/早上/上午/下午/晚上', () => {
    expect(getGreetingKey(6)).toBe('pages.dashboard.console.greetingMorning')
    expect(getGreetingKey(10)).toBe('pages.dashboard.console.greetingForenoon')
    expect(getGreetingKey(15)).toBe('pages.dashboard.console.greetingAfternoon')
    expect(getGreetingKey(21)).toBe('pages.dashboard.console.greetingEvening')
    expect(getGreetingKey(2)).toBe('pages.dashboard.console.greetingEvening')
  })

  it('角色身份徽章按最高权限优先级解析', () => {
    expect(resolveRoleBadge(['R_USER', 'R_SUPER'])).toEqual({
      labelKey: 'pages.dashboard.console.roleSuper',
      tone: 'super'
    })
    expect(resolveRoleBadge(['R_ADMIN'])).toEqual({
      labelKey: 'pages.dashboard.console.roleAdmin',
      tone: 'admin'
    })
    expect(resolveRoleBadge([])).toEqual({
      labelKey: 'pages.dashboard.console.roleMember',
      tone: 'member'
    })
    expect(resolveRoleBadge(undefined)).toEqual({
      labelKey: 'pages.dashboard.console.roleMember',
      tone: 'member'
    })
  })

  it('用户状态语义色守卫：启用为品牌蓝，停用为中性灰，绝不染绿', () => {
    expect(classifyUserStatus({ key: 'enabled', name: '启用' })).toBe('enabled')
    expect(classifyUserStatus({ key: 'disabled', name: '停用' })).toBe('disabled')
    expect(classifyUserStatus({ name: '禁用' })).toBe('disabled')
    expect(classifyUserStatus({ name: 'Enabled' })).toBe('enabled')
    expect(classifyUserStatus({ name: 'Disabled' })).toBe('disabled')

    expect(getUserStatusColor('enabled', false)).toBe('#2B5AE0')
    expect(getUserStatusColor('enabled', true)).toBe('#5B8AF9')
    expect(getUserStatusColor('disabled', false)).toBe('#94A3B8')
    expect(getUserStatusColor('disabled', true)).toBe('#64748B')
    // 禁止出现旧绿 #10B981 / #34D399
    expect(getUserStatusColor('disabled', false)).not.toBe('#10B981')
    expect(getUserStatusColor('disabled', true)).not.toBe('#34D399')
  })

  it('normalizeUserStatus 支持空态、单切片首装态与多切片态', () => {
    expect(normalizeUserStatus([])).toMatchObject({
      total: 0,
      enabled: 0,
      disabled: 0,
      activeRate: 0,
      slices: [],
      breakdown: []
    })

    // 单切片首装态：图表切片仅 1 块（无 0 缝隙），右侧明细补齐停用 0 行保持平衡
    const single = normalizeUserStatus([{ key: 'enabled', name: '启用', value: 1 }])
    expect(single.total).toBe(1)
    expect(single.activeRate).toBe(100)
    expect(single.slices).toHaveLength(1)
    expect(single.breakdown.map((b) => [b.kind, b.value, b.percent])).toEqual([
      ['enabled', 1, 100],
      ['disabled', 0, 0]
    ])

    const populated = normalizeUserStatus([
      { key: 'enabled', name: '启用', value: 136 },
      { key: 'disabled', name: '停用', value: 12 }
    ])
    expect(populated.total).toBe(148)
    expect(populated.enabled).toBe(136)
    expect(populated.disabled).toBe(12)
    expect(populated.activeRate).toBe(92)
    expect(populated.slices).toHaveLength(2)
  })

  it('buildRankedBars 按降序排行、正确算全量占比且单租户铺满 100%', () => {
    expect(buildRankedBars([])).toEqual([])

    const single = buildRankedBars([{ name: '平台租户', value: 1 }])
    expect(single).toEqual([
      { name: '平台租户', key: '平台租户', value: 1, sharePercent: 100, barPercent: 100, rank: 1 }
    ])

    const multi = buildRankedBars(
      [
        { name: '研发部', value: 20 },
        { name: '平台总部', value: 50 },
        { name: '交付中心', value: 30 }
      ],
      2
    )
    expect(multi).toHaveLength(2)
    expect(multi[0]).toMatchObject({
      name: '平台总部',
      rank: 1,
      sharePercent: 50,
      barPercent: 100
    })
    expect(multi[1]).toMatchObject({
      name: '交付中心',
      rank: 2,
      sharePercent: 30,
      barPercent: 60
    })
  })

  it('calcAvgUsersPerDept 在部门数为 0 时安全返回空串', () => {
    expect(calcAvgUsersPerDept(148, 18)).toBe('8.2')
    expect(calcAvgUsersPerDept(1, 1)).toBe('1.0')
    expect(calcAvgUsersPerDept(10, 0)).toBe('')
  })

  it('formatLastLoginMeta、回环 IP、角色去重与租户徽章格式化', () => {
    const now = new Date('2026-12-27T14:00:00')
    expect(formatLastLoginMeta(null, '上次登录', '本机', now)).toBe('')
    expect(
      formatLastLoginMeta(
        { loginTime: '2026-12-27 09:15:22', loginLocation: '内网IP', ip: '127.0.0.1' },
        '上次登录',
        '本机',
        now
      )
    ).toBe('上次登录 · 12-27 09:15 · 内网IP')
    expect(
      formatLastLoginMeta(
        { loginTime: '2025-11-01 08:30:00', loginLocation: 'XX', ip: '10.0.0.5' },
        'Last sign-in',
        'Localhost',
        now
      )
    ).toBe('Last sign-in · 2025-11-01 08:30 · 10.0.0.5')
    expect(
      formatLastLoginMeta(
        { loginTime: '2026-12-27 15:41:00', loginLocation: 'XX XX', ip: '0:0:0:0:0:0:0:1' },
        '上次登录',
        '本机',
        now
      )
    ).toBe('上次登录 · 12-27 15:41 · 本机')
    expect(normalizeIpLabel('::1', '本机')).toBe('本机')
    expect(normalizeIpLabel('127.0.0.1', 'Localhost')).toBe('Localhost')
    expect(normalizeIpLabel('192.168.56.104', '本机')).toBe('192.168.56.104')

    expect(shouldShowRoleBadge('超级管理员', '超级管理员')).toBe(false)
    expect(shouldShowRoleBadge('张三', '超级管理员')).toBe(true)
    expect(shouldShowRoleBadge('admin', 'Super Admin')).toBe(true)

    expect(
      formatTenantBadge(
        { tenantId: '000000', tenantName: null, tenantViewAll: false },
        { platformTenant: '平台', allTenants: '全部租户视图' }
      )
    ).toBe('平台 · 000000')
    expect(
      formatTenantBadge(
        { tenantId: '100001', tenantName: '华东智造', tenantViewAll: false },
        { platformTenant: '平台', allTenants: '全部租户视图' }
      )
    ).toBe('华东智造 · 100001')
    expect(
      formatTenantBadge(
        { tenantId: '000000', tenantName: '平台租户', tenantViewAll: true },
        { platformTenant: '平台', allTenants: '全部租户视图' }
      )
    ).toBe('全部租户视图')

    expect(formatTodayDate('zh', now)).toContain('2026')
    expect(formatTodayDate('en', now)).toContain('2026')
  })

  it('formatRelativeTime 支持刚刚/分钟/小时/天及跨年绝对日期', () => {
    const now = new Date('2026-12-27T14:00:00')
    const tz = tOf(zh)
    const te = tOf(en)
    expect(formatRelativeTime('2026-12-27 13:59:40', tz, now)).toBe('刚刚')
    expect(formatRelativeTime('2026-12-27 13:45:00', tz, now)).toBe('15 分钟前')
    expect(formatRelativeTime('2026-12-27 11:00:00', te, now)).toBe('3h ago')
    expect(formatRelativeTime('2026-12-25 14:00:00', te, now)).toBe('2d ago')
    expect(formatRelativeTime('2026-12-01 10:20:00', tz, now)).toBe('12-01 10:20')
    expect(formatRelativeTime('2025-12-01 10:20:00', tz, now)).toBe('2025-12-01')
  })

  it('getHttpMethodTone 映射主流 HTTP 方法', () => {
    expect(getHttpMethodTone('GET')).toBe('get')
    expect(getHttpMethodTone('post')).toBe('post')
    expect(getHttpMethodTone('PUT')).toBe('put')
    expect(getHttpMethodTone('PATCH')).toBe('put')
    expect(getHttpMethodTone('DELETE')).toBe('delete')
    expect(getHttpMethodTone('OPTIONS')).toBe('other')
  })

  it('isOperLogSuccess 对齐后端 SysOperLog.status 约定（1=成功，0=失败）', () => {
    expect(isOperLogSuccess(1)).toBe(true)
    expect(isOperLogSuccess(0)).toBe(false)
    expect(isOperLogSuccess(null)).toBe(false)
    expect(isOperLogSuccess(undefined)).toBe(false)
  })
})

describe('工作台 Option A 国际化与结构不变量', () => {
  const NEW_KEYS = [
    'greetingMorning',
    'greetingForenoon',
    'greetingAfternoon',
    'greetingEvening',
    'defaultUser',
    'roleSuper',
    'roleAdmin',
    'roleMember',
    'moduleAi',
    'moduleGis',
    'moduleTrack',
    'lastLoginPrefix',
    'localhost',
    'tenantViewAll',
    'tenantLabel',
    'heroTodoPill',
    'heroUnreadPill',
    'quickSearch',
    'kpiUserSummary',
    'kpiActiveRate',
    'kpiDeptAvg',
    'kpiOrgStructure',
    'kpiRolePerm',
    'kpiTodayOper',
    'kpiTodoCalm',
    'kpiTodoPending',
    'activityTrendTitle',
    'todayOperLabel',
    'todayLoginLabel',
    'seriesOper',
    'seriesLogin',
    'activityEmpty',
    'donutTotalLabel',
    'tenantDistTitle',
    'deptUserChart',
    'distTenantTab',
    'distDeptTab',
    'recentOps',
    'noRecentOps',
    'goFlowCenter',
    'goFlowTodo',
    'goPublishNotice',
    'goViewNotice',
    'opSuccess',
    'opFail',
    'justNow',
    'minutesAgo',
    'hoursAgo',
    'daysAgo',
    'catalog.flowCenter',
    'catalog.message',
    'catalog.holiday',
    'catalog.aiAssistant',
    'catalog.gisWorkspace',
    'catalog.trackOverview'
  ]

  it('中英文文案键全部齐备且非空', () => {
    for (const pack of [zh, en]) {
      for (const k of NEW_KEYS) {
        const val = get(pack, `pages.dashboard.console.${k}`)
        expect(typeof val, k).toBe('string')
        expect(val.trim().length, k).toBeGreaterThan(0)
      }
    }
  })

  it('工作台布局契约：全宽对齐、零顶部重复、统一身份与租户展示、顶齐 [顶] 标签与 empty-data 更新日志空态', () => {
    const consoleVue = read('src/views/dashboard/console/index.vue')
    const changelogVue = read('src/views/dashboard/console/ChangelogCard.vue')
    const userMenuVue = read('src/components/core/layouts/art-header-bar/widget/ArtUserMenu.vue')

    expect(consoleVue).not.toContain('max-width: 1560px;')
    expect(consoleVue).toContain('grid-template-columns: minmax(0, 1fr) clamp(340px, 27%, 460px);')
    expect(consoleVue).not.toContain('<ArtAvatar')
    expect(consoleVue).not.toContain('hero-search-btn')
    expect(consoleVue).not.toContain('hero-todo-pill')
    expect(consoleVue).not.toContain('hero-unread-pill')
    expect(consoleVue).toContain('data-test="hero-tenant-badge"')
    expect(consoleVue).toContain('shouldShowRoleBadge')
    expect(userMenuVue).toContain('userInfo.value.nickName || userInfo.value.userName')
    expect(consoleVue).toContain('align-items: flex-start;')
    expect(consoleVue).toContain('ResizeObserver')
    expect(consoleVue).toContain("canOpen('/system/log')")
    expect(consoleVue).not.toContain('/system/oper-log')
    expect(consoleVue).toContain('isOperLogSuccess(op.status)')
    expect(changelogVue).toContain('scene="empty-data"')
    expect(changelogVue).not.toContain('scene="empty-chart"')
  })
})
