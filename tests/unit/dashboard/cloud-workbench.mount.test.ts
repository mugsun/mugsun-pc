import { afterEach, expect, it, vi } from 'vitest'
import * as vue from 'vue'
import { asyncRoutes } from '@/router/routes/asyncRoutes'
import { createI18n } from 'vue-i18n'
import ElementPlus from 'element-plus'
import zh from '@/locales/langs/zh.json'
import en from '@/locales/langs/en.json'
import ArtTenantBadge from '@/components/core/layouts/art-header-bar/widget/ArtTenantBadge.vue'
import Workbench from '@/views/dashboard/console/index.vue'

const state = vi.hoisted(() => ({
  info: { roles: ['R_SUPER'], gisEnabled: true, trackEnabled: true },
  fetch: vi.fn()
}))
vi.mock('@/store/modules/user', () => ({
  useUserStore: () => ({ info: state.info, getUserInfo: state.info })
}))
vi.mock('@/store/modules/setting', () => ({ useSettingStore: () => ({}) }))
vi.mock('@/plugins/echarts', () => ({
  echarts: { init: () => ({ setOption: vi.fn(), dispose: vi.fn(), resize: vi.fn() }) }
}))
vi.mock('@/views/dashboard/console/ChangelogCard.vue', () => ({ default: () => null }))
vi.mock('@/api/workbench', () => ({
  fetchWorkbenchOverview: state.fetch,
  fetchWorkbenchShortcuts: async () => null,
  saveWorkbenchShortcuts: vi.fn()
}))
vi.mock('@/api/system-manage', () => ({
  fetchFlowMyTodo: async () => [],
  fetchMyNoticePage: async () => ({ records: [] }),
  fetchTenantList: async () => []
}))

afterEach(() => {
  vi.unstubAllGlobals()
  document.body.replaceChildren()
})

it.each(['zh', 'en'] as const)(
  'Cloud 缺字段时顶栏和工作台一致，零值仍显示（%s）',
  async (locale) => {
    // Vitest 不加载 Vite 的自动导入插件。
    for (const key of [
      'ref',
      'computed',
      'reactive',
      'watch',
      'nextTick',
      'onMounted',
      'onActivated',
      'onDeactivated',
      'onUnmounted'
    ] as const)
      vi.stubGlobal(key, vue[key])
    vi.stubGlobal('storeToRefs', () => ({ isDark: vue.ref(locale === 'en') }))
    vi.stubGlobal('useRouter', () => ({ resolve: () => ({ matched: [] }) }))
    state.fetch.mockResolvedValue({
      roleCount: 0,
      noticeUnread: 0,
      todayLoginCount: 0,
      charts: {
        userStatus: [
          { key: 'enabled', value: 3 },
          { key: 'disabled', value: null }
        ],
        activity7d: [{ date: '2000-01-01', operCount: 4 }]
      }
    })
    const app = vue.createApp(() => [vue.h(ArtTenantBadge), vue.h(Workbench)])
    app.use(createI18n({ legacy: false, locale, messages: { zh, en } }))
    app.use(ElementPlus)
    app.component('ArtSvgIcon', () => null)
    const root = document.body.appendChild(document.createElement('div'))
    const text = (selector: string) => root.querySelector(selector)?.textContent?.trim()
    try {
      app.mount(root)
      await Promise.resolve()
      await vue.nextTick()
      const labels = { zh, en }[locale].pages.dashboard.console
      const moduleLabels = Array.from(root.querySelectorAll('.module-pill'), (node) =>
        node.textContent?.trim()
      )
      expect(moduleLabels.includes(labels.moduleGis)).toBe(
        asyncRoutes.some((r) => r.path === '/gis')
      )
      expect(moduleLabels.includes(labels.moduleTrack)).toBe(
        asyncRoutes.some((r) => r.path === '/track')
      )
      expect(text('[data-testid="header-tenant-badge"]')).toBe(labels.tenantUnknown)
      expect(text('[data-test="hero-tenant-badge"]')).toBe(labels.tenantUnknown)
      expect(text('[data-test="kpi-tile-user"] .stat-count')).toBe('—')
      expect(text('[data-test="kpi-tile-role"] .stat-count')).toBe('0')
      expect(text('[data-test="kpi-tile-todo"] .stat-count')).toBe('—')
      expect(text('[data-test="kpi-tile-todo"]')).not.toContain(labels.kpiTodoCalm)
      expect(root.querySelector('.unread-pill')).toBeNull()
      expect(
        Array.from(root.querySelectorAll('.trend-metric__val'), (node) => node.textContent)
      ).toEqual(['—', '0'])
      expect(root.querySelector('.stat-progress')).toBeNull()
      expect(text('[data-test="kpi-tile-user"]')).not.toContain('100%')
      expect(root.querySelector<HTMLElement>('.donut-split')?.style.display).toBe('none')
    } finally {
      app.unmount()
    }
  }
)

it.each(['zh', 'en'] as const)(
  '正数未读角标可见，且 logAvailable=false 显式呈现日志服务降级态（%s）',
  async (locale) => {
    for (const key of [
      'ref',
      'computed',
      'reactive',
      'watch',
      'nextTick',
      'onMounted',
      'onActivated',
      'onDeactivated',
      'onUnmounted'
    ] as const)
      vi.stubGlobal(key, vue[key])
    vi.stubGlobal('storeToRefs', () => ({ isDark: vue.ref(false) }))
    vi.stubGlobal('useRouter', () => ({ resolve: () => ({ matched: [] }) }))
    state.fetch.mockResolvedValue({
      roleCount: 2,
      noticeUnread: 3,
      logAvailable: false,
      todayLoginCount: 0,
      todayOperCount: 0,
      charts: { activity7d: [] },
      myRecentOps: []
    })
    const app = vue.createApp(() => [vue.h(Workbench)])
    app.use(createI18n({ legacy: false, locale, messages: { zh, en } }))
    app.use(ElementPlus)
    app.component('ArtSvgIcon', () => null)
    const root = document.body.appendChild(document.createElement('div'))
    const text = (selector: string) => root.querySelector(selector)?.textContent?.trim()
    try {
      app.mount(root)
      await Promise.resolve()
      await vue.nextTick()
      const labels = { zh, en }[locale].pages.dashboard.console
      expect(text('.unread-pill')).toBe('3')
      expect(root.querySelector('.trend-summary')).toBeNull()
      expect(text('[data-test="activity-empty-state"]')).toContain(labels.logServiceUnavailable)
      expect(text('[data-test="queue-tab-ops"] .seg-count')).toBe('—')
      expect(text('[data-test="kpi-tile-role"] .stat-sub')).toBe(labels.kpiRolePerm)

      root.querySelector<HTMLButtonElement>('[data-test="queue-tab-ops"]')?.click()
      await vue.nextTick()
      expect(text('[data-test="recent-ops-empty-state"]')).toContain(labels.logServiceUnavailable)
    } finally {
      app.unmount()
    }
  }
)
