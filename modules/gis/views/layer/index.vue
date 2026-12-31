<!-- 图层库：全幅地图预览 + 左侧 HUD 目录。 -->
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
        <div class="gis-hud-head">
          <div class="gis-hud-search-row">
            <ElInput
              v-model="keyword"
              clearable
              size="small"
              :placeholder="$t('pages.gis.layerSearch')"
              class="gis-hud-search"
              @keyup.enter="onSearch"
              @clear="onSearch"
            />
            <ElButton data-gate-action="query" size="small" @click="onSearch"
              ><ArtSvgIcon icon="ri:search-line" class="btn-icon" />{{
                $t('table.searchBar.search')
              }}</ElButton
            >
          </div>
          <ElButton
            data-gate-action="create"
            v-perm="'gis:layer:save'"
            size="small"
            type="primary"
            class="gis-w-full"
            @click="openCreate"
            ><ArtSvgIcon icon="ri:add-line" class="btn-icon" />{{
              $t('pages.gis.layerAdd')
            }}</ElButton
          >
        </div>
        <div v-if="!loading && !rows.length" class="gis-panel-empty">
          <ArtEmptyState
            :scene="searching ? 'empty-search' : 'empty-data'"
            size="compact"
            :description="
              searching ? $t('pages.gis.emptyLayerSearch') : $t('pages.gis.emptyLayerList')
            "
          />
        </div>
        <ul v-else v-loading="loading" class="gis-list">
          <li
            v-for="row in rows"
            :key="String(row.id)"
            class="gis-list-row gis-layer-row"
            :class="{ 'is-on': String(row.id) === selectedId }"
            @click="preview(row)"
          >
            <span class="gis-list-name" :title="row.name">{{ row.name }}</span>
            <div class="gis-layer-sub">
              <span class="gis-layer-kind">{{ kindText(row.kind) }}</span>
              <span class="gis-list-meta">{{ row.featureCount ?? 0 }}</span>
              <span class="gis-layer-ops">
                <ElButton data-gate-action="edit" link type="primary" @click.stop="openOnMap(row)"
                  ><ArtSvgIcon icon="ri:eye-line" class="btn-icon" />{{
                    $t('pages.gis.overlay')
                  }}</ElButton
                >
                <ElButton
                  data-gate-action="delete"
                  v-perm="'gis:layer:remove'"
                  link
                  type="danger"
                  @click.stop="remove(row)"
                >
                  <ArtSvgIcon icon="ri:delete-bin-line" class="btn-icon" />{{
                    $t('pages.gis.featDelete')
                  }}
                </ElButton>
              </span>
            </div>
          </li>
        </ul>
        <div v-if="total > 0" class="gis-hud-pager">
          <ElPagination
            background
            small
            layout="total, prev, pager, next"
            :total="total"
            :page-size="pageSize"
            :current-page="pageNum"
            @current-change="onPage"
          />
        </div>
      </aside>
      <section v-if="previewReady" class="gis-hud gis-hud-tr layer-controls">
        <ElSwitch
          v-model="previewVisible"
          :active-text="$t('c5GisDeep.layer.visible')"
          size="small"
        />
        <span>{{ $t('c5GisDeep.layer.opacity') }} {{ opacity }}%</span>
        <ElSlider
          v-model="opacity"
          :min="0"
          :max="100"
          :aria-label="$t('c5GisDeep.layer.opacity')"
          size="small"
        />
      </section>
      <GisCoach>{{ $t('pages.gis.layerCoach') }}</GisCoach>
    </div>

    <ElDialog
      v-model="dialog"
      class="gis-layer-dialog"
      :title="$t('pages.gis.layerAdd')"
      width="min(660px, 94vw)"
      align-center
      destroy-on-close
      :close-on-click-modal="false"
    >
      <p class="gis-layer-hint">{{ $t('pages.gis.layerHint') }}</p>
      <ElForm class="gis-layer-form" label-position="top" :label-width="formLabelWidth">
        <ElRow :gutter="16">
          <ElCol :xs="24" :sm="12">
            <ElFormItem
              :label="$t('pages.gis.layerName')"
              required
              :error="submitted && !form.name.trim() ? $t('pages.gis.layerNameRequired') : ''"
            >
              <ElInput v-model="form.name" />
            </ElFormItem>
          </ElCol>
          <ElCol :xs="24" :sm="12">
            <ElFormItem :label="$t('pages.gis.featRemark')">
              <ElInput v-model="form.remark" />
            </ElFormItem>
          </ElCol>
          <ElCol :span="24">
            <ElFormItem :label="$t('pages.gis.layerKind')">
              <ElRadioGroup v-model="form.kind">
                <ElRadioButton value="vector">{{ $t('pages.gis.kindVector') }}</ElRadioButton>
                <ElRadioButton value="heatmap">{{ $t('pages.gis.heatmap') }}</ElRadioButton>
                <ElRadioButton value="xyz">{{ $t('pages.gis.kindXyz') }}</ElRadioButton>
                <ElRadioButton value="wms">{{ $t('pages.gis.kindWms') }}</ElRadioButton>
                <ElRadioButton value="3dtiles">{{ $t('pages.gis.kind3dtiles') }}</ElRadioButton>
              </ElRadioGroup>
            </ElFormItem>
          </ElCol>
          <ElCol v-if="isRaster" :xs="24" :sm="form.kind === 'wms' ? 14 : 24">
            <ElFormItem
              :label="$t('pages.gis.rasterUrl')"
              required
              :error="submitted && !form.url.trim() ? $t('pages.gis.rasterUrlRequired') : ''"
            >
              <ElInput v-model="form.url" :placeholder="$t('pages.gis.rasterUrlHint')" />
            </ElFormItem>
          </ElCol>
          <ElCol v-if="form.kind === 'wms'" :xs="24" :sm="10">
            <ElFormItem
              :label="$t('pages.gis.rasterLayers')"
              required
              :error="submitted && !form.layers.trim() ? $t('pages.gis.rasterLayersRequired') : ''"
            >
              <ElInput v-model="form.layers" />
            </ElFormItem>
          </ElCol>
          <template v-if="isTileset">
            <ElCol :span="24">
              <ElFormItem
                :label="$t('pages.gis.tilesetUrl')"
                required
                :error="submitted && !form.url.trim() ? $t('pages.gis.rasterUrlRequired') : ''"
              >
                <ElInput v-model="form.url" :placeholder="$t('pages.gis.tilesetUrlHint')" />
                <p v-if="hostedTilesets.length" class="gis-layer-hint">
                  {{ $t('pages.gis.tilesetHosted') }}
                  <ElButton
                    data-gate-action="edit"
                    v-for="code in hostedTilesets"
                    :key="code"
                    link
                    type="primary"
                    @click="form.url = `hosted:${code}`"
                  >
                    hosted:{{ code }}
                  </ElButton>
                </p>
              </ElFormItem>
            </ElCol>
            <ElCol :xs="24" :sm="12">
              <ElFormItem :label="$t('pages.gis.tilesetSse')">
                <ElInputNumber
                  v-model="form.sse"
                  :min="1"
                  :max="64"
                  :step="1"
                  controls-position="right"
                  style="width: 100%"
                />
              </ElFormItem>
            </ElCol>
            <ElCol :xs="24" :sm="12">
              <ElFormItem :label="$t('pages.gis.tilesetHeightOffset')">
                <ElInputNumber
                  v-model="form.heightOffset"
                  :min="-5000"
                  :max="5000"
                  :step="1"
                  controls-position="right"
                  style="width: 100%"
                />
              </ElFormItem>
            </ElCol>
          </template>
          <ElCol v-if="isPayload" :span="24">
            <ElFormItem
              :label="$t('pages.gis.layerPayload')"
              class="gis-payload-item"
              required
              :error="
                (submitted || inspected) && !form.payload.trim()
                  ? $t('pages.gis.layerBadPayload')
                  : ''
              "
            >
              <ElInput
                v-model="form.payload"
                :aria-invalid="report?.valid === false"
                spellcheck="false"
                @input="clearFile"
                type="textarea"
                :rows="4"
                :placeholder="$t('pages.gis.layerPayloadHint')"
              />
            </ElFormItem>
          </ElCol>
        </ElRow>
        <input
          ref="fileRef"
          class="gis-file"
          type="file"
          accept=".json,.geojson,.wkt,.csv,.kml,.gpx,application/json,text/csv"
          @change="onFile"
        />
        <div v-if="isPayload" class="gis-import-row">
          <ElButton data-gate-action="import" :loading="reading" @click="fileRef?.click()"
            ><ArtSvgIcon icon="ri:upload-line" class="btn-icon" />{{
              $t('pages.gis.importJson')
            }}</ElButton
          >
          <span v-if="previewCount != null" class="gis-preview">{{
            $t('pages.gis.layerPreview', { n: previewCount })
          }}</span>
        </div>
        <section v-if="report" class="inspect-card" role="status">
          <div class="inspect-head">
            <strong>{{ $t('c5GisDeep.layer.title') }}</strong>
            <ElTag :type="report.valid ? 'success' : 'danger'" size="small">
              {{ $t(report.valid ? 'c5GisDeep.layer.valid' : 'c5GisDeep.layer.invalid') }}
            </ElTag>
            <span>{{ $t('c5GisDeep.layer.features', { n: report.featureCount }) }}</span>
            <ElTag v-for="(count, kind) in report.geometryTypes" :key="kind" size="small"
              >{{ kind }} × {{ count }}</ElTag
            >
          </div>
          <p v-if="report.bbox"
            >{{ $t('c5GisDeep.layer.bbox') }} [{{
              report.bbox.map((v) => v.toFixed(6)).join(', ')
            }}]</p
          >
          <p v-for="code in report.errors" :key="code" class="inspect-error">{{
            $t('c5GisDeep.layer.' + code)
          }}</p>
          <p v-for="code in report.warnings" :key="code" class="inspect-warning">{{
            $t('c5GisDeep.layer.' + code)
          }}</p>
        </section>
      </ElForm>
      <template #footer>
        <ElButton data-gate-ignore="shell" @click="dialog = false">{{
          $t('common.cancel')
        }}</ElButton>
        <ElButton
          data-gate-action="query"
          v-if="isPayload"
          :loading="ingesting"
          :disabled="blocked"
          @click="previewIngest"
          ><ArtSvgIcon icon="ri:eye-line" class="btn-icon" />{{
            $t('pages.gis.layerIngest')
          }}</ElButton
        >
        <ElButton
          data-gate-action="create"
          v-perm="'gis:layer:save'"
          type="primary"
          :loading="saving"
          :disabled="blocked"
          @click="save"
          ><ArtSvgIcon icon="ri:add-line" class="btn-icon" />{{ $t('pages.gis.save') }}</ElButton
        >
      </template>
    </ElDialog>
  </div>
