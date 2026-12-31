<template>
  <div class="gis-workspace art-full-height" :data-dirty="sceneDirty">
    <div v-if="basemapState !== 'ready'" class="gis-map-shell">
      <GisBasemapEmpty
        controlled
        :status="statusLoaded ? status : null"
        :error="statusError"
        :loading="statusLoading"
        @retry="init"
      />
    </div>
    <template v-else>
      <div class="gis-map-shell" :style="{ '--gis-hud-top-h': `${hudTopOffset}px` }">
        <GisTileErrorHint
          :host="viewMode === '3d' ? viewerContainer : olHost"
          :top="hudTopOffset"
        />
        <div
          v-show="viewMode === '2d'"
          ref="olHost"
          class="gis-map"
          :inert="sceneLoading"
          @pointerdown.capture="beginGesture"
        ></div>
        <div v-show="viewMode === '3d'" ref="cesiumHost" class="gis-map">
          <div v-if="loading3d" class="gis-loading">{{ $t('pages.gis.load3d') }}</div>
        </div>

        <div ref="hudTopRef" class="gis-hud-top">
          <WorkspaceToolbar
            v-model:view-mode="viewMode"
            v-model:base-provider="baseProvider"
            v-model:base-style="baseStyle"
            :scene="toolbarScene"
            :search="search"
            :ready-providers="readyProviders"
            :postgis="spatial.postgis"
            :scene-loading="sceneLoading"
            :loading3d="loading3d"
            :map-ready="mapReady"
            @basemap-change="onBasemapChange"
            @view-mode-change="onViewModeChange"
          />
        </div>

        <ElButton
          data-gate-ignore="shell"
          size="small"
          class="gis-mobile-toggle"
          :aria-expanded="mobileToolsOpen"
          @click="toggleMobilePanel"
        >
          <ArtSvgIcon :icon="mobileToolsOpen ? 'ri:close-line' : 'ri:menu-line'" class="btn-icon" />
          {{ mobileToolsOpen ? $t('pages.gis.panelToggleClose') : $t('pages.gis.panelToggleOpen') }}
        </ElButton>

        <WorkspaceToolRail
          :tool="tool"
          :can-undo="canUndo"
          :can-redo="canRedo"
          :panel-open="panelOpen"
          :mobile-tools-open="mobileToolsOpen"
          :heatmap-on="heatmapOn"
          :track-module-on="trackModuleOn"
          :track-heat-on="trackHeatOn"
          :cluster-on="clusterOn"
          :overview-on="overviewOn"
          :has-features="featureRows.length > 0"
          :has-overlays="overlayRows.length > 0"
          :has-selection="!!selectedFeat"
          :loaded-scene-id="loadedSceneId"
          :can-save-scene="canSaveScene"
          @tool="onToolChange"
          @command="onMoreTool"
          @toggle="toggleLayerPanel"
        />
        <aside
          v-if="panelOpen"
          class="gis-hud gis-hud-panel"
          :class="{ 'is-mobile-collapsed': !mobileToolsOpen }"
        >
          <ElTabs v-model="sideTab" class="gis-side-tabs">
            <ElTabPane
              :label="`${$t('pages.gis.wsSideOverlay')} (${overlayRows.length})`"
              name="overlay"
            >
              <LayerPanel :layers="layers" :overlay-rows="overlayRows" />
              <div class="gis-query"><SpatialQueryPanel :query="query" /></div>
            </ElTabPane>
            <ElTabPane
              :label="`${$t('pages.gis.wsSideSketch')} (${featureRows.length})`"
              name="sketch"
            >
              <SketchPanel
                :feature-rows="featureRows"
                :draft="sketchDraft"
                :loading="sceneLoading"
                :selected-id="selectedId"
                :sketch="runtime.sketch"
                :sketch-color="palette.sketch"
              />
            </ElTabPane>
            <ElTabPane
              :label="`${$t('pages.gis.wsSide3d')} (${tilesetRows.length})`"
              name="scene3d"
            >
              <TilesetPanel
                :viewer="viewer"
                :view-mode="viewMode"
                :terrain-on="terrainOn"
                :terrain-ready="terrainReady"
                :extrude-on="extrudeOn"
                :tileset-rows="tilesetRows"
                :pick3d="pick3d"
              />
            </ElTabPane>
            <ElTabPane :label="$t('pages.gis.inspect')" name="inspect">
              <FeatureInspector
                :selected-feat="selectedFeat"
                :sketch="runtime.sketch"
                :sketch-color="palette.sketch"
              />
            </ElTabPane>
          </ElTabs>
        </aside>

        <div v-if="sketchDraft && !panelOpen" class="gis-draft-preview">
          <SketchPanel
            compact
            :feature-rows="featureRows"
            :draft="sketchDraft"
            :loading="sceneLoading"
            :sketch="runtime.sketch"
            :sketch-color="palette.sketch"
          />
        </div>
        <p
          v-if="!sketchDraft && !featureRows.length && !overlayRows.length && !panelOpen"
          class="gis-coach"
        >
          {{ $t('pages.gis.wsCoach') }}
        </p>

        <div class="gis-hud gis-hud-status">
          <span class="gis-hud-hint">{{ drawHint }}</span>
          <span v-if="cursorText">{{ cursorText }}</span>
          <span v-if="placeText">{{ placeText }}</span>
        </div>
      </div>
      <input
        ref="fileRef"
        class="gis-file"
        type="file"
        accept=".json,.geojson,application/geo+json"
        @change="onImportFile"
      />
      <ElDialog
        v-model="gotoOpen"
        :title="$t('pages.gis.goto')"
        width="min(420px, calc(100vw - 32px))"
        destroy-on-close
        :close-on-click-modal="false"
      >
        <ElInput
          v-model="gotoText"
          :placeholder="$t('pages.gis.gotoPlaceholder')"
          @keyup.enter="applyGoto"
        />
        <template #footer>
          <ElButton data-gate-ignore="shell" @click="gotoOpen = false">{{
            $t('common.cancel')
          }}</ElButton>
          <ElButton data-gate-action="edit" type="primary" @click="applyGoto">{{
            $t('pages.gis.goto')
          }}</ElButton>
        </template>
      </ElDialog>
    </template>
  </div>
