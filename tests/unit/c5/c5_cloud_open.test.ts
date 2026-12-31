import { afterEach, describe, expect, it, vi } from 'vitest'
import { createApp, defineComponent, h, nextTick, reactive, ref, type Component } from 'vue'
import { createI18n } from 'vue-i18n'
import ElementPlus, { ElMessageBox } from 'element-plus'
import en from '@/locales/langs/en.json'
import zh from '@/locales/langs/zh.json'
import ApiKeyLogsDrawer from '@/views/system/api-key/ApiKeyLogsDrawer.vue'
import ApiKey from '@/views/system/api-key/index.vue'
import { apiKeyHealth, keyHealthCounts } from '@/views/system/api-key/apiKeyHealth'
import Simulator from '@/views/system/rate-limit/RateLimitSimulatorPanel.vue'
import CloudTraceTimeline from '../../../modules/cloud/views/overview/components/CloudTraceTimeline.vue'
import {
  simulateRateLimit,
  ruleChanges,
  scenario
} from '@/views/system/rate-limit/rateLimitSimulator'

const api = vi.hoisted(() => ({
  replay: vi.fn(),
  summary: vi.fn(),
  generate: vi.fn(),
  logs: vi.fn(),
  lanes: vi.fn(),
  routes: vi.fn(),
  policy: vi.fn(),
  reload: vi.fn(),
  copy: vi.fn()
}))
vi.mock('@/api/cloud', () => ({
  fetchCloudLanes: api.lanes,
  fetchCloudRoutes: api.routes,
  fetchCloudSecurity: api.policy,
  replayCloudOutboxEvents: api.replay,
  fetchCloudOutboxSummary: api.summary
}))
vi.mock('@/utils/clipboard', () => ({ copyText: api.copy }))
vi.mock('@/views/system/log/shared/TraceTimelineDrawer.vue', () => ({
  default: defineComponent({ setup: () => () => h('div') })
}))
vi.mock('@/api/system-manage', () => ({
  fetchGenerateApiKey: api.generate,
  fetchApiKeyLogPage: api.logs
}))
vi.mock('@/utils/permission', () => ({ hasPerm: () => false }))
vi.mock('@/locales', () => ({ $t: (key: string) => key }))
vi.mock('vue-router', async (importOriginal) => ({
  ...(await importOriginal<typeof import('vue-router')>()),
  onBeforeRouteLeave: () => undefined
}))
vi.mock('@/utils/date', () => ({ formatTableTime: String }))
vi.mock('@/utils/ui/confirmDanger', () => ({ confirmDangerAction: vi.fn() }))
vi.mock('@/hooks/core/useCrud', () => ({
  useCrud: () => ({
    data: ref([]),
    selectedRows: ref([]),
    searchParams: {},
    paginationMobile: ref({ small: false }),
    refreshCreate: api.reload
  })
}))
vi.mock('@/hooks/core/useFormDirtyGuard', () => ({
  useFormDirtyGuard: () => ({ markClean: vi.fn(), confirmDiscard: async () => true })
}))
vi.mock('@/components/core/base/art-svg-icon/index.vue', () => ({ default: () => null }))
vi.mock('@/components/core/tables/art-table/index.vue', () => ({ default: () => null }))
vi.mock('@/components/core/tables/art-table-header/index.vue', () => ({ default: () => null }))
vi.mock('@/components/core/others/art-sensitive-text/index.vue', () => ({ default: () => null }))
vi.mock('@/components/core/forms/art-button-more/index.vue', () => ({ default: () => null }))
vi.mock('@/components/core/others/art-detail-drawer/index.vue', () => ({
  default: {
    props: ['visible'],
    setup:
      (
        props: { visible: boolean },
        { slots }: { slots: Record<string, () => ReturnType<typeof h>[]> }
      ) =>
      () =>
        props.visible ? h('section', { class: 'detail-test' }, slots.default?.()) : null
  }
}))
vi.mock('@/components/core/others/art-copy-button/index.vue', () => ({ default: () => null }))
vi.mock('@/components/core/others/art-empty-state/index.vue', () => ({ default: () => null }))
vi.mock('@/components/core/tables/art-http-method-tag/index.vue', () => ({ default: () => null }))

