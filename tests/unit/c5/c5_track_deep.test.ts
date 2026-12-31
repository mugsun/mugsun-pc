import { describe, it, expect, vi } from 'vitest'
import { createApp, defineComponent, h, KeepAlive, nextTick, ref } from 'vue'
import { createI18n } from 'vue-i18n'
import { createMemoryHistory, createRouter } from 'vue-router'
import zh from '@/locales/langs/zh.json'
import en from '@/locales/langs/en.json'
import {
  buildSdkSnippet,
  runtimeEndpoint,
  gradeIngestionHealth
} from '../../../modules/track/views/app/composables/sdkSnippets'
import {
  gradeVital,
  gradeVitalSample,
  summarizeVitalsGrades,
  compareActivity
} from '../../../modules/track/views/shared/vitalsGrade'
import {
  buildTrackUrlQuery,
  parseTrackUrlQuery,
  hasTrackQueryDiff,
  useTrackUrlState
} from '../../../modules/track/views/shared/useTrackUrlState'
import {
  journeyDropOff,
  parseJourneySteps,
  rewindJourney,
  setJourneyStart
} from '../../../modules/track/views/journey/journeyHelpers'
import { buildAskCsv, escapeAskCsvCell } from '../../../modules/track/views/ask/askCsv'

describe('Web Vitals', () => {
  const cases = [
    ['LCP', 2500, 4000],
    ['INP', 200, 500],
    ['CLS', 0.1, 0.25],
    ['FCP', 1800, 3000],
    ['TTFB', 800, 1800]
  ] as const
  for (const [metric, good, upper] of cases) {
    it(metric + ' grades both inclusive limits and the next value', () => {
      expect(gradeVital(metric, 0).grade).toBe('good')
      expect(gradeVital(metric, good)).toMatchObject({
        grade: 'good',
        tagType: 'success',
        color: 'var(--el-color-success)'
      })
      expect(gradeVital(metric, good + 0.001).grade).toBe('needsImprovement')
      expect(gradeVital(metric, upper)).toMatchObject({
        grade: 'needsImprovement',
        tagType: 'warning',
        progress: 100
      })
      const poor = gradeVital(metric, upper + 0.001)
      expect(poor).toMatchObject({
        grade: 'poor',
        tagType: 'danger',
        progress: 100,
        tipKey: 'c5TrackDeep.vitals.tips.' + metric.toLowerCase()
      })
      expect(poor.threshold).toContain(String(good))
      expect(poor.threshold).toContain(String(upper))
      expect(gradeVital(metric, good).formatted).toBe(metric === 'CLS' ? '0.100' : good + ' ms')
    })
    it(metric + ' never counts absent or invalid data as good', () => {
      for (const value of [null, undefined, NaN, Infinity, -Infinity, -1]) {
        expect(gradeVital(metric, value)).toMatchObject({
          grade: 'unknown',
          tagType: 'info',
          progress: 0,
          formatted: '—'
        })
      }
    })
  }
  it('adapts raw CLS once, excludes missing samples and reports the worst measured grade', () => {
    const row = { metric: 'cls', count: 2, p75: 100, p95: 250, avg: 10, p50: 0 }
    const grades = [
      gradeVitalSample('CLS', row),
      gradeVitalSample('CLS', row, 'p95'),
      gradeVitalSample('CLS', { ...row, count: 0 }),
      gradeVital('LCP', 4500)
    ]
    expect(summarizeVitalsGrades(grades)).toEqual({
      grade: 'poor',
      tagType: 'danger',
      good: 1,
      needsImprovement: 1,
      poor: 1,
      unknown: 1,
      measured: 3
    })
    expect(summarizeVitalsGrades([]).grade).toBe('unknown')
    expect(summarizeVitalsGrades(grades.slice(0, 2)).grade).toBe('needsImprovement')
    expect(summarizeVitalsGrades(grades.slice(0, 1)).grade).toBe('good')
  })
  it('scales the entire CLS boundary without coercing invalid samples to zero', () => {
    const cls = (p75: number, count = 1) =>
      gradeVitalSample('CLS', { metric: 'cls', count, avg: 0, p50: 0, p75, p95: 0 })
    expect([0, 100, 101, 250, 251].map((v) => cls(v).grade)).toEqual([
      'good',
      'good',
      'needsImprovement',
      'needsImprovement',
      'poor'
    ])
    for (const bad of [-1, NaN, Infinity, -Infinity, -Number.MIN_VALUE]) {
      expect(cls(bad).grade).toBe('unknown')
      expect(cls(10, bad).grade).toBe('unknown')
    }
    expect(gradeVitalSample('CLS').grade).toBe('unknown')
  })
  it('avoids partial buckets and unsafe totals even with an even series length', () => {
    const series = (...values: number[]) =>
      compareActivity(values.map((eventCount) => ({ eventCount })))
    expect(series(99, 4, 2, 99)).toEqual({ size: 1, current: 2, previous: 4, delta: -50 })
    expect(series(1, 1, NaN)?.delta).toBe(0)
    expect(series(3, 0, 0)?.delta).toBe(-100)
    expect(series(0, 0, 0)?.delta).toBeNull()
    expect(series(Number.MAX_SAFE_INTEGER, 1, 1, 1, 0)).toBeNull()
    for (const bad of [NaN, Infinity, -1, 0.5]) expect(series(1, bad, 0)).toBeNull()
  })
  it('compares two completed windows and handles zero or invalid baselines', () => {
    const compare = (...values: number[]) =>
      compareActivity(values.map((eventCount) => ({ eventCount })))
    expect(compare(1, 3, 2, 4, 99)).toEqual({ previous: 4, current: 6, size: 2, delta: 50 })
    expect(compare(0, 2, 1)?.delta).toBeNull()
    expect(compare(1, 2)).toBeNull()
    expect(compare(-1, 2, 3)).toBeNull()
  })
})

