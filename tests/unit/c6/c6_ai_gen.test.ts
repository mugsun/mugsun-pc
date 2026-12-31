// @vitest-environment jsdom
import { readdirSync, readFileSync } from 'node:fs'
import { resolve } from 'node:path'
import { parse } from '@vue/compiler-sfc'
import ElementPlus, { ElMessage } from 'element-plus'
import ts from 'typescript'
import { afterAll, afterEach, beforeAll, describe, expect, it, vi } from 'vitest'
import { createApp, nextTick } from 'vue'
import { createI18n } from 'vue-i18n'
import en from '@/locales/langs/en.json'
import zh from '@/locales/langs/zh.json'
import { advanceSessionEpoch } from '@/utils/sessionEpoch'
import GenLayout from '../../../modules/ai/views/gen/GenLayout.vue'
import {
  contentStats,
  isAbortError,
  pushSnapshot,
  sanitizeMarkdown,
  sanitizeHtmlExport,
  sanitizeSvg,
  snapshotId,
  type GenSnapshot
} from '../../../modules/ai/views/gen/genHelpers'
import {
  buildGenPrompt,
  QUICK_STARTERS,
  type GenMode
} from '../../../modules/ai/views/gen/genPrompt'
import { useGenHistory } from '../../../modules/ai/views/gen/useGenHistory'
import DashboardDesign from '../../../modules/ai/views/dashboard/design.vue'
import {
  canRedo,
  canUndo,
  createHistory,
  exportDashboardSchema,
  push,
  redo,
  undo,
  validateDashboardSchema,
  viewportWidths
} from '../../../modules/ai/views/dashboard/dashboardHistory'
import { normalizeChannel, toChannelForm } from '../../../modules/ai/views/channel/channelForm'
import {
  classifyProbeError,
  diagnoseProbe,
  formatContextWindow,
  formatPrice,
  latencyLevel,
  parseCapabilities,
  withDiagnostics
} from '../../../modules/ai/views/model/modelDiagnostics'
import ProbeDiagnostics from '../../../modules/ai/views/model/ProbeDiagnostics.vue'
import {
  conversationMessages,
  exportConversationMarkdown,
  filterMessages
} from '../../../modules/ai/views/conversation/conversationUtils'
import { scopeBadge, secretHealth } from '../../../modules/ai/views/secret/secretHealth'

type Stream = {
  onChunk: (chunk: string) => void
  onDone: () => void
  onError: (error: unknown) => void
}
const api = vi.hoisted(() => ({
  fetchAiGenStream:
    vi.fn<
      (mode: string, data: { prompt: string }, callbacks: Stream) => Promise<AbortController>
    >(),
  fetchAiGenExport: vi.fn(),
  fetchAiDashboardDetail: vi.fn(async () => ({ id: '1', name: 'v1', dslJson: '{"charts":[]}' })),
  fetchAiModelPage: vi.fn(async () => ({ records: [] }))
}))
vi.mock('../../../modules/ai/api', () => api)
vi.mock('vue-router', () => ({ useRoute: () => ({ params: { id: '1' } }), useRouter: () => ({}) }))
vi.mock('../../../modules/ai/views/shared/AiNotFound.vue', () => ({ default: () => null }))
vi.mock('@/components/core/others/art-empty-state/index.vue', () => ({ default: () => null }))
vi.mock('@/components/core/base/art-svg-icon/index.vue', () => ({ default: () => null }))

const root = resolve(__dirname, '../../../modules/ai/views')
const source = (file: string) => readFileSync(resolve(root, file), 'utf8')
const modes: GenMode[] = ['article', 'layout', 'marketing', 'mindmap', 'poster', 'product', 'svg']
const i18n = () => createI18n({ legacy: false, locale: 'en', messages: { en } })
const form = {
  topic: 'v1',
  title: '',
  subtitle: '',
  style: '',
  category: '',
  extra: '',
  preset: 's1'
}
const snapshot = (id: string, mode: GenMode = 'article'): GenSnapshot => ({
  id,
  mode,
  createdAt: 1,
  modelId: 's1',
  form: { ...form },
  prompt: 'v1',
  content: id
})
const hex = /#[0-9a-f]{3,8}/gi

// jsdom does not lay out auto-width form labels. Give Element Plus an actual
// computed width while mounting the real forms, just as the browser would.
const formMetrics = document.createElement('style')
beforeAll(() => {
  formMetrics.textContent =
    '.el-form-item__label-wrap, .el-form-item__label-wrap > *, .el-form-item__label { width: 64px !important }'
  document.head.append(formMetrics)
})
afterAll(() => formMetrics.remove())

