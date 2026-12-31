<!-- 空间分析：全幅地图 + 左侧 HUD 运算表单。 -->
<template>
  <div class="gis-shell art-full-height">
    <div class="gis-map-shell gis-map-shell--panel">
      <GisBasemapEmpty />
      <GisTileErrorHint :host="mapHost" />
      <div ref="mapHost" class="gis-map"></div>
      <ElButton
        data-gate-ignore="shell"
        size="small"
        class="gis-mobile-toggle"
        @click="panelOpen = !panelOpen"
      >
        <ArtSvgIcon :icon="panelOpen ? 'ri:close-line' : 'ri:menu-line'" class="btn-icon" />
        {{ panelOpen ? $t('pages.gis.panelToggleClose') : $t('pages.gis.panelToggleOpen') }}
      </ElButton>
      <aside
        class="gis-hud gis-hud-panel gis-hud-panel-wide"
        :class="{ 'is-mobile-collapsed': !panelOpen }"
      >
        <p class="gis-panel-lead">{{ $t('pages.gis.analyzeHint') }}</p>
        <ElForm class="gis-analyze-form" label-position="top" size="small">
          <ElFormItem
            :label="$t('pages.gis.analyzeSource')"
            :error="attempted && !sourceId && !payload.trim() ? $t('pages.gis.analyzeEmpty') : ''"
          >
            <ElSelect v-model="sourceId" clearable filterable class="gis-w-full">
              <ElOption
                v-for="row in catalog"
                :key="row.id"
                :label="sourceLabel(row)"
                :value="String(row.id)"
              />
            </ElSelect>
          </ElFormItem>
          <ElFormItem :label="$t('pages.gis.analyzeOp')">
            <ElSelect v-model="op" class="gis-w-full">
              <ElOption
                v-for="item in ops"
                :key="item"
                :label="$t(`pages.gis.op${cap(item)}`)"
                :value="item"
              />
            </ElSelect>
          </ElFormItem>
          <ElFormItem v-if="op === 'buffer'" :label="$t('pages.gis.analyzeDistance')">
            <ElInputNumber
              v-model="distance"
              :min="10"
              :max="200000"
              :step="10"
              controls-position="right"
              class="gis-w-full"
            />
          </ElFormItem>
          <ElFormItem v-if="op === 'simplify'" :label="$t('pages.gis.analyzeTolerance')">
            <ElInputNumber
              v-model="tolerance"
              :min="0"
              :max="1"
              :step="0.0001"
              controls-position="right"
              class="gis-w-full"
            />
          </ElFormItem>
          <ElFormItem
            v-if="needsOther"
            :label="$t('pages.gis.analyzeOther')"
            required
            :error="attempted && !otherId ? $t('pages.gis.analyzeOtherRequired') : ''"
          >
            <ElSelect v-model="otherId" clearable filterable class="gis-w-full">
              <ElOption
                v-for="row in catalog"
                :key="row.id"
                :label="sourceLabel(row)"
                :value="String(row.id)"
              />
            </ElSelect>
          </ElFormItem>
          <ElFormItem :label="$t('pages.gis.layerPayload')">
            <ElInput
              v-model="payload"
              type="textarea"
              :rows="4"
              spellcheck="false"
              :placeholder="$t('pages.gis.layerPayloadHint')"
            />
          </ElFormItem>
        </ElForm>
        <div v-if="requestFailed" role="alert" class="snapshot-warning">
          <span>{{ $t('common.session.loadFailed') }}</span>
          <ElButton data-gate-action="query" size="small" :loading="running" @click="run">
            {{ $t('common.session.retry') }}
          </ElButton>
        </div>
        <div class="gis-analyze-actions">
          <ElButton
            data-gate-action="edit"
            type="primary"
            size="small"
            :loading="running"
            @click="run"
            ><ArtSvgIcon icon="ri:play-circle-line" class="btn-icon" />{{
              $t('pages.gis.analyzeRun')
            }}</ElButton
          >
          <ElButton
            data-gate-action="edit"
            v-perm="'gis:layer:save'"
            size="small"
            :disabled="!result?.collection || stale || running"
            :loading="saving"
            @click="save"
          >
            <ArtSvgIcon icon="ri:save-line" class="btn-icon" />{{ $t('pages.gis.analyzeSave') }}
          </ElButton>
          <ElButton data-gate-action="edit" size="small" :disabled="!savedId" @click="openOnMap"
            ><ArtSvgIcon icon="ri:eye-line" class="btn-icon" />{{
              $t('pages.gis.overlay')
            }}</ElButton
          >
          <ElButton data-gate-action="query" size="small" @click="reset"
            ><ArtSvgIcon icon="ri:refresh-line" class="btn-icon" />{{
              $t('common.reset')
            }}</ElButton
          >
        </div>
        <GisSkippedHint :count="skipped" />
      </aside>
      <section
        v-if="completed"
        class="gis-hud gis-hud-tr gis-analyze-result"
        data-test="gis-analyze-result"
      >
        <div class="snapshot-heading">
          <ElTag size="small" effect="plain">{{ $t('c5GisDeep.analyze.snapshot') }}</ElTag>
          <strong>{{ $t('pages.gis.op' + cap(completed.snapshot.op)) }}</strong>
        </div>
        <div v-if="stale" role="alert" class="snapshot-warning">
          <span>{{ $t('c5GisDeep.analyze.stale') }}</span>
          <ElButton data-gate-action="query" size="small" :loading="running" @click="run">
            {{ $t('c5GisDeep.analyze.rerun') }}
          </ElButton>
        </div>
        <div v-for="item in metricsText" :key="item" class="gis-analyze-metric" :title="item">{{
          item
        }}</div>
        <ElButton data-gate-action="export" size="small" @click="exportResult">
          {{ $t('c5GisDeep.analyze.export') }}
        </ElButton>
      </section>
      <GisCoach>{{ $t('pages.gis.analyzeCoach') }}</GisCoach>
    </div>
  </div>
