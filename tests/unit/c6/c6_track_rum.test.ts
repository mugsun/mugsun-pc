import { createRequire } from 'node:module'
import { afterEach, describe, expect, it, vi } from 'vitest'
import {
  createApp,
  defineComponent,
  h,
  nextTick,
  onMounted,
  ref,
  type Component,
  type Plugin
} from 'vue'
import { createI18n } from 'vue-i18n'
import en from '@/locales/langs/en.json'
import zh from '@/locales/langs/zh.json'
import type { TrackErrorDetailRow } from '@/api/track'
import {
  buildIssueReport,
  environmentDistribution,
  issueFingerprint
} from '@/views/track/error-issue/modules/issue-helpers'
import IssueDiagnostics from '@/views/track/error-issue/modules/IssueDiagnostics.vue'
import StackRestore from '@/views/track/error/modules/stack-restore.vue'
import ReplayDrawer from '@/views/track/replay/modules/ReplayDiagnosticsDrawer.vue'
import {
  clampOffset,
  playbackOptions,
  readOffset,
  replayLink,
  replayMarkers,
  replayPosition,
  replayTarget,
  speeds
} from '@/views/track/replay/modules/replay-helpers'
import {
  describeEvent,
  filterSessions,
  groupSessions,
  highlightParts,
  type TimelineEvent
} from '@/views/track/user/modules/timeline-helpers'
import { responsePreview, PREVIEW_BYTES } from '@/views/track/user/modules/response-preview'
import HighlightText from '@/views/track/user/modules/HighlightText.vue'
import ResponseViewer from '@/views/track/user/modules/ResponseViewer.vue'
import { funnelMetrics } from '@/views/track/funnel/modules/funnel-helpers'
import { retentionSummary } from '@/views/track/retention/modules/retention-helpers'
import { csvCell, serializeCsv } from '@/views/track/funnel/modules/csv-export'
import Funnel from '@/views/track/funnel/index.vue'
import Retention from '@/views/track/retention/index.vue'

const mock = vi.hoisted(() => ({
  copy: vi.fn(async (text: string) => text.length > 0),
  go: vi.fn(),
  maps: vi.fn(),
  raw: vi.fn(),
  body: vi.fn(),
  funnel: vi.fn(),
  retention: vi.fn(),
  csv: vi.fn(),
  permission: vi.fn(() => true)
}))

vi.mock('@/utils/clipboard', () => ({ copyText: mock.copy }))
vi.mock('@/utils/permission', () => ({ hasPerm: mock.permission }))
vi.mock('@/components/core/base/art-svg-icon/index.vue', () => ({ default: () => null }))
vi.mock('@/components/core/others/art-empty-state/index.vue', () => ({ default: () => null }))
vi.mock('@/views/track/shared/CohortUsersDrawer.vue', () => ({ default: () => null }))
vi.mock('@/views/track/funnel/modules/csv-export', async (original) => ({
  ...(await original<typeof import('@/views/track/funnel/modules/csv-export')>()),
  downloadCsv: mock.csv
}))
vi.mock('@/hooks/core/useChart', () => ({
  useChart: () => ({
    chartRef: ref(),
    isDark: ref(false),
    initChart: vi.fn(),
    getTooltipStyle: () => ({})
  })
}))
vi.mock('@/views/track/shared/useTrackApp', () => ({
  useTrackApp: () => ({
    appKey: ref('a1'),
    days: ref(7),
    appOptions: ref([]),
    appsLoading: ref(false)
  }),
  fmtTrackTime: String,
  fmtTrackSize: String,
  fmtTrackDuration: String,
  fmtTrackClock: String
}))
vi.mock('@/api/track', () => ({
  fetchTrackSourcemapPage: mock.maps,
  fetchTrackSourcemapRaw: mock.raw,
  fetchTrackUserApiBody: mock.body,
  fetchTrackFunnel: mock.funnel,
  fetchTrackRetention: mock.retention,
  fetchTrackEventDefPage: async () => ({ records: [] }),
  fetchTrackReplayDetail: async () => ({
    replay: { appKey: 'a1', sessionId: 's1' },
    blocks: [{ seq: 0 }]
  }),
  fetchTrackReplayData: async () => [
    { type: 4, timestamp: 10 },
    { type: 2, timestamp: 40 }
  ],
  fetchTrackReplayEvents: async () => [{ eventName: '$error', ts: 25 }]
}))
vi.mock('vue-router', () => ({ useRouter: () => ({}) }))
vi.mock('rrweb-player', () => ({
  default: class {
    goto = mock.go
    $destroy() {}
  }
}))
vi.mock('element-plus', async (original) => ({
  ...(await original<typeof import('element-plus')>()),
  ElMessage: { success: vi.fn(), error: vi.fn(), warning: vi.fn() },
  ElTable: () => null,
  ElDrawer: defineComponent({
    emits: ['opened'],
    setup(_, { emit, slots }) {
      onMounted(() => emit('opened'))
      return () => h('section', slots.default?.())
    }
  }),
  ElSelect: defineComponent({
    props: ['modelValue'],
    emits: ['update:modelValue'],
    setup(props, { emit }) {
      return () =>
        h('input', {
          value: props.modelValue,
          onInput: (event: Event) =>
            emit('update:modelValue', (event.target as HTMLInputElement).value)
        })
    }
  })
}))

