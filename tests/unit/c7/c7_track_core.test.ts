import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { createApp, h, nextTick, ref, watch, type App } from 'vue'
import ElementPlus from 'element-plus'
import { createI18n } from 'vue-i18n'
import { withSetup } from '../helpers/withSetup'
import en from '@/locales/langs/en.json'
import {
  eventsPerSession,
  fmtAvgStay,
  overviewCards,
  trendData
} from '@/views/track/overview/metrics'
import { useTrackQuery } from '@/views/track/shared/useTrackQuery'
import { useTrackApp } from '@/views/track/shared/useTrackApp'
import Ask from '@/views/track/ask/index.vue'

import ReplayPlayerDrawer from '@/views/track/shared/ReplayPlayerDrawer.vue'
import Overview from '@/views/track/overview/index.vue'
vi.mock('@/hooks/core/useChart', () => ({
  useChart: () => ({ chartRef: ref(), isDark: ref(false), initChart: vi.fn() })
}))
vi.mock('@/views/track/shared/optionalMaps', () => ({ GisHeatMap: null }))
vi.mock('@/store/modules/user', () => ({
  useUserStore: () => ({ info: {}, verifiedOwner: { tenantId: null, userId: '1' } })
}))
vi.mock('@/views/track/shared/useTrackUrlState', () => ({
  useTrackUrlState: () => ({ copyShareLink: vi.fn() })
}))
vi.mock('@/views/track/overview/trendOption', () => ({ buildTrendOption: vi.fn() }))
const replay = vi.hoisted(() => ({
  mounted: vi.fn(),
  pause: vi.fn(),
  destroy: vi.fn(),
  goto: vi.fn(),
  blocks: vi.fn(() => [{ seq: 0, segmentId: 'a1' }])
}))
class TestPlayer {
  constructor({
    target,
    props
  }: {
    target: HTMLElement
    props: { width: number; autoPlay: boolean }
  }) {
    replay.mounted(target.style.display, props.width, props.autoPlay)
    target.appendChild(document.createElement('div'))
  }
  pause = replay.pause
  goto = replay.goto
  $destroy = replay.destroy
}
const api = vi.hoisted(() => ({ apps: vi.fn(), ask: vi.fn(), overview: vi.fn(), trend: vi.fn() }))
vi.mock('@/api/track', () => ({
  fetchTrackReplayDetail: async () => ({
    replay: { appKey: 'a1', startTime: 1, durationMs: 2 },
    blocks: replay.blocks()
  }),
  fetchTrackReplayEvents: async () => [],
  fetchTrackReplayData: async () => [
    { type: 4, timestamp: 1 },
    { type: 2, timestamp: 2, data: {} },
    { type: 3, timestamp: 3, data: {} }
  ],
  fetchTrackAppPage: api.apps,
  fetchTrackAsk: api.ask,
  fetchTrackOverview: api.overview,
  fetchTrackTrend: api.trend,
  fetchTrackGeo: async () => null,
  fetchTrackPages: async () => [],
  fetchTrackVitals: async () => [],
  fetchTrackOnline: async () => ({ online: 1 })
}))
vi.mock('@/utils/permission', () => ({ hasPerm: () => true }))
vi.mock('@/utils/clipboard', () => ({ copyText: vi.fn() }))
vi.mock('vue-router', () => ({ useRouter: () => ({}) }))
vi.mock('@/components/core/others/art-empty-state/index.vue', () => ({
  default: () => h('span', { 'data-empty': '' })
}))
vi.mock('@/components/core/base/art-svg-icon/index.vue', () => ({ default: () => null }))

const mounted = new Set<App>()
afterEach(() => {
  mounted.forEach((app) => app.unmount())
  mounted.clear()
  vi.useRealTimers()
})

function deferred<T>() {
  let resolve!: (data: T) => void
  let reject!: (error: Error) => void
  const promise = new Promise<T>((ok, fail) => {
    resolve = ok
    reject = fail
  })
  return { promise, resolve, reject }
}