</template>

<script setup lang="ts">
  import {
    createAnalyzeSnapshot,
    isAnalyzeSnapshotStale,
    serializeAnalyzeGeoJson,
    type AnalyzeInput
  } from './analyzeSnapshot'
  import { useRuntimePalette } from '@/utils/ui/runtimePalette'
  import GisBasemapEmpty from '../../components/GisBasemapEmpty.vue'
  import GisTileErrorHint from '../../components/GisTileErrorHint.vue'
  import GisCoach from '../../components/GisCoach.vue'
  import GisSkippedHint from '../../components/GisSkippedHint.vue'
  import { metricsSkippedCount, skippedCount } from '@/gis/skippedHint'
  import { computed, nextTick, onActivated, onBeforeUnmount, onMounted, ref, shallowRef } from 'vue'
  import { useI18n } from 'vue-i18n'
  import { useRouter } from 'vue-router'
  import { ElMessage } from 'element-plus'
  import {
    fetchGisAnalyze,
    fetchGisLayerList,
    fetchGisStatus,
    fetchSaveGisLayer,
    type GisAnalyzeResult,
    type GisLayerRow
  } from '../../api'
  import { createEmpty, extendCoordinate, isEmpty } from 'ol/extent'
  import { fromLonLat } from 'ol/proj'
  import { toDisplayLonLat } from '@/gis/coord'
  import { collectionToSketch } from '@/gis/olOverlay'
  import { useMapLifetime } from '@/gis/mapLifetime'
  import { bootLabMap, type LabMapBag } from '@/gis/labBoot'
  import { rememberedOrFirst } from '@/gis/preferProvider'

  defineOptions({ name: 'GisAnalyze' })

  const OPS = [
    'buffer',
    'centroid',
    'bbox',
    'area',
    'length',
    'distance',
    'intersects',
    'contains',
    'union',
    'difference',
    'simplify',
    'convexHull'
  ] as const

  const { t } = useI18n()
  const palette = useRuntimePalette()
  const router = useRouter()
  const catalog = ref<GisLayerRow[]>([])
  const sourceId = ref('')
  const otherId = ref('')
  const op = ref<(typeof OPS)[number]>('buffer')
  const distance = ref(500)
  const tolerance = ref(0.0001)
  const payload = ref('')
  const attempted = ref(false)
  const requestFailed = ref(false)
  const running = ref(false)
  const saving = ref(false)
  const input = computed<AnalyzeInput>(() => ({
    op: op.value,
    sourceId: sourceId.value,
    otherId: otherId.value,
    distance: distance.value,
    tolerance: tolerance.value,
    payload: payload.value
  }))
  const completed = shallowRef<{ result: GisAnalyzeResult; snapshot: Readonly<AnalyzeInput> }>()
  const result = computed(() => completed.value?.result ?? null)
  const stale = computed(() => isAnalyzeSnapshotStale(completed.value?.snapshot, input.value))
  let requestSeq = 0
  const skipped = computed(() => skippedCount(result.value))
  const savedId = ref<string | number | undefined>()
  const mapHost = ref<HTMLElement>()
  const panelOpen = ref(false)
  const ops = OPS
  const lifetime = useMapLifetime()
  let bag: LabMapBag | undefined

  const needsOther = computed(() =>
    ['distance', 'intersects', 'contains', 'difference'].includes(op.value)
  )

  const cap = (raw: string): string => raw.charAt(0).toUpperCase() + raw.slice(1)

  const sourceLabel = (row: GisLayerRow): string =>
    `${row.name}${row.featureCount ? ` (${row.featureCount})` : ''}`

  const parsePayload = (text: string): unknown => {
    const raw = text.trim()
    if (!raw) {
      return undefined
    }
    if (raw.startsWith('{') || raw.startsWith('[')) {
      return JSON.parse(raw)
    }
    return raw
  }

  const metricsText = computed(() => {
    const m = result.value?.metrics
    if (!m) {
      return []
    }
    const out: string[] = []
    if (m.count != null) {
      out.push(t('pages.gis.metricsCount', { n: m.count }, Number(m.count)))
    }
    if (typeof m.areaSqMeters === 'number') {
      out.push(t('pages.gis.metricsArea', { n: Math.round(m.areaSqMeters) }))
    }
    if (typeof m.lengthMeters === 'number') {
      out.push(t('pages.gis.metricsLength', { n: Math.round(m.lengthMeters) }))
    }
    if (typeof m.distanceMeters === 'number') {
      out.push(t('pages.gis.metricsDistance', { n: Math.round(m.distanceMeters) }))
    }
    const notCounted = metricsSkippedCount(result.value)
    if (notCounted > 0) {
      out.push(t('pages.gis.metricsSkipped', { n: notCounted }, notCounted))
    }
    if (m.intersects != null) {
      out.push(`${t('pages.gis.opIntersects')}: ${m.intersects}`)
    }
    if (m.contains != null) {
      out.push(`${t('pages.gis.opContains')}: ${m.contains}`)
    }
    return out
  })

  const walkCoords = (coords: unknown, visit: (lon: number, lat: number) => void): void => {
    if (!Array.isArray(coords) || !coords.length) {
      return
    }
    if (typeof coords[0] === 'number' && typeof coords[1] === 'number') {
      visit(coords[0], coords[1])
      return
    }
    for (const item of coords) {
      walkCoords(item, visit)
    }
  }

  const preview = (operation: string): void => {
    if (!bag) {
      return
    }
    bag.overlays.clear()
    const feats = collectionToSketch(result.value?.collection)
    bag.overlays.set('analyze-preview', feats, bag.provider, {
      name: t(`pages.gis.op${cap(operation)}`),
      kind: 'vector',
      color: palette.value.buffer
    })
    const extent = createEmpty()
    for (const feat of feats) {
      walkCoords(feat.geometry?.coordinates, (lon, lat) => {
        extendCoordinate(extent, fromLonLat(toDisplayLonLat([lon, lat], bag!.provider)))
      })
    }
    if (!isEmpty(extent)) {
      const narrow = typeof window !== 'undefined' && window.innerWidth <= 768
      bag.map.getView().fit(extent, {
        padding: narrow ? [80, 24, 96, 24] : [88, 48, 96, 352],
        maxZoom: 16,
        duration: 280
      })
    } else {
      bag.overlays.fit('analyze-preview')
    }
    bag.map.updateSize()
  }

  const run = async (): Promise<void> => {
    if (running.value) return
    attempted.value = true
    requestFailed.value = false
    // 在请求前捕获输入，等待期间的修改不会混入返回结果。
    const snapshot = createAnalyzeSnapshot(input.value)
    const body: Record<string, unknown> = {
      op: snapshot.op,
      distance: snapshot.distance,
      tolerance: snapshot.tolerance
    }
    let pasted: unknown
    try {
      pasted = parsePayload(snapshot.payload)
    } catch {
      ElMessage.warning(t('pages.gis.layerBadPayload'))
      return
    }
    if (pasted !== undefined) {
      body.payload = pasted
    } else if (snapshot.sourceId) {
      body.layerId = snapshot.sourceId
    } else {
      ElMessage.warning(t('pages.gis.analyzeEmpty'))
      return
    }
    if (needsOther.value) {
      if (!snapshot.otherId) {
        ElMessage.warning(t('pages.gis.analyzeOtherRequired'))
        return
      }
      body.otherLayerId = snapshot.otherId
    }
    const seq = ++requestSeq
    running.value = true
    try {
      const response = await fetchGisAnalyze(body)
      if (seq !== requestSeq || !lifetime.alive()) return
      completed.value = { result: response, snapshot }
      savedId.value = undefined
      preview(snapshot.op)
    } catch {
      if (seq === requestSeq && lifetime.alive()) requestFailed.value = true
    } finally {
      if (seq === requestSeq) running.value = false
    }
  }

  const exportResult = () => {
    const output = completed.value
    if (!output) return
    try {
      const content = serializeAnalyzeGeoJson(output.result)
      const file = new Blob([content], { type: 'application/geo+json;charset=utf-8' })
      const anchor = document.createElement('a')
      const url = URL.createObjectURL(file)
      try {
        anchor.href = url
        anchor.download = `analysis-${output.snapshot.op}.geojson`
        document.body.appendChild(anchor)
        anchor.click()
      } finally {
        anchor.remove()
        setTimeout(() => URL.revokeObjectURL(url), 0)
      }
    } catch {
      ElMessage.error(t('c5GisDeep.analyze.exportError'))
    }
  }

  const save = async (): Promise<void> => {
    const current = completed.value
    if (!current?.result.collection || stale.value || running.value) {
      return
    }
    saving.value = true
    try {
      const row = await fetchSaveGisLayer({
        name: `${t(`pages.gis.op${cap(current.snapshot.op)}`)}-${Date.now().toString().slice(-6)}`,
        kind: 'vector',
        payload: current.result.collection
      })
      if (completed.value === current) savedId.value = row.id
      const list = (await fetchGisLayerList()) ?? []
      catalog.value = list.filter(
        (item) => item.kind !== 'xyz' && item.kind !== 'wms' && item.kind !== '3dtiles'
      )
    } catch {
      /* HTTP 拦截器已提示 */
    } finally {
      saving.value = false
    }
  }

  const openOnMap = (): void => {
    if (!savedId.value) {
      ElMessage.warning(t('pages.gis.analyzeSaveFirst'))
      return
    }
    router.push({ path: '/gis/workspace', query: { layerId: String(savedId.value) } })
  }

  const reset = (): void => {
    sourceId.value = ''
    otherId.value = ''
    payload.value = ''
    distance.value = 500
    tolerance.value = 0.0001
    requestSeq++
    attempted.value = false
    requestFailed.value = false
    running.value = false
    completed.value = undefined
    savedId.value = undefined
    bag?.overlays.clear()
  }

  onMounted(async () => {
    try {
      catalog.value = ((await fetchGisLayerList()) ?? []).filter(
        (row) => row.kind !== 'xyz' && row.kind !== 'wms' && row.kind !== '3dtiles'
      )
      const status = await fetchGisStatus()
      if (!lifetime.alive()) return
      const provider = rememberedOrFirst(status.providers)
      await nextTick()
      if (!lifetime.alive()) return
      if (mapHost.value) {
        const created = await lifetime.acquire(bootLabMap(mapHost.value, provider))
        if (!created || !lifetime.alive()) return
        bag = created
      }
    } catch {
      /* HTTP 拦截器已提示 */
    }
  })

  onActivated(() => {
    bag?.map.updateSize()
  })

  onBeforeUnmount(() => {
    bag = undefined
  })
