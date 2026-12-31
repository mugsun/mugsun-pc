<template>
  <div class="gis-lab-play">
    <div class="gis-lab-stage">
      <GisBasemapEmpty
        controlled
        :status="mapStatus"
        :loading="mapLoading"
        :error="mapError"
        @retry="retryMap"
      />
      <GisTileErrorHint :host="is3d ? cesiumHost : mapHost" />
      <div
        v-show="!is3d"
        ref="mapHost"
        class="gis-map"
        v-loading="sceneLoading && !is3d && !mapLoading && !mapError"
      ></div>
      <div v-if="is3d" ref="cesiumHost" class="gis-map gis-map--3d">
        <div v-if="loading3d || (sceneLoading && !mapLoading && !mapError)" class="gis-loading">{{
          $t('pages.gis.load3d')
        }}</div>
        <div v-else-if="webgl3dError" class="gis-3d-fallback" role="status">
          <ElAlert :title="webgl3dError" type="warning" :closable="false" show-icon />
          <ElButton data-gate-action="query" size="small" @click="mountScene">{{
            $t('common.session.retry')
          }}</ElButton>
        </div>
      </div>
      <aside v-if="is3d && pick3d" class="gis-hud gis-lab-pick" data-test="lab-3d-pick">
        <strong>{{ $t('pages.gis.tilesetPick') }}</strong>
        <ul>
          <li v-for="item in pick3d.properties" :key="item.key">
            <span class="gis-pick-key">{{ item.key }}</span>
            <span>{{ item.value }}</span>
          </li>
        </ul>
      </aside>
      <div class="gis-lab-top">
        <div v-if="sceneFailed" class="gis-hud gis-lab-float" role="alert">
          <span>{{ $t('common.session.loadFailed') }}</span>
          <ElButton data-gate-action="query" size="small" @click="mountScene">{{
            $t('common.session.retry')
          }}</ElButton>
        </div>
        <p v-else-if="hint" class="gis-hud gis-lab-float">{{ hint }}</p>
        <div class="gis-hud gis-hud-tr gis-lab-chip">
          <strong>{{ meta?.title || code }}</strong>
          <span>{{ meta?.summary }}</span>
          <ElButton
            data-gate-action="edit"
            size="small"
            type="primary"
            plain
            @click="srcOpen = true"
            ><ArtSvgIcon icon="ri:code-box-line" class="btn-icon" />{{
              $t('pages.gis.labCode')
            }}</ElButton
          >
        </div>
      </div>
      <TrajectoryHud v-if="code === 'playback' && !sceneLoading && !sceneFailed" :player="player" />
      <LabToolPanel
        v-else-if="!sceneLoading && !sceneFailed"
        v-model:measure-mode="measureMode"
        :code="code"
        :tools="tools"
        @reset="resetMeasure"
      />
    </div>
    <LabSourceDrawer
      v-model="srcOpen"
      v-model:tab="tab"
      v-model:expanded="jsonOpen"
      :code="code"
      :meta="meta"
      :payload="payload"
      :lines="lines"
      :hits="hits"
    />
  </div>
</template>

