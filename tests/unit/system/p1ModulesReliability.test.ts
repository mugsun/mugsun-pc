import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import {
  createApp,
  defineComponent,
  h,
  KeepAlive,
  nextTick,
  ref,
  type App,
  type Component,
  type ComponentPublicInstance
} from 'vue'
import { createI18n } from 'vue-i18n'
import { createRouter, createMemoryHistory, RouterView } from 'vue-router'
import ElementPlus, { ElMessageBox } from 'element-plus'
import zh from '@/locales/langs/zh.json'
import en from '@/locales/langs/en.json'
import type { AiSseHandlers } from '../../../modules/ai/api'
import ChatPanel from '../../../modules/ai/views/assistant/ChatPanel.vue'
import AppDesign from '../../../modules/ai/views/app/design.vue'
import DatasetConfig from '../../../modules/ai/views/dataset/config.vue'
import CloudSecurity from '../../../modules/cloud/views/security/index.vue'
import { usePromptOptimization } from '../../../modules/ai/views/prompt/usePromptOptimization'
import {
  useAiSession,
  type GenerationState
} from '../../../modules/ai/views/assistant/useAiSession'
import { useDatasetSchema } from '../../../modules/ai/views/dataset/useDatasetSchema'
import { useWorkflowDraft, validDsl } from '../../../modules/ai/views/app/useWorkflowDraft'
import { useTrackQuery } from '../../../modules/track/views/shared/useTrackQuery'
import Ask from '../../../modules/track/views/ask/index.vue'
import Spatial from '../../../modules/track/views/spatial/index.vue'
import Replay from '../../../modules/track/views/replay/index.vue'
import {
  createLayerQueue,
  createMapLifetime,
  useMapLifetime
} from '../../../modules/gis/lib/mapLifetime'
import {
  loadCesiumTileset,
  syncCesiumSketch,
  setCesiumTerrain,
  type CesiumMod,
  type CesiumViewer
} from '../../../modules/gis/lib/cesiumMap'
import { useCloudRefresh, CLOUD_TTL } from '../../../modules/cloud/views/useCloudRefresh'
import {
  useInstanceLoggers,
  INHERIT_SENTINEL
} from '../../../modules/cloud/views/overview/useInstanceLoggers'

const api = vi.hoisted(() => ({
  fetchCloudSecurity: vi.fn(),
  fetchAiChatStream: vi.fn(),
  fetchAiChatRegenerate: vi.fn(),
  fetchAiAppDetail: vi.fn(),
  fetchSaveAiAppDsl: vi.fn(),
  fetchAiChatStop: vi.fn(),
  fetchAiMessageList: vi.fn(),
  fetchAiModelPage: vi.fn(),
  fetchAiKnowledgePage: vi.fn(),
  fetchAiSessionPage: vi.fn(),
  fetchAiDatasetDetail: vi.fn(),
  fetchDatasetTables: vi.fn(),
  fetchAiDatasourcePage: vi.fn(),
  fetchAiTerminologyPage: vi.fn(),
  fetchSaveDatasetTables: vi.fn(),
  fetchAiPromptPage: vi.fn(),
  fetchOptimizeAiPrompt: vi.fn(),
  fetchSaveAiPrompt: vi.fn(),
  fetchAiDatasourceTables: vi.fn(),
  fetchTrackAsk: vi.fn(),
  fetchTrackSpatial: vi.fn(),
  fetchTrackEventDefPage: vi.fn(),
  fetchTrackReplayPage: vi.fn(),
  fetchTrackReplayDetail: vi.fn(),
  fetchTrackReplayData: vi.fn(),
  fetchTrackReplayEvents: vi.fn(),
  destroy: vi.fn(),
  fetchCloudInstanceLoggers: vi.fn(),
  updateCloudInstanceLogger: vi.fn()
}))
vi.mock('../../../modules/ai/api', () => api)
vi.mock('../../../modules/ai/views/assistant/renderMarkdown', () => ({
  renderMarkdown: String,
  handleCodeCopy: vi.fn()
}))
vi.mock('@/api/track', () => api)
vi.mock('@/api/cloud', () => api)
vi.mock('@/utils/permission', () => ({ hasPerm: () => true }))
vi.mock('@/store/modules/user', () => ({ useUserStore: () => ({ info: {} }) }))
vi.mock('@/modules/flags', () => ({ isGisRuntimeOn: () => true }))
vi.mock('@/views/track/shared/optionalMaps', () => ({ GisSpatialMap: () => null }))
vi.mock('@/components/core/others/art-empty-state/index.vue', () => ({ default: () => null }))
vi.mock('@/components/core/base/art-svg-icon/index.vue', () => ({ default: () => null }))
vi.mock('@/components/core/forms/art-button-table/index.vue', () => ({ default: () => null }))
vi.mock('@/hooks/core/useTable', () => ({
  useTable: () => ({
    columns: ref([]),
    columnChecks: ref([]),
    data: ref([]),
    pagination: {},
    loading: false,
    refreshData: vi.fn(),
    fetchData: vi.fn(),
    replaceSearchParams: vi.fn()
  })
}))
vi.mock('rrweb-player', () => ({
  default: class {
    $destroy = api.destroy
  }
}))
vi.mock('rrweb-player/dist/style.css', () => ({}))
const appKey = ref('A')
const days = ref(7)
vi.mock('@/views/track/shared/useTrackApp', () => ({
  useTrackApp: () => ({
    appKey,
    days,
    selectedApp: ref(null),
    appOptions: ref([]),
    appsLoading: ref(false)
  }),
  fmtTrackTime: String,
  fmtTrackDuration: String,
  fmtTrackSize: String,
  fmtTrackClock: String
}))

