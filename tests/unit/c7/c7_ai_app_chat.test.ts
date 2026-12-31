// @vitest-environment jsdom
import { afterEach, describe, expect, it, vi } from 'vitest'
import {
  createApp,
  defineComponent,
  h,
  KeepAlive,
  nextTick,
  onMounted,
  ref,
  type Component
} from 'vue'
import ElementPlus from 'element-plus'
import ChatPanel from '../../../modules/ai/views/assistant/ChatPanel.vue'
import AiDrawerChat from '../../../modules/ai/views/assistant/drawer/AiDrawerChat.vue'
import AiDrawerHost from '../../../modules/ai/views/shared/AiDrawerHost.vue'
import { createI18n } from 'vue-i18n'
import type { AiSseHandlers } from '../../../modules/ai/api'
import {
  clampMaxBranches,
  clampMaxIterations,
  clampTimeoutMs,
  ERR_FOREACH_BODY_INVALID,
  ERR_FOREACH_MAX_ITERATIONS,
  ERR_PARALLEL_BRANCH_INVALID,
  extractControlOutputs,
  findLooseFlowNodes,
  normalizeControlData,
  syncOrderedIds,
  validateControlNode,
  type FlowNodeLike
} from '../../../modules/ai/views/app/flowControl'
import { buildAiFlowControlMock } from '../../../modules/ai/views/app/flowControlMock'
import { validateWorkflowGraph } from '../../../modules/ai/views/app/validateWorkflowGraph'
import { useChatAssistant } from '../../../modules/ai/views/assistant/shared/useChatAssistant'

const api = vi.hoisted(() => ({
  fetchAiSessionPage: vi.fn<() => Promise<{ records: { id: string }[] }>>(async () => ({
    records: []
  })),
  fetchSaveAiSession: vi.fn<() => Promise<{ id: string }>>(),
  fetchAiChatStream: vi.fn(async () => new AbortController()),
  fetchAiModelPage: vi.fn(async () => ({ records: [{ id: 'm1', modelName: 'v1' }] })),
  fetchAiKnowledgePage: vi.fn(async () => ({ records: [] })),
  fetchAiMessageList: vi.fn<() => Promise<unknown[]>>(),
  fetchAiChatStop: vi.fn(async () => {})
}))
vi.mock('../../../modules/ai/api', () => api)
vi.mock('@/utils/permission', () => ({ hasPerm: () => false }))
vi.mock('../../../modules/ai/views/shared/traceId', () => ({ newTraceId: () => 'r1' }))
vi.mock('vue-element-plus-x', () => ({
  Conversations: ({
    items,
    onChange
  }: {
    items: { id: string }[]
    onChange: (item: { id: string }) => void
  }) =>
    h(
      'div',
      { 'data-history': items.map((item) => item.id).join(',') },
      items.map((item) => h('button', { 'data-pick': item.id, onClick: () => onChange(item) }))
    ),
  Prompts: () => null,
  Welcome: () => null,
  XSender: defineComponent({
    props: { autoFocus: Boolean },
    emits: ['submit'],
    setup(props, { emit, expose, slots }) {
      const input = ref<HTMLElement>()
      onMounted(() => {
        if (props.autoFocus) input.value?.focus()
      })
      expose({
        focus: (position: string = 'last') => {
          if (position === 'first' || position === 'last' || position === 'mark') {
            input.value?.focus()
          }
        },
        getModelValue: () => ({ text: input.value?.textContent }),
        onClear: () => {
          if (input.value) input.value.textContent = ''
        }
      })
      return () =>
        h('div', [
          h('div', {
            contenteditable: true,
            tabindex: 0,
            ref: input,
            onKeydown: (event: KeyboardEvent) => {
              if (event.key === 'Enter') emit('submit')
            }
          }),
          slots.footer?.()
        ])
    }
  })
}))

function node(id: string, type: string, data: Record<string, unknown> = {}): FlowNodeLike {
  return { id, data: { type, ...data } }
}
const body = node('n1', 'text', { text: 'v1' })
const nodes = new Map([[body.id, body]])
const each = (data: Record<string, unknown>) =>
  node('f1', 'foreach', { inputPath: 'v1', bodyNodeIds: ['n1'], ...data })

