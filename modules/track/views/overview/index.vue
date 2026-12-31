<!-- 埋点概览：指标卡 + 趋势 + 页面排行（访问最多 / 入口页 / 退出页）+ 来源/设备/浏览器分布 + 当前在线（5s 轮询） -->
<template>
  <div class="track-overview-page art-full-height">
    <!-- 工具栏：应用选择（5 页共享选中态）+ 统计天数 + 刷新 -->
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
      <ElButton data-gate-action="query" :loading="loading" @click="refreshOverview" v-ripple
        ><ArtSvgIcon icon="ri:refresh-line" class="btn-icon" />{{
          $t('pages.track.shared.refresh')
        }}</ElButton
      >
      <ElButton data-gate-action="query" :disabled="!appKey" @click="copyShareLink">
        <ArtSvgIcon icon="ri:file-copy-line" class="btn-icon" />{{ t('c5TrackDeep.share.action') }}
      </ElButton>
    </div>

    <div v-if="appKey" class="track-pills" aria-live="polite">
      <ElTooltip
        v-if="canViewPerf && grades"
        :content="t('c5TrackDeep.vitals.counts', grades)"
        placement="bottom"
      >
        <ElButton round plain data-gate-action="query" :type="grades.tagType" @click="openPerf">
          <ArtSvgIcon icon="ri:arrow-right-line" class="btn-icon" />
          {{ t('c5TrackDeep.overview.vitals', grades) }} ·
          {{ t('c5TrackDeep.vitals.grades.' + grades.grade) }}
        </ElButton>
      </ElTooltip>
      <ElTooltip
        v-if="perSession !== null"
        :content="
          t('c5TrackDeep.overview.perSessionHint', {
            events: cards.eventCount,
            sessions: cards.sessionCount
          })
        "
      >
        <ElTag round type="primary" size="large" tabindex="0">
          {{ t('c5TrackDeep.overview.perSession', { count: perSession }) }}
        </ElTag>
      </ElTooltip>
      <ElTooltip v-if="activity" :content="activityHint">
        <ElTag
          round
          :type="
            activity.delta === null || activity.delta === 0
              ? 'info'
              : activity.delta > 0
                ? 'success'
                : 'warning'
          "
          size="large"
          tabindex="0"
        >
          {{ t('c5TrackDeep.overview.activity', { change: activityText }) }}
        </ElTag>
      </ElTooltip>
    </div>

    <!-- 指标卡（上置单行标签 + 右上双色几何图标 + 底部等宽大数字） -->
    <ElRow :gutter="14" v-loading="loading">
      <ElCol v-for="c in statCards" :key="c.key" :xs="12" :sm="8" :lg="4">
        <div class="art-card track-stat-card">
          <div class="track-stat-top">
            <span class="track-stat-label">{{ c.label }}</span>
            <ArtKpiIcon :name="c.icon" :tint="c.color" class="track-kpi-badge" />
          </div>
          <div class="track-stat-count tabular-nums">{{ c.value }}</div>
        </div>
      </ElCol>
    </ElRow>

    <!-- 趋势 + 当前在线 -->
    <ElRow :gutter="16" class="track-row">
      <ElCol :xs="24" :lg="18">
        <div class="art-card track-chart-card">
          <p class="track-card-title">{{ $t('pages.track.overview.visitTrend') }}</p>
          <div
            ref="trendChartRef"
            v-loading="loading"
            class="track-trend-chart"
            data-testid="track-trend-chart"
          ></div>
        </div>
      </ElCol>
      <ElCol :xs="24" :lg="6">
        <div class="art-card track-online-card" v-loading="onlineLoading && !onlineLoaded">
          <p class="track-card-title">{{ $t('pages.track.overview.onlineNow') }}</p>
          <div class="track-online-body">
            <span class="track-online-dot"></span>
            <span class="track-online-count tabular-nums">{{ online.toLocaleString() }}</span>
          </div>
          <p class="track-online-sub">{{
            $t('pages.track.overview.onlineSub', { min: Math.round(windowSeconds / 60) })
          }}</p>
        </div>
      </ElCol>
    </ElRow>

    <!-- 页面排行 + 来源/设备/浏览器分布 -->
    <ElRow :gutter="16" class="track-row">
      <ElCol :xs="24" :lg="12">
        <div class="art-card track-chart-card">
          <div class="track-card-head">
            <p class="track-card-title">{{ $t('pages.track.overview.pageRank') }}</p>
            <ElRadioGroup v-model="pageRankType" size="small" data-testid="track-page-rank-type">
              <ElRadioButton v-for="k in PAGE_RANK_TYPES" :key="k" :value="k">{{
                $t(PAGE_RANK_LABEL_KEY[k])
              }}</ElRadioButton>
            </ElRadioGroup>
          </div>
          <p class="track-card-hint" data-testid="track-page-rank-hint">{{
            $t(PAGE_RANK_HINT_KEY[pageRankShown])
          }}</p>
          <!-- 不限高：接口只取前 10 条，整张表放得下；限高会在本来就能滚动的页面里再套一层滚动 -->
          <!-- 三种排行的列不一样：换排行时整张表重建（:key），只换其中几列的话列的顺序会乱 -->
          <ElTable
            :key="pageRankShown"
            :data="topPages"
            v-loading="loading || pagesLoading"
            size="default"
            data-testid="track-page-rank-table"
          >
            <!-- 列宽合计 <= 416px：确保 1280px 12 栅格卡内最后一列完整不裁切 -->
            <ElTableColumn
              type="index"
              :label="$t('pages.track.shared.index')"
              width="56"
              fixed="left"
            />
            <ElTableColumn
              prop="pagePath"
              :label="$t('pages.track.overview.pagePath')"
              :min-width="pageRankShown === 'top' ? 120 : pageRankShown === 'entry' ? 108 : 116"
              class-name="font-mono-code"
              show-overflow-tooltip
            />
            <template v-if="pageRankShown === 'top'">
              <ElTableColumn
                prop="pv"
                label="PV"
                width="68"
                align="right"
                class-name="tabular-nums"
              />
              <ElTableColumn
                prop="uv"
                label="UV"
                width="68"
                align="right"
                class-name="tabular-nums"
              />
              <ElTableColumn
                :label="$t('pages.track.overview.avgStay')"
                width="88"
                align="right"
                class-name="tabular-nums"
              >
                <template v-slot:default="{ row }">{{ fmtAvgStay(row.avgDurationMs) }}</template>
              </ElTableColumn>
            </template>
            <template v-else-if="pageRankShown === 'entry'">
              <ElTableColumn
                prop="sessions"
                :label="$t('pages.track.overview.entrySessions')"
                width="84"
                align="right"
                class-name="tabular-nums"
              />
              <ElTableColumn
                prop="bounces"
                :label="$t('pages.track.overview.bounces')"
                width="72"
                align="right"
                class-name="tabular-nums"
              />
              <ElTableColumn
                :label="$t('pages.track.overview.bounceRate')"
                width="96"
                align="right"
                class-name="tabular-nums"
              >
                <template v-slot:default="{ row }">{{ fmtPageRate(row.bounceRate) }}</template>
              </ElTableColumn>
            </template>
            <template v-else>
              <ElTableColumn
                prop="sessions"
                :label="$t('pages.track.overview.exitSessions')"
                width="84"
                align="right"
                class-name="tabular-nums"
              />
              <ElTableColumn
                prop="pv"
                label="PV"
                width="68"
                align="right"
                class-name="tabular-nums"
              />
              <ElTableColumn
                :label="$t('pages.track.overview.exitRate')"
                width="88"
                align="right"
                class-name="tabular-nums"
              >
                <template v-slot:default="{ row }">{{ fmtPageRate(row.exitRate) }}</template>
              </ElTableColumn>
            </template>
            <template #empty
              ><ArtEmptyState
                v-if="!loading && !pagesLoading"
                scene="empty-chart"
                size="compact"
                :description="$t('pages.track.shared.noData')"
            /></template>
          </ElTable>
        </div>
      </ElCol>
      <ElCol :xs="24" :sm="8" :lg="4">
        <div class="art-card track-chart-card">
          <p class="track-card-title">{{ $t('pages.track.overview.referrerDist') }}</p>
          <ArtRingChart
            class="track-card-center"
            :data="referrerDist"
            :loading="loading"
            height="240px"
            show-legend
            legend-position="bottom"
          />
        </div>
      </ElCol>
      <ElCol :xs="24" :sm="8" :lg="4">
        <div class="art-card track-chart-card">
          <p class="track-card-title">{{ $t('pages.track.overview.deviceDist') }}</p>
          <ArtRingChart
            class="track-card-center"
            :data="deviceDist"
            :loading="loading"
            height="240px"
            show-legend
            legend-position="bottom"
          />
        </div>
      </ElCol>
      <ElCol :xs="24" :sm="8" :lg="4">
        <div class="art-card track-chart-card">
          <p class="track-card-title">{{ $t('pages.track.overview.browserTop') }}</p>
          <ArtRingChart
            class="track-card-center"
            :data="browserTop"
            :loading="loading"
            height="240px"
            show-legend
            legend-position="bottom"
          />
        </div>
      </ElCol>
    </ElRow>

    <ElRow :gutter="16" class="track-row">
      <ElCol :xs="24" :lg="12">
        <div class="art-card track-chart-card">
          <p class="track-card-title">{{ $t('pages.track.overview.regionDist') }}</p>
          <ArtBarChart
            :data="regionValues"
            :x-axis-data="regionLabels"
            :loading="loading"
            height="280px"
          />
          <ElTable
            :data="regions"
            v-loading="loading"
            size="default"
            max-height="220"
            class="track-region-table"
          >
            <ElTableColumn
              prop="region"
              :label="$t('pages.track.overview.region')"
              min-width="100"
              fixed="left"
              show-overflow-tooltip
            />
            <ElTableColumn prop="pv" label="PV" width="84" align="right" class-name="tabular-nums">
              <template v-slot:default="{ row }">{{
                Number(row.pv || 0).toLocaleString()
              }}</template>
            </ElTableColumn>
            <ElTableColumn prop="uv" label="UV" width="84" align="right" class-name="tabular-nums">
              <template v-slot:default="{ row }">{{
                Number(row.uv || 0).toLocaleString()
              }}</template>
            </ElTableColumn>
            <ElTableColumn
              prop="eventCount"
              :label="$t('pages.track.shared.eventCount')"
              width="96"
              align="right"
              class-name="tabular-nums"
            >
              <template v-slot:default="{ row }">{{
                Number(row.eventCount || 0).toLocaleString()
              }}</template>
            </ElTableColumn>
            <template #empty
              ><ArtEmptyState
                v-if="!loading"
                scene="empty-chart"
                size="compact"
                :description="$t('pages.track.overview.geoEmpty')"
            /></template>
          </ElTable>
        </div>
      </ElCol>
      <ElCol :xs="24" :lg="12">
        <div class="art-card track-chart-card">
          <p class="track-card-title">
            {{ $t('pages.track.overview.geoHeat') }}
            <span v-if="showGeoCount(geoCount)" class="track-geo-count">{{
              $t('pages.track.overview.geoCount', { n: geoCount })
            }}</span>
          </p>
          <GisHeatMap v-if="heatState === 'ready'" class="track-heat-map" :points="geoPoints" />
          <ArtEmptyState
            scene="empty-chart"
            size="compact"
            v-else
            class="track-card-center"
            :description="$t(GEO_HEAT_EMPTY_KEY[heatState])"
          />
        </div>
      </ElCol>
    </ElRow>
  </div>
