import { computed, ref, shallowReactive, shallowRef, watch } from 'vue'
import type Map from 'ol/Map'
import type { GisProviderStatus, GisId } from '../../../api'
import { useMapLifetime } from '@/gis/mapLifetime'
import { getGisThemePalette, subscribeGisThemeChange } from '@/gis/gisThemeColors'
import { basemapStateOf } from '@/gis/basemapState'
import type { OlOverlayHandle, OverlayEntry } from '@/gis/olOverlay'
import type { SketchDraft } from '@/gis/sketchMeasure'
import type { OlSketchHandle } from '@/gis/olSketch'
import type { OlOverviewHandle } from '@/gis/olOverview'
import type { CesiumMod, CesiumViewer, TilesetPick } from '@/gis/cesiumMap'
import { normalizeTilesetOptions, type TilesetOptions } from '@/gis/tilesetOptions'
import type { TilesetSpec } from '@/gis/raster'
import {
  DEFAULT_SCENE,
  layersWithSketch,
  type GisDrawTool,
  type GisOverlayRef,
  type OverlayKind,
  type GisProviderCode,
  type GisSceneSpec,
  type GisSketchFeature,
  type GisStyleCode,
  type GisViewMode
} from '@/gis/types'

export interface TilesetRow extends Partial<TilesetOptions> {
  id: string
  layerId: string | number
  name: string
  visible: boolean
  spec: TilesetSpec
}

export interface PreparedOverlays {
  paint: Array<(target: OlOverlayHandle) => void>
  tilesets: TilesetRow[]
  vectors: GisSketchFeature[]
}

// 引擎对象不交给 Vue 深层代理。异步操作要在回调内重新核对当前实例和加载代次。
interface MapRuntime {
  workspaceActive: boolean
  loadGeneration: number
  olApi?: typeof import('@/gis/olMap')
  olMap?: Map
  sketch?: OlSketchHandle
  overlays?: OlOverlayHandle
  overview?: OlOverviewHandle
  cesiumMod?: CesiumMod
  cesiumViewer?: CesiumViewer
  cesiumSketch?: InstanceType<CesiumMod['DataSource']>
  cesiumApi?: typeof import('@/gis/cesiumMap')
}

