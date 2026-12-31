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
          <ElFormItem :label="$t('pages.gis.analyzeSource')">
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
          <ElFormItem v-if="needsOther" :label="$t('pages.gis.analyzeOther')">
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
            :disabled="!result"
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
      <dl
        v-if="metricsText.length"
        class="gis-hud gis-hud-tr gis-analyze-result"
        data-test="gis-analyze-result"
      >
        <div v-for="item in metricsText" :key="item" class="gis-analyze-metric">{{ item }}</div>
      </dl>
      <GisCoach>{{ $t('pages.gis.analyzeCoach') }}</GisCoach>
    </div>
  </div>
</template>

<script setup lang="ts">
  import GisBasemapEmpty from '../../components/GisBasemapEmpty.vue'
  import GisTileErrorHint from '../../components/GisTileErrorHint.vue'
  import GisCoach from '../../components/GisCoach.vue'
  import GisSkippedHint from '../../components/GisSkippedHint.vue'
  import { metricsSkippedCount, skippedCount } from '@/gis/skippedHint'
  import { computed, nextTick, onActivated, onBeforeUnmount, onMounted, ref, watch } from 'vue'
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
  } from '@/api/gis'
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
  const router = useRouter()
  const catalog = ref<GisLayerRow[]>([])
  const sourceId = ref('')
  const otherId = ref('')
  const op = ref<(typeof OPS)[number]>('buffer')
  const distance = ref(500)
  const tolerance = ref(0.0001)
  const payload = ref('')
  const running = ref(false)
  const saving = ref(false)
  const result = ref<GisAnalyzeResult | null>(null)
  const skipped = computed(() => skippedCount(result.value))
  const savedId = ref<string | number | undefined>()
  const mapHost = ref<HTMLElement>()
  const panelOpen = ref(false)
  const ops = OPS
  const lifetime = useMapLifetime()
  let bag: LabMapBag | undefined

  // 切换算子时立即清掉旧运算结果，避免把上一次缓冲结果误存成新算子名
  watch(op, () => {
    result.value = null
    savedId.value = undefined
    bag?.overlays.clear()
  })

  const needsOther = computed(() =>
    ['distance', 'intersects', 'contains', 'difference'].includes(op.value)
  )

  const cap = (raw: string): string => raw.charAt(0).toUpperCase() + raw.slice(1)

  const sourceLabel = (row: GisLayerRow): string =>
    `${row.name}${row.featureCount ? ` (${row.featureCount})` : ''}`

  const parsePayload = (): unknown => {
    const raw = payload.value.trim()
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

  const preview = async (): Promise<void> => {
    if (!bag) {
      return
    }
    bag.overlays.clear()
    const feats = collectionToSketch(result.value?.collection)
    bag.overlays.set('analyze-preview', feats, bag.provider, {
      name: t(`pages.gis.op${cap(op.value)}`),
      kind: 'vector',
      color: '#b45309'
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
    running.value = true
    savedId.value = undefined
    try {
      const body: Record<string, unknown> = {
        op: op.value,
        distance: distance.value,
        tolerance: tolerance.value
      }
      let pasted: unknown
      try {
        pasted = parsePayload()
      } catch {
        result.value = null
        bag?.overlays.clear()
        ElMessage.warning(t('pages.gis.layerBadPayload'))
        return
      }
      if (pasted !== undefined) {
        body.payload = pasted
      } else if (sourceId.value) {
        body.layerId = sourceId.value
      } else {
        ElMessage.warning(t('pages.gis.analyzeEmpty'))
        return
      }
      if (needsOther.value) {
        if (!otherId.value) {
          ElMessage.warning(t('pages.gis.analyzeOtherRequired'))
          return
        }
        body.otherLayerId = otherId.value
      }
      result.value = await fetchGisAnalyze(body)
      await nextTick()
      await preview()
    } catch {
      result.value = null
      bag?.overlays.clear()
    } finally {
      running.value = false
    }
  }

  const save = async (): Promise<void> => {
    if (!result.value?.collection) {
      return
    }
    saving.value = true
    try {
      const row = await fetchSaveGisLayer({
        name: `${t(`pages.gis.op${cap(op.value)}`)}-${Date.now().toString().slice(-6)}`,
        kind: 'vector',
        payload: result.value.collection
      })
      savedId.value = row.id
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
    result.value = null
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
    margin: 0;
    white-space: nowrap;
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

  .gis-analyze-metric {
    overflow: hidden;
    text-overflow: ellipsis;
    white-space: nowrap;
  }
</style>
