import { readFileSync } from 'node:fs'
import { resolve } from 'node:path'
import { describe, expect, it, vi } from 'vitest'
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
  resolveTenantView,
  workbenchCount,
  workbenchSummary,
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
    expect(normalizeIpLabel('198.51.100.10', '本机')).toBe('198.51.100.10')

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
    'logServiceUnavailable',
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

describe('Cloud 租户视角和缺省统计', () => {
  const labels = { platformTenant: '平台', allTenants: '全部', unknownTenant: '租户未知' }

  it('顶栏与工作台缺字段使用同一未知文案，不从超管角色推断平台', () => {
    expect(formatTenantBadge({}, labels)).toBe('租户未知')
    expect(formatTenantBadge(resolveTenantView({ roles: ['R_SUPER'] }, {}), labels)).toBe(
      '租户未知'
    )
    expect(formatTenantBadge({ tenantId: ' ', tenantName: ' ' }, labels)).toBe('租户未知')
  })

  it('概览缺省沿用身份，显式 false 和不同租户的视角按概览优先', () => {
    const info = { tenantId: '000000', tenantName: '平台', tenantViewAll: true }
    expect(formatTenantBadge(resolveTenantView(info, {}), labels)).toBe('全部')
    expect(formatTenantBadge(resolveTenantView(info, { tenantViewAll: false }), labels)).toBe(
      '平台 · 000000'
    )
    expect(formatTenantBadge(resolveTenantView(info, { currentTenantId: '42' }), labels)).toBe('42')
    expect(
      formatTenantBadge(resolveTenantView({}, { currentTenantName: '测试租户' }), labels)
    ).toBe('测试租户')
    expect(
      formatTenantBadge(resolveTenantView({ tenantId: '7' }, { tenantViewAll: true }), labels)
    ).toBe('全部')
  })

  it('缺省值、非法值与真实 0 可区分，不伪造人均值或已处理状态', () => {
    for (const v of [null, undefined, NaN, Infinity, '', ' ', 'invalid', false, -1]) {
      expect(workbenchCount(v)).toBeNull()
    }
    expect(workbenchCount('0')).toBe(0)
    expect(
      buildRankedBars([
        { name: 'A', value: NaN },
        { name: 'B', value: 0 }
      ])
    ).toMatchObject([{ name: 'B', value: 0 }])
    expect(workbenchSummary({ userCount: 0, roleCount: 5 })).toMatchObject({
      userCount: 0,
      roleCount: 5,
      deptCount: null,
      todoCount: null,
      noticeUnread: null,
      todayLoginCount: null,
      todayOperCount: null
    })
    expect(calcAvgUsersPerDept(null, 5)).toBe('')
    expect(calcAvgUsersPerDept(0, 5)).toBe('0.0')
  })

  it.each([null, undefined, NaN, Infinity, -1])(
    '显式未知状态 %s 不计算占比，已知项仍保留',
    (value) => {
      const status = normalizeUserStatus([
        { name: '启用', value: 3 },
        { name: '停用', value },
        { name: '停用', value: 0 }
      ])
      expect(status).toEqual({
        enabled: 3,
        disabled: null,
        total: null,
        activeRate: null,
        slices: [],
        breakdown: []
      })
      expect(normalizeUserStatus([{ name: '启用', value }]).enabled).toBeNull()
      expect(
        normalizeUserStatus([
          { name: '未知', value },
          { name: '启用', value: 3 }
        ]).activeRate
      ).toBeNull()
    }
  )

  it('明确的停用人数 0 仍允许启用率 100%', () => {
    expect(
      normalizeUserStatus([
        { name: '启用', value: 3 },
        { name: '停用', value: 0 }
      ])
    ).toMatchObject({ enabled: 3, disabled: 0, total: 3, activeRate: 100 })
  })

  it('跨日后历史趋势不冒充今日，支持显式时区且不依赖数组顺序', () => {
    const history = { date: '2026-12-29', loginCount: 4, operCount: 2 }
    const today = { date: '2026-12-30', loginCount: 0 }
    const before = new Date('2026-12-29T15:59:59Z')
    const after = new Date('2026-12-29T16:00:00Z')
    const data = { charts: { activity7d: [history] } }
    expect(workbenchSummary(data, before, 'Asia/Shanghai')).toMatchObject({
      todayLoginCount: 4,
      todayOperCount: 2
    })
    expect(workbenchSummary(data, after, 'Asia/Shanghai')).toMatchObject({
      todayLoginCount: null,
      todayOperCount: null
    })
    expect(workbenchSummary(data, after, 'UTC')).toMatchObject({
      todayLoginCount: 4,
      todayOperCount: 2
    })
    expect(
      workbenchSummary({ charts: { activity7d: [today, history] } }, after, 'Asia/Shanghai')
    ).toMatchObject({
      todayLoginCount: 0,
      todayOperCount: null
    })
  })

  it('logAvailable=false 时今日登录/操作统计固定为 null，不从 0 或历史趋势伪造', () => {
    const now = new Date('2026-12-30T08:00:00Z')
    expect(
      workbenchSummary(
        {
          logAvailable: false,
          todayLoginCount: 0,
          todayOperCount: 5,
          charts: { activity7d: [{ date: '2026-12-30', loginCount: 3, operCount: 7 }] }
        },
        now,
        'UTC'
      )
    ).toMatchObject({
      logAvailable: false,
      todayLoginCount: null,
      todayOperCount: null
    })
  })

  it('补齐后 0 优先，趋势仅补有值的统计项', () => {
    const now = new Date('2026-12-30T08:00:00Z')
    const charts = { activity7d: [{ date: '2026-12-30', loginCount: 3, operCount: 7 }] }
    expect(workbenchSummary({ todayLoginCount: 0, charts, todoCount: 0 }, now)).toMatchObject({
      todayLoginCount: 0,
      todayOperCount: 7,
      todoCount: 0
    })
    expect(
      workbenchSummary({ charts: { activity7d: [{ date: '2026-12-30' }] } }, now).todayOperCount
    ).toBeNull()
  })
})

