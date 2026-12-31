import { compileStyle, parse } from '@vue/compiler-sfc'
import OauthLog from '@/views/system/oauth-log/index.vue'
import { readFileSync } from 'node:fs'
import { resolve } from 'node:path'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import * as vue from 'vue'
import { createRouter, createMemoryHistory } from 'vue-router'
import { createPinia, disposePinia, setActivePinia, storeToRefs } from 'pinia'
import { createI18n } from 'vue-i18n'
import ElementPlus, { ElMessage, ElMessageBox } from 'element-plus'
import zh from '@/locales/langs/zh.json'
import en from '@/locales/langs/en.json'
import {
  useLogPage,
  rangeQuery,
  readLogRange,
  logListOptions
} from '@/views/system/log/shared/useLogPage'
import { formatPayload, PREVIEW_LIMIT } from '@/views/system/log/shared/payload'
import LogPayloadViewer from '@/views/system/log/shared/LogPayloadViewer.vue'
import { parseChanges, snapshotText } from '@/views/system/data-audit/snapshots'
import ArtException from '@/components/core/views/exception/ArtException.vue'
import ArtGlobalSearch from '@/components/core/layouts/art-global-search/index.vue'
import { useWorktabStore } from '@/store/modules/worktab'
import ConsolePage from '@/views/dashboard/console/index.vue'
import { useAiSession } from '../../../modules/ai/views/assistant/useAiSession'
import { renderMarkdown } from '../../../modules/ai/views/assistant/renderMarkdown'
import AiDrawerChat from '../../../modules/ai/views/assistant/drawer/AiDrawerChat.vue'

const api = vi.hoisted(() => ({
  oauth: vi.fn(),
  columns: vi.fn(),
  copy: vi.fn(),
  suggest: vi.fn(),
  logOut: vi.fn(),
  save: vi.fn(),
  shortcuts: vi.fn(),
  createSession: vi.fn(),
  sessions: vi.fn(async () => ({ records: [] as Array<{ id: number | string; title: string }> })),
  stream: vi.fn()
}))
vi.mock('@vueuse/core', async (importOriginal) => ({
  ...(await importOriginal<typeof import('@vueuse/core')>()),
  useClipboard: () => ({ copy: api.copy })
}))
vi.mock('@/router', () => ({
  get router() {
    return router
  }
}))
vi.mock('@/locales', () => ({ default: { global: { te: () => false } }, $t: (key: string) => key }))
vi.mock('@/hooks/core/useCommon', () => ({
  useCommon: () => ({ homePath: vue.ref('/home'), refresh: vi.fn() })
}))
vi.mock('@/store/modules/user', () => ({
  useUserStore: () => ({ isLogin: true, logOut: api.logOut, info: {}, searchHistory: vue.ref([]) })
}))
vi.mock('@/store/modules/menu', () => ({ useMenuStore: () => ({ menuList: menus }) }))
vi.mock('@/store/modules/setting', () => ({ useSettingStore: () => ({ isDark: vue.ref(false) }) }))
vi.mock('@/router/modules/availability', () => ({ availableModules: () => ({}) }))
vi.mock('@/api/oauth', () => ({ fetchOauthLogPage: api.oauth }))
vi.mock('@/api/table-column', () => ({
  fetchGetTableColumn: api.columns,
  fetchSaveTableColumn: vi.fn(),
  fetchResetTableColumn: vi.fn()
}))
vi.mock('@/api/search', () => ({ fetchSearchSuggest: api.suggest }))
vi.mock('@/utils/router', () => ({ formatMenuTitle: (title: string) => title }))
vi.mock('@/utils/navigation', () => ({ handleMenuJump: vi.fn() }))
vi.mock('@/utils/ui/animation', () => ({ themeAnimation: vi.fn() }))
vi.mock('@/utils/sys', () => ({ mittBus: { on: vi.fn(), off: vi.fn(), emit: vi.fn() } }))
vi.mock('@/utils/permission', () => ({ hasPerm: () => false }))
vi.mock('@/plugins/echarts', () => ({ echarts: {} }))
vi.mock('@/views/dashboard/console/ChangelogCard.vue', () => ({ default: () => null }))
vi.mock('@/components/core/base/art-svg-icon/index.vue', () => ({ default: () => null }))
vi.mock('@/api/workbench', () => ({
  fetchWorkbenchShortcuts: api.shortcuts,
  saveWorkbenchShortcuts: api.save,
  fetchWorkbenchOverview: async () => ({})
}))
vi.mock('@/api/system-manage', () => ({
  fetchFlowMyTodo: async () => [{ taskId: 1, flowName: 'Review', nodeName: 'Draft' }],
  fetchMyNoticePage: async () => ({ records: [{ id: 1, title: 'Welcome' }] })
}))
vi.mock('../../../modules/ai/api', () => ({
  fetchSaveAiSession: api.createSession,
  fetchAiChatStop: vi.fn(async () => {}),
  fetchAiChatStream: api.stream,
  fetchAiModelPage: async () => ({ records: [{ id: 1 }] }),
  fetchAiSessionPage: api.sessions,
  fetchAiMessageList: async () => [],
  fetchAiKnowledgePage: async () => ({ records: [] })
}))
vi.mock('vue-element-plus-x', async () => {
  const { defineComponent, ref, h } = await import('vue')
  return {
    Conversations: () => null,
    Prompts: () => null,
    Welcome: () => null,
    XSender: defineComponent({
      emits: ['submit', 'change'],
      setup(_, { expose, emit }) {
        const text = ref('')
        const el = ref<HTMLTextAreaElement | null>(null)
        expose({
          getModelValue: () => ({ text: text.value }),
          onClear: () => {
            text.value = ''
          },
          focus: () => {
            el.value?.focus()
          }
        })
        return () =>
          h('textarea', {
            ref: el,
            value: text.value,
            onInput: (e: Event) => {
              text.value = (e.target as HTMLTextAreaElement).value
              emit('change')
            },
            onKeydown: (e: KeyboardEvent) => {
              if (e.key === 'Enter') emit('submit')
            }
          })
      }
    })
  }
})