</template>

<script setup lang="ts">
  import { useTrackUrlState } from '../shared/useTrackUrlState'
  import { useRouter } from 'vue-router'
  import { hasPerm } from '@/utils/permission'
  import {
    VITAL_METRICS,
    gradeVitalSample,
    summarizeVitalsGrades,
    compareActivity
  } from '../shared/vitalsGrade'
  import { useTrackQuery } from '../shared/useTrackQuery'
  import ArtEmptyState from '@/components/core/others/art-empty-state/index.vue'
  import ArtKpiIcon, { type KpiIconName } from '@/components/core/base/art-kpi-icon/index.vue'
  import {
    fetchTrackVitals,
    type TrackPageRank,
    type TrackTrendPoint,
    fetchTrackGeo,
    fetchTrackOnline,
    fetchTrackOverview,
    fetchTrackPages,
    fetchTrackTrend
  } from '@/api/track'
  import { GisHeatMap } from '../shared/optionalMaps'
  import { GEO_HEAT_EMPTY_KEY, geoHeatState, showGeoCount } from '@/views/track/shared/geoHeatState'
  import { useUserStore } from '@/store/modules/user'
  import { useI18n } from 'vue-i18n'
  import {
    fmtTrackClock,
    fmtTrackDuration,
    useActiveWatch,
    useTrackApp
  } from '@/views/track/shared/useTrackApp'
  import { fmtAvgSessionDuration, fmtBounceRate } from '@/views/track/shared/settledCards'
  import {
    PAGE_RANK_HINT_KEY,
    PAGE_RANK_LABEL_KEY,
    PAGE_RANK_TYPES,
    fmtPageRate,
    pageRankParam,
    type PageRankType
  } from '@/views/track/shared/pageRank'
  import { useChart } from '@/hooks/core/useChart'
  import { graphic, type EChartsOption } from '@/plugins/echarts'
  import { getCssVar, hexToRgba } from '@/utils/ui'
  import type { LineDataItem, PieDataItem } from '@/types/component/chart'
  import {
    ElButton,
    ElMessage,
    ElOption,
    ElRadioButton,
    ElRadioGroup,
    ElSelect
  } from 'element-plus'

  defineOptions({ name: 'TrackOverview' })

  const userStore = useUserStore()
  const { t } = useI18n()

  const { appOptions, appKey, days, appsLoading } = useTrackApp()

  /** 页面排行「平均停留」统一秒级 1 位小数（同列可比，>1s 为主场景；不再 ms/s 混排） */
  const fmtAvgStay = (ms?: number | null): string => {
    if (ms === undefined || ms === null || Number.isNaN(Number(ms))) return '-'
    return `${(Number(ms) / 1000).toFixed(1)}s`
  }

  const trendTokens = ['primary', 'success', 'warning', 'danger']

  // ===== 指标卡 =====
  const cards = reactive({
    pv: 0,
    uv: 0,
    sessionCount: 0,
    eventCount: 0,
    avgSessionDurationMs: 0,
    bounceRate: 0,
    settledSessionCount: null as number | null
  })
  const router = useRouter()
  const canViewPerf = computed(() => hasPerm('sys:track-perf:list'))
  const grades = ref<ReturnType<typeof summarizeVitalsGrades>>()
  const activity = ref<ReturnType<typeof compareActivity>>(null)
  const statsReady = ref(false)
  const perSession = computed(() =>
    statsReady.value && cards.sessionCount > 0
      ? (cards.eventCount / cards.sessionCount).toFixed(2)
      : null
  )
  const activityHint = computed(() =>
    activity.value
      ? t('c5TrackDeep.overview.comparison', {
          ...activity.value,
          unit: t(days.value === 1 ? 'c5TrackDeep.overview.hours' : 'c5TrackDeep.overview.days')
        })
      : ''
  )
  const activityText = computed(() => {
    const change = activity.value?.delta
    if (change == null) return t('c5TrackDeep.overview.noBaseline')
    return (change > 0 ? '+' : '') + change.toFixed(1) + '%'
  })
  function openPerf() {
    if (canViewPerf.value)
      void router.push({
        path: '/track/perf',
        query: { appKey: appKey.value, days: String(days.value) }
      })
  }
  async function loadGrades(seq: number) {
    if (!canViewPerf.value) return
    try {
      const rows = await fetchTrackVitals({ appKey: appKey.value, days: days.value })
      if (seq !== loadAllSeq) return
      grades.value = summarizeVitalsGrades(
        VITAL_METRICS.map((metric) =>
          gradeVitalSample(
            metric,
            rows?.find((r) => r.metric.toUpperCase() === metric)
          )
        )
      )
    } catch {
      // Optional performance data must not block the other overview cards.
      if (seq === loadAllSeq) grades.value = undefined
    }
  }
  const referrerDist = ref<PieDataItem[]>([])
  const deviceDist = ref<PieDataItem[]>([])
  const browserTop = ref<PieDataItem[]>([])
  const regions = ref<{ region: string; pv: number; uv: number; eventCount: number }[]>([])
  const geoPoints = ref<{ lon: number; lat: number }[]>([])
  const geoCount = ref(0)
  // 构建期开关 && 后端 /auth/info 的 gisEnabled && 有精确坐标，才显示热力图
  const heatState = computed(() =>
    geoHeatState(userStore.info, geoPoints.value.length, !!GisHeatMap)
  )
  const regionLabels = computed(() => regions.value.map((r) => r.region))
  const regionValues = computed(() => regions.value.map((r) => Number(r.eventCount) || 0))

  const statCards = computed<
    Array<{ key: string; label: string; value: string; color: string; icon: KpiIconName }>
  >(() => [
    {
      key: 'pv',
      label: t('pages.track.overview.pvLabel'),
      value: Number(cards.pv || 0).toLocaleString(),
      color: 'var(--el-color-primary)',
      icon: 'pv'
    },
    {
      key: 'uv',
      label: t('pages.track.overview.uvLabel'),
      value: Number(cards.uv || 0).toLocaleString(),
      color: 'var(--el-color-success)',
      icon: 'uv'
    },
    {
      key: 'sessionCount',
      label: t('pages.track.shared.sessionCount'),
      value: Number(cards.sessionCount || 0).toLocaleString(),
      color: 'var(--art-gray-600)',
      icon: 'session'
    },
    {
      key: 'eventCount',
      label: t('pages.track.shared.eventCount'),
      value: Number(cards.eventCount || 0).toLocaleString(),
      color: 'var(--el-color-primary)',
      icon: 'event'
    },
    {
      key: 'avgSessionDurationMs',
      label: t('pages.track.overview.avgSessionDuration'),
      value: fmtAvgSessionDuration(cards, fmtTrackDuration),
      color: 'var(--el-color-warning)',
      icon: 'duration'
    },
    {
      key: 'bounceRate',
      label: t('pages.track.overview.bounceRate'),
      value: fmtBounceRate(cards),
      color: 'var(--el-color-danger)',
      icon: 'bounce'
    }
  ])

  // ===== 趋势（days≤2 小时粒度 time=epochMs；days>2 天粒度 date） =====
  const trendLabels = ref<string[]>([])
  const trendSeries = ref<LineDataItem[]>([])

  const {
    chartRef: trendChartRef,
    initChart: initTrendChart,
    getChartInstance: getTrendChartInstance,
    emptyStateManager: trendEmptyState,
    isDark: trendIsDark,
    getAxisLineStyle,
    getAxisLabelStyle,
    getAxisTickStyle,
    getSplitLineStyle,
    getTooltipStyle,
    getLegendStyle,
    getGridWithLegend
  } = useChart({ autoTheme: false })

  const isTrendEmpty = computed(
    () =>
      !trendSeries.value.length ||
      trendSeries.value.every((s) => !s.data.length || s.data.every((v) => v === 0))
  )

  const buildTrendOption = (): EChartsOption => ({
    animation: true,
    animationDuration: 220,
    animationDurationUpdate: 200,
    grid: getGridWithLegend(true, 'bottom', { top: 15, right: 15, left: 0 }),
    tooltip: getTooltipStyle(),
    legend: getLegendStyle('bottom'),
    xAxis: {
      type: 'category',
      boundaryGap: false,
      data: trendLabels.value,
      axisTick: getAxisTickStyle(),
      axisLine: getAxisLineStyle(true),
      axisLabel: getAxisLabelStyle(true)
    },
    yAxis: {
      type: 'value',
      min: 0,
      axisLabel: getAxisLabelStyle(true),
      axisLine: getAxisLineStyle(true),
      splitLine: getSplitLineStyle(true)
    },
    series: trendSeries.value.map((item, idx) => {
      const color = getCssVar('--el-color-' + trendTokens[idx % trendTokens.length]).trim()
      return {
        name: item.name,
        type: 'line' as const,
        data: item.data,
        color,
        smooth: true,
        symbol: trendLabels.value.length <= 1 ? 'circle' : 'none',
        symbolSize: 6,
        lineStyle: { width: 2.5, color },
        areaStyle: item.showAreaColor
          ? {
              color: new graphic.LinearGradient(0, 0, 0, 1, [
                { offset: 0, color: hexToRgba(color, 0.2).rgba },
                { offset: 1, color: hexToRgba(color, 0.02).rgba }
              ])
            }
          : undefined,
        emphasis: { focus: 'series' as const, lineStyle: { width: 3.5 } }
      }
    })
  })

  const renderTrendChart = (): void => {
    if (loading.value || !trendChartRef.value) return
    if (isTrendEmpty.value) {
      initTrendChart({}, true)
      return
    }
    const option = buildTrendOption()
    const inst = getTrendChartInstance()
    if (inst) {
      trendEmptyState.remove()
      inst.setOption(option, true)
    } else {
      initTrendChart(option, false)
    }
  }

  const applyTrend = (rows: TrackTrendPoint[]): void => {
    const list = rows ?? []
    const byDay = list.some((r) => r.date !== undefined)
    trendLabels.value = list.map((r) => (byDay ? String(r.date).slice(5) : fmtTrackClock(r.time)))
    const series: LineDataItem[] = [
      { name: 'PV', data: list.map((r) => Number(r.pv ?? 0)), showAreaColor: true },
      {
        name: t('pages.track.shared.sessionCount'),
        data: list.map((r) => Number(r.sessionCount ?? 0))
      },
      { name: t('pages.track.shared.eventCount'), data: list.map((r) => Number(r.eventCount ?? 0)) }
    ]
    if (byDay) {
      series.splice(1, 0, { name: 'UV', data: list.map((r) => Number(r.uv ?? 0)) })
    }
    trendSeries.value = series
  }

  // ===== 页面排行（访问最多 / 入口页 / 退出页） =====
  const topPages = ref<TrackPageRank[]>([])
  /** 选中的排行 */
  const pageRankType = ref<PageRankType>('top')
  const { copyShareLink } = useTrackUrlState(
    { appKey, days, rank: pageRankType },
    {
      defaults: { rank: 'top' },
      allowed: { rank: ['top', 'entry', 'exit'] }
    }
  )
  /** 表格里正在显示的排行：数据回来以后才跟着换，免得列已经换了、行还是上一种排行的 */
  const pageRankShown = ref<PageRankType>('top')
  const pagesLoading = ref(true)
  let pagesSeq = 0

  /** 取页面排行。请求失败时请求层已经弹出提示语，这里只把表格清空，不连累页面上别的卡片 */
  const loadPages = async (): Promise<void> => {
    if (!appKey.value) {
      if (!appsLoading.value) pagesLoading.value = false
      return
    }
    const seq = ++pagesSeq
    const type = pageRankType.value
    pagesLoading.value = true
    let rows: TrackPageRank[]
    try {
      rows =
        (await fetchTrackPages({
          appKey: appKey.value,
          days: days.value,
          limit: 10,
          ...pageRankParam(type)
        })) ?? []
    } catch {
      rows = []
    }
    // 后发的请求已经在路上（连着切换排行、换应用或天数）：这次的结果不要了
    if (seq !== pagesSeq) return
    topPages.value = rows
    pageRankShown.value = type
    pagesLoading.value = false
  }

  // ===== 当前在线（5s 轮询） =====
  const online = ref(0)
  const windowSeconds = ref(300)
  const onlineLoaded = ref(false)
  const onlineQuery = useTrackQuery(
    () => appKey.value,
    () => {
      online.value = 0
      onlineLoaded.value = false
    }
  )
  const { loading: onlineLoading } = onlineQuery
  onlineQuery.auto(
    () =>
      onlineQuery.run(
        () => fetchTrackOnline({ appKey: appKey.value }),
        (data) => {
          online.value = data?.online ?? 0
          windowSeconds.value = data?.windowSeconds ?? 300
          onlineLoaded.value = true
        }
      ),
    5000
  )

  // ===== 数据加载 =====
  const loading = ref(true)

  const refreshOverview = (): void => {
    if (!appKey.value) {
      ElMessage.warning(t('pages.track.overview.needApp'))
      return
    }
    void loadAll()
  }

  let loadAllSeq = 0

  const loadAll = async (): Promise<void> => {
    const seq = ++loadAllSeq
    activity.value = null
    statsReady.value = false
    grades.value = undefined
    if (!appKey.value) ++pagesSeq
    if (!appKey.value) {
      if (!appsLoading.value) {
        loading.value = false
        pagesLoading.value = false
      }
      return
    }
    loading.value = true
    void loadGrades(seq)
    try {
      const [ov, trendRows, , geo] = await Promise.all([
        fetchTrackOverview({ appKey: appKey.value, days: days.value }),
        fetchTrackTrend({ appKey: appKey.value, days: days.value, dimType: 'overview' }),
        loadPages(),
        fetchTrackGeo({ appKey: appKey.value, days: days.value }).catch(() => null)
      ])
      if (seq !== loadAllSeq) return
      Object.assign(cards, {
        pv: ov?.cards?.pv ?? 0,
        uv: ov?.cards?.uv ?? 0,
        sessionCount: ov?.cards?.sessionCount ?? 0,
        eventCount: ov?.cards?.eventCount ?? 0,
        avgSessionDurationMs: ov?.cards?.avgSessionDurationMs ?? 0,
        bounceRate: ov?.cards?.bounceRate ?? 0,
        settledSessionCount: ov?.cards?.settledSessionCount ?? null
      })
      statsReady.value = true
      activity.value = compareActivity(trendRows ?? [])
      referrerDist.value = ov?.referrerDist ?? []
      deviceDist.value = ov?.deviceDist ?? []
      browserTop.value = ov?.browserTop ?? []
      applyTrend(trendRows ?? [])
      regions.value = geo?.regions ?? []
      geoPoints.value = geo?.points ?? []
      geoCount.value = geo?.geoCount ?? 0
    } catch {
      // HTTP 拦截器已提示
    } finally {
      if (seq === loadAllSeq) {
        loading.value = false
        await nextTick()
        renderTrendChart()
      }
    }
  }

  useActiveWatch([appKey, days], loadAll, { immediate: true })
  watch([appKey, appsLoading], ([key, busy]) => {
    if (!key && !busy) {
      loading.value = false
      pagesLoading.value = false
    }
  })
  useActiveWatch(pageRankType, loadPages)
  watch(trendIsDark, () => {
    if (!loading.value) void nextTick(renderTrendChart)
  })
  onMounted(() => {
    if (!loading.value) void nextTick(renderTrendChart)
  })
