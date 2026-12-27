<!-- 问数据：中文提问 → 埋点分析指标/图/表 → 相关回放跳 /track/replay
     读权限 sys:track-ask:list；与 AI dataset 问数 / 通用 Chat 无关 -->
<template>
  <div class="track-ask-page art-full-height">
    <ElAlert
      v-if="!canAsk"
      type="warning"
      :closable="false"
      :title="$t('pages.track.ask.noPerm')"
      class="track-ask-alert"
    />

    <template v-else>
      <div class="track-toolbar">
        <ElSelect
          v-model="appKey"
          :loading="appsLoading"
          :placeholder="$t('pages.track.shared.appPlaceholder')"
          class="track-app-select"
        >
          <ElOption v-for="o in appOptions" :key="o.value" :label="o.label" :value="o.value" />
        </ElSelect>
        <ElRadioGroup v-model="days">
          <ElRadioButton :value="1">{{ $t('pages.track.shared.today') }}</ElRadioButton>
          <ElRadioButton :value="7">{{ $t('pages.track.shared.last7Days') }}</ElRadioButton>
          <ElRadioButton :value="30">{{ $t('pages.track.shared.last30Days') }}</ElRadioButton>
        </ElRadioGroup>
      </div>

      <ElAlert
        v-if="usingMock"
        type="info"
        :closable="false"
        :title="$t('pages.track.ask.mockHint')"
        class="track-ask-alert"
      />

      <div class="art-card track-ask-input">
        <ElInput
          v-model="question"
          type="textarea"
          :rows="3"
          maxlength="500"
          show-word-limit
          :placeholder="$t('pages.track.ask.placeholder')"
          @keydown.enter.exact.prevent="submit"
        />
        <div class="track-ask-input-ops">
          <div class="track-ask-samples">
            <ElButton
              v-for="sample in sampleQuestions"
              :key="sample"
              data-gate-action="query"
              size="small"
              plain
              @click="askSample(sample)"
            >
              {{ sample }}
            </ElButton>
          </div>
          <ElButton data-gate-action="query" type="primary" :loading="loading" @click="submit"
            ><ArtSvgIcon icon="ri:send-plane-line" class="btn-icon" />{{
              $t('pages.track.ask.ask')
            }}</ElButton
          >
        </div>
      </div>

      <div v-loading="loading" class="track-ask-body">
        <ArtEmptyState
          scene="empty-chart"
          size="compact"
          v-if="!result && !errorText"
          :description="$t('pages.track.ask.emptyIdle')"
        />

        <ElAlert
          v-if="errorText"
          type="error"
          :closable="false"
          :title="errorText"
          class="track-ask-alert"
        />

        <template v-if="result">
          <div class="art-card track-ask-result">
            <p class="track-card-title">{{ $t('pages.track.ask.result') }}</p>
            <p class="track-ask-summary">{{ result.summary }}</p>
            <p class="track-ask-meta">
              {{ $t('pages.track.ask.intent') }}：{{ intentLabel(result.intent) }} ·
              {{ resultTypeLabel(result.resultType) }}
            </p>

            <ElAlert
              v-if="showUnsupported"
              type="info"
              :closable="false"
              :title="$t('pages.track.ask.unsupportedHint')"
              class="track-ask-alert"
            />

            <ElAlert
              v-for="(w, i) in result.warnings || []"
              :key="i"
              type="warning"
              :closable="false"
              :title="w"
              class="track-ask-alert"
            />

            <ElRow
              v-if="showMetrics && metricEntries.length"
              :gutter="12"
              class="track-ask-metrics"
            >
              <ElCol v-for="m in metricEntries" :key="m.key" :xs="12" :sm="8" :md="6">
                <div class="track-stat-card art-card">
                  <div class="track-stat-count">{{ m.displayValue }}</div>
                  <div class="track-stat-label">{{ m.label }}</div>
                </div>
              </ElCol>
            </ElRow>

            <div v-if="showSeries" class="track-ask-chart">
              <p class="track-card-title">{{ $t('pages.track.ask.series') }}</p>
              <ArtLineChart
                :data="chartSeries"
                :x-axis-data="chartLabels"
                :colors="SERIES_COLORS"
                height="280px"
                show-legend
              />
            </div>

            <div v-if="showTable" class="track-ask-table">
              <p class="track-card-title">{{ $t('pages.track.ask.table') }}</p>
              <ElTable :data="tableRows" size="default" max-height="360">
                <ElTableColumn
                  v-for="(col, idx) in tableCols"
                  :key="col"
                  :prop="col"
                  :label="col"
                  :fixed="idx === 0 && tableCols.length >= 6 ? 'left' : undefined"
                  min-width="120"
                  show-overflow-tooltip
                />
                <template #empty>
                  <ArtEmptyState
                    scene="empty-chart"
                    size="compact"
                    :description="$t('pages.track.shared.noData')"
                  />
                </template>
              </ElTable>
            </div>

            <div v-if="rawPreview" class="track-ask-raw">
              <p class="track-card-title">{{ $t('pages.track.ask.raw') }}</p>
              <ElTable
                v-if="rawPreview.kind === 'table'"
                :data="rawPreview.rows"
                size="default"
                max-height="360"
              >
                <ElTableColumn
                  v-for="(col, idx) in rawPreview.cols"
                  :key="col"
                  :prop="col"
                  :label="col"
                  :fixed="idx === 0 && rawPreview.cols.length >= 6 ? 'left' : undefined"
                  min-width="120"
                  show-overflow-tooltip
                />
              </ElTable>
              <pre v-else class="art-code-pre track-ask-raw-json">{{ rawPreview.text }}</pre>
            </div>
          </div>

          <div class="art-card track-ask-replays">
            <p class="track-card-title">{{ $t('pages.track.ask.replays') }}</p>
            <ElAlert
              v-if="result.replayDenied"
              type="warning"
              :closable="false"
              :title="$t('pages.track.ask.replayDenied')"
              class="track-ask-alert"
            />
            <ArtEmptyState
              scene="empty-chart"
              size="compact"
              v-else-if="result.replayEmpty || !result.replays?.length"
              :description="$t('pages.track.ask.replayEmpty')"
            />
            <ElTable v-else :data="result.replays" size="default">
              <ElTableColumn
                prop="sessionId"
                :label="$t('pages.track.shared.session')"
                min-width="160"
                fixed="left"
                class-name="font-mono-code"
                show-overflow-tooltip
              />
              <ElTableColumn
                prop="entryPath"
                :label="$t('pages.track.ask.entryPath')"
                min-width="180"
                class-name="font-mono-code"
                show-overflow-tooltip
              />
              <ElTableColumn
                :label="$t('pages.track.ask.startTime')"
                width="176"
                class-name="tabular-nums"
              >
                <template #default="{ row }">{{ fmtTrackTime(row.startTime) }}</template>
              </ElTableColumn>
              <ElTableColumn
                :label="$t('pages.track.shared.duration')"
                width="100"
                align="right"
                class-name="tabular-nums"
              >
                <template #default="{ row }">{{ fmtTrackDuration(row.durationMs) }}</template>
              </ElTableColumn>
              <ElTableColumn :label="$t('pages.track.ask.hasError')" width="92">
                <template #default="{ row }">
                  <ElTag v-if="row.hasError === 1" type="danger" size="small" effect="plain">{{
                    $t('pages.track.shared.hasError')
                  }}</ElTag>
                  <span v-else>-</span>
                </template>
              </ElTableColumn>
              <ElTableColumn :label="$t('pages.track.shared.operation')" width="110" fixed="right">
                <template #default="{ row }">
                  <ElButton data-gate-action="query" link type="primary" @click="goReplay(row)"
                    ><ArtSvgIcon icon="ri:play-circle-line" class="btn-icon" />{{
                      $t('pages.track.ask.openReplay')
                    }}</ElButton
                  >
                </template>
              </ElTableColumn>
            </ElTable>
          </div>
        </template>
      </div>
    </template>
  </div>