// The repository does not declare Vue Test Utils. Use it when available and exercise
// the same DOM assertions with Vue's native mount on a dependency-only checkout.
const loadModule = createRequire(import.meta.url)
function resolveTestUtils() {
  try {
    return loadModule.resolve('@vue/test-utils')
  } catch {
    return undefined
  }
}
const utilsPath = resolveTestUtils()
type Mount = (
  component: Component,
  options: {
    attachTo: HTMLElement
    props: Record<string, unknown>
    global: { plugins: Plugin[] }
  }
) => { unmount(): void }
const mount: Mount | undefined = utilsPath ? loadModule(utilsPath).mount : undefined
const cleanup: (() => void)[] = []
afterEach(() => {
  for (const dispose of cleanup.splice(0)) dispose()
  mock.permission.mockReturnValue(true)
})

function render(component: Component, props: Record<string, unknown> = {}) {
  const host = document.body.appendChild(document.createElement('div'))
  const i18n = createI18n({ legacy: false, locale: 'en', messages: { en, zh } })
  const directives: Plugin = (app) => {
    app.directive('loading', () => {})
    app.directive('perm', () => {})
  }
  const plugins = [i18n, directives]
  if (mount) {
    const wrapper = mount(component, { attachTo: host, props, global: { plugins } })
    cleanup.push(() => wrapper.unmount())
  } else {
    const app = createApp(component, props)
    app.use(i18n).use(directives)
    app.mount(host)
    cleanup.push(() => app.unmount())
  }
  cleanup.push(() => host.remove())
  return host
}

const issue = {
  id: 'i1',
  appKey: 'a1',
  fingerprint: 'f1',
  title: 'v1',
  status: 'OPEN' as const,
  firstRelease: 'r1',
  lastRelease: 'r2',
  latestUrlPath: '/v1?token=s1'
}
function errorRow(props: string, release = 'r1'): TrackErrorDetailRow {
  return {
    props,
    release,
    eventId: 'e1',
    sessionId: 's1',
    distinctId: 'd1',
    time: 1,
    urlPath: null,
    routePath: null,
    message: null,
    stack: null
  }
}