<script setup lang="ts">
  import GisBasemapEmpty from '../../components/GisBasemapEmpty.vue'
  import GisTileErrorHint from '../../components/GisTileErrorHint.vue'

  import { computed, nextTick, ref, watch } from 'vue'
  import { unByKey } from 'ol/Observable'
  import type { EventsKey } from 'ol/events'
  import LabSourceDrawer from './LabSourceDrawer.vue'
  import LabToolPanel from './LabToolPanel.vue'
  import { useLabTools } from './composables/useLabTools'
  import { useLabTileset } from './composables/useLabTileset'
  import { useLabMap } from '@/gis/useLabMap'
  import { useI18n } from 'vue-i18n'
  import { onBeforeRouteLeave } from 'vue-router'
  import Feature from 'ol/Feature'
  import { circular } from 'ol/geom/Polygon'
  import VectorLayer from 'ol/layer/Vector'
  import VectorSource from 'ol/source/Vector'
  import Draw from 'ol/interaction/Draw'
  import { getArea, getLength } from 'ol/sphere'
  import { Style, Stroke, Fill } from 'ol/style'
  import type Geometry from 'ol/geom/Geometry'
  import LineString from 'ol/geom/LineString'
  import Polygon from 'ol/geom/Polygon'
  import { fetchGisAnalyze, fetchGisDemo, fetchGisReverse, type GisDemoMeta } from '../../api'
  import { collectionToSketch } from '@/gis/olOverlay'
  import { fitClusterFeatures, playTrack } from './labMapActions'
  import { useTrajectoryPlayer } from './composables/useTrajectoryPlayer'
  import TrajectoryHud from './TrajectoryHud.vue'
  import { haversineMeters, type LabMapBag } from '@/gis/labBoot'
  import { pointerWgs84 } from '@/gis/olMap'
  import { toDisplayLonLat } from '@/gis/coord'
  import { useRuntimePalette } from '@/utils/ui/runtimePalette'
  import { asArray } from 'ol/color'

  const props = defineProps<{ code: string; catalog: GisDemoMeta[] }>()
  const { t } = useI18n()
  const palette = useRuntimePalette()
  const measurementStyle = computed(() => {
    const color = palette.value.primary
    return new Style({
      stroke: new Stroke({ color, width: 2 }),
      fill: new Fill({ color: [...asArray(color).slice(0, 3), 0.12] })
    })
  })
  const payload = ref<unknown>(null)
  const jsonOpen = ref(false)
  const srcOpen = ref(false)
  const tab = ref('code')
  const player = useTrajectoryPlayer()
  const measureMode = ref<'length' | 'area'>('length')
  const lines = ref<string[]>([])
  const hits = ref<string[]>([])
  let bag: LabMapBag | undefined
  let draw: Draw | undefined
  let measureSource: VectorSource | undefined
  let extraLayer: VectorLayer | undefined
  let rawCollection: unknown
  const RADIUS_M = 800

  let sceneSeq = 0
  let clickSeq = 0
  let clickKey: EventsKey | undefined
  const sceneFailed = ref(false)
  const sceneLoading = ref(true)
  const { cesiumHost, loading3d, webgl3dError, pick3d, renderTileset, disposeCesium } =
    useLabTileset()
  const tools = useLabTools(
    () => bag,
    () => meta.value?.title || props.code,
    payload,
    lines
  )
  watch(palette, () => extraLayer?.changed())

  const meta = computed(() =>
    Array.isArray(props.catalog) ? props.catalog.find((row) => row.code === props.code) : undefined
  )
  const is3d = computed(() => uiOf(props.code) === 'tileset')
  const uiOf = (code: string): string => {
    if (meta.value?.ui) {
      return meta.value.ui
    }
    const map: Record<string, string> = {
      heat: 'heatmap',
      cluster: 'cluster',
      playback: 'playback',
      buffer: 'buffer',
      ops: 'ops',
      radius: 'radius',
      geocode: 'geocode',
      measure: 'measure',
      tiles3d: 'tileset',
      raster: 'raster',
      ingest: 'ingest'
    }
    return map[code] || 'overlay'
  }
  const hint = computed(() => {
    if (props.code === 'geocode') {
      return t('pages.gis.labHintGeocode')
    }
    if (props.code === 'radius') {
      return t('pages.gis.labHintRadius')
    }
    if (props.code === 'measure') {
      return t('pages.gis.labHintMeasure')
    }
    if (props.code === 'playback') {
      return t('pages.gis.labHintPlayback')
    }
    if (props.code === 'ingest') {
      return t('pages.gis.labHintIngest')
    }
    if (props.code === 'raster') {
      return t('pages.gis.labHintRaster')
    }
    return ''
  })

  function removeDraw() {
    if (!draw) return
    bag?.map.removeInteraction(draw)
    draw.dispose()
    draw = undefined
  }
  const resetMeasure = (): void => {
    measureSource?.clear()
    lines.value = []
    if (bag && measureSource) {
      removeDraw()
      bindMeasure()
    }
  }

  const bindMeasure = (): void => {
    if (!bag || !measureSource) {
      return
    }
    draw = new Draw({
      source: measureSource,
      type: measureMode.value === 'area' ? 'Polygon' : 'LineString'
    })
    draw.on('drawend', (evt) => {
      const geom = evt.feature.getGeometry() as Geometry
      if (measureMode.value === 'length' && geom instanceof LineString) {
        const m = getLength(geom)
        lines.value = [t('pages.gis.metricsLength', { n: Math.round(m) })]
      } else if (geom instanceof Polygon) {
        const area = getArea(geom)
        lines.value = [t('pages.gis.metricsArea', { n: Math.round(area) })]
      }
    })
    bag.map.addInteraction(draw)
  }

  const paintRadius = (lon: number, lat: number): void => {
    if (!bag) {
      return
    }
    extraLayer?.getSource()?.clear()
    // 审计 63：圆心先转显示坐标（高德/百度底图下与命中点同系），否则 GCJ/BD 底图下圆偏几百米；
    // circular 半径按米在球面展开，仍转回 3857 显示坐标生成
    const display = toDisplayLonLat([lon, lat], bag.provider)
    const ring = circular(display, RADIUS_M, 64)
    ring.transform('EPSG:4326', 'EPSG:3857')
    extraLayer?.getSource()?.addFeature(new Feature({ geometry: ring }))
    const points = collectionToSketch(rawCollection)
    const names = points
      .filter((f) => {
        const c = f.geometry.coordinates
        return (
          Array.isArray(c) && haversineMeters([lon, lat], [Number(c[0]), Number(c[1])]) <= RADIUS_M
        )
      })
      .map((f) => f.properties.name)
    hits.value = names
    lines.value = [t('pages.gis.labRadiusHit', { n: names.length, m: RADIUS_M })]
  }

  async function mountScene() {
    if (!bag) return
    const seq = ++sceneSeq
    sceneFailed.value = false
    sceneLoading.value = true
    try {
      await loadScene(seq)
    } catch {
      if (seq === sceneSeq) sceneFailed.value = true
    } finally {
      if (seq === sceneSeq) sceneLoading.value = false
    }
  }

  async function loadScene(seq: number) {
    const activeCode = props.code
    const ui = uiOf(activeCode)
    const isStale = (): boolean => seq !== sceneSeq || !bag

    srcOpen.value = false
    player.dispose()
    hits.value = []
    lines.value = []
    tools.resetTools()
    rawCollection = undefined
    payload.value = null
    disposeCesium()
    if (!bag) {
      return
    }
    removeDraw()
    bag.map.getView().cancelAnimations()
    bag.overlays.clear()
    bag.overlays.setCluster(false)
    extraLayer?.getSource()?.clear()
    jsonOpen.value = false
    tab.value = 'code'
    const data = await fetchGisDemo(activeCode)
    if (isStale()) {
      return
    }
    rawCollection = data
    payload.value = data
    if (ui === 'tileset') {
      await renderTileset(data, meta.value?.title || activeCode)
      return
    }
    await nextTick()
    if (isStale()) {
      return
    }
    if (ui === 'playback') {
      playTrack(bag, data, player)
      return
    }
    if (ui === 'geocode' || ui === 'measure') {
      payload.value = null
      if (ui === 'measure') {
        bindMeasure()
      }
      bag.map.updateSize()
      return
    }
    if (ui === 'raster') {
      tools.loadRaster(data)
      bag.map.updateSize()
      return
    }
    if (ui === 'ingest') {
      tools.loadSamples(data)
      bag.map.updateSize()
      return
    }
    if (ui === 'ops') {
      bag.overlays.set('lab', collectionToSketch(data), bag.provider, {
        name: meta.value?.title || activeCode,
        kind: 'vector',
        color: palette.value.sketch
      })
      bag.overlays.fit('lab')
      await tools.loadOps(data)
      return
    }
    let collection: unknown = data
    const kind: 'vector' | 'heatmap' = ui === 'heatmap' ? 'heatmap' : 'vector'
    if (ui === 'buffer') {
      const analyzed = await fetchGisAnalyze({ op: 'buffer', distance: 500, payload: data })
      if (isStale()) {
        return
      }
      collection = analyzed.collection
      payload.value = analyzed
      const area = analyzed.metrics?.areaSqMeters
      if (typeof area === 'number') {
        lines.value = [t('pages.gis.metricsArea', { n: Math.round(area) })]
      }
    }
    if (isStale()) {
      return
    }
    const sketchFeats = collectionToSketch(collection)
    bag.overlays.set('lab', sketchFeats, bag.provider, {
      name: meta.value?.title || activeCode,
      kind,
      color: ui === 'buffer' ? palette.value.buffer : palette.value.sketch
    })
    if (ui === 'cluster') {
      bag.overlays.setCluster(true)
      if (!fitClusterFeatures(bag, sketchFeats)) {
        bag.overlays.fit('lab')
      }
    } else {
      bag.overlays.fit('lab')
    }
    if (ui === 'radius') {
      paintRadius(116.475, 39.918)
    }
    bag.map.updateSize()
  }
  const onMapClick = async (pixel: number[]): Promise<void> => {
    if (!bag) {
      return
    }
    const wgs = pointerWgs84(bag.map, pixel, bag.provider)
    if (!wgs) {
      return
    }
    if (props.code === 'radius') {
      paintRadius(wgs[0], wgs[1])
      return
    }
    if (props.code === 'geocode') {
      const seq = ++clickSeq
      const scene = sceneSeq
      let info: Awaited<ReturnType<typeof fetchGisReverse>>
      try {
        info = await fetchGisReverse(wgs[0], wgs[1], bag.provider)
      } catch {
        return
      }
      if (scene !== sceneSeq || seq !== clickSeq || !bag || props.code !== 'geocode' || !info)
        return
      lines.value = [
        `${wgs[0].toFixed(6)}, ${wgs[1].toFixed(6)}`,
        info.address || [info.province, info.city, info.county, info.poi].filter(Boolean).join(' ')
      ].filter(Boolean)
      payload.value = info
      tab.value = 'data'
      srcOpen.value = true
    }
  }

  watch([() => props.code, () => uiOf(props.code)], mountScene)

  const closeOverlays = (): void => {
    srcOpen.value = false
    jsonOpen.value = false
  }

  const { mapHost, mapStatus, mapLoading, mapError, retryMap } = useLabMap(
    (created) => {
      bag = created
      measureSource = new VectorSource()
      extraLayer = new VectorLayer({
        zIndex: 22,
        source: measureSource,
        style: () => measurementStyle.value
      })
      bag.map.addLayer(extraLayer)

      clickKey = created.map.on('singleclick', (evt) => {
        if (bag === created) void onMapClick(evt.pixel)
      })
      void mountScene()
    },
    () => {
      sceneSeq++
      sceneLoading.value = true
      if (clickKey) unByKey(clickKey)
      clickKey = undefined
      closeOverlays()
      disposeCesium()
      tools.resetTools()
      player.dispose()
      removeDraw()
      measureSource?.clear()
      measureSource?.dispose()
      measureSource = extraLayer = undefined
      bag = undefined
    }
  )

  onBeforeRouteLeave(closeOverlays)
