import { useI18n } from 'vue-i18n'
import { nextLayerVisibility, type LayerSolo } from '@/gis/layerVisibility'
import { ref, watch } from 'vue'
import { ElMessage } from 'element-plus'
import type Map from 'ol/Map'
import {
  fetchGisLayerList,
  fetchGisLayerDetail,
  fetchGisSpatialStatus,
  gisMvtUrlTemplate,
  type GisLayerRow,
  type GisId
} from '../../../api'
import {
  attachOlOverlays,
  collectionToSketch,
  parseRasterSpec,
  type OlOverlayHandle,
  type OverlayEntry
} from '@/gis/olOverlay'
import type { GisOverlayRef, GisProviderCode, GisSketchFeature, OverlayKind } from '@/gis/types'
import { normalizeTilesetOptions } from '@/gis/tilesetOptions'
import { parseTilesetSpec } from '@/gis/raster'
import type { TilesetRow, PreparedOverlays, WorkspaceMap } from './useWorkspaceMap'
import type { useCesiumViewer } from './useCesiumViewer'

export function useWorkspaceLayers(
  workspace: WorkspaceMap,
  viewer: Pick<ReturnType<typeof useCesiumViewer>, 'refreshCesiumSketch' | 'syncCesiumTilesets'>,
  onViewModeChange: () => Promise<void>
) {
  const { t } = useI18n()

  const {
    runtime,
    lifetime,
    baseProvider,
    sceneLoading,
    viewMode,
    overlayRows,
    tilesetRows,
    pick3d,
    trackHeatOn,
    clusterOn,
    sideTab,
    currentOverlayRefs
  } = workspace
  const { refreshCesiumSketch, syncCesiumTilesets } = viewer
  const TRACK_HEAT_ID = 'track-heat'
  const catalogLayers = ref<GisLayerRow[]>([])
  /** 要素超过这个数就改走矢量瓦片：再往上整层 GeoJSON 的解析与渲染会明显掉帧 */
  const TILE_THRESHOLD = 2000
  const spatial = ref({ postgis: false, mvt: false, limitMax: 5000 })
  /**
   * 高德 / 百度底图要逐点纠偏才对得上，而矢量瓦片是后端裁好的 WGS84 坐标没法逐点动，
   * 所以这两家底图下即便图层很大也只能回落整层渲染。
   */
  const tileFriendlyProvider = (provider: GisProviderCode) =>
    provider !== 'amap' && provider !== 'baidu'
  const soloId = ref<string>()
  let solo: LayerSolo | undefined
  const syncOverlayRows = (): void => {
    const rows = runtime.overlays?.list() ?? []
    if (solo) {
      const active = solo.id
      const before = new globalThis.Map(solo.before)
      const keepSolo = rows.some((row) => row.id === active)
      for (const row of rows) {
        if (!before.has(row.id)) before.set(row.id, row.visible)
        const visible = keepSolo ? row.id === active : (before.get(row.id) ?? row.visible)
        if (row.visible !== visible) runtime.overlays?.setVisible(row.id, visible)
        row.visible = visible
      }
      solo = keepSolo ? { id: active, before } : undefined
      soloId.value = solo?.id
    }
    overlayRows.value = rows
  }

  function changeVisibility(action: Parameters<typeof nextLayerVisibility>[1]) {
    const next = nextLayerVisibility(overlayRows.value, action, solo)
    solo = next.solo
    soloId.value = solo?.id
    for (const row of overlayRows.value) {
      const visible = next.visibility.get(row.id)
      if (visible === undefined || row.visible === visible) continue
      runtime.overlays?.setVisible(row.id, visible)
      row.visible = visible
    }
    void refreshCesiumSketch()
  }

  const toggleSolo = (id: string) => changeVisibility({ solo: id })
  const setAllVisible = (visible: boolean) => changeVisibility({ all: visible })
  const setOverlayVisible = (id: string, visible: boolean) => changeVisibility({ id, visible })

  const setOverlayOpacity = (id: string, raw: number | number[]): void => {
    const pct = Number(Array.isArray(raw) ? raw[0] : raw)
    if (!Number.isFinite(pct)) {
      return
    }
    runtime.overlays?.setOpacity(id, pct / 100)
    const row = overlayRows.value.find((item) => item.id === id)
    if (row) {
      row.opacity = Math.min(1, Math.max(0, pct / 100))
    }
  }

  /**
   * 定位到图层。瓦片图层前端手里没有要素，OpenLayers 算不出范围，
   * 改用图层入库时算好的 bbox。
   */
  const fitOverlay = (row: OverlayEntry): void => {
    if (!row.tiled) {
      runtime.overlays?.fit(row.id)
      return
    }
    const meta = (Array.isArray(catalogLayers.value) ? catalogLayers.value : []).find(
      (l) => String(l.id) === String(row.layerId)
    )
    let box: number[] | undefined
    try {
      const parsed = meta?.bbox ? JSON.parse(meta.bbox) : undefined
      if (Array.isArray(parsed) && parsed.length === 4) {
        box = parsed.map(Number)
      }
    } catch {
      box = undefined
    }
    if (!box || box.some((n) => !Number.isFinite(n))) {
      return
    }
    if (runtime.olMap && runtime.olApi) {
      runtime.olApi.fitOlLonLatExtent(
        runtime.olMap,
        baseProvider.value,
        box[0],
        box[1],
        box[2],
        box[3]
      )
    }
  }

  /** 是否改用矢量瓦片渲染：能力在、底图不纠偏、要素够多、且是矢量图层 */
  const shouldTile = (meta: GisLayerRow | undefined, provider = baseProvider.value): boolean =>
    Boolean(
      spatial.value.mvt &&
      tileFriendlyProvider(provider) &&
      meta &&
      meta.kind === 'vector' &&
      (meta.featureCount ?? 0) >= TILE_THRESHOLD
    )
  // 先准备绘制指令。所有异步读取完成之前不触碰当前地图、图层和切片。
  const prepareOverlays = async (
    refs: GisOverlayRef[],
    provider: GisProviderCode,
    current: () => boolean
  ): Promise<PreparedOverlays | undefined> => {
    const paint: Array<(target: OlOverlayHandle) => void> = []
    const tilesets: TilesetRow[] = []
    const vectors: GisSketchFeature[] = []
    for (const item of refs) {
      if (!current()) return
      const { layerId, visible, color, opacity } = item
      if (layerId == null || layerId === '') continue
      const id = `ov-${layerId}`
      const meta = catalogLayers.value.find((l) => String(l.id) === String(layerId))
      if (shouldTile(meta, provider)) {
        const url = gisMvtUrlTemplate(layerId, meta?.updateTime)
        paint.push((target) =>
          target.setTiles(id, url, {
            layerId,
            name: item.name || meta?.name || '',
            count: meta?.featureCount ?? 0,
            visible,
            color,
            opacity
          })
        )
        continue
      }
      const row = await fetchGisLayerDetail(layerId)
      if (!current()) return
      if (row.id != null && String(row.id) !== String(layerId)) throw new Error('Layer mismatch')
      const parsed: unknown = row.dataJson ? JSON.parse(row.dataJson) : {}
      const name = item.name || row.name
      if (row.kind === '3dtiles') {
        const spec = parseTilesetSpec(parsed)
        if (!spec) throw new Error('Invalid tileset')
        tilesets.push({
          id: `ts-${layerId}`,
          layerId,
          name,
          visible,
          spec,
          ...normalizeTilesetOptions(item, spec.heightOffset)
        })
      } else if (row.kind === 'xyz' || row.kind === 'wms') {
        const raster = parseRasterSpec(parsed)
        if (!raster) throw new Error('Invalid raster')
        const kind = row.kind
        paint.push((target) =>
          target.setRaster(id, raster, { layerId, name, kind, visible, opacity })
        )
      } else {
        const features = collectionToSketch(parsed)
        const kind = overlayKindOf(item.kind, row.kind)
        if (visible) vectors.push(...features)
        paint.push((target) =>
          target.set(id, features, provider, { layerId, name, kind, visible, color, opacity })
        )
      }
    }
    return { paint, tilesets, vectors }
  }

  const createOverlays = (layers: PreparedOverlays, map: Map): OlOverlayHandle => {
    const target = attachOlOverlays(map)
    try {
      for (const draw of layers.paint) draw(target)
      target.setCluster(clusterOn.value)
      return target
    } catch (error) {
      target.destroy()
      throw error
    }
  }

  const replaceOverlays = (
    target: OlOverlayHandle,
    layers: PreparedOverlays,
    preserveSolo = false
  ) => {
    if (!preserveSolo) {
      solo = undefined
      soloId.value = undefined
    }
    runtime.overlays?.destroy()
    runtime.overlays = target
    tilesetRows.value = layers.tilesets
    pick3d.value = undefined
    trackHeatOn.value = false
    syncOverlayRows()
  }

  let overlayGeneration = 0

  const applyOverlays = async (refs: GisOverlayRef[]): Promise<boolean> => {
    const seq = ++overlayGeneration
    const generation = runtime.loadGeneration
    const current = () =>
      lifetime.alive() &&
      runtime.workspaceActive &&
      generation === runtime.loadGeneration &&
      seq === overlayGeneration &&
      !sceneLoading.value
    try {
      const layers = await prepareOverlays(refs, baseProvider.value, current)
      if (!current() || !layers || !runtime.olMap) return false
      replaceOverlays(createOverlays(layers, runtime.olMap), layers, true)
      void refreshCesiumSketch()
      void syncCesiumTilesets()
      return true
    } catch {
      if (current()) ElMessage.error(t('common.session.loadFailed'))
      return false
    }
  }

  const addOverlay = async (row: GisLayerRow): Promise<void> => {
    if (row.id == null || row.id === '') {
      return
    }
    if (row.kind === '3dtiles') {
      await addTilesetLayer(row)
      return
    }
    const already = overlayRows.value.some((o) => String(o.layerId) === String(row.id))
    if (already) {
      runtime.overlays?.fit(`ov-${row.id}`)
      return
    }
    if (solo) toggleSolo(solo.id)
    const applied = await applyOverlays([
      ...currentOverlayRefs(),
      {
        id: `ov-${row.id}`,
        layerId: row.id,
        name: row.name,
        kind: overlayKindOf(row.kind),
        visible: true
      }
    ])
    if (applied) runtime.overlays?.fit(`ov-${row.id}`)
  }

  const dropOverlay = (id: string): void => {
    cancelOverlayLoad()
    if (id === solo?.id) toggleSolo(id)
    if (id === TRACK_HEAT_ID) {
      trackHeatOn.value = false
    }
    runtime.overlays?.remove(id)
    syncOverlayRows()
    void refreshCesiumSketch()
  }

  /** 把图层 dataJson 解析成三维切片行；同一图层重复加只更新可见性 */
  const registerTileset = (
    layerId: string | number,
    name: string,
    spec: NonNullable<ReturnType<typeof parseTilesetSpec>>,
    visible: boolean
  ): void => {
    const id = `ts-${layerId}`
    const exist = tilesetRows.value.find((row) => row.id === id)
    if (exist) {
      exist.visible = visible
      exist.spec = spec
      return
    }
    tilesetRows.value.push({ id, layerId, name, visible, spec, ...normalizeTilesetOptions(spec) })
  }

  const tilesetRequests = new globalThis.Map<GisId, symbol>()
  const addTilesetLayer = async (row: GisLayerRow): Promise<void> => {
    const { id } = row
    if (id == null || id === '' || sceneLoading.value) return
    const generation = runtime.loadGeneration
    const request = Symbol()
    tilesetRequests.set(id, request)
    const current = () =>
      lifetime.alive() &&
      runtime.workspaceActive &&
      generation === runtime.loadGeneration &&
      !sceneLoading.value &&
      tilesetRequests.get(id) === request
    try {
      const detail = await fetchGisLayerDetail(id)
      if (!current()) return
      if (detail.id != null && String(detail.id) !== String(id)) throw new Error('Layer mismatch')
      const spec = parseTilesetSpec(JSON.parse(detail.dataJson || '{}'))
      if (!spec) throw new Error('Invalid tileset')
      registerTileset(id, row.name, spec, true)
      if (viewMode.value !== '3d') {
        viewMode.value = '3d'
        await onViewModeChange()
      }
      if (!current()) return
      sideTab.value = 'scene3d'
      await syncCesiumTilesets()
    } catch {
      if (current()) ElMessage.error(t('pages.gis.tilesetFailed', { name: row.name }))
    } finally {
      if (tilesetRequests.get(id) === request) tilesetRequests.delete(id)
    }
  }

  let catalogSeq = 0
  watch(
    () => runtime.workspaceActive,
    (active) => {
      if (!active) {
        catalogSeq++
        tilesetRequests.clear()
      }
    },
    { flush: 'sync' }
  )

  const loadCatalog = async (): Promise<void> => {
    if (!lifetime.alive() || !runtime.workspaceActive) return
    const seq = ++catalogSeq
    const current = () => lifetime.alive() && runtime.workspaceActive && seq === catalogSeq
    try {
      const list = await fetchGisLayerList()
      if (!current()) return
      catalogLayers.value = Array.isArray(list) ? list : []
    } catch {
      if (current()) ElMessage.error(t('common.session.loadFailed'))
      return
    }
    const fallback = { postgis: false, mvt: false, limitMax: 5000 }
    try {
      const st = await fetchGisSpatialStatus()
      if (current()) spatial.value = st ?? fallback
    } catch {
      if (current()) spatial.value = fallback
    }
  }

  const overlayKindOf = (kind?: string, fallback?: string): OverlayKind => {
    const raw = kind || fallback
    if (raw === 'heatmap' || raw === 'xyz' || raw === 'wms' || raw === '3dtiles') {
      return raw
    }
    return 'vector'
  }

  const overlayKindText = (kind: OverlayKind): string => {
    if (kind === 'heatmap') {
      return t('pages.gis.heatmap')
    }
    if (kind === 'xyz') {
      return t('pages.gis.kindXyz')
    }
    if (kind === 'wms') {
      return t('pages.gis.kindWms')
    }
    if (kind === '3dtiles') {
      return t('pages.gis.kind3dtiles')
    }
    return t('pages.gis.kindVector')
  }

  function cancelOverlayLoad() {
    ++overlayGeneration
  }

  return {
    catalogLayers,
    spatial,
    loadCatalog,
    syncOverlayRows,
    prepareOverlays,
    createOverlays,
    replaceOverlays,
    applyOverlays,
    cancelOverlayLoad,
    addOverlay,
    dropOverlay,
    setOverlayVisible,
    setAllVisible,
    toggleSolo,
    soloId,
    setOverlayOpacity,
    fitOverlay,
    overlayKindOf,
    overlayKindText,
    TRACK_HEAT_ID
  }
}