describe('C7 · overview', () => {
  it('keeps missing settled counts distinct from zero and guards empty denominators', () => {
    expect(overviewCards().settledSessionCount).toBeNull()
    expect(overviewCards({ settledSessionCount: 0 }).settledSessionCount).toBe(0)
    expect(eventsPerSession(overviewCards({ eventCount: 3 }))).toBeNull()
    expect(eventsPerSession(overviewCards({ eventCount: 5, sessionCount: 2 }))).toBe('2.50')
    expect(fmtAvgStay(1111)).toBe('1.1s')
    expect(fmtAvgStay(null)).toBe('-')
    expect(fmtAvgStay(Infinity)).toBe('-')
  })

  const labels = { events: 'e1', sessions: 's1' }
  const clock = () => 't1'
  const zero = { pv: 0, eventCount: 0, sessionCount: 0 }
  it('keeps hourly series aligned without UV and detects all-zero series', () => {
    expect(trendData([], clock, labels).empty).toBe(true)
    const hourly = trendData([{ ...zero, time: 1 }], clock, labels)
    expect(hourly.axis).toEqual(['t1'])
    expect(hourly.series.map((s) => s.name)).toEqual(['PV', 's1', 'e1'])
    expect(hourly.empty).toBe(true)
  })
  it('includes UV for daily data even when other metrics are zero', () => {
    const daily = trendData([{ ...zero, date: '2000-01-02', uv: 1, bounceCount: 0 }], clock, labels)
    expect(daily.axis).toEqual(['01-02'])
    expect(daily.series.map((s) => s.data)).toEqual([[0], [1], [0], [0]])
    expect(daily.empty).toBe(false)
  })
})

