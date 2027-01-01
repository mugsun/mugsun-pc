import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import {
  createApp,
  defineComponent,
  h,
  KeepAlive,
  nextTick,
  reactive,
  ref,
  type App,
  type Component,
  type Ref,
  type ComponentPublicInstance
} from 'vue'
import { createI18n } from 'vue-i18n'
import ElementPlus, { ElMessage } from 'element-plus'
import en from '@/locales/langs/en.json'
import zh from '@/locales/langs/zh.json'
import Cache from '@/views/system/cache/index.vue'

// 可选模块被物理移除时仍能运行缓存用例。
const [loadTrack] = Object.values(
  import.meta.glob<Component>('../../../modules/track/views/user/index.vue', { import: 'default' })
)
const [loadGis] = Object.values(
  import.meta.glob<Component>('../../../modules/gis/views/workspace/index.vue', {
    import: 'default'
  })
)
const api = vi.hoisted(() => ({
  fetchCacheGroups: vi.fn(),
  fetchCacheKeys: vi.fn(),
  fetchCacheValue: vi.fn(),
  fetchRemoveCache: vi.fn(),
  confirmDangerAction: vi.fn(),
  fetchTrackUserTimeline: vi.fn(),
  fetchGisScenePage: vi.fn(),
  fetchGisSceneDetail: vi.fn(),
  fetchSaveGisScene: vi.fn(),
  fetchGisLayerDetail: vi.fn(),
  fetchGisLayerList: vi.fn(async () => []),
  fetchGisSpatialStatus: vi.fn(),
  fetchGisSpatialBbox: vi.fn(),
  fetchGisAnalyze: vi.fn(),
  fetchTrackAppPage: vi.fn(),
  fetchTrackGeo: vi.fn(),
  fetchGisStatus: vi.fn(async () => ({
    enabled: true,
    providers: [{ provider: 'tianditu', enabled: true, configured: true }]
  }))
}))
vi.mock('@/api/cache', () => api)
vi.mock('@/utils/ui/confirmDanger', () => api)
vi.mock('@/api/track', () => api)
vi.mock('@/modules/flags', () => ({ enableTrack: true, isTrackRuntimeOn: () => true }))
vi.mock('../../../modules/gis/api', () => api)
vi.mock('@/api/user', () => ({ fetchUserPage: vi.fn() }))
vi.mock('@/utils/http/error', () => ({ isNetworkError: () => false }))
vi.mock('@/utils/intl', () => ({ formatNumber: String }))
vi.mock('@/store/modules/setting', () => ({ useSettingStore: () => ({ isDark: false }) }))
vi.mock('@/store/modules/user', () => ({
  useUserStore: () => ({ info: {}, getUserInfo: { buttons: [] } })
}))
vi.mock('@/components/core/base/art-svg-icon/index.vue', () => ({ default: () => null }))
vi.mock('@/views/track/shared/ReplayPlayerDrawer.vue', () => ({ default: () => null }))
vi.mock('@/views/track/shared/useTrackApp', () => ({
  useTrackApp: () => ({
    appOptions: ref([]),
    appKey: ref('app'),
    appsLoading: ref(false),
    appsError: ref(null)
  }),
  fmtTrackDuration: String,
  fmtTrackTime: String,
  fmtTrackSize: String
}))
const route = reactive({ path: '/gis/workspace', query: {} as Record<string, string> })
const replace = vi.fn(async ({ query }: { query: Record<string, string> }) => {
  route.query = query
})
vi.mock('vue-router', () => ({
  useRoute: () => route,
  useRouter: () => ({ replace }),
  onBeforeRouteLeave: vi.fn()
}))
vi.mock('../../../modules/gis/components/GisBasemapEmpty.vue', () => ({ default: () => null }))
vi.mock('../../../modules/gis/components/GisTileErrorHint.vue', () => ({ default: () => null }))
vi.mock('../../../modules/gis/components/GisSkippedHint.vue', () => ({ default: () => null }))
vi.mock('@/gis/olOverview', () => ({ attachOverview: () => ({ destroy: vi.fn() }) }))
vi.mock('@/gis/olSnapshot', () => ({}))
vi.mock('@/gis/olOverlay', () => ({
  attachOlOverlays: () => ({
    list: () => [],
    exportAll: () => [],
    set: vi.fn(),
    fit: vi.fn(),
    setCluster: vi.fn(),
    destroy: vi.fn()
  }),
  collectionToSketch: (result?: { features?: unknown[] }) => result?.features ?? []
}))
const setView = vi.fn()
vi.mock('@/gis/olMap', () => ({
  OL_ROLE_SKETCH: 'sketch',
  createOlMap: () => ({ on: vi.fn(), setTarget: vi.fn(), updateSize: vi.fn() }),
  readOlExtentLonLat: () => ({ minLon: 100, minLat: 30, maxLon: 120, maxLat: 40 }),
  readOlView: () => ({ center: [112, 35], zoom: 8 }),
  setOlView: setView,
  applyOlBasemap: vi.fn()
}))
const point = (id: string) => ({
  type: 'Feature',
  id,
  properties: { name: id, visible: true, kind: 'point' },
  geometry: { type: 'Point', coordinates: [112, 35] }
})
type Point = ReturnType<typeof point>
let drawn: Point[]
let notifyEdit: () => void
const importFeatures = vi.fn((features: Point[]) => {
  drawn = structuredClone(features)
  notifyEdit()
})
let realSketch: import('@/gis/olSketch').OlSketchHandle | undefined
vi.mock('@/gis/olSketch', () => ({
  // 引擎不提供可用的历史。每次导入均触发真实的 onChange 回调。
  attachOlSketch: () =>
    realSketch ?? {
      onChange: (cb: () => void) => {
        notifyEdit = cb
      },
      importFeatures,
      exportFeatures: () => structuredClone(drawn),
      selectedId: vi.fn(),
      selectById: vi.fn(),
      setHeatmap: vi.fn(),
      abort: vi.fn(),
      destroy: vi.fn()
    }
}))
const sync3d = vi.fn()
const apply3d = vi.fn()
const destroyViewer = vi.fn()
vi.mock('@/gis/cesiumMap', () => ({
  loadCesium: async () => ({
    Color: { fromCssColorString: String },
    ScreenSpaceEventHandler: class {
      setInputAction() {}
      destroy() {}
    },
    ScreenSpaceEventType: { LEFT_CLICK: 1 }
  }),
  createCesiumViewer: () => ({
    scene: { requestRender: vi.fn() },
    imageryLayers: [],
    resize: vi.fn(),
    destroy: destroyViewer,
    isDestroyed: () => false
  }),
  syncCesiumSketch: sync3d,
  readCesiumView: () => ({ lon: 112, lat: 35 }),
  applyCesiumBasemap: apply3d,
  flyCesiumTo: vi.fn(),
  scheduleCesiumRender: vi.fn()
}))

