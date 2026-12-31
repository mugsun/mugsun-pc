// @vitest-environment jsdom
import { readFileSync } from 'node:fs'
import { resolve } from 'node:path'
import { describe, expect, it, vi } from 'vitest'
import { createApp, h, nextTick } from 'vue'
import { createI18n } from 'vue-i18n'
import en from '@/locales/langs/en.json'
import zh from '@/locales/langs/zh.json'
import { validateWorkflowGraph } from '../../../modules/ai/views/app/validateWorkflowGraph'
import type { FlowNodeLike } from '../../../modules/ai/views/app/flowControl'
import {
  extractPromptVariables,
  renderPromptPreview,
  estimatePromptTokens,
  buildPromptDiff
} from '../../../modules/ai/views/prompt/promptWorkbench'
import {
  parseMcpToolsPayload,
  extractSchemaFields,
  buildInitialFormValues,
  formValuesToJson,
  jsonToFormValues,
  validateSchemaValues,
  formatDebugResult
} from '../../../modules/ai/views/mcp/mcpDebugger'
import {
  canWriteBackToSession,
  isUserStoppedMessage
} from '../../../modules/ai/views/assistant/shared/chatMessageGuards'
import { useChatAssistant } from '../../../modules/ai/views/assistant/shared/useChatAssistant'
import McpIndex from '../../../modules/ai/views/mcp/index.vue'

const history = vi.hoisted(() => vi.fn<() => Promise<unknown[]>>())
const mcpRequests = vi.hoisted(() => ({
  fetchParseAiMcp: vi.fn<() => Promise<unknown>>(),
  fetchDebugAiMcp: vi.fn<() => Promise<unknown>>()
}))
vi.mock('../../../modules/ai/api', () => ({
  ...mcpRequests,
  fetchAiMcpPage: vi.fn(async () => ({ records: [] })),
  fetchAiMessageList: history,
  fetchAiChatStop: vi.fn(),
  fetchAiModelPage: vi.fn(),
  fetchAiKnowledgePage: vi.fn(),
  fetchSaveAiSession: vi.fn()
}))

const read = (file: string) =>
  readFileSync(resolve(__dirname, '../../../modules/ai/views', file), 'utf8')
const node = (id: string, type: string, data: Record<string, unknown> = {}): FlowNodeLike => ({
  id,
  data: { type, ...data }
})
const edge = (source: string, target: string) => ({ source, target })
const start = node('s1', 'start')
const end = node('e1', 'end')
const text = (id: string) => node(id, 'text', { text: 'v1' })
const validate = (nodes: FlowNodeLike[], edges: ReturnType<typeof edge>[]) =>
  validateWorkflowGraph(nodes, edges, (n) => String(n.data?.label ?? n.id))
const through = (middle: FlowNodeLike, extra: FlowNodeLike[] = []) =>
  validate([start, middle, end, ...extra], [edge('s1', middle.id), edge(middle.id, 'e1')])

