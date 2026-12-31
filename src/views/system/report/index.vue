<!-- 报表管理：多图表仪表盘设计 + echarts 预览（对接 /system/report） -->
<template>
  <div class="report-page art-full-height">
    <ElCard class="art-table-card">
      <div class="art-page-toolbar">
        <div class="art-page-toolbar__left">
          <ElInput
            v-model="keyword"
            clearable
            class="report-keyword"
            :placeholder="$t('pages.system.report.searchName')"
            @keyup.enter="loadData"
            @clear="loadData"
          />
          <ElButton data-gate-action="query" type="primary" plain @click="loadData"
            ><ArtSvgIcon icon="ri:search-line" class="btn-icon" />{{
              $t('pages.system.report.search')
            }}</ElButton
          >
          <ElButton data-gate-action="query" @click="resetSearch">{{
            $t('table.searchBar.reset')
          }}</ElButton>
        </div>
        <div class="art-page-toolbar__right">
          <ElButton
            data-gate-action="create"
            v-perm="'sys:report:save'"
            type="primary"
            @click="showDialog()"
            ><ArtSvgIcon icon="ri:add-line" class="btn-icon" />{{
              $t('pages.system.report.createReport')
            }}</ElButton
          >
          <ElButton
            data-gate-action="delete"
            v-perm="'sys:report:remove'"
            type="danger"
            :disabled="!selected.length"
            plain
            @click="removeSelected"
            ><ArtSvgIcon icon="ri:delete-bin-line" class="btn-icon" />{{
              $t('pages.system.report.removeSelected')
            }}</ElButton
          >
        </div>
      </div>

      <!-- 表格自由增长：包一层 flex:1 定高壳内部滚动，防矮视口裁切 -->
      <div class="report-table-wrap">
        <ElTable :data="tableData" height="100%" v-loading="loading" @selection-change="onSelect">
          <template #empty>
            <ArtEmptyState
              v-if="listFailed"
              error
              size="compact"
              :description="t('common.session.loadFailed')"
            >
              <template #actions>
                <ElButton data-gate-action="query" size="small" @click="loadData">
                  {{ t('common.session.retry') }}
                </ElButton>
              </template>
            </ArtEmptyState>
            <ArtEmptyState
              v-else-if="!loading"
              :scene="keyword.trim() ? 'empty-search' : 'empty-data'"
              size="compact"
              :description="
                keyword.trim()
                  ? $t('pages.system.report.emptySearch')
                  : $t('pages.system.report.empty')
              "
            >
              <template v-if="!keyword.trim()" #actions>
                <ElButton
                  data-gate-action="create"
                  v-perm="'sys:report:save'"
                  type="primary"
                  size="small"
                  @click="showDialog()"
                  ><ArtSvgIcon icon="ri:add-line" class="btn-icon" />{{
                    $t('pages.system.report.createReport')
                  }}</ElButton
                >
              </template>
            </ArtEmptyState>
          </template>
          <ElTableColumn type="selection" width="48" :fixed="fixedLeft" />
          <ElTableColumn
            type="index"
            :label="$t('table.column.index')"
            width="64"
            :fixed="fixedLeft"
          />
          <ElTableColumn
            prop="reportName"
            :label="$t('pages.system.report.reportName')"
            min-width="180"
            show-overflow-tooltip
            :fixed="fixedLeft"
          />
          <ElTableColumn
            :label="$t('pages.system.report.chartCount')"
            width="104"
            align="center"
            class-name="tabular-nums"
          >
            <template #default="{ row }">
              <ElTag type="info" size="small" class="tabular-nums">{{
                chartCount(row as ReportRow)
              }}</ElTag>
            </template>
          </ElTableColumn>
          <ElTableColumn
            prop="remark"
            :label="$t('pages.system.report.remark')"
            min-width="160"
            show-overflow-tooltip
          />
          <ElTableColumn
            :label="$t('pages.system.report.colOperation')"
            width="240"
            :fixed="fixedRight"
          >
            <template #default="{ row }">
              <ElButton
                data-gate-action="query"
                link
                type="success"
                @click="preview(row as ReportRow)"
                ><ArtSvgIcon icon="ri:eye-line" class="btn-icon" />{{
                  $t('pages.system.report.preview')
                }}</ElButton
              >
              <ElButton
                data-gate-action="edit"
                v-perm="'sys:report:save'"
                link
                type="primary"
                @click="showDialog(row as ReportRow)"
                ><ArtSvgIcon icon="ri:edit-line" class="btn-icon" />{{
                  $t('pages.system.report.edit')
                }}</ElButton
              >
              <ElButton
                data-gate-action="delete"
                v-perm="'sys:report:remove'"
                link
                type="danger"
                @click="remove(row as SavedReport)"
                ><ArtSvgIcon icon="ri:delete-bin-line" class="btn-icon" />{{
                  $t('pages.system.report.remove')
                }}</ElButton
              >
            </template>
          </ElTableColumn>
        </ElTable>
      </div>
    </ElCard>

    <!-- 设计（多图表仪表盘） -->
    <ElDialog
      v-model="dialogVisible"
      :title="
        form.id ? $t('pages.system.report.editReport') : $t('pages.system.report.createReport')
      "
      width="min(640px, 94vw)"
      align-center
      destroy-on-close
      class="report-design-dialog"
      :close-on-click-modal="false"
    >
      <ElForm ref="formRef" :model="form" :rules="rules" label-width="auto">
        <ElFormItem
          :label="$t('pages.system.report.reportName')"
          prop="reportName"
          :error="nameError"
        >
          <ElInput
            v-model="form.reportName"
            :placeholder="$t('pages.system.report.reportNamePlaceholder')"
          />
        </ElFormItem>
        <ElFormItem :label="$t('pages.system.report.charts')">
          <ElButton data-gate-action="edit" size="small" type="primary" plain @click="addChart"
            ><ArtSvgIcon icon="ri:add-line" class="btn-icon" />{{
              $t('pages.system.report.addChart').replace(/^\+\s*/, '')
            }}</ElButton
          >
        </ElFormItem>
        <div class="chart-list">
          <div v-for="(c, idx) in form.charts" :key="idx" class="chart-row">
            <ElInput
              v-model="c.title"
              size="small"
              :placeholder="$t('pages.system.report.chartTitlePlaceholder')"
              class="chart-title"
            />
            <ElSelect
              v-model="c.dataset"
              size="small"
              :placeholder="$t('pages.system.report.datasetPlaceholder')"
              class="chart-ds"
            >
              <ElOption v-for="d in datasets" :key="d.key" :label="d.label" :value="d.key" />
            </ElSelect>
            <ElSelect v-model="c.chartType" size="small" class="chart-type">
              <ElOption :label="$t('pages.system.report.chartBar')" value="bar" />
              <ElOption :label="$t('pages.system.report.chartPie')" value="pie" />
              <ElOption :label="$t('pages.system.report.chartLine')" value="line" />
            </ElSelect>
            <ElButton
              data-gate-action="delete"
              link
              type="danger"
              size="small"
              @click="removeChart(idx)"
              ><ArtSvgIcon icon="ri:delete-bin-line" class="btn-icon" />{{
                $t('pages.system.report.remove')
              }}</ElButton
            >
          </div>
        </div>
        <ElFormItem :label="$t('pages.system.report.remark')">
          <ElInput
            v-model="form.remark"
            type="textarea"
            :placeholder="$t('pages.system.report.remark')"
          />
        </ElFormItem>
      </ElForm>
      <template #footer>
        <ElButton data-gate-ignore="shell" @click="dialogVisible = false">{{
          $t('common.cancel')
        }}</ElButton>
        <ElButton data-gate-action="edit" type="primary" :loading="saving" @click="submit">{{
          $t('table.form.submit')
        }}</ElButton>
      </template>
    </ElDialog>

    <!-- 预览（仪表盘：多图并列） -->
    <ElDialog
      v-model="previewVisible"
      :title="$t('pages.system.report.previewTitle', { name: previewName })"
      width="min(880px, 94vw)"
      align-center
      destroy-on-close
      class="report-preview-dialog"
      @opened="resizeCharts"
      :close-on-click-modal="false"
    >
      <ArtEmptyState
        v-if="!previewCharts.length"
        error
        size="compact"
        :description="t('pages.system.report.invalidConfig')"
      />
      <template v-else>
        <details class="query-panel" :open="queryFields.length > 2 || !query.valid || undefined">
          <summary>{{ t('c5LowcodeGen.report.filters') }}</summary>
          <div class="query-fields">
            <div v-for="(field, i) in queryFields" :key="i" class="query-item">
              <label v-if="i < 2" :for="'report-' + field.name">{{
                t('c5LowcodeGen.report.' + field.name)
              }}</label>
              <template v-else>
                <ElInput
                  v-model="field.name"
                  :aria-label="t('c5LowcodeGen.report.name')"
                  :placeholder="t('c5LowcodeGen.report.name')"
                />
                <ElSelect v-model="field.type" :aria-label="t('c5LowcodeGen.report.type')">
                  <ElOption
                    v-for="kind in fieldTypes"
                    :key="kind"
                    :value="kind"
                    :label="t('c5LowcodeGen.report.' + kind)"
                  />
                </ElSelect>
              </template>
              <ElInput
                v-model="field.value"
                :type="field.type === 'date' ? 'date' : 'text'"
                :id="i < 2 ? 'report-' + field.name : undefined"
                :aria-label="field.name || t('c5LowcodeGen.report.value')"
                :placeholder="t('c5LowcodeGen.report.value')"
                @keyup.enter="runQuery"
              />
              <template v-if="i >= 2">
                <ElCheckbox v-model="field.required">{{
                  t('c5LowcodeGen.report.required')
                }}</ElCheckbox>
                <ElButton data-gate-ignore="shell" link @click="omitField(i)">{{
                  t('pages.system.report.remove')
                }}</ElButton>
              </template>
              <span v-if="query.errors[i]" class="query-error" role="alert">{{
                t('c5LowcodeGen.query.' + query.errors[i])
              }}</span>
            </div>
          </div>
          <div class="query-actions">
            <ElButton data-gate-ignore="shell" @click="appendField">{{
              t('c5LowcodeGen.report.append')
            }}</ElButton>
            <ElButton data-gate-action="query" @click="resetQuery">{{
              t('common.reset')
            }}</ElButton>
            <ElButton
              data-gate-action="query"
              type="primary"
              :disabled="!query.valid"
              @click="runQuery"
              >{{ t('pages.system.report.search') }}</ElButton
            >
          </div>
        </details>
        <p class="dashboard-summary" role="status">
          {{
            t('pages.system.report.completeness', {
              ready: readyCount,
              total: previewCharts.length
            })
          }}
        </p>
        <div class="dashboard-grid">
          <div
            v-for="(c, idx) in previewCharts"
            :key="idx"
            class="dashboard-cell"
            :data-state="c.status"
            :aria-busy="c.status === 'loading'"
          >
            <div class="dashboard-title">
              <span>{{ c.title || c.dataset }}</span>
              <ElTag
                v-if="c.duration != null && (c.status === 'ready' || c.status === 'empty')"
                size="small"
                type="info"
                class="query-stats"
                >{{
                  t('c5LowcodeGen.report.stats', { rows: c.data.length, ms: c.duration })
                }}</ElTag
              >
              <ElButton
                v-if="c.status === 'ready' && c.data.length"
                data-gate-action="export"
                size="small"
                @click="downloadChartCsv(idx)"
                >{{ t('c5LowcodeGen.report.csv') }}</ElButton
              >
            </div>
            <ElSkeleton v-if="c.status === 'loading'" animated :rows="4" />
            <ArtEmptyState
              v-else-if="c.status === 'error'"
              error
              size="compact"
              :description="t(c.errorKey)"
            >
              <template #actions>
                <ElButton data-gate-action="query" size="small" @click="loadChart(idx)">
                  {{ t('common.session.retry') }}
                </ElButton>
              </template>
            </ArtEmptyState>
            <ArtEmptyState
              v-else-if="c.status === 'empty'"
              scene="empty-chart"
              size="compact"
              :description="t('pages.system.report.emptyDataset')"
            />
            <div
              v-else
              :ref="(el) => (chartEls[idx] = el as HTMLElement)"
              class="dashboard-chart"
            ></div>
            <p v-if="c.updatedAt" class="dashboard-updated">
              {{
                t('pages.system.report.updatedAt', {
                  time: new Date(c.updatedAt).toLocaleTimeString(locale)
                })
              }}
            </p>
          </div>
        </div>
      </template>
    </ElDialog>
  </div>