function deferred<T = unknown>() {
  let resolve!: (value: T) => void
  let reject!: (reason: unknown) => void
  const promise = new Promise<T>((ok, fail) => {
    resolve = ok
    reject = fail
  })
  return { promise, resolve, reject }
}

let app: App | undefined
const visible = ref(true)
const LightweightButton = defineComponent({
  inheritAttrs: false,
  props: { disabled: Boolean, loading: Boolean, type: String },
  emits: ['click'],
  setup(props, { attrs, emit, slots }) {
    return () =>
      h(
        'button',
        {
          ...attrs,
          class: ['el-button', props.type ? `el-button--${props.type}` : '', attrs.class],
          disabled: props.disabled || undefined,
          onClick: (event: MouseEvent) => emit('click', event)
        },
        slots.default?.()
      )
  }
})
function mount<T>(component: Component, cached = false, lightweightButtons = false): T {
  const host = document.body.appendChild(document.createElement('div'))
  const child = ref<ComponentPublicInstance>()
  app = createApp(
    cached
      ? {
          render: () =>
            h(KeepAlive, null, {
              default: () => (visible.value ? h(component, { ref: child }) : null)
            })
        }
      : component
  )
  app.use(ElementPlus).use(createI18n({ legacy: false, locale: 'en', messages: { en, zh } }))
  if (lightweightButtons) {
    app._context.components.ElButton = LightweightButton
  }
  app.directive('perm', () => {})
  app.component('ArtSvgIcon', () => null)
  const root = app.mount(host)
  const instance = cached ? child.value! : root
  return (instance.$ as unknown as { setupState: T }).setupState
}

beforeEach(() => {
  vi.stubGlobal(
    'ResizeObserver',
    class {
      observe() {}
      unobserve() {}
      disconnect() {}
    }
  )
  vi.spyOn(ElMessage, 'success').mockReturnValue({ close: vi.fn() })
  vi.spyOn(ElMessage, 'warning').mockReturnValue({ close: vi.fn() })
  visible.value = true
  route.path = '/gis/workspace'
  route.query = {}
  drawn = []
  api.fetchGisScenePage.mockResolvedValue({ records: [] })
  api.fetchSaveGisScene.mockImplementation(async (row) => row)
})
afterEach(() => {
  app?.unmount()
  app = undefined
  realSketch = undefined
  document.body.innerHTML = ''
  localStorage.removeItem('gis:lastProvider')
  vi.unstubAllGlobals()
})

type Action = () => Promise<void>
type Group = { name: string; count: number }
const groupA = { name: 'A', count: 2 }
const groupB = { name: 'B', count: 1 }
interface CacheState {
  keys: string[]
  selectedGroup: Group
  keyError: boolean
  canClearGroup: boolean
  clearing: boolean
  detail: { key: string; type: string; value: unknown; ttl: number | null; state: string }
  detailStatus: string
  viewVisible: boolean
  onGroupSelect: (row: Group) => Promise<void>
  viewKey: (key: string) => Promise<void>
  clearGroup: Action
}
async function cache(keys = ['a1', 'a2']) {
  api.fetchCacheGroups.mockResolvedValue([groupA, groupB])
  api.fetchCacheKeys.mockResolvedValue(keys)
  const vm = mount<CacheState>(Cache, false, true)
  await vi.waitFor(() => expect(vm.canClearGroup).toBe(true))
  return vm
}

