import type { WorkspaceMap } from './useWorkspaceMap'
import { useI18n } from 'vue-i18n'
import { computed, ref } from 'vue'
import { ElMessageBox } from 'element-plus'
import type { GisSketchFeature } from '@/gis/types'

export function useSketchHistory(
  map: WorkspaceMap,
  refreshCesiumSketch: () => Promise<void>,
  onWorkspacePage: () => boolean
) {
  const { t } = useI18n()

  const {
    runtime,
    baseProvider,
    lastProvider,
    sceneDocument,
    sceneLoading,
    selectedId,
    featureRows
  } = map
  const featureUndo = ref(false)
  const featureRedo = ref(false)
  const canUndo = computed(() => map.sketchDraft?.value?.canUndo ?? featureUndo.value)
  const canRedo = computed(() => map.sketchDraft?.value?.canRedo ?? featureRedo.value)
  // OL 在 importFeatures 时清空自己的投影历史。工作台只保存 WGS84 编辑快照，
  // 导入、选中和重投影的通知不能被当作编辑，也不能截断重做分支。
  const past: GisSketchFeature[][] = []
  const future: GisSketchFeature[][] = []
  let renderingSketch = false
  let projectedSketch = '[]'
  let gestureStarted = false
  let gestureRecorded = false

  const beginGesture = () => {
    if (!runtime.workspaceActive) return
    gestureStarted = true
    gestureRecorded = false
  }

  const endGesture = () => {
    gestureStarted = false
    gestureRecorded = false
  }

  const syncHistory = (): void => {
    featureUndo.value = past.length > 0
    featureRedo.value = future.length > 0
    selectedId.value = runtime.sketch?.selectedId()
  }

  const syncSketchState = (): void => {
    if (renderingSketch || !runtime.sketch) return
    const features = runtime.sketch.exportFeatures(lastProvider.value)
    const encoded = JSON.stringify(features)
    if (encoded !== projectedSketch) {
      if (!gestureRecorded) {
        past.push(featureRows.value)
        if (past.length > 40) past.shift()
        gestureRecorded = gestureStarted
      }
      future.length = 0
      projectedSketch = encoded
      featureRows.value = features
      void refreshCesiumSketch()
      sceneDocument.value.revision++
    }
    syncHistory()
  }

  const renderSketch = (features: GisSketchFeature[], selection?: string): void => {
    renderingSketch = true
    try {
      runtime.sketch?.importFeatures(features, baseProvider.value)
      runtime.sketch?.selectById(selection)
      // 记录引擎回读值用于去重，避免每次切换供应商都把坐标舍入误差写回文档。
      projectedSketch = JSON.stringify(runtime.sketch?.exportFeatures(baseProvider.value) ?? [])
      featureRows.value = features
    } finally {
      renderingSketch = false
    }
    syncHistory()
  }

  const stepHistory = (direction: 'undo' | 'redo'): void => {
    if (sceneLoading.value) return
    if (map.sketchDraft?.value) {
      if (direction === 'undo') runtime.sketch?.undoVertex?.()
      else runtime.sketch?.redoVertex?.()
      return
    }
    const [from, to] = direction === 'undo' ? [past, future] : [future, past]
    const features = from.pop()
    if (!features) return
    to.push(featureRows.value)
    renderSketch(features)
    sceneDocument.value.revision++
    void refreshCesiumSketch()
  }

  const onSketchKey = (ev: KeyboardEvent): void => {
    if (!runtime.workspaceActive || !runtime.olMap || sceneLoading.value || !onWorkspacePage())
      return
    const el = ev.target as HTMLElement | null
    const tag = el?.tagName
    if (tag === 'INPUT' || tag === 'TEXTAREA' || el?.isContentEditable) {
      return
    }
    const meta = ev.ctrlKey || ev.metaKey
    if (meta && ev.key.toLowerCase() === 'z' && !ev.shiftKey) {
      ev.preventDefault()
      stepHistory('undo')
      return
    }
    if (meta && (ev.key.toLowerCase() === 'y' || (ev.key.toLowerCase() === 'z' && ev.shiftKey))) {
      ev.preventDefault()
      stepHistory('redo')
    }
  }

  const clearSketch = async (): Promise<void> => {
    const generation = runtime.loadGeneration
    try {
      await ElMessageBox.confirm(t('pages.gis.featClearConfirm'), t('pages.gis.featClearTitle'), {
        type: 'warning'
      })
    } catch {
      return
    }
    if (generation !== runtime.loadGeneration || sceneLoading.value) return
    beginGesture()
    runtime.sketch?.clear()
    endGesture()
  }

  function resetHistory() {
    past.length = future.length = 0
    syncHistory()
  }

  return {
    beginGesture,
    endGesture,
    syncSketchState,
    renderSketch,
    resetHistory,
    stepHistory,
    canUndo,
    canRedo,
    clearSketch,
    onSketchKey
  }
}
