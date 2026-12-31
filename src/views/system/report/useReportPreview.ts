import { computed, onBeforeUnmount, onDeactivated, ref, watch } from 'vue'
import { useI18n } from 'vue-i18n'
import { fetchReportPreviewDataset } from '@/api/system-manage'
import {
  parseCharts,
  validPoint,
  type ChartPoint,
  type PreviewChart,
  type ReportRow
} from './reportChart'
import request from '@/utils/http'
import { buildSafeCsv, csvFilename, validateQuery, type QueryField } from './reportExportHelper'

export function useReportPreview() {
  const { t } = useI18n()
  const previewVisible = ref(false)
  const previewName = ref('')
  const previewCharts = ref<PreviewChart[]>([])
  let previewToken = 0
  const dateFields = (): QueryField[] =>
    ['startDate', 'endDate'].map((name) => ({ name, type: 'date', value: '' }))
  const queryFields = ref<QueryField[]>(dateFields())
  const query = computed(() => validateQuery(queryFields.value))
  let applied: Record<string, string | number> = {}
  const runQuery = async () => {
    if (!query.value.valid || !previewVisible.value) return
    applied = { ...query.value.params }
    previewToken++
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
    } catch {
      if (!current()) return
      chartFailed(idx)
    }
  }

  function chartFailed(idx: number) {
    const item = previewCharts.value[idx]
    if (!item || !previewVisible.value) return
    item.errorKey = 'pages.system.report.datasetFailed'
    item.status = 'error'
    item.updatedAt = undefined
  }

  const preview = async (row: ReportRow): Promise<void> => {
    previewToken++
    queryFields.value = dateFields()
    applied = {}
    previewName.value = row.reportName
    previewCharts.value = (parseCharts(row) ?? []).map((cfg) => ({
      ...cfg,
      status: 'idle',
      data: [],
      errorKey: ''
    }))
    previewVisible.value = true
    await Promise.all(previewCharts.value.map((_, idx) => loadChart(idx)))
  }

  function invalidate() {
    previewToken++
  }
  watch(
    previewVisible,
    (visible) => {
      if (!visible) invalidate()
    },
    { flush: 'sync' }
  )
  onDeactivated(() => {
    previewVisible.value = false
  })
  onBeforeUnmount(invalidate)

  return {
    previewVisible,
    previewName,
    previewCharts,
    queryFields,
    query,
    preview,
    runQuery,
    resetQuery,
    loadChart,
    chartFailed,
    downloadChartCsv
  }
}