describe('缓存分组与键详情', () => {
  it('旧分组迟到失败不改变成功分组，清理只发送确认的键', async () => {
    const vm = await cache()
    const slow = deferred()
    api.fetchCacheKeys.mockReturnValueOnce(slow.promise).mockResolvedValueOnce(['b1', 'b2'])
    const pending = vm.onGroupSelect(groupA)
    await vm.onGroupSelect(groupB)
    slow.reject(new Error('offline'))
    await pending
    expect(vm.canClearGroup).toBe(true)
    expect(vm.keyError).toBe(false)
    api.confirmDangerAction.mockResolvedValueOnce(true)
    await vm.clearGroup()
    expect(api.confirmDangerAction).toHaveBeenCalledWith(
      expect.objectContaining({ expectedText: 'B' })
    )
    expect(api.fetchRemoveCache).toHaveBeenCalledExactlyOnceWith(['b1', 'b2'])
    expect(ElMessage.success).toHaveBeenCalledWith(expect.stringContaining('2 succeeded'))
  })

  it('切组立即清空，旧响应不能恢复失败分组的清理能力，重试只使用新结果', async () => {
    const vm = await cache()
    const slow = deferred()
    api.fetchCacheKeys.mockReturnValueOnce(slow.promise).mockRejectedValueOnce(new Error('offline'))
    const old = vm.onGroupSelect(groupA)
    expect(vm.keys).toEqual([])
    expect(vm.canClearGroup).toBe(false)
    await vm.onGroupSelect(groupB)
    slow.resolve(['old'])
    await old
    expect(vm.selectedGroup.name).toBe('B')
    expect(vm.keyError).toBe(true)
    expect(vm.keys).toEqual([])
    expect(
      document.querySelector<HTMLButtonElement>('.panel-toolbar button.el-button--danger')?.disabled
    ).toBe(true)
    expect(document.querySelector('.cache-page .is-error button')?.textContent).toContain('Retry')
    await vm.clearGroup()
    expect(api.confirmDangerAction).not.toHaveBeenCalled()
    api.fetchCacheKeys.mockResolvedValueOnce(['b'])
    await vm.onGroupSelect(groupB)
    expect(vm.keys).toEqual(['b'])
  })

  it('确认期间 A→B→A 使原计划失效，取消与重复点击均不删除', async () => {
    const vm = await cache()
    const confirm = deferred()
    api.confirmDangerAction.mockReturnValueOnce(confirm.promise).mockResolvedValueOnce(false)
    const clearing = vm.clearGroup()
    await vm.clearGroup()
    expect(api.confirmDangerAction).toHaveBeenCalledTimes(1)
    await vm.onGroupSelect(groupB)
    await vm.onGroupSelect(groupA)
    confirm.resolve(true)
    await clearing
    await vm.clearGroup()
    expect(api.fetchRemoveCache).not.toHaveBeenCalled()
    expect(vm.clearing).toBe(false)
  })

  it('冻结确认对象，每批不超过 200，失败即停并按键统计三种结果', async () => {
    const keys = Array.from({ length: 421 }, (_, i) => 'k' + i)
    const vm = await cache(keys)
    const confirm = deferred()
    api.confirmDangerAction.mockReturnValueOnce(confirm.promise)
    api.fetchRemoveCache.mockResolvedValueOnce(undefined).mockRejectedValueOnce(new Error('500'))
    const pending = vm.clearGroup()
    keys[0] = 'other'
    confirm.resolve(true)
    await pending
    expect(api.confirmDangerAction).toHaveBeenCalledWith(
      expect.objectContaining({ expectedText: 'A' })
    )
    expect(api.fetchRemoveCache).toHaveBeenCalledTimes(2)
    expect(api.fetchRemoveCache.mock.calls[0][0]).toHaveLength(200)
    expect(api.fetchRemoveCache.mock.calls[0][0][0]).toBe('k0')
    expect(api.fetchRemoveCache.mock.calls[1][0]).toEqual(keys.slice(200, 400))
    expect(ElMessage.warning).toHaveBeenCalledWith(
      expect.stringMatching(/200 succeeded.*200 failed.*21 unprocessed/)
    )
  })

  it('首批进行中切组，停止后续批次且不刷新新组', async () => {
    const vm = await cache(Array.from({ length: 201 }, (_, i) => 'k' + i))
    const first = deferred()
    api.confirmDangerAction.mockResolvedValueOnce(true)
    api.fetchRemoveCache.mockReturnValueOnce(first.promise)
    const pending = vm.clearGroup()
    await nextTick()
    api.fetchCacheKeys.mockResolvedValueOnce(['b'])
    await vm.onGroupSelect(groupB)
    first.resolve(undefined)
    await pending
    expect(api.fetchRemoveCache).toHaveBeenCalledTimes(1)
    expect(vm.keys).toEqual(['b'])
    expect(ElMessage.warning).toHaveBeenCalledWith(expect.stringContaining('1 unprocessed'))
  })

  it('详情部分字段、空值、过期、失败及迟到响应均不能复用上个键的数据', async () => {
    const vm = await cache()
    const slow = deferred()
    api.fetchCacheValue
      .mockResolvedValueOnce({ key: 'a1', value: 'old', type: 'string', ttl: 120 })
      .mockReturnValueOnce(slow.promise)
      .mockResolvedValueOnce({ key: 'a2' })
      .mockResolvedValueOnce(null)
      .mockResolvedValueOnce({ ttl: -2 })
      .mockRejectedValueOnce(new Error('offline'))
    await vm.viewKey('a1')
    expect(vm.detail.value).toBe('old')
    const old = vm.viewKey('a1')
    expect(vm.detail.value).toBeNull()
    await vm.viewKey('a2')
    slow.resolve({ key: 'a1', value: 'stale' })
    await old
    expect(vm.detail).toMatchObject({ key: 'a2', type: '', ttl: null, value: null })
    await vm.viewKey('a2')
    expect(vm.detail.state).toBe('missing')
    await vm.viewKey('a2')
    expect(vm.detail.state).toBe('expired')
    await vm.viewKey('a2')
    expect(vm.detailStatus).toBe('error')
    expect(vm.detail.value).toBeNull()
    const late = deferred()
    api.fetchCacheValue.mockReturnValueOnce(late.promise)
    const pending = vm.viewKey('a1')
    vm.viewVisible = false
    late.resolve({ value: 'old' })
    await pending
    expect(vm.viewVisible).toBe(false)
  })
})