// Optional cloud module. Keep the system simulations and key tests runnable after pruning it.
const files = import.meta.glob([
  '../../../modules/cloud/views/traffic/trafficDiff.ts',
  '../../../modules/cloud/views/traffic/index.vue',
  '../../../modules/cloud/views/security/index.vue',
  '../../../modules/cloud/views/traffic/ChangeReviewDrawer.vue',
  '../../../modules/cloud/views/security/securityDiff.ts',
  '../../../modules/cloud/views/overview/composables/*.ts',
  '../../../modules/cloud/views/overview/components/CloudOutboxPanel.vue'
])
async function cloud<T>(name: string) {
  const file = Object.keys(files).find((key) => key.endsWith('/' + name))
  if (!file) throw new Error(name)
  return (await files[file]()) as T
}
const teardown: Array<() => void> = []
function mount(component: Component, props: Record<string, unknown> = {}) {
  const host = document.body.appendChild(document.createElement('div'))
  const app = createApp(component, props)
  app.use(ElementPlus)
  app.use(createI18n({ legacy: false, locale: 'en', messages: { en } }))
  app.directive('perm', () => undefined)
  teardown.push(() => app.unmount())
  return app.mount(host)
}
function element<T extends HTMLElement = HTMLElement>(selector: string) {
  const node = document.querySelector<T>(selector)
  if (!node) throw new Error('Missing ' + selector)
  return node
}
afterEach(() => {
  teardown.splice(0).forEach((fn) => fn())
  ElMessageBox.close()
  document.body.replaceChildren()
  vi.restoreAllMocks()
  vi.resetAllMocks()
})

describe('Cloud trace timeline', () => {
  it('does not copy a trace ID when the drawer opens', async () => {
    mount(CloudTraceTimeline, { traceId: 't1' })
    await nextTick()
    expect(api.copy).not.toHaveBeenCalled()
  })
})