function deferred<T>() {
  let resolve!: (result: T) => void
  let reject!: (error: unknown) => void
  const promise = new Promise<T>((ok, fail) => {
    resolve = ok
    reject = fail
  })
  return { promise, resolve, reject }
}
let app: App | undefined
const visible = ref(true)
function mount<T>(setup: () => T) {
  let state!: T
  const child = defineComponent({
    setup() {
      state = setup()
      return () => null
    }
  })
  app = createApp({
    render: () => h(KeepAlive, null, { default: () => (visible.value ? h(child) : null) })
  })
  app.use(createI18n({ legacy: false, locale: 'en', messages: { zh, en } }))
  app.mount(document.body.appendChild(document.createElement('div')))
  return state
}
async function page<T>(component: Component, url = '/track/test') {
  const router = createRouter({
    history: createMemoryHistory(),
    routes: [
      { path: '/track/:page', component },
      { path: '/design/:id', component },
      { path: '/dataset/:id', component }
    ]
  })
  await router.push(url)
  const child = ref<ComponentPublicInstance>()
  const renderPage = () => h(component, { ref: child })
  app = createApp({ render: () => h(RouterView, null, { default: renderPage }) })
  app
    .use(router)
    .use(createI18n({ legacy: false, locale: 'en', messages: { zh, en } }))
    .use(ElementPlus)
  for (const name of ['ArtTable', 'ArtTableHeader', 'ArtLineChart', 'ArtSvgIcon'])
    app.component(name, () => null)
  app.mount(document.body.appendChild(document.createElement('div')))
  await nextTick()
  const instance = child.value!.$ as unknown as {
    setupState: T
    subTree: { children: Array<{ component?: { setupState: unknown } }> }
  }
  return { vm: instance.setupState, router, instance }
}

beforeEach(() => {
  appKey.value = 'A'
  days.value = 7
  visible.value = true
  vi.resetAllMocks()
  document.documentElement.classList.add('dark')
  vi.stubGlobal('innerWidth', 390)
  api.fetchTrackEventDefPage.mockResolvedValue({ records: [] })
  api.fetchTrackReplayEvents.mockResolvedValue([])
})
afterEach(() => {
  app?.unmount()
  app = undefined
  sessionStorage.clear()
  document.body.replaceChildren()
  vi.useRealTimers()
  document.documentElement.classList.remove('dark')
  vi.unstubAllGlobals()
})

interface DesignPage {
  ready: boolean
  loadFailed: boolean
  past: string[]
  future: string[]
  draft: string
  chat: { greeting: string; onlyInA?: string }
  undo: () => void
  redo: () => void
  recover: (raw: string) => void
  load: () => Promise<void>
  save: () => Promise<void>
}