describe('workflow diagnostics', () => {
  it('reports both missing and both duplicate endpoints and counts unique issues', () => {
    const missing = validate([], [])
    expect(missing.issues.map((issue) => issue.code)).toEqual(['MISSING_START', 'MISSING_END'])
    expect(missing).toMatchObject({ errorCount: 2, warningCount: 0, hasBlockingErrors: true })
    const duplicate = validate(
      [start, node('s2', 'start'), end, node('e2', 'end')],
      [edge('s1', 'e1'), edge('s2', 'e2')]
    )
    expect(duplicate.issues.map((issue) => issue.code)).toEqual(['MULTIPLE_START', 'MULTIPLE_END'])
    expect(new Set(duplicate.issues.map((issue) => issue.id)).size).toBe(2)
  })

  it('blocks disconnected nodes and ignores broken edge endpoints', () => {
    const report = validate(
      [start, text('a'), end],
      [edge('s1', 'e1'), edge('a', 'b'), edge('b', 'a')]
    )
    expect(report.issues.filter((issue) => issue.code === 'ORPHAN_NODE')).toMatchObject([
      { nodeId: 'a', severity: 'error' }
    ])
    expect(report.hasBlockingErrors).toBe(true)
  })

  it('allows control bodies without canvas edges and resolves branch variables', () => {
    const each = node('f', 'foreach', { inputPath: 'input', bodyNodeIds: ['a'] })
    expect(through(each, [text('a')]).issues).toEqual([])
    const parallel = node('p', 'parallel', {
      branches: [
        { id: 'b1', bodyNodeIds: ['a'], outputVar: 'v1' },
        { id: 'b2', bodyNodeIds: ['b'], outputVar: 'v2' }
      ]
    })
    expect(
      through(parallel, [node('a', 'text', { text: '{{v1}} {{v2.x}}' }), text('b')]).issues
    ).toEqual([])
  })

  it('retains control errors without duplicating missing inputPath', () => {
    expect(through(node('f', 'foreach', { bodyNodeIds: ['a'] }), [text('a')]).issues).toMatchObject(
      [{ code: 'MISSING_REQUIRED_INPUT', field: 'inputPath' }]
    )
    expect(through(node('p', 'parallel', { branches: [] })).issues).toMatchObject([
      {
        code: 'CONTROL_INVALID',
        severity: 'error',
        messageKey: 'aiAppDesign.errCtrlParallelMinBranches'
      }
    ])
    expect(through(node('f', 'foreach', { inputPath: 'input' })).issues[0].code).toBe(
      'CONTROL_INVALID'
    )
  })

  it.each([
    ['llm', 'prompt'],
    ['optimize', 'prompt'],
    ['extract', 'prompt'],
    ['text', 'text'],
    ['http', 'url'],
    ['db', 'sql'],
    ['rag', 'knowledgeId'],
    ['switch', 'expression'],
    ['foreach', 'inputPath']
  ])('requires %s.%s and points to the labelled node', (type, field) => {
    const report = through(node('n1', type, { [field]: '  ', label: 'v1' }))
    expect(report.issues).toMatchObject([
      { code: 'MISSING_REQUIRED_INPUT', field, nodeLabel: 'v1', nodeId: 'n1', severity: 'error' }
    ])
  })

  it('detects disconnected cycles once per node set, including a self-loop', () => {
    const report = validate(
      [start, end, text('a'), text('b'), text('c')],
      [edge('s1', 'e1'), edge('a', 'b'), edge('b', 'a'), edge('b', 'a'), edge('c', 'c')]
    )
    expect(report).toMatchObject({ errorCount: 0, warningCount: 5, hasBlockingErrors: false })
    expect(report.issues.filter((i) => i.code === 'CYCLE_DETECTED').map((i) => i.nodeId)).toEqual([
      'a',
      'c'
    ])
    expect(report.issues.filter((i) => i.code === 'UNREACHABLE_NODE')).toHaveLength(3)
  })

  it('does not flag a diamond DAG or references to builtins and declared outputs', () => {
    const report = validate(
      [
        start,
        node('a', 'llm', { prompt: '{{query}}', outputVar: 'v1' }),
        text('b'),
        node('c', 'text', {
          text: '{{v1.x}} {{input}} {{sys}} {{item}} {{index}} {{user}} {{context}} {{env}}'
        }),
        end
      ],
      [edge('s1', 'a'), edge('s1', 'b'), edge('a', 'c'), edge('b', 'c'), edge('c', 'e1')]
    )
    expect(report.issues).toEqual([])
  })

  it('locates undeclared roots in nested fields and deduplicates repeated references', () => {
    const report = through(
      node('h', 'http', { url: 'localhost', headers: [{ v: '{{ r1.x }} {{r1.y}}' }] })
    )
    expect(report.issues).toMatchObject([
      {
        code: 'UNBOUND_VARIABLE',
        severity: 'warning',
        nodeId: 'h',
        field: 'headers.0.v',
        params: { name: 'r1' }
      }
    ])
    expect(report.hasBlockingErrors).toBe(false)
  })
})