describe('workbenchUtils 边界与防变异守卫', () => {
  it('问候时段精确边界、状态分类/颜色/其他状态与空输入处理', () => {
    expect(getGreetingKey(4)).toBe('pages.dashboard.console.greetingEvening')
    expect(getGreetingKey(5)).toBe('pages.dashboard.console.greetingMorning')
    expect(getGreetingKey(9)).toBe('pages.dashboard.console.greetingForenoon')
    expect(getGreetingKey(12)).toBe('pages.dashboard.console.greetingAfternoon')
    expect(getGreetingKey(18)).toBe('pages.dashboard.console.greetingEvening')

    expect(classifyUserStatus({ key: ' ENABLED ' })).toBe('enabled')
    expect(classifyUserStatus({ key: ' DISABLED ' })).toBe('disabled')
    expect(classifyUserStatus({ name: ' 启用 ' })).toBe('enabled')
    expect(classifyUserStatus({ name: ' 停用 ' })).toBe('disabled')
    expect(classifyUserStatus({ name: '待审核' })).toBe('other')
    expect(classifyUserStatus({})).toBe('other')
    expect(classifyUserStatus(null as any)).toBe('other')

    expect(getUserStatusColor('other', false)).toBe('#475569')
    expect(getUserStatusColor('other', true)).toBe('#94A3B8')

    expect(normalizeUserStatus(null)).toMatchObject({ total: 0, slices: [], breakdown: [] })
    expect(normalizeUserStatus([null as any]).total).toBeNull()
    expect(
      normalizeUserStatus([
        { key: 'enabled', value: 1 },
        { key: 'enabled', value: null }
      ]).enabled
    ).toBeNull()

    const mixed = normalizeUserStatus([
      { key: 'enabled', value: 10 },
      { key: 'locked', name: '锁定', value: 5 },
      { name: '待审', value: 5 },
      { name: '空组', value: 0 },
      { value: 0 } as any
    ])
    expect(mixed.total).toBe(20)
    expect(mixed.activeRate).toBe(50)
    expect(mixed.breakdown).toEqual([
      { kind: 'enabled', key: 'enabled', rawName: '启用', value: 10, percent: 50 },
      { kind: 'disabled', key: 'disabled', rawName: '停用', value: 0, percent: 0 },
      { kind: 'other', key: 'locked', rawName: '锁定', value: 5, percent: 25 },
      { kind: 'other', key: '待审', rawName: '待审', value: 5, percent: 25 }
    ])

    const unnamedOther = normalizeUserStatus([{ value: 4 } as any])
    expect(unnamedOther.breakdown[2]).toEqual({
      kind: 'other',
      key: 'other',
      rawName: '',
      value: 4,
      percent: 100
    })
  })

  it('buildRankedBars 与 calcAvgUsersPerDept 边界过滤、回退名与最小条宽', () => {
    expect(buildRankedBars(null)).toEqual([])
    expect(buildRankedBars([null as any, { name: ' ', value: 0 }])).toEqual([])
    expect(
      buildRankedBars([
        { name: ' 总部 ', key: ' hq ', value: 100 },
        { name: '', key: 'k2', value: 1 },
        { name: '', value: 1 },
        { name: '零部门', value: 0 }
      ])
    ).toEqual([
      { name: '总部', key: 'hq', value: 100, sharePercent: 98, barPercent: 100, rank: 1 },
      { name: 'k2', key: 'k2', value: 1, sharePercent: 1, barPercent: 4, rank: 2 },
      { name: '-', key: '2', value: 1, sharePercent: 1, barPercent: 4, rank: 3 },
      { name: '零部门', key: '零部门', value: 0, sharePercent: 0, barPercent: 0, rank: 4 }
    ])
    expect(calcAvgUsersPerDept(10, -2)).toBe('')
    expect(calcAvgUsersPerDept(-5, 2)).toBe('0.0')
  })

  it('时间解析、相对时间边界、本地日期格式化与异常处理', () => {
    const now = new Date('2026-12-27T14:00:00')
    const tz = tOf(zh)
    expect(formatRelativeTime('', tz, now)).toBe('')
    expect(formatRelativeTime(null, tz, now)).toBe('')
    expect(formatRelativeTime('2026-99-99T12:00:00', tz, now)).toBe('2026-99-99 12:00')
    expect(formatRelativeTime('2026-12-27T14:03:00', tz, now)).toBe('2026-12-27 14:03')
    expect(formatRelativeTime('2026-12-27T14:02:00', tz, now)).toBe('刚刚')
    expect(formatRelativeTime('2026-12-27T13:59:00', tz, now)).toBe('1 分钟前')
    expect(formatRelativeTime('2026-12-27T13:00:00', tz, now)).toBe('1 小时前')
    expect(formatRelativeTime('2026-12-26T14:00:00', tz, now)).toBe('1 天前')
    expect(formatRelativeTime('2026-12-20T14:00:00', tz, now)).toBe('12-20 14:00')
    expect(formatRelativeTime('  2026-12-27 13:58:00  ', tz, now)).toBe('2 分钟前')

    const zhToday = formatTodayDate('zh', now)
    const enToday = formatTodayDate('en', now)
    expect(zhToday).toContain('2026年12月27日')
    expect(zhToday).toContain('星期')
    expect(enToday).toContain('December 27, 2026')
    expect(enToday).toContain('Sunday')

    const dtfSpy = vi.spyOn(Intl, 'DateTimeFormat').mockImplementation(() => {
      throw new RangeError('unsupported')
    })
    try {
      expect(formatTodayDate('zh', new Date('2026-12-27T08:00:00Z'))).toBe('2026-12-27')
    } finally {
      dtfSpy.mockRestore()
    }
  })

  it('回环 IP、角色徽章、非法时区回退、租户视角切分与 HTTP 方法边界', () => {
    expect(normalizeIpLabel(null)).toBe('')
    expect(normalizeIpLabel('   ')).toBe('')
    expect(normalizeIpLabel('LOCALHOST')).toBe('本机')
    expect(normalizeIpLabel(' 0000:0000:0000:0000:0000:0000:0000:0001 ')).toBe('本机')
    expect(normalizeIpLabel('::ffff:127.0.0.1')).toBe('本机')

    expect(shouldShowRoleBadge(' Admin ', ' admin ')).toBe(false)
    expect(shouldShowRoleBadge('', 'Admin')).toBe(true)
    expect(shouldShowRoleBadge('Admin', '')).toBe(false)
    expect(shouldShowRoleBadge(null as any, null as any)).toBe(false)

    // 非法 timeZone 走本地 YYYY-MM-DD 兜底
    expect(
      workbenchSummary(
        {
          charts: { activity7d: [null as any, { date: '2026-01-05', loginCount: 2 }] }
        },
        new Date(2026, 0, 5, 12, 0, 0),
        'Invalid/Zone'
      )
    ).toMatchObject({ todayLoginCount: 2, todayOperCount: null })

    const info = { tenantId: ' 000000 ', tenantName: '平台', tenantViewAll: true }
    expect(resolveTenantView(info, { currentTenantId: ' 000000 ' })).toEqual({
      tenantId: '000000',
      tenantName: '平台',
      tenantViewAll: true
    })
    expect(resolveTenantView(info, { currentTenantName: ' 平台 ' })).toEqual({
      tenantId: ' 000000 ',
      tenantName: '平台',
      tenantViewAll: true
    })
    expect(resolveTenantView(info, { currentTenantName: ' 其他租户 ' })).toEqual({
      tenantId: null,
      tenantName: '其他租户',
      tenantViewAll: false
    })
    expect(formatTenantBadge({}, { platformTenant: '平台', allTenants: '全部' })).toBe('—')

    const now = new Date('2026-12-27T14:00:00')
    expect(
      formatLastLoginMeta(
        { loginTime: '2026-12-27T09:15:00', loginLocation: ' 未知 ', ip: '127.0.0.1' },
        '上次登录',
        undefined,
        now
      )
    ).toBe('上次登录 · 12-27 09:15 · 本机')
    expect(
      formatLastLoginMeta(
        { loginTime: '2026-12-27T09:15:00', loginLocation: ' ', ip: '' },
        '上次登录',
        '本机',
        now
      )
    ).toBe('上次登录 · 12-27 09:15')

    expect(getHttpMethodTone('  get  ')).toBe('get')
    expect(getHttpMethodTone(null)).toBe('other')
  })
})
