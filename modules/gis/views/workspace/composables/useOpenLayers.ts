import type { EventsKey } from 'ol/events'
import { unByKey } from 'ol/Observable'
import type { WorkspaceMap } from './useWorkspaceMap'
import { useI18n } from 'vue-i18n'
import { nextTick, ref } from 'vue'
import { DEFAULT_SCENE } from '@/gis/types'
import { attachOlOverlays } from '@/gis/olOverlay'
import { attachOverview } from '@/gis/olOverview'
import { rememberGisProvider, rememberedOrFirst } from '@/gis/preferProvider'
import { fetchGisReverse } from '../../../api'
import type { useSketchHistory } from './useSketchHistory'
import type { useCesiumViewer } from './useCesiumViewer'
import type { useWorkspaceLayers } from './useWorkspaceLayers'

export function useOpenLayers(
  workspace: WorkspaceMap,
  history: Pick<ReturnType<typeof useSketchHistory>, 'syncSketchState' | 'renderSketch'>,
  viewer: Pick<ReturnType<typeof useCesiumViewer>, 'applyCesiumBackdrop'>,
  layers: Pick<ReturnType<typeof useWorkspaceLayers>, 'applyOverlays'>,
  bindResize: () => void
) {
  const { t } = useI18n()

  const {
    runtime,
    lifetime,
    olHost,
    baseProvider,
    baseStyle,
    lastProvider,
    tool,
    placeText,
    mapReady,
    status,
    hasReadyProvider,
    sceneLoading,
    sceneDocument,
    currentOverlayRefs,
    featureRows,
    selectedId
  } = workspace
  const { syncSketchState, renderSketch } = history
  const { applyCesiumBackdrop } = viewer
  const { applyOverlays } = layers
  const cursorText = ref('')
  let pointerKey: EventsKey | undefined
  let clickKey: EventsKey | undefined
  let olGeneration = 0
  let reverseSeq = 0

  const bindPointer = (): void => {
    if (!runtime.olMap || !runtime.olApi || pointerKey) return
    pointerKey = runtime.olMap.on('pointermove', (evt) => {
      if (evt.dragging || !runtime.olMap || !runtime.olApi) return
      const wgs = runtime.olApi.pointerWgs84(runtime.olMap, evt.pixel, baseProvider.value)
      cursorText.value = wgs
        ? `${t('pages.gis.cursorWgs84')} ${wgs[0].toFixed(6)}, ${wgs[1].toFixed(6)}`
        : ''
    })
  }

  const bindMapClick = (): void => {
    if (!runtime.olMap || !runtime.olApi || clickKey) return
    clickKey = runtime.olMap.on('singleclick', (evt) => {
      if (!runtime.olMap || !runtime.olApi) return
      if (tool.value !== 'pan' && tool.value !== 'select') return
      const seq = ++reverseSeq
      let hit = ''
      runtime.olMap.forEachFeatureAtPixel(evt.pixel, (feat) => {
        const id = String(feat.getId() ?? feat.get('mugsunId') ?? '')
        if (id) {
          hit = id
          return true
        }
        return undefined
      })
      if (hit) {
        runtime.sketch?.selectById(hit)
        return
      }
      if (tool.value !== 'pan') return
      const wgs = runtime.olApi.pointerWgs84(runtime.olMap, evt.pixel, baseProvider.value)
      if (!wgs) return
      const generation = runtime.loadGeneration
      const provider = baseProvider.value
      const current = () =>
        seq === reverseSeq &&
        generation === runtime.loadGeneration &&
        runtime.workspaceActive &&
        provider === baseProvider.value &&
        tool.value === 'pan'
      void fetchGisReverse(wgs[0], wgs[1], baseProvider.value)
        .then((rev) => {
          if (!current()) return
          placeText.value = [rev.address, rev.poi].filter(Boolean).join(' · ')
        })
        .catch(() => {
          if (current()) placeText.value = ''
        })
    })
  }

  // Reuse only the imported modules, so activation can restore keyboard handling synchronously.
  let engines:
    | {
        engine: typeof import('@/gis/olMap')
        sketchApi: typeof import('@/gis/olSketch')
      }
    | undefined
  const ensureOl = async (): Promise<void> => {
    const host = olHost.value
    if (runtime.olMap || !host || !runtime.workspaceActive || !lifetime.alive()) return
    const generation = olGeneration
    const [engine, sketchApi] = await Promise.all([
      import('@/gis/olMap'),
      import('@/gis/olSketch'),
      import('ol/ol.css')
    ])
    if (
      !runtime.workspaceActive ||
      generation !== olGeneration ||
      !lifetime.alive() ||
      host !== olHost.value ||
      runtime.olMap
    )
      return
    engines = { engine, sketchApi }
    mountOl()
  }

  function mountOl() {
    const host = olHost.value
    if (!engines || !host || runtime.olMap || !runtime.workspaceActive || !lifetime.alive()) return
    const { engine, sketchApi } = engines
    runtime.olApi = engine
    runtime.olMap = runtime.olApi.createOlMap(host, DEFAULT_SCENE.view2d, baseProvider.value)
    runtime.sketch = sketchApi.attachOlSketch(runtime.olMap, () => lastProvider.value)
    runtime.sketch.onDraftChange?.((draft) => {
      workspace.sketchDraft.value = draft
    })
    runtime.overlays = attachOlOverlays(runtime.olMap)
    runtime.overview = attachOverview(runtime.olMap)
    runtime.sketch.onChange(syncSketchState)
    runtime.olApi.applyOlBasemap(runtime.olMap, baseProvider.value, baseStyle.value)
    bindPointer()
    bindMapClick()
    bindResize()
    mapReady.value = true
  }

  const applyBasemap = (): void => {
    if (runtime.olMap && runtime.olApi) {
      runtime.olApi.applyOlBasemap(runtime.olMap, baseProvider.value, baseStyle.value)
    }
    if (runtime.cesiumMod && runtime.cesiumViewer && runtime.cesiumApi) {
      runtime.cesiumApi.applyCesiumBasemap(
        runtime.cesiumMod,
        runtime.cesiumViewer,
        baseProvider.value,
        baseStyle.value
      )
      applyCesiumBackdrop()
    }
  }

  const pickDefaultProvider = (): void => {
    const code = rememberedOrFirst(status.value.providers)
    if (hasReadyProvider.value) {
      baseProvider.value = code
      lastProvider.value = code
      rememberGisProvider(code)
    }
  }

  const onBasemapChange = (): void => {
    if (sceneLoading.value) return
    sceneDocument.value.revision++
    if (baseProvider.value === lastProvider.value) {
      applyBasemap()
      return
    }
    const view2d =
      runtime.olMap && runtime.olApi
        ? runtime.olApi.readOlView(runtime.olMap, lastProvider.value)
        : { ...DEFAULT_SCENE.view2d }
    applyBasemap()
    if (runtime.olMap && runtime.olApi) {
      runtime.olApi.setOlView(runtime.olMap, view2d, baseProvider.value)
    }
    lastProvider.value = baseProvider.value
    renderSketch(featureRows.value, selectedId.value)
    rememberGisProvider(baseProvider.value)
    void applyOverlays(currentOverlayRefs())
  }

  const bootMap = async (): Promise<void> => {
    const generation = olGeneration
    pickDefaultProvider()
    await nextTick()
    if (generation !== olGeneration) return
    await ensureOl()
  }

  function disposeOl(suspend = false) {
    ++olGeneration
    ++reverseSeq
    if (pointerKey) unByKey(pointerKey)
    if (clickKey) unByKey(clickKey)
    pointerKey = clickKey = undefined
    cursorText.value = ''
    mapReady.value = false
    if (runtime.olMap) runtime.overlays?.destroy()
    // Keep the inert interface for observers while cached. destroy drops its map and slots.
    if (!suspend) {
      runtime.overlays = undefined
      engines = undefined
    }
    runtime.overview?.destroy()
    runtime.overview = undefined
    runtime.sketch?.destroy()
    runtime.sketch = undefined
    if (runtime.olMap && runtime.olApi && 'disposeOlMap' in runtime.olApi) {
      runtime.olApi.disposeOlMap(runtime.olMap)
    } else {
      runtime.olMap?.setTarget(undefined)
      runtime.olMap?.dispose?.()
    }
    runtime.olMap = undefined
    runtime.olApi = undefined
  }

  return { cursorText, bootMap, mountOl, onBasemapChange, disposeOl }
}