const page = (eventId: string, nextCursor: string | null = 'cursor') => ({
  records: [{ eventId, eventName: '$pageview', ts: 1, sessionId: 'session' }],
  nextCursor
})
interface Timeline {
  userId: string
  appKey: string
  idMode: 'user' | 'guest'
  distinctId: string
  records: Array<{ eventId: string }>
  nextCursor: string | null
  loading: boolean
  loadingMore: boolean
  moreFailed: boolean
  searchError: unknown
  search: Action
  loadMore: Action
  resetTimeline: () => void
}
async function timeline() {
  const vm = mount<Timeline>(await loadTrack())
  vm.userId = '101'
  return vm
}
describe.skipIf(!loadTrack)('用户时间线', () => {
  it.each(['success', 'failure'])(
    '旧分页 %s 不得改写新用户记录、同名游标或加载状态',
    async (status) => {
      const vm = await timeline()
      const oldPage = deferred()
      const newPage = deferred()
      api.fetchTrackUserTimeline
        .mockResolvedValueOnce(page('A'))
        .mockReturnValueOnce(oldPage.promise)
        .mockResolvedValueOnce(page('B'))
        .mockReturnValueOnce(newPage.promise)
      await vm.search()
      const a = vm.loadMore()
      vm.userId = '202'
      expect(vm.records).toEqual([])
      await vm.search()
      const b = vm.loadMore()
      await vm.loadMore()
      if (status === 'success') oldPage.resolve(page('late', null))
      else oldPage.reject(new Error('offline'))
      await a
      expect(vm.records).toEqual(page('B').records)
      expect(vm.nextCursor).toBe('cursor')
      expect(vm.loadingMore).toBe(true)
      expect(vm.moreFailed).toBe(false)
      newPage.resolve(page('B2', null))
      await b
      expect(vm.records.map((r) => r.eventId)).toEqual(['B', 'B2'])
      expect(api.fetchTrackUserTimeline).toHaveBeenCalledTimes(4)
    }
  )

  it('当前分页失败原位重试，参数和游标不变', async () => {
    const vm = await timeline()
    api.fetchTrackUserTimeline
      .mockResolvedValueOnce(page('A'))
      .mockRejectedValueOnce(new Error('500'))
      .mockResolvedValueOnce(page('A2', null))
    await vm.search()
    await vm.loadMore()
    expect(vm.moreFailed).toBe(true)
    expect(document.querySelector('.track-load-more-btn')?.textContent).toContain('Retry')
    expect(vm.nextCursor).toBe('cursor')
    expect(vm.records).toHaveLength(1)
    await vm.loadMore()
    expect(api.fetchTrackUserTimeline.mock.calls[2]).toEqual(
      api.fetchTrackUserTimeline.mock.calls[1]
    )
    expect(vm.records).toHaveLength(2)
    expect(vm.moreFailed).toBe(false)
  })

  it.each(['reset', 'app', 'mode', 'guest'])('重置或切换 %s 后返回的分页失效', async (change) => {
    const vm = await timeline()
    if (change === 'guest') {
      vm.idMode = 'guest'
      vm.distinctId = 'guest1'
    }
    const slow = deferred()
    api.fetchTrackUserTimeline.mockResolvedValueOnce(page('A')).mockReturnValueOnce(slow.promise)
    await vm.search()
    const pending = vm.loadMore()
    if (change === 'app') vm.appKey = 'other'
    else if (change === 'mode') vm.idMode = 'guest'
    else if (change === 'guest') vm.distinctId = 'guest2'
    else vm.resetTimeline()
    slow.resolve(page('late'))
    await pending
    expect(vm.records).toEqual([])
    expect(vm.nextCursor).toBeNull()
    expect(vm.loadingMore).toBe(false)
  })

  it('旧首屏报错不能关闭新查询加载状态或覆盖新错误', async () => {
    const vm = await timeline()
    const old = deferred()
    const latest = deferred()
    api.fetchTrackUserTimeline.mockReturnValueOnce(old.promise).mockReturnValueOnce(latest.promise)
    const first = vm.search()
    vm.userId = '303'
    const second = vm.search()
    old.reject(new Error('stale'))
    await first
    expect(vm.loading).toBe(true)
    expect(vm.searchError).toBeNull()
    latest.resolve(page('C'))
    await second
    expect(vm.records).toEqual(page('C').records)
    expect(vm.loading).toBe(false)
  })

  it('同一用户两次查询逆序完成，旧首屏不能覆盖新首屏', async () => {
    const vm = await timeline()
    const slow = deferred()
    api.fetchTrackUserTimeline
      .mockReturnValueOnce(slow.promise)
      .mockResolvedValueOnce(page('new', 'next'))
    const pending = vm.search()
    await vm.search()
    slow.resolve(page('late'))
    await pending
    expect(vm.records).toEqual(page('new').records)
    expect(vm.nextCursor).toBe('next')
    expect(vm.loading).toBe(false)
  })
})

