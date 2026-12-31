import { describe, expect, it, vi } from 'vitest'
import { createApp, h, KeepAlive, nextTick, ref } from 'vue'
import { createI18n } from 'vue-i18n'
import zh from '@/locales/langs/zh.json'
import en from '@/locales/langs/en.json'
import TemplateVarPreview from '@/views/system/shared/TemplateVarPreview.vue'
import { parseTemplate, renderTemplate } from '@/views/system/shared/templateVars'
import Monitor from '@/views/system/monitor/index.vue'
import {
  formatLastUpdated,
  pollingState,
  pushMonitorSample,
  sparklinePoints,
  type MonitorSample
} from '@/views/system/monitor/trend'
import {
  filterCacheKeys,
  formatHumanTtl,
  prepareCacheValuePreview
} from '@/views/system/cache/cacheHelpers'
import {
  buildDiffEntries,
  filteredSnapshot,
  formatBigIntSafeJson,
  parseChanges
} from '@/views/system/data-audit/snapshots'
import { parseOAuthTokens } from '@/views/system/oauth-client/oauthHelpers'
import oauthSource from '@/views/system/oauth-client/index.vue?raw'
import { hasUnchangedSnapshots } from '@/views/system/data-audit/snapshots'
import cacheSource from '@/views/system/cache/index.vue?raw'
import notifySource from '@/views/system/notify-template/index.vue?raw'
import mailSource from '@/views/system/mail-template/modules/mail-template-dialog.vue?raw'
import messageSource from '@/views/system/message-template/index.vue?raw'

const metric = vi.hoisted(() => vi.fn())
vi.mock('@/api/system-manage', () => ({ fetchActuatorMetric: metric, fetchDbDoc: vi.fn() }))

function i18n(locale = 'en') {
  return createI18n({
    legacy: false,
    locale,
    messages: { en: { c5OpsNotify: en.c5OpsNotify }, zh: { c5OpsNotify: zh.c5OpsNotify } }
  })
}

