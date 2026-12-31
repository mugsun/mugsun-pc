import { readFileSync } from 'node:fs'
import { afterEach, describe, expect, it, vi } from 'vitest'
import { createApp, h, nextTick, reactive, shallowRef, type Component } from 'vue'
import { createI18n } from 'vue-i18n'
import ElementPlus, { ElMessage } from 'element-plus'
import { parsers } from 'prettier/plugins/yaml'
import type { ParserOptions } from 'prettier'
import { resolveChartColor } from '@/config/modules/chartColors'
import en from '@/locales/langs/en.json'
import zh from '@/locales/langs/zh.json'
import Overview from '@/views/cloud/overview/index.vue'
import Drawer from '@/views/cloud/overview/components/CloudLoggerDrawer.vue'
import Cards from '@/views/cloud/overview/components/CloudHealthCards.vue'
import Charts from '@/views/cloud/overview/components/CloudHealthCharts.vue'
import {
  LOG_BUFFER_LIMIT,
  LOG_LEVELS,
  appendLogLines,
  buildLogExport,
  buildLogFilename,
  countLogLevels,
  createLogTail,
  filterLogLines,
  loggerChanges,
  normalizeLogLevel,
  sanitizeLogText,
  setTailPaused,
  splitLogSegments
} from '@/views/cloud/overview/composables/cloudLogUtils'

const api = vi.hoisted(() => ({
  fetchCloudOverview: vi.fn(),
  fetchCloudOutboxSummary: vi.fn(),
  fetchCloudInstanceLoggers: vi.fn(),
  updateCloudInstanceLogger: vi.fn(),
  replayCloudOutboxEvents: vi.fn(),
  copyText: vi.fn()
}))
const canvas = vi.hoisted(() => ({
  use: vi.fn(),
  init: vi.fn(() => ({
    setOption: vi.fn(),
    dispose: vi.fn(),
    resize: vi.fn()
  }))
}))
const settings = reactive({ isDark: false, systemThemeColor: '' })
vi.mock('@/store/modules/setting', () => ({ useSettingStore: () => settings }))
vi.mock('echarts/core', () => canvas)
vi.mock('@/api/cloud', () => api)
vi.mock('@/utils/clipboard', () => ({ copyText: api.copyText }))
vi.mock('@/components/core/base/art-svg-icon/index.vue', () => ({
  default: (props: { icon: string }) => h('i', { 'data-art-icon': props.icon })
}))
vi.mock('@/views/cloud/overview/components/CloudInstanceTable.vue', () => ({ default: () => null }))
vi.mock('@/views/cloud/overview/components/CloudOutboxPanel.vue', () => ({ default: () => null }))

const cleanup = new Set<() => void>()
function mount(component: Component, props: Record<string, unknown>) {
  const host = document.body.appendChild(document.createElement('div'))
  const instance = shallowRef()
  const app = createApp({ render: () => h(component, { ...props, ref: instance }) })
  app.use(ElementPlus)
  app.use(createI18n({ legacy: false, locale: 'en', messages: { en } }))
  app.directive('perm', () => undefined)
  const unmount = () => {
    cleanup.delete(unmount)
    app.unmount()
    host.remove()
  }
  cleanup.add(unmount)
  app.mount(host)
  return { host, instance, unmount }
}
afterEach(() => {
  for (const stop of cleanup) stop()
  document.body.replaceChildren()
  settings.isDark = false
  vi.restoreAllMocks()
  vi.useRealTimers()
  vi.unstubAllGlobals()
})
function element<T extends HTMLElement = HTMLElement>(selector: string) {
  const el = document.querySelector<T>(selector)
  if (!el) throw new Error(selector)
  return el
}
const logRow = (name: string, effectiveLevel: string) => ({
  name,
  effectiveLevel,
  configuredLevel: null
})
const target = { serviceId: 's1', instanceId: 'i1' }
const snapshot = (level = 'INFO') => ({
  ...target,
  availableLevels: ['INFO', 'ERROR'],
  filter: 'v1',
  loggers: [logRow('r1', level), logRow('r2', 'ERROR'), logRow('<img src=x>', 'WARN')]
})