interface Workspace {
  query: {
    queryLayerId: Ref<string>
    queryBusy: Ref<boolean>
    queryHint: Ref<string>
    querySkipped: Ref<number>
    runQueryBbox: Action
    bufferSelected: Action
  }
  runtime: { overlays: { set: ReturnType<typeof vi.fn>; fit: ReturnType<typeof vi.fn> } }
  selectedId?: string
  trackHeatOn: boolean
  mapReady: boolean
  sceneName: string
  loadedSceneId?: string
  requestedSceneId?: string
  canSaveScene: boolean
  sceneLoading: boolean
  sceneError: boolean
  sceneDirty: boolean
  canUndo: boolean
  canRedo: boolean
  loading3d: boolean
  baseStyle: string
  baseProvider: string
  viewMode: string
  onSelectScene: (id?: string) => Promise<boolean>
  saveScene: Action
  newScene: Action
  onBasemapChange: () => void
  onViewModeChange: Action
  onMoreTool: (key: string) => void
  onSketchKey: (event: KeyboardEvent) => void
}
const scene = (id: string, extra: Record<string, unknown> = {}) => ({
  id,
  name: 'scene-' + id,
  sceneJson: JSON.stringify({ layers: [{ type: 'sketch', features: [point(id)] }], ...extra })
})
async function workspace(cached = false) {
  const vm = mount<Workspace>(await loadGis(), cached)
  await vi.waitFor(() => expect(vm.mapReady).toBe(true))
  api.fetchGisSceneDetail.mockResolvedValueOnce(scene('1'))
  expect(await vm.onSelectScene('1')).toBe(true)
  return vm
}
describe.skipIf(!loadGis)('GIS 空间操作归属', () => {
  const result = { features: [point('hit')], count: 1, engine: 'test', skipped: 2 }
  async function switchScene(vm: Workspace) {
    const original = vm.runtime.overlays
    api.fetchGisSceneDetail.mockResolvedValueOnce(scene('2'))
    const opening = vm.onSelectScene('2')
    expect(vm.query.queryBusy.value).toBe(false)
    expect(await opening).toBe(true)
    expect(vm.runtime.overlays).not.toBe(original)
    return vm.runtime.overlays
  }

  it('范围与缓冲区返回时已是 B 场景，不添加临时层、不移动视区、不改提示', async () => {
    const vm = await workspace()
    const bbox = deferred()
    const buffer = deferred()
    api.fetchGisSpatialBbox.mockReturnValueOnce(bbox.promise)
    api.fetchGisAnalyze.mockReturnValueOnce(buffer.promise)
    vm.query.queryLayerId.value = '1'
    vm.selectedId = '1'
    const first = vm.query.runQueryBbox()
    const second = vm.query.bufferSelected()
    expect(api.fetchGisSpatialBbox).toHaveBeenCalledOnce()
    expect(api.fetchGisAnalyze).toHaveBeenCalledOnce()
    expect(vm.query.queryBusy.value).toBe(true)
    const target = await switchScene(vm)
    vm.query.queryHint.value = 'B'
    bbox.resolve(result)
    buffer.resolve({ collection: result })
    await Promise.all([first, second])
    expect(target.set).not.toHaveBeenCalled()
    expect(target.fit).not.toHaveBeenCalled()
    expect(vm.query.queryHint.value).toBe('B')
    expect(vm.query.querySkipped.value).toBe(0)
  })
  it('旧请求失败和 finally 不影响 B 的新查询，新结果仍可绘制并定位', async () => {
    const vm = await workspace()
    const slow = deferred()
    const recent = deferred()
    api.fetchGisSpatialBbox.mockReturnValueOnce(slow.promise).mockReturnValueOnce(recent.promise)
    vm.query.queryLayerId.value = '1'
    const old = vm.query.runQueryBbox()
    const target = await switchScene(vm)
    vm.query.queryLayerId.value = '2'
    const fresh = vm.query.runQueryBbox()
    slow.reject(new Error('A'))
    await old
    expect(vm.query.queryBusy.value).toBe(true)
    expect(vm.query.queryHint.value).toBe('')
    recent.resolve(result)
    await fresh
    expect(vm.query.queryBusy.value).toBe(false)
    expect(vm.query.queryHint.value).toContain('test')
    expect(target.set).toHaveBeenCalledOnce()
    expect(target.fit).toHaveBeenCalledExactlyOnceWith('ov-spatial-query')
    vm.selectedId = '2'
    api.fetchGisAnalyze.mockResolvedValueOnce({ collection: result })
    await vm.query.bufferSelected()
    expect(target.fit).toHaveBeenLastCalledWith('ov-buffer-tmp')
  })
  it('同一场景的新查询未完成时，旧结果也不能绘制或释放 busy', async () => {
    const vm = await workspace()
    const slow = deferred()
    const recent = deferred()
    api.fetchGisSpatialBbox.mockReturnValueOnce(slow.promise).mockReturnValueOnce(recent.promise)
    vm.query.queryLayerId.value = '1'
    const first = vm.query.runQueryBbox()
    const second = vm.query.runQueryBbox()
    slow.resolve(result)
    await first
    expect(vm.runtime.overlays.set).not.toHaveBeenCalled()
    expect(vm.query.queryBusy.value).toBe(true)
    recent.resolve(result)
    await second
    expect(vm.query.queryBusy.value).toBe(false)
    expect(vm.runtime.overlays.set).toHaveBeenCalledOnce()
  })
  it('缓存失活即释放 busy，迟到查询不得更改提示和视区', async () => {
    const vm = await workspace(true)
    const slow = deferred()
    api.fetchGisSpatialBbox.mockReturnValueOnce(slow.promise)
    vm.query.queryLayerId.value = '1'
    const pending = vm.query.runQueryBbox()
    expect(vm.query.queryBusy.value).toBe(true)
    visible.value = false
    await nextTick()
    expect(vm.query.queryBusy.value).toBe(false)
    vm.query.queryHint.value = 'inactive'
    slow.resolve(result)
    await pending
    expect(vm.query.queryHint.value).toBe('inactive')
    expect(vm.runtime.overlays.set).not.toHaveBeenCalled()
    expect(vm.runtime.overlays.fit).not.toHaveBeenCalled()
  })
  it.skipIf(!loadTrack)('热力图的地理数据迟到不能打开 B 的图层或移动视区', async () => {
    const vm = await workspace()
    const slow = deferred()
    const geo = { points: [{ lon: 110, lat: 35 }] }
    api.fetchTrackAppPage.mockResolvedValue({ records: [{ appKey: 'demo' }] })
    api.fetchTrackGeo.mockReturnValueOnce(slow.promise).mockResolvedValueOnce(geo)
    vm.onMoreTool('trackHeat')
    await vi.waitFor(() => expect(api.fetchTrackGeo).toHaveBeenCalledOnce())
    const target = await switchScene(vm)
    slow.resolve(geo)
    await nextTick()
    expect(vm.trackHeatOn).toBe(false)
    expect(target.set).not.toHaveBeenCalled()
    expect(target.fit).not.toHaveBeenCalled()
    vm.onMoreTool('trackHeat')
    await vi.waitFor(() => expect(vm.trackHeatOn).toBe(true))
    expect(target.set).toHaveBeenCalledOnce()
    expect(target.fit).toHaveBeenCalledOnce()
  })
})

