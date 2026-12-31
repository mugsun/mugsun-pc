import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import * as vue from 'vue'
import { createPinia, disposePinia, setActivePinia } from 'pinia'
import { createRouter, createMemoryHistory } from 'vue-router'
import { createI18n } from 'vue-i18n'
import ElementPlus, { ElMessageBox } from 'element-plus'
import { AxiosError, type InternalAxiosRequestConfig } from 'axios'
import en from '@/locales/langs/en.json'
import zh from '@/locales/langs/zh.json'
import http from '@/utils/http'
import { advanceSessionEpoch } from '@/utils/sessionEpoch'
import { useWorktabStore } from '@/store/modules/worktab'
import { useFormDirtyGuard } from '@/hooks/core/useFormDirtyGuard'
import { useMessageStore } from '@/store/modules/message'
import { fetchMsgRecent } from '@/api/message'
import { newNode, toTree, validateTree } from '@/views/system/flow-graph/graph-model'
import ConsolePage from '@/views/dashboard/console/index.vue'
import Monitor from '@/views/system/monitor/index.vue'
import Job from '@/views/system/job/index.vue'
import Gen from '@/views/system/gen/index.vue'
import Report from '@/views/system/report/index.vue'

const mock = vi.hoisted(() => ({
  user: { info: {}, accessToken: 't1', refreshToken: 'r1', setToken: vi.fn(), logOut: vi.fn() },
  dispatch: vi.fn(),
  refresh: vi.fn(),
  error: vi.fn(),
  chart: vi.fn(() => ({ setOption: vi.fn(), resize: vi.fn(), dispose: vi.fn() })),
  api: {
    fetchFlowMyTodo: vi.fn(),
    fetchMyNoticePage: vi.fn(),
    fetchWorkbenchOverview: vi.fn(),
    fetchWorkbenchShortcuts: vi.fn(),
    saveWorkbenchShortcuts: vi.fn(),
    fetchActuatorMetric: vi.fn(),
    fetchJobServerOptions: vi.fn(),
    fetchJobProcessors: vi.fn(),
    fetchJobList: vi.fn(),
    fetchRunJob: vi.fn(),
    fetchDeleteJob: vi.fn(),
    fetchDisableJob: vi.fn(),
    fetchEnableJob: vi.fn(),
    fetchJobInstances: vi.fn(),
    fetchSaveJob: vi.fn(),
    fetchGenDatasource: vi.fn(),
    fetchGenDatasourceOptions: vi.fn(),
    fetchEnabledGenScheme: vi.fn(),
    fetchGenTables: vi.fn(),
    fetchGenList: vi.fn(),
    fetchGenMeta: vi.fn(),
    fetchSaveGenMeta: vi.fn(),
    fetchGenPreviewMeta: vi.fn(),
    downloadGenZip: vi.fn(),
    fetchReportList: vi.fn(),
    fetchSaveReport: vi.fn(),
    fetchReportDatasets: vi.fn(),
    fetchReportPreviewDataset: vi.fn()
  }
}))
vi.mock('@/api/system-manage', () => mock.api)
vi.mock('@/api/workbench', () => mock.api)
vi.mock('@/store/modules/user', () => ({ useUserStore: () => mock.user }))
vi.mock('@/store/modules/setting', () => ({ useSettingStore: () => ({ isDark: vue.ref(false) }) }))
vi.mock('@/router/modules/availability', () => ({ availableModules: () => ({}) }))
vi.mock('@/utils/router', () => ({ formatMenuTitle: (s: string) => s }))
vi.mock('@/utils/permission', () => ({ hasPerm: () => true }))
vi.mock('@/plugins/echarts', () => ({ echarts: { init: mock.chart } }))
vi.mock('@/views/dashboard/console/ChangelogCard.vue', () => ({ default: () => null }))
vi.mock('@/components/core/forms/art-button-more/index.vue', () => ({ default: () => null }))
vi.mock('@/hooks/core/useCommon', () => ({
  useCommon: () => ({ refresh: mock.refresh, homePath: { value: '/a' } })
}))
vi.mock('@/router', () => ({
  get router() {
    return router
  }
}))
vi.mock('@/locales', () => ({
  default: { global: { locale: 'en', te: () => false } },
  $t: (key: string, params?: Record<string, unknown>) =>
    [key, ...Object.values(params ?? {})].join(' ')
}))
vi.mock('axios', async (importOriginal) => {
  const actual = await importOriginal<typeof import('axios')>()
  const create = actual.default.create.bind(actual.default)
  return {
    ...actual,
    default: Object.assign(actual.default, {
      create: (options: Parameters<typeof create>[0]) =>
        create({ ...options, adapter: mock.dispatch })
    })
  }
})

const api = mock.api
let pinia: ReturnType<typeof createPinia>
let router: ReturnType<typeof createRouter>
let app: vue.App | undefined
const active = vue.ref(true)
const flush = async () => {
  await new Promise<void>((resolve) => setTimeout(resolve, 0))
  await vue.nextTick()
}

function mount<T>(component: vue.Component, locale: 'en' | 'zh' = 'en'): T {
  const root = document.body.appendChild(document.createElement('div'))
  const view = vue.shallowRef<vue.ComponentPublicInstance>()
  app = vue.createApp(() =>
    vue.h(vue.KeepAlive, () => (active.value ? vue.h(component, { ref: view }) : null))
  )
  app
    .use(pinia)
    .use(ElementPlus)
    .use(createI18n({ legacy: false, locale, messages: { en, zh } }))
  app.directive('perm', () => {})
  app.directive('ripple', () => {})
  app.component('ArtSvgIcon', () => null)
  app.mount(root)
  return (view.value?.$ as unknown as { setupState: T }).setupState
}