</template>

<script setup lang="ts">
  import ArtEmptyState from '@/components/core/others/art-empty-state/index.vue'
  import { computed, ref } from 'vue'
  import { useI18n } from 'vue-i18n'
  import { useRouter } from 'vue-router'
  import { ElMessage } from 'element-plus'
  import { fetchTrackAsk } from '@/api/track'
  import { hasPerm } from '@/utils/permission'
  import { fmtTrackDuration, fmtTrackTime, useTrackApp } from '@/views/track/shared/useTrackApp'
  import {
    adaptAskChart,
    isAskMetricsType,
    isAskUnsupportedType,
    isTrackAskMockEnabled,
    previewAskRaw,
    type TrackAskResult
  } from '../../ask-shape'
  import type { LineDataItem } from '@/types/component/chart'

  defineOptions({ name: 'TrackAsk' })

  const { t } = useI18n()
  const router = useRouter()
  const { appOptions, appKey, days, appsLoading } = useTrackApp()

  /** 问数据查询权限 */
  const canAsk = computed(() => hasPerm('sys:track-ask:list'))

  /**
   * 默认打真 API；仅 DEV 且 VITE_TRACK_ASK_MOCK=true 才动态加载本地同形 mock。
   * 生产构建 DEV 恒 false，动态 import 分支被消除，mock 不进产物（对齐 captcha）。
   */
  const usingMock = isTrackAskMockEnabled()

  const question = ref('')
  const loading = ref(false)
  const result = ref<TrackAskResult | null>(null)
  const errorText = ref('')

  const sampleQuestions = computed(() => [
    t('pages.track.ask.sample1'),
    t('pages.track.ask.sample2'),
    t('pages.track.ask.sample3')
  ])

  const askSample = (q: string): void => {
    question.value = q
    void submit()
  }

  const metricLabel = (key: string): string => {
    const map: Record<string, string> = {
      pv: 'PV',
      uv: 'UV',
      sessionCount: t('pages.track.shared.sessionCount'),
      eventCount: t('pages.track.shared.eventCount'),
      avgSessionDurationMs: t('pages.track.ask.metricAvgDuration'),
      bounceRate: t('pages.track.ask.metricBounceRate'),
      settledSessionCount: t('pages.track.ask.metricSettledSessions'),
      online: t('pages.track.ask.metricOnline')
    }
    return map[key] || key
  }

  const formatMetricValue = (key: string, val: number | string): string => {
    if (key === 'avgSessionDurationMs') return fmtTrackDuration(Number(val))
    if (key === 'bounceRate') {
      const n = Number(val)
      return Number.isFinite(n) ? `${(n * 100).toFixed(1)}%` : String(val)
    }
    if (typeof val === 'number') return val.toLocaleString('en-US')
    return String(val ?? '-')
  }

  const intentLabel = (intent?: string): string => {
    const key = String(intent || '')
    const map: Record<string, string> = {
      overview: t('pages.track.ask.intentOverview'),
      trend: t('pages.track.ask.intentTrend'),
      pages: t('pages.track.ask.intentPages'),
      events: t('pages.track.ask.intentEvents'),
      errors: t('pages.track.ask.intentErrors'),
      online: t('pages.track.ask.intentOnline'),
      vitals: t('pages.track.ask.intentVitals'),
      funnel: t('pages.track.ask.intentFunnel'),
      retention: t('pages.track.ask.intentRetention'),
      geo: t('pages.track.ask.intentGeo'),
      unsupported: t('pages.track.ask.intentUnsupported')
    }
    return map[key] || key
  }

  const resultTypeLabel = (rt?: string): string => {
    const key = String(rt || '')
    const map: Record<string, string> = {
      metrics: t('pages.track.ask.typeMetrics'),
      metric: t('pages.track.ask.typeMetrics'),
      series: t('pages.track.ask.typeSeries'),
      table: t('pages.track.ask.typeTable'),
      raw: t('pages.track.ask.typeRaw'),
      unsupported: t('pages.track.ask.typeUnsupported')
    }
    return map[key] || key
  }

  const metricEntries = computed(() => {
    const m = result.value?.metrics
    if (!m || typeof m !== 'object') return []
    return Object.keys(m).map((key) => ({
      key,
      label: metricLabel(key),
      value: m[key],
      displayValue: formatMetricValue(key, m[key])
    }))
  })

  const tableRows = computed(() => result.value?.table || [])
  const tableCols = computed(() => {
    const row = tableRows.value[0]
    return row ? Object.keys(row) : []
  })

  const SERIES_COLORS = ['#4f46e5', '#0ea5e9', '#10b981', '#f59e0b']
  const chartAdapted = computed(() => adaptAskChart(result.value?.series))
  const chartLabels = computed(() => chartAdapted.value.labels)
  const chartSeries = computed<LineDataItem[]>(() =>
    chartAdapted.value.items.map((item) => ({
      ...item,
      name: metricLabel(item.name)
    }))
  )

  watch(appKey, () => {
    result.value = null
    errorText.value = ''
  })

  const showUnsupported = computed(() =>
    isAskUnsupportedType(result.value?.resultType, result.value?.intent)
  )
  const showMetrics = computed(() => isAskMetricsType(result.value?.resultType))
  const showSeries = computed(() => {
    const rt = result.value?.resultType
    return (rt === 'series' || chartLabels.value.length > 0) && chartLabels.value.length > 0
  })
  const showTable = computed(
    () => result.value?.resultType === 'table' && tableRows.value.length > 0
  )
  const rawPreview = computed(() => {
    const r = result.value
    if (!r || r.resultType !== 'raw') return null
    return previewAskRaw(r.raw)
  })

  const submit = async (): Promise<void> => {
    if (!canAsk.value) return
    if (!appKey.value) {
      ElMessage.warning(t('pages.track.ask.needApp'))
      return
    }
    const q = question.value.trim()
    if (!q) {
      ElMessage.warning(t('pages.track.ask.needQuestion'))
      return
    }
    if (q.length > 500) {
      ElMessage.warning(t('pages.track.ask.questionTooLong'))
      return
    }
    loading.value = true
    errorText.value = ''
    result.value = null
    try {
      if (usingMock) {
        const { buildTrackAskMock } = await import('../../ask-mock')
        result.value = buildTrackAskMock({
          appKey: appKey.value,
          question: q,
          days: Number(days.value) || 7
        })
        return
      }
      const data = await fetchTrackAsk({
        appKey: appKey.value,
        question: q,
        days: Number(days.value) || 7
      })
      result.value = (data?.data ?? data) as TrackAskResult
    } catch (err: any) {
      const msg =
        err?.message ||
        err?.msg ||
        (err?.code === 403 || err?.status === 403
          ? t('pages.track.ask.noPerm')
          : t('pages.track.ask.askFailed'))
      errorText.value = String(msg)
    } finally {
      loading.value = false
    }
  }

  /** 跳既有回放页，带 sessionId + appKey（回放页读 query 开抽屉） */
  const goReplay = (row: { sessionId?: string; appKey?: string }): void => {
    const sessionId = String(row.sessionId || '')
    if (!sessionId) return
    const key = String(row.appKey || appKey.value || '')
    void router.push({
      path: '/track/replay',
      query: { sessionId, ...(key ? { appKey: key } : {}) }
    })
  }