describe('prompt workbench', () => {
  it('deduplicates both syntaxes in order without matching JSON, empty or multiline braces', () => {
    expect(
      extractPromptVariables('{{ a.b }} {v-1} {a.b} {{ _2 }} {} {"k":1} {\nx\n} {{}}')
    ).toEqual(['a.b', 'v-1', '_2'])
    expect(extractPromptVariables('{\n  "a": {"k":1}\n} {x:y} {"a"}')).toEqual([])
  })
  it('substitutes literally, preserving empty or missing placeholders and inherited keys', () => {
    expect(renderPromptPreview('{{ x }} {x} { y } {z} {constructor}', { x: '$&$1', y: '' })).toBe(
      '$&$1 $&$1 { y } {z} {constructor}'
    )
    expect(renderPromptPreview('{x} {y}', { x: '{y}', y: 'v1' })).toBe('{y} v1')
  })
  it('counts Unicode characters, CJK and Latin words with monotone estimates', () => {
    expect(estimatePromptTokens('')).toEqual({ total: 0, chars: 0, cjkChars: 0, latinWords: 0 })
    const first = estimatePromptTokens('中文 v1')
    expect(first).toMatchObject({ chars: 5, cjkChars: 2, latinWords: 1 })
    expect(first.total).toBeGreaterThan(estimatePromptTokens('中文').total)
    expect(estimatePromptTokens('中文 v1!').total).toBeGreaterThan(first.total)
    expect(estimatePromptTokens('𠀀').chars).toBe(1)
  })
  it('aligns a replacement and an insertion with stable old and new numbers', () => {
    const diff = buildPromptDiff('a\nb\nc\n', 'a\nx\ny\nc\n')
    expect(diff).toMatchObject({ added: 2, removed: 1, unchanged: 2 })
    expect(diff.unified.map((line) => line.type)).toEqual([
      'unchanged',
      'removed',
      'added',
      'added',
      'unchanged'
    ])
    expect(diff.sideBySide.map(({ left, right }) => [left?.text, right?.text])).toEqual([
      ['a', 'a'],
      ['b', 'x'],
      [undefined, 'y'],
      ['c', 'c']
    ])
    expect(diff.unified[4]).toMatchObject({ oldLine: 3, newLine: 4 })
  })
  it('preserves blank lines without inventing a line after the final newline', () => {
    expect(buildPromptDiff('', '').unified).toEqual([])
    expect(buildPromptDiff('a\n\n', '')).toMatchObject({ added: 0, removed: 2, unchanged: 0 })
    expect(buildPromptDiff('', 'v1')).toMatchObject({ added: 1, removed: 0, unchanged: 0 })
    expect(buildPromptDiff('a\r\nb', 'a\r\nb').unified.map((x) => x.text)).toEqual(['a', 'b'])
  })
})