beforeEach(() => {
  advanceSessionEpoch()
  pinia = createPinia()
  setActivePinia(pinia)
  router = createRouter({
    history: createMemoryHistory(),
    routes: ['a', 'b', 'c'].map((name) => ({ name, path: '/' + name, component: {} }))
  })
  active.value = true
  Object.assign(mock.user, { accessToken: 't1', refreshToken: 'r1' })
  mock.dispatch.mockReset()
  for (const fn of Object.values(api)) fn.mockReset()
  vi.stubGlobal('ElMessage', { error: mock.error, success: vi.fn() })
  vi.stubGlobal(
    'ResizeObserver',
    class {
      observe() {}
      unobserve() {}
      disconnect() {}
    }
  )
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
  api.fetchFlowMyTodo.mockResolvedValue([])
  api.fetchMyNoticePage.mockResolvedValue({ records: [] })
  api.fetchWorkbenchOverview.mockResolvedValue({})
  api.fetchWorkbenchShortcuts.mockResolvedValue(null)
  api.fetchJobServerOptions.mockResolvedValue([{ id: 'a' }, { id: 'b' }])
  api.fetchJobProcessors.mockResolvedValue([])
  api.fetchReportList.mockResolvedValue([])
  api.fetchReportDatasets.mockResolvedValue([])
})

afterEach(() => {
  app?.unmount()
  app = undefined
  disposePinia(pinia)
  advanceSessionEpoch()
  vi.useRealTimers()
  vi.unstubAllGlobals()
  document.body.replaceChildren()
})

function response(config: InternalAxiosRequestConfig, data: unknown, code = 200) {
  return { status: 200, statusText: 'OK', data: { code, data }, headers: {}, config }
}

describe('P1-01 续期', () => {
  beforeEach(() => {
    vi.useFakeTimers()
    vi.spyOn(console, 'error').mockImplementation(() => {})
  })
  it.each(['ERR_NETWORK', 'ETIMEDOUT', 503, 500])(
    '并发临时故障 %s 保留会话，下一次操作可恢复',
    async (reason) => {
      let renewals = 0
      let writes = 0
      mock.dispatch.mockImplementation(async (config: InternalAxiosRequestConfig) => {
        if (config.url !== '/api/auth/refresh') {
          if (config.method === 'post') writes++
          return response(config, 'ok', renewals > 1 ? 200 : 401)
        }
        if (++renewals > 1) return response(config, { token: 't2', refreshToken: 'r2' })
        if (typeof reason === 'string') throw new AxiosError('offline', reason, config)
        throw new AxiosError('failed', 'ERR_BAD_RESPONSE', config, undefined, {
          ...response(config, null),
          status: reason
        })
      })
      const results = await Promise.allSettled([
        http.get({ url: '/a' }),
        http.post({ url: '/b', data: {} })
      ])
      expect(results.map((r) => r.status)).toEqual(['rejected', 'rejected'])
      expect(renewals).toBe(1)
      expect(writes).toBe(1)
      expect(mock.error).toHaveBeenCalledTimes(1)
      await vi.advanceTimersByTimeAsync(3500)
      expect(mock.user.logOut).not.toHaveBeenCalled()
      await expect(http.get({ url: '/a' })).resolves.toBe('ok')
      expect(mock.user.setToken).toHaveBeenCalledWith('t2', 'r2')
    }
  )

  it.each([500, 200])('续期信封 %i 缺少有效凭据不视为会话失效', async (code) => {
    mock.dispatch.mockImplementation(async (config: InternalAxiosRequestConfig) =>
      response(config, null, config.url === '/api/auth/refresh' ? code : 401)
    )
    await expect(http.get({ url: '/a' })).rejects.toMatchObject({ code: code === 500 ? 500 : 503 })
    await vi.advanceTimersByTimeAsync(600)
    expect(mock.user.setToken).not.toHaveBeenCalled()
    expect(mock.user.logOut).not.toHaveBeenCalled()
  })

  it('旧续期的 401 不能让同会话已轮换的凭据退出', async () => {
    mock.dispatch.mockImplementation(async (config: InternalAxiosRequestConfig) => {
      if (config.url !== '/api/auth/refresh') return response(config, null, 401)
      mock.user.refreshToken = 'r2'
      throw new AxiosError('failed', 'ERR_BAD_REQUEST', config, undefined, {
        ...response(config, null),
        status: 401
      })
    })
    await expect(http.get({ url: '/a' })).rejects.toMatchObject({ canceled: true })
    await vi.advanceTimersByTimeAsync(600)
    expect(mock.user.logOut).not.toHaveBeenCalled()
    expect(mock.error).not.toHaveBeenCalled()
  })

  it.each(['http', 'envelope'])('明确 403 (%s) 仅退出一次', async (kind) => {
    mock.dispatch.mockImplementation(async (config: InternalAxiosRequestConfig) => {
      if (config.url !== '/api/auth/refresh') return response(config, null, 401)
      if (kind === 'envelope') return response(config, null, 403)
      throw new AxiosError('failed', 'ERR_BAD_REQUEST', config, undefined, {
        ...response(config, null),
        status: 403
      })
    })
    await Promise.allSettled([http.get({ url: '/a' }), http.get({ url: '/b' })])
    await vi.advanceTimersByTimeAsync(600)
    expect(mock.user.logOut).toHaveBeenCalledTimes(1)
  })
})

async function openTabs() {
  const store = useWorktabStore()
  for (const name of ['a', 'b', 'c']) {
    store.openTab({
      name,
      title: name.toUpperCase(),
      path: '/' + name,
      keepAlive: true,
      query: { q: ['1', '2'], page: '3' }
    })
  }
  await router.push('/c')
  // 与实际 beforeEach 相同，在最终确认前请求打开目的页签。
  router.beforeEach((to) => {
    const tab = store.getTab(to.path)
    if (tab) store.openTab({ ...tab, query: to.query })
  })
  return store
}