</script>

<style src="../gis-shell.css"></style>
<style scoped>
  .gis-hud-panel-wide {
    overflow: auto;
  }

  .gis-panel-lead {
    padding-bottom: 8px;
    margin: 0 0 10px;
    font-size: 12px;
    line-height: 1.55;
    color: var(--el-text-color-secondary);
    border-bottom: 1px solid var(--el-border-color-extra-light);
  }

  .gis-analyze-form :deep(.el-form-item__error) {
    position: static;
    flex-basis: 100%;
    line-height: 1.4;
  }

  .gis-analyze-form :deep(.el-form-item) {
    margin-bottom: 10px;
  }

  .gis-analyze-form :deep(.el-form-item__label) {
    margin-bottom: 2px;
    line-height: 1.4;
  }

  .gis-analyze-actions {
    display: grid;
    grid-template-columns: repeat(2, minmax(0, 1fr));
    gap: 8px;
    padding-top: 10px;
    margin-bottom: 10px;
    border-top: 1px solid var(--el-border-color-extra-light);
  }

  .gis-analyze-actions .el-button {
    width: 100%;
    height: auto;
    margin: 0;
    white-space: normal;
  }

  .gis-analyze-result {
    flex-direction: column;
    gap: 4px;
    align-items: stretch;
    min-width: 184px;
    max-width: min(280px, calc(100% - 348px));
    padding: 10px 14px;
    margin: 0;
    font-size: 13px;
    font-variant-numeric: tabular-nums;
    line-height: 1.6;
    color: var(--el-text-color-primary);
  }

  .snapshot-heading,
  .snapshot-warning {
    display: flex;
    flex-wrap: wrap;
    gap: 6px;
    align-items: center;
    justify-content: space-between;
    overflow-wrap: anywhere;
  }

  .snapshot-warning {
    padding: 8px;
    background: var(--el-color-warning-light-9);
    border-left: 3px solid var(--el-color-warning);
  }

  .gis-analyze-result {
    max-height: calc(100% - 84px);
    overflow: auto;
  }

  @media (width <= 768px) {
    .gis-analyze-result {
      box-sizing: border-box;
      min-width: 0;
      max-width: calc(100% - 124px);
    }

    .gis-analyze-result .el-button {
      height: auto;
      white-space: normal;
    }
  }

  .gis-analyze-metric {
    overflow: hidden;
    text-overflow: ellipsis;
    white-space: nowrap;
  }
</style>