describe('Cloud log utilities', () => {
  const lines = appendLogLines(createLogTail(), [
    { level: 'info', text: 'v1' },
    { level: ' WARN ', text: 'V1' },
    { level: 'DEBUG', text: 'r1' },
    { level: 'Error', text: 'v1' },
    { level: 'INFO', text: 'v2' },
    { level: 'TRACE', text: 'v3' }
  ]).lines

  it('normalizes levels and only counts unknown levels in ALL', () => {
    expect(normalizeLogLevel(' dEbUg ')).toBe('DEBUG')
    expect(normalizeLogLevel(null)).toBe('—')
    expect(LOG_LEVELS).toEqual(['ALL', 'ERROR', 'WARN', 'INFO', 'DEBUG'])
    expect(countLogLevels(lines)).toEqual({ ALL: 6, ERROR: 1, WARN: 1, INFO: 2, DEBUG: 1 })
    expect(countLogLevels([])).toEqual({ ALL: 0, ERROR: 0, WARN: 0, INFO: 0, DEBUG: 0 })
  })
  it('intersects level and literal keyword filters without renumbering', () => {
    expect(filterLogLines(lines, 'ALL')).toEqual(lines)
    expect(filterLogLines(lines, 'ALL', 'V1').map((row) => row.number)).toEqual([1, 2, 4])
    expect(filterLogLines(lines, 'WARN', 'v1')).toEqual([lines[1]])
    expect(filterLogLines(lines, 'INFO', 'V1')).toEqual([lines[0]])
    expect(filterLogLines(lines, 'ERROR', 'v2')).toEqual([])
    expect(filterLogLines(lines, 'DEBUG', '.*')).toEqual([])
  })
  it('preserves original case, adjacent matches and literal markup', () => {
    const token = '[a-z]+?(.*)'
    const tag = '<img src=x>'
    expect(splitLogSegments('v1' + token + tag, token)).toEqual([
      { text: 'v1', match: false },
      { text: token, match: true },
      { text: tag, match: false }
    ])
    expect(splitLogSegments(tag, tag)).toEqual([{ text: tag, match: true }])
    expect(splitLogSegments('İV1v1', 'v1')).toEqual([
      { text: 'İ', match: false },
      { text: 'V1', match: true },
      { text: 'v1', match: true }
    ])
    expect(splitLogSegments('v1', '')).toEqual([{ text: 'v1', match: false }])
    expect(splitLogSegments('v1', 'r1')).toEqual([{ text: 'v1', match: false }])
  })
  it('ignores reordered snapshots, records effective and configured changes', () => {
    const previous = snapshot().loggers
    expect(loggerChanges([...previous].reverse(), previous, 't1', 'v1')).toEqual([])
    expect(loggerChanges(snapshot('ERROR').loggers, previous, 't1', 'v1')).toEqual([
      { level: 'ERROR', text: 't1 [ERROR] r1 · v1' }
    ])
    expect(
      loggerChanges([{ ...previous[0], configuredLevel: 'INFO' }], previous, 't1', 'v1')[0].text
    ).toContain('· INFO')
  })
  it('freezes the viewport and replays buffered batches exactly once', () => {
    const initial = appendLogLines(createLogTail(), lines.slice(0, 1))
    const paused = setTailPaused(initial, true)
    const waiting = appendLogLines(appendLogLines(paused, lines.slice(1, 3)), lines.slice(3))
    expect(waiting.lines).toBe(initial.lines)
    expect(waiting.pending).toBe(5)
    expect(waiting.buffer.map((row) => row.number)).toEqual([2, 3, 4, 5, 6])
    expect(appendLogLines(waiting, [])).toBe(waiting)
    const resumed = setTailPaused(waiting, false)
    expect(resumed.lines).toEqual(lines)
    expect(resumed).toMatchObject({ paused: false, pending: 0, buffer: [], nextNumber: 7 })
    expect(setTailPaused(resumed, false)).toBe(resumed)
    expect(paused.pending).toBe(0)
  })
  it('caps both buffers without losing the arrival count or reusing numbers', () => {
    const entries = Array.from({ length: LOG_BUFFER_LIMIT + 2 }, () => lines[0])
    const batch = appendLogLines(createLogTail(), entries)
    expect(batch.lines).toHaveLength(LOG_BUFFER_LIMIT)
    expect(batch.lines[0].number).toBe(3)
    const paused = appendLogLines(setTailPaused(batch, true), entries)
    expect(paused.buffer).toHaveLength(LOG_BUFFER_LIMIT)
    expect(paused.pending).toBe(entries.length)
    const resumed = setTailPaused(paused, false)
    expect(resumed.lines[0].number).toBe(entries.length + 3)
    expect(resumed.lines.at(-1)?.number).toBe(entries.length * 2)
  })
  it('strips terminal and directional controls and normalizes line endings', () => {
    expect(sanitizeLogText('\x1b[31mv1\x1b[0m\r\ns1\rr1')).toBe('v1\ns1\nr1')
    expect(sanitizeLogText('\x00v1\x7f\u202e\t\x9b2Ks1')).toBe('v1\ts1')
    expect(sanitizeLogText('\x1b]0;v1\x07s1\x1bPr1\x1b\\')).toBe('s1')
    expect(sanitizeLogText('v1\x1b]r1\ns1')).toBe('v1\ns1')
    expect(sanitizeLogText('v1\x1b(B\u2028s1\u2029r1')).toBe('v1\ns1\nr1')
  })
  it('exports filtered source numbers and a single safe filename', () => {
    const rows = [{ ...lines[1], text: '\x1b[31mv1\x00' }, lines[2]]
    expect(buildLogExport(rows)).toBe('v1\nr1')
    expect(buildLogExport(rows, true)).toBe('2\tv1\n3\tr1')
    expect(buildLogExport([])).toBe('')
    expect(buildLogFilename('s1', 'i1')).toBe('cloud-s1-i1.log')
    expect(buildLogFilename('../s1', 'r1\\:')).toMatch(/^cloud-[\w-]+\.log$/)
    expect(buildLogFilename('..', '/')).toBe('cloud-logs.log')
  })
})

