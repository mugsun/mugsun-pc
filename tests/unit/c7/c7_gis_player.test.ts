import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { createApp, defineComponent, h, KeepAlive, nextTick, ref, shallowReactive } from 'vue'
import { createI18n } from 'vue-i18n'
import ElementPlus, { ElAutocomplete, ElMessage } from 'element-plus'
import * as clipboard from '@/utils/clipboard'
import type Tile from 'ol/Tile'
import ImageTile from 'ol/ImageTile'
import { createTileImageLoader } from '@/gis/olTileImages'
import TileQueue from 'ol/TileQueue'
import TileState from 'ol/TileState'
import { get as getProjection } from 'ol/proj'
import type XYZ from 'ol/source/XYZ'
import type VectorTileSource from 'ol/source/VectorTile'
import * as cesiumApi from '@/gis/cesiumMap'
import { useLabTileset } from '../../../modules/gis/views/lab/composables/useLabTileset'
import en from '@/locales/langs/en.json'
import { attachOlPlayback, samplesFromTrack, type OlPlaybackHandle } from '@/gis/olPlayback'
import { buildTrajectory, interpolateAtTime, trajectoryFromTrack } from '@/gis/trajectory'
import { releaseCesiumResources, scheduleCesiumRender, type CesiumViewer } from '@/gis/cesiumMap'
import { TileHealth, tileHealthFor, watchCesiumImagery } from '@/gis/tileHealth'
import { paintSceneOnMap } from '@/gis/paintLayer'
import type { LabMapBag } from '@/gis/labBoot'
import { useLabMap } from '@/gis/useLabMap'
import { useMapList } from '@/gis/useMapList'
import { useLabTools } from '../../../modules/gis/views/lab/composables/useLabTools'
import { useMapSearch } from '../../../modules/gis/views/workspace/composables/useMapSearch'
import { useWorkspaceLayers } from '../../../modules/gis/views/workspace/composables/useWorkspaceLayers'
import type { WorkspaceMap } from '../../../modules/gis/views/workspace/composables/useWorkspaceMap'

const api = vi.hoisted(() => ({
  fetchGisDemo: vi.fn(),
  fetchGisReverse: vi.fn(),
  fetchGisStatus: vi.fn(),
  fetchGisLayerDetail: vi.fn(),
  fetchGisAnalyze: vi.fn(),
  fetchGisLayerIngestText: vi.fn(),
  fetchGisSearch: vi.fn(),
  fetchGisLayerList: vi.fn(),
  fetchGisSpatialStatus: vi.fn()
}))
const engine = vi.hoisted(() => ({
  OL_ROLE_OVERLAY: 'v1',
  isWebglAvailable: vi.fn(),
  pointerWgs84: vi.fn(),
  labSnippet: () => 'v1',
  compactLabJson: (value: unknown) => JSON.stringify(value),
  bootLabMap: vi.fn(),
  createOlMap: vi.fn(),
  applyOlBasemap: vi.fn(),
  disposeOlMap: vi.fn(),
  attachOlOverlays: vi.fn(),
  setOlView: vi.fn()
}))
vi.mock('../../../modules/gis/api', () => api)
vi.mock('vue-router', () => ({ onBeforeRouteLeave: vi.fn() }))
vi.mock('../../../modules/gis/components/GisBasemapEmpty.vue', () => ({ default: () => null }))
vi.mock('../../../modules/gis/components/GisTileErrorHint.vue', () => ({ default: () => null }))
vi.mock('@/gis/labBoot', () => engine)
vi.mock('@/gis/olMap', () => engine)
vi.mock('@/gis/olOverlay', () => ({ ...engine, collectionToSketch: () => [] }))
vi.mock('@/gis/preferProvider', () => ({ rememberedOrFirst: () => 'xyz' }))
vi.mock('@/store/modules/user', () => ({ useUserStore: () => ({}) }))
vi.mock('@/utils/ui/runtimePalette', () => ({
  useRuntimePalette: () => ref({ primary: 'v1', buffer: 'v2' })
}))

function deferred<T>() {
  let resolve!: (value: T) => void
  let reject!: (error: Error) => void
  const promise = new Promise<T>((ok, fail) => {
    resolve = ok
    reject = fail
  })
  return { promise, resolve, reject }
}

const cleanup: Array<() => void> = []
function mount<T>(setup: () => T) {
  let state!: T
  const visible = ref(true)
  const child = defineComponent({
    setup() {
      state = setup()
      return () =>
        h('div', { ref: (state as { mapHost?: ReturnType<typeof ref<HTMLElement>> }).mapHost })
    }
  })
  const app = createApp({
    render: () => h(KeepAlive, null, { default: () => (visible.value ? h(child) : null) })
  })
  app.use(createI18n({ legacy: false, locale: 'en', missingWarn: false, fallbackWarn: false }))
  app.mount(document.createElement('div'))
  let closed = false
  function close() {
    if (!closed) app.unmount()
    closed = true
  }
  cleanup.push(close)
  return { state, visible, close }
}