describe('flow control boundaries', () => {
  it('reports both missing terminals on an empty graph', () => {
    const report = validateWorkflowGraph([], [], (n) => n.id)
    expect(report.issues.map((issue) => issue.code)).toEqual(['MISSING_START', 'MISSING_END'])
    expect(report.hasBlockingErrors).toBe(true)
  })

  it('walks a deep loop once despite duplicate edges and deeply nested data', () => {
    const size = 12000
    const flow = Array.from({ length: size }, (_, i) => node(String(i), 'text', { text: 'v1' }))
    let value: unknown = '{{v1}}'
    for (let i = 0; i < size; i++) value = { x: value }
    flow[0] = node('0', 'start', { value })
    flow.push(node('e1', 'end'))
    const edges = Array.from({ length: size - 1 }, (_, i) => ({
      source: String(i),
      target: String(i + 1)
    }))
    const back = { source: String(size - 1), target: '1' }
    edges.push(back, back, { ...back, target: 'e1' })
    const report = validateWorkflowGraph(flow, edges, (n) => n.id)
    expect(report.issues.map((issue) => issue.code)).toEqual(['CYCLE_DETECTED', 'UNBOUND_VARIABLE'])
    expect(report.issues[0].nodeId).toBe('1')
    expect(report.issues[1].field).toBe('value' + '.x'.repeat(size))
  })

  it('handles malformed JSON rows and ignores unusable links', () => {
    const flow = JSON.parse(
      '[null,{},{"id":"s1","data":{"type":"start"}},{"id":"e1","data":{"type":"end"}}]'
    )
    const edges = JSON.parse('[null,{},{"source":"s1","target":"e1"}]')
    expect(validateWorkflowGraph(flow, edges, (n) => n.id).issues).toEqual([])
    expect(extractControlOutputs(JSON.parse('{}'))).toEqual([])
    expect(extractControlOutputs([{ nodeType: 'foreach', outputJson: '[1]' }])[0].raw).toEqual({})
  })

  it('rejects nested control bodies even when they form a cycle', () => {
    const flow = [
      node('s1', 'start'),
      each({ bodyNodeIds: ['p1'] }),
      node('p1', 'parallel', {
        branches: [
          { id: 'b1', bodyNodeIds: ['f1'] },
          { id: 'b2', bodyNodeIds: ['n1'] }
        ]
      }),
      body,
      node('e1', 'end')
    ]
    const edges = [
      { source: 's1', target: 'f1' },
      { source: 'f1', target: 'e1' }
    ]
    const { issues } = validateWorkflowGraph(flow, edges, (n) => n.id)
    expect(issues.filter((i) => i.code === 'CONTROL_INVALID').map((i) => i.nodeId)).toEqual([
      'f1',
      'p1'
    ])
    expect(issues.filter((i) => i.code === 'CYCLE_DETECTED')).toHaveLength(1)
  })

  it('normalizes integer limits and keeps unique selection order', () => {
    expect(clampMaxIterations(Infinity)).toBe(20)
    expect(clampMaxBranches(2.5)).toBe(2)
    expect(clampTimeoutMs(0.5)).toBe(120000)
    expect(syncOrderedIds(['n2', 'n2'], ['n1', 'n2', 'n1'])).toEqual(['n2', 'n1'])
    expect(
      normalizeControlData(' FOREACH ', {
        bodyNodeIds: [' n1 ', null, {}, false, 2],
        inputPath: {},
        maxIterations: '100',
        timeoutMs: 300001
      })
    ).toMatchObject({
      type: 'foreach',
      inputPath: '',
      bodyNodeIds: ['n1', '2'],
      maxIterations: 100,
      timeoutMs: 300000
    })
  })

  it.each([101, Infinity, 1.5, -1, 'v1'])('rejects invalid maxIterations %s', (maxIterations) => {
    expect(validateControlNode(each({ maxIterations }), nodes)?.code).toBe(
      ERR_FOREACH_MAX_ITERATIONS
    )
  })

  it('rejects a self-reference even if the caller omitted the owner from the map', () => {
    expect(validateControlNode(each({ bodyNodeIds: ['f1'] }), nodes)).toMatchObject({
      code: ERR_FOREACH_BODY_INVALID,
      messageKey: 'aiAppDesign.errCtrlBodyNest'
    })
    expect(validateControlNode(each({ bodyNodeIds: ['n2'] }), nodes)?.messageKey).toBe(
      'aiAppDesign.errCtrlBodyMissing'
    )
    expect(validateControlNode(each({ maxIterations: 100, timeoutMs: 300000 }), nodes)).toBeNull()
  })

  it('checks branch identity and the hard limit before the configured limit', () => {
    const branch = { id: 'b1', data: { bodyNodeIds: ['n1'] } }
    const validate = (branches: unknown[]) =>
      validateControlNode(node('p1', 'parallel', { branches }), nodes)
    expect(validate([branch, null])?.code).toBe(ERR_PARALLEL_BRANCH_INVALID)
    expect(validate([branch, { ...branch, id: ' b1 ' }])?.messageKey).toBe(
      'aiAppDesign.errCtrlBranchIdDup'
    )
    expect(validate(Array(17).fill(branch))?.messageKey).toBe(
      'aiAppDesign.errCtrlParallelHardBranches'
    )
    expect(validate([branch, { ...branch, id: 'b2' }])).toBeNull()
    expect(normalizeControlData('parallel', { branches: [branch] }).branches).toEqual([
      { id: 'b1', label: '', bodyNodeIds: ['n1'], outputVar: 'branch_b1' }
    ])
  })

  it('ignores dangling edges and detects a loop through a control body without flagging a shared tail', () => {
    const start = node('s1', 'start')
    const end = node('e1', 'end')
    const flow = [start, each({}), body, end]
    const edges = [
      { source: 's1', target: 'f1' },
      { source: 'f1', target: 'e1' }
    ]
    expect(
      findLooseFlowNodes(
        [start, end],
        [
          { source: 's1', target: 'n2' },
          { source: 'n2', target: 'e1' }
        ]
      )
    ).toEqual([start, end])
    const check = (target: string) =>
      validateWorkflowGraph(flow, [...edges, { source: 'n1', target }], (n) => n.id)
    expect(check('f1').issues).toMatchObject([
      { code: 'CYCLE_DETECTED', severity: 'warning', nodeId: 'f1' }
    ])
    expect(check('e1').issues).toEqual([])
  })

  it('keeps failed node metadata and filters malformed output fields', () => {
    const result = extractControlOutputs([
      null,
      {},
      { nodeId: 'f1', nodeType: 'foreach', status: 'failed', errorCode: 'r1', outputJson: '{' },
      {
        nodeId: 'p1',
        type: 'PARALLEL',
        outputJson: {
          partial: 'false',
          truncated: 0,
          parallelResults: [],
          inputCount: -1,
          ranCount: 2,
          output: {},
          errorCode: 1
        }
      }
    ])
    expect(result).toHaveLength(2)
    expect(result[0]).toMatchObject({ nodeId: 'f1', status: 'failed', errorCode: 'r1', raw: {} })
    expect(result[1]).toMatchObject({
      partial: false,
      truncated: false,
      parallelResults: undefined,
      inputCount: undefined,
      ranCount: 2,
      output: undefined,
      errorCode: undefined
    })
  })

  it('handles malformed optional mock nodes and branch rows', () => {
    const dsl = JSON.stringify({
      nodes: [null, { id: 'p1', type: 'parallel', data: { branches: [null, {}] } }]
    })
    expect(buildAiFlowControlMock({ dsl, input: 'v1' }).controlOutputs[0]).toMatchObject({
      nodeId: 'p1',
      partial: true,
      status: 'success'
    })
  })
})

