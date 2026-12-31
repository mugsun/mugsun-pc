import { readFileSync, readdirSync } from 'node:fs'
import { dirname, resolve } from 'node:path'
import { parse, compileStyle } from '@vue/compiler-sfc'
import { afterEach, describe, expect, it, vi } from 'vitest'
import { createApp, h, nextTick, ref, type App, type Component } from 'vue'
import { createI18n } from 'vue-i18n'
import ElementPlus from 'element-plus'
import en from '@/locales/langs/en.json'
import { useConsoleCharts } from '@/views/dashboard/console/composables/useConsoleCharts'
import { cardState, loadCard } from '@/views/dashboard/console/composables/consoleCard'
import { useWorkflowDsl } from '../../../modules/ai/views/app/workflowDsl'
import { useWorkflowDraft } from '../../../modules/ai/views/app/useWorkflowDraft'
import WorkflowChatForm from '../../../modules/ai/views/app/components/WorkflowChatForm.vue'
import WorkflowDslRepair from '../../../modules/ai/views/app/components/WorkflowDslRepair.vue'
import { useWorkflowGraph } from '../../../modules/ai/views/app/useWorkflowGraph'
import WorkflowNodeProperties from '../../../modules/ai/views/app/components/WorkflowNodeProperties.vue'
import WorkflowPalette from '../../../modules/ai/views/app/components/WorkflowPalette.vue'
import ChatPanel from '../../../modules/ai/views/assistant/ChatPanel.vue'
import AiDrawerChat from '../../../modules/ai/views/assistant/drawer/AiDrawerChat.vue'
import type { ChatMsg } from '../../../modules/ai/views/assistant/shared/chatMessages'
import type { AiSseHandlers } from '../../../modules/ai/api'

const root = resolve(__dirname, '../../..')
const consoleDir = 'src/views/dashboard/console'
const assistant = 'modules/ai/views/assistant'
const design = 'modules/ai/views/app'
const read = (file: string) => readFileSync(resolve(root, file), 'utf8')

const shells = [
  [`${consoleDir}/index.vue`, 750],
  [`${assistant}/ChatPanel.vue`, 850],
  [`${assistant}/drawer/AiDrawerChat.vue`, 850],
  [`${design}/design.vue`, 750]
] as const