function makeBag() {
  const view = { fit: vi.fn() }
  const map = { addLayer: vi.fn(), removeLayer: vi.fn(), updateSize: vi.fn(), getView: () => view }
  const overlays = {
    set: vi.fn(),
    clear: vi.fn(),
    remove: vi.fn(),
    fit: vi.fn(),
    fitAll: vi.fn(),
    destroy: vi.fn()
  }
  const destroy = vi.fn()
  const bag = { map, overlays, provider: 'xyz', destroy } as unknown as LabMapBag
  return { bag, overlays, map, view, destroy }
}

function stubFrames() {
  let id = 0
  const queue = new Map<number, FrameRequestCallback>()
  vi.stubGlobal('requestAnimationFrame', (fn: FrameRequestCallback) => {
    queue.set(id, fn)
    return id++
  })
  vi.stubGlobal('cancelAnimationFrame', (key: number) => queue.delete(key))
  function step(ts: number) {
    const frames = [...queue.values()]
    queue.clear()
    frames.forEach((fn) => fn(ts))
  }
  return { queue, step }
}

beforeEach(() => {
  vi.resetAllMocks()
  api.fetchGisStatus.mockResolvedValue({ providers: [], enabled: true })
})
afterEach(() => {
  cleanup
    .splice(0)
    .reverse()
    .forEach((stop) => stop())
  vi.unstubAllGlobals()
  vi.restoreAllMocks()
})

const points = [
  { lon: 0, lat: 0, t: 0 },
  { lon: 2, lat: 1, t: 2 }
]

describe('轨迹解析和播放时钟', () => {
  it.each([
    null,
    undefined,
    {},
    { features: [null] },
    { features: [{ geometry: { coordinates: null } }] }
  ])('空输入 %# 不生成虚假位置', (raw) => {
    expect(samplesFromTrack(raw)).toEqual({ samples: [], durationSec: 1 })
    expect(interpolateAtTime(trajectoryFromTrack(raw), 0)).toBeNull()
  })

  it('丢弃损坏的坐标，保留原下标的缺省时间，重复时刻取最后一条', () => {
    const track = trajectoryFromTrack({
      features: [
        {
          geometry: {
            coordinates: [
              [2, 1],
              [null, 1],
              ['', 1],
              ['1', '2'],
              [1, 91],
              [3, 4],
              [0, 0]
            ]
          },
          properties: { times: [2, 4, 5, null, 1, 2, 0], durationSec: Infinity }
        }
      ]
    })
    expect(track.samples).toEqual([
      { lon: 0, lat: 0, t: 0 },
      { lon: 3, lat: 4, t: 2 },
      { lon: 1, lat: 2, t: 15 }
    ])
    expect(track.duration).toBe(15)
    expect(interpolateAtTime(track, Infinity)?.remaining).toBe(0)
  })

  it('单点停留、越界时间和跨日期变更线插值', () => {
    const still = buildTrajectory([points[0]], 8)
    expect(interpolateAtTime(still, Number.NaN)).toMatchObject({
      meters: 0,
      remaining: 8,
      speedMps: 0
    })
    const track = buildTrajectory(
      [
        { lon: 179, lat: 0, t: 1 },
        { lon: -179, lat: 2, t: 3 }
      ],
      5
    )
    expect(interpolateAtTime(track, -1)?.coordinates).toEqual([179, 0])
    expect(interpolateAtTime(track, 2)?.coordinates).toEqual([180, 1])
    expect(interpolateAtTime(track, 4)?.coordinates).toEqual([-179, 2])
  })

  it('空轨迹不创建图层或动画帧', () => {
    const { queue } = stubFrames()
    const { bag, map } = makeBag()
    const onTick = vi.fn()
    const handle = attachOlPlayback(bag.map, [], 'xyz', { durationSec: 1, onTick })
    handle.play()
    handle.seek(1)
    handle.destroy()
    expect(queue.size).toBe(0)
    expect(map.addLayer).not.toHaveBeenCalled()
    expect(onTick).not.toHaveBeenCalled()
  })

  it('处理帧号零、时间零、过期帧和同步销毁，销毁后拒绝重启', () => {
    const { queue, step } = stubFrames()
    const { bag, map } = makeBag()
    const clocks: number[] = []
    const handle: OlPlaybackHandle = attachOlPlayback(bag.map, points, 'xyz', {
      durationSec: 2,
      onTick: ({ clock }) => {
        clocks.push(clock)
        if (clock === 1) handle.destroy()
      }
    })
    handle.play()
    const stale = queue.get(0)
    handle.pause()
    expect(queue.size).toBe(0)
    handle.play()
    stale?.(3000)
    handle.seek(Number.NaN)
    handle.setSpeed(Infinity)
    expect(queue.size).toBe(1)
    step(0)
    step(1000)
    handle.destroy()
    handle.play()
    handle.stop()
    handle.seek(0.5)
    expect(clocks).toEqual([0, 0, 1])
    expect(map.removeLayer).toHaveBeenCalledOnce()
    expect(queue.size).toBe(0)
  })

  it('首次渲染失败也移除刚挂载的图层', () => {
    const { bag, map, view } = makeBag()
    view.fit.mockImplementation(() => {
      throw new Error('v1')
    })
    expect(() =>
      attachOlPlayback(bag.map, points, 'xyz', { durationSec: 2, onTick: vi.fn() })
    ).toThrow('v1')
    expect(map.removeLayer).toHaveBeenCalledWith(map.addLayer.mock.calls[0][0])
  })
})