describe('Gen / sanitized preview and exports', () => {
  it('retains native SVG geometry and local gradients as parseable XML', () => {
    const raw =
      '<svg><defs><linearGradient id="g1"><stop offset="0"/></linearGradient></defs><rect fill="url(#g1)"/><path d="M1 1"/></svg>'
    const xml = sanitizeSvg('v1\n' + raw)
    const doc = new DOMParser().parseFromString(xml, 'image/svg+xml')
    expect(doc.documentElement.localName).toBe('svg')
    expect(doc.querySelector('defs linearGradient')?.id).toBe('g1')
    expect(doc.querySelector('rect')?.getAttribute('fill')).toBe('url(#g1)')
    expect(doc.querySelector('path')?.getAttribute('d')).toBe('M1 1')
    expect(sanitizeSvg(xml)).toBe(xml)
    expect(sanitizeSvg('v1')).toBe('')
  })

  it.each(['script', 'foreignObject', 'iframe', 'object', 'embed', 'style', 'animate', 'set'])(
    'removes active SVG node %s',
    (tag) => {
      const result = sanitizeSvg(`<svg><rect/><${tag}>v1</${tag}></svg>`)
      expect(result).toContain('<rect')
      expect(result.toLowerCase()).not.toContain('<' + tag.toLowerCase())
    }
  )

  it('strips event attributes even when mixed case or outside common event lists', () => {
    const result = sanitizeSvg(
      '<svg onload="s1"><path onclick="s1" onerror="s1" onfocus="s1" onPointerEnter="s1" onbegin="s1"/></svg>'
    )
    expect(result).toContain('<path')
    expect(result).not.toMatch(/\son\w+=/i)
  })

  it.each(['javascript:v1', 'vbscript:v1', 'data:text/html,v1', 'java&#9;script:v1'])(
    'strips unsafe SVG references in both namespaces (%s)',
    (url) => {
      const result = sanitizeSvg(
        `<svg><a href="${url}"><rect/></a><image xlink:href="${url}"/><path fill="url(${url})"/></svg>`
      )
      expect(result).toContain('<rect')
      expect(result).not.toMatch(/href=|script:|data:text|url\(/i)
    }
  )

  it('produces a standalone, theme-aware HTML file with no active markup', () => {
    const html = sanitizeHtmlExport(
      '<p onclick="s1">v1</p><script>s1</script><iframe></iframe><img onerror="s1"><a href="javascript:v1">r1</a>'
    )
    expect(html).toContain('<p>v1</p>')
    expect(html).toContain('color-scheme:light dark')
    expect(html).toContain("default-src 'none'")
    expect(html).not.toMatch(/<script|<iframe|<img|onclick|onerror|javascript:|s1/i)
    expect(html.match(hex)).toBeNull()
    expect(sanitizeHtmlExport('<script>v1</script>')).toBe('')
    expect(sanitizeHtmlExport('<svg><rect/></svg>', 'svg')).toContain('<rect')
  })
})

describe('Gen / session, prompts and stream lifecycle', () => {
  afterEach(() => {
    vi.unstubAllGlobals()
    vi.restoreAllMocks()
    api.fetchAiGenStream.mockReset()
    ElMessage.closeAll()
    advanceSessionEpoch()
  })

  it('keeps the newest ten per mode, shares them across mounts and clears on session change', () => {
    const a = useGenHistory('article')
    const b = useGenHistory('svg')
    for (let i = 1; i <= 11; i++) a.record(snapshot('v' + i))
    b.record(snapshot('s1', 'svg'))
    a.record(snapshot('s2', 'svg'))
    expect(a.entries.value).toHaveLength(10)
    expect(a.entries.value.at(-1)?.id).toBe('v2')
    expect(a.entries.value[0].id).toBe('v11')
    expect(useGenHistory('article').entries.value).toEqual(a.entries.value)
    a.remove('v5')
    expect(a.entries.value.map((item) => item.id)).not.toContain('v5')
    expect(a.entries.value).toHaveLength(9)
    expect(b.entries.value.map((item) => item.id)).toEqual(['s1'])
    advanceSessionEpoch()
    expect(a.entries.value).toEqual([])
    expect(b.entries.value).toEqual([])
  })

  it('captures form values and compares Unicode characters and CRLF lines', () => {
    const draft = { ...snapshot('v1'), form: { ...form } }
    const entries = pushSnapshot([], draft)
    draft.form.topic = 'v2'
    expect(entries[0].form.topic).toBe('v1')
    expect(pushSnapshot(entries, draft)).toHaveLength(1)
    expect(contentStats('')).toEqual({ chars: 0, lines: 0 })
    expect(contentStats('v1\r\n🌱')).toEqual({ chars: 5, lines: 2 })
  })

  it('uses crypto or a monotonic fallback even in the same millisecond', () => {
    const uuid = vi.fn().mockReturnValueOnce('v1').mockReturnValueOnce('v2')
    vi.stubGlobal('crypto', { randomUUID: uuid })
    expect(snapshotId()).not.toBe(snapshotId())
    expect(uuid).toHaveBeenCalledTimes(2)
    vi.stubGlobal('crypto', {})
    vi.spyOn(Date, 'now').mockReturnValue(1)
    expect(new Set(Array.from({ length: 12 }, () => snapshotId())).size).toBe(12)
  })

  it.each(modes)('binds the %s page to its own translated quick starters', (mode) => {
    const page = source(`gen/${mode}.vue`)
    expect(page).toContain('<GenLayout')
    expect(page).toContain(`type="${mode}"`)
    expect(page).toContain(`:starters="QUICK_STARTERS.${mode}"`)
    const chips = QUICK_STARTERS[mode]
    expect(new Set(chips).size).toBeGreaterThanOrEqual(2)
    for (const chip of chips) {
      expect(zh.c6AiGen.starters[chip].label).toBeTruthy()
      expect(en.c6AiGen.starters[chip].text).toBeTruthy()
    }
    const prompt = buildGenPrompt(mode, { ...form, extra: 's1' }, 'en')
    expect(prompt).toContain('s1')
    expect(prompt).toContain(mode)
    expect(prompt).toContain('English')
  })

  it('distinguishes abort signals and normal exceptions', () => {
    expect(isAbortError(new DOMException('v1', 'AbortError'))).toBe(true)
    expect(isAbortError('AbortError')).toBe(true)
    expect(isAbortError(new Error('v1'))).toBe(false)
  })

  it('runs the generator, ignores late chunks, compares and restores a finished snapshot', async () => {
    const host = document.createElement('div')
    document.body.append(host)
    const controller = new AbortController()
    api.fetchAiGenStream
      .mockResolvedValueOnce(controller)
      .mockImplementation(async () => new AbortController())
    const app = createApp(GenLayout, {
      type: 'article',
      title: 'v1',
      starters: QUICK_STARTERS.article
    })
    app.use(i18n()).use(ElementPlus)
    app.component('ArtSvgIcon', () => null)
    const history = useGenHistory('article')
    const click = (label: string) => {
      const button = Array.from(document.querySelectorAll('button')).find((node) =>
        node.textContent?.trim().startsWith(label)
      )
      if (!button) throw new Error('Missing button ' + label)
      button.click()
    }
    const status = () => host.querySelector('.ai-gen-preview__label')?.textContent
    const generate = async (index: number) => {
      click(en.aiGen.generate)
      await vi.waitFor(() => {
        if (!api.fetchAiGenStream.mock.calls[index]) throw new Error('Waiting for stream')
      })
      return api.fetchAiGenStream.mock.calls[index][2]
    }
    try {
      app.mount(host)
      await nextTick()
      expect(status()).toContain(en.c6AiGen.status.idle)
      click(en.c6AiGen.starters.outline.label)
      await nextTick()
      const first = await generate(0)
      expect(api.fetchAiGenStream.mock.calls[0][1].prompt).toContain(
        en.c6AiGen.starters.outline.text
      )
      expect(status()).toContain(en.c6AiGen.status.streaming)
      click(en.c6AiGen.gen.stop)
      first.onChunk('s1')
      first.onDone()
      await nextTick()
      expect(controller.signal.aborted).toBe(true)
      expect(status()).toContain(en.c6AiGen.status.aborted)
      expect(history.entries.value).toEqual([])
      const second = await generate(1)
      second.onError(new DOMException('v1', 'AbortError'))
      await nextTick()
      expect(status()).toContain(en.c6AiGen.status.aborted)
      const third = await generate(2)
      third.onError(new Error('v1'))
      third.onDone()
      await nextTick()
      expect(status()).toContain(en.c6AiGen.status.error)
      const last = await generate(3)
      last.onChunk('r1')
      last.onDone()
      await nextTick()
      expect(status()).toContain(en.c6AiGen.status.completed)
      expect(history.entries.value.map((item) => item.content)).toEqual(['r1'])
      click(en.aiGen.reset)
      await nextTick()
      click(en.c6AiGen.gen.history)
      await vi.waitFor(() => {
        if (!document.querySelector('.comparison')) throw new Error('Waiting for drawer')
      })
      expect(document.querySelectorAll('.comparison article')).toHaveLength(2)
      expect(document.querySelector('.comparison')?.textContent).toContain('r1')
      click(en.c6AiGen.gen.restore)
      await nextTick()
      expect(host.querySelector('.ai-gen-preview__body')?.textContent).toBe('r1')
      expect(host.querySelector('textarea')?.value).toContain(en.c6AiGen.starters.outline.text)
    } finally {
      app.unmount()
      host.remove()
    }
  })
})

describe('Dashboard / layout history and untrusted JSON', () => {
  const chart = { id: 'v1', type: 's1', x: 0, y: 0, w: 12, h: 2 }
  const serialize = (...charts: unknown[]) => JSON.stringify({ charts })
  it('undoes and redoes without mutating old states and abandons an edited branch', () => {
    const initial = createHistory('v1')
    expect(canUndo(initial)).toBe(false)
    expect(undo(initial)).toBe(initial)
    expect(redo(initial)).toBe(initial)
    const next = push(initial, 'v2')
    expect(canUndo(next)).toBe(true)
    expect(push(next, 'v2')).toBe(next)
    expect(initial.present).toBe('v1')
    const back = undo(next)
    expect(back.present).toBe('v1')
    expect(canRedo(back)).toBe(true)
    expect(redo(back)).toEqual(next)
    const branch = push(back, 'v3')
    expect(canRedo(branch)).toBe(false)
    expect(redo(branch).present).toBe('v3')
    expect(back.future).toEqual(['v2'])
  })
  it('limits history, rejecting external writes to each snapshot and both stacks', () => {
    const current = ['v2', 'v3', 'v4'].reduce(push, createHistory('v1', 2))
    expect(current.past).toEqual(['v2', 'v3'])
    expect(undo(undo(undo(current))).present).toBe('v2')
    const back = undo(current)
    expect(Reflect.set(back, 'present', 'r1')).toBe(false)
    expect(Reflect.set(back.past, 0, 'r1')).toBe(false)
    expect(Reflect.set(back.future, 0, 'r1')).toBe(false)
    expect(redo(back)).toEqual(current)
  })
  it('round-trips native layouts with chart options and supports explicit width and height', () => {
    const raw = serialize({ ...chart, options: { s1: [1] } })
    const exported = exportDashboardSchema(raw)
    expect(JSON.parse(exported)).toEqual(JSON.parse(raw))
    const parsed = validateDashboardSchema(exported)
    expect(parsed).toMatchObject({ ok: true, errors: [], items: [chart] })
    expect(validateDashboardSchema(serialize()).ok).toBe(true)
    const other = JSON.stringify({
      components: [{ id: 1, type: 's1', x: 23, y: 999, width: 1, height: 1 }]
    })
    expect(validateDashboardSchema(other)).toMatchObject({
      ok: true,
      items: [{ id: '1', w: 1, h: 1 }]
    })
  })
  it.each([
    ['{', '$', 'syntax'],
    ['[]', '$', 'root'],
    ['{}', '$.charts', 'list'],
    ['{"components":{}}', '$.components', 'list'],
    ['{"charts":[],"components":[]}', '$', 'ambiguous'],
    [serialize(null), '$.charts[0]', 'item'],
    [serialize({}), '$.charts[0].id', 'id'],
    [serialize({ ...chart, type: ' ' }), '$.charts[0].type', 'type'],
    [serialize({ ...chart, title: 1 }), '$.charts[0].title', 'title'],
    [serialize(chart, chart), '$.charts[1].id', 'duplicate'],
    [serialize({ ...chart, id: 1 }, { ...chart, id: '1' }), '$.charts[1].id', 'duplicate'],
    [serialize({ ...chart, x: -1 }), '$.charts[0].x', 'coordinate'],
    [serialize({ ...chart, y: 1000 }), '$.charts[0].y', 'coordinate'],
    [serialize({ ...chart, x: 0.5 }), '$.charts[0].x', 'coordinate'],
    [serialize({ ...chart, w: 0 }), '$.charts[0].w', 'size'],
    [serialize({ ...chart, h: '2' }), '$.charts[0].h', 'size'],
    [serialize({ ...chart, h: 0 }), '$.charts[0].h', 'size'],
    [serialize({ ...chart, x: 13 }), '$.charts[0].w', 'bounds'],
    [serialize({ ...chart, y: 999 }), '$.charts[0].h', 'bounds'],
    [serialize({ ...chart, width: 1 }), '$.charts[0].width', 'ambiguous']
  ])('rejects %s at %s with reason %s', (raw, path, reason) => {
    const result = validateDashboardSchema(raw)
    expect(result.ok).toBe(false)
    expect(result.errors).toContainEqual({ path, reason })
    expect(() => exportDashboardSchema(raw)).toThrow(reason)
  })
  it.each(['__proto__', 'constructor', 'prototype'])(
    'rejects nested pollution key %s before import',
    (key) => {
      const raw = serialize({ ...chart, options: [{ [key]: 's1' }] })
      expect(validateDashboardSchema(raw)).toEqual({
        ok: false,
        errors: [{ path: `$.charts[0].options[0].${key}`, reason: 'unsafeKey' }]
      })
      expect(validateDashboardSchema(JSON.stringify({ charts: [], [key]: {} })).ok).toBe(false)
    }
  )
  it('binds all three viewport widths, scoped undo and redo, and import checkpoints', () => {
    const design = source('dashboard/design.vue')
    expect(viewportWidths).toEqual({ desktop: 1440, tablet: 768, mobile: 390 })
    expect(design).toContain('in viewportWidths')
    expect(design).toContain('viewportWidths[viewport]')
    expect(design).toContain("addEventListener('keydown', onShortcut)")
    expect(design).toContain("removeEventListener('keydown', onShortcut)")
    expect(design).toContain('onBeforeUnmount(unlisten)')
    expect(design).toContain('onDeactivated(unlisten)')
    expect(design).toMatch(/event\.ctrlKey\s*\|\|\s*event\.metaKey/)
    expect(design).toMatch(/key === 'y' \|\| event\.shiftKey/)
    expect(design).toContain('input,textarea,[contenteditable]')
    expect(design).toContain('node.isContentEditable')
    expect(design).toContain('<ArtSvgIcon')
    expect(design).toMatch(
      /dslText\.value = exportDashboardSchema\(transferText\.value\)\s+checkpoint\(\)/
    )
  })
})

describe('Model and Channel / metadata and probe contracts', () => {
  it('displays free and fractional prices, never treating missing prices as zero', () => {
    expect(formatPrice(0)).toBe('0')
    expect(formatPrice('0.001')).toBe('0.001')
    expect(formatPrice(-1)).toBe('—')
    expect(formatPrice(null)).toBe('—')
    expect(formatPrice('s1')).toBe('—')
  })
  it.each([
    [128000, '128K'],
    [131072, '128K'],
    [1000000, '1M'],
    [1048576, '1M'],
    ['128k', '128K'],
    [0, '—'],
    [1234, '1234']
  ] as const)('formats window %s as %s', (value, expected) => {
    expect(formatContextWindow(value)).toBe(expected)
  })
  it('merges flags, strings, arrays and optional serialized capability objects without duplicates', () => {
    const caps = parseCapabilities({
      visionFlag: 1,
      capabilities: 'vision,tool_calling',
      features: ['reasoning', 'stream'],
      capabilitiesJson: '{"jsonMode":true}'
    })
    expect(caps).toEqual(['vision', 'tools', 'reasoning', 'structured', 'streaming'])
    expect(
      parseCapabilities({ capabilitiesJson: '{', supportsTools: false, visionFlag: 0 })
    ).toEqual([])
  })
  it.each([
    [0, 'fast'],
    [499, 'fast'],
    [500, 'normal'],
    [1499, 'normal'],
    [1500, 'slow'],
    [2999, 'slow'],
    [3000, 'critical']
  ] as const)('grades %s ms as %s', (ms, level) => {
    expect(latencyLevel(ms)).toBe(level)
  })
  it.each([
    [401, 'auth'],
    [{ response: { status: 403 } }, 'auth'],
    [429, 'rate_limit'],
    [408, 'timeout'],
    [504, 'timeout'],
    [{ name: 'AbortError' }, 'timeout'],
    ['ECONNREFUSED', 'network'],
    [422, 'http_client'],
    [503, 'http_server'],
    ['v1', 'unknown']
  ] as const)('classifies %j and renders a localized %s hint', (error, kind) => {
    expect(classifyProbeError(error)).toBe(kind)
    const result = diagnoseProbe(error, 500, true)
    expect(result).toMatchObject({ ms: 500, level: 'normal', error: kind })
    const host = document.createElement('div')
    const app = createApp(ProbeDiagnostics, { result })
    app.use(i18n()).use(ElementPlus)
    try {
      app.mount(host)
      expect(host.textContent).toContain('500 ms')
      expect(host.textContent).toContain(en.c6AiGen.probe.errors[kind])
      expect(host.textContent).toContain(en.c6AiGen.probe.tips[kind])
      expect(zh.c6AiGen.probe.tips[kind]).toBeTruthy()
    } finally {
      app.unmount()
    }
  })
  it('observes one request, respects server timing and preserves both results and errors', async () => {
    const reply = { success: true, latencyMs: 0 }
    const publish = vi.fn()
    const request = vi.fn(async (id: string) => {
      if (id === 'v1') return reply
      throw new Error('429')
    })
    const run = withDiagnostics(request, publish)
    await expect(run('v1')).resolves.toBe(reply)
    expect(request).toHaveBeenCalledTimes(1)
    expect(publish).toHaveBeenCalledWith({ ms: 0, level: 'fast', error: null })
    await expect(run('s1')).rejects.toThrow('429')
    expect(publish).toHaveBeenLastCalledWith(expect.objectContaining({ error: 'rate_limit' }))
    expect(diagnoseProbe({ success: false, message: 'v1' }, 1).error).toBe('unknown')
  })
  it('keeps masked channel values out of the editable webhook and preserves API aliases', () => {
    const row = normalizeChannel({
      id: 'v1',
      alias: 's1',
      channelCode: 'webhook',
      paramsSample: '**',
      templateCode: 'r1',
      status: 0
    })
    expect(row).toMatchObject({ name: 's1', channelType: 'webhook', webhookUrl: '**', appId: 'r1' })
    expect(toChannelForm(row)).toMatchObject({ webhookUrl: '', savedWebhook: '**', status: 0 })
    expect(row.webhookUrl).toBe('**')
    expect(toChannelForm()).toEqual({ channelType: 'webhook', status: 1 })
    const channel = source('channel/index.vue')
    expect(channel).toContain("paramsSample: form.webhookUrl || ''")
    expect(channel).toContain('formRef.value?.validate()')
    expect(channel).toContain('requiredRule')
  })
  it.each([
    ['model', 'ai:model:test', 'fetchTestAiModel'],
    ['channel', 'ai:channel:debug', 'fetchDebugAiChannel']
  ])('preserves %s probe permissions and useAiCheck flow', (dir, perm, probe) => {
    const src = source(dir + '/index.vue')
    expect(src).toContain('useAiCheck(')
    expect(src).toContain('withDiagnostics(' + probe)
    expect(src).toContain(`diagnostic && hasPerm('${perm}')`)
    expect(src).toContain('<AiCheckStatus')
    expect(src).toContain('<ProbeDiagnostics')
  })
})

describe('Conversation / filtered Markdown', () => {
  const messages = conversationMessages({
    messages: [
      { role: 'r1', createTime: 's1', content: 'V1' },
      { role: 'r2', time: 's2', content: 'v2' }
    ]
  })
  it('filters by case-insensitive role or content and restores all records when cleared', () => {
    expect(filterMessages(messages, ' v1 ')).toEqual([messages[0]])
    expect(filterMessages(messages, 'R2')).toEqual([messages[1]])
    expect(filterMessages(messages, 'v')).toHaveLength(2)
    expect(filterMessages(messages, '   ')).toEqual(messages)
    expect(filterMessages(messages, 's3')).toHaveLength(0)
    expect(conversationMessages({ records: messages })).toEqual(messages)
    expect(conversationMessages(null)).toEqual([])
    const component = source('conversation/index.vue')
    expect(component).toContain('count: matches.length')
    expect(component).toContain('total: detailMsgs.length')
    expect(component).toMatch(/exportConversationMarkdown\(\s*matches\.value/)
  })
  it('keeps role, time and message order while neutralizing tags, controls and headings', () => {
    const md = exportConversationMarkdown(
      [
        {
          ...messages[0],
          content: 'V1\u0001<script>s3</script><iframe>s3</iframe><img onerror="s3">\n# r3'
        },
        { ...messages[1], content: 'v2 [r1](javascript:s1)' }
      ],
      '<b>s1</b>'
    )
    expect(md).toContain('# s1')
    expect(md).toContain('## r1 · s1')
    expect(md).toContain('## r2 · s2')
    expect(md.indexOf('V1')).toBeLessThan(md.indexOf('v2'))
    expect(md).toContain('    # r3')
    expect(md).not.toMatch(/<|onerror|script:|s3/i)
    expect(md).not.toContain(String.fromCharCode(1))
  })

  it.each([
    '[x](java&#x73;cript:v1)',
    '[x](java&#9;script:v1)',
    '[x](&#x6a;avascript:v1)',
    '[x](jav\tascript:v1)',
    '[x](jav\nascript:v1)',
    '[x](java&amp;#x73;cript:v1)',
    '[id]: java&#x73;cript:v1',
    '[id]: <java&#x73;cript:v1>',
    '[id]: &colon;javascript:v1',
    '[id]: java&tab;script:v1',
    '[id]: java&newline;script:v1'
  ])('neutralizes encoded or control-separated unsafe link %s', (value) => {
    const clean = sanitizeMarkdown(value)
    expect(clean).not.toMatch(/javascript|vbscript|data:|file:|blob:/i)
  })

  it.each([
    '[x](https://s1)',
    '[x](http://s1)',
    '[x](mailto:s1)',
    '[x](#anchor)',
    '[x](path/v1)',
    '[x](<https://s1>)',
    '[id]: https://s1',
    '[id]: <mailto:s1>'
  ])('keeps safe inline and reference link %s', (value) => {
    const clean = sanitizeMarkdown(value)
    expect(clean).toContain(value)
  })

  it('keeps ordinary text protection for an entity-obscured dangerous scheme', () => {
    expect(sanitizeMarkdown('plain java&amp;#x73;cript:v1')).not.toMatch(/javascript:/i)
  })
})

describe('Secret / fixed-time rotation and one-time display', () => {
  const now = Date.UTC(2026, 0, 1)
  const day = 86400000
  const age = (days: number) => ({ createTime: now - days * day, status: 1 })
  it('normalizes scopes without upgrading unknown values to tenant', () => {
    expect(scopeBadge(' TENANT ').label).toBe('aiSecret.scopeTenant')
    expect(scopeBadge('user').type).toBe('success')
    expect(scopeBadge('APP').label).toBe('aiSecret.scopeApp')
    expect(scopeBadge('v1').type).toBe('info')
  })
  it('uses inclusive warning and rotation deadlines and restarts age on rotation', () => {
    expect(secretHealth(age(82), now)).toEqual({ state: 'healthy', days: 82, cycle: 90 })
    expect(secretHealth(age(83), now).state).toBe('due_soon')
    expect(secretHealth(age(89), now).state).toBe('due_soon')
    expect(secretHealth(age(90), now).state).toBe('overdue')
    expect(secretHealth({ ...age(90), lastRotateTime: now - day }, now)).toMatchObject({
      days: 1,
      state: 'healthy'
    })
    expect(secretHealth({ ...age(30), rotationDays: 30 }, now).state).toBe('overdue')
    expect(secretHealth({ createTime: 's1' }, now)).toMatchObject({ state: null, days: null })
  })
  it('applies expiry and disabled precedence at the exact boundary', () => {
    expect(secretHealth({ ...age(1), expireTime: now + 7 * day + 1 }, now).state).toBe('healthy')
    expect(secretHealth({ ...age(1), expireTime: now + 7 * day }, now).state).toBe('due_soon')
    expect(secretHealth({ ...age(91), expireTime: now }, now).state).toBe('expired')
    expect(secretHealth({ ...age(91), expireTime: now, status: 0 }, now).state).toBe('disabled')
  })
  it('keeps masked list values, a one-time-only dialog, cleanup and both replay guards', () => {
    const src = source('secret/index.vue')
    expect(src).toContain("hasPerm('ai:secret:save')")
    expect(src).toContain('r?.createdOnce === true && r.apiKey && !editing')
    expect(src).toContain('await showOneTimeCredentials(')
    expect(src).toMatch(/<ElCard\b[^>]*class="[^"]*\brr-block\b[^"]*"[^>]*\bdata-track-mask\b/)
    const maskColumn = src.slice(
      src.indexOf("prop: 'apiKeyMask'"),
      src.indexOf("prop: 'scopeType'")
    )
    expect(maskColumn).toContain("className: 'font-mono-code rr-block'")
    expect(maskColumn).toContain("=> row.apiKeyMask || '***'")
    expect(maskColumn).not.toMatch(/row\.(apiKey|secretKey)\b/)
    expect(src).toContain("item.value = ''")
    expect(src).toContain("r.apiKey = ''")
    expect(src).toContain("r.secretKey = ''")
    const list = src.slice(src.indexOf('records.value ='), src.indexOf('total.value ='))
    expect(list).toContain('apiKeyMask: row.apiKeyMask')
    expect(list).not.toMatch(/\.\.\.row|row\.(apiKey|secretKey)\b/)
    const panel = readFileSync(
      resolve(__dirname, '../../../src/utils/security/oneTimePassword.ts'),
      'utf8'
    )
    expect(panel).toMatch(/class: 'otp-box rr-block', 'data-track-mask': ''/)
    expect(panel).toMatch(/class: 'rr-block',\s*'data-track-mask': ''/)
  })
})

const dirs = ['gen', 'dashboard', 'model', 'channel', 'conversation', 'secret']
const files = dirs.flatMap((dir) =>
  readdirSync(resolve(root, dir), { recursive: true, encoding: 'utf8' })
    .filter((file) => /\.(ts|vue)$/.test(file))
    .map((file) => dir + '/' + file)
)

type Template = NonNullable<ReturnType<typeof parse>['descriptor']['template']>
type Child = NonNullable<Template['ast']>['children'][number]

function inspectIcons(nodes: readonly Child[], errors: string[], inButton = false) {
  for (const node of nodes) {
    if (node.type !== 1) continue
    const tag = node.tag.replaceAll('-', '').toLowerCase()
    const button = tag === 'elbutton' || tag === 'button'
    if (
      button &&
      node.props.some((prop) => /^(?:v-bind:|:)?(?:loading-)?icon\s*=/.test(prop.loc.source))
    )
      errors.push('button icon prop')
    if (inButton && tag !== 'artsvgicon' && (tag.endsWith('icon') || ['svg', 'i'].includes(tag)))
      errors.push('expected ArtSvgIcon instead of ' + node.tag)
    inspectIcons(node.children, errors, inButton || button)
  }
}

function violations(file: string) {
  const text = source(file)
  const errors: string[] = []
  const sfc = file.endsWith('.vue') ? parse(text, { filename: file }) : undefined
  if (sfc?.errors.length) errors.push('Vue parse')
  const script = sfc
    ? [sfc.descriptor.script?.content, sfc.descriptor.scriptSetup?.content].join('\n')
    : text
  const ast = ts.createSourceFile(file + '.ts', script, ts.ScriptTarget.Latest, true)
  function visit(node: ts.Node) {
    if (node.kind === ts.SyntaxKind.AnyKeyword) errors.push('AnyKeyword')
    if (ts.isCallExpression(node)) {
      const target = node.expression
      const callee = target.getText(ast)
      if (
        ((ts.isPropertyAccessExpression(target) && target.name.text === 'random') ||
          (ts.isElementAccessExpression(target) &&
            ts.isStringLiteral(target.argumentExpression) &&
            target.argumentExpression.text === 'random')) &&
        target.expression.getText(ast) === 'Math'
      )
        errors.push('Math.random')
      if (callee === 'h' && node.arguments[0]?.getText(ast) === 'ElButton') {
        const body = node.getText(ast)
        if (
          /\bh\(\s*(?:(?!ArtSvgIcon)\w*Icon\b|['"](?:svg|i)['"])/.test(body) ||
          /\bicon\s*:/.test(node.arguments[1]?.getText(ast) ?? '')
        )
          errors.push('render button icon')
      }
    }
    ts.forEachChild(node, visit)
  }
  visit(ast)
  if (text.match(hex)) errors.push('HEX')
  const template = sfc?.descriptor.template
  if (template) {
    if (!template.ast) errors.push('missing template AST')
    else inspectIcons(template.ast.children, errors)
  }
  return errors
}

function localeShape(value: unknown, prefix = ''): Record<string, string[]> {
  if (typeof value === 'string') return { [prefix]: (value.match(/\{[^{}]+\}/g) ?? []).sort() }
  if (!value || typeof value !== 'object') throw new Error(prefix)
  return Object.fromEntries(
    Object.entries(value).flatMap(([name, child]) =>
      Object.entries(localeShape(child, prefix + '.' + name))
    )
  )
}

describe('C6 / source and translation invariants', () => {
  it.each(files)('checks types, colors, IDs and button icons in %s', (file) => {
    expect(violations(file)).toEqual([])
  })
  it('covers every owned directory and uses ArtSvgIcon for designer actions', () => {
    expect(new Set(files.map((file) => file.split('/')[0]))).toEqual(new Set(dirs))
    expect(source('dashboard/design.vue').match(/<ArtSvgIcon\b/g)?.length).toBeGreaterThanOrEqual(4)
  })
  it('uses complete, translatable C6 keys even in shared components and lookup tables', () => {
    const keys = new Set<string>()
    for (const file of files) {
      const src = source(file)
      for (const match of src.matchAll(/['"`](c6AiGen\.[\w.]+)['"`]/g)) keys.add(match[1])
      expect(src, file).not.toMatch(/(?<![\w.])\$?t\(\s*(?:`|['"][\w.]+['"]\s*\+)/)
    }
    expect([...keys].sort()).toEqual(Object.keys(localeShape(en.c6AiGen, 'c6AiGen')).sort())
  })
  it('aligns the complete key structure and placeholders without CJK in English', () => {
    const english = localeShape(en.c6AiGen)
    expect(Object.keys(english).length).toBeGreaterThan(0)
    expect(english).toEqual(localeShape(zh.c6AiGen))
    expect(JSON.stringify(en.c6AiGen)).not.toMatch(
      /[\p{Script=Han}\p{Script=Hiragana}\p{Script=Katakana}\p{Script=Hangul}]/u
    )
  })
})

it('edits a dashboard, protects native editing, and releases its keyboard handler on unmount', async () => {
  const host = document.createElement('div')
  document.body.append(host)
  const app = createApp(DashboardDesign)
  app.use(i18n()).use(ElementPlus)
  app.component('ArtSvgIcon', () => null)
  const shortcut = async (
    target: EventTarget,
    key = 'z',
    flags: KeyboardEventInit = { ctrlKey: true }
  ) => {
    const event = new KeyboardEvent('keydown', { ...flags, key, bubbles: true, cancelable: true })
    target.dispatchEvent(event)
    await nextTick()
    return event.defaultPrevented
  }
  try {
    app.mount(host)
    await vi.waitFor(() => {
      if (host.querySelector('input')?.value !== 'v1') throw new Error('Loading')
    })
    const editor = host.querySelector('textarea')
    if (!editor) throw new Error('Missing editor')
    const before = editor.value
    const next = JSON.stringify({ charts: [{ id: 'v1', type: 's1', x: 0, y: 0, w: 1, h: 1 }] })
    editor.value = next
    editor.dispatchEvent(new Event('input', { bubbles: true }))
    await nextTick()
    editor.dispatchEvent(new Event('change', { bubbles: true }))
    await nextTick()
    expect(host.querySelector('.tile')?.textContent).toContain('v1')
    const editable = document.createElement('div')
    editable.setAttribute('contenteditable', 'true')
    const child = editable.appendChild(document.createElement('span'))
    host.append(editable)
    expect(await shortcut(child)).toBe(false)
    expect(await shortcut(editor)).toBe(false)
    expect(await shortcut(host.querySelector('input') || host)).toBe(false)
    expect(editor.value).toBe(next)
    expect(await shortcut(host)).toBe(true)
    expect(editor.value).toBe(before)
    expect(await shortcut(host, 'z', { metaKey: true, shiftKey: true })).toBe(true)
    expect(editor.value).toBe(next)
    expect(await shortcut(host, 'z', { metaKey: true })).toBe(true)
    expect(editor.value).toBe(before)
    expect(await shortcut(host, 'y')).toBe(true)
    expect(editor.value).toBe(next)
  } finally {
    app.unmount()
    host.remove()
  }
  expect(await shortcut(document.body)).toBe(false)
})

it('prevents invalid imports, reports a field path and makes valid imports undoable', async () => {
  const host = document.body.appendChild(document.createElement('div'))
  const app = createApp(DashboardDesign)
  app.use(i18n()).use(ElementPlus)
  app.component('ArtSvgIcon', () => null)
  const button = (label: string) => {
    const element = Array.from(document.querySelectorAll('button')).find(
      (b) => b.textContent?.trim() === label
    )
    if (!element) throw new Error('Missing button ' + label)
    return element
  }
  try {
    app.mount(host)
    await vi.waitFor(() => {
      if (host.querySelector('input')?.value !== 'v1') throw new Error('Loading')
    })
    button(en.c6AiGen.dash.import).click()
    const editor = await vi.waitFor(() => {
      const field = document.querySelector<HTMLTextAreaElement>('.el-dialog textarea')
      if (!field) throw new Error('Waiting for import dialog')
      return field
    })
    const edit = async (w: number) => {
      editor.value = JSON.stringify({ charts: [{ id: 'v1', type: 's1', x: 0, y: 0, w, h: 1 }] })
      editor.dispatchEvent(new Event('input', { bubbles: true }))
      await nextTick()
    }
    await edit(0)
    expect(button(en.c6AiGen.dash.apply).disabled).toBe(true)
    expect(document.querySelector('.el-dialog .errors')?.textContent).toContain('$.charts[0].w')
    expect(host.querySelector('.tile')).toBeNull()
    await edit(1)
    expect(button(en.c6AiGen.dash.apply).disabled).toBe(false)
    button(en.c6AiGen.dash.apply).click()
    await nextTick()
    expect(host.querySelector('.tile')?.textContent).toContain('v1')
    button(en.c6AiGen.dash.undo).click()
    await nextTick()
    expect(host.querySelector('.tile')).toBeNull()
    button(en.c6AiGen.dash.redo).click()
    await nextTick()
    expect(host.querySelector('.tile')?.textContent).toContain('v1')
  } finally {
    app.unmount()
    host.remove()
  }
})
