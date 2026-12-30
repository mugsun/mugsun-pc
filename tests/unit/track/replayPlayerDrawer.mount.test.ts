import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import * as vue from 'vue'
import { createI18n } from 'vue-i18n'
import ElementPlus from 'element-plus'
import zh from '@/locales/langs/zh.json'
import en from '@/locales/langs/en.json'

const mocks = vi.hoisted(() => ({
  fetchDetail: vi.fn(),
  fetchData: vi.fn(),
  fetchEvents: vi.fn(),
  playerInstances: [] as Array<{
    props: { events: any[] }
    $destroy: ReturnType<typeof vi.fn>
    pause: ReturnType<typeof vi.fn>
    goto: ReturnType<typeof vi.fn>
  }>
}))

vi.mock('@/api/track', () => ({
  fetchTrackReplayDetail: mocks.fetchDetail,
  fetchTrackReplayData: mocks.fetchData,
  fetchTrackReplayEvents: mocks.fetchEvents
}))

vi.mock('@/views/track/shared/useTrackApp', () => ({
  fmtTrackClock: (ts: number) => String(ts),
  fmtTrackDuration: (ms: number) => `${ms}ms`,
  fmtTrackSize: (b: number) => `${b}B`,
  fmtTrackTime: (ts: number) => String(ts)
}))

vi.mock('rrweb-player', () => ({
  default: class FakeRrwebPlayer {
    props: { events: any[] }
    $destroy = vi.fn()
    pause = vi.fn()
    goto = vi.fn()
    constructor(opts: { props: { events: any[] } }) {
      this.props = opts.props
      mocks.playerInstances.push(this)
    }
  }
}))

vi.mock('rrweb-player/dist/style.css', () => ({}))

import ReplayPlayerDrawer from '../../../modules/track/views/shared/ReplayPlayerDrawer.vue'

async function flushMicrotasks(turns = 8) {
  for (let i = 0; i < turns; i++) {
    await Promise.resolve()
    await vue.nextTick()
  }
}

beforeEach(() => {
  mocks.playerInstances.length = 0
  mocks.fetchDetail.mockReset()
  mocks.fetchData.mockReset()
  mocks.fetchEvents.mockReset().mockResolvedValue([])
  for (const key of ['ref', 'computed', 'watch', 'nextTick'] as const) {
    vi.stubGlobal(key, vue[key])
  }
})

afterEach(() => {
  vi.unstubAllGlobals()
  document.body.replaceChildren()
})