describe('地图生命周期和预览并发', () => {
  it('初始化失败可重试，迟到的地图不能覆盖恢复后的实例', async () => {
    const slow = deferred<LabMapBag>()
    const late = makeBag()
    const latest = makeBag()
    const ready = vi.fn()
    const detach = vi.fn()
    api.fetchGisStatus.mockRejectedValueOnce(new Error('v1'))
    engine.bootLabMap.mockReturnValueOnce(slow.promise).mockResolvedValueOnce(latest.bag)
    const { state, visible, close } = mount(() => useLabMap(ready, detach))
    await vi.waitFor(() => expect(state.mapError.value).toBeInstanceOf(Error))
    const pending = state.retryMap()
    await vi.waitFor(() => expect(engine.bootLabMap).toHaveBeenCalledOnce())
    visible.value = false
    await nextTick()
    visible.value = true
    await vi.waitFor(() => expect(ready).toHaveBeenCalledOnce())
    slow.resolve(late.bag)
    await pending
    expect(state.mapError.value).toBeUndefined()
    expect(state.mapLoading.value).toBe(false)
    expect(late.destroy).toHaveBeenCalledOnce()
    expect(latest.destroy).not.toHaveBeenCalled()
    close()
    expect(detach).toHaveBeenCalledOnce()
    expect(latest.destroy).toHaveBeenCalledOnce()
  })

  it('卸载后状态响应不能启动地图', async () => {
    const pending = deferred<unknown>()
    api.fetchGisStatus.mockReturnValueOnce(pending.promise)
    const { close } = mount(() => useLabMap(vi.fn(), vi.fn()))
    close()
    pending.resolve({ providers: [] })
    await pending.promise
    await nextTick()
    expect(engine.bootLabMap).not.toHaveBeenCalled()
  })

  it('逆序回收观察器、叠加层和地图，已排队的 resize 回调失效', async () => {
    const { map, overlays } = makeBag()
    engine.createOlMap.mockReturnValue(map)
    engine.attachOlOverlays.mockReturnValue(overlays)
    const disconnect = vi.fn()
    let resize!: () => void
    vi.stubGlobal(
      'ResizeObserver',
      class {
        constructor(fn: () => void) {
          resize = fn
        }
        observe = vi.fn()
        disconnect = disconnect
      }
    )
    const { bootLabMap } = await vi.importActual<typeof import('@/gis/labBoot')>('@/gis/labBoot')
    const bag = await bootLabMap(document.createElement('div'), 'xyz')
    resize()
    bag.destroy()
    bag.destroy()
    resize()
    expect(map.updateSize).toHaveBeenCalledOnce()
    expect(disconnect).toHaveBeenCalledOnce()
    expect(overlays.destroy).toHaveBeenCalledOnce()
    expect(disconnect.mock.invocationCallOrder[0]).toBeLessThan(
      overlays.destroy.mock.invocationCallOrder[0]
    )
    expect(engine.disposeOlMap).toHaveBeenCalledExactlyOnceWith(map)
  })

  it('切换场景后旧详情不能写入或继续请求下一图层', async () => {
    const { bag, overlays } = makeBag()
    const detail = deferred<unknown>()
    api.fetchGisLayerDetail.mockReturnValueOnce(detail.promise)
    let current = true
    const sceneJson = JSON.stringify({ overlayLayers: [{ layerId: '1' }, { layerId: '2' }] })
    const job = paintSceneOnMap(
      bag.map,
      bag.overlays,
      { name: 's1', sceneJson },
      'xyz',
      () => current
    )
    expect(api.fetchGisLayerDetail).toHaveBeenCalledOnce()
    current = false
    detail.resolve({ id: '1', dataJson: '{}' })
    await job
    expect(api.fetchGisLayerDetail).toHaveBeenCalledOnce()
    expect(overlays.set).not.toHaveBeenCalled()
    expect(overlays.fitAll).not.toHaveBeenCalled()
  })

  it('列表失败和空列表分开，旧列表的 finally 不结束新加载', async () => {
    const { bag, overlays } = makeBag()
    engine.bootLabMap.mockResolvedValue(bag)
    const first = deferred<unknown>()
    const last = deferred<unknown>()
    const fetchPage = vi
      .fn()
      .mockReturnValueOnce(first.promise)
      .mockReturnValueOnce(last.promise)
      .mockResolvedValue(null)
    const { state } = mount(() => useMapList(fetchPage, vi.fn()))
    await vi.waitFor(() => expect(fetchPage).toHaveBeenCalledOnce())
    const job = state.load()
    first.resolve({ records: [{ id: 's1' }] })
    await nextTick()
    expect(state.loading.value).toBe(true)
    expect(state.rows.value).toEqual([])
    last.reject(new Error('v1'))
    await job
    expect(state.listFailed.value).toBe(true)
    await state.retry()
    expect(state.loading.value).toBe(false)
    expect(state.listFailed.value).toBe(false)
    expect(state.total.value).toBe(0)
    expect(state.selectedId.value).toBe('')
    expect(overlays.clear).toHaveBeenCalled()
  })

  it('预览可以越过挂起的旧任务，失败后只重试所选项', async () => {
    const { bag } = makeBag()
    engine.bootLabMap.mockResolvedValue(bag)
    const first = deferred<void>()
    const fetchPage = vi.fn().mockResolvedValue({ records: [{ id: 0 }, { id: 1 }], totalRow: 2 })
    const paint = vi
      .fn()
      .mockReturnValueOnce(first.promise)
      .mockRejectedValueOnce(new Error('v1'))
      .mockResolvedValue(undefined)
    const { state, close } = mount(() => useMapList(fetchPage, paint))
    await vi.waitFor(() => expect(paint).toHaveBeenCalledOnce())
    expect(state.selectedId.value).toBe('0')
    const current = paint.mock.calls[0][2]
    await state.preview({ id: 1 })
    expect(current()).toBe(false)
    expect(state.previewFailed.value).toBe(true)
    await state.retry()
    first.reject(new Error('s1'))
    await nextTick()
    expect(state.previewFailed.value).toBe(false)
    expect(state.selectedId.value).toBe('1')
    expect(fetchPage).toHaveBeenCalledOnce()
    close()
    expect(paint.mock.calls[2][2]()).toBe(false)
  })
})

