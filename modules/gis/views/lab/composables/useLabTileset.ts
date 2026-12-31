import { nextTick, onScopeDispose, ref, watch } from 'vue'
import { useI18n } from 'vue-i18n'
import { useRuntimePalette } from '@/utils/ui/runtimePalette'
import { fetchGisStatus } from '../../../api'
import { rememberedOrFirst } from '@/gis/preferProvider'
import { isWebglAvailable } from '@/gis/olOverlay'
import { parseTilesetSpec } from '@/gis/raster'
import { createMapLifetime } from '@/gis/mapLifetime'
import type { CesiumMod, CesiumViewer, TilesetPick } from '@/gis/cesiumMap'

export function useLabTileset() {
  const { t } = useI18n()
  const palette = useRuntimePalette()
  const cesiumHost = ref<HTMLElement>()
  const loading3d = ref(false)
  const webgl3dError = ref('')
  const pick3d = ref<TilesetPick | undefined>()
  let cesiumMod: CesiumMod | undefined
  let cesiumViewer: CesiumViewer | undefined
  let sceneResources: ReturnType<typeof createMapLifetime> | undefined
  let sceneSeq = 0
  const disposeCesium = (): void => {
    sceneSeq++
    loading3d.value = false
    webgl3dError.value = ''
    pick3d.value = undefined
    sceneResources?.dispose()
    sceneResources = undefined
    cesiumViewer = undefined
  }
  onScopeDispose(disposeCesium)

  /** 三维示例暗黑模式画布与底图降亮，避免 OSM 浅米白底图在暗黑界面下刺眼 */
  const applyCesiumTheme = (): void => {
    if (!cesiumMod || !cesiumViewer) {
      return
    }
    const dark = palette.value.dark
    const bg = cesiumMod.Color.fromCssColorString(palette.value.backdrop)
    cesiumViewer.scene.backgroundColor = bg
    if (cesiumViewer.scene.globe) {
      cesiumViewer.scene.globe.baseColor = bg
    }
    const layers = cesiumViewer.imageryLayers
    for (let i = 0; i < layers.length; i++) {
      const layer = layers.get(i)
      layer.alpha = dark ? 0.16 : 1
      layer.brightness = dark ? 0.35 : 1
      layer.saturation = dark ? 0.45 : 1
    }
    cesiumViewer.scene.requestRender()
  }

  watch(palette, () => applyCesiumTheme())
  /** 三维示例：先探测 WebGL，不可用时给中文降级卡片而非让 Cesium 弹英文阻塞弹窗 */
  const renderTileset = async (data: unknown, title: string): Promise<void> => {
    disposeCesium()
    const seq = sceneSeq
    const stale = (): boolean => seq !== sceneSeq || !cesiumHost.value
    webgl3dError.value = ''
    const spec = parseTilesetSpec(data)
    if (!spec) {
      webgl3dError.value = t('pages.gis.tilesetFailed', { name: title })
      return
    }
    await nextTick()
    if (stale()) {
      return
    }
    if (!isWebglAvailable()) {
      webgl3dError.value = t('pages.gis.webgl3dUnavailable')
      return
    }
    loading3d.value = true
    const resources = createMapLifetime()
    sceneResources = resources
    let stage = 'reliability.network'
    let committed = false
    try {
      const api = await import('@/gis/cesiumMap')
      if (stale()) return
      const mod = cesiumMod ?? (await api.loadCesium())
      if (stale()) return
      stage = 'pages.gis.webgl3dUnavailable'
      const viewer = api.createCesiumViewer(cesiumHost.value!, mod)
      resources.own(() => {
        if (!viewer.isDestroyed()) viewer.destroy()
      })
      resources.own(() => api.releaseCesiumResources(viewer))
      stage = 'reliability.network'
      const provider = rememberedOrFirst((await fetchGisStatus()).providers)
      if (stale()) return
      stage = 'reliability.basemap'
      api.applyCesiumBasemap(mod, viewer, provider, 'img_label')
      stage = 'reliability.model'
      const tileset = await api.loadCesiumTileset(mod, viewer, spec, () => !stale())
      if (stale() || !tileset) return
      const handler = new mod.ScreenSpaceEventHandler(viewer.canvas)
      resources.own(() => handler.destroy())
      handler.setInputAction((movement: { position: import('cesium').Cartesian2 }) => {
        if (stale() || viewer !== cesiumViewer) return
        const picked = viewer.scene.pick(movement.position)
        pick3d.value = api.readTilesetPick(mod, picked)
      }, mod.ScreenSpaceEventType.LEFT_CLICK)
      api.flyToCesiumTileset(mod, viewer, tileset)
      cesiumMod = mod
      cesiumViewer = viewer
      applyCesiumTheme()
      committed = true
    } catch (error) {
      if (!stale()) {
        const network = error instanceof Error && /network|fetch|timeout/i.test(error.message)
        webgl3dError.value = t(network ? 'reliability.network' : stage)
      }
    } finally {
      if (!committed) {
        resources.dispose()
        if (sceneResources === resources) {
          sceneResources = undefined
          cesiumViewer = undefined
        }
      }
      if (seq === sceneSeq) loading3d.value = false
    }
  }

  return { cesiumHost, loading3d, webgl3dError, pick3d, renderTileset, disposeCesium }
}