describe('P1-03 页签事务', () => {
  it('延迟守卫取消批量关闭时，路由、页签、缓存均不变，期间不能并发提交', async () => {
    const store = await openTabs()
    const guard = Promise.withResolvers<boolean>()
    const started = Promise.withResolvers<void>()
    router.beforeResolve(() => {
      started.resolve()
      return guard.promise
    })
    const before = store.getStateSnapshot()
    const closing = store.removeOthers('/a')
    await started.promise
    expect(store.getStateSnapshot()).toEqual(before)
    expect(await store.removeTab('/b')).toBe(false)
    guard.resolve(false)
    expect(await closing).toBe(false)
    expect(router.currentRoute.value.path).toBe('/c')
    expect(store.getStateSnapshot()).toEqual(before)
  })
  it('普通切换和全部关闭共用导航结果，固定页签保持打开', async () => {
    const store = await openTabs()
    store.toggleFixedTab('/a')
    const cancel = router.beforeEach(() => false)
    expect(await store.navigateTab(store.getTab('/b')!)).toBe(false)
    expect(await store.removeAll()).toBe(false)
    expect(store.current.path).toBe('/c')
    expect(store.keepAliveExclude).toEqual([])
    cancel()
    expect(await store.navigateTab(store.getTab('/b')!)).toBe(true)
    expect(router.currentRoute.value.query.page).toBe('3')
    expect(await store.removeAll()).toBe(true)
    expect(store.opened.map((tab) => tab.path)).toEqual(['/a'])
    expect(router.currentRoute.value.path).toBe('/a')
    expect(store.keepAliveExclude).toEqual(['b', 'c'])
  })
  it('关闭当前页恢复相邻页完整 query，关闭后台页不改变焦点', async () => {
    const store = await openTabs()
    expect(await store.removeTab('/c')).toBe(true)
    expect(router.currentRoute.value.query).toEqual({ q: ['1', '2'], page: '3' })
    expect(store.current.path).toBe('/b')
    expect(await store.removeLeft('/b')).toBe(true)
    expect(store.current.path).toBe(router.currentRoute.value.path)
    expect(store.keepAliveExclude).toEqual(['c', 'a'])
  })
  it('脏表单取消阻止关闭和刷新，确认批量操作只询问一次', async () => {
    const store = await openTabs()
    const scope = vue.effectScope()
    const title = vue.ref('')
    scope.run(() => useFormDirtyGuard(title))
    title.value = 'draft'
    const confirm = vi.spyOn(ElMessageBox, 'confirm').mockRejectedValue('cancel')
    try {
      expect(await store.removeRight('/a')).toBe(false)
      expect(await store.refreshTab('/c')).toBe(false)
      expect(mock.refresh).not.toHaveBeenCalled()
      expect(store.opened).toHaveLength(3)
      confirm.mockClear().mockResolvedValue('confirm')
      expect(await store.removeOthers('/a')).toBe(true)
      expect(confirm).toHaveBeenCalledTimes(1)
      expect(confirm.mock.calls[0][0]).toContain('B, C')
      expect(store.opened.map((tab) => tab.name)).toEqual(['a'])
      expect(await store.refreshTab('/a')).toBe(true)
      expect(mock.refresh).toHaveBeenCalledTimes(1)
    } finally {
      scope.stop()
    }
  })
})

describe('P1-09 消息', () => {
  beforeEach(() => {
    vi.spyOn(console, 'error').mockImplementation(() => {})
  })
  it('推送和已读先后刷新，晚到的旧列表及重置前计数均不能回填', async () => {
    const store = useMessageStore()
    const listRequest = Promise.withResolvers<unknown[]>()
    const countRequest = Promise.withResolvers<number>()
    const started = Promise.withResolvers<void>()
    mock.dispatch
      .mockImplementationOnce(async (config: InternalAxiosRequestConfig) => {
        started.resolve()
        return response(config, await listRequest.promise)
      })
      .mockImplementation(async (config: InternalAxiosRequestConfig) =>
        response(
          config,
          config.url?.endsWith('/recent')
            ? [{ messageId: 2, isRead: 1 }]
            : await countRequest.promise
        )
      )
    const first = fetchMsgRecent()
    await started.promise
    const current = await fetchMsgRecent()
    listRequest.resolve([{ messageId: 1, isRead: 0 }])
    expect(await first).toBe(current)
    expect(current).toEqual([{ messageId: 2, isRead: 1 }])
    const pending = store.refreshUnread()
    store.reset()
    countRequest.resolve(3)
    await pending
    expect(store.unreadCount).toBe(0)
    expect(store.recentMessages).toEqual([])
    expect(store.unreadStale).toBe(true)
  })
  it.each([false, true])('重置前的请求不能得到新会话的消息数组（切换会话：%s）', async (change) => {
    const store = useMessageStore()
    const original = store.recentMessages
    const started = Promise.withResolvers<void>()
    const late = Promise.withResolvers<unknown[]>()
    mock.dispatch
      .mockImplementationOnce(async (config: InternalAxiosRequestConfig) => {
        started.resolve()
        return response(config, await late.promise)
      })
      .mockImplementationOnce(async (config: InternalAxiosRequestConfig) =>
        response(config, [{ messageId: 2, isRead: 0 }])
      )
    const pending = fetchMsgRecent()
    await started.promise
    store.reset()
    if (change) advanceSessionEpoch()
    const current = await fetchMsgRecent()
    late.resolve([{ messageId: 1, isRead: 0 }])
    const old = await pending
    expect(old).toBe(original)
    expect(old).not.toBe(current)
    expect(old).toEqual([])
    expect(current).toBe(store.recentMessages)
    expect(current).toEqual([{ messageId: 2, isRead: 0 }])
    expect(store.recentError).toBe(false)
  })

  it('保留可信角标，最近消息原地同步已读，旧轮询不能覆盖推送', async () => {
    const store = useMessageStore()
    let count = 7
    const slow = Promise.withResolvers<number>()
    const started = Promise.withResolvers<void>()
    let delayed = false
    mock.dispatch.mockImplementation(async (config: InternalAxiosRequestConfig) => {
      if (config.url?.endsWith('/recent'))
        return response(config, [{ id: 'm', isRead: count ? 0 : 1 }])
      if (delayed) {
        delayed = false
        started.resolve()
        return response(config, await slow.promise)
      }
      return response(config, count, count < 0 ? 500 : 200)
    })
    const list = await fetchMsgRecent(8)
    await store.refreshUnread()
    const updated = store.lastUpdatedAt
    expect(store.unreadCount).toBe(7)
    count = -1
    await store.refreshUnread()
    expect(store).toMatchObject({
      unreadCount: 7,
      unreadError: true,
      unreadStale: true,
      lastUpdatedAt: updated
    })
    delayed = true
    const pending = store.refreshUnread()
    await started.promise
    count = 0
    await store.refreshUnread()
    slow.resolve(8)
    await pending
    expect(store).toMatchObject({
      unreadCount: 0,
      unreadError: false,
      unreadStale: false,
      unreadLoading: false
    })
    expect(list[0].isRead).toBe(1)
    store.reset()
    expect(list).toHaveLength(0)
    expect(store.lastUpdatedAt).toBeNull()
  })
})