</template>

<script setup lang="ts">
  import { inspectGeoJson, MAX_GEOJSON_BYTES, needsGeoJsonInspection } from './geojsonInspect'
  import GisBasemapEmpty from '../../components/GisBasemapEmpty.vue'
  import GisTileErrorHint from '../../components/GisTileErrorHint.vue'
  import GisCoach from '../../components/GisCoach.vue'
  import ArtEmptyState from '@/components/core/others/art-empty-state/index.vue'
  import {
    computed,
    nextTick,
    onActivated,
    onBeforeUnmount,
    onDeactivated,
    onMounted,
    reactive,
    watch,
    ref
  } from 'vue'
  import { useI18n } from 'vue-i18n'
  import { useRouter, onBeforeRouteLeave } from 'vue-router'
  import { ElMessage, ElMessageBox } from 'element-plus'
  import { HttpError } from '@/utils/http/error'
  import {
    fetchGisLayerDetail,
    fetchGisLayerIngestText,
    fetchGisLayerPage,
    fetchGisStatus,
    fetchRemoveGisLayer,
    fetchSaveGisLayer,
    ingestAny,
    type GisLayerRow
  } from '../../api'
  import { useMapLifetime } from '@/gis/mapLifetime'
  import { bootLabMap, type LabMapBag } from '@/gis/labBoot'
  import { rememberedOrFirst } from '@/gis/preferProvider'
  import { paintLayerOnMap } from '@/gis/paintLayer'

  defineOptions({ name: 'GisLayer' })

  const { t, locale } = useI18n()
  const formLabelWidth = computed(() => (locale.value === 'en' ? '148px' : '96px'))
  const router = useRouter()
  const mapHost = ref<HTMLElement>()
  const panelOpen = ref(false)
  const loading = ref(false)
  const rows = ref<GisLayerRow[]>([])
  const total = ref(0)
  const pageNum = ref(1)
  const pageSize = 20
  const keyword = ref('')
  const searching = ref(false)
  const selectedId = ref('')
  const dialog = ref(false)
  const ingesting = ref(false)
  const saving = ref(false)
  const previewCount = ref<number | null>(null)
  const fileRef = ref<HTMLInputElement>()
  const form = reactive({
    name: '',
    kind: 'vector',
    remark: '',
    payload: '',
    url: '',
    layers: '',
    sse: 16,
    heightOffset: 0
  })
  const isRaster = computed(() => form.kind === 'xyz' || form.kind === 'wms')
  const isTileset = computed(() => form.kind === '3dtiles')
  /** 只有矢量/热力需要贴要素数据，栅格与三维切片填地址 */
  const isPayload = computed(() => !isRaster.value && !isTileset.value)
  const submitted = ref(false)
  const inspected = ref(false)
  const reading = ref(false)
  const uploaded = ref<{ size: number; json: boolean }>()
  let fileSeq = 0
  const clearFile = () => {
    fileSeq++
    uploaded.value = undefined
    reading.value = false
    previewCount.value = null
  }
  const report = computed(() => {
    if (!isPayload.value || (!uploaded.value?.json && !needsGeoJsonInspection(form.payload)))
      return null
    return inspectGeoJson(form.payload, uploaded.value?.size)
  })
  const blocked = computed(
    () => isPayload.value && (reading.value || report.value?.valid === false)
  )
  watch(dialog, clearFile, { flush: 'sync' })
  const hostedTilesets = ref<string[]>([])
  const lifetime = useMapLifetime()
  let bag: LabMapBag | undefined

  const kindText = (kind?: string): string => {
    if (kind === 'heatmap') {
      return t('pages.gis.heatmap')
    }
    if (kind === 'xyz') {
      return t('pages.gis.kindXyz')
    }
    if (kind === 'wms') {
      return t('pages.gis.kindWms')
    }
    if (kind === '3dtiles') {
      return t('pages.gis.kind3dtiles')
    }
    return t('pages.gis.kindVector')
  }

  const opacity = ref(100)
  const previewVisible = ref(true)
  const previewReady = ref(false)
  const applyStyle = () => {
    if (!bag || !previewReady.value) return
    const id = `ov-${selectedId.value}`
    bag.overlays.setVisible(id, previewVisible.value)
    bag.overlays.setOpacity(id, opacity.value / 100)
  }
  watch([opacity, previewVisible], applyStyle)

  let previewSeq = 0
  const preview = async (row: GisLayerRow): Promise<void> => {
    if (!bag || row.id == null) return
    const seq = ++previewSeq
    const id = String(row.id)
    if (selectedId.value !== id) {
      opacity.value = 100
      previewVisible.value = true
    }
    selectedId.value = id
    previewReady.value = false
    bag.overlays.clear()
    try {
      const detail = row.dataJson ? row : await fetchGisLayerDetail(row.id)
      if (!lifetime.alive() || previewSeq !== seq || !detail.dataJson) return
      await paintLayerOnMap(bag.overlays, bag.provider, detail, `ov-${id}`)
      if (seq !== previewSeq || !lifetime.alive()) return
      previewReady.value = detail.kind !== '3dtiles'
      applyStyle()
    } catch {
      // 请求层已提示，失败时不将样式控制应用到旧图层。
    }
  }

  let listSeq = 0
  const load = async (): Promise<void> => {
    const seq = ++listSeq
    loading.value = true
    try {
      const name = keyword.value.trim()
      searching.value = Boolean(name)
      const page = await fetchGisLayerPage({
        pageNum: pageNum.value,
        pageSize,
        name: name || undefined
      })
      if (seq !== listSeq || !lifetime.alive()) return
      rows.value = page?.records ?? []
      total.value = Number(page?.totalRow ?? 0)
      const keep = rows.value.find((row) => String(row.id) === selectedId.value)
      if (keep) {
        await preview(keep)
      } else if (rows.value[0]) {
        await preview(rows.value[0])
      } else {
        previewSeq++
        previewReady.value = false
        selectedId.value = ''
        bag?.overlays.clear()
      }
    } catch {
      /* HTTP 拦截器已提示 */
    } finally {
      if (seq === listSeq) loading.value = false
    }
  }

  const onSearch = (): void => {
    pageNum.value = 1
    void load()
  }

  const onPage = (p: number): void => {
    pageNum.value = p
    void load()
  }

  const openCreate = (): void => {
    form.name = ''
    form.kind = 'vector'
    form.remark = ''
    form.payload = ''
    form.url = ''
    form.layers = ''
    form.sse = 16
    form.heightOffset = 0
    previewCount.value = null
    submitted.value = false
    inspected.value = false
    dialog.value = true
  }

  const parsedPayload = (): unknown => {
    if (isTileset.value) {
      return {
        url: form.url.trim(),
        maximumScreenSpaceError: form.sse,
        heightOffset: form.heightOffset
      }
    }
    if (isRaster.value) {
      return { url: form.url.trim(), layers: form.layers.trim() }
    }
    const raw = form.payload.trim()
    if (!raw) {
      throw new Error('empty')
    }
    if (blocked.value) throw new Error('empty')
    if (report.value) return report.value.data
    return raw
  }

  const previewIngest = async (): Promise<void> => {
    if (blocked.value || !isPayload.value || ingesting.value) return
    inspected.value = true
    const seq = fileSeq
    ingesting.value = true
    try {
      const data = await ingestAny(parsedPayload())
      if (seq !== fileSeq) return
      previewCount.value = data.count
      if (!data.count) {
        ElMessage.warning(t('pages.gis.layerBadPayload'))
        return
      }
      ElMessage.success(t('pages.gis.layerPreview', { n: data.count }))
    } catch (error) {
      if (seq !== fileSeq) return
      previewCount.value = null
      ElMessage.warning(payloadError(error))
    } finally {
      ingesting.value = false
    }
  }

  const save = async (): Promise<void> => {
    if (blocked.value || saving.value) return
    submitted.value = true
    if (!form.name.trim()) {
      ElMessage.warning(t('pages.gis.layerNameRequired'))
      return
    }
    if ((isRaster.value || isTileset.value) && !form.url.trim()) {
      ElMessage.warning(t('pages.gis.rasterUrlRequired'))
      return
    }
    if (form.kind === 'wms' && !form.layers.trim()) {
      ElMessage.warning(t('pages.gis.rasterLayersRequired'))
      return
    }
    saving.value = true
    try {
      // 原文（WKT / CSV / KML / GPX）先经原文通道解析成 GeoJSON 再提交：
      // 直接塞进 JSON body 的话，标签会被全局 XSS 净化剥掉，KML / GPX 存进去就是空图层
      const raw = parsedPayload()
      const seq = fileSeq
      const draft = { name: form.name.trim(), kind: form.kind, remark: form.remark }
      const payload = typeof raw === 'string' ? await fetchGisLayerIngestText(raw) : raw
      if (seq !== fileSeq || !lifetime.alive() || draft.kind !== form.kind) return
      await fetchSaveGisLayer({ ...draft, payload })
      if (seq !== fileSeq || !lifetime.alive()) return
      dialog.value = false
      await load()
    } catch (error) {
      if (!(error instanceof HttpError)) {
        ElMessage.warning(payloadError(error))
      }
    } finally {
      saving.value = false
    }
  }

  const payloadError = (error: unknown): string => {
    const message = error instanceof Error ? error.message : ''
    if (!message || message === 'empty' || /JSON|Unexpected/i.test(message)) {
      return t('pages.gis.layerBadPayload')
    }
    return message
  }

  const onFile = async (ev: Event): Promise<void> => {
    const file = (ev.target as HTMLInputElement).files?.[0]
    ;(ev.target as HTMLInputElement).value = ''
    if (!file) {
      return
    }
    clearFile()
    form.payload = ''
    const seq = fileSeq
    reading.value = true
    try {
      const json = /\.(geojson|json)$/i.test(file.name) || /json/i.test(file.type)
      const text = json && file.size > MAX_GEOJSON_BYTES ? '' : await file.text()
      if (fileSeq !== seq || !lifetime.alive()) return
      uploaded.value = { size: file.size, json }
      form.payload = text
      if (!form.name.trim()) form.name = file.name.replace(/\.(geojson|json|wkt|csv|kml|gpx)$/i, '')
    } catch {
      if (seq === fileSeq) ElMessage.warning(t('c5GisDeep.layer.readFailed'))
    } finally {
      if (seq === fileSeq) reading.value = false
    }
  }

  const openOnMap = (row: GisLayerRow): void => {
    if (!row.id) {
      return
    }
    router.push({ path: '/gis/workspace', query: { layerId: String(row.id) } })
  }

  const remove = async (row: GisLayerRow): Promise<void> => {
    if (!row.id) {
      return
    }
    try {
      await ElMessageBox.confirm(t('pages.gis.layerRemoveConfirm', { name: row.name }), {
        type: 'warning'
      })
    } catch {
      return
    }
    try {
      await fetchRemoveGisLayer([row.id])
      if (rows.value.length === 1 && pageNum.value > 1) {
        pageNum.value -= 1
      }
      await load()
    } catch {
      /* HTTP 拦截器已提示 */
    }
  }

  onMounted(async () => {
    const status = await fetchGisStatus()
    if (!lifetime.alive()) return
    hostedTilesets.value = status.tilesets ?? []
    const provider = rememberedOrFirst(status.providers)
    await nextTick()
    if (!lifetime.alive()) return
    if (mapHost.value) {
      const created = await lifetime.acquire(bootLabMap(mapHost.value, provider))
      if (!created || !lifetime.alive()) return
      bag = created
    }
    await load()
  })

  onActivated(() => {
    bag?.map.updateSize()
  })

  const closeOverlays = (): void => {
    dialog.value = false
    ElMessageBox.close()
  }

  onDeactivated(closeOverlays)

  onBeforeRouteLeave(() => {
    closeOverlays()
  })

  onBeforeUnmount(() => {
    closeOverlays()
    bag = undefined
  })