describe('AI 编辑与生成任务', () => {
  it('真实聊天组件切换历史后发送并停止，回放操作重新可用', async () => {
    api.fetchAiModelPage.mockResolvedValue({ records: [] })
    api.fetchAiKnowledgePage.mockResolvedValue({ records: [] })
    api.fetchAiSessionPage.mockResolvedValue({ records: [] })
    const old = deferred<unknown>()
    api.fetchAiMessageList
      .mockReturnValueOnce(old.promise)
      .mockResolvedValueOnce([{ role: 'user', content: 'B' }])
    api.fetchAiChatStream.mockResolvedValue(new AbortController())
    api.fetchAiChatRegenerate.mockResolvedValue(new AbortController())
    api.fetchAiChatStop.mockResolvedValue(undefined)
    const { vm } = await page<{
      selectSession: (row: { id: string }) => Promise<void>
      messages: { pending?: boolean; content: string; requestId?: string }[]
      input: string
      send: () => Promise<void>
      regenerate: (msg: object, id: string) => Promise<void>
      stopStream: () => void
    }>(ChatPanel)
    const pending = vm.selectSession({ id: 'A' })
    await vm.selectSession({ id: 'B' })
    old.resolve([{ role: 'user', content: 'A' }])
    await pending
    expect(vm.messages[0].content).toBe('B')
    vm.input = 'follow up'
    await vm.send()
    const reply = vm.messages.at(-1)!
    expect(reply.pending).toBe(true)
    vm.stopStream()
    await nextTick()
    expect(reply.pending).toBe(false)
    expect(api.fetchAiChatStop).toHaveBeenCalledWith(reply.requestId)
    expect(api.fetchAiChatStream.mock.calls[0][0].sessionId).toBe('B')
    const firstId = reply.requestId
    await vm.regenerate(reply, '42')
    expect(reply.requestId).not.toBe(firstId)
    expect(api.fetchAiChatRegenerate.mock.calls[0][0]).toMatchObject({
      requestId: reply.requestId,
      messageId: '42'
    })
    vm.stopStream()
    expect(api.fetchAiChatStop.mock.calls).toEqual([[firstId], [reply.requestId]])
  })
  it('英文暗色窄屏数据集空提交显示字段错误，加载失败可重试，非法选表不能提交', async () => {
    // jsdom 没有排版引擎，auto 标签的宽度无法由 Element Plus 实测。
    const readStyle = window.getComputedStyle.bind(window)
    vi.spyOn(window, 'getComputedStyle').mockImplementation((el, pseudo) => {
      const style = readStyle(el, pseudo)
      if (el.classList.contains('el-form-item__label')) {
        return new Proxy(style, {
          get(target, key) {
            if (key === 'width') return '100px'
            const value = Reflect.get(target, key, target)
            return typeof value === 'function' ? value.bind(target) : value
          }
        })
      }
      return style
    })
    api.fetchAiDatasetDetail.mockResolvedValue({ id: '2', name: 'demo' })
    api.fetchAiDatasourcePage.mockResolvedValue({ records: [{ id: 'A', name: 'A' }] })
    api.fetchAiTerminologyPage.mockResolvedValue([])
    api.fetchDatasetTables.mockResolvedValue({})
    api.fetchAiDatasourceTables
      .mockRejectedValueOnce(new Error('offline'))
      .mockResolvedValueOnce(['valid'])
    const { vm } = await page<{
      initializing: boolean
      tableForm: { datasourceId: string }
      selectedTables: string[]
      loadSchema: () => Promise<void>
      saveTables: () => Promise<void>
    }>(DatasetConfig, '/dataset/2')
    await vi.waitFor(() => expect(vm.initializing).toBe(false))
    await vm.saveTables()
    await vi.waitFor(() =>
      expect(document.querySelector('.el-form-item__error')?.textContent).toBe(
        en.aiDatasetConfig.datasourceRequired
      )
    )
    vm.tableForm.datasourceId = 'A'
    await vm.loadSchema()
    await nextTick()
    expect(document.querySelector('.el-alert')?.textContent).toContain(en.common.session.retry)
    await vm.loadSchema()
    vm.selectedTables = ['no']
    await vm.saveTables()
    expect(api.fetchSaveDatasetTables).not.toHaveBeenCalled()
    vm.selectedTables = ['valid']
    await vm.saveTables()
    expect(api.fetchSaveDatasetTables).toHaveBeenCalledWith(
      expect.objectContaining({ datasourceId: 'A', tables: ['valid'] })
    )
  })
  it('优化 A 关闭后切换 B，迟到的 A 不能修改 B 或借用 B 的编号保存', async () => {
    const a = deferred<string>()
    api.fetchOptimizeAiPrompt
      .mockReturnValueOnce(a.promise)
      .mockResolvedValueOnce({ content: 'new B' })
    const target = { id: 2, version: 4, content: 'B' }
    api.fetchAiPromptPage.mockResolvedValue({ records: [target] })
    const p = mount(() => usePromptOptimization(() => ({ pageNum: 1 }), vi.fn()))
    const old = p.optimize({ id: 1, content: 'A' })
    p.optVisible.value = false
    await p.optimize(target)
    a.resolve('new A')
    await old
    expect(p.optResult.value).toBe('new B')
    expect(p.changes.value?.some((part) => part.added)).toBe(true)
    await p.adoptOptimize()
    expect(api.fetchSaveAiPrompt).toHaveBeenCalledWith({ id: 2, content: 'new B' })
  })
  it('复核中关闭、版本变化和同编号重开都拒绝旧的采纳请求', async () => {
    const check = deferred<unknown>()
    api.fetchOptimizeAiPrompt.mockResolvedValue('new')
    api.fetchAiPromptPage
      .mockReturnValueOnce(check.promise)
      .mockResolvedValueOnce({ records: [{ id: 1, version: 3 }] })
    const p = mount(() => usePromptOptimization(() => ({}), vi.fn()))
    const target = { id: 1, version: 2 }
    await p.optimize(target)
    const saving = p.adoptOptimize()
    p.optVisible.value = false
    await p.optimize(target)
    check.resolve({ records: [target] })
    await saving
    expect(p.optVisible.value).toBe(true)
    await p.adoptOptimize()
    expect(p.conflict.value).toBe(true)
    expect(api.fetchSaveAiPrompt).not.toHaveBeenCalled()
  })

  function session() {
    const id = ref<string | number | null>('A')
    const input = ref('draft A')
    const box = document.createElement('div')
    const messages = ref<Array<{ requestId: string; pending?: boolean; state?: GenerationState }>>(
      []
    )
    const stop = vi.fn(async () => {})
    const state = mount(() => useAiSession(id, messages, () => box, stop, input))
    return { ...state, id, input, box, messages, stop }
  }
  it('历史按会话和代次提交，A → B → A 不接受旧成功和旧失败，草稿与滚动位置隔离', async () => {
    const s = session()
    const a = deferred<Array<{ requestId: string }>>()
    const b = deferred<Array<{ requestId: string }>>()
    s.box.scrollTop = 41
    const first = s.history('A', () => a.promise)
    s.id.value = 'B'
    expect(s.input.value).toBe('')
    const second = s.history('B', () => b.promise)
    s.id.value = 'A'
    await s.history('A', async () => [{ requestId: 'new' }])
    a.resolve([{ requestId: 'old' }])
    b.reject(new Error('late'))
    await Promise.all([first, second])
    expect(s.messages.value).toEqual([{ requestId: 'new' }])
    expect(s.input.value).toBe('draft A')
    expect(s.box.scrollTop).toBe(41)
    expect(s.historyError.value).toBe(false)
  })
  it('控制器迟到仍会取消，停止幂等，旧流不能终结下一条消息', async () => {
    const s = session()
    const pending = deferred<AbortController>()
    let old!: AiSseHandlers
    const onChunk = vi.fn()
    s.messages.value = [{ requestId: 'first' }, { requestId: 'second' }]
    const [first, second] = s.messages.value
    const running = s.generate(
      first,
      (h) => {
        old = h
        return pending.promise
      },
      { onChunk }
    )
    s.stopStream()
    s.stopStream()
    expect(first).toMatchObject({ pending: false, state: 'cancelled' })
    expect(s.stop).toHaveBeenCalledTimes(1)
    expect(s.stop).toHaveBeenCalledWith('first')
    const controller = new AbortController()
    const next = new AbortController()
    await s.generate(second, async () => next, {})
    old.onChunk?.('late')
    old.onDone?.()
    pending.resolve(controller)
    await running
    expect(onChunk).not.toHaveBeenCalled()
    expect(controller.signal.aborted).toBe(true)
    expect(second.pending).toBe(true)
    expect(s.streaming.value).toBe(true)
    s.id.value = 'B'
    expect(next.signal.aborted).toBe(true)
    expect(second).toMatchObject({ state: 'interrupted', pending: false })
    expect(s.messages.value).toEqual([])
  })
  it('失败、正常完成、缓存页失活都清理对应 pending', async () => {
    const s = session()
    s.messages.value = [{ requestId: '1' }]
    const msg = s.messages.value[0]
    await s.generate(
      msg,
      async () => {
        throw new Error('bad')
      },
      {}
    )
    expect(msg).toMatchObject({ state: 'failed', pending: false })
    await s.generate(
      msg,
      async (h) => {
        h.onDone?.()
        return new AbortController()
      },
      {}
    )
    expect(msg).toMatchObject({ state: 'success', pending: false })
    await s.generate(msg, async () => new AbortController(), {})
    visible.value = false
    await nextTick()
    expect(msg).toMatchObject({ state: 'interrupted', pending: false })
  })

  it('切源即清表和描述，保留各自草稿，迟到的 Schema 不得覆盖新源', async () => {
    const source = ref('A')
    const state = mount(() => useDatasetSchema(source))
    const pending = deferred<string[]>()
    api.fetchAiDatasourceTables
      .mockResolvedValueOnce(['same'])
      .mockReturnValueOnce(pending.promise)
      .mockResolvedValueOnce({ tables: ['same', 'C'] })
      .mockResolvedValueOnce(['same'])
    await state.loadSchema({ tables: ['same', 'gone'], bizDesc: 'A' })
    expect(state.selectedTables.value).toEqual(['same'])
    source.value = 'B'
    const old = state.loadSchema()
    expect(state.selectedTables.value).toEqual([])
    expect(state.canSave.value).toBe(false)
    source.value = 'C'
    await state.loadSchema()
    pending.resolve(['B'])
    await old
    expect(state.tableOptions.value.map((t) => t.key)).toEqual(['same', 'C'])
    expect(state.bizDesc.value).toBe('')
    expect(state.selectedTables.value).toEqual([])
    state.selectedTables.value = ['B']
    expect(state.canSave.value).toBe(false)
    source.value = 'A'
    await state.loadSchema()
    expect(state.selectedTables.value).toEqual(['same'])
    expect(state.bizDesc.value).toBe('A')
  })
  it('设计页取消切换保留历史，确认后加载中和失败时旧历史都不能恢复保存权限', async () => {
    const next = deferred<unknown>()
    api.fetchAiAppDetail
      .mockResolvedValueOnce({ id: '1', appType: 'chat' })
      .mockReturnValueOnce(next.promise)
    const { vm, router } = await page<DesignPage>(AppDesign, '/design/1')
    await vi.waitFor(() => expect(vm.ready).toBe(true))
    vm.chat.greeting = 'one'
    await nextTick()
    vm.chat.greeting = 'two'
    await nextTick()
    vm.undo()
    await nextTick()
    expect(vm.past).toHaveLength(1)
    expect(vm.future).toHaveLength(1)
    const key = JSON.stringify(['ai-workflow', null, null, '1'])
    const original = sessionStorage.getItem(key)
    expect(original).toContain('one')
    vi.spyOn(ElMessageBox, 'confirm').mockRejectedValueOnce('cancel').mockResolvedValue('confirm')
    await router.push('/design/2')
    expect(router.currentRoute.value.params.id).toBe('1')
    expect(vm.past).toHaveLength(1)
    await router.push('/design/2')
    expect(api.fetchAiAppDetail).toHaveBeenLastCalledWith('2')
    expect(vm.past).toEqual([])
    expect(vm.future).toEqual([])
    vm.undo()
    vm.redo()
    await vm.save()
    next.reject(new Error('offline'))
    await vi.waitFor(() => expect(vm.loadFailed).toBe(true))
    vm.undo()
    vm.redo()
    await vm.save()
    expect(vm.ready).toBe(false)
    expect(api.fetchSaveAiAppDsl).not.toHaveBeenCalled()
    expect(sessionStorage.getItem(key)).toBe(original)

    api.fetchAiAppDetail.mockResolvedValueOnce({ id: '2', appType: 'chat', dsl: '{' })
    await vm.load()
    expect(vm.ready).toBe(false)
    vm.recover('{"mode":"chat","chat":{}}')
    await vm.save()
    expect(api.fetchSaveAiAppDsl).toHaveBeenCalledExactlyOnceWith(
      expect.objectContaining({ id: '2' })
    )
  })

  it('设计页恢复 Chat 草稿及撤销重做时整体替换字段，保存正文只保留当前快照', async () => {
    const dsl = '{"mode":"chat","chat":{"onlyInA":"A"}}'
    const draft = '{"mode":"chat","chat":{}}'
    sessionStorage.setItem(JSON.stringify(['ai-workflow', null, null, '1']), draft)
    api.fetchAiAppDetail.mockResolvedValueOnce({ id: '1', appType: 'chat', dsl })
    const { vm } = await page<DesignPage>(AppDesign, '/design/1')
    await vi.waitFor(() => expect(vm.ready).toBe(true))
    expect(vm.chat.onlyInA).toBe('A')
    expect(vm.draft).toBe(draft)
    vm.recover(vm.draft)
    await nextTick()
    expect(vm.chat).not.toHaveProperty('onlyInA')
    vm.chat.onlyInA = 'new'
    await nextTick()
    vm.undo()
    expect(vm.chat).not.toHaveProperty('onlyInA')
    vm.redo()
    expect(vm.chat.onlyInA).toBe('new')
    vm.undo()
    await vm.save()
    const [payload] = api.fetchSaveAiAppDsl.mock.calls[0]
    expect(payload.dsl).toBe(payload.dslJson)
    expect(JSON.parse(payload.dsl).chat).not.toHaveProperty('onlyInA')
    expect(JSON.parse(payload.dsl).chat).toMatchObject({ greeting: '', presets: [] })
  })

  it('工作流拒绝损坏或悬空的 DSL，撤销、重做、保存期间编辑和恢复均基于快照', async () => {
    const original = '{"nodes":[],"edges":[]}'
    const changed = '{"nodes":[{"id":"n","type":"start"}],"edges":[]}'
    const text = ref(original)
    const d = mount(() =>
      useWorkflowDraft(
        () => text.value,
        (raw) => {
          if (!validDsl(raw, false)) return false
          text.value = raw
          return true
        }
      )
    )
    d.initialize('test', false)
    expect(d.restore('{')).toBe(false)
    expect(d.restore('{"nodes":[],"edges":[{"source":"X","target":"Y"}]}')).toBe(false)
    expect(d.ready.value).toBe(false)
    d.initialize('test', true)
    text.value = changed
    await nextTick()
    expect(d.dirty.value).toBe(true)
    d.undo()
    expect(text.value).toBe(original)
    d.redo()
    d.markSaved(original)
    expect(d.dirty.value).toBe(true)
    const event = new Event('beforeunload', { cancelable: true })
    window.dispatchEvent(event)
    expect(event.defaultPrevented).toBe(true)
    text.value = original
    d.initialize('test', true)
    expect(d.draft.value).toBe(changed)
    d.restore(d.draft.value)
    d.markSaved(changed)
    expect(d.dirty.value).toBe(false)
    expect(sessionStorage.getItem('test')).toBeNull()
  })
})