</template>

<script setup lang="ts">
  import GisBasemapEmpty from '../../components/GisBasemapEmpty.vue'
  import GisTileErrorHint from '../../components/GisTileErrorHint.vue'
  import {
    computed,
    nextTick,
    onActivated,
    onBeforeUnmount,
    onDeactivated,
    onMounted,
    ref,
    watch
  } from 'vue'
  import { useI18n } from 'vue-i18n'
  import ArtSvgIcon from '@/components/core/base/art-svg-icon/index.vue'

  import { useRoute, onBeforeRouteLeave } from 'vue-router'
  import { ElMessageBox } from 'element-plus'
  import { isCanceled } from '@/gis/basemapState'
  import type { OverlaySnapshot } from '@/gis/olOverlay'
  import type { GisSceneSpec } from '@/gis/types'
  import { fetchGisStatus } from '../../api'
  import WorkspaceToolbar from './components/WorkspaceToolbar.vue'
  import WorkspaceToolRail from './components/WorkspaceToolRail.vue'
  import LayerPanel from './components/LayerPanel.vue'
  import SpatialQueryPanel from './components/SpatialQueryPanel.vue'
  import SketchPanel from './components/SketchPanel.vue'
  import TilesetPanel from './components/TilesetPanel.vue'
  import FeatureInspector from './components/FeatureInspector.vue'
  import { useWorkspaceMap } from './composables/useWorkspaceMap'
  import { useSketchHistory } from './composables/useSketchHistory'
  import { useCesiumViewer } from './composables/useCesiumViewer'
  import { useWorkspaceLayers } from './composables/useWorkspaceLayers'
  import { useOpenLayers } from './composables/useOpenLayers'
  import { useSceneDocument } from './composables/useSceneDocument'
  import { useSpatialQuery } from './composables/useSpatialQuery'
  import { useMapSearch } from './composables/useMapSearch'
  import { capTool, useWorkspaceTools } from './composables/useWorkspaceTools'

  defineOptions({ name: 'GisWorkspace' })
  const { t } = useI18n()
  const route = useRoute()
  const onWorkspacePage = (): boolean => {
    const path = route.path.replace(/\/+$/, '')
    return path === '/gis/workspace' || route.name === 'GisWorkspace'
  }

  const workspace = useWorkspaceMap()
  const {
    runtime,
    lifetime,
    palette,
    olHost,
    cesiumHost,
    mapReady,
    loading3d,
    baseProvider,
    baseStyle,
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
  } = workspace

  const viewer = useCesiumViewer(workspace, onViewModeChange)
  const { viewerContainer, ensureCesium, installViewer, refreshCesiumSketch, syncCesiumTilesets } =
    viewer
  const history = useSketchHistory(workspace, refreshCesiumSketch, onWorkspacePage)
  const { canUndo, canRedo, beginGesture, endGesture, onSketchKey } = history
  const layers = useWorkspaceLayers(workspace, viewer, onViewModeChange)
  const { loadCatalog, spatial } = layers
  const query = useSpatialQuery(workspace, layers)
  const search = useMapSearch(workspace)
  const { searchRef, gotoOpen, gotoText, applyGoto } = search
  const {
    loadScenes,
    applyRouteQuery,
    cancelSceneLoad,
    sceneName,
    requestedSceneId,
    loadedSceneId,
    sceneDirty,
    sceneError,
    canSaveScene,
    newScene,
    saveScene,
    onSelectScene,
    removeScene,
    sceneNameRef,
    nameRequired,
    saving,
    scenes,
    failedSceneId,
    failedAtRevision,
    openScene
  } = useSceneDocument(workspace, history, viewer, layers, onWorkspacePage)

  let confirming = false
  const confirmDiscard = async (): Promise<boolean> => {
    if (!sceneDirty.value) return true
    if (confirming) return false
    confirming = true
    const doc = sceneDocument.value
    const revision = doc.revision
    try {
      await ElMessageBox.confirm(
        t('c5GisDeep.scene.discard', { name: sceneName.value.trim() || t('pages.gis.newScene') }),
        t('c5GisDeep.scene.dirty'),
        {
          type: 'warning',
          closeOnClickModal: false,
          confirmButtonText: t('c5GisDeep.scene.continue')
        }
      )
      return (
        lifetime.alive() &&
        runtime.workspaceActive &&
        doc === sceneDocument.value &&
        doc.revision === revision
      )
    } catch {
      return false
    } finally {
      confirming = false
    }
  }
  const onSelectSceneFromUi = async (id?: Parameters<typeof onSelectScene>[0]) => {
    if (id == null || id === '' || String(id) === String(loadedSceneId.value)) {
      cancelSceneLoad()
      return false
    }
    if (!(await confirmDiscard())) return false
    return (await onSelectScene(id)) ?? false
  }
  // 仅重试原文档的加载。失败后若继续编辑过，应重新确认。
  const retrySceneFromUi = async (id?: Parameters<typeof openScene>[0]) => {
    if (sceneDocument.value.revision !== failedAtRevision.value && !(await confirmDiscard()))
      return false
    return openScene(id)
  }
  const onNewSceneFromUi = async () => (await confirmDiscard()) && newScene()
  const warnBeforeUnload = (event: BeforeUnloadEvent) => {
    if (!sceneDirty.value || !runtime.workspaceActive) return
    event.preventDefault()
    event.returnValue = true
  }

  // 仅传递工具条所需的 Ref 和操作，文档销毁与路由同步由页面管理。
  const toolbarScene = {
    sceneName,
    sceneNameRef,
    nameRequired,
    saving,
    scenes,
    requestedSceneId,
    failedSceneId,
    sceneError,
    canSaveScene,
    openScene: retrySceneFromUi,
    sceneDirty,
    onSelectScene: onSelectSceneFromUi,
    saveScene
  }
  const { onMoreTool, onToolChange, trackModuleOn, fileRef, onImportFile } = useWorkspaceTools(
    workspace,
    history,
    layers,
    { sceneName, newScene: onNewSceneFromUi, removeScene },
    {
      onViewModeChange,
      refreshCesiumSketch,
      locateMe: search.locateMe,
      bufferSelected: query.bufferSelected
    }
  )

  const drawHint = computed(() => t(`pages.gis.hint${capTool(tool.value)}`))
  const hudTopRef = ref<HTMLElement>()
  const hudTopOffset = ref(72)

  const syncHudTopOffset = (): void => {
    const el = hudTopRef.value
    if (!el) return
    const h = el.getBoundingClientRect().height
    if (h <= 0) return
    const next = Math.max(68, Math.ceil(h) + 22)
    if (next !== hudTopOffset.value) {
      hudTopOffset.value = next
    }
  }

  const toggleLayerPanel = (): void => {
    panelOpen.value = !panelOpen.value
    if (panelOpen.value) {
      sideTab.value = sketchDraft.value ? 'sketch' : 'overlay'
    }
  }

  const toggleMobilePanel = (): void => {
    mobileToolsOpen.value = !mobileToolsOpen.value
    panelOpen.value = mobileToolsOpen.value
    if (panelOpen.value) {
      sideTab.value = sketchDraft.value ? 'sketch' : 'overlay'
    }
  }
  let resizeObs: ResizeObserver | undefined
  let hudTopResizeObs: ResizeObserver | undefined
  const bindResize = (): void => {
    resizeObs?.disconnect()
    hudTopResizeObs?.disconnect()
    const el = olHost.value?.parentElement
    if (el) {
      const observer = new ResizeObserver(() => {
        if (resizeObs !== observer || !runtime.workspaceActive) return
        runtime.olMap?.updateSize()
        runtime.cesiumViewer?.resize()
        syncHudTopOffset()
      })
      resizeObs = observer
      observer.observe(el)
    }
    if (hudTopRef.value) {
      const observer = new ResizeObserver(() => {
        if (hudTopResizeObs === observer && runtime.workspaceActive) syncHudTopOffset()
      })
      hudTopResizeObs = observer
      observer.observe(hudTopRef.value)
      syncHudTopOffset()
    }
  }

  const { bootMap, mountOl, onBasemapChange, disposeOl, cursorText } = useOpenLayers(
    workspace,
    history,
    viewer,
    layers,
    bindResize
  )
  // 仅调整显示投影。展示模式切换不重新导入草图、重新请求图层或改动历史。
  const applyView = async (spec: GisSceneSpec, flyToNew = true): Promise<void> => {
    const generation = runtime.loadGeneration
    await nextTick()
    if (generation !== runtime.loadGeneration || viewMode.value !== spec.viewMode) return
    if (spec.viewMode === '2d') {
      if (runtime.olApi && runtime.olMap) {
        runtime.olApi.setOlView(runtime.olMap, spec.view2d, baseProvider.value)
        runtime.olMap.updateSize()
      }
      return
    }
    const created = await ensureCesium(spec.view3d)
    if (generation !== runtime.loadGeneration || viewMode.value !== '3d') return
    if (runtime.cesiumMod && runtime.cesiumViewer && runtime.cesiumApi) {
      if (!created) {
        runtime.cesiumApi.flyCesiumTo(
          runtime.cesiumMod,
          runtime.cesiumViewer,
          spec.view3d,
          baseProvider.value
        )
        await refreshCesiumSketch()
      }
      if (generation !== runtime.loadGeneration || !runtime.cesiumViewer) return
      runtime.cesiumViewer.resize()
      runtime.cesiumApi.scheduleCesiumRender(runtime.cesiumViewer, 120)
      await syncCesiumTilesets(flyToNew)
    }
  }
  async function onViewModeChange(): Promise<void> {
    if (sceneLoading.value) return
    sceneDocument.value.revision++
    const spec = captureSpec()
    spec.viewMode = viewMode.value
    if (viewMode.value === '3d') {
      runtime.sketch?.abort()
      tool.value = 'pan'
      spec.view3d = {
        lon: spec.view2d.center[0],
        lat: spec.view2d.center[1],
        height: Math.max(2500, 40000000 / Math.pow(2, spec.view2d.zoom)),
        heading: 0,
        pitch: -55
      }
    } else {
      spec.view2d.center = [spec.view3d.lon, spec.view3d.lat]
    }
    await applyView(spec)
  }

  const bindSketchEvents = () => {
    if (!runtime.workspaceActive || !runtime.olMap || !lifetime.alive()) return
    window.addEventListener('beforeunload', warnBeforeUnload)
    document.addEventListener('keydown', onSketchKey)
    window.addEventListener('pointerup', endGesture)
    window.addEventListener('pointercancel', endGesture)
  }

  const unbindSketchEvents = () => {
    runtime.workspaceActive = false
    window.removeEventListener('beforeunload', warnBeforeUnload)
    document.removeEventListener('keydown', onSketchKey)
    window.removeEventListener('pointerup', endGesture)
    window.removeEventListener('pointercancel', endGesture)
    endGesture()
  }

  // Keep plain WGS84 data while cached. Do not keep a WebGL context or OL listeners alive.
  let suspended: { spec: GisSceneSpec; overlays: OverlaySnapshot[] } | undefined
  async function resumeWorkspace() {
    if (runtime.workspaceActive || !lifetime.alive()) return
    runtime.workspaceActive = true
    const saved = suspended
    if (!saved) {
      await init()
      return
    }
    const seq = ++initSeq
    const current = () => lifetime.alive() && runtime.workspaceActive && seq === initSeq
    mountOl()
    if (!current() || !runtime.olMap || !runtime.olApi || !runtime.overlays) return
    const target = runtime.overlays
    const { spec } = saved
    runtime.olApi.setOlView(runtime.olMap, spec.view2d, baseProvider.value)
    history.renderSketch(featureRows.value, selectedId.value)
    runtime.sketch?.setHeatmap(heatmapOn.value)
    if (tool.value !== 'pan') runtime.sketch?.setTool(tool.value)
    for (const row of saved.overlays) {
      const { meta } = row
      if ('url' in row) target.setTiles(meta.id, row.url, meta)
      else if ('raster' in row) target.setRaster(meta.id, row.raster, meta)
      else target.set(meta.id, row.features, baseProvider.value, meta)
    }
    target.setCluster(clusterOn.value)
    if (overviewOn.value) runtime.overview?.setEnabled(true)
    runtime.olMap.updateSize()
    suspended = undefined
    bindSketchEvents()
    syncHudTopOffset()
    if (spec.viewMode === '3d') await applyView(spec, false)
    if (current()) await applyRouteQuery()
  }
  onActivated(resumeWorkspace)

  const closeOverlays = (): void => {
    cancelSceneLoad()
    gotoOpen.value = false
    panelOpen.value = false
    mobileToolsOpen.value = false
    searchRef.value?.blur?.()
    ElMessageBox.close()
  }

  function releaseWorkspace(suspend = false) {
    ++initSeq
    unbindSketchEvents()
    closeOverlays()
    resizeObs?.disconnect()
    hudTopResizeObs?.disconnect()
    resizeObs = hudTopResizeObs = undefined
    try {
      disposeOl(suspend)
    } finally {
      installViewer(undefined)
      pick3d.value = undefined
    }
  }

  onDeactivated(() => {
    try {
      if (runtime.olMap && runtime.workspaceActive) {
        suspended = {
          spec: captureSpec(),
          overlays: runtime.overlays?.snapshot?.(baseProvider.value) ?? []
        }
      }
    } finally {
      releaseWorkspace(true)
    }
  })

  onBeforeRouteLeave(async () => {
    if (!(await confirmDiscard())) return false
    closeOverlays()
  })

  watch(panelOpen, (open) => {
    if (open) {
      void loadCatalog()
    }
  })

  let initSeq = 0
  async function init(): Promise<void> {
    const seq = ++initSeq
    const current = () => lifetime.alive() && runtime.workspaceActive && seq === initSeq
    statusLoading.value = true
    statusError.value = null
    let next: Awaited<ReturnType<typeof fetchGisStatus>>
    try {
      next = await fetchGisStatus({ silent: true })
    } catch (e) {
      if (current() && !isCanceled(e)) statusError.value = e
      return
    } finally {
      if (current()) statusLoading.value = false
    }
    if (!current()) return
    statusLoaded.value = true
    status.value = {
      enabled: next.enabled,
      providers: next.providers,
      terrainUrl: next.terrainUrl ?? '',
      tilesets: next.tilesets ?? []
    }
    if (!status.value.enabled || !hasReadyProvider.value) return
    // 地图容器在状态就绪后才渲染
    await nextTick()
    if (!current()) return
    // 引擎标签与大图层是否走瓦片都依赖这条探测，不能等打开图层面板才拉
    void loadCatalog()
    try {
      await loadScenes()
      if (!current()) return
      await bootMap()
    } catch (error) {
      if (!current()) return
      resizeObs?.disconnect()
      hudTopResizeObs?.disconnect()
      resizeObs = hudTopResizeObs = undefined
      disposeOl()
      statusError.value = error ?? new Error('Map initialization failed')
      return
    }
    if (!current() || !runtime.olMap) return
    await applyRouteQuery()
    if (!current()) return
    bindSketchEvents()
  }

  onMounted(init)

  onBeforeUnmount(() => {
    suspended = undefined
    releaseWorkspace()
  })
</script>

<style scoped lang="scss">
  /* 特异性须高于 :root .el-button (0,2,0)，桌面端隐藏、窄屏显示 */
  .gis-map-shell .el-button.gis-mobile-toggle {
    position: absolute;
    top: var(--gis-hud-top-h, 72px);
    left: 10px;
    z-index: 14;
    display: none;
    margin-left: 0;
    background: color-mix(in srgb, var(--el-bg-color) 92%, transparent);
    border-color: var(--el-border-color-light);
    box-shadow: var(--el-box-shadow-light);
    -webkit-backdrop-filter: blur(8px);
    backdrop-filter: blur(8px);
  }
</style>

<style scoped lang="scss" src="./styles/workspace.scss"></style>
<style>
  /* 暗黑模式：工作台直达时不依赖 gis-shell.css，兜底 2D 瓦片降亮与 OpenLayers / Cesium 原生控件冷暗表面 */
  html:is(.dark, [data-theme='dark']) .gis-workspace .gis-map-shell .ol-layer canvas {
    filter: brightness(0.78) contrast(1.06) saturate(0.88);
  }
</style>
<style lang="scss" src="./styles/map-controls.scss"></style>