describe('三维资源和异步工具', () => {
  it('Cesium 只保留一个渲染循环，释放后迟到帧不再访问 Viewer', () => {
    const { queue } = stubFrames()
    const requestRender = vi.fn()
    const cancelFlight = vi.fn()
    const viewer = {
      isDestroyed: () => false,
      scene: { requestRender },
      camera: { cancelFlight },
      container: document.createElement('div')
    } as unknown as CesiumViewer
    scheduleCesiumRender(viewer, 2)
    scheduleCesiumRender(viewer, 4)
    expect(queue.size).toBe(1)
    const stale = queue.get(0)
    releaseCesiumResources(viewer)
    releaseCesiumResources(viewer)
    stale?.(20)
    scheduleCesiumRender(viewer)
    expect(cancelFlight).toHaveBeenCalledOnce()
    expect(requestRender).toHaveBeenCalledTimes(2)
    expect(queue.size).toBe(0)
  })

  it('上个底图的失败不改变新底图健康度', async () => {
    const pending = deferred<void>()
    const imagery = { requestImage: () => pending.promise }
    const health = new TileHealth(1)
    let active = true
    watchCesiumImagery(imagery, health, () => active)
    const job = imagery.requestImage()
    active = false
    health.reset()
    pending.reject(new Error('v1'))
    await expect(job).rejects.toThrow('v1')
    expect(health.state).toBe('ok')
  })

  it('修改原文使旧解析失效，清空示例后无回写', async () => {
    const { bag, overlays } = makeBag()
    const payload = ref<unknown>(null)
    const { state } = mount(() =>
      useLabTools(
        () => bag,
        () => 's1',
        payload,
        ref([])
      )
    )
    const first = deferred<unknown>()
    const last = deferred<unknown>()
    api.fetchGisLayerIngestText.mockReturnValueOnce(first.promise).mockReturnValueOnce(last.promise)
    state.ingestRaw.value = 'r1'
    const p1 = state.runIngest()
    state.ingestRaw.value = 'r2'
    const p2 = state.runIngest()
    first.resolve({ count: 1 })
    await p1
    expect(state.ingesting.value).toBe(true)
    state.resetTools()
    last.resolve({ count: 2 })
    await p2
    expect(state.ingesting.value).toBe(false)
    expect(payload.value).toBeNull()
    expect(overlays.set).not.toHaveBeenCalled()
    await state.loadOps({ features: null })
    expect(state.opsText.value).toBeTruthy()
    expect(api.fetchGisAnalyze).not.toHaveBeenCalled()
  })

  it.each(['resolve', 'reject'] as const)(
    '切换供应商后旧搜索 %s 也能结束自动补全加载',
    async (mode) => {
      const baseProvider = ref('amap')
      const workspace = {
        runtime: { workspaceActive: true, loadGeneration: 0 },
        baseProvider
      } as unknown as WorkspaceMap
      const { state } = mount(() => useMapSearch(workspace))
      const pending = deferred<unknown>()
      const toast = vi.spyOn(ElMessage, 'error')
      api.fetchGisSearch.mockReturnValueOnce(pending.promise)
      const autocomplete = ref<{
        getData: (query: string) => Promise<void>
        loading: boolean
        suggestions: unknown[]
      }>()
      const app = createApp({
        render: () => h(ElAutocomplete, { ref: autocomplete, fetchSuggestions: state.queryPoi })
      })
      app.mount(document.createElement('div'))
      cleanup.push(() => app.unmount())
      const control = autocomplete.value!
      const request = control.getData('v1')
      expect(control.loading).toBe(true)
      baseProvider.value = 'baidu'
      if (mode === 'resolve') pending.resolve([{ name: 'v1' }])
      else pending.reject(new Error('e1'))
      await request
      expect(control.loading).toBe(false)
      expect(control.suggestions).toEqual([])
      expect(toast).not.toHaveBeenCalled()
    }
  )

  it('供应商切回原值也不能复用旧建议，有后继查询时不清空新结果', async () => {
    const baseProvider = ref('amap')
    const { state } = mount(() =>
      useMapSearch({
        runtime: { workspaceActive: true, loadGeneration: 0 },
        baseProvider
      } as unknown as WorkspaceMap)
    )
    const first = deferred<unknown>()
    api.fetchGisSearch.mockReturnValueOnce(first.promise)
    const old = state.queryPoi('v1')
    baseProvider.value = 'baidu'
    baseProvider.value = 'amap'
    first.resolve([{ name: 'v1' }])
    await expect(old).resolves.toEqual([])
    const second = deferred<unknown>()
    api.fetchGisSearch.mockReturnValueOnce(second.promise).mockResolvedValueOnce([{ name: 'v3' }])
    const superseded = state.queryPoi('v2')
    baseProvider.value = 'baidu'
    await expect(state.queryPoi('v3')).resolves.toEqual([{ name: 'v3', value: 'v3' }])
    second.resolve([{ name: 'v2' }])
    await expect(superseded).resolves.toBeUndefined()
  })

  it('目录探测、地点搜索只接受当前工作台最新响应', async () => {
    const runtime = shallowReactive({ workspaceActive: true, loadGeneration: 0 })
    const workspace = {
      runtime,
      lifetime: { alive: () => true },
      baseProvider: ref('osm')
    } as unknown as WorkspaceMap
    const { state } = mount(() => ({
      layers: useWorkspaceLayers(
        workspace,
        { refreshCesiumSketch: vi.fn(), syncCesiumTilesets: vi.fn() },
        vi.fn()
      ),
      search: useMapSearch(workspace)
    }))
    const slow = deferred<unknown>()
    api.fetchGisLayerList.mockReturnValueOnce(slow.promise).mockResolvedValueOnce([{ id: 's2' }])
    api.fetchGisSpatialStatus.mockResolvedValue({ postgis: true, mvt: true, limitMax: 1 })
    const previous = state.layers.loadCatalog()
    await state.layers.loadCatalog()
    slow.resolve([{ id: 's1' }])
    await previous
    expect(state.layers.catalogLayers.value).toEqual([{ id: 's2' }])
    expect(api.fetchGisSpatialStatus).toHaveBeenCalledOnce()
    const pending = deferred<unknown>()
    api.fetchGisSearch.mockReturnValueOnce(pending.promise).mockResolvedValueOnce([{ name: 'v2' }])
    const old = state.search.queryPoi('s1')
    await expect(state.search.queryPoi('s2')).resolves.toEqual([{ name: 'v2', value: 'v2' }])
    pending.resolve([{ name: 'v1' }])
    await expect(old).resolves.toBeUndefined()
    runtime.workspaceActive = false
    await state.layers.loadCatalog()
    expect(api.fetchGisLayerList).toHaveBeenCalledTimes(2)
    expect(state.layers.catalogLayers.value).toEqual([{ id: 's2' }])
  })
})