describe('Track 查询与可见抽屉', () => {
  it('过期成功、失败、finally 都不能更改新请求，查询参数变化立即作废', async () => {
    const query = mount(() => useTrackQuery(() => appKey.value))
    const a = deferred<string>(),
      b = deferred<string>(),
      c = deferred<string>()
    const commit = vi.fn(),
      fail = vi.fn()
    const first = query.run(() => a.promise, commit, fail)
    const second = query.run(() => b.promise, commit, fail)
    const third = query.run(() => c.promise, commit, fail)
    a.resolve('A')
    b.reject(new Error('B'))
    await Promise.all([first, second])
    expect(commit).not.toHaveBeenCalled()
    expect(fail).not.toHaveBeenCalled()
    expect(query.loading.value).toBe(true)
    c.resolve('C')
    await third
    expect(commit).toHaveBeenCalledExactlyOnceWith('C')
    expect(query.loading.value).toBe(false)
    const old = query.run(async () => 'late', commit)
    appKey.value = 'B'
    await old
    expect(commit).toHaveBeenCalledTimes(1)
  })
  it('慢轮询不重叠，失活暂停，激活只补一次', async () => {
    vi.useFakeTimers()
    const p = deferred<string>()
    const query = mount(() => useTrackQuery(() => appKey.value))
    const request = vi.fn().mockReturnValueOnce(p.promise).mockResolvedValue('ok')
    query.auto(() => query.run(request, vi.fn()), 5000)
    await vi.advanceTimersByTimeAsync(12000)
    expect(request).toHaveBeenCalledTimes(1)
    p.resolve('ok')
    await vi.advanceTimersByTimeAsync(5000)
    expect(request).toHaveBeenCalledTimes(2)
    visible.value = false
    await nextTick()
    await vi.advanceTimersByTimeAsync(20000)
    expect(request).toHaveBeenCalledTimes(2)
    visible.value = true
    await nextTick()
    expect(request).toHaveBeenCalledTimes(3)
  })
  it('挂载问数页，重复提交、切应用、继续编辑均不改变已执行条件或跳转归属', async () => {
    const { vm, router } = await page<{
      question: string
      submit: () => Promise<void>
      askSample: (q: string) => void
      executed: { days: number; question: string }
      result: { summary: string }
      goReplay: (row: { sessionId: string }) => void
    }>(Ask)
    const old = deferred<unknown>()
    api.fetchTrackAsk
      .mockReturnValueOnce(old.promise)
      .mockResolvedValueOnce({ summary: 'B', intent: 'overview', resultType: 'metrics' })
    vm.question = 'first'
    const pending = vm.submit()
    vm.askSample('sample')
    await vm.submit()
    expect(api.fetchTrackAsk).toHaveBeenCalledTimes(1)
    appKey.value = 'B'
    vm.question = 'second'
    await vm.submit()
    vm.question = 'third'
    days.value = 30
    old.resolve({ summary: 'A' })
    await pending
    expect(vm.result.summary).toBe('B')
    expect(vm.executed).toMatchObject({ days: 7, question: 'second', appKey: 'B' })
    const push = vi.spyOn(router, 'push')
    vm.goReplay({ sessionId: 'r' })
    expect(push).toHaveBeenCalledWith({
      path: '/track/replay',
      query: { sessionId: 'r', appKey: 'B' }
    })
  })
  it('空间视口只提交最后一个范围，切应用立即清空选点和结果', async () => {
    vi.useFakeTimers()
    const { vm } = await page<{
      search: () => Promise<void>
      onSelectPoint: (p: { lon: number; lat: number; sessionId: string }) => void
      onViewport: (v: { bbox: string; zoom: number }) => void
      selected: unknown
      result: unknown
    }>(Spatial)
    const point = { lon: 1, lat: 2, sessionId: 's' }
    api.fetchTrackSpatial.mockResolvedValue({ points: [point], mode: 'points' })
    await vm.search()
    vm.onSelectPoint(point)
    expect(vm.selected).toBeTruthy()
    vm.onViewport({ bbox: '0,0,1,2', zoom: 4 })
    vm.onViewport({ bbox: '0,0,3.0000001,4', zoom: 4 })
    expect(vm.selected).toBeNull()
    await vi.advanceTimersByTimeAsync(200)
    expect(api.fetchTrackSpatial).toHaveBeenCalledTimes(2)
    expect(api.fetchTrackSpatial).toHaveBeenLastCalledWith(
      expect.objectContaining({ bbox: '0,0,3,4' })
    )
    appKey.value = 'B'
    expect(vm.result).toBeNull()
  })
  it('连续深链接和历史前进后退复用抽屉实例，切身份销毁旧播放器，相同身份不重置', async () => {
    const detail = (key: string) => ({ replay: { appKey: key }, blocks: [{ seq: 0 }] })
    const old = deferred<unknown>()
    api.fetchTrackReplayDetail
      .mockResolvedValueOnce(detail('A'))
      .mockReturnValueOnce(old.promise)
      .mockResolvedValue(detail('B'))
    api.fetchTrackReplayData.mockResolvedValue([
      { type: 4, timestamp: 1 },
      { type: 2, timestamp: 2, data: {} }
    ])
    const { router, instance } = await page(Replay, '/track/replay?appKey=A&sessionId=1')
    const drawer = instance.subTree.children.find(
      (c) => c.component?.setupState && 'onOpened' in (c.component.setupState as object)
    )?.component
    const state = drawer?.setupState as { onOpened: () => Promise<void>; meta: { appKey: string } }
    await state.onOpened()
    await router.push('/track/replay?appKey=A&sessionId=2')
    await nextTick()
    expect(api.destroy).toHaveBeenCalledTimes(1)
    await router.push('/track/replay?appKey=B&sessionId=2')
    await nextTick()
    old.resolve(detail('A'))
    await nextTick()
    expect(state.meta.appKey).toBe('B')
    await state.onOpened()
    expect(api.fetchTrackReplayDetail).toHaveBeenCalledTimes(3)
    router.back()
    await vi.waitFor(() => expect(api.fetchTrackReplayDetail).toHaveBeenCalledTimes(4))
    router.forward()
    await vi.waitFor(() => expect(api.fetchTrackReplayDetail).toHaveBeenCalledTimes(5))
    expect(api.fetchTrackReplayDetail).toHaveBeenLastCalledWith({ sessionId: '2' })
  })
})