describe('D4a 主壳和样式边界', () => {
  it.each(shells)('%s 保持在 %i 行内', (file, limit) => {
    expect(read(file).trimEnd().split('\n').length).toBeLessThanOrEqual(limit)
  })
  it('拆出的样式均能编译，组件和配套逻辑不再内嵌固定色值', () => {
    const directories = [
      `${consoleDir}/components`,
      `${consoleDir}/styles`,
      `${consoleDir}/composables`,
      `${assistant}/shared`,
      `${design}/components`
    ]
    const files = [
      ...shells.map(([file]) => file),
      ...directories.flatMap((dir) =>
        readdirSync(resolve(root, dir))
          .filter((f) => /\.(vue|scss|ts)$/.test(f))
          .map((file) => `${dir}/${file}`)
      ),
      `${assistant}/ChatPanelWelcome.vue`,
      ...[
        'AiDrawerHistory.vue',
        'AiDrawerSettings.vue',
        'AiDrawerWelcome.vue',
        'drawerComposer.scss'
      ].map((file) => `${assistant}/drawer/${file}`),
      ...['workflowDsl.ts', 'useWorkflowGraph.ts', 'useWorkflowRun.ts'].map(
        (file) => `${design}/${file}`
      )
    ]
    for (const file of files) {
      const source = read(file)
      expect(source, file).not.toMatch(/#(?:[0-9a-f]{3,4}|[0-9a-f]{6}|[0-9a-f]{8})\b|rgba?\(\s*\d/i)
      if (!file.endsWith('.vue')) continue
      const { descriptor, errors } = parse(source, { filename: file })
      expect(errors, file).toEqual([])
      for (const block of descriptor.styles) {
        const filename = block.src ? resolve(root, dirname(file), block.src) : resolve(root, file)
        const css = compileStyle({
          filename,
          source: block.src ? read(filename) : block.content,
          scoped: block.scoped,
          id: 'data-v-d4a',
          preprocessLang: block.lang as 'scss' | undefined
        })
        expect(css.errors, filename).toEqual([])
        expect(css.code, filename).not.toContain(':deep(')
      }
    }
  })
})

it('工作台局部刷新只允许最新代次回填，重试期间保留上次成功时间', async () => {
  const state = cardState()
  const apply = vi.fn()
  const late = Promise.withResolvers<string>()
  const old = loadCard(state, () => late.promise, apply)
  await loadCard(state, async () => 'new', apply)
  const previous = state.lastSuccess
  expect(previous).not.toBeNull()
  const retry = Promise.withResolvers<string>()
  const pending = loadCard(state, () => retry.promise, apply)
  late.resolve('old')
  await old
  expect(state.pending).toBe(true)
  expect(apply).toHaveBeenCalledExactlyOnceWith('new')
  retry.reject(new Error('offline'))
  await pending
  expect(state).toMatchObject({ failed: true, pending: false, lastSuccess: previous })
  await loadCard(state, async () => 'recovered', apply)
  expect(apply).toHaveBeenLastCalledWith('recovered')
  expect(state.failed).toBe(false)
})

const api = vi.hoisted(() => ({
  stream:
    vi.fn<(data: Record<string, unknown>, handlers: AiSseHandlers) => Promise<AbortController>>(),
  regenerate:
    vi.fn<(data: Record<string, unknown>, handlers: AiSseHandlers) => Promise<AbortController>>(),
  save: vi.fn(),
  sessions: vi.fn(async (): Promise<{ records: { id: string }[] }> => ({ records: [] })),
  history: vi.fn<() => Promise<unknown[]>>(),
  stop: vi.fn(async () => {})
}))
vi.mock('../../../modules/ai/api', () => ({
  fetchAiModelPage: async () => ({
    records: [
      { id: 1, modelName: 'off', activateFlag: 0 },
      { id: 2, modelName: 'demo' }
    ]
  }),
  fetchAiSessionPage: api.sessions,
  fetchAiKnowledgePage: async () => ({ records: [] }),
  fetchAiMessageList: api.history,
  fetchSaveAiSession: api.save,
  fetchAiChatStream: api.stream,
  fetchAiChatRegenerate: api.regenerate,
  fetchAiChatStop: api.stop
}))
vi.mock('@/utils/permission', () => ({ hasPerm: () => false }))
vi.mock('vue-element-plus-x', () => ({
  Conversations: () => null,
  Welcome: () => null,
  Prompts: () => null,
  XSender: () => null
}))
vi.mock('@/components/core/others/art-empty-state/index.vue', () => ({ default: () => null }))
vi.mock('@/components/core/base/art-svg-icon/index.vue', () => ({ default: () => null }))

let app: App | undefined
function mount<T>(component: Component) {
  const host = document.body.appendChild(document.createElement('div'))
  app = createApp(component)
  app.use(createI18n({ legacy: false, locale: 'en', messages: { en } })).use(ElementPlus)
  app.component('ArtSvgIcon', () => null)
  const instance = app.mount(host)
  return { vm: (instance.$ as unknown as { setupState: T }).setupState, host }
}
afterEach(() => {
  app?.unmount()
  app = undefined
  document.body.replaceChildren()
  vi.clearAllMocks()
})

interface ChatPage {
  modelId: number | null
  input: string
  messages: ChatMsg[]
  activeId: string | null
  createSession: () => Promise<unknown>
  selectSession: (s: { id: string; modelId?: number }) => Promise<void>
  pickModel: (id: number) => Promise<void>
  ask: (text: string) => Promise<void>
  send: () => Promise<void>
  retry: (msg: ChatMsg) => Promise<void>
  stopStream: () => void
}
describe('首发草稿归属', () => {
  async function firstSend() {
    const history = Promise.withResolvers<unknown[]>()
    api.save.mockResolvedValueOnce({ id: 'A' })
    api.history.mockReturnValueOnce(history.promise)
    api.stream.mockResolvedValue(new AbortController())
    const { vm } = mount<ChatPage>(ChatPanel)
    await nextTick()
    vm.input = '  A  '
    const sending = vm.send()
    await vi.waitFor(() => expect(api.history).toHaveBeenCalledWith('A'))
    return { vm, history, sending }
  }

  it('历史失败恢复带空格的原稿，不能留在空会话缓存', async () => {
    const { vm, history, sending } = await firstSend()
    history.reject(new Error('offline'))
    await sending
    expect(vm.activeId).toBe('A')
    expect(vm.input).toBe('  A  ')
    expect(api.stream).not.toHaveBeenCalled()
    vm.activeId = null
    expect(vm.input).toBe('')
  })
  it.each(['B', '  A  '])(
    '历史加载时的新稿 %s 即使与原文相同也保留，只发送原问题',
    async (next) => {
      const { vm, history, sending } = await firstSend()
      expect(vm.input).toBe('')
      vm.input = next
      history.resolve([])
      await sending
      expect(vm.input).toBe(next)
      expect(api.stream).toHaveBeenCalledExactlyOnceWith(
        expect.objectContaining({ sessionId: 'A', content: 'A' }),
        expect.anything()
      )
    }
  )
  it('历史失败不能覆盖新草稿', async () => {
    const { vm, history, sending } = await firstSend()
    vm.input = 'B'
    history.reject(new Error('offline'))
    await sending
    expect(vm.input).toBe('B')
    expect(api.stream).not.toHaveBeenCalled()
  })
  it('创建中重新键入相同内容属于下一条草稿', async () => {
    const save = Promise.withResolvers<unknown>()
    api.save.mockReturnValueOnce(save.promise)
    api.history.mockResolvedValueOnce([])
    api.stream.mockResolvedValue(new AbortController())
    const { vm } = mount<ChatPage>(ChatPanel)
    await nextTick()
    vm.input = 'A'
    const sending = vm.send()
    vm.input = ''
    vm.input = 'A'
    save.resolve({ id: 'first' })
    await sending
    expect(vm.input).toBe('A')
    expect(api.stream).toHaveBeenCalledOnce()
  })
  it('历史失败时尊重用户在等待期间主动清空的草稿', async () => {
    const { vm, history, sending } = await firstSend()
    vm.input = 'B'
    vm.input = ''
    history.reject(new Error('offline'))
    await sending
    expect(vm.input).toBe('')
    expect(api.stream).not.toHaveBeenCalled()
  })
  it('首发历史请求期间切出又切回同一 ID，旧操作不得再发送', async () => {
    const { vm, history, sending } = await firstSend()
    api.history.mockResolvedValueOnce([]).mockResolvedValueOnce([])
    await vm.selectSession({ id: 'B' })
    await vm.selectSession({ id: 'A' })
    vm.input = 'fresh'
    history.resolve([])
    await sending
    expect(vm.input).toBe('fresh')
    expect(api.stream).not.toHaveBeenCalled()
  })
  it.each([{}, { id: '' }])('创建缺少有效 ID 时只刷新列表，保留首发原稿 %j', async (row) => {
    api.save.mockResolvedValueOnce(row)
    const { vm } = mount<ChatPage>(ChatPanel)
    await nextTick()
    api.sessions.mockResolvedValueOnce({ records: [{ id: 'unrelated' }] })
    vm.input = 'A'
    await vm.send()
    expect(api.sessions).toHaveBeenCalledTimes(2)
    expect(api.history).not.toHaveBeenCalled()
    expect(vm.input).toBe('A')
    expect(vm.activeId).toBeNull()
    expect(api.stream).not.toHaveBeenCalled()
  })

  it('手动新建未返回 ID 时仍自动选择首条会话，历史只加载一次', async () => {
    api.save.mockResolvedValueOnce({})
    api.history.mockResolvedValueOnce([])
    const { vm } = mount<ChatPage>(ChatPanel)
    await nextTick()
    api.sessions.mockResolvedValueOnce({ records: [{ id: 'first' }] })
    await vm.createSession()
    expect(vm.activeId).toBe('first')
    expect(api.history).toHaveBeenCalledExactlyOnceWith('first')
    expect(api.stream).not.toHaveBeenCalled()
  })

  it('创建返回 ID 时跳过列表首项，直接选择新会话并发送', async () => {
    api.save.mockResolvedValueOnce({ id: 'created' })
    api.history.mockResolvedValueOnce([])
    api.stream.mockResolvedValue(new AbortController())
    const { vm } = mount<ChatPage>(ChatPanel)
    await nextTick()
    api.sessions.mockResolvedValueOnce({ records: [{ id: 'other' }, { id: 'created' }] })
    vm.input = 'A'
    await vm.send()
    expect(api.history).toHaveBeenCalledExactlyOnceWith('created')
    expect(api.stream.mock.calls[0][0]).toMatchObject({ sessionId: 'created', content: 'A' })
  })

  it('创建过程中切到其他会话，迟到结果不切回、不清稿、不发送', async () => {
    const save = Promise.withResolvers<unknown>()
    api.save.mockReturnValueOnce(save.promise)
    api.history.mockResolvedValueOnce([])
    const { vm } = mount<ChatPage>(ChatPanel)
    await nextTick()
    vm.input = 'A'
    const sending = vm.send()
    await vm.selectSession({ id: 'B' })
    vm.input = 'B'
    save.resolve({ id: 'A' })
    await sending
    expect(vm.activeId).toBe('B')
    expect(vm.input).toBe('B')
    expect(api.stream).not.toHaveBeenCalled()
  })
})

describe('抽屉按会话保存模型', () => {
  async function startDrawer() {
    api.history.mockResolvedValue([])
    api.stream.mockResolvedValue(new AbortController())
    const { vm } = mount<ChatPage>(AiDrawerChat)
    await nextTick()
    const a = { id: 'A', modelId: 3 }
    await vm.selectSession(a)
    return { vm, a }
  }

  it('A 的保存迟到不修改 B，重选 B 时按原模型发送', async () => {
    const { vm, a } = await startDrawer()
    const b = { id: 'B', modelId: 2 }
    const slow = Promise.withResolvers<void>()
    api.save.mockReturnValueOnce(slow.promise)
    const saving = vm.pickModel(1)
    expect(api.save).toHaveBeenCalledExactlyOnceWith({ id: 'A', modelId: 1 })
    await vm.selectSession(b)
    slow.resolve()
    await saving
    expect(a.modelId).toBe(1)
    expect(b.modelId).toBe(2)
    expect(vm.modelId).toBe(2)
    await vm.selectSession(a)
    await vm.selectSession(b)
    await vm.ask('check')
    expect(api.stream.mock.calls[0][0]).toMatchObject({ sessionId: 'B', modelId: 2 })
  })
  it('同一会话逆序响应只保留最后选择的模型', async () => {
    const { vm, a } = await startDrawer()
    const slow = Promise.withResolvers<void>()
    api.save.mockReturnValueOnce(slow.promise).mockResolvedValueOnce(undefined)
    const saving = vm.pickModel(1)
    await vm.pickModel(2)
    slow.resolve()
    await saving
    expect(a.modelId).toBe(2)
    expect(vm.modelId).toBe(2)
  })
})

describe.each(['panel', 'drawer'] as const)('共享聊天内核 · %s', (view) => {
  const isPanel = view === 'panel'
  async function start() {
    api.history.mockResolvedValue([])
    api.stream.mockResolvedValue(new AbortController())
    api.regenerate.mockResolvedValue(new AbortController())
    const page = mount<ChatPage>(isPanel ? ChatPanel : AiDrawerChat)
    const { vm } = page
    await nextTick()
    await vm.selectSession({ id: 'A' })
    expect(vm.modelId).toBe(isPanel ? null : 2)
    if (isPanel) {
      vm.input = 'question'
      await vm.send()
    } else await vm.ask('question')
    return { ...page, handlers: api.stream.mock.calls[0][1] }
  }
  it('SSE 渲染思考、净化后的代码与引用，失败后原位重新生成', async () => {
    const { vm, host, handlers } = await start()
    const reply = vm.messages[1]
    const first = reply.requestId
    handlers.onEvent?.('metadata', JSON.stringify({ messageId: '42' }))
    handlers.onThink?.('reason')
    handlers.onChunk?.('\x60\x60\x60js\nlet x=0\n\x60\x60\x60')
    handlers.onUsage?.({ totalTokens: 10, modelName: 'test-model' })
    handlers.onRefs?.({ refs: [{ content: 'example', source: 'doc', score: 0.12345 }] })
    handlers.onError?.('offline')
    await nextTick()
    expect(reply).toMatchObject({
      id: '42',
      state: 'failed',
      persisted: true,
      tokens: 10,
      modelName: 'test-model'
    })
    expect(host.querySelector('pre')?.textContent).toContain('reason')
    expect(host.textContent).toContain('0.123')
    expect(host.textContent).toContain('example')
    expect(host.querySelector<HTMLButtonElement>('[data-ai-copy]')?.tabIndex).toBe(0)
    const button = host.querySelector<HTMLButtonElement>('.el-alert button')
    expect(button?.textContent?.trim()).toBe(en.aiDrawer.retry)
    button!.click()
    await vi.waitFor(() => expect(api.regenerate).toHaveBeenCalledOnce())
    expect(api.stream).toHaveBeenCalledOnce()
    expect(vm.messages).toHaveLength(2)
    expect(vm.messages[1]).toBe(reply)
    expect(reply.requestId).not.toBe(first)
    expect(reply.refs).toBeUndefined()
    expect(reply.content).toBe('')
    handlers.onChunk?.('stale')
    const [params, next] = api.regenerate.mock.calls[0]
    expect(params).toMatchObject({ sessionId: 'A', messageId: '42', requestId: reply.requestId })
    next.onChunk?.('answer')
    next.onDone?.({ messageId: '43' })
    expect(reply).toMatchObject({ content: 'answer', id: '43', state: 'success', pending: false })
    if (isPanel) expect(reply.durationMs).toBeTypeOf('number')
    else expect(reply.durationMs).toBeUndefined()
  })
  it('重试查询期间切换会话，旧回答和新历史都不被迟到结果覆盖', async () => {
    const { vm, handlers } = await start()
    handlers.onChunk?.('partial')
    handlers.onError?.('offline')
    const oldReply = vm.messages[1]
    const late = Promise.withResolvers<unknown[]>()
    api.history
      .mockReturnValueOnce(late.promise)
      .mockResolvedValueOnce([{ role: 'user', content: 'B' }])
    const pending = vm.retry(oldReply)
    await vm.selectSession({ id: 'B' })
    late.resolve([{ id: '42', role: 'assistant', requestId: oldReply.requestId }])
    await pending
    expect(oldReply.content).toBe('partial')
    expect(vm.messages.map((m) => m.content)).toEqual(['B'])
    expect(api.regenerate).not.toHaveBeenCalled()
    expect(api.stream).toHaveBeenCalledOnce()
  })
})

describe('工作流 DSL 与属性面板', () => {
  it('旧 connections 格式可往返，损坏或悬空的图不污染上个快照', () => {
    const state = useWorkflowDsl(() => false)
    const raw = JSON.stringify({
      nodes: [
        { id: 'A', type: 'start' },
        { id: 'B', type: 'end' }
      ],
      connections: [{ source: 'A', target: 'B' }]
    })
    expect(state.loadDsl(raw)).toBe(true)
    const snapshot = state.buildDsl()
    const output = JSON.parse(snapshot)
    expect(output.edges).toEqual([{ id: 'e_0', source: 'A', target: 'B' }])
    expect(output.connections).toEqual(output.edges)
    expect(state.loadDsl(raw.replace('"target":"B"', '"target":"missing"'))).toBe(false)
    expect(state.loadDsl('{')).toBe(false)
    expect(state.buildDsl()).toBe(snapshot)
  })
  it('加载 chat 用新对象替换完整配置，清除旧扩展字段', () => {
    const state = useWorkflowDsl(() => true)
    expect(state.loadDsl('{"chat":{"old":1,"presets":["demo"]}}')).toBe(true)
    const prev = state.chat.value
    expect(state.loadDsl('{"chat":{"greeting":"hello"}}')).toBe(true)
    expect(state.chat.value).not.toBe(prev)
    expect(state.chat.value).not.toHaveProperty('old')
    expect(state.chat.value).toMatchObject({ greeting: 'hello', presets: [] })
  })
  it('面板点选并行节点后增删分支，保存读取同一份图数据', async () => {
    const state = useWorkflowDsl(() => false)
    const { host } = mount({
      setup() {
        const graph = useWorkflowGraph(state)
        return () =>
          h('div', [
            h(WorkflowPalette, { onAppend: graph.appendNode }),
            h(WorkflowNodeProperties, {
              selected: state.selected.value,
              nodes: state.nodes.value,
              closable: true,
              onRemove: graph.removeSelected
            })
          ])
      }
    })
    const node = Array.from(host.querySelectorAll<HTMLElement>('.palette-item')).find(
      (n) => n.textContent?.trim() === en.aiAppDesign.nodeParallel
    )
    node!.click()
    await nextTick()
    expect(host.querySelectorAll('.branch-card')).toHaveLength(2)
    host.querySelector<HTMLButtonElement>('.branches-hd button')!.click()
    await nextTick()
    expect(host.querySelectorAll('.branch-card')).toHaveLength(3)
    const data = JSON.parse(state.buildDsl()).nodes[0].data
    expect(data.waitAll).toBe(true)
    expect(data.branches[2]).toMatchObject({ id: 'b3', outputVar: 'branch_b3' })
    host.querySelector<HTMLButtonElement>('.branch-card button')!.click()
    await nextTick()
    expect(JSON.parse(state.buildDsl()).nodes[0].data.branches).toHaveLength(2)
  })
})

const charts = vi.hoisted(() => ({ setOption: vi.fn(), resize: vi.fn(), dispose: vi.fn() }))
vi.mock('@/plugins/echarts', () => ({ echarts: { init: () => charts } }))
vi.mock('@/store/modules/setting', () => ({ useSettingStore: () => ({}) }))

it('趋势图按主题重读色值，暗色渐变保持透明，卸载后不再 resize', async () => {
  const isDark = ref(false)
  vi.stubGlobal('storeToRefs', () => ({ isDark }))
  const tokenValues: Record<string, string> = {
    '--el-color-primary': 'rgb(40, 90, 224)',
    '--el-color-white': 'rgb(255, 255, 255)',
    '--el-color-success': 'rgb(14, 122, 86)',
    '--art-gray-600': 'rgb(78, 89, 105)',
    '--art-primary-text': 'color-mix(in srgb, blue 58%, white)'
  }
  const previousStyle = document.documentElement.getAttribute('style')
  try {
    for (const [name, value] of Object.entries(tokenValues))
      document.documentElement.style.setProperty(name, value)
    let chart!: ReturnType<typeof useConsoleCharts>
    mount({
      setup() {
        chart = useConsoleCharts(
          ref([{ date: '2026-01-01', operCount: 4, loginCount: 2 }]),
          ref([]),
          ref(false)
        )
        return () => h('div', { ref: chart.trendRef })
      }
    })
    chart.renderTrend()
    const light = charts.setOption.mock.calls[0][0].series[0]
    expect(light.lineStyle.color).toBe(tokenValues['--el-color-primary'])
    expect(light.areaStyle.color.colorStops[0].color).toContain('0.16')
    document.documentElement.style.setProperty('--el-color-success', 'rgb(52, 211, 153)')
    isDark.value = true
    await nextTick()
    const dark = charts.setOption.mock.calls[1][0].series
    expect(dark[0].lineStyle.color).not.toBe(light.lineStyle.color)
    expect(dark[0].areaStyle.color.colorStops[0].color).toContain('0.24')
    expect(dark[1].lineStyle.color).toBe('rgb(52, 211, 153)')
    chart.resizeCharts()
    chart.disposeCharts()
    chart.resizeCharts()
    expect(charts.resize).toHaveBeenCalledOnce()
    expect(charts.dispose).toHaveBeenCalledOnce()
  } finally {
    if (previousStyle === null) document.documentElement.removeAttribute('style')
    else document.documentElement.setAttribute('style', previousStyle)
    vi.unstubAllGlobals()
  }
})

it('损坏的 Chat DSL 通过修复面板恢复，表单编辑进入同一撤销和重做历史', async () => {
  const state = useWorkflowDsl(() => true)
  const repair = ref('{')
  const key = 'd4a-workflow-repair'
  let history!: ReturnType<typeof useWorkflowDraft>
  const { host } = mount({
    setup() {
      history = useWorkflowDraft(state.buildDsl, state.loadDsl)
      history.initialize(key, state.loadDsl(repair.value))
      return () =>
        history.ready.value
          ? h(WorkflowChatForm, { modelValue: state.chat.value })
          : h(WorkflowDslRepair, {
              modelValue: repair.value,
              'onUpdate:modelValue': (text: string) => {
                repair.value = text
              },
              onRecover: history.restore
            })
    }
  })
  try {
    const field = host.querySelector('textarea')!
    const submit = host.querySelector<HTMLButtonElement>('section > button')!
    submit.click()
    expect(history.ready.value).toBe(false)
    field.value = JSON.stringify({ chat: { greeting: 'repaired' } })
    field.dispatchEvent(new Event('input', { bubbles: true }))
    await nextTick()
    submit.click()
    await nextTick()
    expect(history.ready.value).toBe(true)
    const greeting = host.querySelectorAll('textarea')[1]
    expect(greeting.value).toBe('repaired')
    greeting.value = 'edited'
    greeting.dispatchEvent(new Event('input', { bubbles: true }))
    await nextTick()
    expect(JSON.parse(state.buildDsl()).chat.greeting).toBe('edited')
    history.undo()
    await nextTick()
    expect(greeting.value).toBe('repaired')
    history.redo()
    await nextTick()
    expect(greeting.value).toBe('edited')
  } finally {
    history.detach()
    sessionStorage.removeItem(key)
  }
})
