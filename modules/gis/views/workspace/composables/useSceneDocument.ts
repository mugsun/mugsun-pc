import type { WorkspaceMap } from './useWorkspaceMap'
import { useI18n } from 'vue-i18n'
import { computed, nextTick, onBeforeUnmount, ref, watch } from 'vue'
import { useRoute, useRouter } from 'vue-router'
import { ElMessageBox } from 'element-plus'
import {
  fetchGisScenePage,
  fetchGisSceneDetail,
  fetchSaveGisScene,
  fetchRemoveGisScene,
  fetchGisLayerDetail,
  type GisScene,
  type GisId
} from '../../../api'
import {
  parseSceneJson,
  sketchFeaturesFromLayers,
  type GisSceneSpec,
  type GisSketchFeature
} from '@/gis/types'
import { rememberedOrFirst } from '@/gis/preferProvider'
import type { useCesiumViewer } from './useCesiumViewer'
import type { useSketchHistory } from './useSketchHistory'
import type { useWorkspaceLayers } from './useWorkspaceLayers'

export function useSceneDocument(
  workspace: WorkspaceMap,
  history: Pick<
    ReturnType<typeof useSketchHistory>,
    'renderSketch' | 'endGesture' | 'resetHistory'
  >,
  viewer: Pick<
    ReturnType<typeof useCesiumViewer>,
    'prepareViewer' | 'installViewer' | 'cancelPendingViewer'
  >,
  overlays: Pick<
    ReturnType<typeof useWorkspaceLayers>,
    'prepareOverlays' | 'createOverlays' | 'replaceOverlays' | 'addOverlay' | 'cancelOverlayLoad'
  >,
  onWorkspacePage: () => boolean
) {
  const { t } = useI18n()

  const {
    runtime,
    lifetime,
    sceneDocument,
    sceneLoading,
    loading3d,
    mapReady,
    baseProvider,
    lastProvider,
    baseStyle,
    status,
    viewMode,
    selectedId,
    featureRows,
    captureSpec,
    heatmapOn,
    terrainOn,
    terrainReady,
    extrudeOn,
    tool
  } = workspace
  const { renderSketch, endGesture, resetHistory } = history
  const { prepareViewer, installViewer, cancelPendingViewer } = viewer
  const { prepareOverlays, createOverlays, replaceOverlays, addOverlay, cancelOverlayLoad } =
    overlays
  const router = useRouter()
  const route = useRoute()
  const scenes = ref<GisScene[]>([])
  const requestedSceneId = ref<GisId>()
  const sceneError = ref(false)
  const failedSceneId = ref<GisId>()
  const failedAtRevision = ref<number>()
  const nameRequired = ref(false)
  const loadedSceneId = computed(() => sceneDocument.value.id)
  const sceneDirty = computed(
    () => sceneDocument.value.revision !== sceneDocument.value.savedRevision
  )
  const sceneName = computed({
    get: () => sceneDocument.value.name,
    set: (name: string) => {
      if (sceneDocument.value.name !== name) {
        sceneDocument.value.name = name
        sceneDocument.value.revision++
      }
    }
  })

  const saving = ref(false)
  const canSaveScene = computed(
    () =>
      mapReady.value &&
      !saving.value &&
      !sceneLoading.value &&
      !loading3d.value &&
      requestedSceneId.value === loadedSceneId.value
  )
  const sceneNameRef = ref<{ focus?: () => void } | null>(null)
  let sceneListSeq = 0

  const loadScenes = async (): Promise<void> => {
    if (!lifetime.alive() || !runtime.workspaceActive) return
    const seq = ++sceneListSeq
    const page = await fetchGisScenePage({ pageNum: 1, pageSize: 50 })
    if (seq === sceneListSeq && lifetime.alive() && runtime.workspaceActive)
      scenes.value = Array.isArray(page?.records) ? page.records : []
  }

  const cancelSceneLoad = () => {
    ++runtime.loadGeneration

    cancelPendingViewer()
    cancelOverlayLoad()
    ++routeQuerySeq
    if (loading3d.value && !runtime.cesiumViewer) viewMode.value = '2d'
    loading3d.value = false
    sceneLoading.value = false
    sceneError.value = false
    requestedSceneId.value = loadedSceneId.value
  }

  // 详情、图层、三维资源均就绪后才在同一个同步步骤切换编辑文档。

  const openScene = async (id?: GisId): Promise<boolean> => {
    cancelSceneLoad()
    const generation = runtime.loadGeneration
    const current = () => lifetime.alive() && generation === runtime.loadGeneration
    requestedSceneId.value = id
    sceneLoading.value = true
    nameRequired.value = false
    let projection: Awaited<ReturnType<typeof prepareViewer>>
    try {
      const row = id == null ? undefined : await fetchGisSceneDetail(id)
      if (!current()) return false
      if (id != null && (!row || (row.id != null && String(row.id) !== String(id)))) {
        throw new Error('Scene mismatch')
      }
      // parseSceneJson 对损坏的 JSON 有默认回退。编辑已有场景时不能把它当成空白文档。
      if (row?.sceneJson) {
        const data: unknown = JSON.parse(row.sceneJson)
        if (!data || typeof data !== 'object' || Array.isArray(data))
          throw new Error('Invalid scene')
      }
      const spec = parseSceneJson(row?.sceneJson)
      if (!row) spec.baseMap.provider = rememberedOrFirst(status.value.providers)
      const features = sketchFeaturesFromLayers(spec.layers)
      const layers = await prepareOverlays(spec.overlayLayers ?? [], spec.baseMap.provider, current)
      if (!current() || !layers) return false
      if (spec.viewMode === '3d') {
        projection = await prepareViewer(spec, features, layers, current)
        if (!current() || !projection) return false
      }
      if (!runtime.olApi || !runtime.olMap || !runtime.sketch) throw new Error('Map unavailable')
      const map = runtime.olMap
      const engine = runtime.olApi
      const editor = runtime.sketch
      const previous = captureSpec()
      const previousFeatures = featureRows.value
      const selection = selectedId.value
      const target = createOverlays(layers, runtime.olMap)
      const draw = (source: GisSceneSpec, rows: GisSketchFeature[], selected?: string) => {
        baseProvider.value = lastProvider.value = source.baseMap.provider
        baseStyle.value = source.baseMap.style
        engine.applyOlBasemap(map, baseProvider.value, baseStyle.value)
        engine.setOlView(map, source.view2d, baseProvider.value)
        renderSketch(rows, selected)
        editor.setHeatmap(source.heatmap === true)
        map.updateSize()
      }
      try {
        draw(spec, features)
      } catch (error) {
        target.destroy()
        draw(previous, previousFeatures, selection)
        throw error
      }
      replaceOverlays(target, layers)
      installViewer(projection)
      projection = undefined
      viewMode.value = spec.viewMode
      heatmapOn.value = spec.heatmap === true
      terrainOn.value = spec.terrain === true && terrainReady.value
      extrudeOn.value = spec.extrude === true
      tool.value = 'pan'
      runtime.sketch.abort()
      endGesture()
      resetHistory()
      const loadedId = row?.id ?? id
      sceneDocument.value = { id: loadedId, name: row?.name ?? '', revision: 0, savedRevision: 0 }
      requestedSceneId.value = loadedId
      syncSceneQuery(loadedId)
      void nextTick(() => {
        if (!current()) return
        runtime.olMap?.updateSize()
        runtime.cesiumViewer?.resize()
      })
      return true
    } catch {
      if (current()) {
        requestedSceneId.value = loadedSceneId.value
        sceneError.value = true
        failedSceneId.value = id
        failedAtRevision.value = sceneDocument.value.revision
      }
      return false
    } finally {
      projection?.dispose()
      if (current()) sceneLoading.value = false
    }
  }

  const onSelectScene = (id?: GisId) => {
    if (id == null || id === '') {
      cancelSceneLoad()
      return
    }
    return openScene(id)
  }

  const newScene = () => openScene()

  const saveScene = async (): Promise<void> => {
    if (!canSaveScene.value || !runtime.olMap || !runtime.sketch) return
    const doc = sceneDocument.value
    const name = doc.name.trim()
    if (!name) {
      nameRequired.value = true
      sceneNameRef.value?.focus?.()
      return
    }
    const revision = doc.revision
    const snapshot = Object.freeze({ id: doc.id, name, sceneJson: JSON.stringify(captureSpec()) })
    saving.value = true
    try {
      const saved = await fetchSaveGisScene(snapshot)
      if (!lifetime.alive()) return
      if (sceneDocument.value === doc) {
        doc.savedRevision = revision
        if (doc.id == null && saved.id != null) {
          doc.id = saved.id
          if (!sceneLoading.value) requestedSceneId.value = doc.id
        }
      }
      await loadScenes()
    } catch {
      // 请求层已提示，保留编辑内容以便重试。
    } finally {
      saving.value = false
    }
  }

  const removeScene = async (): Promise<void> => {
    const id = loadedSceneId.value
    const generation = runtime.loadGeneration
    if (id == null || !canSaveScene.value) return
    try {
      await ElMessageBox.confirm(
        t('pages.gis.deleteSceneConfirm', { name: sceneName.value || '' }),
        t('pages.gis.deleteScene'),
        { type: 'warning', closeOnClickModal: false }
      )
      if (generation !== runtime.loadGeneration || !canSaveScene.value) return
      saving.value = true
      try {
        await fetchRemoveGisScene([id])
        if (generation === runtime.loadGeneration) await newScene()
        await loadScenes()
      } finally {
        saving.value = false
      }
    } catch {
      // 取消或请求层已提示
    }
  }

  const queryId = (raw: unknown): string => {
    if (typeof raw === 'string' || typeof raw === 'number') {
      const text = String(raw).trim()
      return /^\d+$/.test(text) ? text : ''
    }
    return ''
  }

  let routeQuerySeq = 0
  let consumedSceneId = ''

  // 提交文档后再同步地址。缓存标签仍可能携带替换前的深链。

  const syncSceneQuery = (id?: GisId) => {
    if (!runtime.workspaceActive || !onWorkspacePage()) return
    const previous = queryId(route.query.sceneId)
    if (previous) consumedSceneId = previous
    const next = id == null ? '' : String(id)
    if (previous === next && !route.query.newScene) return
    const query = { ...route.query }
    delete query.newScene
    if (next) query.sceneId = next
    else delete query.sceneId
    void router.replace({ query, hash: route.hash }).catch(() => {
      // 导航失败时保留已提交的文档，激活时仍按已消费的深链判定。
    })
  }

  const applyLayerIdQuery = async (rawLayerId: unknown): Promise<void> => {
    if (!runtime.workspaceActive || !onWorkspacePage() || !runtime.olMap) {
      return
    }
    const layerIdQ = queryId(rawLayerId)
    if (!layerIdQ) {
      return
    }
    const seq = ++routeQuerySeq
    try {
      const row = await fetchGisLayerDetail(layerIdQ)
      if (seq !== routeQuerySeq || !runtime.olMap || sceneLoading.value) {
        return
      }
      await addOverlay(row)
    } catch {
      /* HTTP 拦截器已提示错误 */
    }
  }

  const applyRouteQuery = async (explicitNavigation = false): Promise<void> => {
    if (!runtime.workspaceActive || !onWorkspacePage()) {
      return
    }
    const sceneIdQ = queryId(route.query.sceneId)
    const layerIdQ = queryId(route.query.layerId)
    const demoQ = typeof route.query.demo === 'string' ? route.query.demo.trim() : ''
    if (route.query.newScene === '1') {
      if (!sceneLoading.value) await newScene()
      return
    }
    if (sceneIdQ) {
      if (sceneLoading.value && sceneIdQ === String(requestedSceneId.value)) return
      if (sceneIdQ === String(loadedSceneId.value)) {
        if (sceneLoading.value) cancelSceneLoad()
        if (!explicitNavigation && layerIdQ && !sceneDirty.value) await applyLayerIdQuery(layerIdQ)
        return
      }
      if (!explicitNavigation && sceneDirty.value && sceneIdQ === consumedSceneId) {
        syncSceneQuery(loadedSceneId.value)
        return
      }
      const opening = openScene(sceneIdQ)
      const seq = routeQuerySeq
      if (!(await opening) || seq !== routeQuerySeq) return
      await applyLayerIdQuery(route.query.layerId)
      return
    }
    if (sceneLoading.value) cancelSceneLoad()
    if (demoQ) {
      await router.replace({ path: '/gis/lab', query: { code: demoQ } })
      return
    }
    if (layerIdQ) {
      await applyLayerIdQuery(layerIdQ)
    }
  }

  watch(
    () => route.query.layerId,
    (nextLayerId) => {
      if (!runtime.workspaceActive || !runtime.olMap || !onWorkspacePage() || sceneLoading.value) {
        return
      }
      ++routeQuerySeq
      void applyLayerIdQuery(nextLayerId)
    }
  )

  watch(
    () =>
      onWorkspacePage()
        ? `${queryId(route.query.sceneId)}:${String(route.query.demo || '')}`
        : null,
    (next, previous) => {
      if (!runtime.olMap || next === null) return
      void applyRouteQuery(previous !== null)
    }
  )

  watch(
    () => runtime.workspaceActive,
    (active) => {
      if (!active) ++sceneListSeq
    },
    { flush: 'sync' }
  )

  onBeforeUnmount(() => {
    ++sceneListSeq
  })

  return {
    sceneName,
    sceneNameRef,
    nameRequired,
    saving,
    scenes,
    requestedSceneId,
    loadedSceneId,
    failedSceneId,
    failedAtRevision,
    sceneError,
    sceneDirty,
    canSaveScene,
    loadScenes,
    cancelSceneLoad,
    openScene,
    newScene,
    onSelectScene,
    saveScene,
    removeScene,
    applyRouteQuery
  }
}