describe('ReplayPlayerDrawer 多分段 segmentId 隔离回放', () => {
  it('按 segmentId 透传参数拉取各段并独立播放，切换分段时销毁重建 rrweb-player', async () => {
    mocks.fetchDetail.mockResolvedValue({
      replay: {
        sessionId: 'sess-multi',
        appKey: 'app-1',
        startTime: 1000,
        durationMs: 5000
      },
      blocks: [
        { segmentId: 'seg_first', seq: 0 },
        { segmentId: 'seg_first', seq: 1 },
        { segmentId: 'seg_second', seq: 0 }
      ]
    })
    mocks.fetchData.mockImplementation(
      async (params: { sessionId: string; seq: number; segmentId?: string }) => {
        if (params.segmentId === 'seg_first' && params.seq === 0) {
          return [
            { type: 4, timestamp: 1000 },
            { type: 2, timestamp: 1010, data: { seg: 'first' } }
          ]
        }
        if (params.segmentId === 'seg_first' && params.seq === 1) {
          return [{ type: 3, timestamp: 1500, data: { seg: 'first-inc' } }]
        }
        if (params.segmentId === 'seg_second' && params.seq === 0) {
          return [
            { type: 4, timestamp: 4000 },
            { type: 2, timestamp: 4010, data: { seg: 'second' } }
          ]
        }
        return []
      }
    )

    const Host = vue.defineComponent({
      setup() {
        const drawerRef = vue.ref<any>(null)
        return { drawerRef }
      },
      render() {
        return vue.h(ReplayPlayerDrawer, {
          ref: 'drawerRef',
          visible: true,
          sessionId: 'sess-multi'
        })
      }
    })

    const app = vue.createApp(Host)
    app.use(createI18n({ legacy: false, locale: 'zh', messages: { zh, en } }))
    app.use(ElementPlus)
    app.component('ArtSvgIcon', () => null)
    const root = document.body.appendChild(document.createElement('div'))

    try {
      const vm = app.mount(root) as any
      await flushMicrotasks()
      // ElDrawer 的 opened 动画在 jsdom 中不自动触发，直接触发组件暴露/模板事件
      const drawerComp = vm.$refs.drawerRef
      await drawerComp.$.setupState.onOpened()
      await flushMicrotasks()

      expect(mocks.fetchData).toHaveBeenNthCalledWith(1, {
        sessionId: 'sess-multi',
        seq: 0,
        segmentId: 'seg_first'
      })
      expect(mocks.fetchData).toHaveBeenNthCalledWith(2, {
        sessionId: 'sess-multi',
        seq: 1,
        segmentId: 'seg_first'
      })
      expect(mocks.fetchData).toHaveBeenNthCalledWith(3, {
        sessionId: 'sess-multi',
        seq: 0,
        segmentId: 'seg_second'
      })

      // 首次仅挂载第一段，不混入第二段 DOM 事件
      expect(mocks.playerInstances).toHaveLength(1)
      expect(mocks.playerInstances[0].props.events.map((e) => e.timestamp)).toEqual([
        1000, 1010, 1500
      ])
      expect(document.body.querySelector('[data-test="replay-segment-bar"]')).not.toBeNull()

      // 切换到第二段：必须销毁前一个播放器实例，并用第二段独立事件重建
      drawerComp.$.setupState.onSegmentChange(1)
      await flushMicrotasks()
      expect(mocks.playerInstances[0].pause).toHaveBeenCalledTimes(1)
      expect(mocks.playerInstances[0].$destroy).toHaveBeenCalledTimes(1)
      expect(mocks.playerInstances).toHaveLength(2)
      expect(mocks.playerInstances[1].props.events.map((e) => e.timestamp)).toEqual([4000, 4010])
    } finally {
      app.unmount()
    }
  })

  it('旧格式单段无 segmentId 时不传 segmentId 参数且不显示分段切换条', async () => {
    mocks.fetchDetail.mockResolvedValue({
      replay: { sessionId: 'sess-legacy', appKey: 'app-1', startTime: 1000, durationMs: 2000 },
      blocks: [{ seq: 0 }]
    })
    mocks.fetchData.mockResolvedValue([
      { type: 4, timestamp: 1000 },
      { type: 2, timestamp: 1010 }
    ])

    const Host = vue.defineComponent({
      setup() {
        const drawerRef = vue.ref<any>(null)
        return { drawerRef }
      },
      render() {
        return vue.h(ReplayPlayerDrawer, {
          ref: 'drawerRef',
          visible: true,
          sessionId: 'sess-legacy'
        })
      }
    })

    const app = vue.createApp(Host)
    app.use(createI18n({ legacy: false, locale: 'en', messages: { zh, en } }))
    app.use(ElementPlus)
    app.component('ArtSvgIcon', () => null)
    const root = document.body.appendChild(document.createElement('div'))

    try {
      const vm = app.mount(root) as any
      await flushMicrotasks()
      await vm.$refs.drawerRef.$.setupState.onOpened()
      await flushMicrotasks()

      expect(mocks.fetchData).toHaveBeenCalledWith({ sessionId: 'sess-legacy', seq: 0 })
      expect(mocks.playerInstances).toHaveLength(1)
      expect(document.body.querySelector('[data-test="replay-segment-bar"]')).toBeNull()
    } finally {
      app.unmount()
    }
  })
})