describe.skipIf(!Object.keys(files).length)('Cloud change review', () => {
  const route = (id: string, name: string, path = '/p') => ({
    id,
    uri: 'lb://' + name,
    order: 1,
    predicates: ['Path=' + path],
    filters: [],
    weight: 1
  })
  const base = {
    rules: [{ lane: 'a' }],
    headerFrom: [],
    routes: [route('r1', 's1'), route('r2', 's2')]
  }
  const matrix = { s1: { a: 1, b: 2 }, s2: { a: 2 }, s3: { a: 1 } }
  it('aligns routes by ID and counts both sides of a move only once', async () => {
    const { trafficDiff } =
      await cloud<typeof import('../../../modules/cloud/views/traffic/trafficDiff')>(
        'trafficDiff.ts'
      )
    const next = { ...base, routes: [{ ...route('r1', 's2', '/b'), weight: 2 }, base.routes[1]] }
    const review = trafficDiff(base, next, matrix)
    expect(review.diff).toContainEqual({
      field: 'routes[r1].weight',
      kind: 'changed',
      before: 1,
      after: 2
    })
    expect(review.diff).toContainEqual(
      expect.objectContaining({
        field: 'routes[r1].predicates[0]',
        before: 'Path=/p',
        after: 'Path=/b'
      })
    )
    expect(review).toMatchObject({
      services: ['s1', 's2'],
      instanceCount: 5,
      routeIds: ['r1'],
      paths: ['/p', '/b'],
      risk: 'medium'
    })
    expect(trafficDiff(base, base, matrix)).toMatchObject({
      risk: 'low',
      diff: [],
      instanceCount: 0
    })
    const removed = trafficDiff(base, { ...base, routes: [base.routes[1]] }, matrix)
    expect(removed.routeIds).toEqual(['r1'])
    expect(removed.diff[0]).toMatchObject({ field: 'routes[r1]', kind: 'removed' })
    expect(removed.warnings).toContain('deletedRoute')
    expect(removed.risk).toBe('high')
    const risky = trafficDiff(
      base,
      { ...base, rules: [], routes: [...base.routes, route('r3', 's1', '/**')] },
      matrix
    )
    expect(risky.warnings).toEqual(expect.arrayContaining(['emptyLanes', 'wildcardRoute']))
    expect(risky.instanceCount).toBe(6)
    expect(risky.diff.some((diff) => diff.kind === 'added')).toBe(true)
  })
  it('compares caller grants in path scope and reports each weakened switch', async () => {
    const { securityDiff, parseSecurityDraft } =
      await cloud<typeof import('../../../modules/cloud/views/security/securityDiff')>(
        'securityDiff.ts'
      )
    const policy = {
      strictAllowlist: true,
      mtlsEnabled: true,
      protectedExactPaths: [{ path: '/p', callers: ['s1'] }],
      protectedPrefixPaths: [{ prefix: '/b', callers: ['s2'] }],
      extraAllowedCallers: { '/c': ['s1'] }
    }
    const result = securityDiff(
      policy,
      parseSecurityDraft({
        ...policy,
        strictAllowlist: false,
        mtlsEnabled: false,
        extraAllowedCallers: { '/c': ['*'] },
        protectedExactPaths: [{ path: '/p', callers: ['s2'] }]
      })
    )
    expect(result.risk).toBe('high')
    expect(result.warnings).toEqual(['strictOff', 'mtlsOff', 'wildcardCaller'])
    expect(result.diff).toContainEqual({
      field: 'strictAllowlist',
      kind: 'changed',
      before: true,
      after: false
    })
    expect(result.granted).toContain('protectedExactPaths[/p] → s2')
    expect(result.revoked).toContain('extraAllowedCallers[/c] → s1')
    expect(result.affectedPaths).toEqual(['/p', '/b', '/c'])
    expect(securityDiff(policy, policy).diff).toHaveLength(0)
    expect(() => parseSecurityDraft({ ...policy, protectedPrefixPaths: [{}] })).toThrow()
  })
  it.each(['traffic', 'security'] as const)(
    'unblocks %s only once live data is loaded and rejects broken JSON',
    async (kind) => {
      const { default: Page } = await cloud<{ default: Component }>(kind + '/index.vue')
      api.lanes.mockResolvedValue({
        rules: [],
        headerFrom: [],
        dataId: 'k1',
        serviceLaneMatrix: {},
        instanceCountsByLane: {}
      })
      api.routes.mockResolvedValue({ routes: [], routeCount: 0, dataId: 'k2' })
      api.policy.mockResolvedValue({
        strictAllowlist: true,
        mtlsEnabled: true,
        protectedExactPaths: [],
        protectedPrefixPaths: [],
        extraAllowedCallers: {},
        auditChain: { available: false, valid: null }
      })
      mount(Page)
      const button = element<HTMLButtonElement>('.cloud-hero-bar__actions button')
      expect(button.disabled).toBe(true)
      await vi.waitFor(() => expect(button.disabled).toBe(false))
      button.click()
      await vi.waitFor(() =>
        expect(document.querySelector('.no-targets')?.textContent).toContain(
          en.c5CloudOpen.review.empty
        )
      )
      const input = element<HTMLTextAreaElement>('.review textarea')
      input.value = '{'
      input.dispatchEvent(new Event('input'))
      await nextTick()
      expect(element('.review').textContent).toContain(en.c5CloudOpen.review.invalid)
      expect(document.querySelector('.review button[data-gate-action="special"]')).toBeNull()
    }
  )

  it('requires explicit confirmation and revokes the approved output on draft changes', async () => {
    const { default: Drawer } = await cloud<{ default: Component }>('ChangeReviewDrawer.vue')
    const { trafficDiff, parseTrafficDraft } =
      await cloud<typeof import('../../../modules/cloud/views/traffic/trafficDiff')>(
        'trafficDiff.ts'
      )
    const confirm = vi
      .spyOn(ElMessageBox, 'confirm')
      .mockRejectedValueOnce('cancel')
      .mockResolvedValueOnce('confirm')
    const patch = vi.fn(() => ({ rules: [] }))
    mount(Drawer, {
      kind: 'traffic',
      source: base,
      blocked: false,
      evaluate: (raw: unknown) => ({
        ...trafficDiff(base, parseTrafficDraft(raw), matrix),
        impact: {},
        patch
      })
    })
    await vi.waitFor(() => expect(document.querySelector('.review textarea')).toBeTruthy())
    const input = element<HTMLTextAreaElement>('.review textarea')
    input.value = JSON.stringify({ ...base, rules: [] })
    input.dispatchEvent(new Event('input'))
    await nextTick()
    const generate = element('.review button[data-gate-action="special"]')
    generate.click()
    await nextTick()
    expect(confirm).toHaveBeenCalledOnce()
    expect(patch).not.toHaveBeenCalled()
    await nextTick()
    generate.click()
    await vi.waitFor(() =>
      expect(document.querySelector('.review textarea[readonly]')).toBeTruthy()
    )
    expect(patch).toHaveBeenCalledOnce()
    input.value = '{}'
    input.dispatchEvent(new Event('input'))
    await nextTick()
    expect(document.querySelector('.review textarea[readonly]')).toBeNull()
  })

  it('checks frozen candidates and retries the corrected failure without rerunning passed or skipped items', async () => {
    const { default: Drawer } = await cloud<{ default: Component }>('ChangeReviewDrawer.vue')
    const { trafficDiff, parseTrafficDraft } =
      await cloud<typeof import('../../../modules/cloud/views/traffic/trafficDiff')>(
        'trafficDiff.ts'
      )
    const source = {
      ...base,
      rules: [{ lane: 'a', enabled: false }],
      routes: [base.routes[0], { ...base.routes[1], uri: '' }]
    }
    mount(Drawer, {
      kind: 'traffic',
      source,
      blocked: false,
      evaluate: (raw: unknown) => ({
        ...trafficDiff(base, parseTrafficDraft(raw), matrix),
        impact: {},
        patch: vi.fn()
      })
    })
    await vi.waitFor(() => expect(document.querySelectorAll('.targets input')).toHaveLength(3))
    element('.line input[type="checkbox"]').click()
    await nextTick()
    element('[data-testid="check-selected"]').click()
    await vi.waitFor(() =>
      expect(element('.report').textContent).toContain('Succeeded 1 · Failed 1 · Skipped 1')
    )
    expect(element('.report').textContent).toContain(en.c5CloudOpen.review.invalidUri)
    const input = element<HTMLTextAreaElement>('.review textarea')
    input.value = JSON.stringify({ ...source, routes: base.routes })
    input.dispatchEvent(new Event('input'))
    await nextTick()
    element('[data-testid="retry-failed"]').click()
    await vi.waitFor(() =>
      expect(element('.report').textContent).toContain('Succeeded 1 · Failed 0 · Skipped 0')
    )
    expect(element('.report').textContent).toContain('r2')
    expect(element('.report').textContent).not.toContain('r1')
  })

  it('freezes the selected events before confirmation and retries only failures', async () => {
    const { useCloudOutbox } =
      await cloud<
        typeof import('../../../modules/cloud/views/overview/composables/useCloudOutbox')
      >('useCloudOutbox.ts')
    const { default: Panel } = await cloud<{ default: Component }>('CloudOutboxPanel.vue')
    const gate = Promise.withResolvers<'confirm'>()
    const confirm = vi
      .spyOn(ElMessageBox, 'confirm')
      .mockReturnValueOnce(gate.promise)
      .mockResolvedValueOnce('confirm')
      .mockRejectedValueOnce('cancel')
    const event = (id: string) => ({
      id,
      topic: 't',
      tag: null,
      aggregateType: null,
      aggregateId: null,
      tenantId: null,
      retryCount: 1,
      lastError: null,
      createdAt: null
    })
    const selected = [event('k1'), event('k2')]
    api.summary.mockResolvedValue({ counts: { DEAD: 1 }, deadEvents: [event('k2')] })
    api.replay
      .mockResolvedValueOnce({ replayed: 1 })
      .mockRejectedValueOnce(new Error('e1'))
      .mockResolvedValue({ replayed: 1 })
    let outbox!: ReturnType<typeof useCloudOutbox>
    mount(
      defineComponent({
        setup() {
          outbox = useCloudOutbox()
          return () => h(Panel, { outbox })
        }
      })
    )
    outbox.selectEvents(selected)
    const pending = outbox.replaySelected()
    selected[0].id = 'k3'
    outbox.selectEvents([event('k4')])
    await outbox.replaySelected()
    expect(confirm).toHaveBeenCalledOnce()
    expect(api.replay).not.toHaveBeenCalled()
    gate.resolve('confirm')
    await pending
    await nextTick()
    expect(api.replay.mock.calls).toEqual([[['k1']], [['k2']]])
    expect(Object.isFrozen(outbox.batchResult.value?.failed[0].item)).toBe(true)
    expect(outbox.batchResult.value?.succeeded.map((item) => item.id)).toEqual(['k1'])
    const summary = element('.replay-summary')
    expect(summary.textContent).toContain('k2')
    expect(summary.textContent).toContain('e1')
    expect(summary.textContent).toContain(en.c5CloudOpen.plan.retry)
    element('.replay-summary button').click()
    await vi.waitFor(() => expect(api.summary).toHaveBeenCalledTimes(2))
    expect(api.replay.mock.calls).toEqual([[['k1']], [['k2']], [['k2']]])
    expect(outbox.batchResult.value?.failed).toEqual([])
    expect(document.querySelector('.replay-summary button')).toBeNull()
    await outbox.replaySelected([event('k3')])
    expect(api.replay).toHaveBeenCalledTimes(3)
  })

  it.each([
    [{}, 'normal', 'success'],
    [{ 'http.server.requests.error.rate': 0.01 }, 'warn', 'warning'],
    [{ 'http.server.requests.error.rate': 0.05 }, 'critical', 'danger'],
    [{ 'http.server.requests.5xx': 1, 'http.server.requests.count': 20 }, 'critical', 'danger'],
    [{ 'http.server.requests.p99': 400 }, 'warn', 'warning'],
    [{ 'http.server.requests.p99': 1000 }, 'critical', 'danger'],
    [{ 'http.server.requests.max': 1000 }, 'critical', 'danger'],
    [{ 'jvm.memory.used': 70, 'jvm.memory.max': 100 }, 'warn', 'warning'],
    [{ 'jvm.memory.used': 85, 'jvm.memory.max': 100 }, 'critical', 'danger'],
    [{ 'jvm.memory.used': 85, 'jvm.memory.max': 0 }, 'normal', 'success']
  ] as const)('grades %o as %s', async (metrics, level, type) => {
    const { gradeServiceHealth } =
      await cloud<
        typeof import('../../../modules/cloud/views/overview/composables/serviceHealthGrading')
      >('serviceHealthGrading.ts')
    const grade = gradeServiceHealth({ metrics, reachable: true, healthStatus: 'UP' })
    expect(grade).toMatchObject({ level, type })
    expect(grade.reasons.length).toBe(level === 'normal' ? 0 : 1)
  })
  it('combines reachability, DOWN and latency without masking critical severity', async () => {
    const { gradeServiceHealth } =
      await cloud<
        typeof import('../../../modules/cloud/views/overview/composables/serviceHealthGrading')
      >('serviceHealthGrading.ts')
    const grade = gradeServiceHealth({
      metrics: { p99: 450 },
      reachable: false,
      healthStatus: 'DOWN'
    })
    expect(grade.level).toBe('critical')
    expect(grade.reasons.map((item) => item.signal)).toEqual(['unreachable', 'status', 'p99'])
  })
  it('extracts trace IDs and limits external links to configured, safe tracing tools', async () => {
    const { extractTraceId, traceToolUrl } =
      await cloud<typeof import('../../../modules/cloud/views/overview/composables/traceLookup')>(
        'traceLookup.ts'
      )
    expect(extractTraceId({ metadata: { traceId: 't-01' } })).toBe('t-01')
    expect(extractTraceId({ lastError: 'e1 traceId=t-02' })).toBe('t-02')
    expect(extractTraceId(' t-01 ')).toBe('t-01')
    expect(extractTraceId({ lastError: 'e1' })).toBe('')
    expect(extractTraceId('t/01')).toBe('')
    const tool = {
      configured: true,
      id: 'grafana',
      name: 'g',
      category: 'metrics',
      url: '/g?q=1',
      embeddable: false
    }
    expect(traceToolUrl(tool, 't-01')).toBe('/g?q=1&traceId=t-01')
    expect(traceToolUrl({ ...tool, configured: false }, 't-01')).toBe('')
    for (const url of ['javascript:x', '//localhost', '/\\localhost'])
      expect(traceToolUrl({ ...tool, url }, 't-01')).toBe('')
    expect(traceToolUrl(tool, 't&x')).toBe('')
  })
})