describe.skipIf(!loadGis)('GIS 编辑文档', () => {
  it('深链打开后新建并编辑，缓存返回即使携带旧链接也保留身份和历史，允许新导航', async () => {
    route.query = { sceneId: '1', tab: 'map' }
    api.fetchGisSceneDetail.mockResolvedValueOnce(scene('1'))
    const vm = mount<Workspace>(await loadGis(), true)
    await vi.waitFor(() => expect(vm.loadedSceneId).toBe('1'))
    await vm.newScene()
    expect(route.query).toEqual({ tab: 'map' })
    vm.sceneName = 'unsaved'
    drawn.push(point('draft'))
    notifyEdit()
    expect(vm.canUndo).toBe(true)
    visible.value = false
    route.path = '/elsewhere'
    await nextTick()
    route.path = '/gis/workspace'
    route.query = { sceneId: '1', tab: 'map' }
    visible.value = true
    await nextTick()
    await nextTick()
    expect(api.fetchGisSceneDetail).toHaveBeenCalledTimes(1)
    expect(route.query).toEqual({ tab: 'map' })
    expect(vm.sceneName).toBe('unsaved')
    expect(vm.loadedSceneId).toBeUndefined()
    expect(vm.requestedSceneId).toBeUndefined()
    expect(vm.sceneDirty && vm.canSaveScene && vm.canUndo).toBe(true)
    expect(drawn).toEqual([point('draft')])
    vm.onMoreTool('undo')
    expect(drawn).toEqual([])
    vm.onMoreTool('redo')
    expect(drawn).toEqual([point('draft')])
    api.fetchGisSceneDetail.mockResolvedValueOnce(scene('2')).mockResolvedValueOnce(scene('3'))
    route.query = { sceneId: '2', tab: 'map' }
    await vi.waitFor(() => expect(vm.loadedSceneId).toBe('2'))
    await vm.onSelectScene('3')
    await nextTick()
    expect(route.query).toEqual({ sceneId: '3', tab: 'map' })
    expect(api.fetchGisSceneDetail).toHaveBeenCalledTimes(3)
  })

  it('深链初始化在失活后返回时不重新绑定快捷键，激活后仍能完成未消费的导航', async () => {
    const late = deferred()
    route.query = { sceneId: '1' }
    api.fetchGisSceneDetail.mockReturnValueOnce(late.promise).mockResolvedValueOnce(scene('1'))
    const vm = mount<Workspace>(await loadGis(), true)
    await vi.waitFor(() => expect(vm.sceneLoading).toBe(true))
    visible.value = false
    await nextTick()
    const bindings = vi.spyOn(document, 'addEventListener')
    late.resolve(scene('1'))
    await nextTick()
    await nextTick()
    expect(bindings).not.toHaveBeenCalledWith('keydown', vm.onSketchKey)
    expect(vm.loadedSceneId).toBeUndefined()
    visible.value = true
    await vi.waitFor(() => expect(vm.loadedSceneId).toBe('1'))
    expect(bindings).toHaveBeenCalledWith('keydown', vm.onSketchKey)
    expect(api.fetchGisSceneDetail).toHaveBeenCalledTimes(2)
  })

  it('失活后不拦截全局撤销，恢复后一次按键只撤销一个编辑，手势不跨激活周期', async () => {
    const vm = await workspace(true)
    const undo = (metaKey: boolean) => {
      const key = new KeyboardEvent('keydown', {
        key: 'z',
        ctrlKey: !metaKey,
        metaKey,
        cancelable: true,
        bubbles: true
      })
      document.body.dispatchEvent(key)
      return key.defaultPrevented
    }
    drawn.push(point('one'))
    notifyEdit()
    document.querySelector('.gis-map')!.dispatchEvent(new Event('pointerdown', { bubbles: true }))
    drawn.push(point('two'))
    notifyEdit()
    visible.value = false
    await nextTick()
    expect(undo(false)).toBe(false)
    expect(undo(true)).toBe(false)
    expect(drawn.map((p) => p.id)).toEqual(['1', 'one', 'two'])
    expect(vm.canRedo).toBe(false)
    visible.value = true
    await nextTick()
    drawn.push(point('three'))
    notifyEdit()
    expect(undo(true)).toBe(true)
    expect(drawn.map((p) => p.id)).toEqual(['1', 'one', 'two'])
    expect(undo(false)).toBe(true)
    expect(drawn.map((p) => p.id)).toEqual(['1', 'one'])
  })

  it.each([
    ['amap', 'img_label'],
    ['tianditu', 'vec']
  ])('首次三维初始化期间切换至 %s / %s，释放旧候选并按最新底图投影', async (provider, style) => {
    const vm = await workspace()
    const pending = deferred()
    sync3d.mockReturnValueOnce(pending.promise)
    vm.viewMode = '3d'
    const switching = vm.onViewModeChange()
    await vi.waitFor(() => expect(sync3d).toHaveBeenCalledTimes(1))
    expect(vm.loading3d).toBe(true)
    for (const name of ['provider', 'style']) {
      expect(document.querySelector<HTMLInputElement>(`.gis-${name}-select input`)?.disabled).toBe(
        true
      )
    }
    const obsolete = apply3d.mock.calls[0][1]
    vm.baseProvider = provider
    vm.baseStyle = style
    vm.onBasemapChange()
    pending.resolve(undefined)
    await switching
    expect(vm.loading3d).toBe(false)
    expect(vm.viewMode).toBe('3d')
    expect(destroyViewer).toHaveBeenCalledTimes(1)
    expect(apply3d).toHaveBeenCalledTimes(2)
    const [, installed, actualProvider, actualStyle] = apply3d.mock.calls[1]
    expect(installed).not.toBe(obsolete)
    expect([actualProvider, actualStyle]).toEqual([provider, style])
    expect(sync3d.mock.calls.at(-1)?.[1]).toBe(installed)
    expect(sync3d.mock.calls.at(-1)?.[3]).toBe(provider)
    expect(vm.canSaveScene).toBe(true)
  })

  it('真实 OL 草图适配器重投影时保留工作区历史与保存的 WGS84 坐标', async () => {
    // jsdom 不实现 Canvas。仅替代 Heatmap 初始化渐变所需的绘图接口。
    vi.spyOn(HTMLCanvasElement.prototype, 'getContext').mockImplementation(function (
      this: HTMLCanvasElement
    ) {
      return {
        canvas: this,
        createLinearGradient: () => ({ addColorStop: vi.fn() }),
        fillRect: vi.fn()
      } as unknown as CanvasRenderingContext2D
    })
    const { default: OlMap } = await import('ol/Map')
    const { attachOlSketch } =
      await vi.importActual<typeof import('@/gis/olSketch')>('@/gis/olSketch')
    const engine = new OlMap({ controls: [], interactions: [] })
    try {
      realSketch = attachOlSketch(engine)
      const vm = await workspace()
      realSketch.setName('1', 'edited')
      expect(vm.canUndo).toBe(true)
      vm.onMoreTool('undo')
      vm.baseProvider = 'amap'
      vm.onBasemapChange()
      expect(realSketch.exportFeatures('amap')[0].properties.name).toBe('1')
      expect(vm.canRedo).toBe(true)
      vm.onMoreTool('redo')
      const feature = realSketch.exportFeatures('amap')[0]
      expect(feature.properties.name).toBe('edited')
      const [lon, lat] = feature.geometry.coordinates as number[]
      expect(lon).toBeCloseTo(112, 4)
      expect(lat).toBeCloseTo(35, 4)
      await vm.saveScene()
      const [snapshot] = api.fetchSaveGisScene.mock.calls[0]
      const saved = JSON.parse(snapshot.sceneJson).layers[0].features[0]
      expect(saved.properties.name).toBe('edited')
      expect(saved.geometry.coordinates[0]).toBeCloseTo(112, 8)
      expect(saved.geometry.coordinates[1]).toBeCloseTo(35, 8)
    } finally {
      app?.unmount()
      app = undefined
      engine.dispose()
    }
  })

  it('名称为空禁止保存并定位字段，详情失败显示可重试入口', async () => {
    const vm = await workspace()
    vm.sceneName = ' '
    await vm.saveScene()
    await nextTick()
    expect(api.fetchSaveGisScene).not.toHaveBeenCalled()
    expect(document.querySelector('.gis-scene-error')?.textContent).toContain(
      en.pages.gis.sceneNameRequired
    )
    expect(document.activeElement).toBe(document.querySelector('.gis-name-input input'))
    api.fetchGisSceneDetail
      .mockRejectedValueOnce(new Error('500'))
      .mockResolvedValueOnce(scene('2'))
    await vm.onSelectScene('2')
    await nextTick()
    const retry = document.querySelector<HTMLButtonElement>('.gis-scene-error button')
    expect(retry?.textContent).toContain('Retry')
    retry?.click()
    await vi.waitFor(() => expect(vm.loadedSceneId).toBe('2'))
    expect(document.querySelector('.gis-scene-error')).toBeNull()
  })

  it('A→B→A，加载时禁保存且迟到的 B 不得触碰地图', async () => {
    const vm = await workspace()
    const b = deferred()
    api.fetchGisSceneDetail.mockReturnValueOnce(b.promise).mockResolvedValueOnce(scene('1'))
    const pending = vm.onSelectScene('2')
    expect(vm.requestedSceneId).toBe('2')
    expect(vm.loadedSceneId).toBe('1')
    expect(vm.canSaveScene).toBe(false)
    await nextTick()
    expect(
      document.querySelector<HTMLButtonElement>('.gis-hud-tl button[data-gate-action="edit"]')
        ?.disabled
    ).toBe(true)
    await vm.saveScene()
    expect(api.fetchSaveGisScene).not.toHaveBeenCalled()
    await vm.onSelectScene('1')
    const calls = importFeatures.mock.calls.length
    b.resolve(scene('2'))
    await pending
    expect(importFeatures).toHaveBeenCalledTimes(calls)
    expect(vm.sceneName).toBe('scene-1')
    expect(drawn[0].id).toBe('1')
    await vm.saveScene()
    expect(api.fetchSaveGisScene).toHaveBeenCalledWith(
      expect.objectContaining({ id: '1', name: 'scene-1' })
    )
  })

  it('图层失败保留原编辑和历史，场景错号与损坏数据拒绝应用', async () => {
    const vm = await workspace()
    drawn.push(point('draft'))
    notifyEdit()
    vm.sceneName = 'draft'
    const layer = deferred()
    api.fetchGisLayerDetail.mockReturnValueOnce(layer.promise)
    api.fetchGisSceneDetail
      .mockResolvedValueOnce(scene('2', { overlayLayers: [{ layerId: 3 }] }))
      .mockResolvedValueOnce(scene('3'))
      .mockResolvedValueOnce({ id: '2', name: 'bad', sceneJson: '{' })
    const opening = vm.onSelectScene('2')
    await nextTick()
    expect(vm.canSaveScene).toBe(false)
    layer.reject(new Error('offline'))
    await opening
    expect(vm.sceneError).toBe(true)
    await vm.onSelectScene('2')
    await vm.onSelectScene('2')
    expect(vm.requestedSceneId).toBe('1')
    expect(vm.sceneName).toBe('draft')
    expect(vm.canUndo).toBe(true)
    expect(drawn.map((p) => p.id)).toEqual(['1', 'draft'])
    expect(vm.canSaveScene).toBe(true)
  })

  it('地图应用失败后还原草图和保存身份', async () => {
    const vm = await workspace()
    api.fetchGisSceneDetail.mockResolvedValueOnce(scene('2'))
    importFeatures.mockImplementationOnce(() => {
      drawn = []
      throw new Error('render')
    })
    expect(await vm.onSelectScene('2')).toBe(false)
    expect(vm.sceneError).toBe(true)
    expect(drawn.map((row) => row.id)).toEqual(['1'])
    await vm.saveScene()
    const [snapshot] = api.fetchSaveGisScene.mock.calls[0]
    expect(snapshot.id).toBe('1')
    expect(JSON.parse(snapshot.sceneJson).layers[0].features[0].id).toBe('1')
  })

  it('保存过程中新增的编辑仍是未保存状态，重复提交被拦截', async () => {
    const vm = await workspace()
    const saved = deferred()
    api.fetchSaveGisScene.mockReturnValueOnce(saved.promise)
    vm.sceneName = 'first'
    const pending = vm.saveScene()
    vm.sceneName = 'second'
    await vm.saveScene()
    saved.resolve({ id: '1' })
    await pending
    expect(api.fetchSaveGisScene).toHaveBeenCalledTimes(1)
    expect(vm.sceneDirty).toBe(true)
    await vm.saveScene()
    expect(vm.sceneDirty).toBe(false)
  })

  it('路由打开场景等待图层时手动新建，迟到图层不得改写新文档', async () => {
    const vm = await workspace()
    const layer = deferred()
    api.fetchGisLayerDetail.mockReturnValueOnce(layer.promise)
    api.fetchGisSceneDetail.mockResolvedValueOnce(scene('2', { overlayLayers: [{ layerId: '3' }] }))
    route.query = { sceneId: '2' }
    await vi.waitFor(() => expect(api.fetchGisLayerDetail).toHaveBeenCalled())
    await vm.newScene()
    layer.resolve({ id: 3, kind: 'vector' })
    await nextTick()
    await nextTick()
    expect(vm.loadedSceneId).toBeUndefined()
    expect(vm.sceneName).toBe('')
    expect(drawn).toEqual([])
  })

  it('保存使用冻结文档，保存期间换场景不被旧响应改回', async () => {
    const vm = await workspace()
    const saving = deferred()
    api.fetchSaveGisScene.mockReturnValueOnce(saving.promise)
    const pending = vm.saveScene()
    const [snapshot] = api.fetchSaveGisScene.mock.calls[0]
    expect(Object.isFrozen(snapshot)).toBe(true)
    expect(snapshot.id).toBe('1')
    expect(JSON.parse(snapshot.sceneJson).layers[0].features[0].id).toBe('1')
    api.fetchGisSceneDetail.mockResolvedValueOnce(scene('2'))
    await vm.onSelectScene('2')
    saving.resolve({ id: '1' })
    await pending
    expect(vm.loadedSceneId).toBe('2')
    expect(vm.requestedSceneId).toBe('2')
    expect(vm.sceneName).toBe('scene-2')
  })

  it('底图样式、供应商和二维三维切换均保留撤销与重做，换文档清空', async () => {
    const vm = await workspace()
    drawn.push(point('draft'))
    notifyEdit()
    drawn.push(point('more'))
    notifyEdit()
    vm.onMoreTool('undo')
    expect(vm.canRedo).toBe(true)
    importFeatures.mockClear()
    vm.baseStyle = 'vec'
    vm.onBasemapChange()
    expect(importFeatures).not.toHaveBeenCalled()
    vm.baseProvider = 'amap'
    vm.onBasemapChange()
    vm.viewMode = '3d'
    await vm.onViewModeChange()
    expect(vm.viewMode).toBe('3d')
    vm.viewMode = '2d'
    await vm.onViewModeChange()
    expect(importFeatures).toHaveBeenCalledTimes(1)
    expect(vm.canUndo && vm.canRedo).toBe(true)
    vm.onMoreTool('redo')
    expect(drawn.map((p) => p.id)).toEqual(['1', 'draft', 'more'])
    vm.onMoreTool('undo')
    vm.onMoreTool('undo')
    expect(drawn.map((p) => p.id)).toEqual(['1'])
    await vm.newScene()
    expect(vm.canUndo || vm.canRedo).toBe(false)
  })

  it('三维准备结束前再次切换，释放过时的候选地图且不导入旧草图', async () => {
    const vm = await workspace()
    const pending3d = deferred()
    sync3d.mockReturnValueOnce(pending3d.promise)
    api.fetchGisSceneDetail
      .mockResolvedValueOnce(scene('2', { viewMode: '3d' }))
      .mockResolvedValueOnce(scene('3'))
    const pending = vm.onSelectScene('2')
    await vi.waitFor(() => expect(sync3d).toHaveBeenCalled())
    expect(vm.canSaveScene).toBe(false)
    expect(drawn[0].id).toBe('1')
    await vm.onSelectScene('3')
    pending3d.resolve(undefined)
    await pending
    expect(destroyViewer).toHaveBeenCalledTimes(1)
    expect(vm.loadedSceneId).toBe('3')
    expect(drawn[0].id).toBe('3')
  })
})
