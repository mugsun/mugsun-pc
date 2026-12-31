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
          :aria-invalid="!!questionError"
          :aria-describedby="questionError ? 'track-question-error' : undefined"
          @input="questionError = ''"
          type="textarea"
          :rows="3"
          maxlength="500"
          show-word-limit
          :placeholder="$t('pages.track.ask.placeholder')"
          @keydown.enter.exact.prevent="submit"
        />
        <p v-if="questionError" id="track-question-error" role="alert">{{ t(questionError) }}</p>
        <div class="track-ask-input-ops">
          <div class="track-ask-samples">
            <ElButton
              v-for="sample in sampleQuestions"
              :key="sample"
              data-gate-action="query"
              size="small"
              plain
              round
              :disabled="loading"
              @click="askSample(sample)"
            >
              <ArtSvgIcon icon="ri:search-line" class="btn-icon" />{{ sample }}
            </ElButton>
          </div>
          <ElButton data-gate-action="query" type="primary" :loading="loading" @click="submit"
            ><ArtSvgIcon icon="ri:send-plane-line" class="btn-icon" />{{
              $t('pages.track.ask.ask')
            }}</ElButton
          >
        </div>
      </div>

      <div v-if="executed" class="executed">
        <span>{{ $t('reliability.executed', executed) }}</span>
        <ElButton data-gate-ignore="shell" link @click="copy(executed.question)">{{
          $t('reliability.copyQuestion')
        }}</ElButton>
        <ElButton
          data-gate-action="query"
          :disabled="loading"
          link
          @click="restoreQuestion(executed, !!errorText)"
          >{{ errorText ? $t('common.session.retry') : $t('reliability.editQuestion') }}</ElButton
        >
        <ElDropdown @command="(item) => restoreQuestion(item)">
          <ElButton data-gate-ignore="shell" :disabled="loading" link>{{
            $t('reliability.recent')
          }}</ElButton>
          <template #dropdown>
            <ElDropdownMenu>
              <ElDropdownItem
                v-for="(item, i) in recent.filter((r) => r.appKey === appKey)"
                :key="i"
                :command="item"
              >
                <span class="recent-question">{{ $t('reliability.executed', item) }}</span>
              </ElDropdownItem>
            </ElDropdownMenu>
          </template>
        </ElDropdown>
      </div>
      <div v-loading="loading" class="track-ask-body">
        <ArtEmptyState
          scene="empty-chart"
          size="compact"
          v-if="!loading && !result && !errorText"
          :description="$t('pages.track.ask.emptyIdle')"
        />

        <ElAlert
          v-if="errorText"
          type="error"
          :closable="false"
          :title="errorText"
          class="track-ask-alert"
        />

        <template v-if="result && !loading">
          <div class="art-card track-ask-result">
            <div class="ask-actions">
              <p class="track-card-title">{{ $t('pages.track.ask.result') }}</p>
              <ElButton data-gate-action="query" size="small" @click="sqlOpen = true">
                <ArtSvgIcon icon="ri:search-line" class="btn-icon" />{{
                  t('c5TrackDeep.ask.details')
                }}
              </ElButton>
              <ElButton
                v-perm="'sys:track-ask:list'"
                data-gate-action="export"
                size="small"
                :disabled="!exportRows.length || !exportCols.length"
                @click="exportCsv"
              >
                <ArtSvgIcon icon="ri:download-line" class="btn-icon" />{{
                  t('c5TrackDeep.ask.export')
                }}
              </ElButton>
            </div>
            <ElDrawer
              v-model="sqlOpen"
              :title="t('c5TrackDeep.ask.details')"
              size="min(92vw, 560px)"
              destroy-on-close
            >
              <div class="ask-details">
                <p v-if="executed">{{ t('reliability.executed', executed) }}</p>
                <p>{{ result.summary }}</p>
                <p>{{ intentLabel(result.intent) }} · {{ resultTypeLabel(result.resultType) }}</p>
                <p v-if="exportRows.length">{{
                  t('c5TrackDeep.ask.rows', { count: exportRows.length })
                }}</p>
                <pre v-if="sqlText" class="ask-code">{{ sqlText }}</pre>
                <ElAlert
                  v-else
                  type="info"
                  :closable="false"
                  :title="t('c5TrackDeep.ask.unavailable')"
                />
                <ElButton
                  v-if="sqlText"
                  type="primary"
                  data-gate-action="query"
                  @click="copyStatement(sqlText)"
                >
                  <ArtSvgIcon icon="ri:file-copy-line" class="btn-icon" />{{
                    t('c5TrackDeep.ask.copySql')
                  }}
                </ElButton>
                <ElButton
                  v-else-if="executed"
                  data-gate-action="query"
                  @click="copyStatement(JSON.stringify(executed, null, 2))"
                >
                  <ArtSvgIcon icon="ri:file-copy-line" class="btn-icon" />{{
                    t('c5TrackDeep.ask.copyParams')
                  }}
                </ElButton>
              </div>
            </ElDrawer>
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
                :colors="seriesColors"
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
                  :label="tableColLabel(col)"
                  :fixed="idx === 0 && tableCols.length >= 6 ? 'left' : undefined"
                  :min-width="tableColMinWidth(col)"
                  :align="isNumericCol(col) ? 'right' : undefined"
                  :class-name="tableColClass(col)"
                  show-overflow-tooltip
                >
                  <template v-slot:default="{ row }">{{ formatTableCell(col, row[col]) }}</template>
                </ElTableColumn>
                <template #empty>
                  <ArtEmptyState
                    v-if="!loading"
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
                  :label="tableColLabel(col)"
                  :fixed="idx === 0 && rawPreview.cols.length >= 6 ? 'left' : undefined"
                  :min-width="tableColMinWidth(col)"
                  :align="isNumericCol(col) ? 'right' : undefined"
                  :class-name="tableColClass(col)"
                  show-overflow-tooltip
                >
                  <template v-slot:default="{ row }">{{ formatTableCell(col, row[col]) }}</template>
                </ElTableColumn>
                <template #empty>
                  <ArtEmptyState
                    v-if="!loading"
                    scene="empty-chart"
                    size="compact"
                    :description="$t('pages.track.shared.noData')"
                  />
                </template>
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
              v-else-if="!loading && (result.replayEmpty || !result.replays?.length)"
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
                <template v-slot:default="{ row }">{{ fmtTrackTime(row.startTime) }}</template>
              </ElTableColumn>
              <ElTableColumn
                :label="$t('pages.track.shared.duration')"
                width="100"
                align="right"
                class-name="tabular-nums"
              >
                <template v-slot:default="{ row }">{{ fmtTrackDuration(row.durationMs) }}</template>
              </ElTableColumn>
              <ElTableColumn :label="$t('pages.track.ask.hasError')" width="92">
                <template v-slot:default="{ row }">
                  <ElTag v-if="row.hasError === 1" type="danger" size="small" effect="plain">{{
                    $t('pages.track.shared.hasError')
                  }}</ElTag>
                  <span v-else>-</span>
                </template>
              </ElTableColumn>
              <ElTableColumn :label="$t('pages.track.shared.operation')" width="110" fixed="right">
                <template v-slot:default="{ row }">
                  <ElButton data-gate-action="query" link type="primary" @click="goReplay(row)"
                    ><ArtSvgIcon icon="ri:play-circle-line" class="btn-icon" />{{
                      $t('pages.track.ask.openReplay')
                    }}</ElButton
                  >
                </template>
              </ElTableColumn>
              <template #empty>
                <ArtEmptyState
                  v-if="!loading"
                  scene="empty-chart"
                  size="compact"
                  :description="$t('pages.track.shared.noData')"
                />
              </template>
            </ElTable>
          </div>
        </template>
      </div>
    </template>
  </div>