</script>

<style lang="scss" scoped>
  .track-ask-page {
    overflow-y: auto;

    .track-toolbar {
      display: flex;
      flex-shrink: 0;
      flex-wrap: wrap;
      gap: 12px;
      align-items: center;
      margin-bottom: 16px;

      .track-app-select {
        width: 220px;
      }
    }

    .track-ask-alert {
      flex-shrink: 0;
      margin-bottom: 12px;
    }

    .track-ask-input {
      flex-shrink: 0;
      padding: 16px;
      margin-bottom: 16px;

      .track-ask-input-ops {
        display: flex;
        flex-wrap: wrap;
        gap: 8px;
        align-items: center;
        justify-content: space-between;
        margin-top: 12px;
      }

      .track-ask-samples {
        display: flex;
        flex-wrap: wrap;
        gap: 6px;
        align-items: center;

        :deep(.el-button + .el-button) {
          margin-left: 0;
        }
      }
    }

    .track-ask-body {
      display: flex;
      flex: 1 0 auto;
      flex-direction: column;
      min-height: 240px;

      :deep(.art-empty-state) {
        margin: auto;
      }
    }

    .track-ask-result,
    .track-ask-replays {
      flex-shrink: 0;
      padding: 16px;
      margin-bottom: 16px;
    }

    .track-card-title {
      margin-bottom: 8px;
      font-size: 16px;
      font-weight: 500;
    }

    .track-ask-summary {
      margin: 0 0 8px;
      font-size: 15px;
      line-height: 1.6;
    }

    .track-ask-meta {
      margin: 0 0 12px;
      font-size: 12px;
      color: var(--el-text-color-secondary);
    }

    .track-ask-metrics {
      margin-top: 8px;
    }

    .track-stat-card {
      padding: 14px;
      margin-bottom: 12px;
    }

    .track-stat-count {
      font-size: 22px;
      font-weight: 600;
    }

    .track-stat-label {
      font-size: 12px;
      color: var(--el-text-color-secondary);
    }

    .track-ask-chart,
    .track-ask-table,
    .track-ask-raw {
      margin-top: 12px;
    }

    .track-ask-raw-json {
      max-height: 360px;
    }
  }
</style>