const read = (path: string) => readFileSync(resolve(__dirname, '../../..', path), 'utf8')
const menus = vue.ref([{ path: '/system/user', meta: { title: 'Users' } }])
let router: ReturnType<typeof createRouter>
let pinia: ReturnType<typeof createPinia>
let app: vue.App
const active = vue.ref(true)
const flush = async () => {
  for (let i = 0; i < 8; i++) await vue.nextTick()
}
const find = (css: string) => {
  const el = document.querySelector<HTMLElement>(css)
  expect(el, css).not.toBeNull()
  return el!
}
function mount(view: vue.Component, props: Record<string, unknown> = {}, locale = 'zh') {
  app = vue.createApp(() => vue.h(vue.KeepAlive, () => (active.value ? vue.h(view, props) : null)))
  app
    .use(pinia)
    .use(router)
    .use(ElementPlus)
    .use(createI18n({ legacy: false, locale, messages: { zh, en } }))
  app.directive('ripple', {})
  app.component(
    'ArtTableHeader',
    vue.defineComponent({
      inheritAttrs: false,
      setup(_, { slots }) {
        return () => vue.h('header', slots.left?.())
      }
    })
  )
  app.component('ArtTable', () => null)
  for (const name of ['ArtSvgIcon', 'ThemeSvg', 'ArtLogo']) app.component(name, () => null)
  app.mount(document.body.appendChild(document.createElement('div')))
}
function setup<T>(fn: () => T) {
  let state!: T
  mount(
    vue.defineComponent({
      setup() {
        state = fn()
        return () => null
      }
    })
  )
  return state
}
beforeEach(async () => {
  pinia = createPinia()
  setActivePinia(pinia)
  active.value = true
  router = createRouter({
    history: createMemoryHistory(),
    routes: [
      '/',
      '/a',
      '/b',
      '/c',
      '/home',
      '/system/user',
      '/system/role',
      '/system/flow-todo',
      '/system/my-notice'
    ].map((path) => ({ name: path, path, component: {} }))
  })
  await router.push('/c?filter=hidden#section')
  for (const key of [
    'computed',
    'ref',
    'reactive',
    'watch',
    'nextTick',
    'onMounted',
    'onActivated',
    'onDeactivated',
    'onUnmounted'
  ] as const)
    vi.stubGlobal(key, vue[key])
  vi.stubGlobal('useRouter', () => router)
  vi.stubGlobal('storeToRefs', storeToRefs)
  vi.stubGlobal(
    'ResizeObserver',
    class {
      observe() {}
      unobserve() {}
      disconnect() {}
    }
  )
})
afterEach(() => {
  app?.unmount()
  ElMessage.closeAll()
  disposePinia(pinia)
  vi.useRealTimers()
  vi.unstubAllGlobals()
  window.history.replaceState(null, '')
  document.body.replaceChildren()
})