function deferred<T>() {
  let resolve!: (value: T) => void
  let reject!: (error: Error) => void
  const promise = new Promise<T>((ok, fail) => {
    resolve = ok
    reject = fail
  })
  return { promise, resolve, reject }
}

let dispose: (() => void) | undefined
afterEach(() => {
  dispose?.()
  dispose = undefined
  vi.clearAllMocks()
})

function mountView(component: Component) {
  const host = document.createElement('div')
  document.body.appendChild(host)
  const app = createApp(component)
  app.use(ElementPlus)
  app.component('ArtSvgIcon', () => null)
  app.component('ArtLogo', () => null)
  app.use(
    createI18n({
      legacy: false,
      locale: 'en',
      messages: { en: {} },
      missingWarn: false,
      fallbackWarn: false
    })
  )
  app.mount(host)
  dispose = () => {
    app.unmount()
    host.remove()
  }
  return host
}

describe('chat entry points', () => {
  it('keeps a successful empty panel list across reactivation without another request', async () => {
    const visible = ref(true)
    api.fetchAiSessionPage.mockResolvedValueOnce({ records: [] })
    const host = mountView(
      defineComponent({
        setup: () => () =>
          h(KeepAlive, null, { default: () => (visible.value ? h(ChatPanel) : null) })
      })
    )
    await vi.waitFor(() => expect(host.querySelector('.ai-chat-sessions__empty')).toBeTruthy())
    visible.value = false
    await nextTick()
    visible.value = true
    await nextTick()
    expect(host.querySelector('.ai-chat-sessions__empty')).toBeTruthy()
    expect(host.querySelector('.el-alert')).toBeNull()
    expect(api.fetchAiSessionPage).toHaveBeenCalledOnce()
    expect(api.fetchAiMessageList).not.toHaveBeenCalled()
  })

  it('ignores an old list failure during a newer refresh and a success after unmount', async () => {
    const chat = mountChat('drawer')
    const old = deferred<string>()
    const fresh = deferred<string>()
    const apply = vi.fn(async () => {})
    const first = chat.refreshSessionList(() => old.promise, apply)
    const second = chat.refreshSessionList(() => fresh.promise, apply)
    old.reject(new Error('e1'))
    await expect(first).resolves.toBe(false)
    expect(chat.sessionLoading.value).toBe(true)
    expect(chat.sessionListError.value).toBe(false)
    dispose?.()
    dispose = undefined
    fresh.resolve('v2')
    await expect(second).resolves.toBe(false)
    expect(apply).not.toHaveBeenCalled()
  })

  it.each(['panel', 'drawer'])(
    'recovers a failed initial %s list and treats an empty retry as success',
    async (view) => {
      api.fetchAiSessionPage
        .mockRejectedValueOnce(new Error('e1'))
        .mockResolvedValueOnce({ records: [] })
      if (view === 'panel') mountView(ChatPanel)
      else await openDrawer()
      const retry = () =>
        document.querySelector<HTMLButtonElement>('.el-alert [data-gate-action="query"]')
      await vi.waitFor(() => expect(retry()).toBeTruthy())
      retry()!.click()
      await vi.waitFor(() => expect(retry()).toBeNull())
      if (view === 'drawer') document.querySelector<HTMLButtonElement>('.ai-dchat__title')!.click()
      const empty = view === 'panel' ? '.ai-chat-sessions__empty' : '.ai-dchat-history__empty'
      await vi.waitFor(() => expect(document.querySelector(empty)).toBeTruthy())
      expect(api.fetchAiSessionPage).toHaveBeenCalledTimes(2)
      expect(api.fetchAiMessageList).not.toHaveBeenCalled()
    }
  )

  it.each(['batched', 'consecutive'])(
    'preserves the second chip across two %s drawer selections',
    async (timing) => {
      const page = deferred<{ records: { id: string }[] }>()
      api.fetchAiSessionPage.mockReturnValueOnce(page.promise)
      api.fetchAiMessageList.mockResolvedValueOnce([]).mockResolvedValueOnce([])
      await openDrawer()
      document
        .querySelector<HTMLButtonElement>('.ai-dchat__tools [data-gate-action="create"]')!
        .click()
      page.resolve({ records: [{ id: 's1' }, { id: 's2' }] })
      await page.promise
      await nextTick()
      document.querySelector<HTMLButtonElement>('.ai-dchat__title')!.click()
      const pick = (id: string) => document.querySelector<HTMLButtonElement>(`[data-pick="${id}"]`)!
      await vi.waitFor(() => expect(pick('s2')).toBeTruthy())
      const chip = () => document.querySelectorAll<HTMLButtonElement>('.ai-dchat__chips button')[1]
      const previous = chip()
      previous.focus()
      pick('s1').click()
      if (timing === 'consecutive') {
        await nextTick()
        expect(document.activeElement === chip()).toBe(true)
      }
      pick('s2').click()
      await nextTick()
      await nextTick()
      expect(api.fetchAiMessageList.mock.calls).toEqual([['s1'], ['s2']])
      expect(chip() === previous).toBe(false)
      expect(document.activeElement === chip()).toBe(true)
    }
  )

  it('shows the initial panel list while a new chat is saving without selecting the old head', async () => {
    const page = deferred<{ records: { id: string }[] }>()
    const save = deferred<{ id: string }>()
    api.fetchAiSessionPage.mockReturnValueOnce(page.promise)
    api.fetchSaveAiSession.mockReturnValueOnce(save.promise)
    const host = mountView(ChatPanel)
    host
      .querySelector<HTMLButtonElement>('.ai-chat-sessions__hd [data-gate-action="create"]')!
      .click()
    page.resolve({ records: [{ id: 's1' }] })
    await page.promise
    await nextTick()
    expect(host.querySelectorAll('.ai-chat-session')).toHaveLength(1)
    expect(api.fetchAiMessageList).not.toHaveBeenCalled()
    api.fetchAiSessionPage.mockResolvedValueOnce({ records: [{ id: 's2' }, { id: 's1' }] })
    api.fetchAiMessageList.mockResolvedValueOnce([])
    save.resolve({ id: 's2' })
    await vi.waitFor(() => expect(api.fetchAiMessageList).toHaveBeenCalledExactlyOnceWith('s2'))
    expect(host.querySelectorAll('.ai-chat-session')).toHaveLength(2)
  })

  it.each(['inactive', 'reactivated'])(
    'reloads an interrupted panel list when the first page arrives while %s',
    async (timing) => {
      const visible = ref(true)
      const initial = deferred<{ records: { id: string }[] }>()
      api.fetchAiSessionPage.mockReturnValueOnce(initial.promise).mockResolvedValueOnce({
        records: [{ id: 's2' }, { id: 's3' }]
      })
      api.fetchAiMessageList.mockResolvedValueOnce([])
      const host = mountView(
        defineComponent({
          setup: () => () =>
            h(KeepAlive, null, { default: () => (visible.value ? h(ChatPanel) : null) })
        })
      )
      await nextTick()
      expect(api.fetchAiSessionPage).toHaveBeenCalledOnce()
      visible.value = false
      await nextTick()
      if (timing === 'inactive') {
        initial.resolve({ records: [{ id: 's1' }] })
        await initial.promise
        expect(api.fetchAiMessageList).not.toHaveBeenCalled()
      }
      visible.value = true
      await vi.waitFor(() => expect(host.querySelectorAll('.ai-chat-session')).toHaveLength(2))
      if (timing === 'reactivated') {
        initial.resolve({ records: [{ id: 's1' }] })
        await initial.promise
        await nextTick()
      }
      expect(host.querySelectorAll('.ai-chat-session')).toHaveLength(2)
      expect(api.fetchAiMessageList).toHaveBeenCalledExactlyOnceWith('s2')
      visible.value = false
      await nextTick()
      visible.value = true
      await nextTick()
      expect(api.fetchAiSessionPage).toHaveBeenCalledTimes(2)
    }
  )

  it('refocuses the panel composer when the stop button disappears', async () => {
    api.fetchAiSessionPage.mockResolvedValueOnce({ records: [{ id: 's1' }] })
    api.fetchAiMessageList.mockResolvedValueOnce([])
    const host = mountView(ChatPanel)
    await vi.waitFor(() => expect(host.querySelector('.ai-chat-session.active')).toBeTruthy())
    const editor = host.querySelector('textarea')!
    editor.value = 'q1'
    editor.dispatchEvent(new Event('input', { bubbles: true }))
    await nextTick()
    host.querySelector<HTMLButtonElement>('.ai-chat-send-btn')!.click()
    await vi.waitFor(() => expect(api.fetchAiChatStream).toHaveBeenCalledOnce())
    const stop = host.querySelector<HTMLButtonElement>(
      '.ai-chat-input [data-gate-action="delete"]'
    )!
    stop.focus()
    stop.click()
    await vi.waitFor(() => expect(document.activeElement === editor).toBe(true))
    expect(api.fetchAiChatStop).toHaveBeenCalledOnce()
  })

  async function openDrawer() {
    const visible = ref(false)
    const host = mountView(
      defineComponent({
        setup: () => () =>
          h(AiDrawerHost, {
            visible: visible.value,
            onOpen: () => {
              visible.value = true
            },
            'onUpdate:visible': (value: boolean) => {
              visible.value = value
            }
          })
      })
    )
    const trigger = host.querySelector<HTMLButtonElement>('.ai-fab')!
    trigger.focus()
    trigger.click()
    await vi.waitFor(() => expect(document.querySelector('.ai-dchat__sender')).toBeTruthy(), {
      timeout: 3000
    })
    const editor = document.querySelector<HTMLElement>('.ai-dchat__sender [contenteditable]')!
    // jsdom 缺少浏览器的 isContentEditable 属性。
    Object.defineProperty(editor, 'isContentEditable', { value: true })
    await vi.waitFor(() => expect(document.activeElement === editor).toBe(true))
    return { editor, trigger, visible }
  }

  it.each(['main', 'history'] as const)(
    'does not steal focus back to editor when user moves to %s before drawer opened finishes',
    async (targetKind) => {
      const openedSeq = ref(0)
      const host = mountView(
        defineComponent({
          setup: () => () => h(AiDrawerChat, { openedSeq: openedSeq.value })
        })
      )
      await vi.waitFor(() =>
        expect(host.querySelector('.ai-dchat__sender [contenteditable]')).toBeTruthy()
      )
      const target =
        targetKind === 'main'
          ? host.querySelector<HTMLElement>('.ai-dchat__main')!
          : host.querySelector<HTMLElement>('.ai-dchat__hd button')!
      target.focus()
      expect(document.activeElement).toBe(target)
      openedSeq.value++
      await nextTick()
      await nextTick()
      expect(document.activeElement).toBe(target)
    }
  )

  it.each(['stop', 'close'] as const)(
    'aborts an active drawer stream on %s and restores focus',
    async (action) => {
      const controller = new AbortController()
      api.fetchAiChatStream.mockResolvedValueOnce(controller)
      api.fetchSaveAiSession.mockResolvedValueOnce({ id: 's1' })
      const { editor, trigger } = await openDrawer()
      editor.textContent = 'q1'
      editor.dispatchEvent(new KeyboardEvent('keydown', { key: 'Enter', bubbles: true }))
      await vi.waitFor(() => expect(api.fetchAiChatStream).toHaveBeenCalledOnce())
      const stop = document.querySelector<HTMLButtonElement>('.ai-dchat__send.is-stop')!
      stop.focus()
      if (action === 'stop') {
        stop.click()
        await nextTick()
        expect(controller.signal.aborted).toBe(true)
        expect(
          document.activeElement === document.querySelector('.ai-dchat__sender [contenteditable]')
        ).toBe(true)
      }
      document.querySelector<HTMLButtonElement>('.ai-dclose')!.click()
      await vi.waitFor(() => expect(document.activeElement === trigger).toBe(true))
      expect(controller.signal.aborted).toBe(true)
      expect(api.fetchAiChatStop).toHaveBeenCalledTimes(1)
      expect(api.fetchAiChatStop).toHaveBeenCalledWith('r1')
    }
  )

  it('keeps drawer history but leaves new chat selected when the initial list arrives late', async () => {
    const page = deferred<{ records: { id: string }[] }>()
    api.fetchAiSessionPage.mockReturnValueOnce(page.promise)
    const { editor } = await openDrawer()
    document
      .querySelector<HTMLButtonElement>('.ai-dchat__tools [data-gate-action="create"]')!
      .click()
    page.resolve({ records: [{ id: 's1' }] })
    await page.promise
    await nextTick()
    document.querySelector<HTMLButtonElement>('.ai-dchat__title')!.click()
    await vi.waitFor(() => expect(document.querySelector('[data-history="s1"]')).toBeTruthy())
    expect(api.fetchAiMessageList).not.toHaveBeenCalled()
    expect(editor.isConnected).toBe(true)
  })

  it('keeps the tabbed chip focused through the first sender swap without refocusing the editor', async () => {
    const page = deferred<{ records: { id: string }[] }>()
    api.fetchAiSessionPage.mockReturnValueOnce(page.promise)
    api.fetchAiMessageList.mockResolvedValueOnce([])
    const { editor } = await openDrawer()
    editor.dispatchEvent(new KeyboardEvent('keydown', { key: 'Tab', bubbles: true }))
    const chip = () => document.querySelector<HTMLButtonElement>('.ai-dchat__chips button')!
    const previous = chip()
    expect(document.activeElement === previous).toBe(true)
    const focus = vi.fn()
    const composer = previous.closest('.ai-dchat__composer')!
    composer.addEventListener('focusin', focus)
    try {
      page.resolve({ records: [{ id: 's1' }] })
      await page.promise
      await nextTick()
      expect(chip() === previous).toBe(false)
      expect(document.activeElement === chip()).toBe(true)
      await nextTick()
      expect(document.activeElement === chip()).toBe(true)
      expect(focus.mock.calls.map(([event]) => event.target === chip())).toEqual([true])
    } finally {
      composer.removeEventListener('focusin', focus)
    }
  })

  it('routes Tab to the model control and Escape back to the drawer trigger', async () => {
    const { editor, trigger, visible } = await openDrawer()
    editor.dispatchEvent(
      new KeyboardEvent('keydown', { key: 'Tab', code: 'Tab', bubbles: true, cancelable: true })
    )
    const chip = document.querySelector<HTMLButtonElement>('.ai-dchat__chips button')!
    expect(document.activeElement === chip).toBe(true)
    chip.dispatchEvent(
      new KeyboardEvent('keydown', {
        key: 'Escape',
        code: 'Escape',
        bubbles: true,
        cancelable: true
      })
    )
    await vi.waitFor(() => expect(document.activeElement === trigger).toBe(true))
    expect(visible.value).toBe(false)
  })

  it('cancels a pending first question when new chat is clicked again and restores the trigger on close', async () => {
    const create = deferred<{ id: string }>()
    api.fetchSaveAiSession.mockReturnValueOnce(create.promise)
    const { editor, trigger, visible } = await openDrawer()
    editor.textContent = 'q1'
    editor.dispatchEvent(new KeyboardEvent('keydown', { key: 'Enter', bubbles: true }))
    expect(api.fetchSaveAiSession).toHaveBeenCalledOnce()
    document
      .querySelector<HTMLButtonElement>('.ai-dchat__tools [data-gate-action="create"]')!
      .click()
    create.resolve({ id: 's1' })
    await new Promise<void>((resolve) => setTimeout(resolve, 0))
    expect(api.fetchAiChatStream).not.toHaveBeenCalled()
    expect(editor.textContent).toBe('q1')
    expect(document.activeElement === editor).toBe(true)
    document.querySelector<HTMLButtonElement>('.ai-dclose')!.click()
    await vi.waitFor(() => expect(document.activeElement === trigger).toBe(true))
    expect(visible.value).toBe(false)
  })
})