const reactivate = async () => {
  active.value = false
  await vue.nextTick()
  active.value = true
  await flush()
}

describe('CR1-12 / CR1-13 工作台快捷入口', () => {
  const setup = async (locale: 'en' | 'zh' = 'en') => {
    vi.stubGlobal('useRouter', () => ({
      resolve: (path: string) => ({ matched: [{ name: path }] })
    }))
    const page = mount<{
      shortcuts: Array<{ path: string }>
      selectedPaths: string[]
      editorVisible: boolean
      saving: boolean
      openShortcutEditor: () => void
      saveShortcuts: () => Promise<void>
      loadShortcuts: () => Promise<void>
    }>(ConsolePage, locale)
    await flush()
    return page
  }
  const edit = () =>
    document.querySelector<HTMLButtonElement>(
      '[data-test="console-shortcuts-card"] [data-gate-action="edit"]'
    )!

  it.each(['zh', 'en'] as const)('加载、失败与重试后的空配置都有对应反馈（%s）', async (lang) => {
    const loading = Promise.withResolvers<string>()
    api.fetchWorkbenchShortcuts.mockReturnValueOnce(loading.promise).mockResolvedValueOnce('[]')
    const page = await setup(lang)
    const labels = lang === 'zh' ? zh : en
    const card = document.querySelector('[data-test="console-shortcuts-card"]')!
    expect(edit().disabled).toBe(true)
    expect(card.querySelector('.el-loading-mask')).not.toBeNull()
    loading.reject(new Error('500'))
    await flush()
    const retry = card.querySelector<HTMLButtonElement>('[data-test="shortcuts-retry"]')!
    expect(retry.textContent?.trim()).toBe(labels.common.session.retry)
    expect(edit().textContent?.trim()).toBe(labels.pages.dashboard.console.edit)
    expect(document.body.textContent).toContain(labels.pages.dashboard.console.partialFailure)
    retry.focus()
    expect(document.activeElement).toBe(retry)
    retry.click()
    await flush()
    expect(edit().disabled).toBe(false)
    expect(card.querySelector('[data-test="shortcuts-retry"]')).toBeNull()
    expect(card.textContent).toContain(labels.pages.dashboard.console.shortcutsEmpty)
    expect(page.shortcuts).toEqual([])
  })

  it.each(['cancel', 'deactivate'])('旧保存迟到不关闭新编辑器或释放新锁（%s）', async (mode) => {
    const first = Promise.withResolvers<void>()
    const second = Promise.withResolvers<void>()
    api.saveWorkbenchShortcuts
      .mockReturnValueOnce(first.promise)
      .mockReturnValueOnce(second.promise)
    const page = await setup()
    page.openShortcutEditor()
    page.selectedPaths = ['/system/role']
    const old = page.saveShortcuts()
    expect(page.saving).toBe(true)
    if (mode === 'cancel') page.editorVisible = false
    else await reactivate()
    expect(page.saving).toBe(false)
    page.openShortcutEditor()
    page.selectedPaths = ['/system/menu']
    const fresh = mode === 'deactivate' ? page.saveShortcuts() : undefined
    first.resolve()
    await old
    expect(page.editorVisible).toBe(true)
    expect(page.selectedPaths).toEqual(['/system/menu'])
    expect(page.saving).toBe(mode === 'deactivate')
    const pending = fresh ?? page.saveShortcuts()
    await page.saveShortcuts()
    expect(api.saveWorkbenchShortcuts.mock.calls.map(([json]) => JSON.parse(json))).toMatchObject([
      [{ path: '/system/role' }],
      [{ path: '/system/menu' }]
    ])
    second.resolve()
    await pending
    expect(page.shortcuts).toMatchObject([{ path: '/system/menu' }])
    expect(page.editorVisible).toBe(false)
    expect(page.saving).toBe(false)
  })

  it.each(['offline', 'malformed'])(
    '首次读取失败禁止覆盖，单卡重试后才能编辑（%s）',
    async (failure) => {
      if (failure === 'offline')
        api.fetchWorkbenchShortcuts.mockRejectedValueOnce(new Error('offline'))
      else api.fetchWorkbenchShortcuts.mockResolvedValueOnce('[{}]')
      api.fetchWorkbenchShortcuts.mockResolvedValueOnce('[{"path":"/system/report"}]')
      const page = await setup()
      expect(page.shortcuts.length).toBeGreaterThan(1)
      expect(edit().disabled).toBe(true)
      edit().click()
      page.openShortcutEditor()
      expect(page.editorVisible).toBe(false)
      page.editorVisible = true
      page.selectedPaths = ['/system/user']
      await page.saveShortcuts()
      expect(api.saveWorkbenchShortcuts).not.toHaveBeenCalled()
      page.editorVisible = false
      document.querySelector<HTMLButtonElement>('[data-test="shortcuts-retry"]')!.click()
      await flush()
      expect(api.fetchWorkbenchShortcuts).toHaveBeenCalledTimes(2)
      expect(api.fetchWorkbenchOverview).toHaveBeenCalledTimes(1)
      expect(edit().disabled).toBe(false)
      edit().click()
      expect(page.selectedPaths).toEqual(['/system/report'])
      page.selectedPaths = ['/system/dept']
      await page.saveShortcuts()
      expect(api.saveWorkbenchShortcuts).toHaveBeenCalledTimes(1)
      expect(page.shortcuts).toMatchObject([{ path: '/system/dept' }])
    }
  )

  it.each([null, '[]', '[{"path":"/system/job"}]'])(
    '成功取得 %s 后刷新失败保留可信配置',
    async (json) => {
      api.fetchWorkbenchShortcuts
        .mockResolvedValueOnce(json)
        .mockRejectedValueOnce(new Error('500'))
      const page = await setup()
      const paths = page.shortcuts.map(({ path }) => path)
      if (json === null) expect(paths).toContain('/system/user')
      else expect(paths).toEqual(json === '[]' ? [] : ['/system/job'])
      await page.loadShortcuts()
      page.openShortcutEditor()
      expect(page.editorVisible).toBe(true)
      expect(page.selectedPaths).toEqual(paths)
      await page.saveShortcuts()
      expect(api.saveWorkbenchShortcuts).toHaveBeenCalledTimes(1)
    }
  )
})

