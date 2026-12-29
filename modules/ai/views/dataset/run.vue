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
          <div class="body">
            <div>{{ m.content }}</div>
            <pre v-if="m.sql" class="art-code-pre sql">{{ m.sql }}</pre>
            <ElTable
              v-if="m.rows?.length"
              :data="m.rows"
              size="small"
              max-height="220"
              style="margin-top: 8px"
            >
              <ElTableColumn
                v-for="c in Object.keys(m.rows[0] || {})"
                :key="c"
                :prop="c"
                :label="c"
                min-width="100"
              />
            </ElTable>
            <div v-if="m.role === 'assistant'" class="ops">
              <ElButton
                data-gate-action="edit"
                link
                size="small"
                :loading="m.analyzing"
                @click="analyze(m)"
                >{{ $t('aiDatasetRun.analyze') }}</ElButton
              >
              <ElButton
                data-gate-action="edit"
                link
                size="small"
                :loading="m.predicting"
                @click="predict(m)"
                >{{ $t('aiDatasetRun.predict') }}</ElButton
              >
              <ElButton data-gate-action="edit" link size="small" @click="editSql(m)">{{
                $t('aiDatasetRun.editSql')
              }}</ElButton>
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
  import { computed, nextTick, onMounted, ref } from 'vue'
  import { analyzeQuestion, predictQuestion } from './askText'
  import AiNotFound from '../shared/AiNotFound.vue'
  import { useRoute } from 'vue-router'
  import { ElMessageBox } from 'element-plus'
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
  const messages = ref<any[]>([])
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
    const bot: any = { role: 'assistant', content: '', sql: '', rows: [] as any[] }
    messages.value.push(bot)
    asking.value = true
    await scroll()
    try {
      const r = await fetchDatasetAsk({ datasetId: datasetId.value, question: text })
      bot.sql = r?.sql || ''
      bot.rows = r?.rows || []
      bot.content = Array.isArray(bot.rows)
        ? t('aiDatasetRun.queryDoneRows', { n: bot.rows.length })
        : t('aiDatasetRun.queryDone')
    } catch (e: any) {
      bot.content = e?.message || t('aiDatasetRun.askFailed')
    } finally {
      asking.value = false
      await scroll()
    }
  }
  // 等模型回答可能要一两分钟：等的时候按钮转圈、不能再点，免得以为没反应又点一次，多花一次模型调用
  async function analyze(m: any) {
    if (m.analyzing) return
    m.analyzing = true
    try {
      const r = await fetchDatasetAnalyze({
        datasetId: datasetId.value,
        question: m.sql ? analyzeQuestion(m.sql) : question.value
      })
      m.content +=
        '\n' + t('aiDatasetRun.analysisPrefix') + ' ' + (r?.analysis || JSON.stringify(r))
    } finally {
      m.analyzing = false
    }
  }
  async function predict(m: any) {
    if (m.predicting) return
    m.predicting = true
    try {
      const r = await fetchDatasetPredict({
        datasetId: datasetId.value,
        question: m.sql ? predictQuestion(m.sql) : question.value
      })
      m.content +=
        '\n' + t('aiDatasetRun.predictionPrefix') + ' ' + (r?.suggestion || JSON.stringify(r))
    } finally {
      m.predicting = false
    }
  }
  async function editSql(m: any) {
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
    try {
      const r = await fetchDatasetSqlRerun({
        datasetId: datasetId.value,
        id: datasetId.value,
        sql: value
      })
      m.sql = value
      m.rows = r?.rows || []
      m.content = r?.message || t('aiDatasetRun.rerun')
    } catch {
      /* 失败提示由请求层展示 */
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
    width: 32px;
    height: 32px;
    font-size: 12px;
    line-height: 32px;
    text-align: center;
    background: var(--el-fill-color);
    border-radius: 50%;
  }

  .body {
    max-width: 80%;
    padding: 10px;
    border: 1px solid var(--el-border-color-lighter);
    border-radius: 8px;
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