describe('template sandbox', () => {
  it('leaves a blank template empty and preserves the next line after unclosed braces', () => {
    expect(parseTemplate('')).toEqual({ subject: [], content: [], variables: [], diagnostics: [] })
    const input = '${x\r\n{{b\n{v1}'
    const parsed = parseTemplate(input)
    expect(parsed.diagnostics.map((issue) => issue.fragment)).toEqual(['${x', '{{b'])
    expect(parsed.variables.map((item) => item.name)).toEqual(['v1'])
    expect(renderTemplate(parsed, new Map()).content.text).toBe(input)
  })

  it('isolates samples when a different record replaces an open editor', async () => {
    for (const source of [notifySource, mailSource, messageSource]) {
      expect(source).toMatch(/<TemplateVarPreview\s+v-if="dialogVisible"\s+:key="form(?:Data)?\.id/)
    }
    const id = ref('u1')
    const host = document.createElement('div')
    const app = createApp({
      render: () => h(TemplateVarPreview, { key: id.value, content: '{a}' })
    })
    app.use(i18n())
    app.mount(host)
    try {
      const input = host.querySelector('input')!
      input.value = 'v1'
      input.dispatchEvent(new Event('input', { bubbles: true }))
      await nextTick()
      expect(host.querySelector('.filled')?.textContent).toBe('v1')
      id.value = 'u2'
      await nextTick()
      expect(host.querySelector('.missing')?.textContent).toBe('{a}')
      expect(host.querySelector('input')?.value).toBe('')
    } finally {
      app.unmount()
    }
  })

  it('deduplicates in subject-first order while retaining alternate syntaxes', () => {
    const parsed = parseTemplate('{{b}} {c} {0} {a} ${a}', '${a} {{ b }}')
    expect(parsed.variables.map(({ name, syntax }) => [name, syntax])).toEqual([
      ['a', 'dollar'],
      ['b', 'double'],
      ['c', 'brace'],
      ['0', 'position']
    ])
    expect(parsed.variables[0].syntaxes).toEqual(['dollar', 'brace'])
    expect(parsed.diagnostics).toEqual([])
  })

  it.each([
    ['${x', 'unclosed'],
    ['{{x', 'unclosed'],
    ['{x', 'unclosed'],
    ['{{x}', 'unclosed'],
    ['}', 'orphan'],
    ['}}', 'orphan'],
    ['{}', 'empty'],
    ['${}', 'empty'],
    ['{{}}', 'empty']
  ])('reports the exact fragment and offset of %s', (fragment, type) => {
    const parsed = parseTemplate('a ' + fragment)
    expect(parsed.diagnostics).toEqual([{ type, source: 'content', position: 2, fragment }])
    expect(parsed.content.at(-1)).toEqual({ type: 'invalid', text: fragment })
  })

  it('recovers after an error and never recursively expands samples', () => {
    const parsed = parseTemplate('{x\n{0} {other} {__proto__}', '{{a}}')
    const samples = new Map([
      ['a', '<script>1</script>'],
      ['0', '{a}']
    ])
    const result = renderTemplate(parsed, samples)
    expect(result.subject.text).toBe('<script>1</script>')
    expect(result.content.text).toBe('{x\n{a} {other} {__proto__}')
    expect(result.content.tokens.map((part) => part.type)).toEqual([
      'invalid',
      'text',
      'filled',
      'text',
      'missing',
      'text',
      'missing'
    ])
  })

  it('updates both previews through a real input, escapes markup and resets samples', async () => {
    const host = document.createElement('div')
    const app = createApp(TemplateVarPreview, {
      subject: '${v1}',
      content: '<img src="v1"> {{v1}} {}'
    })
    app.use(i18n())
    app.mount(host)
    try {
      expect(host.querySelectorAll('input')).toHaveLength(1)
      expect(host.querySelectorAll('.missing')).toHaveLength(2)
      expect(host.querySelector('.diagnostics')?.textContent).toContain('Empty placeholder')
      const input = host.querySelector('input')!
      input.value = '<script>1</script>'
      input.dispatchEvent(new Event('input', { bubbles: true }))
      await nextTick()
      expect([...host.querySelectorAll('.filled')].map((node) => node.textContent)).toEqual([
        '<script>1</script>',
        '<script>1</script>'
      ])
      expect(host.querySelector('script, img')).toBeNull()
      expect(host.innerHTML).not.toMatch(/<(script|img)\b/i)
      expect(host.innerHTML).toContain('&lt;script&gt;')
      host.querySelector<HTMLButtonElement>('button[data-gate-action="query"]')!.click()
      await nextTick()
      expect(host.querySelectorAll('.missing')).toHaveLength(2)
      expect(input.value).toBe('')
    } finally {
      app.unmount()
    }
  })
})

describe('monitor trends', () => {
  it('retains 20 readings, clamps percentages and distinguishes missing values from zero', () => {
    let samples: MonitorSample[] = []
    for (let i = 0; i < 24; i++) {
      samples = pushMonitorSample(samples, { cpu: i, memory: -1, heap: 150 })
    }
    expect(samples).toHaveLength(20)
    expect(samples[0]).toEqual({ cpu: 4, memory: 0, heap: 100 })
    expect(samples.at(-1)?.cpu).toBe(23)
    expect(pushMonitorSample([], { cpu: 0, memory: null, heap: NaN })[0]).toEqual({
      cpu: 0,
      memory: null,
      heap: null
    })
  })

  it('draws stable straight lines for one or constant samples and closes the area', () => {
    expect(sparklinePoints([])).toEqual({ line: '', area: '' })
    expect(sparklinePoints([50])).toEqual(sparklinePoints([50, 50]))
    expect(sparklinePoints([50]).line).toBe('0,20 200,20')
    expect(sparklinePoints([-1, 50, 101])).toEqual({
      line: '0,38 100,20 200,2',
      area: '0,40 0,38 100,20 200,2 200,40'
    })
  })

  it('formats the clock with the active language at second and minute boundaries', () => {
    const english = i18n().global.t
    const chinese = i18n('zh').global.t
    expect(formatLastUpdated(null, 0, english)).toBe('—')
    expect(formatLastUpdated(1, 0, english)).toBe('just now')
    expect(formatLastUpdated(1, 1000, chinese)).toBe('刚刚')
    expect(formatLastUpdated(0, 59999, english)).toBe('59s ago')
    expect(formatLastUpdated(0, 60000, english)).toBe('1m ago')
    expect(formatLastUpdated(0, 3000, chinese)).toBe('3 秒前')
    expect(formatLastUpdated(0, 121000, chinese)).toBe('2 分钟前')
  })

  it('preserves manual pause across visibility transitions', () => {
    expect([false, true, false].map((hidden) => pollingState(false, hidden))).toEqual([
      'running',
      'hidden',
      'running'
    ])
    expect([false, true, false].map((hidden) => pollingState(true, hidden))).toEqual([
      'paused',
      'paused',
      'paused'
    ])
  })

  it.each([true, false])(
    'stops polling when hidden, paused or unmounted (heap present %s)',
    async (heap) => {
      vi.useFakeTimers()
      const hidden = vi.spyOn(document, 'hidden', 'get').mockReturnValue(false)
      metric.mockClear().mockImplementation(async (name: string) => {
        if (!heap && name.includes('area:heap'))
          return name.includes('max') ? null : { measurements: [] }
        return { measurements: [{ value: 1 }] }
      })
      const host = document.createElement('div')
      const active = ref(true)
      const app = createApp({
        render: () => h(KeepAlive, null, { default: () => (active.value ? h(Monitor) : null) })
      })
      app.use(createI18n({ legacy: false, locale: 'en', messages: { en } }))
      app.directive('loading', {})
      app.directive('ripple', {})
      app.component('ElCard', {
        setup:
          (_, { slots }) =>
          () =>
            h('div', slots.default?.())
      })
      app.component('ElButton', {
        setup:
          (_, { slots }) =>
          () =>
            h('button', slots.default?.())
      })
      for (const name of ['ElDialog', 'ElTag', 'ElProgress', 'ElAlert', 'ArtSvgIcon']) {
        app.component(name, { render: () => null })
      }
      function visibility(value: boolean) {
        hidden.mockReturnValue(value)
        document.dispatchEvent(new Event('visibilitychange'))
      }
      try {
        app.mount(host)
        await vi.advanceTimersByTimeAsync(0)
        const batch = metric.mock.calls.length
        expect(batch).toBeGreaterThan(0)
        expect(host.querySelectorAll('svg polyline')).toHaveLength(heap ? 3 : 2)
        if (!heap) expect(host.querySelectorAll('.monitor-trend strong')[2].textContent).toBe('—')
        await vi.advanceTimersByTimeAsync(10000)
        expect(metric).toHaveBeenCalledTimes(2 * batch)
        visibility(true)
        await vi.advanceTimersByTimeAsync(20000)
        expect(metric).toHaveBeenCalledTimes(2 * batch)
        visibility(false)
        await vi.advanceTimersByTimeAsync(0)
        expect(metric).toHaveBeenCalledTimes(3 * batch)
        const toggle = host.querySelector<HTMLButtonElement>('button[data-gate-action="toggle"]')!
        toggle.click()
        visibility(true)
        visibility(false)
        await vi.advanceTimersByTimeAsync(20000)
        expect(metric).toHaveBeenCalledTimes(3 * batch)
        toggle.click()
        await vi.advanceTimersByTimeAsync(0)
        expect(metric).toHaveBeenCalledTimes(4 * batch)
        active.value = false
        await nextTick()
        visibility(false)
        await vi.advanceTimersByTimeAsync(20000)
        expect(metric).toHaveBeenCalledTimes(4 * batch)
        active.value = true
        await vi.advanceTimersByTimeAsync(0)
        expect(metric).toHaveBeenCalledTimes(5 * batch)
        app.unmount()
        visibility(false)
        await vi.advanceTimersByTimeAsync(20000)
        expect(metric).toHaveBeenCalledTimes(5 * batch)
      } finally {
        if (host.hasChildNodes()) app.unmount()
        hidden.mockRestore()
        vi.useRealTimers()
      }
    }
  )
})

describe('cache value and key safety', () => {
  it('resets group and key UI state and always batches the full key list', () => {
    const select = cacheSource.split('const onGroupSelect =')[1].split('const viewKey =')[0]
    expect(select).toContain("keyword.value = ''")
    expect(cacheSource).toMatch(
      /const viewKey =[\s\S]*?expanded\.value = false\s+await detailSession\.run/
    )
    const clear = cacheSource.split('const clearGroup =')[1].split('</script>')[0]
    expect(clear).toContain('const all = keys.value')
    expect(clear).not.toContain('filteredKeys')
  })

  it('handles sentinel TTLs and compact units', () => {
    const labels = { never: 'never', expired: 'expired' }
    const inputs = [-1, -2, 0, null, undefined, '', 'x', -3, 30, 2710, '8100', 274320]
    expect(inputs.map((value) => formatHumanTtl(value, labels))).toEqual([
      'never',
      'expired',
      'expired',
      '—',
      '—',
      '—',
      '—',
      '—',
      '30s',
      '45m 10s',
      '2h 15m',
      '3d 4h 12m'
    ])
  })

  it('uses an inclusive 100 KB byte boundary and never splits a UTF-8 code point', () => {
    const limit = 'a'.repeat(102400)
    expect(prepareCacheValuePreview(limit)).toMatchObject({ bytes: 102400, truncated: false })
    const raw = '界'.repeat(34134)
    const view = prepareCacheValuePreview(raw)
    expect(view.bytes).toBe(102402)
    expect(view.truncated).toBe(true)
    expect(view.size).toBe('100.0 KB')
    expect(view.preview.length).toBeLessThan(1400)
    expect(view.full).toBe(raw)
    expect(prepareCacheValuePreview('a🌐b', 4)).toMatchObject({ bytes: 6, preview: 'a' })
    expect(prepareCacheValuePreview({ a: 1 }).preview).toBe('{"a":1}')
  })

  it('filters by substring without changing the full immutable group', () => {
    const keys = Object.freeze(['A1', 'a2', 'b1'])
    expect(filterCacheKeys(keys, ' a ')).toEqual(['A1', 'a2'])
    expect(filterCacheKeys(keys, '1')).toEqual(['A1', 'b1'])
    expect(filterCacheKeys(keys, '  ')).toBe(keys)
    expect(keys).toHaveLength(3)
  })
})

describe('audit snapshots', () => {
  it('preserves nested numeric types and adjacent IDs through filtered reconstruction', () => {
    const before = '{"a":{"b":[{"id":1234567890123456789}]},"x":[1]}'
    const after = '{"a":{"b":[{"id":1234567890123456790}]},"x":[1]}'
    const entries = buildDiffEntries(before, after, true)
    expect(entries.map((entry) => entry.key)).toEqual(['a'])
    expect(filteredSnapshot(entries, 'before')).toContain('"id": 1234567890123456789')
    expect(filteredSnapshot(entries, 'after')).toContain('"id": 1234567890123456790')
  })

  it('only shows the unchanged state for comparable snapshots, never for malformed text', () => {
    const raw = '{"a":1}'
    expect(buildDiffEntries(raw, raw, true)).toEqual([])
    expect(hasUnchangedSnapshots(raw, raw, 0)).toBe(true)
    expect(hasUnchangedSnapshots('{}', '{}', 0)).toBe(true)
    expect(hasUnchangedSnapshots(raw, '{"a":2}', 1)).toBe(false)
    expect(hasUnchangedSnapshots(raw, '{x', 0)).toBe(false)
    expect(formatBigIntSafeJson('{x')).toBe('{x')
  })

  it('preserves exact adjacent IDs, signed integers, strings and malformed input', () => {
    const raw = '{"id":1234567890123456789,"n":-1234567890123456,"s":"1234567890123456"}'
    const formatted = formatBigIntSafeJson(raw)
    expect(formatted).toContain('"id": 1234567890123456789')
    expect(formatted).toContain('"n": -1234567890123456')
    expect(formatted).toContain('"s": "1234567890123456"')
    expect(formatBigIntSafeJson('{"x":')).toBe('{"x":')
    expect(
      parseChanges('[{"label":"a","old":1234567890123456789,"new":1234567890123456790}]')
    ).toEqual([{ label: 'a', old: '1234567890123456789', new: '1234567890123456790' }])
  })

  it('filters both sides without converting IDs to numbers or losing additions and deletions', () => {
    const before = '{"id":1234567890123456789,"a":{"x":[1,",}"]},"b":null,"n":1}'
    const after = '{"a": { "x": [1,",}"] }, "id":1234567890123456790, "c":0, "n":"1"}'
    const entries = buildDiffEntries(before, after)
    expect(entries.map((entry) => entry.changed)).toEqual([true, false, true, true, true])
    expect(buildDiffEntries(before, after, true).map((entry) => entry.key)).toEqual([
      'id',
      'b',
      'n',
      'c'
    ])
    expect(filteredSnapshot(entries, 'before')).toContain('"id": 1234567890123456789')
    expect(filteredSnapshot(entries, 'after')).toContain('"id": 1234567890123456790')
    expect(filteredSnapshot(entries, 'after')).not.toContain('"a"')
    expect(buildDiffEntries('', '{"x":1}', true)).toHaveLength(1)
    expect(buildDiffEntries('{', '{"x":1}')).toEqual([])
  })
})

describe('OAuth summaries and guardrails', () => {
  it('deduplicates grants and scopes, classifies tags and summarizes only hidden entries', () => {
    const scopes = parseOAuthTokens('u1:read, u1:write s1,u1:read', 'scope', 2)
    expect(scopes.visible).toEqual([
      { text: 'u1:read', type: 'success' },
      { text: 'u1:write', type: 'warning' }
    ])
    expect(scopes.summary).toBe('+1')
    const grants = parseOAuthTokens(
      ['client_credentials', 'authorization_code', 'refresh_token'],
      'grant',
      1
    )
    expect(grants.visible[0].type).toBe('warning')
    expect(grants.summary).toBe('+2')
    expect(grants.all).toHaveLength(3)
    expect(parseOAuthTokens(null, 'grant').summary).toBe('')
    expect(parseOAuthTokens('s1,s1', 'scope').overflow).toBe(0)
  })

  it('confirms the client identity and immediate rotation risk before sending the request', () => {
    const reset = oauthSource.slice(
      oauthSource.indexOf('const resetSecret ='),
      oauthSource.indexOf('const toggle =')
    )
    expect(reset).toMatch(/try\s*\{\s*await ElMessageBox\.confirm\([\s\S]+catch\s*\{\s*return/)
    expect(reset).toContain("t('c5OpsNotify.oauth.confirmReset', { name, clientId: row.clientId")
    expect(reset.indexOf('fetchResetOauthSecret(id)')).toBeGreaterThan(reset.indexOf('catch'))
    expect(zh.c5OpsNotify.oauth.confirmReset).toContain('旧密钥立即失效')
    expect(zh.c5OpsNotify.oauth.confirmReset).toContain('调用方需同步更新')
    expect(en.c5OpsNotify.oauth.confirmReset).toContain('invalid immediately')
    for (const language of [zh, en]) {
      expect(language.c5OpsNotify.oauth.confirmReset).toContain('{clientId}')
      expect(language.c5OpsNotify.oauth.confirmReset).toContain('{name}')
    }
    expect(oauthSource).toContain("revealed ? generated.clientSecret : '••••••••'")
  })

  it('assigns every OAuth column a width and stays within the compact table budget', () => {
    expect(oauthSource).toContain('class="oauth-table"')
    const factory = oauthSource.split('const columnsFactory =')[1].split(/\n {2}\]/)[0]
    const columns = factory.split(/},\s*\{/)
    expect(columns).toHaveLength(9)
    const widths = columns.map((column) => Number(column.match(/(?:width|minWidth):\s*(\d+)/)?.[1]))
    expect(widths.every((width) => width > 0)).toBe(true)
    const total = widths.reduce((sum, width) => sum + width, 0)
    expect(total).toBeGreaterThanOrEqual(700)
    expect(total).toBeLessThanOrEqual(930)
  })

  it('keeps both language trees aligned and the English copy free of Han characters', () => {
    const keys = (tree: Record<string, Record<string, string>>) =>
      Object.entries(tree)
        .flatMap(([section, group]) => Object.keys(group).map((key) => section + '.' + key))
        .sort()
    expect(keys(zh.c5OpsNotify)).toEqual(keys(en.c5OpsNotify))
    expect(JSON.stringify(en.c5OpsNotify)).not.toMatch(/\p{Script=Han}/u)
  })
})