describe('C7 · loading and query ownership', () => {
  const pages = import.meta.glob('../../../modules/track/views/**/*.vue', {
    query: '?raw',
    import: 'default',
    eager: true
  }) as Record<string, string>

  it('guards the empty slot of every native track table, including previews', () => {
    const tables = Object.entries(pages).flatMap(([path, source]) =>
      Array.from(source.matchAll(/<ElTable\b[\s\S]*?<\/ElTable>/g), ([html]) => ({ path, html }))
    )
    expect(tables.filter(({ path }) => path.endsWith('/ask/index.vue'))).toHaveLength(3)
    for (const { path, html } of tables) {
      const empty = html.match(/<template #empty[^>]*>([\s\S]*?)<\/template>/)?.[1]
      const guard = path.endsWith('/event/index.vue')
        ? '!realtimeLoading || realtimeLoaded'
        : html.includes('pagesLoading')
          ? '!loading && !pagesLoading'
          : '!loading'
      expect(empty, path).toContain(`v-if="${guard}"`)
    }
  })

  it('drops stale successes, failures and finally callbacks across app/range switches', async () => {
    const key = ref('a1')
    const days = ref(1)
    const commit = vi.fn()
    const clear = vi.fn()
    const { app, result } = withSetup(() =>
      useTrackQuery(() => JSON.stringify([key.value, days.value]), clear)
    )
    mounted.add(app)
    const one = deferred<string>()
    const two = deferred<string>()
    const three = deferred<string>()
    const a = result.run(() => one.promise, commit)
    days.value = 7
    const b = result.run(() => two.promise, commit)
    key.value = 'a2'
    const c = result.run(() => three.promise, commit)
    one.resolve('v1')
    two.reject(new Error('e1'))
    await Promise.all([a, b])
    expect(clear).toHaveBeenCalledTimes(2)
    expect(commit).not.toHaveBeenCalled()
    expect(result.error.value).toBeUndefined()
    expect(result.loading.value).toBe(true)
    three.resolve('v3')
    await c
    expect(commit.mock.calls).toEqual([['v3']])
    expect(result.loading.value).toBe(false)
  })

  it('retries after failure and stops polling when unmounted mid-request', async () => {
    vi.useFakeTimers()
    const { app, result } = withSetup(() => useTrackQuery(() => 'a1'))
    const pending = deferred<string>()
    const run = vi
      .fn()
      .mockRejectedValueOnce(new Error('e1'))
      .mockResolvedValueOnce('v1')
      .mockReturnValue(pending.promise)
    const commit = vi.fn()
    result.auto(() => result.run(run, commit), 50)
    await vi.advanceTimersByTimeAsync(0)
    expect(result.error.value).toBeInstanceOf(Error)
    await vi.advanceTimersByTimeAsync(50)
    expect(result.error.value).toBeUndefined()
    expect(commit).toHaveBeenCalledWith('v1')
    await vi.advanceTimersByTimeAsync(50)
    app.unmount()
    pending.resolve('v2')
    await vi.advanceTimersByTimeAsync(500)
    expect(commit).toHaveBeenCalledTimes(1)
    expect(run).toHaveBeenCalledTimes(3)
  })

  it('keeps the latest forced app refresh even when earlier requests finish later', async () => {
    const { app, result } = withSetup(useTrackApp)
    mounted.add(app)
    const old = deferred<unknown>()
    const second = deferred<unknown>()
    const latest = deferred<unknown>()
    api.apps
      .mockReturnValueOnce(old.promise)
      .mockReturnValueOnce(second.promise)
      .mockReturnValueOnce(latest.promise)
    const one = result.loadApps(true)
    const two = result.loadApps(true)
    const three = result.loadApps(true)
    second.reject(new Error('e1'))
    await two
    expect(result.appsLoading.value).toBe(true)
    expect(result.appsError.value).toBeNull()
    latest.resolve({ records: [{ appKey: 'a2', appName: 'v2' }] })
    await three
    old.resolve({ records: [{ appKey: 'a1', appName: 'v1' }] })
    await one
    expect(result.appOptions.value).toEqual([{ label: 'v2', value: 'a2' }])
    expect(result.appKey.value).toBe('a2')
    expect(result.appsLoading.value).toBe(false)
  })

  async function setupApp() {
    api.apps.mockResolvedValue({ records: [{ appKey: 'a1', appName: 'v1' }] })
    const shared = withSetup(useTrackApp)
    mounted.add(shared.app)
    await shared.result.loadApps(true)
    shared.result.days.value = 7
    return shared
  }

  it('hides idle content while asking and ignores a late failure after changing days', async () => {
    const pending = deferred<never>()
    api.ask.mockReturnValueOnce(pending.promise)
    const shared = await setupApp()
    const app = createApp(Ask)
    const host = document.createElement('div')
    app.use(ElementPlus)
    app.component('ArtSvgIcon', () => null)
    app.use(createI18n({ legacy: false, locale: 'en', messages: { en } }))
    app.directive('ripple', () => {})
    app.mount(host)
    mounted.add(app)
    const body = host.querySelector('.track-ask-body')!
    expect(body.querySelector('[data-empty]')).toBeTruthy()
    host.querySelector<HTMLButtonElement>('button.el-button--primary')!.click()
    await nextTick()
    expect(host.querySelector('#track-question-error')).toBeTruthy()
    expect(api.ask).not.toHaveBeenCalled()
    const input = host.querySelector<HTMLInputElement>('.track-ask-input textarea')!
    input.value = 'q1'
    input.dispatchEvent(new Event('input', { bubbles: true }))
    await nextTick()
    host.querySelector<HTMLButtonElement>('button.el-button--primary')!.click()
    await nextTick()
    expect(api.ask).toHaveBeenCalledWith({ appKey: 'a1', days: 7, question: 'q1' })
    expect(body.querySelector('[data-empty]')).toBeNull()
    shared.result.days.value = 1
    pending.reject(new Error('e1'))
    await nextTick()
    expect(body.querySelector('[data-empty]')).toBeTruthy()
    expect(body.textContent).not.toContain('e1')
  })

  it('discards a slow overview, preserves healthy cards on partial failure and retries', async () => {
    const shared = await setupApp()
    const old = deferred<unknown>()
    api.overview
      .mockReturnValueOnce(old.promise)
      .mockResolvedValueOnce({ cards: { pv: 2 } })
      .mockResolvedValueOnce({ cards: { pv: 3 } })
    api.trend
      .mockResolvedValueOnce([])
      .mockRejectedValueOnce(new Error('e1'))
      .mockResolvedValueOnce([])
    const app = createApp(Overview)
    const host = document.createElement('div')
    app.use(ElementPlus)
    for (const name of ['ArtSvgIcon', 'ArtRingChart', 'ArtBarChart'])
      app.component(name, () => null)
    app.use(createI18n({ legacy: false, locale: 'en', messages: { en } }))
    app.directive('ripple', () => {})
    app.mount(host)
    mounted.add(app)
    shared.result.days.value = 1
    const pv = () => host.querySelector('.track-stat-count')?.textContent
    await vi.waitFor(() => expect(pv()).toBe('2'))
    expect(host.querySelector('.el-alert--error')).toBeTruthy()
    old.resolve({ cards: { pv: 1 } })
    await new Promise((done) => setTimeout(done, 0))
    expect(pv()).toBe('2')
    host.querySelector<HTMLButtonElement>('.el-alert--error button')!.click()
    await vi.waitFor(() => expect(pv()).toBe('3'))
    expect(host.querySelector('.el-alert--error')).toBeNull()
    shared.result.appKey.value = ''
    await nextTick()
    expect(pv()).toBe('0')
  })
})

describe('C7 · replay player', () => {
  beforeEach(() => {
    vi.doMock('rrweb-player', () => ({ default: TestPlayer }))
  })
  afterEach(() => {
    vi.doUnmock('rrweb-player')
  })

  async function mountReplay(errorTs?: number) {
    const visible = ref(true)
    const drawer = ref<InstanceType<typeof ReplayPlayerDrawer>>()
    const root = document.createElement('div')
    const app = createApp({
      render: () =>
        h(ReplayPlayerDrawer, {
          ref: drawer,
          visible: visible.value,
          sessionId: 's1',
          appKey: 'a1',
          errorTs
        })
    })
    mounted.add(app)
    app.use(createI18n({ legacy: false, locale: 'en', messages: { en } }))
    app.use(ElementPlus)
    app.component('ArtSvgIcon', () => null)
    app.mount(root)
    await nextTick()
    const { setupState: state } = drawer.value!.$ as unknown as {
      setupState: {
        onOpened: () => Promise<void>
        onSegmentChange: (index: number) => void
        playerReady: boolean
        activeSegmentIndex: number
        errorMsg: string
        segments: unknown[]
      }
    }
    return { state, visible, target: root.querySelector<HTMLElement>('.replay-player')! }
  }

  it('only constructs the latest A on A → B → A before the first render resumes', async () => {
    replay.blocks.mockReturnValueOnce([
      { seq: 0, segmentId: 'a1' },
      { seq: 0, segmentId: 'b1' }
    ])
    const { state } = await mountReplay(2)
    const switchBack = vi.fn(() => {
      state.onSegmentChange(1)
      state.onSegmentChange(0)
    })
    watch(() => state.playerReady, switchBack, { flush: 'post', once: true })
    await state.onOpened()
    await nextTick()
    expect(switchBack).toHaveBeenCalledOnce()
    expect(state.segments).toHaveLength(2)
    expect(state.activeSegmentIndex).toBe(0)
    // 首次 A 带定位偏移，只有最后一次手动选择的 A 才应自动播放。
    expect(replay.mounted).toHaveBeenCalledExactlyOnceWith('', 880, true)
    expect(replay.goto).not.toHaveBeenCalled()
  })

  it('cancels construction when visible closes during nextTick', async () => {
    const { state, visible } = await mountReplay()
    watch(
      () => state.playerReady,
      () => {
        visible.value = false
      },
      { flush: 'sync', once: true }
    )
    await state.onOpened()
    await nextTick()
    expect(visible.value).toBe(false)
    expect(state.segments).toHaveLength(0)
    expect(state.playerReady).toBe(false)
    expect(replay.mounted).not.toHaveBeenCalled()
  })

  it('does not construct when the drawer closes during the dynamic import', async () => {
    const started = deferred<void>()
    const finish = deferred<void>()
    vi.doMock('rrweb-player', async () => {
      started.resolve()
      await finish.promise
      return { default: TestPlayer }
    })
    const { state, visible } = await mountReplay()
    const loading = state.onOpened()
    await started.promise
    visible.value = false
    await nextTick()
    finish.resolve()
    await loading
    expect(state.playerReady).toBe(false)
    expect(state.segments).toHaveLength(0)
    expect(replay.mounted).not.toHaveBeenCalled()
    expect(replay.destroy).not.toHaveBeenCalled()
  })

  it('pauses and destroys the partially mounted player when goto throws', async () => {
    replay.goto.mockImplementationOnce(() => {
      throw new Error('e1')
    })
    const { state, target, visible } = await mountReplay(2)
    await state.onOpened()
    await nextTick()
    expect(replay.goto).toHaveBeenCalledExactlyOnceWith(1, true)
    expect(replay.pause).toHaveBeenCalledOnce()
    expect(replay.destroy).toHaveBeenCalledOnce()
    expect(state.errorMsg).toBe('e1')
    expect(state.playerReady).toBe(false)
    expect(target.childElementCount).toBe(0)
    visible.value = false
    await nextTick()
    expect(replay.destroy).toHaveBeenCalledOnce()
  })

  it.each(['show', 'reset', 'failure'])(
    'replay host visibility before player construction · %s',
    async (mode) => {
      replay.mounted.mockReset()
      replay.destroy.mockClear()
      const root = document.createElement('div')
      document.body.appendChild(root)
      const app = createApp(ReplayPlayerDrawer, { visible: true, sessionId: 's1', appKey: 'a1' })
      app.use(createI18n({ legacy: false, locale: 'en', messages: { en } }))
      app.use(ElementPlus)
      app.component('ArtSvgIcon', () => null)
      try {
        const vm = app.mount(root)
        await nextTick()
        const target = root.querySelector<HTMLElement>('.replay-player')!
        expect(target.style.display).toBe('none')
        // jsdom 不计算布局，用宿主自己的宽度区分真实测量与父容器回退。
        Object.defineProperty(target, 'clientWidth', {
          get: () => (target.style.display === 'none' ? 0 : 420)
        })
        const instance = vm.$ as typeof vm.$ & {
          setupState: {
            onOpened: () => Promise<void>
            resetPlayer: () => void
            playerReady: boolean
            errorMsg: string
          }
        }
        const state = instance.setupState
        if (mode === 'failure')
          replay.mounted.mockImplementationOnce(() => {
            throw new Error('e1')
          })
        // 在 v-show 刷新完成、挂载恢复前触发与抽屉关闭相同的重置。
        const stop = watch(
          () => state.playerReady,
          (ready) => {
            if (ready && mode === 'reset') state.resetPlayer()
          },
          { flush: 'post' }
        )
        try {
          await state.onOpened()
          await nextTick()
        } finally {
          stop()
        }
        expect(replay.mounted.mock.calls).toEqual(mode === 'reset' ? [] : [['', 420, true]])
        expect(target.style.display).toBe(mode === 'show' ? '' : 'none')
        expect(state.errorMsg).toBe(mode === 'failure' ? 'e1' : '')
      } finally {
        app.unmount()
        root.remove()
      }
      expect(replay.destroy).toHaveBeenCalledTimes(mode === 'show' ? 1 : 0)
    }
  )
})