describe('shareable Track filters', () => {
  const options = { defaults: { mode: 'agg', eventName: '' }, allowed: { mode: ['agg', 'points'] } }
  it('accepts scalar filters only and excludes malformed days, repeats and unsupported enums', () => {
    for (const days of ['0', '-1', '2', '30.5', '7x', '01', '1e0', '', null, ['7', '1']]) {
      expect(parseTrackUrlQuery({ days })).toEqual({})
    }
    expect(
      parseTrackUrlQuery(
        { appKey: ' demo-app ', days: '30', eventName: 'click', mode: 'bad', other: '1' },
        options
      )
    ).toEqual({ appKey: 'demo-app', days: 30, eventName: 'click' })
    expect(parseTrackUrlQuery({ days: '14' }, { allowed: { days: [1, 7, 14, 30] } })).toEqual({
      days: 14
    })
  })
  it('removes defaults, preserves foreign parameters and compares by key and ordered values', () => {
    const input = { other: ['x', 'y'], mode: 'points', days: '30', eventName: 'click', flag: null }
    const query = buildTrackUrlQuery(
      { appKey: 'demo-app', days: 7, eventName: ' ', mode: 'agg' },
      input,
      options
    )
    expect(query).toEqual({ other: ['x', 'y'], flag: null, appKey: 'demo-app' })
    expect(input.days).toBe('30')
    expect(hasTrackQueryDiff(query, { flag: null, appKey: 'demo-app', other: ['x', 'y'] })).toBe(
      false
    )
    expect(hasTrackQueryDiff(query, { ...query, other: ['y', 'x'] })).toBe(true)
    expect(hasTrackQueryDiff({ a: null }, { b: null })).toBe(true)
  })
  it('hydrates before first fetch, batches writes and protects other active and cached routes', async () => {
    const router = createRouter({
      history: createMemoryHistory(),
      routes: [
        { path: '/event', component: defineComponent({}) },
        { path: '/perf', component: defineComponent({}) }
      ]
    })
    await router.push('/event?appKey=demo-app&days=30&eventName=click&other=1#chart')
    const replace = vi.spyOn(router, 'replace')
    const visible = ref(true)
    const appKey = ref(''),
      days = ref(1),
      eventName = ref('')
    let share!: ReturnType<typeof useTrackUrlState>
    const page = defineComponent({
      setup() {
        share = useTrackUrlState({ appKey, days, eventName }, { defaults: { eventName: '' } })
        return () => h('div')
      }
    })
    const root = createApp({
      render: () => h(KeepAlive, null, { default: () => (visible.value ? h(page) : null) })
    })
    root.use(router).use(createI18n({ legacy: false, locale: 'en', messages: { en } }))
    root.mount(document.createElement('div'))
    try {
      expect([appKey.value, days.value, eventName.value]).toEqual(['demo-app', 30, 'click'])
      expect(replace).not.toHaveBeenCalled()
      eventName.value = 'order'
      days.value = 7
      await vi.waitFor(() => expect(router.currentRoute.value.query.eventName).toBe('order'))
      expect(router.currentRoute.value.query).toEqual({
        appKey: 'demo-app',
        eventName: 'order',
        other: '1'
      })
      expect(share.shareUrl.value).toContain('#chart')
      expect(replace).toHaveBeenCalledTimes(1)
      expect(share.revision.value).toBe(0)
      await router.push('/event?appKey=demo-app&eventName=view')
      expect(eventName.value).toBe('view')
      expect(share.revision.value).toBe(1)
      // Keep the first navigation pending while the user changes another control.
      let release!: () => void
      const blocked = new Promise<void>((resolve) => {
        release = resolve
      })
      const remove = router.beforeEach(async (to) => {
        if (to.query.eventName === 'first') await blocked
      })
      eventName.value = 'first'
      await nextTick()
      eventName.value = 'second'
      await nextTick()
      expect(replace).toHaveBeenCalledTimes(2)
      release()
      await vi.waitFor(() => expect(router.currentRoute.value.query.eventName).toBe('second'))
      expect(replace).toHaveBeenCalledTimes(3)
      expect(share.revision.value).toBe(1)
      remove()
      replace.mockClear()
      router.back()
      await vi.waitFor(() => expect(eventName.value).toBe('order'))
      router.forward()
      await vi.waitFor(() => expect(eventName.value).toBe('second'))
      expect(replace).not.toHaveBeenCalled()
      eventName.value = ''
      await vi.waitFor(() => expect(router.currentRoute.value.query.eventName).toBeUndefined())
      eventName.value = '  '
      await nextTick()
      eventName.value = ''
      await nextTick()
      expect(replace).toHaveBeenCalledTimes(1)
      await router.push('/event?appKey=demo-app&days=7&eventName=')
      await vi.waitFor(() =>
        expect(router.currentRoute.value.query).toEqual({ appKey: 'demo-app' })
      )
      await nextTick()
      expect(replace).toHaveBeenCalledTimes(2)
      replace.mockClear()
      visible.value = false
      await nextTick()
      days.value = 30
      await nextTick()
      expect(replace).toHaveBeenCalledTimes(0)
      await router.push('/perf?mode=points')
      appKey.value = 'demo'
      await nextTick()
      expect(router.currentRoute.value.query).toEqual({ mode: 'points' })
      await router.push('/event?appKey=demo-app')
      visible.value = true
      await nextTick()
      expect([appKey.value, days.value, eventName.value]).toEqual(['demo-app', 7, ''])
      await router.push('/perf?mode=points')
      days.value = 1
      await nextTick()
      expect(replace).toHaveBeenCalledTimes(0)
    } finally {
      root.unmount()
      replace.mockRestore()
    }
  })
})