</template>

<script setup lang="ts">
  import request from '@/utils/http'
  import { buildSafeCsv, csvFilename, validateQuery, type QueryField } from './reportExportHelper'
  import ArtEmptyState from '@/components/core/others/art-empty-state/index.vue'
  import {
    computed,
    nextTick,
    onBeforeUnmount,
    onDeactivated,
    onMounted,
    reactive,
    ref,
    watch
  } from 'vue'
  import { useWindowSize } from '@vueuse/core'
  import type { FormInstance, FormRules } from 'element-plus'
  import { storeToRefs } from 'pinia'
  import { echarts, type EChartsOption } from '@/plugins/echarts'
  import { useSettingStore } from '@/store/modules/setting'
  import {
    fetchReportDatasets,
    fetchReportList,
    fetchSaveReport,
    fetchRemoveReport,
    fetchRemoveReports,
    fetchReportPreviewDataset
  } from '@/api/system-manage'
  import { ElMessage, ElMessageBox } from 'element-plus'
  import { useI18n } from 'vue-i18n'

  defineOptions({ name: 'Report' })

  const { t, locale } = useI18n()
  const { width: viewportWidth } = useWindowSize()
  const fixedLeft = computed(() => (viewportWidth.value >= 768 ? 'left' : false))
  const fixedRight = computed(() => (viewportWidth.value >= 768 ? 'right' : false))

  interface ChartCfg {
    title: string
    dataset: string
    chartType: string
  }

  type ReportData = Awaited<ReturnType<typeof fetchReportList>>[number]
  type SavedReport = ReportData & { id: string | number }
  const tableData = ref<ReportData[]>([])
  const selected = ref<SavedReport[]>([])
  const keyword = ref('')
  const datasets = ref<Awaited<ReturnType<typeof fetchReportDatasets>>>([])
  const loading = ref(false)
  const dialogVisible = ref(false)
  const previewVisible = ref(false)
  const previewName = ref('')
  interface ReportRow {
    id?: string | number
    remark?: string
    reportName: string
    charts?: string
    reportKey?: string
    chartType?: string
  }
  interface ChartPoint {
    name: string
    value: number | string
  }
  interface PreviewChart extends ChartCfg {
    status: 'idle' | 'loading' | 'ready' | 'empty' | 'error'
    data: ChartPoint[]
    errorKey: string
    updatedAt?: number
    duration?: number
  }
  const listFailed = ref(false)
  let listSeq = 0
  const previewCharts = ref<PreviewChart[]>([])
  const readyCount = computed(
    () =>
      previewCharts.value.filter((chart) => chart.status === 'ready' || chart.status === 'empty')
        .length
  )
  const chartEls = ref<Record<number, HTMLElement>>({})
  const formRef = ref<FormInstance>()
  const charts = new Map<number, echarts.ECharts>()
  let previewToken = 0
  const { isDark } = storeToRefs(useSettingStore())

  const form = reactive<{
    id?: string | number
    reportName: string
    charts: ChartCfg[]
    remark: string
  }>({
    id: undefined,
    reportName: '',
    charts: [],
    remark: ''
  })

  const rules = computed<FormRules>(() => ({
    reportName: [
      { required: true, message: t('pages.system.report.reportNamePlaceholder'), trigger: 'blur' },
      { max: 64, message: t('pages.system.report.nameTooLong'), trigger: 'blur' }
    ]
  }))

  const validChart = (item: unknown): item is ChartCfg => {
    const cfg = item as Partial<ChartCfg> | null
    return (
      typeof cfg?.title === 'string' &&
      typeof cfg.dataset === 'string' &&
      !!cfg.dataset.trim() &&
      ['bar', 'line', 'pie'].includes(cfg.chartType ?? '')
    )
  }

  const parseCharts = (row: ReportRow): ChartCfg[] | null => {
    try {
      // 仅缺少多图配置的旧报表可回退到单图。损坏的配置不能静默降级或被覆盖。
      const parsed: unknown = row.charts
        ? JSON.parse(row.charts)
        : [{ title: row.reportName, dataset: row.reportKey, chartType: row.chartType || 'bar' }]
      return Array.isArray(parsed) && parsed.length && parsed.every(validChart) ? parsed : null
    } catch {
      return null
    }
  }

  const chartCount = (row: ReportRow) => parseCharts(row)?.length ?? '—'

  const loadData = async (): Promise<void> => {
    const seq = ++listSeq
    loading.value = true
    listFailed.value = false
    try {
      const rows = await fetchReportList(keyword.value.trim())
      if (!Array.isArray(rows)) throw new TypeError()
      if (seq === listSeq) tableData.value = rows
    } catch {
      if (seq !== listSeq) return
      listFailed.value = true
      tableData.value = []
      selected.value = []
    } finally {
      if (seq === listSeq) loading.value = false
    }
  }

  const resetSearch = (): void => {
    keyword.value = ''
    loadData()
  }

  const resizeCharts = (): void => {
    charts.forEach((c) => c.resize())
  }

  onMounted(async () => {
    window.addEventListener('resize', resizeCharts)
    try {
      datasets.value = (await fetchReportDatasets()) || []
    } catch {
      /* http 拦截器已弹错 */
    }
    loadData()
  })

  const closeDialogs = (): void => {
    dialogVisible.value = false
    previewVisible.value = false
    ElMessageBox.close()
    disposeCharts()
  }

  const showDialog = (row?: ReportRow): void => {
    closeDialogs()
    formRef.value?.clearValidate()
    Object.assign(form, { id: undefined, reportName: '', charts: [], remark: '' })
    if (row) {
      form.id = row.id
      form.reportName = row.reportName
      form.remark = row.remark ?? ''
      const parsed = parseCharts(row)
      if (!parsed) {
        ElMessage.error(t('pages.system.report.invalidConfig'))
        return
      }
      form.charts = parsed
    }
    if (!form.charts.length) {
      form.charts = [
        {
          title: t('pages.system.report.chartN', { n: 1 }),
          dataset: datasets.value[0]?.key ?? '',
          chartType: 'bar'
        }
      ]
    }
    dialogVisible.value = true
  }

  const addChart = (): void => {
    form.charts.push({
      title: t('pages.system.report.chartN', { n: form.charts.length + 1 }),
      dataset: datasets.value[0]?.key ?? '',
      chartType: 'bar'
    })
  }

  const removeChart = (idx: number): void => {
    form.charts.splice(idx, 1)
  }

  const saving = ref(false)
  const submitted = ref(false)
  const nameError = computed(() =>
    submitted.value && !form.reportName.trim() ? t('pages.system.report.reportNamePlaceholder') : ''
  )
  let editSeq = 0
  watch(
    dialogVisible,
    () => {
      editSeq++
      submitted.value = false
      saving.value = false
    },
    { flush: 'sync' }
  )

  const submit = async (): Promise<void> => {
    const instance = formRef.value
    if (!dialogVisible.value || !instance || saving.value) return
    submitted.value = true
    if (nameError.value) return
    const seq = editSeq
    const id = form.id
    const isCurrent = () =>
      seq === editSeq && dialogVisible.value && formRef.value === instance && form.id === id
    saving.value = true
    try {
      if (!(await instance.validate()) || !isCurrent() || nameError.value) return
      if (!form.charts.length) {
        ElMessage.warning(t('pages.system.report.atLeastOneChart'))
        return
      }
      if (!form.charts.every(validChart)) {
        ElMessage.warning(t('pages.system.report.invalidConfig'))
        return
      }
      // 首图冗余存 reportKey/chartType 兼容旧预览接口，所有字段均为提交时的值。
      const payload = {
        id,
        reportName: form.reportName,
        reportKey: form.charts[0].dataset,
        chartType: form.charts[0].chartType,
        charts: JSON.stringify(form.charts),
        remark: form.remark
      }
      await fetchSaveReport(payload)
      if (!isCurrent()) return
      dialogVisible.value = false
      ElMessage.success(t('pages.system.report.saveSuccess'))
      void loadData()
    } catch {
      // 字段错误由表单展示，保存失败由请求层提示。
    } finally {
      if (seq === editSeq) saving.value = false
    }
  }

  const onSelect = (rows: ReportData[]): void => {
    selected.value = rows.filter((row): row is SavedReport => row.id != null)
  }

  const removeSelected = (): void => {
    if (!selected.value.length) {
      ElMessage.warning(t('pages.system.report.selectFirst'))
      return
    }
    ElMessageBox.confirm(
      t('pages.system.report.removeSelectedConfirm', { n: selected.value.length }),
      t('pages.system.report.removeTitle'),
      {
        confirmButtonText: t('common.confirm'),
        cancelButtonText: t('common.cancel'),
        type: 'warning'
      }
    )
      .then(async () => {
        await fetchRemoveReports(selected.value.map((row) => row.id))
        ElMessage.success(t('pages.system.report.removeSuccess'))
        loadData()
      })
      .catch(() => {})
  }

  const remove = (row: SavedReport): void => {
    ElMessageBox.confirm(
      t('pages.system.report.removeConfirm', { name: row.reportName }),
      t('pages.system.report.removeTitle'),
      {
        confirmButtonText: t('common.confirm'),
        cancelButtonText: t('common.cancel'),
        type: 'warning'
      }
    )
      .then(async () => {
        await fetchRemoveReport(row.id)
        ElMessage.success(t('pages.system.report.removeSuccess'))
        loadData()
      })
      .catch(() => {})
  }

  const renderChart = (idx: number) => {
    const item = previewCharts.value[idx]
    const el = chartEls.value[idx]
    if (!el || item?.status !== 'ready') return
    charts.get(idx)?.dispose()
    const chart = echarts.init(el)
    charts.set(idx, chart)
    chart.setOption(buildOption(item.chartType, item.data))
  }

  const validPoint = (point: unknown): point is ChartPoint => {
    const item = point as Partial<ChartPoint> | null
    return (
      typeof item?.name === 'string' &&
      (typeof item.value === 'number' || (typeof item.value === 'string' && !!item.value.trim())) &&
      Number.isFinite(Number(item.value))
    )
  }

  const fieldTypes = ['text', 'number', 'date'] as const
  const dateFields = (): QueryField[] =>
    ['startDate', 'endDate'].map((name) => ({ name, type: 'date', value: '' }))
  const queryFields = ref<QueryField[]>(dateFields())
  const query = computed(() => validateQuery(queryFields.value))
  let applied: Record<string, string | number> = {}
  const appendField = () => {
    queryFields.value.push({ name: '', value: '', type: 'text', required: true })
  }
  const omitField = (index: number) => {
    if (index >= 2) queryFields.value.splice(index, 1)
  }
  const runQuery = async () => {
    if (!query.value.valid || !previewVisible.value) return
    applied = { ...query.value.params }
    previewToken++
    disposeCharts()
    previewCharts.value = previewCharts.value.map(({ title, dataset, chartType }) => ({
      title,
      dataset,
      chartType,
      status: 'idle',
      data: [],
      errorKey: ''
    }))
    await Promise.all(previewCharts.value.map((_, idx) => loadChart(idx)))
  }
  const resetQuery = () => {
    queryFields.value = dateFields()
    return runQuery()
  }
  const downloadChartCsv = (idx: number) => {
    const item = previewCharts.value[idx]
    if (!item || item.status !== 'ready' || !item.data.length) return
    const csv = buildSafeCsv([
      [t('c5LowcodeGen.report.category'), t('c5LowcodeGen.report.value')],
      ...item.data.map((point) => [point.name, point.value])
    ])
    const link = document.createElement('a')
    link.download = csvFilename(item.title.trim() || item.dataset)
    const url = URL.createObjectURL(new Blob([csv], { type: 'text/csv;charset=utf-8' }))
    try {
      link.href = url
      link.click()
    } finally {
      setTimeout(() => URL.revokeObjectURL(url), 1000)
    }
  }

  const loadChart = async (idx: number) => {
    const token = previewToken
    const item = previewCharts.value[idx]
    if (!item || item.status === 'loading' || !previewVisible.value) return
    item.status = 'loading'
    item.data = []
    item.duration = undefined
    item.updatedAt = undefined
    const current = () =>
      token === previewToken && previewVisible.value && item === previewCharts.value[idx]
    try {
      const start = performance.now()
      const rows: unknown = Object.keys(applied).length
        ? await request.get<ChartPoint[]>({
            url: '/api/system/report/preview-dataset',
            params: { ...applied, key: item.dataset }
          })
        : await fetchReportPreviewDataset(item.dataset)
      const duration = Math.round(performance.now() - start)
      if (!current()) return
      if (!Array.isArray(rows) || !rows.every(validPoint)) {
        item.errorKey = 'pages.system.report.invalidDataset'
        item.status = 'error'
        return
      }
      item.duration = duration
      item.data = rows
      item.status = rows.length ? 'ready' : 'empty'
      item.updatedAt = Date.now()
      await nextTick()
      if (current()) renderChart(idx)
    } catch {
      if (!current()) return
      item.errorKey = 'pages.system.report.datasetFailed'
      item.status = 'error'
      item.updatedAt = undefined
    }
  }

  const preview = async (row: ReportRow): Promise<void> => {
    previewToken++
    disposeCharts()
    dialogVisible.value = false
    queryFields.value = dateFields()
    applied = {}
    previewName.value = row.reportName
    previewCharts.value = (parseCharts(row) ?? []).map((cfg) => ({
      ...cfg,
      status: 'idle',
      data: [],
      errorKey: ''
    }))
    chartEls.value = {}
    previewVisible.value = true
    await Promise.all(previewCharts.value.map((_, idx) => loadChart(idx)))
  }

  const buildOption = (type: string, data: ChartPoint[]): EChartsOption => {
    const items = data.map((d) => ({ name: d.name, value: Number(d.value) }))
    const textColor =
      getComputedStyle(document.documentElement)
        .getPropertyValue('--el-text-color-regular')
        .trim() || 'currentColor'
    if (type === 'pie') {
      return {
        tooltip: { trigger: 'item', formatter: '{b}: {c} ({d}%)' },
        legend: { bottom: 0, textStyle: { color: textColor } },
        series: [{ type: 'pie', radius: '60%', data: items }]
      }
    }
    return {
      tooltip: { trigger: 'axis' },
      grid: { left: 40, right: 20, top: 30, bottom: 40 },
      xAxis: { type: 'category', data: items.map((i) => i.name), axisLabel: { color: textColor } },
      yAxis: { type: 'value', minInterval: 1, axisLabel: { color: textColor } },
      series: [{ type: type === 'line' ? 'line' : 'bar', data: items.map((i) => i.value) }]
    }
  }

  const disposeCharts = (): void => {
    charts.forEach((c) => c.dispose())
    charts.clear()
  }

  watch(
    previewVisible,
    (visible) => {
      if (!visible) {
        previewToken++
        disposeCharts()
      }
    },
    { flush: 'sync' }
  )

  watch(isDark, () => {
    if (previewVisible.value) previewCharts.value.forEach((_, idx) => renderChart(idx))
  })

  onDeactivated(closeDialogs)

  onBeforeUnmount(() => {
    dialogVisible.value = false
    previewToken++
    window.removeEventListener('resize', resizeCharts)
    disposeCharts()
  })