describe('图层替换及初始化期间的回收', () => {
  it.each(['fetch', 'decode', 'queued', 'evicted', 'evictedError'] as const)(
    '图片在 %s 阶段销毁时解绑监听，迟到 load 不能复活瓦片或重复结算',
    async (phase) => {
      const events = { start: vi.fn(), cancel: vi.fn(), fail: vi.fn(), success: vi.fn() }
      const loader = createTileImageLoader(events)
      const response = deferred<Response>()
      const request = vi.fn(() => response.promise)
      vi.stubGlobal('fetch', request)
      const revoke = vi.fn()
      vi.stubGlobal(
        'URL',
        class extends URL {
          static createObjectURL = () => 'v1'
          static revokeObjectURL = revoke
        }
      )
      const tile = new ImageTile([3, 1, 1], TileState.IDLE, 'v1', {}, loader.load)
      const image = tile.getImage() as HTMLImageElement
      const remove = vi.spyOn(image, 'removeEventListener')
      const queue = new TileQueue(() => 1, vi.fn())
      queue.enqueue([tile, 's1', [0, 0], 1])
      if (phase === 'queued') loader.dispose()
      queue.loadMoreTiles(16, 16)
      if (phase === 'decode') {
        response.resolve(new Response('v1'))
        await vi.waitFor(() => expect(image.getAttribute('src')).toBe('v1'))
      }
      if (phase === 'evicted' || phase === 'evictedError') {
        tile.dispose()
        if (phase === 'evicted') response.resolve(new Response('v1'))
        else response.reject(new Error('e1'))
        await vi.waitFor(() => expect(events.cancel).toHaveBeenCalledOnce())
      }
      loader.dispose()
      loader.dispose()
      await nextTick()
      expect(queue.getTilesLoading()).toBe(0)
      expect(remove.mock.calls.map(([event]) => event)).toEqual(
        expect.arrayContaining(['error', 'load'])
      )
      const terminal = tile.getState()
      expect(terminal).toBe(TileState.EMPTY)
      image.dispatchEvent(new Event('load'))
      image.dispatchEvent(new Event('error'))
      if (phase === 'fetch') response.resolve(new Response('v1'))
      if (phase === 'queued' || phase === 'evictedError') expect(revoke).not.toHaveBeenCalled()
      else await vi.waitFor(() => expect(revoke).toHaveBeenCalledExactlyOnceWith('v1'))
      expect(tile.getState()).toBe(terminal)
      expect(request).toHaveBeenCalledTimes(phase === 'queued' ? 0 : 1)
      expect(events.fail).not.toHaveBeenCalled()
      expect(events.cancel).toHaveBeenCalledTimes(phase === 'queued' || phase === 'decode' ? 0 : 1)
      expect(events.success).toHaveBeenCalledTimes(phase === 'decode' ? 1 : 0)
    }
  )

  it.each(['XYZ', 'MVT'] as const)(
    '%s 取消 16 个在途瓦片后真实 TileQueue 能加载新图层',
    async (type) => {
      const { applyOlBasemap, disposeOlMap } =
        await vi.importActual<typeof import('@/gis/olMap')>('@/gis/olMap')
      const { attachOlOverlays } =
        await vi.importActual<typeof import('@/gis/olOverlay')>('@/gis/olOverlay')
      const { bag, map, view } = makeBag()
      const host = document.createElement('div')
      const health = tileHealthFor(host)
      const failed = vi.spyOn(health, 'fail')
      const layers: { get: (name: string) => unknown; dispose: () => void }[] = []
      map.addLayer.mockImplementation((layer) => layers.push(layer))
      map.removeLayer.mockImplementation((layer) => layers.splice(layers.indexOf(layer), 1))
      Object.assign(view, { cancelAnimations: vi.fn() })
      Object.assign(map, {
        getTargetElement: () => host,
        getLayers: () => ({ getArray: () => layers }),
        setTarget: vi.fn(),
        dispose: vi.fn()
      })
      const overlays = attachOlOverlays(bag.map)
      cleanup.push(() => disposeOlMap(bag.map), overlays.destroy)
      const pending = deferred<Response>()
      const request = vi.fn(() => pending.promise)
      vi.stubGlobal('fetch', request)
      const queue = new TileQueue(() => 1, vi.fn())
      const projection = getProjection('EPSG:3857')!
      const replace = (id: 'amap' | 'baidu') => {
        if (type === 'XYZ') applyOlBasemap(bag.map, id, 'vec')
        else overlays.setTiles('s1', '/api/' + id + '/{z}/{x}/{y}', { name: 's1' })
        const layer = map.addLayer.mock.lastCall?.[0] as { getSource: () => XYZ | VectorTileSource }
        return layer.getSource()
      }
      const enqueue = (source: XYZ | VectorTileSource, x: number) => {
        const tile = source.getTile(5, x, 1, 1, projection)!
        expect(queue.enqueue([tile, 's1', [0, 0], 1])).toBe(true)
        return tile
      }
      const old = replace('amap')
      const tiles = Array.from({ length: 16 }, (_, x) => enqueue(old, x))
      queue.loadMoreTiles(16, 16)
      expect(queue.getTilesLoading()).toBe(16)
      expect(tiles.every((tile) => tile.getState() === TileState.LOADING)).toBe(true)
      const next = replace('baidu')
      expect(queue.getTilesLoading()).toBe(0)
      const terminal = type === 'XYZ' ? TileState.EMPTY : TileState.ERROR
      expect(tiles.every((tile) => tile.getState() === terminal)).toBe(true)
      const count = request.mock.calls.length
      const fresh = enqueue(next, 16)
      queue.loadMoreTiles(16, 16)
      expect(queue.getTilesLoading()).toBe(1)
      expect(fresh.getState()).toBe(TileState.LOADING)
      expect(request.mock.calls.length).toBeGreaterThan(count)
      if (type === 'XYZ') disposeOlMap(bag.map)
      else overlays.destroy()
      expect(queue.getTilesLoading()).toBe(0)
      pending.reject(new Error('e1'))
      await nextTick()
      await nextTick()
      expect(failed).not.toHaveBeenCalled()
      expect(health.lastReason).toBeUndefined()
    }
  )

  it.each(['XYZ', 'WMS'] as const)(
    '%s 替换时回收待解码图片，销毁后拒绝迟到的空瓦片',
    async (type) => {
      const { attachOlOverlays } =
        await vi.importActual<typeof import('@/gis/olOverlay')>('@/gis/olOverlay')
      const { bag, map } = makeBag()
      const overlays = attachOlOverlays(bag.map)
      cleanup.push(overlays.destroy)
      const create = vi.fn().mockReturnValueOnce('v1').mockReturnValueOnce('v2')
      const revoke = vi.fn()
      vi.stubGlobal(
        'URL',
        class extends URL {
          static createObjectURL = create
          static revokeObjectURL = revoke
        }
      )
      const pending = deferred<Response>()
      const request = vi
        .fn()
        .mockResolvedValueOnce(new Response('r1'))
        .mockReturnValueOnce(pending.promise)
      vi.stubGlobal('fetch', request)
      const spec = { type, url: '/api/v1/{z}/{x}/{y}', layers: 's1' }
      const meta = { name: 's1', kind: type === 'XYZ' ? ('xyz' as const) : ('wms' as const) }
      const image = document.createElement('img')
      const tile = {
        getImage: () => image,
        getState: () => TileState.LOADING,
        dispose: vi.fn()
      } as unknown as Tile
      const start = () => {
        overlays.setRaster('s1', spec, meta)
        const layer = map.addLayer.mock.lastCall?.[0]
        const load = layer.getSource().getTileLoadFunction()
        load(tile, 'r1')
        return load
      }
      start()
      await vi.waitFor(() => expect(image.getAttribute('src')).toBe('v1'))
      const stale = image.onload
      const load = start()
      expect(request.mock.calls[0][1].signal.aborted).toBe(true)
      expect(image.onload).toBeNull()
      expect(image.onerror).toBeNull()
      expect(revoke).toHaveBeenCalledExactlyOnceWith('v1')
      stale?.call(image, new Event('load'))
      overlays.destroy()
      expect(request.mock.calls[1][1].signal.aborted).toBe(true)
      load(tile, 'r2')
      expect(request).toHaveBeenCalledTimes(2)
      pending.resolve(new Response('r2', { headers: { 'Cache-Control': 'no-store' } }))
      await vi.waitFor(() => expect(revoke.mock.calls).toEqual([['v1'], ['v2']]))
      expect(image.getAttribute('src')).toBe('v1')
    }
  )

  it('三维视图等待底图时卸载，先停止飞行，再销毁，迟到的状态不再挂载底图', async () => {
    const pending = deferred<unknown>()
    api.fetchGisStatus.mockReturnValueOnce(pending.promise)
    engine.isWebglAvailable.mockReturnValue(true)
    const cancelFlight = vi.fn()
    const destroy = vi.fn()
    const container = document.createElement('div')
    const viewer = {
      camera: { cancelFlight },
      container,
      isDestroyed: () => false,
      destroy
    } as unknown as CesiumViewer
    vi.spyOn(cesiumApi, 'loadCesium').mockResolvedValue({} as cesiumApi.CesiumMod)
    vi.spyOn(cesiumApi, 'createCesiumViewer').mockReturnValue(viewer)
    const apply = vi.spyOn(cesiumApi, 'applyCesiumBasemap').mockImplementation(() => {})
    const { state, close } = mount(useLabTileset)
    state.cesiumHost.value = container
    const job = state.renderTileset({ url: '/v1' }, 's1')
    await vi.waitFor(() => expect(api.fetchGisStatus).toHaveBeenCalledOnce())
    close()
    expect(cancelFlight).toHaveBeenCalledOnce()
    expect(cancelFlight.mock.invocationCallOrder[0]).toBeLessThan(
      destroy.mock.invocationCallOrder[0]
    )
    pending.resolve({ providers: [] })
    await job
    expect(apply).not.toHaveBeenCalled()
    expect(destroy).toHaveBeenCalledOnce()
    expect(state.loading3d.value).toBe(false)
  })

  it('工具作用域结束后，迟到的解析结果不能绘制或者更新原文', async () => {
    const pending = deferred<unknown>()
    const { bag, overlays } = makeBag()
    const payload = ref<unknown>(null)
    const { state, close } = mount(() =>
      useLabTools(
        () => bag,
        () => 'v1',
        payload,
        ref([])
      )
    )
    api.fetchGisLayerIngestText.mockReturnValueOnce(pending.promise)
    state.ingestRaw.value = 'r1'
    const job = state.runIngest()
    close()
    pending.resolve({ count: 1 })
    await job
    expect(payload.value).toBeNull()
    expect(overlays.set).not.toHaveBeenCalled()
    expect(state.ingesting.value).toBe(false)
  })
})

