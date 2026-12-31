<template>
  <div class="art-full-height ai-dataset-run">
    <AiNotFound
      v-if="notFound"
      :what="$t('aiDatasetRun.what')"
      :id="datasetId"
      back-path="/ai/dataset"
      :back-text="$t('aiDatasetRun.backToList')"
    />
    <ElCard v-else class="art-table-card" shadow="never">
      <div class="hd">
        <ElButton data-gate-ignore="shell" @click="$router.back()"
          ><ArtSvgIcon icon="ri:arrow-left-line" class="btn-icon" />{{
            $t('aiDatasetRun.back')
          }}</ElButton
        >
        <div class="hd-main">
          <h3>{{ dataset?.name || $t('aiDatasetList.run') }}</h3>
          <p v-if="dataset?.description" class="hd-desc">{{ dataset.description }}</p>
        </div>
      </div>
      <div v-if="suggests.length" class="suggest">
        <ElTag v-for="s in suggests" :key="s" class="tag" effect="plain" @click="ask(s)">{{
          s
        }}</ElTag>
      </div>
      <div ref="boxRef" class="msgs">
        <div v-if="!messages.length" class="msgs-empty">
          <ArtEmptyState
            scene="empty-ai"
            :title="dataset?.name || $t('aiDatasetList.run')"
            :description="$t('aiDatasetRun.askPlaceholder')"
          />
        </div>
        <div v-for="(m, i) in messages" :key="i" class="msg" :class="m.role">
          <div class="role">{{
            m.role === 'user' ? $t('aiDatasetRun.question') : $t('aiDatasetRun.answer')
          }}</div>
          <div class="body" :class="{ result: m.chart }">
            <div>{{ m.content }}</div>
            <div v-if="m.chart || m.elapsedMs != null" class="kpis tabular-nums">
              <template v-if="m.chart">
                <span>{{ t('c5AiRagOps.dataset.rows', { n: m.rows?.length ?? 0 }) }}</span>
                <span>{{ t('c5AiRagOps.dataset.columns', { n: m.chart.columns.length }) }}</span>
              </template>
              <span>{{ t('c5AiRagOps.elapsed') }} {{ formatDurationMs(m.elapsedMs) }}</span>
            </div>
            <details v-if="m.sql" class="sql">
              <summary>{{ t('c5AiRagOps.dataset.preview') }}</summary>
              <ElButton data-gate-action="special" link type="primary" @click="copySql(m.sql)">
                <ArtSvgIcon icon="ri:file-copy-line" class="btn-icon" />
                {{ t('c5AiRagOps.dataset.copy') }}
              </ElButton>
              <pre class="art-code-pre">{{ m.sql }}</pre>
            </details>
            <template v-if="m.rows?.length && m.chart">
              <div class="view-tools">
                <ElRadioGroup
                  v-if="m.chart.canChart"
                  v-model="m.view"
                  size="small"
                  :aria-label="t('c5AiRagOps.dataset.view')"
                >
                  <ElRadioButton value="table">{{ t('c5AiRagOps.dataset.table') }}</ElRadioButton>
                  <ElRadioButton value="bar">{{ t('c5AiRagOps.dataset.bar') }}</ElRadioButton>
                  <ElRadioButton value="line">{{ t('c5AiRagOps.dataset.line') }}</ElRadioButton>
                </ElRadioGroup>
                <ElButton data-gate-action="export" size="small" @click="exportCsv(m)">
                  <ArtSvgIcon icon="ri:download-line" class="btn-icon" />
                  {{ t('c5AiRagOps.dataset.export') }}
                </ElButton>
              </div>
              <DatasetResultChart
                v-if="m.chart.canChart && (m.view === 'bar' || m.view === 'line')"
                :data="m.chart"
                :type="m.view"
              />
              <ElTable v-else :data="m.rows" size="small" max-height="260">
                <ElTableColumn
                  v-for="c in m.chart.columns"
                  :key="c"
                  :label="c"
                  min-width="100"
                  :formatter="(row: DatasetRow) => String(row[c] ?? '')"
                />
              </ElTable>
            </template>
            <div v-if="m.role === 'assistant' && !m.pending" class="ops">
              <ElButton
                data-gate-action="edit"
                link
                size="small"
                :loading="m.analyzing"
                :disabled="m.rerunning"
                @click="analyze(m)"
                >{{ $t('aiDatasetRun.analyze') }}</ElButton
              >
              <ElButton
                data-gate-action="edit"
                link
                size="small"
                :loading="m.predicting"
                :disabled="m.rerunning"
                @click="predict(m)"
                >{{ $t('aiDatasetRun.predict') }}</ElButton
              >
              <ElButton
                data-gate-action="edit"
                link
                size="small"
                :loading="m.rerunning"
                :disabled="m.analyzing || m.predicting"
                @click="editSql(m)"
                >{{ $t('aiDatasetRun.editSql') }}</ElButton
              >
            </div>
          </div>
        </div>
      </div>
      <div class="input">
        <ElInput
          v-model="question"
          type="textarea"
          :rows="2"
          :placeholder="$t('aiDatasetRun.askPlaceholder')"
          @keydown.enter.exact.prevent="ask()"
        />
        <ElButton data-gate-action="query" type="primary" :loading="asking" @click="ask()"
          ><ArtSvgIcon v-if="!asking" icon="ri:send-plane-line" class="btn-icon" />{{
            $t('aiDatasetRun.ask')
          }}</ElButton
        >
      </div>
    </ElCard>
  </div>