describe('Cloud logger drawer', () => {
  const area = '.cloud-log-view '
  const toggle = area + 'button[data-gate-action="toggle"]'
  const pills = () =>
    Array.from(document.querySelectorAll<HTMLButtonElement>(area + '[role="group"] button'))
  const numbers = () =>
    Array.from(document.querySelectorAll('.cloud-log-number'), (el) => el.textContent)
  async function openDrawer() {
    api.fetchCloudInstanceLoggers.mockResolvedValue(snapshot())
    const props = reactive({ stale: false, lastSuccess: 1 })
    const { instance } = mount(Drawer, props)
    const drawer: Pick<InstanceType<typeof Drawer>, 'open'> = instance.value
    await drawer.open(target)
    await vi.waitFor(() => element('.cloud-log-number'))
    return props
  }

  it('renders five pills, original numbers and literal marks without parsing input', async () => {
    await openDrawer()
    expect(pills().map((node) => node.textContent?.trim())).toEqual([
      'ALL · 3',
      'ERROR · 1',
      'WARN · 1',
      'INFO · 1',
      'DEBUG · 0'
    ])
    expect(numbers()).toEqual(['1', '2', '3'])
    pills()[2].click()
    await nextTick()
    expect(numbers()).toEqual(['3'])
    const input = element<HTMLInputElement>('.cloud-log-keyword input')
    input.value = '<IMG SRC=X>'
    input.dispatchEvent(new Event('input', { bubbles: true }))
    await nextTick()
    expect(element('.cloud-log-text mark').textContent).toBe('<img src=x>')
    expect(document.querySelector('.cloud-log-text img')).toBeNull()
    expect(pills()[0].textContent).toContain('ALL · 1')
    expect(pills()[2].getAttribute('aria-pressed')).toBe('true')
    pills()[1].click()
    await nextTick()
    expect(numbers()).toEqual([])
    expect(element(area + 'button[data-gate-action="export"]').hasAttribute('disabled')).toBe(true)
    const source = readFileSync(
      'modules/cloud/views/overview/components/CloudLoggerDrawer.vue',
      'utf8'
    )
    expect(source).toContain('<mark ')
    expect(source).not.toContain(['v', 'html'].join('-'))
  })
  it('buffers a live snapshot while pinned, then follows the bottom on resume', async () => {
    const props = await openDrawer()
    const view = element('.cloud-log-viewport')
    Object.defineProperty(view, 'scrollHeight', { value: 200 })
    view.scrollTop = 8
    element(toggle).click()
    await nextTick()
    expect(element(toggle).textContent).toContain(en.c6CloudCi.logs.resume)
    expect(element(toggle + ' [data-art-icon]').dataset.artIcon).toBe('ri:play-circle-line')
    api.fetchCloudInstanceLoggers.mockResolvedValue(snapshot('DEBUG'))
    props.lastSuccess++
    await vi.waitFor(() => element('.cloud-log-pending'))
    expect(api.fetchCloudInstanceLoggers).toHaveBeenLastCalledWith('s1', 'i1', '')
    expect(element('.cloud-log-pending').textContent).toContain('1')
    expect(numbers()).toEqual(['1', '2', '3'])
    expect(view.scrollTop).toBe(8)
    element(toggle).click()
    await nextTick()
    expect(numbers()).toEqual(['1', '2', '3', '4'])
    expect(view.scrollTop).toBe(200)
    expect(document.querySelector('.cloud-log-pending')).toBeNull()
    expect(element(toggle).textContent).toContain(en.c6CloudCi.logs.pause)
  })
  it('copies and downloads only visible, numbered rows and releases the object URL', async () => {
    await openDrawer()
    vi.spyOn(ElMessage, 'success').mockReturnValue({ close: vi.fn() })
    api.copyText.mockResolvedValue(true)
    const make = vi.fn(() => 'v1')
    const revoke = vi.fn()
    vi.stubGlobal(
      'URL',
      class extends URL {
        static createObjectURL = make
        static revokeObjectURL = revoke
      }
    )
    let filename = ''
    vi.spyOn(HTMLAnchorElement.prototype, 'click').mockImplementation(function (
      this: HTMLAnchorElement
    ) {
      filename = this.download
    })
    pills()[1].click()
    element<HTMLInputElement>(area + 'input[type="checkbox"]').click()
    await nextTick()
    const [copy, download] = document.querySelectorAll<HTMLButtonElement>(
      area + 'button[data-gate-action="export"]'
    )
    expect(copy.querySelector('[data-art-icon]')).toBeTruthy()
    expect(download.querySelector('[data-art-icon]')).toBeTruthy()
    copy.click()
    download.click()
    await nextTick()
    const copied = api.copyText.mock.calls[0][0]
    expect(copied).toMatch(/^2\t.*\[ERROR\] r2 /)
    expect(copied).not.toContain('r1')
    expect(filename).toBe('cloud-s1-i1.log')
    expect(make).toHaveBeenCalledOnce()
    const blob = vi.mocked(URL.createObjectURL).mock.calls[0][0] as Blob
    const contents = await new Promise((resolve, reject) => {
      const reader = new FileReader()
      reader.onload = () => resolve(reader.result)
      reader.onerror = reject
      reader.readAsText(blob)
    })
    expect(contents).toBe(copied)
    expect(revoke).toHaveBeenCalledWith('v1')
  })
})