describe('Rate limits', () => {
  const rule = {
    maxRequests: 10,
    windowSeconds: 5,
    enabled: true,
    limitType: 'IP',
    pathPattern: '/p'
  }
  const probe = { burstRequests: 2, sustainedQps: 2, probeSeconds: 3 }
  it('accounts for quota, blocked requests, recovery and the disabled state', () => {
    expect(simulateRateLimit(rule, probe)).toMatchObject({
      status: 'allowed',
      effectiveRate: 2,
      total: 8,
      allowed: 8,
      blocked: 0,
      remaining: 2,
      burstHeadroom: 2
    })
    const spike = { ...probe, burstRequests: 14 }
    expect(simulateRateLimit(rule, spike)).toMatchObject({
      status: 'limited',
      total: 20,
      allowed: 10,
      blocked: 10,
      remaining: 0,
      blockedPercent: 50,
      recoverySeconds: 2
    })
    expect(simulateRateLimit({ ...rule, enabled: false }, spike)).toMatchObject({
      status: 'disabled',
      total: 20,
      allowed: 20,
      blocked: 0,
      remaining: null
    })
    expect(simulateRateLimit(rule, scenario(rule, 'overload')).status).toBe('limited')
    expect(
      ruleChanges(rule, { ...rule, pathPattern: '/b', enabled: false }).map((c) => c.field)
    ).toEqual(['pathPattern', 'enabled'])
  })
  it('preserves fractional arrivals through multiple quota resets', () => {
    expect(
      simulateRateLimit(rule, { ...probe, burstRequests: 10, sustainedQps: 0.5, probeSeconds: 13 })
    ).toMatchObject({
      total: 16,
      allowed: 14,
      blocked: 2,
      remaining: 9
    })
  })
  it('hides the decision and estimates until a zero window is corrected', async () => {
    const current = reactive({ ...rule, windowSeconds: 0 })
    mount(defineComponent({ setup: () => () => h(Simulator, { rule: current }) }))
    expect(element('.simulator').textContent).toContain(en.c5CloudOpen.sim.invalid)
    expect(document.querySelector('[data-testid="decision"]')).toBeNull()
    expect(document.querySelector('[data-stat]')).toBeNull()
    expect(Number.isFinite(simulateRateLimit(current, probe).effectiveRate)).toBe(true)
    current.windowSeconds = 5
    await nextTick()
    expect(element('[data-stat="effectiveRate"]').textContent).toBe('2')
  })
  it('renders presets and immediately follows form changes', async () => {
    const current = reactive({ ...rule })
    mount(defineComponent({ setup: () => () => h(Simulator, { rule: current, original: rule }) }))
    element('[data-scenario="spike"]').click()
    await nextTick()
    expect(element('[data-testid="decision"]').textContent).toBe(en.c5CloudOpen.sim.limited)
    expect(element('[data-stat="blocked"]').textContent).toBe('13')
    current.enabled = false
    current.maxRequests = 20
    await nextTick()
    expect(element('[data-testid="decision"]').textContent).toBe(en.c5CloudOpen.sim.disabled)
    expect(element('.changes').textContent).toContain(en.c5CloudOpen.sim.maxRequests)
    expect(element('[data-stat="blocked"]').textContent).toBe('0')
  })
})

