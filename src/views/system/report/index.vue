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
              v-if="!loading && listFailed"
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
            <span v-else aria-hidden="true"></span
          ></template>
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
      :before-close="beforeEditClose"
      :title="
        form.id != null
          ? $t('pages.system.report.editReport')
          : $t('pages.system.report.createReport')
      "
      width="min(640px, 94vw)"
      align-center
      destroy-on-close
      class="report-design-dialog"
      :close-on-click-modal="false"
    >
      <ElForm
        ref="formRef"
        :model="form"
        :rules="rules"
        :disabled="saving && form.id == null"
        label-width="auto"
      >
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
        <ElButton data-gate-ignore="shell" @click="closeDialog">{{ $t('common.cancel') }}</ElButton>
        <ElButton data-gate-action="edit" type="primary" :loading="saving" @click="submit">{{
          $t('table.form.submit')
        }}</ElButton>
      </template>
    </ElDialog>

    <ReportPreview
      v-model="previewVisible"
      v-model:fields="queryFields"
      :preview-name="previewName"
      :preview-charts="previewCharts"
      :query="query"
      @run="runQuery"
      @reset="resetQuery"
      @retry="loadChart"
      @download="downloadChartCsv"
      @failed="chartFailed"
    />
  </div>
</template>

<script setup lang="ts">
  import { useFormDirtyGuard } from '@/hooks/core/useFormDirtyGuard'
  import { useDeleteConfirmation } from '../shared/useDeleteConfirmation'
  import { cloneFormValue } from '@/utils/form/deepClone'
  import ReportPreview from './ReportPreview.vue'
  import { parseCharts, validChart, type ChartCfg, type ReportRow } from './reportChart'
  import { useReportPreview } from './useReportPreview'
  import ArtEmptyState from '@/components/core/others/art-empty-state/index.vue'
  import { computed, onBeforeUnmount, onDeactivated, onMounted, reactive, ref, watch } from 'vue'
  import { useWindowSize } from '@vueuse/core'
  import type { FormInstance, FormRules } from 'element-plus'
  import {
    fetchReportDatasets,
    fetchReportList,
    fetchSaveReport,
    fetchRemoveReport,
    fetchRemoveReports
  } from '@/api/system-manage'
  import { ElMessage, ElMessageBox } from 'element-plus'
  import { useI18n } from 'vue-i18n'

  defineOptions({ name: 'Report' })

  const { t } = useI18n()
  const { width: viewportWidth } = useWindowSize()
  const fixedLeft = computed(() => (viewportWidth.value >= 768 ? 'left' : false))
  const fixedRight = computed(() => (viewportWidth.value >= 768 ? 'right' : false))

  type ReportData = Awaited<ReturnType<typeof fetchReportList>>[number]
  type SavedReport = ReportData & { id: string | number }
  const tableData = ref<ReportData[]>([])
  const selected = ref<SavedReport[]>([])
  const keyword = ref('')
  const datasets = ref<Awaited<ReturnType<typeof fetchReportDatasets>>>([])
  const loading = ref(true)
  const dialogVisible = ref(false)
  const listFailed = ref(false)
  let listSeq = 0
  const formRef = ref<FormInstance>()

  const {
    previewVisible,
    previewName,
    previewCharts,
    queryFields,
    query,
    preview: openPreview,
    runQuery,
    resetQuery,
    loadChart,
    chartFailed,
    downloadChartCsv
  } = useReportPreview()
  const preview = (row: ReportRow) => {
    dialogVisible.value = false
    return openPreview(row)
  }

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

  const chartCount = (row: ReportRow) => parseCharts(row)?.length ?? '—'

  const loadData = async (): Promise<void> => {
    if (disposed) return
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

  let disposed = false
  onMounted(async () => {
    void loadData()
    try {
      const options = await fetchReportDatasets()
      if (!disposed) datasets.value = options || []
    } catch {
      /* http 拦截器已弹错 */
    }
  })

  const closeDialogs = (): void => {
    dialogVisible.value = false
    previewVisible.value = false
    ElMessageBox.close()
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
    editGuard.markClean()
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
  const editGuard = useFormDirtyGuard(() => form, {
    enabled: dialogVisible,
    watchRouteLeave: true
  })
  const beforeEditClose = (done: () => void) => {
    if (!saving.value) return editGuard.beforeClose(done)
  }
  const closeDialog = () =>
    beforeEditClose(() => {
      dialogVisible.value = false
    })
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
      const snapshot = cloneFormValue(form)
      await fetchSaveReport({
        ...snapshot,
        reportKey: snapshot.charts[0].dataset,
        chartType: snapshot.charts[0].chartType,
        charts: JSON.stringify(snapshot.charts)
      })
      if (!isCurrent()) return
      editGuard.markClean(snapshot)
      void loadData()
      if (editGuard.isDirty.value) {
        ElMessage.warning(t('common.dirtyGuard.changedDuringSave'))
        return
      }
      dialogVisible.value = false
      ElMessage.success(t('pages.system.report.saveSuccess'))
    } catch {
      // 字段错误由表单展示，保存失败由请求层提示。
    } finally {
      if (seq === editSeq) saving.value = false
    }
  }

  const onSelect = (rows: ReportData[]): void => {
    selected.value = rows.filter((row): row is SavedReport => row.id != null)
  }

  const confirmRemoval = useDeleteConfirmation('pages.system.report.removeTitle')
  const afterRemove = () => {
    ElMessage.success(t('pages.system.report.removeSuccess'))
    return loadData()
  }

  const removeSelected = (): void => {
    const ids = selected.value.map((row) => row.id)
    if (!ids.length) {
      ElMessage.warning(t('pages.system.report.selectFirst'))
      return
    }
    void confirmRemoval(
      t('pages.system.report.removeSelectedConfirm', { n: ids.length }),
      () => fetchRemoveReports(ids),
      afterRemove
    )
  }

  const remove = ({ id, reportName }: SavedReport): void => {
    void confirmRemoval(
      t('pages.system.report.removeConfirm', { name: reportName }),
      () => fetchRemoveReport(id),
      afterRemove
    )
  }

  onDeactivated(closeDialogs)

  onBeforeUnmount(() => {
    dialogVisible.value = false
    disposed = true
    listSeq++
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

  @media (width <= 768px) {
    .chart-list {
      margin-left: 0;
    }

    .chart-title,
    .chart-ds,
    .chart-type {
      width: 100%;
    }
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