function instance(
  serviceId: string,
  healthStatus = 'UP',
  reachable = true,
  metrics: Record<string, number> = {}
) {
  return { serviceId, instanceId: 'i1', healthStatus, reachable, metrics }
}
function overview(...rows: ReturnType<typeof instance>[]) {
  return {
    instanceCount: rows.length,
    serviceCount: rows.length,
    healthyCount: rows.filter((row) => row.healthStatus === 'UP').length,
    reachableCount: rows.filter((row) => row.reachable).length,
    degradedCount: rows.filter((row) => row.healthStatus === 'DOWN').length,
    services: rows.map((row) => ({ serviceId: row.serviceId, instances: [row] }))
  }
}

describe('Cloud health', () => {
  const row = instance('s1', 'UP', true, { 'jvm.memory.used': 1048576, 'jvm.memory.max': 4194304 })
  it('redraws the 85% threshold in the active palette and removes it in MiB mode', async () => {
    mount(Charts, { overview: overview(row), instances: [row] })
    await nextTick()
    expect(canvas.init).toHaveBeenCalledTimes(2)
    const [heap, pie] = canvas.init.mock.results.map((entry) => entry.value)
    const option = () => heap.setOption.mock.lastCall[0]
    const day = option()
    expect(day.series[0].data).toEqual([25])
    expect(day.series[1].data).toEqual([75])
    expect(day.series[0].markLine.data).toEqual([{ yAxis: 85 }])
    expect(day.series[1].itemStyle.color).toBe(resolveChartColor('muted', false))
    settings.isDark = true
    await nextTick()
    const night = option()
    expect(night.darkMode).toBe(true)
    expect(pie.setOption.mock.lastCall[0].darkMode).toBe(true)
    expect(night.series[1].itemStyle.color).toBe(resolveChartColor('muted', true))
    expect(night.series[1].itemStyle.color).not.toBe(day.series[1].itemStyle.color)
    expect(night.series[0].markLine.lineStyle.color).not.toBe(
      day.series[0].markLine.lineStyle.color
    )
    expect(canvas.init).toHaveBeenCalledTimes(2)
    element('.el-switch').click()
    await nextTick()
    expect(option().yAxis.name).toBe('MiB')
    expect(option().series[0].markLine.data).toEqual([])
    expect(option().series[1].data).toEqual([4])
  })
  it('separates retryable errors from empty charts and recreates hosts on recovery', async () => {
    const retry = vi.fn()
    const props = reactive({
      overview: overview(),
      instances: [] as (typeof row)[],
      error: 'e1',
      onRetry: retry
    })
    const { host, unmount } = mount(Charts, props)
    await nextTick()
    expect(host.textContent).toContain('e1')
    expect(host.textContent).not.toContain(en.pages.cloud.overview.chartEmpty)
    expect(element('button [data-art-icon]').dataset.artIcon).toBe('ri:refresh-line')
    element('button').click()
    expect(retry).toHaveBeenCalledOnce()
    props.error = ''
    await nextTick()
    expect(host.textContent).toContain(en.pages.cloud.overview.chartEmpty)
    expect(host.querySelector('button')).toBeNull()
    expect(canvas.init).not.toHaveBeenCalled()
    props.instances = [row]
    props.overview = overview(row)
    await nextTick()
    expect(canvas.init).toHaveBeenCalledTimes(2)
    unmount()
    expect(canvas.init.mock.results.map((entry) => entry.value.dispose.mock.calls.length)).toEqual([
      1, 1
    ])
  })
  it('counts each service once and counts threshold breaches separately', async () => {
    const rows = [
      instance('s1'),
      instance('s2', 'UNREACHABLE', false),
      instance('s3', 'DOWN'),
      instance('s4', 'UP', true, { p99: 450, 'jvm.memory.used': 9, 'jvm.memory.max': 10 })
    ]
    const data = overview(...rows)
    data.services[2].instances.push(instance('s3'))
    mount(Cards, { overview: data, instances: rows, topologyCounts: { core: 1, optional: 3 } })
    expect(
      Array.from(document.querySelectorAll('.cloud-fleet .el-tag'), (node) =>
        node.textContent?.trim()
      )
    ).toEqual([
      'Healthy services 2',
      'Offline services 1',
      'Degraded services 1',
      'Metric alerts 2'
    ])
    expect(document.querySelectorAll('.cloud-fleet .el-tag--warning')).toHaveLength(2)
    expect(document.querySelectorAll('.cloud-fleet .el-tag--danger')).toHaveLength(1)
  })
})

