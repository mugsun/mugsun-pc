import { useI18n } from 'vue-i18n'
import { nextTick, shallowRef, watch } from 'vue'
import { ElMessage } from 'element-plus'
import { normalizeTilesetOptions, type TilesetOptions } from '@/gis/tilesetOptions'
import { createMapLifetime, createLayerQueue } from '@/gis/mapLifetime'
import type { GisSceneSpec, GisSketchFeature, GisView3d } from '@/gis/types'
import type { CesiumMod, CesiumViewer, CesiumTileset } from '@/gis/cesiumMap'
import type { PreparedOverlays, WorkspaceMap } from './useWorkspaceMap'

export function useCesiumViewer(map: WorkspaceMap, onViewModeChange: () => Promise<void>) {
  const { t } = useI18n()

  const {
    runtime,
    lifetime,
    cesiumHost,
    palette,
    loading3d,
    sceneLoading,
    baseProvider,
    baseStyle,
    viewMode,
    captureSpec,
    status,
    terrainOn,
    terrainReady,
    extrudeOn,
    tilesetRows,
    pick3d,
    sideTab,
    panelOpen,
    featureRows
  } = map
  let pendingViewer: ReturnType<typeof createMapLifetime> | undefined
  let installedViewer: ReturnType<typeof createMapLifetime> | undefined
  let terrainSeq = 0
  let viewerSeq = 0
  let basemapRevision = 0
  watch(
    [baseProvider, baseStyle],
    () => {
      basemapRevision++
    },
    { flush: 'sync' }
  )
  /** 已加载的三维切片，key 与 tilesetRows.id 一致 */
  const loadedTilesets: globalThis.Map<string, CesiumTileset> = new globalThis.Map()
  const loadedSpecs = new globalThis.Map<string, string>()
  let layerQueue = createLayerQueue()
  let sketchRenderSeq = 0

  const refreshCesiumSketch = async (): Promise<void> => {
    if (!runtime.cesiumMod || !runtime.cesiumViewer || !runtime.cesiumApi) return
    const viewer = runtime.cesiumViewer
    const seq = ++sketchRenderSeq
    const generation = runtime.loadGeneration
    const current = () =>
      lifetime.alive() &&
      generation === runtime.loadGeneration &&
      seq === sketchRenderSeq &&
      viewer === runtime.cesiumViewer &&
      !viewer.isDestroyed()
    // 同一次编辑引起的同步通知只解析最后一份快照。
    await nextTick()
    if (!current()) return
    try {
      const next = await runtime.cesiumApi.syncCesiumSketch(
        runtime.cesiumMod,
        viewer,
        [...featureRows.value, ...(runtime.overlays?.exportAll(baseProvider.value, true) ?? [])],
        baseProvider.value,
        undefined,
        current
      )
      if (!current()) {
        if (next && !viewer.isDestroyed()) viewer.dataSources.remove(next, true)
        return
      }
      if (runtime.cesiumSketch) viewer.dataSources.remove(runtime.cesiumSketch, true)
      runtime.cesiumSketch = next
      if (extrudeOn.value)
        runtime.cesiumApi.setCesiumExtrude(runtime.cesiumMod, runtime.cesiumSketch, true)
    } catch {
      if (current()) ElMessage.error(t('common.session.loadFailed'))
    }
  }

  const applyCesiumBackdrop = (mod = runtime.cesiumMod, viewer = runtime.cesiumViewer): void => {
    if (!mod || !viewer) return
    const { dark, backdrop } = palette.value
    const bg = mod.Color.fromCssColorString(backdrop)
    viewer.scene.backgroundColor = bg
    if (viewer.scene.globe) {
      viewer.scene.globe.baseColor = bg
    }
    const layers = viewer.imageryLayers
    for (let i = 0; i < layers.length; i++) {
      const layer = layers.get(i)
      layer.alpha = 1
      layer.brightness = dark ? 0.72 : 1
      layer.contrast = dark ? 1.1 : 1
      layer.saturation = dark ? 0.85 : 1
    }
    viewer.scene.requestRender()
  }

  watch(palette, () => {
    applyCesiumBackdrop()
    void refreshCesiumSketch()
  })

  function cancelPendingViewer() {
    ++viewerSeq
    pendingViewer?.dispose()
    pendingViewer = undefined
  }

  watch(
    viewMode,
    (mode) => {
      if (mode === '2d' && loading3d.value && !sceneLoading.value) {
        cancelPendingViewer()
        loading3d.value = false
      }
    },
    { flush: 'sync' }
  )

  // 在独立容器中准备三维数据，失败或被后一次选择取代时销毁候选资源。
  const prepareViewer = async (
    spec: GisSceneSpec,
    features: GisSketchFeature[],
    layers: PreparedOverlays,
    current: () => boolean
  ) => {
    const api = await import('@/gis/cesiumMap')
    if (!current() || !runtime.workspaceActive) return
    const mod = await api.loadCesium()
    if (!current() || !runtime.workspaceActive || !cesiumHost.value) return
    const container = document.createElement('div')
    container.style.cssText = 'position:absolute;inset:0'
    const viewer = api.createCesiumViewer(container, mod)
    const resources = createMapLifetime()
    pendingViewer = resources
    resources.own(() => {
      try {
        api.releaseCesiumResources(viewer)
      } finally {
        if (!viewer.isDestroyed()) viewer.destroy()
      }
    })
    let ready = false
    try {
      api.applyCesiumBasemap(mod, viewer, spec.baseMap.provider, spec.baseMap.style)
      api.flyCesiumTo(mod, viewer, spec.view3d, spec.baseMap.provider)
      const sourcePalette = palette.value
      const source = await api.syncCesiumSketch(
        mod,
        viewer,
        [...features, ...layers.vectors],
        spec.baseMap.provider,
        undefined,
        current
      )
      if (!current()) return
      const tilesets = new globalThis.Map<string, CesiumTileset>()
      const specs = new globalThis.Map<string, string>()
      for (const row of layers.tilesets) {
        if (tilesets.has(row.id)) continue
        const tileset = await api.loadCesiumTileset(mod, viewer, row.spec, current)
        if (!current() || !tileset) return
        specs.set(row.id, JSON.stringify(row.spec))
        tileset.show = row.visible
        api.applyTilesetAppearance(
          mod,
          tileset,
          normalizeTilesetOptions(row, row.spec.heightOffset)
        )
        tilesets.set(row.id, tileset)
      }
      if (spec.terrain && terrainReady.value) {
        await api.setCesiumTerrain(mod, viewer, true, status.value.terrainUrl, current)
        if (!current()) return
      }
      if (spec.extrude) api.setCesiumExtrude(mod, source, true)
      applyCesiumBackdrop(mod, viewer)
      viewer.resize()
      api.scheduleCesiumRender(viewer, 120)
      const handler = createCesiumPick(mod, viewer)
      resources.own(() => handler.destroy())
      ready = true
      return {
        api,
        mod,
        viewer,
        container,
        sourcePalette,
        source,
        tilesets,
        specs,
        resources,
        dispose: resources.dispose
      }
    } finally {
      if (pendingViewer === resources) pendingViewer = undefined
      if (!ready) resources.dispose()
    }
  }

  const viewerContainer = shallowRef<HTMLElement>()

  const installViewer = (next: Awaited<ReturnType<typeof prepareViewer>>) => {
    ++sketchRenderSeq
    installedViewer?.dispose()
    installedViewer = next?.resources
    layerQueue = createLayerQueue()
    loadedSpecs.clear()
    viewerContainer.value?.remove()
    loadedTilesets.clear()
    runtime.cesiumViewer = next?.viewer
    viewerContainer.value = next?.container
    runtime.cesiumSketch = next?.source
    if (!next) {
      runtime.cesiumApi = undefined
      runtime.cesiumMod = undefined
      return
    }
    runtime.cesiumApi = next.api
    runtime.cesiumMod = next.mod
    applyCesiumBackdrop(next.mod, next.viewer)
    for (const [id, tileset] of next.tilesets) loadedTilesets.set(id, tileset)
    cesiumHost.value?.appendChild(next.container)
    for (const [id, key] of next.specs) loadedSpecs.set(id, key)
    if (next.sourcePalette !== palette.value) void refreshCesiumSketch()
  }

  const ensureCesium = async (initialView?: GisView3d): Promise<boolean> => {
    if (
      !runtime.workspaceActive ||
      runtime.cesiumViewer ||
      !cesiumHost.value ||
      loading3d.value ||
      sceneLoading.value
    )
      return false
    const generation = runtime.loadGeneration
    const seq = ++viewerSeq
    const ownsView = () =>
      seq === viewerSeq &&
      runtime.workspaceActive &&
      lifetime.alive() &&
      generation === runtime.loadGeneration &&
      viewMode.value === '3d'
    loading3d.value = true
    try {
      while (ownsView()) {
        const revision = basemapRevision
        const current = () => ownsView() && revision === basemapRevision
        const spec = captureSpec()
        if (initialView) spec.view3d = initialView
        const projection = await prepareViewer(
          spec,
          featureRows.value,
          {
            vectors: runtime.overlays?.exportAll(spec.baseMap.provider, true) ?? [],
            tilesets: [],
            paint: []
          },
          current
        )
        if (projection && current()) {
          installViewer(projection)
          return true
        }
        projection?.dispose()
        // 只在底图变更时重新取快照。场景切换和页面失活由外层代次终止。
        if (revision === basemapRevision) break
      }
      return false
    } catch {
      if (ownsView()) ElMessage.warning(t('pages.gis.webglFallback'))
      return false
    } finally {
      if (seq === viewerSeq && generation === runtime.loadGeneration) {
        if (!runtime.cesiumViewer && ownsView()) viewMode.value = '2d'
        loading3d.value = false
      }
    }
  }

  /** 三维点选：命中 3D Tiles 要素就把 Batch Table 属性摆到侧栏 */

  const createCesiumPick = (Cesium: CesiumMod, viewer: CesiumViewer) => {
    const handler = new Cesium.ScreenSpaceEventHandler(viewer.canvas)
    handler.setInputAction((movement: { position: import('cesium').Cartesian2 }) => {
      if (viewer !== runtime.cesiumViewer || !runtime.workspaceActive || viewer.isDestroyed())
        return
      const picked = viewer.scene.pick(movement.position)
      const hit = runtime.cesiumApi?.readTilesetPick(Cesium, picked)
      pick3d.value = hit
      if (hit) {
        sideTab.value = 'scene3d'
        panelOpen.value = true
      }
    }, Cesium.ScreenSpaceEventType.LEFT_CLICK)
    return handler
  }

  /** 让 Cesium 侧的切片与 tilesetRows 对齐：缺的加载、多的移除、显隐同步 */

  const syncCesiumTilesets = async (flyToNew = true): Promise<void> => {
    const generation = runtime.loadGeneration
    if (!tilesetRows.value.length && !loadedTilesets.size) {
      return
    }
    if (viewMode.value !== '3d') {
      return
    }
    await ensureCesium()
    if (
      generation !== runtime.loadGeneration ||
      viewMode.value !== '3d' ||
      !runtime.cesiumMod ||
      !runtime.cesiumViewer ||
      !runtime.cesiumApi
    ) {
      return
    }
    const viewer = runtime.cesiumViewer
    const api = runtime.cesiumApi
    const mod = runtime.cesiumMod
    const queue = layerQueue
    const ownsViewer = () =>
      runtime.workspaceActive &&
      viewMode.value === '3d' &&
      lifetime.alive() &&
      generation === runtime.loadGeneration &&
      viewer === runtime.cesiumViewer &&
      !viewer.isDestroyed()
    for (const [id, tileset] of loadedTilesets) {
      const row = tilesetRows.value.find((item) => item.id === id)
      if (!row || JSON.stringify(row.spec) !== loadedSpecs.get(id)) {
        api.removeCesiumTileset(viewer, tileset)
        loadedTilesets.delete(id)
        loadedSpecs.delete(id)
      }
    }
    for (const row of tilesetRows.value) {
      if (!ownsViewer()) return
      const existing = loadedTilesets.get(row.id)
      if (existing) {
        existing.show = row.visible
        api.applyTilesetAppearance(
          mod,
          existing,
          normalizeTilesetOptions(row, row.spec.heightOffset)
        )
        viewer.scene.requestRender()
        continue
      }
      const spec = { ...row.spec }
      const fingerprint = JSON.stringify(spec)
      const target = () =>
        tilesetRows.value.find(
          (item) => item.id === row.id && JSON.stringify(item.spec) === fingerprint
        )
      const current = () => ownsViewer() && !!target()
      if (!current()) continue
      await queue.run(JSON.stringify([generation, row.id, fingerprint]), async () => {
        try {
          const tileset = await api.loadCesiumTileset(mod, viewer, spec, current)
          if (!tileset) return
          const latest = target()
          if (!ownsViewer() || !latest) {
            if (!viewer.isDestroyed()) api.removeCesiumTileset(viewer, tileset)
            return
          }
          loadedTilesets.set(row.id, tileset)
          loadedSpecs.set(row.id, fingerprint)
          tileset.show = latest.visible
          api.applyTilesetAppearance(
            mod,
            tileset,
            normalizeTilesetOptions(latest, latest.spec.heightOffset)
          )
          viewer.scene.requestRender()
          if (flyToNew && latest.visible) api.flyToCesiumTileset(mod, viewer, tileset)
        } catch {
          if (current()) ElMessage.error(t('pages.gis.tilesetFailed', { name: row.name }))
        }
      })
    }
  }

  const setTilesetVisible = (id: string, visible: boolean): void => {
    const row = tilesetRows.value.find((item) => item.id === id)
    if (!row) {
      return
    }
    row.visible = visible
    const tileset = loadedTilesets.get(id)
    if (tileset) {
      tileset.show = visible
      runtime.cesiumViewer?.scene.requestRender()
    }
  }

  const updateTileset = (id: string, patch: Partial<TilesetOptions>): void => {
    const row = tilesetRows.value.find((item) => item.id === id)
    if (!row || sceneLoading.value) return
    // Leave the resource fingerprint untouched, even when a load is still pending.
    const options = normalizeTilesetOptions({ ...row, ...patch }, row.spec.heightOffset)
    Object.assign(row, options)
    const tileset = loadedTilesets.get(id)
    if (tileset && runtime.cesiumViewer && runtime.cesiumApi && runtime.cesiumMod) {
      runtime.cesiumApi.applyTilesetAppearance(runtime.cesiumMod, tileset, options)
      runtime.cesiumViewer.scene.requestRender()
    }
  }

  const fitTileset = (id: string): void => {
    const tileset = loadedTilesets.get(id)
    if (tileset && runtime.cesiumViewer && runtime.cesiumApi && runtime.cesiumMod) {
      runtime.cesiumApi.flyToCesiumTileset(runtime.cesiumMod, runtime.cesiumViewer, tileset)
    }
  }

  const dropTileset = (id: string): void => {
    const tileset = loadedTilesets.get(id)
    if (tileset && runtime.cesiumViewer && runtime.cesiumApi) {
      runtime.cesiumApi.removeCesiumTileset(runtime.cesiumViewer, tileset)
    }
    loadedTilesets.delete(id)
    loadedSpecs.delete(id)
    runtime.cesiumViewer?.scene.requestRender()
    tilesetRows.value = tilesetRows.value.filter((row) => row.id !== id)
    pick3d.value = undefined
  }

  const onTerrainChange = async (val: boolean): Promise<void> => {
    const seq = ++terrainSeq
    const generation = runtime.loadGeneration
    if (val && !terrainReady.value) {
      ElMessage.info(t('pages.gis.terrainUnsetTip'))
      return
    }
    if (viewMode.value !== '3d') {
      viewMode.value = '3d'
      await onViewModeChange()
    }
    await ensureCesium()
    if (!runtime.cesiumMod || !runtime.cesiumViewer || !runtime.cesiumApi) {
      return
    }
    // 开关状态以实际生效结果为准，接地形服务失败就弹回关闭
    if (seq !== terrainSeq || generation !== runtime.loadGeneration || viewMode.value !== '3d')
      return
    const viewer = runtime.cesiumViewer
    const current = () =>
      runtime.workspaceActive &&
      seq === terrainSeq &&
      generation === runtime.loadGeneration &&
      viewer === runtime.cesiumViewer &&
      !viewer.isDestroyed()
    const enabled = await runtime.cesiumApi
      .setCesiumTerrain(runtime.cesiumMod, viewer, val, status.value.terrainUrl, current)
      .catch(() => {
        if (current()) ElMessage.error(t('pages.gis.terrainFailed'))
        return false
      })
    if (current()) terrainOn.value = enabled
  }

  const onExtrudeChange = async (val: boolean): Promise<void> => {
    const generation = runtime.loadGeneration
    extrudeOn.value = val
    if (viewMode.value !== '3d') {
      viewMode.value = '3d'
      await onViewModeChange()
    }
    await ensureCesium()
    if (generation !== runtime.loadGeneration || !runtime.cesiumMod || !runtime.cesiumApi) {
      return
    }
    const count = runtime.cesiumApi.setCesiumExtrude(runtime.cesiumMod, runtime.cesiumSketch, val)
    if (val && !count) {
      ElMessage.info(t('pages.gis.extrudeEmpty'))
    }
    runtime.cesiumViewer?.scene.requestRender()
  }

  return {
    viewerContainer,
    refreshCesiumSketch,
    applyCesiumBackdrop,
    prepareViewer,
    installViewer,
    cancelPendingViewer,
    ensureCesium,
    syncCesiumTilesets,
    setTilesetVisible,
    updateTileset,
    fitTileset,
    dropTileset,
    onTerrainChange,
    onExtrudeChange
  }
}