export function useWorkspaceMap() {
  // 只观察场景代次、容器等引用变化，引擎对象本身保持原始身份。
  const runtime = shallowReactive<MapRuntime>({ workspaceActive: true, loadGeneration: 0 })
  const palette = shallowRef(getGisThemePalette())
  const lifetime = useMapLifetime()
  watch(
    () => runtime.workspaceActive,
    (active, _, onCleanup) => {
      if (!active) return
      palette.value = getGisThemePalette()
      onCleanup(
        subscribeGisThemeChange((next) => {
          palette.value = next
        })
      )
    },
    { immediate: true, flush: 'sync' }
  )
  const sideTab = ref('overlay')
  const panelOpen = ref(false)
  const mobileToolsOpen = ref(false)
  const status = ref({
    enabled: true,
    providers: [] as GisProviderStatus[],
    terrainUrl: '',
    tilesets: [] as string[]
  })

  const tilesetRows = ref<TilesetRow[]>([])
  const terrainOn = ref(false)
  const extrudeOn = ref(false)
  const pick3d = ref<TilesetPick | undefined>()
  /** 地形要有服务地址才能开，否则开关置灰而不是点了没反应 */
  const terrainReady = computed(() => Boolean(status.value.terrainUrl))
  const sceneLoading = ref(false)
  // 只有地图及图层已安装的文档拥有保存身份。加载中的选择只驱动选择框。
  const sceneDocument = ref({
    id: undefined as GisId | undefined,
    name: '',
    revision: 0,
    savedRevision: 0
  })

  const viewMode = ref<GisViewMode>('2d')
  const baseProvider = ref<GisProviderCode>('tianditu')
  const lastProvider = ref<GisProviderCode>('tianditu')
  const baseStyle = ref<GisStyleCode>('img_label')
  const mapReady = ref(false)
  const loading3d = ref(false)
  const tool = ref<GisDrawTool>('pan')
  const sketchDraft = shallowRef<SketchDraft>()
  const featureRows = shallowRef<GisSketchFeature[]>([])
  const selectedId = ref<string | undefined>()
  const heatmapOn = ref(false)
  const trackHeatOn = ref(false)
  const clusterOn = ref(false)
  const overviewOn = ref(false)
  const overlayRows = ref<OverlayEntry[]>([])
  watch(
    [heatmapOn, terrainOn, extrudeOn, overlayRows, tilesetRows],
    () => {
      sceneDocument.value.revision++
    },
    { deep: true, flush: 'sync' }
  )
  const placeText = ref('')
  const olHost = ref<HTMLElement>()
  const cesiumHost = ref<HTMLElement>()
  const readyProviders = computed(() =>
    status.value.providers.filter((p) => p.configured && p.enabled)
  )
  const hasReadyProvider = computed(() => readyProviders.value.length > 0)
  const statusLoaded = ref(false)
  const statusLoading = ref(false)
  const statusError = ref<unknown>(null)
  /** 底图可用性以后端 status 为准；取不到状态时是 error，不当成未配置 */
  const basemapState = computed(() => {
    if (statusError.value) return 'error'
    if (!statusLoaded.value) return 'loading'
    return basemapStateOf(status.value)
  })

  const selectedFeat = computed(() => featureRows.value.find((f) => f.id === selectedId.value))
  watch(selectedFeat, (feat) => {
    if (feat) {
      sideTab.value = 'inspect'
      panelOpen.value = true
    }
  })

  // 查询、缓冲区与热力图各自只接收最近一次响应，共享场景和图层容器边界。
  function createOverlayRequest() {
    let latest = 0
    return () => {
      const target = runtime.overlays
      if (!target || !lifetime.alive() || !runtime.workspaceActive || sceneLoading.value) return
      const generation = runtime.loadGeneration
      const seq = ++latest
      const current = () =>
        seq === latest &&
        lifetime.alive() &&
        runtime.workspaceActive &&
        !sceneLoading.value &&
        generation === runtime.loadGeneration &&
        runtime.overlays === target
      return { target, current }
    }
  }

  /** 当前全部叠加引用：二维图层 + 三维切片。重排图层时必须带全，否则会丢层 */
  const currentOverlayRefs = (): GisOverlayRef[] => [
    ...(runtime.overlays?.list().map((row) => ({
      id: row.id,
      layerId: row.layerId,
      name: row.name,
      kind: row.kind,
      visible: row.visible,
      color: row.themeToken ? undefined : row.color,
      opacity: row.opacity
    })) ?? []),
    ...tilesetRows.value.map((row) => ({
      id: row.id,
      layerId: row.layerId,
      name: row.name,
      kind: '3dtiles' as OverlayKind,
      visible: row.visible,
      ...normalizeTilesetOptions(row, row.spec.heightOffset)
    }))
  ]

  const captureSpec = (): GisSceneSpec => {
    const spec: GisSceneSpec = {
      viewMode: viewMode.value,
      baseMap: { provider: baseProvider.value, style: baseStyle.value },
      view2d: { ...DEFAULT_SCENE.view2d },
      view3d: { ...DEFAULT_SCENE.view3d },
      layers: layersWithSketch(featureRows.value),
      overlayLayers: currentOverlayRefs(),
      heatmap: heatmapOn.value,
      terrain: terrainOn.value,
      extrude: extrudeOn.value
    }
    if (runtime.olMap && runtime.olApi) {
      spec.view2d = runtime.olApi.readOlView(runtime.olMap, baseProvider.value)
    }
    if (runtime.cesiumMod && runtime.cesiumViewer && runtime.cesiumApi) {
      spec.view3d = runtime.cesiumApi.readCesiumView(
        runtime.cesiumMod,
        runtime.cesiumViewer,
        baseProvider.value
      )
    }
    return spec
  }

  return {
    runtime,
    createOverlayRequest,
    lifetime,
    palette,
    olHost,
    cesiumHost,
    mapReady,
    loading3d,
    baseProvider,
    baseStyle,
    lastProvider,
    viewMode,
    status,
    statusLoaded,
    statusLoading,
    statusError,
    readyProviders,
    hasReadyProvider,
    basemapState,
    sceneDocument,
    sceneLoading,
    captureSpec,
    currentOverlayRefs,
    tool,
    featureRows,
    sketchDraft,
    selectedId,
    selectedFeat,
    overlayRows,
    tilesetRows,
    terrainOn,
    extrudeOn,
    terrainReady,
    pick3d,
    heatmapOn,
    trackHeatOn,
    clusterOn,
    overviewOn,
    placeText,
    sideTab,
    panelOpen,
    mobileToolsOpen
  }
}

export type WorkspaceMap = ReturnType<typeof useWorkspaceMap>