</template>
<script setup lang="ts">
  import ArtEmptyState from '@/components/core/others/art-empty-state/index.vue'
  import { useI18n } from 'vue-i18n'
  import { computed, nextTick, onMounted, reactive, ref } from 'vue'
  import { analyzeQuestion, predictQuestion } from './askText'
  import AiNotFound from '../shared/AiNotFound.vue'
  import { useRoute } from 'vue-router'
  import { ElMessage, ElMessageBox } from 'element-plus'
  import { copyText } from '@/utils/clipboard'
  import DatasetResultChart from './components/DatasetResultChart.vue'
  import {
    buildSafeCsv,
    detectChartableDataset,
    formatDurationMs,
    type DatasetRow,
    type ChartableDataset
  } from './datasetResultUtils'
  import {
    fetchAiDatasetDetail,
    fetchDatasetAnalyze,
    fetchDatasetAsk,
    fetchDatasetPredict,
    fetchDatasetSqlRerun,
    fetchDatasetSuggest
  } from '../../api'
  defineOptions({ name: 'AiDatasetRun' })
  const { t } = useI18n()
  /** id 不存在或已删除时只显示占位与返回入口 */
  const notFound = ref(false)
  const route = useRoute()
  const datasetId = computed(() => route.params.id as string)
  const dataset = ref<{ id?: string | number; name?: string; description?: string } | null>(null)
  const suggests = ref<string[]>([])
  interface DatasetChatMessage {
    role: 'user' | 'assistant'
    content: string
    question?: string
    sql?: string
    rows?: DatasetRow[]
    chart?: ChartableDataset
    view?: 'table' | 'bar' | 'line'
    elapsedMs?: number
    pending?: boolean
    analyzing?: boolean
    predicting?: boolean
    rerunning?: boolean
  }
  const messages = ref<DatasetChatMessage[]>([])

  function setResult(m: DatasetChatMessage, rows: DatasetRow[] | undefined) {
    m.rows = Array.isArray(rows) ? rows : []
    m.chart = detectChartableDataset(m.rows)
    m.view = 'table'
  }

  async function copySql(sql: string) {
    try {
      const copied: unknown = await copyText(sql)
      if (copied === false) throw new Error()
      ElMessage.success(t('c5AiRagOps.dataset.copied'))
    } catch {
      ElMessage.warning(t('c5AiRagOps.dataset.copyFailed'))
    }
  }

  function exportCsv(m: DatasetChatMessage) {
    if (!m.rows?.length) return
    const csv = buildSafeCsv(m.rows, m.chart?.columns)
    const url = URL.createObjectURL(new Blob([csv], { type: 'text/csv;charset=utf-8' }))
    const link = document.createElement('a')
    link.href = url
    link.download = 'dataset-' + datasetId.value + '.csv'
    link.click()
    setTimeout(() => URL.revokeObjectURL(url), 1000)
  }
  const question = ref('')
  const asking = ref(false)
  const boxRef = ref<HTMLElement | null>(null)

  async function loadSuggest() {
    try {
      suggests.value = (await fetchDatasetSuggest(datasetId.value)) || []
    } catch {
      suggests.value = []
    }
  }
  async function scroll() {
    await nextTick()
    if (boxRef.value) boxRef.value.scrollTop = boxRef.value.scrollHeight
  }
  async function ask(q?: string) {
    const text = (q || question.value).trim()
    if (!text || asking.value) return
    question.value = ''
    messages.value.push({ role: 'user', content: text })
    const bot = reactive<DatasetChatMessage>({
      role: 'assistant',
      content: '',
      question: text,
      pending: true
    })
    messages.value.push(bot)
    asking.value = true
    await scroll()
    const start = performance.now()
    try {
      const r = await fetchDatasetAsk({ datasetId: datasetId.value, question: text })
      bot.elapsedMs = performance.now() - start
      bot.sql = r?.sql || ''
      setResult(bot, r?.rows)
      bot.content = t('aiDatasetRun.queryDoneRows', { n: bot.rows?.length ?? 0 })
    } catch (e) {
      bot.elapsedMs = performance.now() - start
      bot.content = e instanceof Error && e.message ? e.message : t('aiDatasetRun.askFailed')
    } finally {
      bot.pending = false
      asking.value = false
      await scroll()
    }
  }
  // 等模型回答可能要一两分钟：等的时候按钮转圈、不能再点，免得以为没反应又点一次，多花一次模型调用
  async function analyze(m: DatasetChatMessage) {
    if (m.analyzing) return
    m.analyzing = true
    try {
      const r = await fetchDatasetAnalyze({
        datasetId: datasetId.value,
        question: m.sql ? analyzeQuestion(m.sql) : m.question || ''
      })
      m.content +=
        '\n' + t('aiDatasetRun.analysisPrefix') + ' ' + (r?.analysis || JSON.stringify(r))
    } finally {
      m.analyzing = false
    }
  }
  async function predict(m: DatasetChatMessage) {
    if (m.predicting) return
    m.predicting = true
    try {
      const r = await fetchDatasetPredict({
        datasetId: datasetId.value,
        question: m.sql ? predictQuestion(m.sql) : m.question || ''
      })
      m.content +=
        '\n' + t('aiDatasetRun.predictionPrefix') + ' ' + (r?.suggestion || JSON.stringify(r))
    } finally {
      m.predicting = false
    }
  }
  async function editSql(m: DatasetChatMessage) {
    if (m.rerunning || m.analyzing || m.predicting) return
    let value: string
    try {
      const res = await ElMessageBox.prompt(t('aiDatasetRun.editSqlPrompt'), 'SQL', {
        inputValue: m.sql,
        inputType: 'textarea'
      })
      value = res.value
    } catch {
      return
    }
    m.rerunning = true
    const start = performance.now()
    try {
      const r = await fetchDatasetSqlRerun({
        datasetId: datasetId.value,
        id: datasetId.value,
        sql: value
      })
      m.elapsedMs = performance.now() - start
      m.sql = value
      setResult(m, r?.rows)
      m.content = r?.message || t('aiDatasetRun.rerun')
    } catch {
      m.elapsedMs = performance.now() - start
      m.sql = value
      m.rows = undefined
      m.chart = undefined
      m.content = t('c5AiRagOps.dataset.rerunFailed')
    } finally {
      m.rerunning = false
    }
  }
  onMounted(async () => {
    if (!/^\d{1,19}$/.test(String(datasetId.value || ''))) {
      notFound.value = true
      return
    }
    try {
      const detail = await fetchAiDatasetDetail(datasetId.value, { showErrorMessage: false })
      if (!detail?.id) {
        notFound.value = true
        return
      }
      dataset.value = detail
    } catch {
      notFound.value = true
      return
    }
    await loadSuggest()
  })