describe('地图资源归属', () => {
  it('OL 在卸载后返回也立即销毁，重复处置不重复执行', async () => {
    const lifetime = mount(useMapLifetime)
    const destroy = vi.fn()
    const late = deferred<{ destroy: () => void }>()
    const load = lifetime.acquire(late.promise)
    app?.unmount()
    app = undefined
    late.resolve({ destroy })
    expect(await load).toBeUndefined()
    lifetime.dispose()
    expect(destroy).toHaveBeenCalledTimes(1)
  })
  it('实验室底图或模型异常时逆序回收处理器与 Viewer，旧任务清理不影响新场景', () => {
    const first = createMapLifetime()
    const second = createMapLifetime()
    const order: string[] = []
    const current = vi.fn()
    first.own(() => order.push('viewer'))
    first.own(() => {
      order.push('handler')
      throw new Error('handler failed')
    })
    second.own(current)
    first.dispose()
    first.dispose()
    expect(order).toEqual(['handler', 'viewer'])
    expect(current).not.toHaveBeenCalled()
    second.dispose()
    expect(current).toHaveBeenCalledTimes(1)
  })
  function world() {
    const models = vi.fn()
    const sources = vi.fn()
    const terrain = vi.fn()
    const primitives = { add: vi.fn() }
    const dataSources = { add: vi.fn(), remove: vi.fn() }
    const scene = { primitives, globe: {}, requestRender: vi.fn(), terrainProvider: 'flat' }
    const viewer = { scene, dataSources, isDestroyed: vi.fn(() => false) }
    const mod = {
      Resource: class {},
      Cesium3DTileset: { fromUrl: models },
      CesiumTerrainProvider: { fromUrl: terrain },
      GeoJsonDataSource: { load: sources },
      Color: { fromCssColorString: () => ({ withAlpha: vi.fn() }) },
      Matrix4: { IDENTITY: { clone: vi.fn() } }
    }
    return {
      models,
      sources,
      terrain,
      scene,
      viewer,
      primitives,
      dataSources,
      mod: mod as unknown as CesiumMod,
      instance: viewer as unknown as CesiumViewer
    }
  }
  it('并发同图层只加载一次，切场景后旧 Primitive 不挂载且立即销毁，队列清零', async () => {
    const w = world(),
      queue = createLayerQueue()
    let live = true
    const model = { destroy: vi.fn(), isDestroyed: () => false }
    w.models.mockResolvedValue(model)
    const spec = {
      url: 'https://example.invalid/model',
      heightOffset: 0,
      maximumScreenSpaceError: 1
    }
    const start = async () => {
      await loadCesiumTileset(w.mod, w.instance, spec, () => live)
    }
    const a = queue.run('1:layer', start)
    const b = queue.run('1:layer', start)
    expect(queue.size()).toBe(1)
    expect(w.models).toHaveBeenCalledTimes(1)
    live = false
    await Promise.all([a, b])
    expect(model.destroy).toHaveBeenCalledTimes(1)
    expect(w.primitives.add).not.toHaveBeenCalled()
    expect(queue.size()).toBe(0)
    live = true
    w.models.mockResolvedValueOnce({ destroy: vi.fn(), isDestroyed: () => false })
    await queue.run('2:layer', start)
    expect(w.primitives.add).toHaveBeenCalledTimes(1)
  })
  it('GeoJSON 解析或 add 期间过期都不会遗留数据源，迟到的地形不覆盖新开关', async () => {
    const w = world()
    let live = true
    const source = { entities: { values: [] } }
    const features = [
      {
        id: 'id',
        type: 'Feature',
        properties: { visible: true, kind: 'point' },
        geometry: { type: 'Point', coordinates: [1, 2] }
      }
    ] as Parameters<typeof syncCesiumSketch>[2]
    w.sources.mockResolvedValue(source)
    const load = () =>
      syncCesiumSketch(w.mod, w.instance, features, 'tianditu', undefined, () => live)
    const old = load()
    live = false
    await old
    expect(w.dataSources.add).not.toHaveBeenCalled()
    live = true
    w.dataSources.add.mockImplementationOnce(() => {
      live = false
      return Promise.resolve(source)
    })
    await load()
    expect(w.dataSources.remove).toHaveBeenCalledWith(source, true)
    live = true
    w.terrain.mockResolvedValue('old')
    const terrain = setCesiumTerrain(w.mod, w.instance, true, 'terrain', () => live)
    live = false
    expect(await terrain).toBe(false)
    expect(w.scene.terrainProvider).toBe('flat')
  })
})