describe('schema debugger', () => {
  const schema = {
    type: 'object',
    required: ['s', 'i', 'b'],
    properties: {
      s: { type: 'string', description: 's1' },
      n: { type: 'number', minimum: 0, maximum: 3 },
      i: { type: 'integer', default: 0 },
      b: { type: 'boolean', default: false },
      e: { type: 'string', enum: ['v1', 'v2'] },
      o: { type: 'object', default: { k: 1 } },
      a: { type: 'array' }
    }
  }
  const fields = extractSchemaFields(schema)
  it.each(['inputSchema', 'input_schema', 'parameters'])(
    'normalizes %s from arrays and JSON',
    (key) => {
      const raw = [{ name: 't1', [key]: schema }]
      for (const payload of [
        raw,
        JSON.stringify(raw),
        { tools: raw },
        { toolsJson: JSON.stringify(raw) }
      ]) {
        expect(parseMcpToolsPayload(payload)).toMatchObject([{ name: 't1', inputSchema: schema }])
      }
      expect(
        parseMcpToolsPayload([{ name: 't1', [key]: JSON.stringify(schema) }])[0].inputSchema
      ).toEqual(schema)
    }
  )
  it('skips malformed tools without losing usable ones', () => {
    expect(parseMcpToolsPayload('{')).toEqual([])
    expect(parseMcpToolsPayload([null, {}, 1, { name: ' ' }, { name: 't1' }])).toHaveLength(1)
    expect(extractSchemaFields()).toEqual([])
  })
  it('extracts control types, metadata and falsy defaults', () => {
    expect(fields.map((field) => field.type)).toEqual([
      'string',
      'number',
      'integer',
      'boolean',
      'enum',
      'json',
      'json'
    ])
    expect(fields[0]).toMatchObject({ required: true, description: 's1' })
    expect(fields[1]).toMatchObject({ minimum: 0, maximum: 3, required: false })
    expect(fields[4].enum).toEqual(['v1', 'v2'])
    expect(buildInitialFormValues(fields)).toMatchObject({ s: '', i: 0, b: false })
  })
  it('round trips typed values, nested objects, lists and extra keys', () => {
    const values = {
      ...buildInitialFormValues(fields),
      s: 's1',
      i: '2',
      n: '1.5',
      a: '[1]',
      e: 'v2',
      r: 'r1'
    }
    const raw = formValuesToJson(fields, values)
    expect(JSON.parse(raw)).toEqual({
      s: 's1',
      n: 1.5,
      i: 2,
      b: false,
      e: 'v2',
      o: { k: 1 },
      a: [1],
      r: 'r1'
    })
    expect(raw).toContain('\n  "s"')
    const round = jsonToFormValues(fields, raw)
    expect(round).toMatchObject({ i: 2, n: 1.5, b: false })
    expect(JSON.parse(String(round.a))).toEqual([1])
    expect(formValuesToJson(fields, round)).toBe(raw)
    expect(validateSchemaValues(fields, round)).toEqual({})
  })
  it('rejects invalid syntax and non-object roots on mode switch', () => {
    for (const raw of ['{', '[]', 'null', '1', ''])
      expect(() => jsonToFormValues(fields, raw)).toThrow()
    expect(() => formValuesToJson(fields, { o: '{' })).toThrow()
  })
  it('checks required fields, bounds, numbers, integers, booleans, choices and JSON shape', () => {
    const errors = validateSchemaValues(fields, {
      s: ' ',
      n: 'v1',
      i: 1.5,
      b: 'v1',
      e: 'r1',
      o: '{',
      a: '{}'
    })
    expect(Object.keys(errors)).toEqual(['s', 'n', 'i', 'b', 'e', 'o', 'a'])
    expect(errors.s).toMatch(/required$/)
    expect(errors.i).toMatch(/integer$/)
    expect(errors.e).toMatch(/enum$/)
    expect(errors.o).toMatch(/json$/)
    expect(validateSchemaValues(fields, { n: -1 }).n).toMatch(/minimum$/)
    expect(validateSchemaValues(fields, { n: 4 }).n).toMatch(/maximum$/)
    expect(validateSchemaValues(fields, { s: 's1', i: 0, b: false, n: 3 })).toEqual({})
  })
  it('formats both JSON and plain responses', () => {
    const formatted = { isJson: true, text: '{\n  "k": 1\n}' }
    expect(formatDebugResult({ k: 1 })).toEqual(formatted)
    expect(formatDebugResult('{"k":1}')).toEqual(formatted)
    expect(formatDebugResult('v1')).toEqual({ isJson: false, text: 'v1' })
  })
})

describe('debug dialog lifecycle', () => {
  interface DebugState {
    debug: (row: { id: string }) => void
    closeDebug: () => void
    runDebug: () => Promise<void>
    pullTools: () => Promise<void>
    debugging: boolean
    pulling: boolean
    pullFailed: boolean
    tools: unknown[]
    debugResult?: { text: string }
    rawJson: string
  }

  function mountDebugger() {
    const app = createApp({ ...McpIndex, render: () => null })
    app.use(createI18n({ legacy: false, locale: 'en', messages: { en } }))
    const page = app.mount(document.createElement('div'))
    const { setupState } = page.$ as unknown as { setupState: DebugState }
    setupState.debug({ id: 's1' })
    return { app, page: setupState }
  }

  it.each(['pull', 'run'])('ignores a late %s response after the dialog closes', async (action) => {
    const { app, page } = mountDebugger()
    try {
      let finish!: (value: unknown) => void
      const request = action === 'pull' ? mcpRequests.fetchParseAiMcp : mcpRequests.fetchDebugAiMcp
      request.mockReturnValueOnce(
        new Promise((resolveRequest) => {
          finish = resolveRequest
        })
      )
      const pending = action === 'pull' ? page.pullTools() : page.runDebug()
      expect(action === 'pull' ? page.pulling : page.debugging).toBe(true)
      page.closeDebug()
      expect(page.pulling || page.debugging).toBe(false)
      finish({ tools: [{ name: 't1' }], result: 'r1' })
      await pending
      expect(page.tools).toEqual([])
      expect(page.debugResult).toBeUndefined()
      expect(page.pullFailed).toBe(false)
    } finally {
      app.unmount()
    }
  })

  it('clears a previous success when a subsequent submission is invalid', async () => {
    const { app, page } = mountDebugger()
    try {
      mcpRequests.fetchDebugAiMcp.mockResolvedValueOnce({ result: 'r1' })
      await page.runDebug()
      expect(page.debugResult?.text).toBe('r1')
      page.rawJson = '{'
      await page.runDebug()
      expect(page.debugResult).toBeUndefined()
    } finally {
      app.unmount()
    }
  })
})