describe('Issue diagnostics and stack frames', () => {
  it('groups browser aliases, OS names, releases and unknown values by event count', () => {
    expect(issueFingerprint(issue)).toMatchObject({
      fingerprint: 'f1',
      summary: 'v1',
      release: 'r1 → r2'
    })
    const distribution = environmentDistribution([
      errorRow('{"browser":"b1","os":"o1"}'),
      errorRow('{"env":{"browser":{"name":"b1"},"os":"o2"}}'),
      errorRow('v1', 'r2')
    ])
    expect(distribution.map((d) => d.dimension)).toEqual(['browser', 'os', 'release'])
    expect(distribution[0].rows).toEqual([
      { name: 'b1', count: 2, percent: 67 },
      { name: '', count: 1, percent: 33 }
    ])
    expect(distribution[1].rows.map((r) => r.name).sort()).toEqual(['', 'o1', 'o2'])
    expect(distribution[2].rows.map((r) => r.count)).toEqual([2, 1])
  })

  it('exports only the redacted Markdown summary and neutralizes angle brackets', () => {
    const report = buildIssueReport('v1', [
      { label: 'v2', value: '<b>v1</b>' },
      { label: 'v3', value: 'Authorization: s1' },
      { label: 'v4', value: 'Cookie: s2; s3' },
      { label: 'v5', value: '/r1?x=s4&token=s5' }
    ])
    expect(report).toContain('## v1')
    expect(report).not.toMatch(/[<>]|s[1-5]|token=/)
  })

  it('copies a masked report without the raw stack or session', async () => {
    const host = render(IssueDiagnostics, {
      detail: { ...issue, latestStack: 'r3', latestSessionId: 's2' },
      events: [errorRow('v1')],
      loading: false
    })
    expect(host.querySelectorAll('.distribution .bar')).toHaveLength(3)
    expect(host.querySelector('pre.rr-block[data-track-mask]')).toBeTruthy()
    host.querySelector('button')!.click()
    await nextTick()
    expect(mock.copy.mock.calls[0][0]).toContain('f1')
    expect(mock.copy.mock.calls[0][0]).not.toMatch(/s1|s2|r3/)
  })

  it('counts mapped and missed frames without counting the heading', async () => {
    mock.maps.mockResolvedValueOnce({ records: [{ id: 1, filename: 'v1.map' }] })
    mock.raw.mockResolvedValueOnce({ version: 3, sources: ['r1'], names: [], mappings: 'AAAA' })
    const host = render(StackRestore, {
      appKey: 'a1',
      release: 'r1',
      stack: 'v1\nfile:///v1:1:1\nfile:///v2:1:2'
    })
    host.querySelector('button')!.click()
    await vi.waitFor(() => expect(host.textContent).toContain('1 mapped · 1 unmapped'))
    expect(host.querySelector('.track-restore-hl')?.textContent).toBe('r1:1:0')
    expect(mock.maps).toHaveBeenCalledWith(expect.objectContaining({ appRelease: 'r1' }))
  })

  it('offers a retry after a missing map and explains failed reads', async () => {
    mock.maps.mockResolvedValueOnce({ records: [] }).mockRejectedValueOnce(new Error('v1'))
    const host = render(StackRestore, { appKey: 'a1', release: 'r1', stack: 'file:///v1:1:1' })
    host.querySelector('button')!.click()
    await vi.waitFor(() => expect(host.textContent).toContain(en.pages.track.error.noSourcemap))
    host.querySelector('button')!.click()
    await vi.waitFor(() => expect(host.textContent).toContain(en.c6TrackRum.stack.failed))
  })
})

describe('Replay', () => {
  it('clips events to the segment, orders markers and seeks relative to the first frame', () => {
    const markers = replayMarkers(
      [
        { eventName: '$click', ts: 16 },
        { eventName: '$error', ts: 10 },
        { eventName: '$pageview', ts: 20 },
        { eventName: '$route', ts: 21 }
      ],
      10,
      20
    )
    expect(markers.map((m) => [m.kind, m.offset])).toEqual([
      ['error', 0],
      ['click', 6],
      ['route', 10]
    ])
    expect(
      replayPosition(
        [
          { first: 10, last: 15, error: '' },
          { first: 20, last: 30, error: '' }
        ],
        undefined,
        undefined,
        24
      )
    ).toEqual({ index: 1, time: 4 })
    expect(clampOffset(15, 10)).toBe(10)
  })

  it('keeps speed and idle skipping independent', () => {
    expect(speeds).toEqual([1, 2, 4, 8])
    expect(playbackOptions(4, false)).toEqual({ speed: 4, skipInactive: false })
    expect(playbackOptions(3, 'v1')).toEqual({ speed: 1, skipInactive: true })
  })

  it('shares only the replay route, safe time and segment', () => {
    const { path, query } = replayTarget('a1', 's1', 15.9, 2)
    const href = replayLink('https://v1.test/?q=v1#/v1', `#${path}?${new URLSearchParams(query)}`)
    expect(href).toBe('https://v1.test/#/track/replay?appKey=a1&sessionId=s1&t=15&segment=2')
    expect(readOffset(query.t)).toBe(15)
    expect(replayTarget('a1', 's1', -1).query.t).toBe('0')
  })

  it.each(['-1', '1e2', '3.5', ' 2', 'v1'])('rejects invalid time %s', (value) => {
    expect(readOffset(value)).toBeUndefined()
  })

  it('masks the replay host and routes a chip click to the player', async () => {
    const host = render(ReplayDrawer, { visible: true, sessionId: 's1', appKey: 'a1' })
    await vi.waitFor(() => expect(host.querySelector('.diagnostics button')).toBeTruthy())
    expect(
      host.querySelector(
        '.replay-player-wrap.rr-block[data-track-mask] .replay-player.rr-block[data-track-mask]'
      )
    ).toBeTruthy()
    host.querySelector<HTMLButtonElement>('.diagnostics button')!.click()
    expect(mock.go).toHaveBeenCalledWith(15, true)
  })
})