</template>

<script setup lang="ts">
  import { useTrackQuery } from '../shared/useTrackQuery'
  import ArtEmptyState from '@/components/core/others/art-empty-state/index.vue'
  import { computed, onDeactivated, ref, watch } from 'vue'
  import { buildAskCsv } from './askCsv'
  import { copyText } from '@/utils/clipboard'
  import { useClipboard, useCssVar } from '@vueuse/core'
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
  const questionError = ref('')
  const result = ref<TrackAskResult | null>(null)
  const errorText = ref('')

  const sampleQuestions = computed(() =>
    ['overview', 'trend', 'pages', 'events', 'errors', 'vitals'].map((key) =>
      t('c5TrackDeep.ask.samples.' + key)
    )
  )

  const askSample = (q: string): void => {
    if (loading.value) return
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

  const EPOCH_MS_MIN = 1_700_000_000_000
  const EPOCH_MS_MAX = 2_100_000_000_000

  const pad2 = (n: number): string => String(n).padStart(2, '0')

  const fmtEpochYmdHms = (ms: number): string => {
    const d = new Date(ms)
    if (Number.isNaN(d.getTime())) return String(ms)
    return `${d.getFullYear()}-${pad2(d.getMonth() + 1)}-${pad2(d.getDate())} ${pad2(d.getHours())}:${pad2(d.getMinutes())}:${pad2(d.getSeconds())}`
  }

  const parseEpochMs = (val: unknown): number | null => {
    if (
      typeof val === 'number' &&
      Number.isInteger(val) &&
      val >= EPOCH_MS_MIN &&
      val <= EPOCH_MS_MAX
    ) {
      return val
    }
    if (typeof val === 'string' && /^\d{13}$/.test(val.trim())) {
      const n = Number(val.trim())
      if (n >= EPOCH_MS_MIN && n <= EPOCH_MS_MAX) return n
    }
    return null
  }

  const tableColLabel = (col: string): string => {
    const map: Record<string, string> = {
      fingerprint: t('pages.track.error.fingerprint'),
      eventCount: t('pages.track.shared.eventCount'),
      sessionCount: t('pages.track.shared.sessionCount'),
      firstTime: t('pages.track.error.firstSeen'),
      firstSeen: t('pages.track.error.firstSeen'),
      firstSeenTime: t('pages.track.error.firstSeen'),
      lastTime: t('pages.track.shared.lastSeen'),
      lastSeen: t('pages.track.shared.lastSeen'),
      lastSeenTime: t('pages.track.shared.lastSeen'),
      message: t('pages.track.error.message'),
      eventName: t('pages.track.shared.eventName'),
      pv: t('pages.track.overview.pvLabel'),
      uv: t('pages.track.overview.uvLabel'),
      userCount: t('pages.track.overview.uvLabel'),
      visitorCount: t('pages.track.overview.uvLabel'),
      users: t('pages.track.funnel.peopleCol'),
      count: t('pages.track.shared.count'),
      duration: t('pages.track.shared.duration'),
      durationMs: t('pages.track.shared.duration'),
      avgDuration: t('pages.track.overview.avgStay'),
      avgDurationMs: t('pages.track.overview.avgStay'),
      avgStay: t('pages.track.overview.avgStay'),
      avgStayMs: t('pages.track.overview.avgStay'),
      avgSessionDurationMs: t('pages.track.ask.metricAvgDuration'),
      bounceRate: t('pages.track.overview.bounceRate'),
      exitRate: t('pages.track.overview.exitRate'),
      entrySessions: t('pages.track.overview.entrySessions'),
      exitSessions: t('pages.track.overview.exitSessions'),
      bounces: t('pages.track.overview.bounces'),
      page: t('pages.track.overview.pagePath'),
      pagePath: t('pages.track.overview.pagePath'),
      urlPath: t('pages.track.overview.pagePath'),
      routePath: t('pages.track.overview.pagePath'),
      entryPath: t('pages.track.ask.entryPath'),
      startTime: t('pages.track.ask.startTime'),
      ts: t('pages.track.shared.time'),
      time: t('pages.track.shared.time'),
      sessionId: t('pages.track.shared.session'),
      eventId: t('pages.track.error.eventId'),
      status: t('pages.track.shared.status'),
      region: t('pages.track.overview.region'),
      metric: t('pages.track.perf.metric'),
      avg: t('pages.track.perf.avg'),
      sampleCount: t('pages.track.perf.sampleCount'),
      step: t('pages.track.funnel.stepCol'),
      rate: t('pages.track.funnel.totalRateCol'),
      conversionRate: t('pages.track.funnel.totalRateCol')
    }
    if (map[col]) return map[col]
    return col
      .replace(/([a-z0-9])([A-Z])/g, '$1 $2')
      .replace(/_/g, ' ')
      .replace(/^./, (ch) => ch.toUpperCase())
  }

  const isTimeCol = (col: string): boolean => /(?:Time|Seen|At|Ts)$|^ts$/i.test(col)
  const isDurationCol = (col: string): boolean => /(?:Duration|Stay)Ms$|^avgDuration$/i.test(col)
  const isRateCol = (col: string): boolean => /Rate$/i.test(col)
  const isNumericCol = (col: string): boolean =>
    /(?:Count|Sessions|Bounces|Ms|Duration|Rate)$|^(?:pv|uv|count|users|avg|p\d+)$/i.test(col)
  const isMonoCol = (col: string): boolean =>
    /^(?:fingerprint|sessionId|eventId|eventName|page|pagePath|urlPath|routePath|entryPath)$/i.test(
      col
    )

  const tableColMinWidth = (col: string): number => {
    if (isTimeCol(col)) return 172
    if (col === 'message') return 240
    if (col === 'fingerprint') return 148
    if (isMonoCol(col)) return 160
    if (isNumericCol(col)) return 108
    return 120
  }

  const tableColClass = (col: string): string | undefined => {
    if (isTimeCol(col) || isNumericCol(col)) return 'tabular-nums'
    if (isMonoCol(col)) return 'font-mono-code'
    return undefined
  }

  const formatTableCell = (col: string, val: unknown): string => {
    if (val === null || val === undefined || val === '') return '—'
    const epoch = parseEpochMs(val)
    if (epoch !== null) return fmtEpochYmdHms(epoch)
    if (isDurationCol(col) && Number.isFinite(Number(val))) return fmtTrackDuration(Number(val))
    if (isRateCol(col) && Number.isFinite(Number(val))) {
      const n = Number(val)
      return `${(n <= 1 ? n * 100 : n).toFixed(1)}%`
    }
    if (typeof val === 'number') return val.toLocaleString('en-US')
    return String(val)
  }

  const tableRows = computed(() => result.value?.table || [])
  const tableCols = computed(() => [...new Set(tableRows.value.flatMap((row) => Object.keys(row)))])

  const seriesTokens = ['primary', 'success', 'warning', 'danger'].map((name) =>
    useCssVar('--el-color-' + name, undefined, { observe: true })
  )
  const seriesColors = computed(() => {
    const palette = seriesTokens.map((token) => token.value?.trim() ?? '').filter(Boolean)
    return palette.length ? palette : undefined
  })
  const chartAdapted = computed(() => adaptAskChart(result.value?.series))
  const chartLabels = computed(() => chartAdapted.value.labels)
  const chartSeries = computed<LineDataItem[]>(() =>
    chartAdapted.value.items.map((item) => ({
      ...item,
      name: metricLabel(item.name)
    }))
  )

  type Question = { appKey: string; days: number; question: string }
  const executed = ref<Question>()
  const recent = ref<Question[]>([])
  const { copy } = useClipboard({ legacy: true })
  const askQuery = useTrackQuery(
    () => JSON.stringify([appKey.value, canAsk.value]),
    () => {
      result.value = null
      errorText.value = ''
      executed.value = undefined
    }
  )
  const { loading } = askQuery
  watch(
    days,
    () => {
      if (loading.value) askQuery.invalidate()
    },
    { flush: 'sync' }
  )
  function restoreQuestion(item: Question, retry = false) {
    if (loading.value || item.appKey !== appKey.value) return
    question.value = item.question
    days.value = item.days
    if (retry) void submit()
  }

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

  const sqlOpen = ref(false)
  onDeactivated(() => {
    sqlOpen.value = false
  })
  watch(result, () => {
    sqlOpen.value = false
  })
  const sqlText = computed(() => {
    // Track analysis may use built-in handlers. Only show SQL supplied by the server.
    for (const source of [result.value, result.value?.raw]) {
      if (!source) continue
      for (const field of ['sql', 'generatedSql', 'querySql']) {
        const value: unknown = Reflect.get(source, field)
        if (typeof value === 'string' && value.trim()) return value.trim()
      }
    }
    return ''
  })
  async function copyStatement(text: string) {
    if (!canAsk.value || !text) return
    if (await copyText(text)) ElMessage.success(t('c5TrackDeep.ask.copied'))
    else ElMessage.error(t('c5TrackDeep.copyFailed'))
  }
  const exportRows = computed(() =>
    rawPreview.value?.kind === 'table' ? rawPreview.value.rows : tableRows.value
  )
  const exportCols = computed(() =>
    rawPreview.value?.kind === 'table' ? rawPreview.value.cols : tableCols.value
  )
  function exportCsv() {
    if (!canAsk.value || !exportRows.value.length || !exportCols.value.length) return
    const csv = buildAskCsv(exportCols.value, exportRows.value)
    const url = URL.createObjectURL(new Blob([csv], { type: 'text/csv;charset=utf-8' }))
    const link = document.createElement('a')
    link.href = url
    link.download = 'track-results.csv'
    try {
      document.body.appendChild(link)
      link.click()
    } finally {
      link.remove()
      setTimeout(() => URL.revokeObjectURL(url), 1000)
    }
  }

  const submit = async (): Promise<void> => {
    if (!canAsk.value || loading.value) return
    if (!appKey.value) {
      ElMessage.warning(t('pages.track.ask.needApp'))
      return
    }
    questionError.value = ''
    const q = question.value.trim()
    if (!q) {
      questionError.value = 'pages.track.ask.needQuestion'
      return
    }
    if (q.length > 500) {
      questionError.value = 'pages.track.ask.questionTooLong'
      return
    }
    const params = Object.freeze({
      appKey: appKey.value,
      question: q,
      days: Number(days.value) || 7
    })
    executed.value = params
    recent.value = [
      params,
      ...recent.value.filter(
        (item) => item.appKey !== params.appKey || item.question !== q || item.days !== params.days
      )
    ].slice(0, 6)
    errorText.value = ''
    result.value = null
    await askQuery.run(
      async () => {
        if (usingMock) {
          const { buildTrackAskMock } = await import('../../ask-mock')
          return buildTrackAskMock(params)
        }
        return fetchTrackAsk(params)
      },
      (answer) => {
        result.value = answer
      },
      (cause) => {
        const err = cause as { message?: string; msg?: string; code?: number; status?: number }
        errorText.value =
          err?.message ||
          err?.msg ||
          (err?.code === 403 || err?.status === 403
            ? t('pages.track.ask.noPerm')
            : t('pages.track.ask.askFailed'))
      }
    )
  }

  /** 跳既有回放页，带 sessionId + appKey（回放页读 query 开抽屉） */
  const goReplay = (row: { sessionId?: string; appKey?: string }): void => {
    const sessionId = String(row.sessionId || '')
    if (!sessionId) return
    const key = executed.value?.appKey
    if (!key || (row.appKey && key !== row.appKey)) return
    void router.push({
      path: '/track/replay',
      query: { sessionId, ...(key ? { appKey: key } : {}) }
    })
  }
</script>

<style lang="scss" scoped>
  #track-question-error {
    margin: 6px 0 0;
    font-size: 13px;
    line-height: 1.5;
    color: var(--el-color-danger);
  }

  .ask-actions {
    display: flex;
    flex-wrap: wrap;
    gap: 8px;
    align-items: center;
    margin-bottom: 12px;

    .track-card-title {
      margin: 0 auto 0 0;
    }

    :deep(.el-button + .el-button) {
      margin-left: 0;
    }
  }

  .ask-actions :deep(.el-button) {
    max-width: 100%;
    height: auto;
    min-height: 26px;
    line-height: 1.4;
    white-space: normal;
  }

  .ask-details {
    display: grid;
    grid-template-columns: minmax(0, 1fr);
    gap: 12px;
    line-height: 1.6;
    overflow-wrap: anywhere;

    .ask-code {
      padding: 14px;
      white-space: pre-wrap;
      background: var(--el-fill-color-light);
      border-radius: var(--el-border-radius-base);
    }
  }

  .executed {
    display: flex;
    flex-wrap: wrap;
    gap: 8px;
    max-height: 25vh;
    overflow: auto;
    overflow-wrap: anywhere;
  }

  .recent-question {
    max-width: min(60vw, 420px);
    overflow-wrap: anywhere;
    white-space: normal;
  }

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
        min-width: 0;
        max-width: 100%;

        :deep(.el-button) {
          max-width: 100%;
          height: auto;
          line-height: 1.4;
          white-space: normal;
        }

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
