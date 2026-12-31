import { watch, type Ref } from 'vue'
import { useI18n } from 'vue-i18n'
import { ElMessageBox } from 'element-plus'
import { useLatestRequest } from '../datasource/useLatestRequest'
import { analyzeQuestion, predictQuestion } from './askText'
import { fetchDatasetAnalyze, fetchDatasetPredict, fetchDatasetSqlRerun } from '../../api'
import {
  detectChartableDataset,
  type DatasetRow,
  type ChartableDataset
} from './datasetResultUtils'

export interface DatasetChatMessage {
  role: 'user' | 'assistant'
  content: string
  question?: string
  sql?: string
  rows?: DatasetRow[]
  chart?: ChartableDataset
  view?: 'table' | 'bar' | 'line'
  elapsedMs?: number
  pending?: boolean
  askFailed?: boolean
  analyzing?: boolean
  predicting?: boolean
  rerunning?: boolean
}

export function setResult(m: DatasetChatMessage, rows: DatasetRow[] | undefined) {
  m.rows = Array.isArray(rows) ? rows : []
  m.chart = detectChartableDataset(m.rows)
  m.view = 'table'
}

export function useDatasetPreview(datasetId: Ref<string>) {
  const { t } = useI18n()
  const lifecycle = useLatestRequest()
  let current = lifecycle.begin()
  watch(
    datasetId,
    () => {
      current = lifecycle.begin()
    },
    { flush: 'sync' }
  )

  async function explain(m: DatasetChatMessage, action: 'analyzing' | 'predicting') {
    if (!current() || m.pending || m[action] || m.rerunning) return
    const valid = current
    const id = datasetId.value
    m[action] = true
    try {
      if (action === 'analyzing') {
        const r = await fetchDatasetAnalyze({
          datasetId: id,
          question: m.sql ? analyzeQuestion(m.sql) : m.question || ''
        })
        if (valid())
          m.content +=
            '\n' + t('aiDatasetRun.analysisPrefix') + ' ' + (r?.analysis || JSON.stringify(r))
      } else {
        const r = await fetchDatasetPredict({
          datasetId: id,
          question: m.sql ? predictQuestion(m.sql) : m.question || ''
        })
        if (valid())
          m.content +=
            '\n' + t('aiDatasetRun.predictionPrefix') + ' ' + (r?.suggestion || JSON.stringify(r))
      }
    } catch {
      // Preserve the preview and allow a retry after HTTP errors.
    } finally {
      if (valid()) m[action] = false
    }
  }

  async function editSql(m: DatasetChatMessage) {
    if (!current() || m.pending || m.rerunning || m.analyzing || m.predicting) return
    const valid = current
    const id = datasetId.value
    // Lock before the prompt, including the time the user spends editing.
    m.rerunning = true
    try {
      let value: string
      try {
        const res = await ElMessageBox.prompt(t('aiDatasetRun.editSqlPrompt'), 'SQL', {
          inputValue: m.sql,
          inputType: 'textarea',
          inputValidator: (text: string) => !!text?.trim()
        })
        value = res.value
      } catch {
        return
      }
      if (!valid() || !value?.trim()) return
      const start = performance.now()
      try {
        const r = await fetchDatasetSqlRerun({ datasetId: id, id, sql: value })
        if (!valid()) return
        setResult(m, r?.rows)
        m.content = r?.message || t('aiDatasetRun.rerun')
      } catch {
        if (!valid()) return
        m.rows = undefined
        m.chart = undefined
        m.view = 'table'
        m.content = t('c5AiRagOps.dataset.rerunFailed')
      }
      m.askFailed = false
      m.elapsedMs = performance.now() - start
      m.sql = value
    } finally {
      if (valid()) m.rerunning = false
    }
  }

  return {
    editSql,
    analyze: (m: DatasetChatMessage) => explain(m, 'analyzing'),
    predict: (m: DatasetChatMessage) => explain(m, 'predicting')
  }
}