describe('P1-05 / P1-06 工作台', () => {
  it('失败不显示零值、不自动切走，每张卡可以独立重试', async () => {
    api.fetchFlowMyTodo.mockRejectedValueOnce(new Error('offline'))
    api.fetchMyNoticePage.mockRejectedValueOnce(new Error('500'))
    api.fetchWorkbenchOverview.mockResolvedValue({ todoCount: 0, myRecentOps: [{ title: 'op' }] })
    mount(ConsolePage)
    await flush()
    const labels = en.pages.dashboard.console
    const text = () => document.body.textContent ?? ''
    expect(text()).toContain(labels.todoFailed)
    expect(text()).toContain(labels.noticeFailed)
    expect(text()).not.toContain(labels.noTodo)
    expect(text()).not.toContain(labels.noNotice)
    expect(document.querySelector('[data-test="queue-tab-todo"] .seg-count')?.textContent).toBe('—')
    api.fetchFlowMyTodo.mockResolvedValue([{ taskId: 'x', flowName: 'Pending', nodeName: 'First' }])
    document.querySelector<HTMLButtonElement>('[data-test="todo-error"] button')!.click()
    await flush()
    expect(text()).toContain('Pending')
    expect(text()).toContain(labels.noticeFailed)
    expect(api.fetchMyNoticePage).toHaveBeenCalledTimes(1)
    document.querySelector<HTMLButtonElement>('[data-test="notice-error"] button')!.click()
    await flush()
    expect(text()).toContain(labels.noNotice)
    expect(text()).not.toContain(labels.noticeFailed)
  })

  it('首次激活和未过期返回不重复加载，过期静默刷新保留内容，迟到结果不回填', async () => {
    const now = vi.spyOn(Date, 'now').mockReturnValue(1000)
    api.fetchFlowMyTodo.mockResolvedValueOnce([{ taskId: 1, flowName: 'old task' }])
    api.fetchMyNoticePage.mockResolvedValueOnce({ records: [{ id: 1, title: 'old notice' }] })
    const page = mount<{ todoLoading: boolean; noticeLoading: boolean }>(ConsolePage)
    await flush()
    await reactivate()
    expect(api.fetchFlowMyTodo).toHaveBeenCalledTimes(1)
    const deferred = Promise.withResolvers<unknown[]>()
    api.fetchFlowMyTodo.mockReturnValueOnce(deferred.promise)
    api.fetchMyNoticePage.mockRejectedValueOnce(new Error('oops'))
    now.mockReturnValue(31_000)
    await reactivate()
    for (const fn of [
      api.fetchWorkbenchOverview,
      api.fetchWorkbenchShortcuts,
      api.fetchFlowMyTodo,
      api.fetchMyNoticePage
    ])
      expect(fn).toHaveBeenCalledTimes(2)
    expect(page.todoLoading).toBe(false)
    expect(page.noticeLoading).toBe(false)
    expect(document.body.textContent).toContain('old task')
    expect(document.body.textContent).toContain('old notice')
    expect(document.body.textContent).toContain(en.pages.dashboard.console.noticeFailed)
    api.fetchFlowMyTodo.mockResolvedValueOnce([{ taskId: 2, flowName: 'fresh task' }])
    await reactivate()
    deferred.resolve([])
    await flush()
    expect(document.body.textContent).toContain('fresh task')
    expect(api.fetchWorkbenchOverview).toHaveBeenCalledTimes(2)
  })
})