describe('integration guide', () => {
  it('resolves the runtime collection base without duplicating the API prefix', () => {
    expect(runtimeEndpoint('http://localhost')).toBe('http://localhost/api')
    expect(runtimeEndpoint('http://localhost', '/demo/')).toBe('http://localhost/demo')
    expect(runtimeEndpoint('http://localhost', 'http://127.0.0.1/api/')).toBe(
      'http://127.0.0.1/api'
    )
  })
  it('rejects malformed or non-HTTP endpoints and strips query, hash and the collection suffix', () => {
    for (const value of [
      ' ',
      'bad url',
      'file:///demo',
      'http://[',
      'http://demo@localhost',
      'data:,demo',
      '//localhost/demo',
      '/de\\mo'
    ]) {
      expect(runtimeEndpoint('https://localhost', value)).toBe('https://localhost/api')
    }
    expect(runtimeEndpoint('bad')).toBe('/api')
    expect(runtimeEndpoint('bad', 'https://localhost/api/track/collect/?v=1#demo')).toBe(
      'https://localhost/api'
    )
    expect(runtimeEndpoint('http://localhost', '/demo/?v=1')).toBe('http://localhost/demo')
  })
  it('generates both snippets with an escaped app key and runtime endpoint', () => {
    const endpoint = 'http://localhost/api/'
    const web = buildSdkSnippet('web', 'demo-app', endpoint)
    expect(web).toContain('@mugsun/track-web')
    expect(web).toContain('tracker.track(')
    const uts = buildSdkSnippet('uniappx', 'demo-app', endpoint)
    expect(uts).toContain('initTracker()')
    expect(uts).toContain('uni.request')
    expect(uts).toContain('/track/collect')
    expect(uts).toContain("track('button_click'")
    for (const code of [web, uts]) {
      expect(code).toContain('"demo-app"')
      expect(code).toContain('"http://localhost/api"')
    }
    expect(buildSdkSnippet('web', '', endpoint)).toBe('')
    expect(buildSdkSnippet('web', 'demo"app', endpoint)).toContain(JSON.stringify('demo"app'))
  })
  it('uses the server stale boundary and prioritizes disabled apps and rejections', () => {
    const base = { enabled: 1, lastReceivedAt: 100, fail7d: 0, staleAfterMs: 30 }
    expect(gradeIngestionHealth(undefined, 130).grade).toBe('pending')
    expect(gradeIngestionHealth({ ...base, lastReceivedAt: undefined }, 130).grade).toBe('pending')
    expect(gradeIngestionHealth(base, 130).grade).toBe('healthy')
    expect(gradeIngestionHealth(base, 131).grade).toBe('idle')
    expect(gradeIngestionHealth({ ...base, fail7d: 1 }, 130).grade).toBe('abnormal')
    expect(gradeIngestionHealth({ ...base, enabled: false }, 130).grade).toBe('abnormal')
  })
})