</script>

<style lang="scss" scoped>
  .track-overview-page {
    // 指标卡 + 趋势/在线 + 页面排行/分布三行均为自然高度内容（合计约 900px+）：
    // art-full-height 定高下页面须自备纵向滚动，否则矮视口底部卡片被切断无法到达。
    // 横向要明确关掉：ElRow 的 gutter 靠负外边距左右各探出 8px，不关会多出一条没用的横向滚动条
    overflow: hidden auto;

    .track-pills {
      :deep(.el-tag__content),
      :deep(.el-button > span) {
        min-width: 0;
        color: var(--el-text-color-primary);
        overflow-wrap: anywhere;
        white-space: normal;
      }

      display: flex;
      flex: none;
      flex-wrap: wrap;
      gap: 8px;
      align-items: center;
      margin-bottom: 12px;

      &:empty {
        display: none;
      }

      :deep(.el-tag),
      :deep(.el-button) {
        max-width: 100%;
        height: auto;
        min-height: 32px;
        line-height: 1.4;
        overflow-wrap: anywhere;
        white-space: normal;
      }
    }

    .el-row {
      flex-shrink: 0;
      // 窄屏下一行放不下会折成几行，gutter 只管左右间距，上下要自己留，否则卡片贴在一起
      row-gap: 16px;
    }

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

    .track-row {
      margin-top: 16px;
    }

    .track-card-title {
      font-size: 16px;
      font-weight: 500;
    }

    // 标题和右边的切换按钮排成一行；卡片窄到放不下时按钮折到下一行
    .track-card-head {
      display: flex;
      flex-wrap: wrap;
      gap: 8px 12px;
      align-items: center;
      justify-content: space-between;
    }

    .track-card-hint {
      margin: 6px 0 8px;
      font-size: 12px;
      color: var(--el-text-color-secondary);
    }

    .track-geo-count {
      margin-left: 8px;
      font-size: 12px;
      font-weight: 400;
      color: var(--el-text-color-secondary);
    }

    .track-region-table {
      margin-top: 12px;
    }

    // 1366 宽带滚动条时 6 列每卡约 162px：上置单行标签 + 右上 30px 双色矢量徽章 + 底部大数字，确保永不折行
    .track-stat-card {
      box-sizing: border-box;
      display: flex;
      flex-direction: column;
      gap: 10px;
      justify-content: space-between;
      height: 100%;
      padding: 13px 14px;
      transition:
        transform 0.2s cubic-bezier(0.16, 1, 0.3, 1),
        border-color 0.2s ease,
        box-shadow 0.2s ease;

      &:hover {
        border-color: color-mix(
          in srgb,
          var(--el-color-primary) 26%,
          var(--art-card-border)
        ) !important;
        box-shadow: var(--art-card-shadow-hover) !important;
        transform: translateY(-1px);

        :deep(.art-kpi-icon) {
          transform: scale(1.05);
        }
      }
    }

    .track-stat-top {
      display: flex;
      gap: 6px;
      align-items: center;
      justify-content: space-between;
    }

    .track-kpi-badge {
      width: 30px;
      height: 30px;
      border-radius: 7px;

      :deep(.art-kpi-icon__svg) {
        width: 17px;
        height: 17px;
      }
    }

    .track-stat-count {
      font-size: 24px;
      font-weight: 600;
      line-height: 1.15;
      color: var(--art-gray-900);
      letter-spacing: -0.02em;
    }

    .track-stat-label {
      margin-top: 2px;
      overflow: hidden;
      text-overflow: ellipsis;
      font-size: 12px;
      color: var(--el-text-color-secondary);
      white-space: nowrap;
    }

    // 同一行的卡片等高：内容矮的那张，图表和空状态在卡片里上下居中，热力图撑满，不会一高一低
    .track-chart-card {
      box-sizing: border-box;
      display: flex;
      flex-direction: column;
      height: 100%;
      padding: 16px;
    }

    .track-card-center {
      margin-top: auto;
      margin-bottom: auto;
    }

    .track-trend-chart {
      position: relative;
      width: 100%;
      height: 300px;
    }

    .track-heat-map {
      flex: 1;
      min-height: 280px;

      :deep(.gis-heat) {
        height: 100%;
      }
    }

    .track-online-card {
      display: flex;
      flex-direction: column;
      min-height: 100%;
      padding: 16px;

      .track-online-body {
        display: flex;
        gap: 12px;
        align-items: center;
        justify-content: center;
        margin-top: 48px;
      }

      .track-online-dot {
        width: 12px;
        height: 12px;
        background: var(--el-color-success);
        border-radius: 50%;
        animation: track-pulse 1.6s ease-in-out infinite;
      }

      .track-online-count {
        font-size: 56px;
        font-weight: 600;
        line-height: 1;
      }

      .track-online-sub {
        margin-top: auto;
        font-size: 12px;
        color: var(--el-text-color-secondary);
        text-align: center;
      }
    }

    @keyframes track-pulse {
      0%,
      100% {
        opacity: 1;
      }

      50% {
        opacity: 0.3;
      }
    }
  }
</style>