describe('Cloud 刷新与日志配置', () => {
  it('真实安全页面 500 后仍显示上次数据、失败原因和可操作的重试入口', async () => {
    const data = {
      auditChain: { available: false },
      protectedPathCount: 5,
      exactRules: [],
      prefixRules: []
    }
    api.fetchCloudSecurity
      .mockResolvedValueOnce(data)
      .mockRejectedValueOnce({ status: 500, message: 'service offline' })
      .mockResolvedValueOnce(data)
    const { vm } = await page<{
      security: unknown
      loadSecurity: () => Promise<void>
      loading: boolean
    }>(CloudSecurity)
    await vi.waitFor(() => expect(vm.loading).toBe(false))
    await vm.loadSecurity()
    await nextTick()
    expect(vm.security).toMatchObject({ protectedPathCount: 5 })
    const alert = document.querySelector('.cloud-page > .el-alert')
    expect(alert?.textContent).toContain('service offline')
    const retry = alert?.querySelector('button')
    expect(retry?.textContent).toContain(en.pages.cloud.common.retry)
    retry?.click()
    await vi.waitFor(() => expect(document.querySelector('.cloud-page > .el-alert')).toBeNull())
  })
  it('保留旧值时标记过期，失败和 TTL 到期后重新激活自动刷新', async () => {
    vi.useFakeTimers()
    const request = vi
      .fn()
      .mockResolvedValueOnce(1)
      .mockRejectedValueOnce({ status: 403 })
      .mockResolvedValue(2)
    const data = ref(0)
    const state = mount(() =>
      useCloudRefresh(request, (value) => {
        data.value = value
      })
    )
    await vi.advanceTimersByTimeAsync(0)
    expect(data.value).toBe(1)
    const last = state.lastSuccess.value
    await state.refresh()
    expect(state.loadError.value).toBe(en.reliability.forbidden)
    expect(state.stale.value).toBe(true)
    expect(state.lastSuccess.value).toBe(last)
    expect(data.value).toBe(1)
    const activate = async () => {
      visible.value = false
      await nextTick()
      visible.value = true
      await nextTick()
      await vi.advanceTimersByTimeAsync(0)
    }
    await activate()
    expect(data.value).toBe(2)
    expect(state.stale.value).toBe(false)
    await activate()
    expect(request).toHaveBeenCalledTimes(3)
    await vi.advanceTimersByTimeAsync(CLOUD_TTL)
    expect(state.stale.value).toBe(true)
    await activate()
    expect(request).toHaveBeenCalledTimes(4)
  })
  it('日志实例、前缀、关闭和旧 finally 均不互串，响应实例不匹配时拒收', async () => {
    const s = mount(useInstanceLoggers)
    const old = deferred<unknown>(),
      latest = deferred<unknown>()
    const a = { serviceId: 'one', instanceId: '1' },
      b = { serviceId: 'two', instanceId: '1' }
    api.fetchCloudInstanceLoggers
      .mockReturnValueOnce(old.promise)
      .mockReturnValueOnce(latest.promise)
    const first = s.open(a)
    const second = s.open(b)
    old.resolve({ ...a, loggers: [{ name: 'old' }] })
    await first
    expect(s.loggersLoading.value).toBe(true)
    expect(s.loggerMeta.value).toBeNull()
    latest.resolve({
      ...b,
      loggers: [{ name: 'new', configuredLevel: null, effectiveLevel: 'INFO' }]
    })
    await second
    expect(s.draftLevels.value.new).toBe(INHERIT_SENTINEL)
    expect(s.changed(s.loggers.value[0])).toBe(false)
    await s.applyLoggerLevel(s.loggers.value[0])
    expect(api.updateCloudInstanceLogger).not.toHaveBeenCalled()
    s.loggerPrefix.value = 'test'
    expect(s.loggers.value).toEqual([])
    api.fetchCloudInstanceLoggers.mockResolvedValueOnce({ ...a, loggers: [] })
    await s.loadLoggers()
    expect(s.loggerError.value).toBe(en.reliability.instanceChanged)
    const last = deferred<unknown>()
    api.fetchCloudInstanceLoggers.mockReturnValueOnce(last.promise)
    const closing = s.loadLoggers()
    s.drawerVisible.value = false
    last.reject(new Error('old'))
    await closing
    expect(s.loggerError.value).toBe('')
    expect(s.loggerMeta.value).toBeNull()
  })
  it.each(['confirm', 'cancel'])(
    '日志确认期间过期，%s 后释放锁，新鲜后才能继承',
    async (action) => {
      const stale = ref(false)
      const s = mount(() => useInstanceLoggers(() => stale.value))
      const target = { serviceId: 'one', instanceId: '1' }
      const row = { name: 'root', configuredLevel: 'INFO', effectiveLevel: 'INFO' }
      api.fetchCloudInstanceLoggers.mockResolvedValue({ ...target, loggers: [row] })
      api.updateCloudInstanceLogger.mockResolvedValue({
        ...target,
        loggerName: 'root',
        applied: true
      })
      const pending = deferred<'confirm'>()
      const confirm = vi
        .spyOn(ElMessageBox, 'confirm')
        .mockReturnValueOnce(pending.promise)
        .mockResolvedValue('confirm')
      await s.open(target)
      s.draftLevels.value.root = INHERIT_SENTINEL
      const first = s.applyLoggerLevel(s.loggers.value[0])
      expect(s.applyingLogger.value).toBe('root')
      stale.value = true
      if (action === 'confirm') pending.resolve('confirm')
      else pending.reject('cancel')
      await first
      expect(s.applyingLogger.value).toBe('')
      await s.applyLoggerLevel(s.loggers.value[0])
      expect(confirm).toHaveBeenCalledOnce()
      expect(api.updateCloudInstanceLogger).not.toHaveBeenCalled()
      stale.value = false
      await s.applyLoggerLevel(s.loggers.value[0])
      expect(api.updateCloudInstanceLogger).toHaveBeenCalledExactlyOnceWith('one', '1', {
        loggerName: 'root',
        configuredLevel: null
      })
    }
  )

  it('确认期间换实例禁止提交，对显式配置选择继承时发送 null', async () => {
    const s = mount(useInstanceLoggers)
    const a = { serviceId: 'one', instanceId: '1' },
      b = { serviceId: 'one', instanceId: '2' }
    const row = { name: 'root', configuredLevel: 'INFO', effectiveLevel: 'INFO' }
    api.fetchCloudInstanceLoggers
      .mockResolvedValueOnce({ ...a, loggers: [row] })
      .mockResolvedValue({ ...b, loggers: [row] })
    const confirm = deferred<'confirm'>()
    vi.spyOn(ElMessageBox, 'confirm')
      .mockReturnValueOnce(confirm.promise)
      .mockResolvedValue('confirm')
    await s.open(a)
    s.draftLevels.value.root = 'DEBUG'
    const old = s.applyLoggerLevel(s.loggers.value[0])
    await s.open(b)
    confirm.resolve('confirm')
    await old
    expect(api.updateCloudInstanceLogger).not.toHaveBeenCalled()
    s.draftLevels.value.root = INHERIT_SENTINEL
    api.updateCloudInstanceLogger.mockResolvedValue({ ...b, loggerName: 'root', applied: true })
    await s.applyLoggerLevel(s.loggers.value[0])
    expect(api.updateCloudInstanceLogger).toHaveBeenCalledExactlyOnceWith('one', '2', {
      loggerName: 'root',
      configuredLevel: null
    })
  })
  it('同一日志器永久写入迟到，关抽屉且总览过期后已生效的临时写入仍按时恢复继承', async () => {
    vi.useFakeTimers()
    vi.spyOn(ElMessageBox, 'confirm').mockResolvedValue('confirm')
    const stale = ref(false)
    const s = mount(() => useInstanceLoggers(() => stale.value))
    const target = { serviceId: 'service', instanceId: '1' }
    const rows = (configuredLevel: string | null) => ({
      ...target,
      loggers: [{ name: 'test', configuredLevel, effectiveLevel: 'INFO' }]
    })
    const applied = { ...target, loggerName: 'test', applied: true }
    const first = deferred<unknown>()
    const second = deferred<unknown>()
    api.fetchCloudInstanceLoggers
      .mockResolvedValueOnce(rows('INFO'))
      .mockResolvedValueOnce(rows(null))
      .mockResolvedValue(rows('DEBUG'))
    api.updateCloudInstanceLogger
      .mockReturnValueOnce(first.promise)
      .mockReturnValueOnce(second.promise)
      .mockResolvedValue(applied)
    await s.open(target)
    s.draftLevels.value.test = INHERIT_SENTINEL
    const permanent = s.applyLoggerLevel(s.loggers.value[0])
    await vi.advanceTimersByTimeAsync(0)
    expect(api.updateCloudInstanceLogger).toHaveBeenCalledTimes(1)
    await s.loadLoggers()
    s.restoreMinutes.value = 5
    s.draftLevels.value.test = 'DEBUG'
    const temporary = s.applyLoggerLevel(s.loggers.value[0])
    await vi.advanceTimersByTimeAsync(0)
    expect(api.updateCloudInstanceLogger).toHaveBeenCalledTimes(2)
    s.drawerVisible.value = false
    second.resolve(applied)
    await temporary
    stale.value = true
    first.resolve(applied)
    await permanent
    await vi.advanceTimersByTimeAsync(299999)
    expect(api.updateCloudInstanceLogger).toHaveBeenCalledTimes(2)
    await vi.advanceTimersByTimeAsync(1)
    expect(api.updateCloudInstanceLogger).toHaveBeenCalledTimes(3)
    expect(api.updateCloudInstanceLogger).toHaveBeenLastCalledWith('service', '1', {
      loggerName: 'test',
      configuredLevel: null
    })
  })

  it.each([true, false])(
    '恢复复核遇到更新的同键写入，等待其结果再决定是否恢复，成功=%s',
    async (applied) => {
      vi.useFakeTimers()
      vi.spyOn(ElMessageBox, 'confirm').mockResolvedValue('confirm')
      const s = mount(useInstanceLoggers)
      const target = { serviceId: 'service', instanceId: '1' }
      const initial = { ...target, loggers: [{ name: 'test', configuredLevel: 'INFO' }] }
      const current = { ...target, loggers: [{ name: 'test', configuredLevel: 'DEBUG' }] }
      const success = { ...target, loggerName: 'test', applied: true }
      const lookup = deferred<unknown>()
      const later = deferred<unknown>()
      api.fetchCloudInstanceLoggers
        .mockResolvedValueOnce(initial)
        .mockResolvedValueOnce(current)
        .mockReturnValueOnce(lookup.promise)
        .mockResolvedValue(current)
      api.updateCloudInstanceLogger
        .mockResolvedValueOnce(success)
        .mockReturnValueOnce(later.promise)
        .mockResolvedValue(success)
      await s.open(target)
      s.restoreMinutes.value = 5
      s.draftLevels.value.test = 'DEBUG'
      await s.applyLoggerLevel(s.loggers.value[0])
      await vi.advanceTimersByTimeAsync(300000)
      s.restoreMinutes.value = 0
      s.draftLevels.value.test = 'WARN'
      const pending = s.applyLoggerLevel(s.loggers.value[0])
      await vi.advanceTimersByTimeAsync(0)
      lookup.resolve(current)
      await vi.advanceTimersByTimeAsync(0)
      expect(api.updateCloudInstanceLogger).toHaveBeenCalledTimes(2)
      if (applied) later.resolve(success)
      else later.reject(new Error('offline'))
      await pending
      await vi.advanceTimersByTimeAsync(0)
      expect(api.updateCloudInstanceLogger).toHaveBeenCalledTimes(applied ? 2 : 3)
      if (!applied)
        expect(api.updateCloudInstanceLogger).toHaveBeenLastCalledWith('service', '1', {
          loggerName: 'test',
          configuredLevel: 'INFO'
        })
    }
  )

  it.each(['DEBUG', 'WARN'])('自动恢复前复核实例与现值 %s，不能覆盖后续变更', async (level) => {
    vi.useFakeTimers()
    vi.spyOn(ElMessageBox, 'confirm').mockResolvedValue('confirm')
    const s = mount(useInstanceLoggers)
    const target = { serviceId: 'service', instanceId: '1' }
    const rows = (configuredLevel: string | null) => ({
      ...target,
      loggers: [{ name: 'test', configuredLevel, effectiveLevel: 'INFO' }]
    })
    api.fetchCloudInstanceLoggers
      .mockResolvedValueOnce(rows(null))
      .mockResolvedValueOnce(rows('DEBUG'))
      .mockResolvedValue(rows(level))
    api.updateCloudInstanceLogger.mockResolvedValue({
      ...target,
      loggerName: 'test',
      applied: true
    })
    await s.open(target)
    s.restoreMinutes.value = 5
    s.draftLevels.value.test = 'DEBUG'
    await s.applyLoggerLevel(s.loggers.value[0])
    s.drawerVisible.value = false
    await vi.advanceTimersByTimeAsync(300000)
    expect(api.updateCloudInstanceLogger).toHaveBeenCalledTimes(level === 'DEBUG' ? 2 : 1)
    if (level === 'DEBUG')
      expect(api.updateCloudInstanceLogger).toHaveBeenLastCalledWith('service', '1', {
        loggerName: 'test',
        configuredLevel: null
      })
  })
})