describe('journey exploration', () => {
  it('rewinds without mutation and promotes just one start page', () => {
    const pages = ['/a', '/b', '/c']
    expect(rewindJourney(pages, 2)).toEqual(['/a', '/b'])
    expect(rewindJourney(pages, -1)).toEqual([])
    expect(setJourneyStart(pages[2])).toEqual(['/c'])
    expect(parseJourneySteps(JSON.stringify(pages))).toEqual(pages)
    for (const invalid of ['x', '[1]', '[""]', '{}', JSON.stringify([...pages, ...pages])])
      expect(parseJourneySteps(invalid)).toEqual([])
  })
  it('handles zero arrivals, invalid counters and exits above arrivals', () => {
    for (const bad of [NaN, Infinity, -Infinity, -1]) {
      expect(journeyDropOff(1, bad)).toBeNull()
      expect(journeyDropOff(bad, 1)).toBeNull()
    }
    expect(journeyDropOff(1, 0)).toBeNull()
    expect(journeyDropOff(0, 10)?.percent).toBe(0)
    expect(journeyDropOff(Number.MAX_VALUE, Number.MIN_VALUE)?.percent).toBe(100)
    expect(journeyDropOff(19, 100)?.severity).toBe('low')
    expect(journeyDropOff(49, 100)?.severity).toBe('moderate')
    expect(parseJourneySteps('['.repeat(8193))).toEqual([])
  })
  it('classifies actual exits, never alternate branches', () => {
    expect(journeyDropOff(0, 0)).toBeNull()
    expect(journeyDropOff(-1, 2)).toBeNull()
    expect(journeyDropOff(1, 10)?.severity).toBe('low')
    expect(journeyDropOff(1, 5)?.severity).toBe('moderate')
    expect(journeyDropOff(1, 2)).toMatchObject({
      severity: 'high',
      color: 'var(--el-color-danger)'
    })
    expect(journeyDropOff(3, 2)?.percent).toBe(100)
  })
})