</script>

<style src="../gis-shell.css"></style>
<style scoped>
  .layer-controls {
    flex-wrap: wrap;
    justify-content: space-between;
    width: min(240px, calc(100% - 344px));
    padding: 10px 16px;
    font-size: 12px;
    font-variant-numeric: tabular-nums;
  }

  @media (width <= 768px) {
    .layer-controls {
      width: min(240px, calc(100% - 128px));
    }
  }

  .inspect-card {
    padding: 12px;
    margin-top: 12px;
    font-size: 12px;
    line-height: 1.55;
    background: var(--el-fill-color-light);
    border: 1px solid var(--el-border-color-lighter);
    border-radius: var(--el-border-radius-base);
  }

  .inspect-head {
    display: flex;
    flex-wrap: wrap;
    gap: 6px 10px;
    align-items: center;
  }

  .inspect-card p {
    margin: 6px 0 0;
    overflow-wrap: anywhere;
  }

  .inspect-error {
    color: var(--el-color-danger);
  }

  .inspect-warning {
    padding-left: 8px;
    border-left: 3px solid var(--el-color-warning);
  }

  .gis-layer-hint {
    margin: 0 0 10px;
    font-size: 12px;
    line-height: 1.45;
    color: var(--el-text-color-secondary);
  }

  .gis-layer-form :deep(.el-form-item__error) {
    position: static;
    flex-basis: 100%;
    line-height: 1.4;
  }

  .gis-layer-form :deep(.el-form-item) {
    margin-bottom: 12px;
  }

  .gis-layer-form :deep(.el-form-item__label) {
    margin-bottom: 4px;
    line-height: 20px;
  }

  .gis-layer-form :deep(.gis-payload-item) {
    margin-bottom: 10px;
  }

  .gis-import-row {
    display: flex;
    flex-wrap: wrap;
    gap: 10px;
    align-items: center;
  }

  .gis-preview {
    font-size: 12px;
    color: var(--el-text-color-secondary);
  }

  .gis-file {
    display: none;
  }

  .gis-hud-search-row {
    display: flex;
    gap: 6px;
    align-items: center;
    width: 100%;
  }

  .gis-hud-head :deep(.gis-hud-search) {
    flex: 1;
    width: auto;
    min-width: 0;
  }

  .gis-layer-row {
    flex-direction: column;
    gap: 4px;
    align-items: stretch;
    padding: 8px;
  }

  .gis-layer-row .gis-list-name {
    flex: none;
    width: 100%;
    font-weight: 500;
    color: var(--el-text-color-primary);
  }

  .gis-layer-row.is-on .gis-list-name {
    color: var(--art-primary-text, var(--el-color-primary));
  }

  .gis-layer-sub {
    display: flex;
    gap: 6px;
    align-items: center;
    width: 100%;
  }

  .gis-layer-kind {
    flex-shrink: 0;
    padding: 0 6px;
    font-size: 11px;
    line-height: 18px;
    color: var(--el-text-color-secondary);
    background: var(--el-fill-color-light);
    border-radius: 4px;
  }

  .gis-layer-ops {
    display: inline-flex;
    flex-shrink: 0;
    gap: 8px;
    align-items: center;
    margin-left: auto;
  }

  .gis-layer-ops .el-button + .el-button {
    margin-left: 0;
  }
</style>
<style>
  .gis-layer-dialog.el-dialog,
  .gis-layer-dialog .el-dialog {
    display: flex;
    flex-direction: column;
    max-height: calc(100vh - 64px);
  }

  .gis-layer-dialog .el-dialog__body,
  .gis-layer-dialog.el-dialog .el-dialog__body {
    overflow: auto;
  }

  .gis-layer-dialog .el-radio-group {
    display: flex;
    flex-wrap: wrap;
    gap: 6px;
  }

  .gis-layer-dialog .el-radio-button__inner {
    border: 1px solid var(--el-border-color) !important;
    border-radius: 6px !important;
    box-shadow: none !important;
  }
</style>