describe('Cloud overview polling', () => {
  const badge = () => element('.cloud-poll-status').textContent
  const toggle = () => element('.cloud-hero-bar__actions [data-gate-action="toggle"]').click()
  async function start(hidden = false) {
    vi.useFakeTimers({ toFake: ['Date', 'setTimeout', 'clearTimeout'] })
    let background = hidden
    vi.spyOn(document, 'hidden', 'get').mockImplementation(() => background)
    vi.spyOn(document, 'visibilityState', 'get').mockImplementation(() =>
      background ? 'hidden' : 'visible'
    )
    api.fetchCloudOverview.mockResolvedValue(overview())
    api.fetchCloudOutboxSummary.mockResolvedValue({ counts: {} })
    const { unmount } = mount(Overview, {})
    await vi.advanceTimersByTimeAsync(0)
    const visibility = async (value: boolean) => {
      background = value
      document.dispatchEvent(new Event('visibilitychange'))
      await vi.advanceTimersByTimeAsync(0)
    }
    return { visibility, unmount }
  }

  it('suspends while hidden, refreshes stale data and keeps the remaining interval', async () => {
    const { visibility } = await start()
    expect(api.fetchCloudOverview).toHaveBeenCalledOnce()
    const first = badge()
    expect(first).toContain('Refreshes every 30s')
    expect(first).not.toContain(en.reliability.noRefresh)
    await visibility(true)
    expect(badge()).toContain(en.c6CloudCi.poll.hidden)
    await vi.advanceTimersByTimeAsync(61000)
    expect(api.fetchCloudOverview).toHaveBeenCalledOnce()
    await visibility(false)
    expect(api.fetchCloudOverview).toHaveBeenCalledTimes(2)
    expect(badge()).not.toEqual(first)
    await visibility(true)
    await vi.advanceTimersByTimeAsync(10000)
    await visibility(false)
    await vi.advanceTimersByTimeAsync(19999)
    expect(api.fetchCloudOverview).toHaveBeenCalledTimes(2)
    await vi.advanceTimersByTimeAsync(1)
    expect(api.fetchCloudOverview).toHaveBeenCalledTimes(3)
    expect(api.fetchCloudOutboxSummary).toHaveBeenCalledTimes(3)
  })
  it('honors manual pause across a tab switch and permits a one-shot refresh', async () => {
    const { visibility } = await start()
    toggle()
    await visibility(true)
    await vi.advanceTimersByTimeAsync(61000)
    await visibility(false)
    expect(badge()).toContain(en.c6CloudCi.poll.paused)
    expect(api.fetchCloudOverview).toHaveBeenCalledOnce()
    element('.cloud-hero-bar__actions [data-gate-action="query"]').click()
    await vi.advanceTimersByTimeAsync(31000)
    expect(api.fetchCloudOverview).toHaveBeenCalledTimes(2)
    expect(badge()).toContain(en.c6CloudCi.poll.paused)
    toggle()
    await vi.advanceTimersByTimeAsync(0)
    expect(api.fetchCloudOverview).toHaveBeenCalledTimes(3)
    expect(badge()).toContain('Refreshes every 30s')
  })
  it('defers a hidden mount and removes the exact listener and both timers', async () => {
    const add = vi.spyOn(document, 'addEventListener')
    const remove = vi.spyOn(document, 'removeEventListener')
    const { visibility, unmount } = await start(true)
    const scheduled = vi.spyOn(globalThis, 'setTimeout')
    const cleared = vi.spyOn(globalThis, 'clearTimeout')
    expect(api.fetchCloudOverview).not.toHaveBeenCalled()
    expect(badge()).toContain(en.reliability.noRefresh)
    const listener = add.mock.calls.find(([name]) => name === 'visibilitychange')?.[1]
    expect(listener).toBeTypeOf('function')
    await visibility(false)
    await vi.advanceTimersByTimeAsync(1000)
    expect(api.fetchCloudOverview).toHaveBeenCalledOnce()
    const timers = scheduled.mock.calls.flatMap(([, delay], i) =>
      delay === 30000 || delay === 60000 ? [scheduled.mock.results[i].value] : []
    )
    expect(timers).toHaveLength(2)
    unmount()
    expect(remove).toHaveBeenCalledWith('visibilitychange', listener)
    expect(cleared.mock.calls.map(([id]) => id)).toEqual(expect.arrayContaining(timers))
    // Allow the UI library's deferred teardown to finish before checking for leaks.
    await vi.advanceTimersByTimeAsync(1000)
    expect(vi.getTimerCount()).toBe(0)
    await visibility(true)
    await visibility(false)
    await vi.advanceTimersByTimeAsync(90000)
    expect(api.fetchCloudOverview).toHaveBeenCalledOnce()
  })
})