describe('API key health and one-time results', () => {
  it('does not count invalid dates as permanent or silently normalize a calendar overflow', () => {
    for (const value of ['x', '2026-02-30', Number.NaN]) expect(apiKeyHealth(value)).toBeNull()
    expect(apiKeyHealth('2024-02-29 12:00:00', 0)?.state).toBe('healthy')
    expect(keyHealthCounts([{ expireTime: 'x' }]).permanent).toBe(0)
  })
  it('retries a failed log page and detail, and ignores a late page from another key', async () => {
    const late = Promise.withResolvers<unknown>()
    api.logs
      .mockReturnValueOnce(late.promise)
      .mockRejectedValueOnce(new Error('e1'))
      .mockResolvedValueOnce({ records: [{ id: 2, requestUri: '/b' }] })
    const detail = vi
      .fn()
      .mockRejectedValueOnce(new Error('e2'))
      .mockResolvedValueOnce({ id: 2, requestUri: '/b' })
    const vm = mount(ApiKeyLogsDrawer, { narrow: true, loadDetail: detail }) as unknown as {
      openLogs: (row: { id: string; name: string }) => void
    }
    vm.openLogs({ id: 'k1', name: 'k1' })
    vm.openLogs({ id: 'k2', name: 'k2' })
    await vi.waitFor(() => expect(document.querySelector('.el-drawer .el-alert')).toBeTruthy())
    element('.el-drawer .el-alert button').click()
    await vi.waitFor(() =>
      expect(document.querySelector('.el-drawer .el-table')?.textContent).toContain('/b')
    )
    late.resolve({ records: [{ id: 1, requestUri: '/a' }] })
    await nextTick()
    expect(element('.el-drawer .el-table').textContent).not.toContain('/a')
    element('.el-table__body button').click()
    await vi.waitFor(() =>
      expect(document.querySelector('.detail-test .el-alert button')).toBeTruthy()
    )
    element('.detail-test .el-alert button').click()
    await vi.waitFor(() =>
      expect(document.querySelector('.detail-test')?.textContent).toContain('/b')
    )
    expect(detail.mock.calls).toEqual([[2], [2]])
    expect(api.logs.mock.calls.map(([q]) => q.apiKeyId)).toEqual(['k1', 'k2', 'k2'])
  })
  it('handles the exact expiration and seven-day boundaries', () => {
    const now = Date.UTC(2026, 0, 1)
    const hour = 3600000
    expect(apiKeyHealth(null, now)?.state).toBe('permanent')
    expect(apiKeyHealth(now, now)?.state).toBe('expired')
    expect(apiKeyHealth(now - 26 * hour, now)).toMatchObject({
      state: 'expired',
      countdown: '1d 2h'
    })
    expect(apiKeyHealth(now + 76 * hour, now)).toMatchObject({
      state: 'expiring',
      countdown: '3d 4h'
    })
    expect(apiKeyHealth(now + 12 * hour, now)?.countdown).toBe('12h')
    expect(apiKeyHealth(now + 168 * hour, now)?.state).toBe('expiring')
    expect(apiKeyHealth(now + 168 * hour + 1, now)?.state).toBe('healthy')
    expect(keyHealthCounts([{}, { expireTime: now }, { expireTime: now + hour }], now)).toEqual({
      healthy: 0,
      expired: 1,
      expiring: 1,
      permanent: 1
    })
  })
  it.each(['confirm', 'close', 'escape', 'overlay'])(
    'protects both credential rows and reloads after %s',
    async (action) => {
      api.generate.mockResolvedValue(
        action === 'confirm'
          ? { id: 1, appKey: 'k1', appSecret: 's1' }
          : { id: 1, accessKey: 'k1', secretKey: 's1' }
      )
      api.reload.mockResolvedValue(undefined)
      const confirm = vi.spyOn(ElMessageBox, 'confirm').mockRejectedValue('cancel')
      const vm = mount(ApiKey).$.setupState as {
        showDialog: () => void
        form: { name: string }
        submit: () => Promise<void>
        resultVisible: boolean
        generated: Record<string, unknown>
      }
      vm.showDialog()
      await nextTick()
      vm.form.name = 'k1'
      await nextTick()
      await vm.submit()
      await vi.waitFor(() =>
        expect(document.querySelector('.otp-box.rr-block[data-track-mask]')).toBeTruthy()
      )
      expect(
        [...document.querySelectorAll('.otp-box code.rr-block[data-track-mask]')].map(
          (node) => node.textContent
        )
      ).toEqual(['k1', 's1'])
      expect(vm.generated).toEqual({ id: 1 })
      expect(api.reload).not.toHaveBeenCalled()
      const dialog = element('.el-message-box')
      if (action === 'confirm') element('.el-message-box__btns button').click()
      if (action === 'close') element('.el-message-box__headerbtn').click()
      if (action === 'escape')
        document.dispatchEvent(
          new KeyboardEvent('keydown', { code: 'Escape', key: 'Escape', bubbles: true })
        )
      if (action === 'overlay') {
        const overlay = dialog.parentElement!
        for (const type of ['mousedown', 'mouseup', 'click'])
          overlay.dispatchEvent(new MouseEvent(type, { bubbles: true }))
      }
      await vi.waitFor(() => expect(api.reload).toHaveBeenCalledOnce())
      if (action !== 'confirm') expect(confirm).toHaveBeenCalledOnce()
      expect(vm.resultVisible).toBe(false)
      expect(vm.generated).toEqual({})
    }
  )
})

it('keeps the added locale trees aligned', () => {
  for (const key of Object.keys(zh.c5CloudOpen) as Array<keyof typeof zh.c5CloudOpen>) {
    expect(Object.keys(en.c5CloudOpen[key])).toEqual(Object.keys(zh.c5CloudOpen[key]))
  }
  expect(JSON.stringify(en.c5CloudOpen)).not.toMatch(/\p{Script=Han}/u)
})