describe('User timeline', () => {
  it('filters within the original session and keeps its replay and duration', () => {
    const base: TimelineEvent = {
      eventId: 'e1',
      eventName: '$pageview',
      sessionId: 's1',
      ts: 3,
      clientTs: null,
      durationMs: null,
      routePath: null,
      urlPath: null,
      props: null,
      hasReplay: 1,
      hasApiBody: false
    }
    const entries = [
      describeEvent(base, String),
      describeEvent(
        {
          ...base,
          eventId: 'e2',
          eventName: '$error',
          ts: 1,
          props: '{"message":"v1"}',
          hasReplay: 0
        },
        String
      )
    ]
    const groups = groupSessions(entries)
    const filtered = filterSessions(groups, '$error', 'V1')
    expect(filtered[0]).toMatchObject({ hasReplay: true, startTs: 1, endTs: 3, pageCount: 1 })
    expect(filtered[0].events.map((entry) => entry.event.eventId)).toEqual(['e2'])
    expect(filterSessions(groups, '$click', '')).toEqual([])
    expect(replayTarget('a1', filtered[0].sessionId)).toEqual({
      path: '/track/replay',
      query: { appKey: 'a1', sessionId: 's1' }
    })
  })

  it('matches literal metacharacters and never turns user text into nodes', () => {
    const text = '<i>[v1]</i>'
    const parts = highlightParts(text, '[V1]')
    expect(parts.map((p) => p.text).join('')).toBe(text)
    const host = render(HighlightText, { text, keyword: '[V1]' })
    expect(host.querySelector('mark')?.textContent).toBe('[v1]')
    expect(host.querySelector('i')).toBeNull()
    expect(host.textContent).toBe(text)
  })

  it('formats raw JSON and bounds the UTF-8 output without splitting characters', () => {
    expect(responsePreview('{"v":1}')).toEqual({ text: '{\n  "v": 1\n}', truncated: false })
    expect(responsePreview('éé', 3)).toEqual({ text: 'é', truncated: true })
    expect(responsePreview({ v: 'v1' }, 4).truncated).toBe(true)
  })

  it('copies only the masked and visibly truncated preview', async () => {
    mock.body.mockResolvedValueOnce('v'.repeat(PREVIEW_BYTES + 1))
    const host = render(ResponseViewer, { eventId: 'e1' })
    host.querySelector('button')!.click()
    await vi.waitFor(() => expect(host.textContent).toContain('64 KiB'))
    const text = host.querySelector(
      'pre.rr-block[data-track-mask] code.rr-block[data-track-mask]'
    )?.textContent
    expect(text?.length).toBe(PREVIEW_BYTES)
    host.querySelectorAll('button')[1].click()
    expect(mock.copy).toHaveBeenCalledWith(text)
  })
})