describe('D3 日志调查', () => {
  it.each(['log', 'api-log', 'login-log', 'error-log', 'usual-log', 'data-audit', 'oauth-log'])(
    '%s 使用统一会话、时间、列持久化与查看器',
    (name) => {
      const src = read('src/views/system/' + name + '/index.vue')
      expect(src).toContain('useLogPage<')
      expect(src).toContain('timeItem')
      expect(src).toContain('rangeQuery(')
      expect(src).toContain('useCrud({')
      expect(src).toContain("logListOptions('sys-" + name + "'")
      expect(src).toContain('<LogPayloadViewer')
      expect(src).toContain('bindLogFilters(')
      if (name === 'login-log') expect(src).toContain('sys:login-log:unlock')
      if (name === 'log') expect(src).toContain('sys:oper-log:verify')
      if (name === 'error-log')
        expect(src).toEqual(
          expect.stringMatching(/sys:error-log:handle[\s\S]*sys:error-log:remove/)
        )
    }
  )
  it('OAuth 在真实 useCrud 中回填状态与日期，清空后保留无关 URL 字段', async () => {
    const beginTime = '2026-12-30 11:00:00'
    const endTime = '2026-12-30 12:00:00'
    await router.replace({
      path: '/c',
      query: { status: '0', beginTime, endTime, pageSize: '50', keep: 'yes' }
    })
    api.oauth.mockResolvedValue({ records: [], totalRow: 0, pageSize: 50, pageNumber: 1 })
    api.columns.mockResolvedValue(null)
    mount(OauthLog)
    await flush()
    expect(api.columns).toHaveBeenCalledWith('sys-oauth-log')
    expect(api.oauth.mock.calls[0][0]).toMatchObject({
      status: '0',
      beginTime,
      endTime,
      pageSize: 50
    })
    expect(api.oauth.mock.calls[0][0]).not.toHaveProperty('keep')
    expect(find('header').textContent).toContain(zh.pages.system.oauthLog.deny)
    await router.replace({ path: '/c', query: { keep: 'yes', pageSize: '50' } })
    await flush()
    expect(find('header').textContent).not.toContain(zh.pages.system.oauthLog.deny)
    expect(api.oauth.mock.calls.at(-1)![0]).not.toHaveProperty('beginTime')
    expect(router.currentRoute.value.query.keep).toBe('yes')
  })
  it('预设按点击时刻计算，URL 保留拒绝状态 0，清空时移除双端时间', () => {
    const page = setup(() => useLogPage())
    expect(
      page.timeItem.value.props.shortcuts.map(({ value }) => {
        const [start, end] = value()
        return (+end - +start) / 60000
      })
    ).toEqual([15, 60, 1440, 10080])
    const query = rangeQuery({ timeRange: ['t1', 't2'], status: 0 })
    expect(query).toEqual({ status: 0, beginTime: 't1', endTime: 't2' })
    expect(readLogRange(query)).toEqual(['t1', 't2'])
    expect(rangeQuery({ timeRange: null, status: 0 })).toEqual({ status: 0 })
    expect(logListOptions('oauth', ['status'])).toEqual({
      persistKey: 'oauth',
      shortcuts: true,
      urlSync: { keys: ['status', 'beginTime', 'endTime'] }
    })
  })
  it('同 ID 重开、跨对象、关闭和失活均阻止迟到响应及旧 finally 回写', async () => {
    type Row = { id: number; text?: string }
    const requests = Array.from({ length: 5 }, () => Promise.withResolvers<Row>())
    let index = 0
    const page = setup(() => useLogPage<Row>(() => requests[index++].promise))
    const first = page.openDetail({ id: 1 })
    const second = page.openDetail({ id: 2 })
    const third = page.openDetail({ id: 2 })
    requests[0].reject(new Error('old'))
    await first
    expect(page.detailLoading.value).toBe(true)
    expect(page.detailFailed.value).toBe(false)
    requests[2].resolve({ id: 2, text: 'latest' })
    await third
    requests[1].resolve({ id: 2, text: 'stale' })
    await second
    expect(page.detail.value?.text).toBe('latest')
    const closed = page.openDetail({ id: 3 })
    page.detailVisible.value = false
    requests[3].resolve({ id: 3 })
    await closed
    expect(page.detail.value).toBeUndefined()
    const deactivated = page.openDetail({ id: 4 })
    active.value = false
    await vue.nextTick()
    requests[4].resolve({ id: 4 })
    await deactivated
    expect(page.detailVisible.value).toBe(false)
    expect(page.detail.value).toBeUndefined()
  })
  it('拒绝错对象并可重试当前记录', async () => {
    const load = vi.fn().mockResolvedValueOnce({ id: 9 }).mockResolvedValueOnce({ id: 1 })
    const page = setup(() => useLogPage(load))
    await page.openDetail({ id: 1 })
    expect(page.detailFailed.value).toBe(true)
    await page.retryDetail()
    expect(load).toHaveBeenLastCalledWith(1)
    expect(page.detail.value).toEqual({ id: 1 })
  })
  it('截断仅影响预览，原文逐字复制，格式化保留 64 位数字和转义字符串', async () => {
    const raw =
      ' \n{"id":9223372036854775807, "data":["\\" :,{}","' + 'x'.repeat(PREVIEW_LIMIT) + '"]}\n'
    mount(LogPayloadViewer, { value: raw }, 'en')
    expect(find('pre').textContent).toHaveLength(PREVIEW_LIMIT)
    expect(find('[role=status]').textContent).toContain(String(PREVIEW_LIMIT))
    const [original, formatted, toggle, collapse] =
      document.querySelectorAll<HTMLButtonElement>('.payload-actions button')
    original.click()
    formatted.click()
    expect(api.copy).toHaveBeenNthCalledWith(1, raw)
    expect(api.copy).toHaveBeenNthCalledWith(
      2,
      expect.stringContaining('"id": 9223372036854775807')
    )
    expect(JSON.parse(api.copy.mock.calls[1][0])).toEqual(JSON.parse(raw))
    toggle.click()
    await flush()
    expect(find('pre').textContent).toBe(raw.slice(0, PREVIEW_LIMIT))
    collapse.click()
    await flush()
    expect(document.querySelector('pre')).toBeNull()
    expect(formatPayload('{broken')).toBeUndefined()
  })
  it('畸形审计记录逐条降级，单侧与无效快照分开处理，展开前不做差异计算', () => {
    expect(parseChanges('{')).toEqual([])
    expect(parseChanges('{"label":"x"}')).toEqual([])
    expect(
      parseChanges('[null,2,[],{},{"label":"a","old":false,"new":0},{"label":"b","new":{"x":1}}]')
    ).toEqual([
      { label: 'a', old: 'false', new: '0' },
      { label: 'b', old: '', new: '{"x":1}' }
    ])
    for (const invalid of ['null', '[]', '42', '{', '"text"', []])
      expect(snapshotText(invalid)).toBeNull()
    expect(snapshotText(null)).toBe('')
    expect(snapshotText('{"id":9223372036854775807}')).toContain('9223372036854775807')
    expect(read('src/views/system/data-audit/index.vue')).toMatch(
      /if \(!diffOpen\.value[\s\S]*?return buildDiff\(/
    )
  })
})

describe('D3 壳层交互', () => {
  it.each(['403', '404', '500'])('%s 诊断不含查询参数，支持重试、返回和工作台', async (code) => {
    const go = vi.spyOn(router, 'go').mockImplementation(() => {})
    const back = vi.spyOn(router, 'back').mockImplementation(() => {})
    const push = vi.spyOn(router, 'push')
    window.history.replaceState({ back: '/a' }, '')
    mount(ArtException, { data: { code, title: code, desc: 'test', btnText: 'Home' } }, 'en')
    find('.diagnostics button').click()
    await flush()
    expect(api.copy).toHaveBeenCalledWith(code + ' /c')
    const [home, retry, previous, switcher] = document.querySelectorAll<HTMLButtonElement>(
      '.recovery-actions button'
    )
    retry.click()
    expect(go).toHaveBeenCalledWith(0)
    previous.click()
    expect(back).toHaveBeenCalledOnce()
    if (code === '403') {
      expect(find('.permission-help').textContent).toBe(en.exceptionPage.permissionHelp)
      vi.spyOn(ElMessageBox, 'confirm').mockResolvedValue('confirm')
      switcher.click()
      await flush()
      expect(api.logOut).toHaveBeenCalledOnce()
    } else expect(switcher).toBeUndefined()
    home.click()
    expect(push).toHaveBeenCalledWith('/home')
  })
  it('页签按真实访问而非创建排序，取消导航不更新访问时间', async () => {
    const tabs = useWorktabStore()
    for (const name of ['a', 'b', 'c'])
      tabs.openTab({ name, title: name, path: '/' + name, keepAlive: true })
    const before = tabs.getTab('/a')!.lastVisitedAt!
    const cancel = router.beforeEach(() => false)
    expect(await tabs.navigateTab(tabs.getTab('/a')!)).toBe(false)
    expect(tabs.getTab('/a')!.lastVisitedAt).toBe(before)
    cancel()
    expect(await tabs.navigateTab(tabs.getTab('/a')!)).toBe(true)
    expect(tabs.getTab('/a')!.lastVisitedAt).toBeGreaterThan(before)
    await router.push('/c')
    tabs.openTab(tabs.getTab('/c')!)
    mount(ArtGlobalSearch)
    document.dispatchEvent(new KeyboardEvent('keydown', { key: 'k', ctrlKey: true, bubbles: true }))
    await flush()
    const rows = document.querySelectorAll('[aria-labelledby="search-group-recent"] [role=option]')
    expect([...rows].map((row) => row.textContent?.trim())).toEqual(['a', 'b'])
    expect(tabs.opened.map((tab) => tab.name)).toEqual(['a', 'b', 'c'])
  })
  it('业务联想失败不隐藏本地结果，局部重试不重新搜索菜单', async () => {
    vi.useFakeTimers()
    api.suggest
      .mockRejectedValueOnce(new Error('500'))
      .mockResolvedValueOnce([{ type: 'user', path: '/a', title: 'User A', typeName: 'Member' }])
    mount(ArtGlobalSearch)
    document.dispatchEvent(new KeyboardEvent('keydown', { key: 'k', ctrlKey: true, bubbles: true }))
    await flush()
    const input = find('input') as HTMLInputElement
    input.value = 'User'
    input.dispatchEvent(new Event('input', { bubbles: true }))
    await vi.advanceTimersByTimeAsync(350)
    expect(find('[aria-labelledby="search-group-menus"]').textContent).toContain('Users')
    expect(document.querySelector('[data-testid="search-empty"]')).toBeNull()
    find('[data-testid="search-error-data"] button').click()
    await flush()
    expect(api.suggest).toHaveBeenCalledTimes(2)
    expect(api.suggest).toHaveBeenLastCalledWith('User')
    expect(document.querySelector('[data-testid="search-error-data"]')).toBeNull()
    expect(find('[aria-labelledby="search-group-data"]').textContent).toContain('User A')
    expect(find('[aria-labelledby="search-group-menus"]').textContent).toContain('Users')
  })
  it('菜单失败只重试本地索引，保留成功的业务结果', async () => {
    vi.useFakeTimers()
    api.suggest.mockResolvedValueOnce([
      { type: 'user', path: '/a', title: 'User A', typeName: 'Member' }
    ])
    const original = menus.value
    try {
      menus.value = [{ path: '/a', meta: { title: '' } }]
      Object.defineProperty(menus.value[0].meta, 'title', {
        get() {
          throw new Error('menu unavailable')
        }
      })
      mount(ArtGlobalSearch)
      document.dispatchEvent(
        new KeyboardEvent('keydown', { key: 'k', ctrlKey: true, bubbles: true })
      )
      await flush()
      const input = find('input') as HTMLInputElement
      input.value = 'User'
      input.dispatchEvent(new Event('input', { bubbles: true }))
      await vi.advanceTimersByTimeAsync(350)
      expect(find('[aria-labelledby="search-group-data"]').textContent).toContain('User A')
      menus.value = original
      find('[data-testid="search-error-menus"] button').click()
      await flush()
      expect(find('[aria-labelledby="search-group-menus"]').textContent).toContain('Users')
      expect(api.suggest).toHaveBeenCalledOnce()
    } finally {
      menus.value = original
    }
  })
  it('保存与重新加载均尊重手动排序，业务行响应 Enter 和空格', async () => {
    const paths = ['/system/role', '/system/user', '/system/my-notice']
    api.shortcuts.mockResolvedValue(JSON.stringify(paths.map((path) => ({ path }))))
    const push = vi.spyOn(router, 'push')
    mount(ConsolePage)
    await flush()
    const edit = () =>
      find('[data-test="console-shortcuts-card"] [data-gate-action="edit"]').click()
    edit()
    await flush()
    const row = (i: number) => find('.shortcut-order li:nth-child(' + i + ')')
    expect(row(1).textContent).toContain(zh.pages.dashboard.console.catalog.role)
    row(1).querySelectorAll('button')[1].click()
    await flush()
    expect(row(1).textContent).toContain(zh.pages.dashboard.console.catalog.user)
    row(3).dispatchEvent(new Event('dragstart', { bubbles: true }))
    row(1).dispatchEvent(new Event('drop', { bubbles: true }))
    await flush()
    find('.el-dialog__footer [data-gate-action="edit"]').click()
    await flush()
    expect(api.save).toHaveBeenCalledOnce()
    const expected = [paths[2], paths[1], paths[0]]
    expect(
      JSON.parse(api.save.mock.calls[0][0]).map((item: { path: string }) => item.path)
    ).toEqual(expected)
    expect(find('.quick-item').textContent).toContain(zh.pages.dashboard.console.catalog.myNotice)
    api.shortcuts.mockResolvedValue(api.save.mock.calls[0][0])
    app.unmount()
    document.body.replaceChildren()
    mount(ConsolePage)
    await flush()
    expect(find('.quick-item').textContent).toContain(zh.pages.dashboard.console.catalog.myNotice)
    for (const [list, path] of [
      ['todo', '/system/flow-todo'],
      ['notice', '/system/my-notice']
    ]) {
      const el = find('[data-test="' + list + '-list"] li > button[type="button"]')
      expect(el.closest('li')?.getAttribute('role')).toBeNull()
      expect(el.tabIndex).toBe(0)
      el.click()
      expect(push).toHaveBeenLastCalledWith({
        path,
        query: path === '/system/flow-todo' ? { taskId: '1' } : { noticeId: '1' }
      })
    }
  })
})

describe('D3 AI 对话', () => {
  it('向上滚动后阻止在途与后续流式更新拉底，主动发送和滚回底部恢复跟随', async () => {
    const box = document.createElement('div')
    Object.defineProperties(box, { scrollHeight: { value: 1200 }, clientHeight: { value: 300 } })
    const messages = vue.ref([{ pending: false }])
    const session = setup(() => useAiSession(vue.ref('a'), messages, () => box, vi.fn()))
    let chunk: ((value: string) => void) | undefined
    await session.generate(
      messages.value[0],
      async (handlers) => {
        chunk = handlers.onChunk
        return new AbortController()
      },
      { onChunk: vi.fn(), onDone: vi.fn(), onError: vi.fn() }
    )
    session.resumeFollow()
    await flush()
    chunk!('first')
    box.scrollTop = 400
    session.onMessageScroll()
    expect(session.scrollLocked.value).toBe(true)
    chunk!('second')
    await flush()
    expect(box.scrollTop).toBe(400)
    box.scrollTop = 890
    session.onMessageScroll()
    expect(session.scrollLocked.value).toBe(false)
    box.scrollTop = 350
    session.onMessageScroll()
    session.resumeFollow()
    await flush()
    expect(box.scrollTop).toBe(1200)
    for (const name of ['ChatPanel', 'drawer/AiDrawerChat']) {
      const source = read('modules/ai/views/assistant/' + name + '.vue')
      expect(source).toContain('@scroll.passive="onMessageScroll"')
      expect(source).toMatch(/messages\.value\.push\(assistant\)\s+resumeFollow\(\)/)
    }
  })
  it('净化后的代码复制按钮可自然聚焦', () => {
    const host = document.body.appendChild(document.createElement('div'))
    host.innerHTML = renderMarkdown('\x60\x60\x60js\nlet x=0\n\x60\x60\x60', 'Copy')
    const button = find('[data-ai-copy]')
    expect(button.tabIndex).toBe(0)
    button.focus()
    expect(document.activeElement).toBe(button)
  })
  it('抽屉建会话失败保留含空白的草稿，成功重试才清空', async () => {
    api.createSession.mockRejectedValueOnce(new Error('500')).mockResolvedValueOnce({ id: 5 })
    api.stream.mockResolvedValue(new AbortController())
    mount(AiDrawerChat)
    await flush()
    const input = find('textarea') as HTMLTextAreaElement
    const submit = () =>
      input.dispatchEvent(new KeyboardEvent('keydown', { key: 'Enter', bubbles: true }))
    const draft = '  line one\nline two  '
    input.value = '   '
    input.dispatchEvent(new Event('input'))
    submit()
    expect(api.createSession).not.toHaveBeenCalled()
    input.value = draft
    input.dispatchEvent(new Event('input'))
    submit()
    await flush()
    expect(api.createSession).toHaveBeenCalledOnce()
    expect(input.value).toBe(draft)
    expect(api.stream).not.toHaveBeenCalled()
    submit()
    await flush()
    expect(api.createSession).toHaveBeenCalledTimes(2)
    expect(api.stream).toHaveBeenCalledOnce()
    expect(input.value).toBe('')
  })
  it('首次加载会话切换 KeepAlive XSender 实例时不丢失输入框焦点', async () => {
    let resolveSessions!: (value: { records: Array<{ id: number; title: string }> }) => void
    api.sessions.mockReturnValueOnce(
      new Promise((resolve) => {
        resolveSessions = resolve
      })
    )
    mount(AiDrawerChat)
    await flush()
    const initialInput = find('textarea')
    expect(document.activeElement).toBe(initialInput)
    resolveSessions({ records: [{ id: 9, title: 'History' }] })
    await flush()
    const swappedInput = find('textarea')
    expect(swappedInput).not.toBe(initialInput)
    expect(document.activeElement).toBe(swappedInput)
  })
})

it('窄屏、暗色和键盘样式可编译，按钮焦点无需悬停', () => {
  for (const [path, selector] of [
    ['src/components/core/views/exception/ArtException.vue', '@media'],
    ['src/views/dashboard/console/index.vue', ':focus-visible'],
    ['src/views/system/log/shared/LogPayloadViewer.vue', '@container'],
    ['src/components/core/layouts/art-global-search/index.vue', '.search-failure'],
    ['modules/ai/views/assistant/drawer/AiDrawerChat.vue', '.ai-return-bottom']
  ]) {
    const block = parse(read(path)).descriptor.styles[0]
    const css = compileStyle({
      filename: path,
      source: block.content,
      scoped: block.scoped,
      id: 'data-v-d3',
      preprocessLang: block.lang as 'scss' | undefined
    })
    expect(css.errors, path).toEqual([])
    expect(css.code).toContain(selector)
  }
  for (const [path, selector] of [
    ['src/views/system/log/shared/logRange.scss', '.log-range-popper'],
    ['modules/ai/views/assistant/renderMarkdown.scss', '.ai-code__copy:focus-visible']
  ]) {
    const css = compileStyle({
      filename: path,
      source: read(path),
      scoped: false,
      id: 'data-v-d3',
      preprocessLang: 'scss'
    })
    expect(css.errors, path).toEqual([])
    expect(css.code).toContain(selector)
  }
})