describe('assistant ownership', () => {
  it('only badges a completed manual cancellation without an error', () => {
    expect(isUserStoppedMessage({ state: 'cancelled', pending: false })).toBe(true)
    for (const msg of [
      { state: 'cancelled', pending: true },
      { state: 'cancelled', error: 'r1' },
      { state: 'failed' },
      { state: 'interrupted' },
      { state: 'success' },
      { error: 'r1' }
    ]) {
      expect(isUserStoppedMessage(msg)).toBe(false)
    }
  })
  it('requires the same non-null session, live owner and original target', () => {
    expect(canWriteBackToSession('s1', 's1', true, true)).toBe(true)
    expect(canWriteBackToSession('s1', 's2', true, true)).toBe(false)
    expect(canWriteBackToSession(null, null, true, true)).toBe(false)
    expect(canWriteBackToSession('s1', 's1', false, true)).toBe(false)
    expect(canWriteBackToSession('s1', 's1', true, false)).toBe(false)
  })
  it.each(['stay', 'switch', 'return', 'replace'])(
    'guards late history after %s',
    async (action) => {
      let chat!: ReturnType<typeof useChatAssistant>
      const app = createApp({
        setup() {
          chat = useChatAssistant({ view: 'drawer' })
          return () => h('div')
        }
      })
      app.use(createI18n({ legacy: false, locale: 'en', messages: { en: {} } }))
      app.mount(document.createElement('div'))
      try {
        chat.activeId.value = 's1'
        await nextTick()
        chat.messages.value = [
          { uid: 1, role: 'assistant', content: 'v1', question: 'q1', state: 'failed', error: 'r1' }
        ]
        const target = chat.messages.value[0]
        let finish!: (rows: unknown[]) => void
        history.mockReturnValueOnce(
          new Promise<unknown[]>((resolveRows) => {
            finish = resolveRows
          })
        )
        const retry = vi.fn(async () => {})
        const pending = chat.retryMessage(target, retry)
        expect(target.error).toBe('r1')
        if (action === 'switch' || action === 'return') {
          chat.activeId.value = 's2'
          await nextTick()
          if (action === 'return') chat.activeId.value = 's1'
        }
        if (action === 'replace') chat.messages.value = [{ ...target }]
        await nextTick()
        finish([])
        await pending
        if (action === 'stay') {
          expect(retry).toHaveBeenCalledWith(target, [])
          expect(target.state).toBeUndefined()
          expect(target.error).toBeUndefined()
        } else {
          expect(retry).not.toHaveBeenCalled()
          expect(target).toMatchObject({ state: 'failed', error: 'r1', content: 'v1' })
          if (action === 'switch') expect(chat.messages.value).toEqual([])
        }
      } finally {
        app.unmount()
      }
    }
  )
})