const steps = [
  { eventName: 'v1', count: 10 },
  { eventName: 'v2', count: 6 },
  { eventName: 'v3', count: 3 }
]
const cohorts = [
  { cohortDate: '2026-01-01', cohortSize: 4, retained: { 0: 4, 1: 3, 2: 1, 7: 1 } },
  { cohortDate: '2026-01-07', cohortSize: 6, retained: { 0: 6, 1: 3 } }
]
const today = '2026-01-08'
describe('Funnel and retention', () => {
  it('distinguishes highest proportional drop from largest headcount loss', () => {
    const { rows, biggestDropIndex } = funnelMetrics(steps)
    expect(rows[0].dropRate).toBeNull()
    expect(rows[1]).toMatchObject({ stepRate: 60, dropRate: 40, dropped: 4, dropDelta: null })
    expect(rows[2]).toMatchObject({ stepRate: 50, totalRate: 30, dropRate: 50, dropDelta: 10 })
    expect(biggestDropIndex).toBe(2)
  })
  it('avoids false winners and undefined ratios for empty or flat steps', () => {
    const zero = funnelMetrics(steps.map((row) => ({ ...row, count: 0 })))
    expect(zero.rows[1].stepRate).toBeNull()
    expect(zero.biggestDropIndex).toBeNull()
    expect(funnelMetrics([steps[0], steps[0]]).biggestDropIndex).toBeNull()
  })
  it('highlights one transition and exports the resulting rates', async () => {
    mock.funnel.mockResolvedValueOnce({ steps })
    const host = render(Funnel)
    const download = host.querySelector<HTMLButtonElement>('[data-gate-action="export"]')!
    expect(download.disabled).toBe(true)
    host.querySelector<HTMLButtonElement>('.track-funnel-add')!.click()
    await nextTick()
    host.querySelectorAll<HTMLInputElement>('.track-funnel-step-select').forEach((input, i) => {
      input.value = steps[i].eventName
      input.dispatchEvent(new Event('input'))
    })
    await nextTick()
    host.querySelector<HTMLButtonElement>('.track-toolbar [data-gate-action="query"]')!.click()
    await vi.waitFor(() =>
      expect(host.querySelector('.biggest-drop .drop-delta')?.textContent).toContain('+10.0')
    )
    download.click()
    expect(mock.csv.mock.calls[0][1][3]).toEqual([3, 'v3', 3, 3, '50.0%', '30.0%', '50.0%', '10.0'])
  })

  it('weights eligible cohorts and compares identical populations per interval', () => {
    const result = retentionSummary(cohorts, 8, today)
    expect(result.day1).toMatchObject({ total: 10, retained: 6, rate: 60 })
    expect(result.day7).toEqual({ offset: 7, total: 4, retained: 1, rate: 25 })
    expect(result.last).toEqual(result.day7)
    expect(result.biggestDecay).toEqual({ from: 1, to: 2, points: 50 })
  })
  it('excludes future dates and unavailable offsets rather than treating them as loss', () => {
    const result = retentionSummary([cohorts[1]], 7, today)
    expect(result.day7).toBeNull()
    expect(result.last?.offset).toBe(1)
    expect(retentionSummary([], 7, today).biggestDecay).toBeNull()
  })
  it('renders the summary and leaves future CSV cells blank', async () => {
    mock.retention.mockResolvedValueOnce({ rows: cohorts, today, days: 8 })
    const host = render(Retention)
    await vi.waitFor(() => expect(host.querySelector('.decay dd')?.textContent).toContain('50.0'))
    host.querySelector<HTMLButtonElement>('[data-gate-action="export"]')!.click()
    expect(mock.csv.mock.calls[0][1][2].slice(2, 5)).toEqual(['100.0%', '50.0%', null])
  })
  it('does not expose export without the page permission', () => {
    mock.permission.mockReturnValue(false)
    expect(render(Funnel).querySelector('[data-gate-action="export"]')).toBeNull()
  })
})

describe('CSV', () => {
  it.each([
    '=SUM(1)',
    '+cmd',
    '-1+1',
    '@SUM',
    '\t=1',
    '\r=1',
    '  =1',
    ' \t1',
    '\u00a0@v1',
    '\n+1',
    '  \r1'
  ])('neutralizes %j', (value) => {
    expect(csvCell(value)).toBe(`"'${value}"`)
  })
  it('quotes embedded separators, quotes and newlines and delimits rows with CRLF', () => {
    expect(
      serializeCsv([
        ['v,1', 'v"2'],
        ['v\n3', null]
      ])
    ).toBe('"v,1","v""2"\r\n"v\n3",""')
    expect(csvCell('v1+1')).toBe('"v1+1"')
  })
})

function leaves(value: object): string[] {
  return Object.entries(value)
    .flatMap(([key, item]) =>
      typeof item === 'string' ? [key] : leaves(item).map((child) => `${key}.${child}`)
    )
    .sort()
}

it('keeps both C6 language trees aligned and English free of CJK characters', () => {
  expect(leaves(zh.c6TrackRum)).toEqual(leaves(en.c6TrackRum))
  expect(JSON.stringify(en.c6TrackRum)).not.toMatch(
    /[\p{Script=Han}\p{Script=Katakana}\p{Script=Hiragana}\p{Script=Hangul}]/u
  )
})