describe('PlayerPane 子面板与请求切换', () => {
  it('抽屉卸载后完成复制不再弹出消息', async () => {
    const { default: Drawer } = await import('../../../modules/gis/views/lab/LabSourceDrawer.vue')
    const pending = deferred<boolean>()
    const write = vi.spyOn(clipboard, 'copyText').mockReturnValueOnce(pending.promise)
    const success = vi.spyOn(ElMessage, 'success')
    const app = createApp(Drawer, {
      modelValue: true,
      code: 's1',
      tab: 'code',
      expanded: false,
      payload: null,
      lines: [],
      hits: []
    })
    app.use(createI18n({ legacy: false, locale: 'en', messages: { en } }))
    app.use(ElementPlus)
    app.component('ArtSvgIcon', () => null)
    const vm = app.mount(document.createElement('div'))
    const state = (vm.$ as unknown as { setupState: { copy: (text: string) => Promise<void> } })
      .setupState
    const job = state.copy('v1')
    app.unmount()
    pending.resolve(true)
    await job
    expect(write).toHaveBeenCalledExactlyOnceWith('v1')
    expect(success).not.toHaveBeenCalled()
  })

  async function mountPlayer(initial: string) {
    const { default: PlayerPane } = await import('../../../modules/gis/views/lab/PlayerPane.vue')
    const { bag, map, view, overlays, destroy } = makeBag()
    let click!: (event: { pixel: number[] }) => void
    Object.assign(map, {
      on: (_name: string, fn: typeof click) => {
        click = fn
      }
    })
    Object.assign(view, { cancelAnimations: vi.fn() })
    Object.assign(overlays, { setCluster: vi.fn() })
    engine.bootLabMap.mockResolvedValue(bag)
    const host = document.createElement('div')
    document.body.append(host)
    const code = ref(initial)
    const app = createApp({ render: () => h(PlayerPane, { code: code.value, catalog: [] }) })
    app.use(createI18n({ legacy: false, locale: 'en', messages: { en } }))
    app.use(ElementPlus)
    app.component('ArtSvgIcon', () => null)
    app.mount(host)
    cleanup.push(() => {
      app.unmount()
      host.remove()
      expect(destroy).toHaveBeenCalledOnce()
    })
    await vi.waitFor(() => expect(api.fetchGisDemo).toHaveBeenCalled())
    return { code, host, overlays, click: () => click({ pixel: [0, 0] }) }
  }

  it('切换到空轨迹后不回绘迟到的热力图，入站面板仍可读取样本', async () => {
    const delayed = deferred<unknown>()
    api.fetchGisDemo
      .mockReturnValueOnce(delayed.promise)
      .mockResolvedValueOnce(null)
      .mockResolvedValueOnce({ samples: [{ format: 'wkt', label: 's1', text: 'r1' }] })
    const { code, host, overlays } = await mountPlayer('heat')
    code.value = 'playback'
    await vi.waitFor(() => expect(host.textContent).toContain(en.c5GisDeep.player.noTrack))
    delayed.resolve({ features: [] })
    await nextTick()
    expect(overlays.set).not.toHaveBeenCalled()
    code.value = 'ingest'
    await vi.waitFor(() => expect(host.querySelector('textarea')?.value).toBe('r1'))
    expect(host.querySelector('.trajectory-hud')).toBeNull()
  })

  it('失败后重试同一示例，连续点选仅最后一次结果能打开抽屉', async () => {
    api.fetchGisDemo.mockRejectedValueOnce(new Error('v1')).mockResolvedValueOnce(null)
    const { host, click } = await mountPlayer('geocode')
    await vi.waitFor(() => expect(host.querySelector('[role="alert"]')).toBeTruthy())
    host.querySelector<HTMLButtonElement>('[role="alert"] button')?.click()
    await vi.waitFor(() => expect(api.fetchGisDemo).toHaveBeenCalledTimes(2))
    expect(host.querySelector('[role="alert"]')).toBeNull()
    const old = deferred<unknown>()
    engine.pointerWgs84.mockReturnValue([1, 2])
    api.fetchGisReverse.mockReturnValueOnce(old.promise).mockResolvedValueOnce({ address: 'r2' })
    click()
    click()
    await vi.waitFor(() =>
      expect(document.body.querySelector('.gis-metrics')?.textContent).toContain('r2')
    )
    old.resolve({ address: 'r1' })
    await old.promise
    await nextTick()
    expect(document.body.querySelector('.gis-metrics')?.textContent).not.toContain('r1')
  })
})