it('P5-P1-06 监控缺项、权限、负值和请求失败不显示为零，零 CPU 仍可展示', async () => {
  const metric = (value: number) => ({ measurements: [{ value }] })
  api.fetchActuatorMetric
    .mockRejectedValueOnce({ code: 403 })
    .mockResolvedValueOnce(metric(0))
    .mockRejectedValueOnce({ code: 500 })
    .mockResolvedValueOnce(metric(1024))
    .mockResolvedValueOnce({ measurements: [] })
    .mockResolvedValueOnce(metric(-1))
    .mockResolvedValueOnce({ measurements: [{ statistic: 'COUNT', value: 0 }] })
  const vm = mount<{
    cards: Array<{ state: string; value: string; sub: string; percent?: number }>
    loadAll: () => Promise<void>
  }>(Monitor)
  await flush()
  expect(vm.cards.map((c) => c.state)).toEqual(['failed', 'ok', 'missing', 'unavailable', 'ok'])
  expect(vm.cards[0].percent).toBeUndefined()
  expect(vm.cards[1]).toMatchObject({ value: '0.0%', percent: 0 })
  expect(vm.cards[1].sub).toContain(en.pages.system.monitor.forbidden)
  expect(vm.cards[4].value).toBe('0')
  expect(vm.cards[4].sub).toContain(en.pages.system.monitor.missing)
  api.fetchActuatorMetric.mockRejectedValue({ code: 500 })
  await vm.loadAll()
  await vue.nextTick()
  expect(document.body.textContent).toContain(en.pages.system.monitor.loadFailed)
  expect(vm.cards.every((c) => c.state === 'failed')).toBe(true)
})

interface Row {
  id: number
  status: number
  jobName: string
  processorInfo: string
}
const job = (name: string): Row => ({ id: 1, status: 1, jobName: name, processorInfo: 'p' })
interface Jobs {
  tableData: Row[]
  loading: boolean
  serverId: string
  loadError: string
  dialogVisible: boolean
  logsVisible: boolean
  run: (row: Row) => Promise<void>
  showDialog: (row: Row) => void
  changeJob: (row: Row, action: string) => Promise<void>
  showLogs: (row: Row) => Promise<void>
  form: { id: number }
  submit: () => Promise<void>
  loadData: () => Promise<void>
}

describe('P5-P1-09 任务', () => {
  it.each(['success', 'failure'])(
    '旧服务请求最后返回 %s，不覆盖新服务或触发错误动作',
    async (outcome) => {
      const delayed = Promise.withResolvers<Row[]>()
      api.fetchJobList.mockReturnValueOnce(delayed.promise).mockResolvedValueOnce([job('B')])
      const page = mount<Jobs>(Job)
      await flush()
      expect(page.loading).toBe(true)
      page.serverId = 'b'
      await flush()
      if (outcome === 'success') delayed.resolve([job('A')])
      else delayed.reject(new Error('offline'))
      await flush()
      expect(page.tableData[0].jobName).toBe('B')
      expect(page.loading).toBe(false)
      expect(page.loadError).toBe('')
      vi.spyOn(ElMessageBox, 'confirm').mockResolvedValue('confirm')
      await page.run(page.tableData[0])
      expect(api.fetchRunJob).toHaveBeenCalledWith(1, 'b')
    }
  )
  it('校验等待中切服，提交不能借用新服务', async () => {
    api.fetchJobList.mockResolvedValue([job('A')])
    const page = mount<Jobs & { formRef: { validate: () => Promise<boolean> } }>(Job)
    await flush()
    page.showDialog(page.tableData[0])
    await flush()
    const validation = Promise.withResolvers<boolean>()
    vi.spyOn(page.formRef, 'validate').mockReturnValue(validation.promise)
    const submitted = page.submit()
    page.serverId = 'b'
    validation.resolve(true)
    await submitted
    expect(api.fetchSaveJob).not.toHaveBeenCalled()
  })
  it('切服再切回也拒绝旧任务、旧确认框和迟到日志，编辑只保存原服务与原 id', async () => {
    api.fetchJobList.mockResolvedValue([job('A')])
    const page = mount<Jobs>(Job)
    await flush()
    const row = page.tableData[0]
    const confirm = Promise.withResolvers<'confirm'>()
    const logs = Promise.withResolvers<unknown[]>()
    vi.spyOn(ElMessageBox, 'confirm').mockReturnValue(confirm.promise)
    api.fetchJobInstances.mockReturnValueOnce(logs.promise)
    const pending = [
      page.changeJob(row, 'disable'),
      page.changeJob(row, 'remove'),
      page.showLogs(row)
    ]
    page.showDialog(row)
    expect(page.dialogVisible).toBe(true)
    page.serverId = 'b'
    page.serverId = 'a'
    expect(page.dialogVisible).toBe(false)
    await flush()
    confirm.resolve('confirm')
    logs.resolve([])
    await Promise.all(pending)
    await page.run(row)
    page.showDialog(row)
    expect(page.dialogVisible).toBe(false)
    expect(page.logsVisible).toBe(false)
    expect(api.fetchRunJob).not.toHaveBeenCalled()
    expect(api.fetchDisableJob).not.toHaveBeenCalled()
    expect(api.fetchDeleteJob).not.toHaveBeenCalled()
    page.showDialog(page.tableData[0])
    await flush()
    page.form.id = 42
    await page.submit()
    expect(api.fetchSaveJob).toHaveBeenCalledWith(expect.objectContaining({ id: 1, serverId: 'a' }))
  })
})

it.each(['inputMap', 'outputMap'] as const)(
  'P4-P1-02 嵌套 %s 键去空格后重复，校验和序列化都拒绝',
  (field) => {
    const parent = newNode('parallel')
    const node = newNode('ai')
    node.aiFlowId = '1'
    node[field] = [
      { key: 'x', value: 'ai_pass' },
      { key: '', value: '' },
      { key: ' x ', value: 'ai_summary' }
    ]
    parent.branches[1].children.push(node)
    expect(validateTree([parent])).toContain('errAiDuplicateKey')
    expect(validateTree([parent])).toContain('x 1 3')
    expect(() => toTree([parent])).toThrow('errAiDuplicateKey')
    node[field]![2].key = 'y'
    expect(validateTree([parent])).toBe('')
    expect(toTree([node])[field]).toEqual({ x: 'ai_pass', y: 'ai_summary' })
  }
)

