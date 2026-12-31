import type { WorkspaceMap } from './useWorkspaceMap'
import { useI18n } from 'vue-i18n'
import { enableTrack, isTrackRuntimeOn } from '@/modules/flags'
import { useUserStore } from '@/store/modules/user'
import { geoPointsToSketch } from '@/gis/trackHeat'
import { toSketchGeoJson } from '@/gis/sketchMeasure'
import { downloadDataUrl, downloadGisText, snapshotOlMap } from '@/gis/olSnapshot'
import { computed, onBeforeUnmount, onDeactivated, ref } from 'vue'
import { useRouter } from 'vue-router'
import { ElMessage, ElMessageBox } from 'element-plus'
import { featuresFromImportJson, type GisDrawTool } from '@/gis/types'
import type { useSketchHistory } from './useSketchHistory'
import type { useWorkspaceLayers } from './useWorkspaceLayers'
import type { useSceneDocument } from './useSceneDocument'

export function useWorkspaceTools(
  workspace: WorkspaceMap,
  history: Pick<
    ReturnType<typeof useSketchHistory>,
    'clearSketch' | 'stepHistory' | 'renderSketch' | 'resetHistory'
  >,
  layers: Pick<ReturnType<typeof useWorkspaceLayers>, 'syncOverlayRows' | 'TRACK_HEAT_ID'>,
  scene: Pick<ReturnType<typeof useSceneDocument>, 'sceneName' | 'newScene' | 'removeScene'>,
  actions: {
    onViewModeChange: () => Promise<void>
    refreshCesiumSketch: () => Promise<void>
    locateMe: () => void
    bufferSelected: () => Promise<void>
  }
) {
  const { t } = useI18n()

  const router = useRouter()
  const {
    runtime,
    baseProvider,
    viewMode,
    tool,
    heatmapOn,
    trackHeatOn,
    clusterOn,
    overviewOn,
    overlayRows,
    featureRows,
    sceneLoading,
    sceneDocument
  } = workspace
  const { clearSketch, stepHistory, renderSketch, resetHistory } = history
  const { syncOverlayRows, TRACK_HEAT_ID } = layers
  const { sceneName, newScene, removeScene } = scene
  const { onViewModeChange, refreshCesiumSketch, locateMe, bufferSelected } = actions
  const userStore = useUserStore()
  const loadTrackApi = enableTrack
    ? Object.values(
        import.meta.glob<{
          fetchTrackAppPage(params: { pageNum: number; pageSize: number }): Promise<{
            records?: { appKey?: string }[]
          }>
          fetchTrackGeo(params: { appKey: string; days: number }): Promise<{
            points?: { lon: number; lat: number }[]
          }>
        }>('/modules/track/api.ts')
      ).at(0)
    : undefined
  const trackModuleOn = computed(() => !!loadTrackApi && isTrackRuntimeOn(userStore.info))
  const fileRef = ref<HTMLInputElement>()

  const onToolChange = async (val: string | number | boolean | undefined): Promise<void> => {
    const next = String(val) as GisDrawTool
    if (next !== 'pan' && next !== 'select' && viewMode.value === '3d') {
      ElMessage.info(t('pages.gis.drawNeed2d'))
      viewMode.value = '2d'
      await onViewModeChange()
    }
    if (next !== 'pan' && next !== 'select') workspace.sideTab.value = 'sketch'
    tool.value = next
    runtime.sketch?.setTool(next)
  }

  const beginHeat = workspace.createOverlayRequest()
  const toggleTrackHeat = async (): Promise<void> => {
    if (!loadTrackApi || !trackModuleOn.value) {
      return
    }
    const request = beginHeat()
    if (!request) return
    if (trackHeatOn.value) {
      request.target.remove(TRACK_HEAT_ID)
      trackHeatOn.value = false
      syncOverlayRows()
      return
    }
    try {
      const { fetchTrackAppPage, fetchTrackGeo } = await loadTrackApi()
      if (!request.current()) return
      const preferred = localStorage.getItem('track:appKey') || ''
      const page = await fetchTrackAppPage({ pageNum: 1, pageSize: 20 })
      if (!request.current()) return
      const records = page?.records || []
      if (!records.length) {
        ElMessage.info(t('pages.gis.trackHeatEmpty'))
        return
      }
      const ordered = [...records]
      if (preferred) {
        ordered.sort((a, b) => {
          if (a.appKey === preferred) return -1
          if (b.appKey === preferred) return 1
          return 0
        })
      }
      let feats: ReturnType<typeof geoPointsToSketch> = []
      for (const row of ordered) {
        if (!row.appKey) continue
        const geo = await fetchTrackGeo({ appKey: row.appKey, days: 7 })
        if (!request.current()) return
        feats = geoPointsToSketch(geo?.points || [])
        if (feats.length) break
      }
      if (!feats.length) {
        ElMessage.info(t('pages.gis.trackHeatEmpty'))
        return
      }
      request.target.set(TRACK_HEAT_ID, feats, baseProvider.value, {
        name: t('pages.gis.trackHeat'),
        kind: 'heatmap',
        themeToken: 'heat'
      })
      request.target.fit(TRACK_HEAT_ID)
      trackHeatOn.value = true
      syncOverlayRows()
    } catch {
      if (request.current()) ElMessage.info(t('pages.gis.trackHeatEmpty'))
    }
  }

  const onMoreTool = (cmd: string | number): void => {
    const key = String(cmd)
    if (key.startsWith('tool:')) {
      void onToolChange(key.slice(5))
      return
    }
    if (key === 'heatmap') {
      heatmapOn.value = !heatmapOn.value
      onHeatmapChange(heatmapOn.value)
      return
    }
    if (key === 'trackHeat') {
      void toggleTrackHeat()
      return
    }
    if (key === 'cluster') {
      clusterOn.value = !clusterOn.value
      onClusterChange(clusterOn.value)
      return
    }
    if (key === 'overview') {
      overviewOn.value = !overviewOn.value
      onOverviewChange(overviewOn.value)
      return
    }
    if (key === 'newScene') {
      void newScene()
      return
    }
    if (key === 'removeScene') {
      void removeScene()
      return
    }
    if (key === 'undo') {
      stepHistory('undo')
      return
    }
    if (key === 'redo') {
      stepHistory('redo')
      return
    }
    if (key === 'locate') {
      locateMe()
      return
    }
    if (key === 'fit') {
      if (overlayRows.value.length) {
        runtime.overlays?.fitAll()
      } else {
        runtime.sketch?.fitAll()
      }
      return
    }
    if (key === 'snapshot') {
      void takeSnapshot()
      return
    }
    if (key === 'export') {
      exportGeoJson()
      return
    }
    if (key === 'import') {
      fileRef.value?.click()
      return
    }
    if (key === 'buffer') {
      void bufferSelected()
      return
    }
    if (key === 'analyze') {
      void router.push('/gis/analyze')
      return
    }
    if (key === 'clear') {
      void clearSketch()
    }
  }

  const onClusterChange = (val: string | number | boolean): void => {
    runtime.overlays?.setCluster(Boolean(val))
  }

  const onHeatmapChange = (val: string | number | boolean): void => {
    runtime.sketch?.setHeatmap(Boolean(val))
  }

  const onOverviewChange = (val: string | number | boolean): void => {
    runtime.overview?.setEnabled(Boolean(val))
  }

  let snapshot: AbortController | undefined
  function cancelSnapshot() {
    snapshot?.abort()
    snapshot = undefined
  }
  onDeactivated(cancelSnapshot)
  onBeforeUnmount(cancelSnapshot)

  const takeSnapshot = async (): Promise<void> => {
    if (!runtime.olMap) {
      return
    }
    cancelSnapshot()
    const current = new AbortController()
    snapshot = current
    try {
      const url = await snapshotOlMap(runtime.olMap, current.signal)
      if (current.signal.aborted || !runtime.workspaceActive) return
      const name = (sceneName.value.trim() || 'map').replace(/[\\/:*?"<>|]/g, '_')
      downloadDataUrl(url, `${name}.png`)
      ElMessage.success(t('pages.gis.snapshot'))
    } catch {
      if (!current.signal.aborted) ElMessage.error(t('c6Gis3d.snapshotFailed'))
    } finally {
      if (snapshot === current) snapshot = undefined
    }
  }

  const exportGeoJson = (): void => {
    const name = (sceneName.value.trim() || 'scene').replace(/[\\/:*?"<>|]/g, '_')
    downloadGisText(toSketchGeoJson(featureRows.value), `${name}.geojson`, 'application/geo+json')
  }

  let importSeq = 0
  const onImportFile = async (ev: Event): Promise<void> => {
    const generation = runtime.loadGeneration
    const input = ev.target as HTMLInputElement
    const file = input.files?.[0]
    input.value = ''
    if (!file) return
    const seq = ++importSeq
    const current = () =>
      seq === importSeq &&
      runtime.workspaceActive &&
      generation === runtime.loadGeneration &&
      !sceneLoading.value
    let parsed: unknown
    try {
      parsed = JSON.parse(await file.text())
    } catch {
      if (current()) ElMessage.error(t('pages.gis.importFail'))
      return
    }
    if (!current()) return
    const features = featuresFromImportJson(parsed)
    if (!features.length) {
      ElMessage.warning(t('pages.gis.importEmpty'))
      return
    }
    if (featureRows.value.length) {
      try {
        await ElMessageBox.confirm(t('pages.gis.importReplaceConfirm'), t('pages.gis.importJson'), {
          type: 'warning'
        })
      } catch {
        return
      }
    }
    if (!current()) return
    renderSketch(features)
    resetHistory()
    sceneDocument.value.revision++
    void refreshCesiumSketch()
    ElMessage.success(t('pages.gis.imported', { n: features.length }))
  }

  return { onToolChange, onMoreTool, fileRef, onImportFile, trackModuleOn }
}

export const capTool = (code: GisDrawTool): string => {
  if (code === 'measureLength') return 'MeasureLength'
  if (code === 'measureArea') return 'MeasureArea'
  return `${code.charAt(0).toUpperCase()}${code.slice(1)}`
}