function mountChat(view: 'panel' | 'drawer') {
  let chat!: ReturnType<typeof useChatAssistant>
  const input = ref('')
  const app = createApp({
    setup() {
      chat = useChatAssistant(view === 'panel' ? { view, input, onSelect: vi.fn() } : { view })
      return () => h('div')
    }
  })
  app.use(createI18n({ legacy: false, locale: 'en', messages: { en: {} } }))
  app.mount(document.createElement('div'))
  dispose = () => app.unmount()
  return chat
}

describe.each(['panel', 'drawer'] as const)('%s streaming lifecycle', (view) => {
  it('invalidates a blank session and ignores the previous preparation release', () => {
    const chat = mountChat(view)
    const owns = chat.current()
    const release = chat.beginPreparation()
    chat.clear(null)
    expect(owns()).toBe(false)
    expect(chat.preparing.value).toBe(false)
    const releaseNext = chat.beginPreparation()
    release()
    expect(chat.preparing.value).toBe(true)
    releaseNext()
    expect(chat.preparing.value).toBe(false)
  })

  it('does not let a late retry unlock or overwrite the new session', async () => {
    const chat = mountChat(view)
    chat.activeId.value = 's1'
    chat.messages.value = [
      { uid: 1, role: 'assistant', content: 'v1', question: 'q1', state: 'failed' }
    ]
    const lookup = deferred<unknown[]>()
    api.fetchAiMessageList.mockReturnValueOnce(lookup.promise)
    const retry = vi.fn(async () => {})
    const pending = chat.retryMessage(chat.messages.value[0], retry)
    chat.activeId.value = 's2'
    expect(chat.preparing.value).toBe(false)
    const release = chat.beginPreparation()
    lookup.reject(new Error('r1'))
    await pending
    expect(chat.preparing.value).toBe(true)
    expect(retry).not.toHaveBeenCalled()
    expect(chat.messages.value).toEqual([])
    release()
  })

  it('aborts a late controller and isolates every SSE callback across s1 → s2 → s1', async () => {
    const chat = mountChat(view)
    chat.activeId.value = 's1'
    chat.messages.value = [{ uid: 1, role: 'assistant', content: '', requestId: 'r1' }]
    const msg = chat.messages.value[0]
    const delayed = deferred<AbortController>()
    let old!: AiSseHandlers
    const observe = vi.fn()
    const task = chat.generate(
      msg,
      (h) => {
        old = h
        return delayed.promise
      },
      {
        onChunk: observe,
        onEvent: observe,
        onThink: observe,
        onRefs: observe,
        onUsage: observe,
        onDone: observe,
        onError: observe
      }
    )
    chat.activeId.value = 's2'
    expect(msg).toMatchObject({ pending: false, state: 'interrupted' })
    expect(api.fetchAiChatStop).toHaveBeenCalledWith('r1')
    chat.activeId.value = 's1'
    const fresh = new AbortController()
    await chat.generate(msg, async () => fresh, {})
    old.onChunk?.('v1')
    old.onThink?.('v1')
    old.onRefs?.([])
    old.onUsage?.({})
    old.onEvent?.('v1', 'v2')
    old.onError?.('r1')
    old.onDone?.()
    const stale = new AbortController()
    delayed.resolve(stale)
    await task
    expect(stale.signal.aborted).toBe(true)
    expect(fresh.signal.aborted).toBe(false)
    expect(observe).not.toHaveBeenCalled()
    expect(chat.streaming.value).toBe(true)
    chat.stopStream()
    chat.stopStream()
    expect(fresh.signal.aborted).toBe(true)
    expect(api.fetchAiChatStop).toHaveBeenCalledTimes(2)
    expect(msg.state).toBe('cancelled')
  })

  it('releases a failed reader, recovers and stops a local replay on unmount', async () => {
    const chat = mountChat(view)
    chat.activeId.value = 's1'
    chat.messages.value = [{ uid: 1, role: 'assistant', content: '', requestId: 'r1' }]
    const msg = chat.messages.value[0]
    let handlers!: AiSseHandlers
    const controller = new AbortController()
    const onError = vi.fn()
    await chat.generate(
      msg,
      async (h) => {
        handlers = h
        return controller
      },
      { onError }
    )
    handlers.onError?.('r1')
    handlers.onDone?.()
    expect(onError).toHaveBeenCalledOnce()
    expect(controller.signal.aborted).toBe(true)
    expect(msg).toMatchObject({ state: 'failed', pending: false })
    const replay = new AbortController()
    await chat.generate(
      msg,
      async (h) => {
        handlers = h
        return replay
      },
      { onError },
      false
    )
    dispose?.()
    dispose = undefined
    handlers.onError?.('r2')
    await nextTick()
    expect(onError).toHaveBeenCalledOnce()
    expect(msg).toMatchObject({ state: 'interrupted', pending: false })
    expect(replay.signal.aborted).toBe(true)
    expect(api.fetchAiChatStop).not.toHaveBeenCalled()
  })
})