describe('Studio integration contracts', () => {
  const panel = read('assistant/ChatPanel.vue')
  const drawer = read('assistant/drawer/AiDrawerChat.vue')
  const design = read('app/design.vue')
  it('keeps trace creation, retry and stop controls in both entry points', () => {
    for (const src of [panel, drawer]) {
      expect(src).not.toContain('randomUUID')
      expect(src.match(/requestId\.value = newTraceId\(\)/g)).toHaveLength(2)
      for (const token of [
        'isUserStoppedMessage(',
        'data-test="msg-stopped-badge"',
        'copyMessage(',
        'copiedKey',
        'c5AiStudio.assistant.regenerate',
        'await applyChatRetry(',
        "t('aiDrawer.retryNeedRefresh')"
      ]) {
        expect(src).toContain(token)
      }
    }
    expect(drawer).toContain('<AiDrawerCloseButton @close=')
    expect(drawer).not.toContain("aiDrawer.close'")
    for (const token of [
      'async function loadSessions(autoSelect = true)',
      'if (autoSelect && !activeId.value && sessions.value[0])',
      'await loadSessions(!row?.id)',
      '.ai-chat-sessions-toggle',
      'html.dark .ai-chat-send-btn.is-disabled',
      'pickAssistantMessageId, applyChatRetry',
      'async function retry(',
      'async function regenerate('
    ]) {
      expect(panel).toContain(token)
    }
    expect(panel).toMatch(/\.ai-chat-panel\.narrow \.ai-chat-sessions\s*\{[^}]*z-index: 20/)
    expect(
      panel.slice(
        panel.indexOf('function bindStreamHandlers'),
        panel.indexOf('async function stream(')
      )
    ).not.toContain('ElMessage.error')
  })
  it('keeps responsive layout, focus, preflight and unsaved change guards', () => {
    for (const token of [
      'useWindowSize',
      'isCompactDesktop = computed(() => viewportWidth.value <= 1360)',
      'isNarrow = computed(() => viewportWidth.value <= 768)',
      'is-props-collapsed',
      'ResizeObserver',
      'scheduleFitView',
      'class="flow-mobile-bar"',
      'class="toolbar-actions"',
      'validateWorkflowGraph(',
      'focusDiagnosticNode',
      'selected.value = node',
      'propsOpen.value = true',
      'nodes: [node.id]',
      '.has-error',
      '.has-warning',
      'dirty.value && !mockOn',
      'onBeforeRouteLeave',
      'onBeforeRouteUpdate',
      'useWorkflowDraft(buildDsl, loadDsl)',
      'c5AiStudio.workflow.runWarnings',
      'c5AiStudio.workflow.runDirty'
    ]) {
      expect(design).toContain(token)
    }
    expect(design.match(/!preflight\(\)/g)).toHaveLength(2)
    const draft = read('app/useWorkflowDraft.ts')
    expect(draft).toContain("window.addEventListener('beforeunload', beforeUnload)")
    expect(draft).toContain("window.removeEventListener('beforeunload', beforeUnload)")
    expect(draft).toMatch(
      /function beforeUnload[\s\S]*?if \(dirty\.value\)[\s\S]*?event\.preventDefault\(\)/
    )
  })
  it('lets narrow action rows grow, stacks diff cells and invalidates on close', () => {
    const actions = drawer.match(/\.ai-dmsg-actions\s*\{([^}]+)\}/)?.[1] ?? ''
    expect(actions).toContain('flex-wrap: wrap')
    expect(actions).toContain('min-height: 24px')
    expect(actions).not.toMatch(/(?:^|;)\s*height:/)
    expect(read('prompt/index.vue')).toMatch(
      /@media \(width <= 640px\)[\s\S]*?\.diff-pair\s*\{[^}]*grid-template-columns: minmax\(0, 1fr\)/
    )
    expect(read('mcp/index.vue')).toMatch(
      /<ElDialog[^>]*v-model="debugVisible"[^>]*@close="closeDebug"/
    )
  })
  it('keeps every Studio locale key paired and button and dialog guards explicit', () => {
    const keys = (value: unknown): string[] =>
      value && typeof value === 'object'
        ? Object.entries(value)
            .flatMap(([name, child]) => keys(child).map((key) => name + '.' + key))
            .sort()
        : ['']
    expect(keys(en.c5AiStudio)).toEqual(keys(zh.c5AiStudio))
    expect(JSON.stringify(en.c5AiStudio)).not.toMatch(/\p{Script=Han}/u)
    for (const source of [
      panel,
      drawer,
      design,
      read('app/components/WorkflowDiagnostics.vue'),
      read('prompt/index.vue'),
      read('mcp/index.vue')
    ]) {
      for (const tag of source.match(/<ElButton\b[^>]*>/g) ?? []) {
        expect(tag).toMatch(
          /data-gate-(?:action="(?:create|edit|delete|query|toggle|export|import|submit|special)"|ignore="shell")/
        )
      }
      for (const tag of source.match(/<ElDialog\b[^>]*>/g) ?? [])
        expect(tag).toContain(':close-on-click-modal="false"')
    }
  })
})