</script>

<style scoped>
  .report-keyword {
    width: min(220px, 100%);
  }

  .chart-list {
    display: flex;
    flex-direction: column;
    gap: 8px;
    margin: 0 0 12px 90px;
  }

  .chart-row {
    display: flex;
    flex-wrap: wrap;
    gap: 8px;
    align-items: center;
  }

  .chart-title {
    width: 160px;
  }

  .chart-ds {
    width: 160px;
  }

  .chart-type {
    width: 110px;
  }

  .dashboard-grid {
    display: grid;
    grid-template-columns: repeat(2, 1fr);
    gap: 16px;
  }

  @media (width <= 768px) {
    .chart-list {
      margin-left: 0;
    }

    .chart-title,
    .chart-ds,
    .chart-type {
      width: 100%;
    }

    .dashboard-grid {
      grid-template-columns: 1fr;
    }
  }

  .dashboard-summary,
  .dashboard-updated {
    margin: 8px 0;
    font-size: 13px;
    color: var(--el-text-color-regular);
  }

  .dashboard-cell {
    min-width: 0;
    padding: 8px;
    overflow-wrap: anywhere;
    border: 1px solid var(--el-border-color-light);
    border-radius: 8px;
  }

  .query-panel {
    padding: 12px;
    background: var(--el-fill-color-light);
    border-radius: 8px;
  }

  .query-panel summary {
    font-weight: 600;
    cursor: pointer;
  }

  .query-fields {
    display: grid;
    grid-template-columns: repeat(auto-fit, minmax(min(100%, 280px), 1fr));
    gap: 12px;
    margin: 12px 0;
  }

  .query-item,
  .query-actions,
  .dashboard-title {
    display: flex;
    flex-wrap: wrap;
    gap: 8px;
    align-items: center;
  }

  .query-item > :deep(.el-input),
  .query-item > :deep(.el-select) {
    flex: 1 1 120px;
    min-width: 0;
  }

  .query-error {
    flex-basis: 100%;
    color: var(--el-color-danger);
  }

  .query-actions :deep(.el-button + .el-button) {
    margin-left: 0;
  }

  .dashboard-title {
    justify-content: space-between;
    margin-bottom: 6px;
    font-weight: 600;
    text-align: center;
  }

  .dashboard-chart {
    width: 100%;
    height: 300px;
  }

  /* 表格自由增长：卡片体改 flex 列布局 + 表格壳 flex:1 定高，
     表格 height="100%" 内部滚动，防矮视口下行被 .el-card__body 裁切不可达 */
  .art-table-card :deep(.el-card__body) {
    display: flex;
    flex-direction: column;
  }

  .report-table-wrap {
    flex: 1;
    min-height: 0;
  }
</style>

<!-- 设计/预览弹窗内容 teleport 到 body，图表数不定：非 scoped 类限定滚动（同 track-app-dialog 范式），防矮视口截断 -->
<style>
  .report-design-dialog .el-dialog__body,
  .report-preview-dialog .el-dialog__body {
    max-height: 72vh;
    overflow-y: auto;
  }
</style>