</script>
<style scoped>
  .ai-dataset-run :deep(.el-card__body) {
    display: flex;
    flex-direction: column;
    height: calc(100vh - 160px);
  }

  .hd {
    display: flex;
    gap: 12px;
    align-items: center;
    margin-bottom: 10px;
  }

  .hd-main {
    min-width: 0;
  }

  .hd h3 {
    margin: 0;
    font-size: 16px;
    font-weight: 600;
  }

  .hd-desc {
    margin: 2px 0 0;
    overflow: hidden;
    text-overflow: ellipsis;
    font-size: 12px;
    color: var(--el-text-color-secondary);
    white-space: nowrap;
  }

  .suggest {
    display: flex;
    flex-wrap: wrap;
    gap: 8px;
    margin-bottom: 10px;
  }

  .tag {
    cursor: pointer;
    transition:
      border-color 0.15s ease,
      color 0.15s ease;
  }

  .tag:hover {
    color: var(--art-primary-text, var(--el-color-primary));
    border-color: var(--art-primary-text, var(--el-color-primary));
  }

  .msgs {
    display: flex;
    flex: 1;
    flex-direction: column;
    min-height: 0;
    padding: 8px 0;
    overflow: auto;
  }

  .msgs-empty {
    display: flex;
    flex: 1;
    align-items: center;
    justify-content: center;
    min-height: 220px;
  }

  .msg {
    display: flex;
    gap: 10px;
    margin-bottom: 12px;
  }

  .msg.user {
    flex-direction: row-reverse;
  }

  .role {
    flex: 0 0 auto;
    min-width: 32px;
    height: 32px;
    padding-inline: 5px;
    font-size: 12px;
    line-height: 32px;
    text-align: center;
    background: var(--el-fill-color);
    border-radius: 16px;
  }

  .body {
    min-width: 0;
    max-width: 80%;
    padding: 10px;
    overflow-wrap: anywhere;
    border: 1px solid var(--el-border-color-lighter);
    border-radius: 8px;
  }

  .result {
    flex: 1;
    max-width: 100%;
  }

  .kpis,
  .view-tools,
  .ops {
    display: flex;
    flex-wrap: wrap;
    gap: 8px;
    align-items: center;
    margin-block: 10px;
  }

  .kpis span {
    padding: 3px 8px;
    font-size: 12px;
    color: var(--el-text-color-regular);
    background: var(--el-fill-color-light);
    border-radius: 4px;
  }

  .view-tools {
    justify-content: space-between;
  }

  .sql summary {
    color: var(--el-color-primary);
    cursor: pointer;
  }

  .sql pre {
    max-height: 240px;
    overflow: auto;
    white-space: pre-wrap;
  }

  @media (width <= 640px) {
    .view-tools :deep(.el-radio-button__inner) {
      padding-inline: 8px;
    }

    .ops :deep(.el-button) {
      margin-left: 0;
    }

    .input :deep(.el-textarea) {
      min-width: 0;
    }

    .msg.assistant {
      flex-direction: column;
    }

    .result {
      flex: none;
      width: 100%;
    }

    .role {
      align-self: flex-start;
    }
  }

  .sql {
    margin-top: 8px;
  }

  .ops {
    margin-top: 6px;
  }

  .input {
    display: flex;
    gap: 8px;
    align-items: flex-end;
    padding-top: 8px;
    border-top: 1px solid var(--el-border-color-lighter);
  }
</style>