describe('CR1-10 代码生成配置', () => {
  const setup = () => {
    api.fetchGenMeta.mockImplementation(async (id: string) => ({
      table: { id, tplCategory: 'crud' },
      columns: [{ columnName: id, dictType: 'original' }]
    }))
    return mount<{
      openConfig: (row: { id: string }) => Promise<void>
      closeConfig: () => void
      saveConfig: () => Promise<void>
      configVisible: boolean
      configSaving: boolean
      configTable: { id: string; tplCategory: string }
      configColumns: Array<{ dictType: string }>
    }>(Gen)
  }

  it.each(['success', 'failure', 'deactivate'])(
    '旧保存不影响重开的配置和新锁（%s）',
    async (mode) => {
      const first = Promise.withResolvers<void>()
      const second = Promise.withResolvers<void>()
      api.fetchSaveGenMeta.mockReturnValueOnce(first.promise).mockReturnValueOnce(second.promise)
      const page = setup()
      await page.openConfig({ id: 'a' })
      const old = page.saveConfig()
      page.configTable.tplCategory = 'tree'
      page.configColumns[0].dictType = 'unsent'
      expect(api.fetchSaveGenMeta.mock.calls[0][0]).toMatchObject({
        table: { id: 'a', tplCategory: 'crud' },
        columns: [{ dictType: 'original' }]
      })
      if (mode === 'deactivate') await reactivate()
      else page.closeConfig()
      expect(page.configSaving).toBe(false)
      await page.openConfig({ id: mode === 'deactivate' ? 'a' : 'b' })
      page.configColumns[0].dictType = 'edited'
      const fresh = page.saveConfig()
      if (mode === 'failure') first.reject(new Error('500'))
      else first.resolve()
      await old
      expect(page.configVisible).toBe(true)
      expect(page.configSaving).toBe(true)
      expect(page.configTable.id).toBe(mode === 'deactivate' ? 'a' : 'b')
      expect(page.configColumns[0].dictType).toBe('edited')
      await page.saveConfig()
      expect(api.fetchSaveGenMeta).toHaveBeenCalledTimes(2)
      second.resolve()
      await fresh
      expect(page.configVisible).toBe(false)
      expect(page.configSaving).toBe(false)
    }
  )

  it('配置加载时失活，迟到的元数据不重新打开弹窗', async () => {
    const page = setup()
    const meta = Promise.withResolvers<unknown>()
    api.fetchGenMeta.mockReturnValueOnce(meta.promise)
    const loading = page.openConfig({ id: 'a' })
    await reactivate()
    meta.resolve({ table: { id: 'a' }, columns: [] })
    await loading
    expect(page.configVisible).toBe(false)
  })
})

it('P4-P1-10 同表重复点击只请求一次，失败后不给出旧表下载入口', async () => {
  const page = mount<{
    openPreview: (row: { id: string; tableName: string }) => Promise<void>
    preview: unknown
    previewStatus: string
  }>(Gen)
  const late = Promise.withResolvers<Record<string, string>>()
  api.fetchGenPreviewMeta.mockResolvedValueOnce({ entity: 'a' }).mockReturnValueOnce(late.promise)
  await page.openPreview({ id: 'a', tableName: 'A' })
  const target = { id: 'b', tableName: 'B' }
  const pending = page.openPreview(target)
  await page.openPreview(target)
  expect(api.fetchGenPreviewMeta).toHaveBeenCalledTimes(2)
  expect(page.preview).toBeNull()
  late.reject(new Error('offline'))
  await pending
  expect(page.previewStatus).toBe('error')
  expect(page.preview).toBeNull()
  expect(api.downloadGenZip).not.toHaveBeenCalled()
})

it('P4-P1-10 预览以最后一次请求的行快照为准，下载不受旧响应、源行修改或关闭影响', async () => {
  type Table = { id: string; tableName: string }
  const page = mount<{
    openPreview: (row: Table) => Promise<void>
    preview: Table & { activeTab: string; code: Record<string, string> }
    resetPreview: () => void
    doDownload: (row: Table) => Promise<void>
  }>(Gen)
  await flush()
  const delayed = Promise.withResolvers<Record<string, string>>()
  api.fetchGenPreviewMeta
    .mockReturnValueOnce(delayed.promise)
    .mockResolvedValueOnce({ api: 'second' })
  const first = page.openPreview({ id: 'a', tableName: 'A' })
  const target = { id: 'b', tableName: 'B' }
  const second = page.openPreview(target)
  target.id = 'c'
  await second
  delayed.resolve({ entity: 'first' })
  await first
  expect(page.preview).toEqual({
    id: 'b',
    tableName: 'B',
    activeTab: 'api',
    code: { api: 'second' }
  })
  await page.doDownload(page.preview)
  expect(api.downloadGenZip).toHaveBeenCalledWith('b')
  const late = Promise.withResolvers<Record<string, string>>()
  api.fetchGenPreviewMeta.mockReturnValueOnce(late.promise)
  const third = page.openPreview(target)
  page.resetPreview()
  late.resolve({ entity: 'closed' })
  await third
  expect(page.preview).toBeNull()
})

interface Reports {
  preview: (row: { reportName: string; charts: string }) => Promise<void>
  previewCharts: Array<{ status: string; data: unknown[] }>
  loadChart: (idx: number) => Promise<void>
  listFailed: boolean
  loadData: () => Promise<void>
}
const report = (...keys: string[]) => ({
  reportName: 'test',
  charts: JSON.stringify(keys.map((dataset) => ({ dataset, title: dataset, chartType: 'bar' })))
})