// Use the repository's YAML parser so comments and block scripts cannot masquerade as steps.
interface YamlNode {
  type: string
  children?: YamlNode[]
  value?: string
}
function field(node: YamlNode, key: string): YamlNode | undefined {
  return node.children?.find((item) => item.children?.[0].children?.[0].value === key)
    ?.children?.[1].children?.[0]
}
function leafKeys(data: object, prefix = ''): string[] {
  return Object.entries(data)
    .flatMap(([key, value]) =>
      typeof value === 'string' ? [prefix + key] : leafKeys(value, prefix + key + '.')
    )
    .sort()
}

describe('Cloud CI contracts', () => {
  it('keeps the budget beside no-eval, runs pruning after unit tests and pins actions', async () => {
    const source = readFileSync('.github/workflows/ci.yml', 'utf8')
    const root: YamlNode = await parsers.yaml.parse(source, {} as ParserOptions)
    const workflow = root.children![0].children!.find((node) => node.type === 'documentBody')!
      .children![0]
    const jobs = field(workflow, 'jobs')!
    const steps = field(field(jobs, 'build')!, 'steps')!.children!
    const runs = steps.map((step) => field(step.children![0], 'run')?.value)
    const index = runs.indexOf('scripts/ci/check-dist-no-eval.sh')
    expect(index).toBeGreaterThanOrEqual(0)
    expect(runs[index + 1]).toBe('scripts/ci/check-dist-budget.sh')
    const unitIndex = runs.indexOf('pnpm test')
    const pruningIndex = runs.indexOf('scripts/ci/check-module-pruning.sh')
    expect(unitIndex).toBeGreaterThan(index)
    expect(pruningIndex).toBeGreaterThan(unitIndex)
    const actions: string[] = []
    function collect(node: YamlNode) {
      if (node.type === 'mappingItem' && node.children?.[0].children?.[0].value === 'uses') {
        actions.push(node.children[1].children?.[0].value ?? '')
      }
      node.children?.forEach(collect)
    }
    collect(workflow)
    expect(actions.length).toBeGreaterThan(0)
    expect(actions.filter((action) => !/^[\w./-]+@[a-f\d]{40}$/i.test(action))).toEqual([])
  })
  it('isolates generated declaration writers during module pruning', () => {
    const vite = readFileSync('vite.config.ts', 'utf8')
    expect(vite).toContain(
      "const modulePruningCheck = process.env.VITE_MODULE_PRUNING_CHECK !== 'true'"
    )
    expect(vite).toContain("dts: modulePruningCheck ? 'src/types/import/auto-imports.d.ts' : false")
    expect(vite).toContain('enabled: modulePruningCheck')
    expect(vite).toContain("dts: modulePruningCheck ? 'src/types/import/components.d.ts' : false")
    expect(readFileSync('scripts/ci/check-module-pruning.sh', 'utf8')).toContain(
      'VITE_MODULE_PRUNING_CHECK=true'
    )
    expect(readFileSync('scripts/ci/vite.pruning.config.ts', 'utf8')).toContain(
      "process.env.VITE_MODULE_PRUNING_CHECK = 'true'"
    )
  })
  it('keeps the same nonempty bilingual leaf paths and English copy free of CJK', () => {
    expect(leafKeys(en.c6CloudCi)).toEqual(leafKeys(zh.c6CloudCi))
    expect(leafKeys(en.c6CloudCi).length).toBeGreaterThan(0)
    expect(JSON.stringify(en.c6CloudCi)).not.toMatch(
      /[\p{Script=Han}\p{Script=Hiragana}\p{Script=Katakana}\p{Script=Hangul}\u3000-\u303f\uff00-\uffef]/u
    )
  })
})