</script>

<style src="../gis-shell.css"></style>
<style scoped>
  .gis-lab-play,
  .gis-lab-stage {
    position: absolute;
    inset: 0;
  }

  .gis-loading {
    position: absolute;
    inset: 0 0 0 292px;
    z-index: 3;
    display: flex;
    align-items: center;
    justify-content: center;
    font-size: 13px;
    color: var(--el-text-color-regular);
    background: color-mix(in srgb, var(--el-bg-color) 72%, transparent);
  }

  /* 示例页缩放按钮放右下角、版权归属上方，彻底避开左侧目录与底部多格式入站/回放条 */
  .gis-lab-stage :deep(.ol-zoom) {
    inset: auto 12px 32px auto;
  }

  /* 左上角被示例导航面板占着，属性浮层放右侧信息卡下方 */
  .gis-lab-pick {
    top: 64px;
    right: 12px;
    flex-direction: column;
    align-items: stretch;
    width: 240px;
    font-size: 12px;
  }

  .gis-lab-pick ul {
    padding: 0;
    margin: 6px 0 0;
    list-style: none;
  }

  .gis-lab-pick li {
    display: flex;
    gap: 8px;
    padding: 2px 0;
  }

  .gis-lab-pick .gis-pick-key {
    flex: 0 0 76px;
    color: var(--el-text-color-secondary);
  }

  /* 顶部操作提示与示例信息卡共享一行 flex，对齐且永不碰撞 */
  .gis-lab-top {
    position: absolute;
    top: 12px;
    right: 12px;
    left: 304px;
    z-index: 5;
    display: flex;
    gap: 12px;
    align-items: flex-start;
    justify-content: flex-end;
    pointer-events: none;
  }

  .gis-lab-top > .gis-hud {
    position: static;
    inset: auto;
    pointer-events: auto;
  }

  .gis-lab-chip {
    flex: 0 1 440px;
    min-width: 0;
    max-width: 440px;
  }

  .gis-lab-chip strong {
    flex-shrink: 0;
    font-size: 14px;
  }

  .gis-lab-chip span {
    flex: 1;
    min-width: 0;
    overflow: hidden;
    text-overflow: ellipsis;
    font-size: 12px;
    color: var(--el-text-color-secondary);
    white-space: nowrap;
  }

  .gis-playbar {
    right: 54px;
    bottom: 28px;
    left: 304px;
    z-index: 5;
  }

  .gis-playbar--compact {
    right: auto;
    width: fit-content;
    max-width: calc(100% - 358px);
  }

  html.dark .gis-lab-play :deep(.el-slider__button) {
    background-color: var(--el-bg-color-overlay);
    border-color: var(--el-color-primary);
  }

  .gis-lab-float {
    flex: 0 1 420px;
    min-width: 0;
    max-width: 420px;
    margin: 0 auto 0 0;
    font-size: 12px;
    line-height: 1.45;
    color: var(--el-text-color-regular);
    text-wrap: balance;
    pointer-events: none;
  }

  .gis-lab-float[role='alert'] {
    pointer-events: auto;
  }

  .gis-3d-fallback {
    position: absolute;
    inset: 0;
    z-index: 3;
    display: flex;
    flex-direction: column;
    gap: 8px;
    align-items: center;
    justify-content: center;
    padding: 24px;
    background: var(--el-fill-color-light);
  }

  .gis-3d-fallback :deep(.el-alert) {
    max-width: 460px;
  }

  @media (width <= 768px) {
    .gis-lab-stage :deep(.ol-zoom) {
      inset: 108px 12px auto auto;
    }

    .gis-lab-top {
      right: 12px;
      left: 12px;
      flex-direction: column;
      gap: 8px;
      align-items: stretch;
    }

    .gis-lab-chip {
      flex: 0 0 auto;
      align-self: flex-end;
      max-width: calc(100% - 108px);
    }

    .gis-lab-chip span {
      display: none;
    }

    .gis-playbar {
      right: 12px;
      bottom: 28px;
      left: 12px;
    }

    .gis-playbar--compact {
      right: auto;
      max-width: calc(100% - 24px);
    }

    .gis-lab-float {
      flex: 0 0 auto;
      order: 2;
      max-width: none;
      margin: 0;
    }

    .gis-loading {
      inset: 0;
    }
  }
</style>