describe('CR1-11 报表编辑', () => {
  const setup = async () => {
    const page = mount<{
      showDialog: (row: ReturnType<typeof report> & { id: number }) => void
      dialogVisible: boolean
      saving: boolean
      form: { id: number; reportName: string; charts: Array<{ dataset: string }> }
      formRef: { validate: (callback?: (valid: boolean) => void) => Promise<boolean> }
      submit: () => Promise<void>
    }>(Report)
    await flush()
    page.showDialog({ ...report('a'), id: 1 })
    await flush()
    api.fetchReportList.mockClear()
    return page
  }

  it('空名称提交展示字段错误，保留报表编辑并释放锁', async () => {
    const page = await setup()
    page.form.reportName = ''
    await vue.nextTick()
    await page.submit()
    await flush()
    expect(page.dialogVisible).toBe(true)
    expect(page.saving).toBe(false)
    expect(api.fetchSaveReport).not.toHaveBeenCalled()
    const error = () => document.querySelector('.report-design-dialog .el-form-item__error')
    await vi.waitFor(() =>
      expect(error()?.textContent).toBe(en.pages.system.report.reportNamePlaceholder)
    )
    page.form.reportName = 'updated'
    await vue.nextTick()
    await page.submit()
    expect(api.fetchSaveReport).toHaveBeenCalledTimes(1)
    expect(page.dialogVisible).toBe(false)
  })

  it('校验未结束切换报表，旧校验不得提交新表单', async () => {
    const page = await setup()
    const validation = Promise.withResolvers<boolean>()
    vi.spyOn(page.formRef, 'validate').mockImplementationOnce(async (callback) => {
      const valid = await validation.promise
      await callback?.(valid)
      return valid
    })
    const old = page.submit()
    expect(page.saving).toBe(true)
    page.dialogVisible = false
    page.showDialog({ ...report('b'), id: 2 })
    page.form.reportName = 'edited'
    validation.resolve(true)
    await old
    expect(api.fetchSaveReport).not.toHaveBeenCalled()
    expect(page.dialogVisible).toBe(true)
    expect(page.form.reportName).toBe('edited')
    expect(page.saving).toBe(false)
  })

  it.each(['cancel', 'deactivate'])('旧保存不得关闭新编辑或刷新列表（%s）', async (mode) => {
    const page = await setup()
    const first = Promise.withResolvers<void>()
    const second = Promise.withResolvers<void>()
    api.fetchSaveReport.mockReturnValueOnce(first.promise).mockReturnValueOnce(second.promise)
    const old = page.submit()
    await flush()
    expect(api.fetchSaveReport).toHaveBeenCalledTimes(1)
    if (mode === 'deactivate') await reactivate()
    else page.dialogVisible = false
    const id = mode === 'deactivate' ? 1 : 2
    page.showDialog({ ...report('b'), id })
    await flush()
    page.form.reportName = 'edited'
    page.form.charts[0].dataset = 'edited-chart'
    const fresh = page.submit()
    await flush()
    expect(api.fetchSaveReport.mock.calls.map(([payload]) => payload)).toMatchObject([
      { id: 1, reportName: 'test', reportKey: 'a', charts: report('a').charts },
      { id, reportName: 'edited', reportKey: 'edited-chart' }
    ])
    first.resolve()
    await old
    expect(api.fetchReportList).not.toHaveBeenCalled()
    expect(page.dialogVisible).toBe(true)
    expect(page.saving).toBe(true)
    expect(page.form.reportName).toBe('edited')
    expect(page.form.charts[0].dataset).toBe('edited-chart')
    second.resolve()
    await fresh
    expect(api.fetchReportList).toHaveBeenCalledTimes(1)
    expect(page.dialogVisible).toBe(false)
    expect(page.saving).toBe(false)
  })
})

describe('P4-P1-12 报表', () => {
  it('失败、真实空数据、零值分开渲染，只重试失败图表', async () => {
    api.fetchReportPreviewDataset
      .mockRejectedValueOnce(new Error('offline'))
      .mockResolvedValueOnce([])
      .mockResolvedValueOnce([{ name: 'z', value: 0 }])
      .mockResolvedValueOnce([{ name: 'x', value: 2 }])
    const page = mount<Reports>(Report)
    await page.preview(report('a', 'b', 'c'))
    await flush()
    expect(page.previewCharts.map((c) => c.status)).toEqual(['error', 'empty', 'ready'])
    expect(document.body.textContent).toContain(en.pages.system.report.datasetFailed)
    expect(document.body.textContent).toContain(en.pages.system.report.emptyDataset)
    expect(mock.chart).toHaveBeenCalledTimes(1)
    document.querySelector<HTMLButtonElement>('.dashboard-cell[data-state="error"] button')!.click()
    await flush()
    expect(api.fetchReportPreviewDataset.mock.calls.map(([key]) => key)).toEqual([
      'a',
      'b',
      'c',
      'a'
    ])
    expect(page.previewCharts[0].status).toBe('ready')
    expect(mock.chart).toHaveBeenCalledTimes(2)
  })
  it('列表失败可恢复，配置不是数组或图表字段无效时不请求，旧预览不会覆盖新预览', async () => {
    api.fetchReportList.mockRejectedValueOnce(new Error('500'))
    const page = mount<Reports>(Report)
    await flush()
    expect(page.listFailed).toBe(true)
    await page.loadData()
    expect(page.listFailed).toBe(false)
    for (const charts of ['{}', '[null]', '[]', '[{"title":"x"}]']) {
      await page.preview({ reportName: 'x', charts })
      expect(page.previewCharts).toEqual([])
    }
    expect(api.fetchReportPreviewDataset).not.toHaveBeenCalled()
    const late = Promise.withResolvers<unknown[]>()
    api.fetchReportPreviewDataset.mockReturnValueOnce(late.promise).mockResolvedValueOnce(null)
    const previous = page.preview(report('old'))
    await page.preview(report('new'))
    late.resolve([])
    await previous
    expect(page.previewCharts[0].status).toBe('error')
    expect(mock.chart).not.toHaveBeenCalled()
  })
})