describe('CSV export', () => {
  it.each(['=1', '  +2', ' -3', '@x', '  @x', '\ts1', ' \rs1', '\n1', ' \t=1', '\u00a0=2'])(
    'neutralizes %j',
    (input) => {
      expect(escapeAskCsvCell(input)).toBe('"' + "'" + input + '"')
    }
  )
  it('guards leading controls and invisible whitespace while preserving ordinary text', () => {
    for (const prefix of [
      '\t',
      '\r',
      '\n',
      '  \n',
      '   \t',
      '   \r',
      '  \u200b=',
      '\uFEFF+',
      '\uFF1D'
    ]) {
      expect(escapeAskCsvCell(prefix + 'x').slice(0, 2)).toBe(String.fromCharCode(34, 39))
    }
    expect(escapeAskCsvCell('  demo')).toBe('"  demo"')
    expect(escapeAskCsvCell('a\tb')).toBe('"a\tb"')
    expect(escapeAskCsvCell(undefined)).toBe('""')
  })
  it('escapes header and multiline cells with BOM and CRLF', () => {
    const csv = buildAskCsv(
      ['=x', 'value', 'note'],
      [{ '=x': 'a,b', value: 'a"b\r\nc', note: null }]
    )
    expect(csv).toBe('\uFEFF"\'=x","value","note"\r\n"a,b","a""b\r\nc",""\r\n')
    expect(escapeAskCsvCell('a-b')).toBe('"a-b"')
    expect(escapeAskCsvCell(-2)).toBe('"\'-2"')
  })
})

describe('Track page guards', () => {
  const files = import.meta.glob<string>(
    [
      '../../../modules/track/views/{app,overview,perf,journey,event,ask,spatial}/index.vue',
      '../../../modules/track/views/app/composables/*.ts',
      '../../../modules/track/views/app/modules/SdkIntegrationGuide.vue',
      '../../../modules/track/views/shared/{useTrackUrlState,vitalsGrade}.ts',
      '../../../modules/track/views/journey/journeyHelpers.ts',
      '../../../modules/track/views/ask/askCsv.ts'
    ],
    { query: '?raw', import: 'default', eager: true }
  )
  it('keeps colors semantic, maps optional and dialogs guarded', () => {
    expect(Object.keys(files).length).toBeGreaterThanOrEqual(18)
    for (const [path, src] of Object.entries(files)) {
      expect(src, path).not.toMatch(/#[0-9a-f]{3,8}/i)
      expect(src, path).not.toMatch(/(?:from\s*|import\s*\()\s*['"][^'"]*(?:\/gis\/|@\/gis['"])/)
      for (const dialog of src.matchAll(/<(?:ElDialog|el-dialog)\b[^>]*>/g)) {
        expect(dialog[0], path).toContain(':close-on-click-modal="false"')
      }
    }
  })
  it('aligns bilingual leaf paths and keeps English free of CJK characters', () => {
    function paths(value: unknown): string[] {
      if (!value || typeof value !== 'object') return ['']
      return Object.entries(value)
        .flatMap(([k, v]) => paths(v).map((p) => k + '.' + p))
        .sort()
    }
    for (const [locale, messages] of Object.entries({ zh: zh.c5TrackDeep, en: en.c5TrackDeep })) {
      const i18n = createI18n({ legacy: false, locale, messages: { [locale]: messages } })
      expect(i18n.global.t('sdk.install')).toContain('@mugsun/track-web')
    }
    expect(paths(en.c5TrackDeep)).toEqual(paths(zh.c5TrackDeep))
    expect(JSON.stringify(en.c5TrackDeep)).not.toMatch(
      /[\p{Script=Han}\u3000-\u30ff\uac00-\ud7af]/u
    )
    expect(JSON.stringify(zh.c5TrackDeep)).not.toMatch(
      /连不上|登记一个|这套|这把|写一条|点一下|还没连好|没配好|没发出去|读不出来|原来那个|先删掉/
    )
  })
  it('uses CSPRNG bytes for the UniApp X identifier snippet', () => {
    const snippet = buildSdkSnippet('uniappx', 'k1', '/api')
    expect(snippet).not.toContain('Math.random')
    expect(snippet).not.toContain('crypto.randomUUID')
    expect(snippet).toContain('crypto.getRandomValues(bytes)')
  })
})
