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

    <ElAlert v-if="appsError || loadFailed" type="error" :closable="false">
      {{ t('pages.track.shared.loadFailed') }}
      <ElButton data-gate-action="query" :loading="loading || appsLoading" @click="refreshOverview">
        {{ t('common.session.retry') }}
      </ElButton>
    </ElAlert>
    <OverviewIndicators
      v-if="appKey && !loading"
      :cards="cards"
      :grades="canViewPerf ? grades : undefined"
      :activity="activity"
      :days="days"
      @open-perf="openPerf"
    />

    <!-- 指标卡（上置单行标签 + 右上双色几何图标 + 底部等宽大数字） -->
    <OverviewStats :cards="cards" :loading="loading" />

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
        <OnlineCard :app-key="appKey" />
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
            v-else-if="!loading"
            class="track-card-center"
            :description="$t(GEO_HEAT_EMPTY_KEY[heatState])"
          />
        </div>
      </ElCol>
    </ElRow>
  </div>
</template>

<script setup lang="ts">
  import { computed, onMounted, onScopeDispose, ref, shallowRef, watch } from 'vue'
  import { useTrackUrlState } from '../shared/useTrackUrlState'
  import { useRouter } from 'vue-router'
  import { hasPerm } from '@/utils/permission'
  import {
    VITAL_METRICS,
    gradeVitalSample,
    summarizeVitalsGrades,
    compareActivity
  } from '../shared/vitalsGrade'
  import ArtEmptyState from '@/components/core/others/art-empty-state/index.vue'
  import {
    fetchTrackVitals,
    type TrackPageRank,
    type TrackTrendPoint,
    fetchTrackGeo,
    fetchTrackOverview,
    fetchTrackPages,
    fetchTrackTrend
  } from '@/api/track'
  import { GisHeatMap } from '../shared/optionalMaps'
  import { GEO_HEAT_EMPTY_KEY, geoHeatState, showGeoCount } from '@/views/track/shared/geoHeatState'
  import { useUserStore } from '@/store/modules/user'
  import { useI18n } from 'vue-i18n'
  import { fmtTrackClock, useActiveWatch, useTrackApp } from '@/views/track/shared/useTrackApp'
  import {
    PAGE_RANK_HINT_KEY,
    PAGE_RANK_LABEL_KEY,
    PAGE_RANK_TYPES,
    fmtPageRate,
    pageRankParam,
    type PageRankType
  } from '@/views/track/shared/pageRank'
  import { useChart } from '@/hooks/core/useChart'
  import OnlineCard from './OnlineCard.vue'
  import OverviewStats from './OverviewStats.vue'
  import OverviewIndicators from './OverviewIndicators.vue'
  import { fmtAvgStay, overviewCards, trendData } from './metrics'
  import { buildTrendOption } from './trendOption'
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

  const { appOptions, appKey, days, appsLoading, appsError, loadApps } = useTrackApp()

  const overview = shallowRef<Awaited<ReturnType<typeof fetchTrackOverview>> | null>(null)
  const cards = computed(() => overviewCards(overview.value?.cards))
  const router = useRouter()
  const canViewPerf = computed(() => hasPerm('sys:track-perf:list'))
  const grades = ref<ReturnType<typeof summarizeVitalsGrades>>()
  const trendRows = shallowRef<TrackTrendPoint[]>([])
  const activity = computed(() => compareActivity(trendRows.value))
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
  const referrerDist = computed(() => overview.value?.referrerDist ?? [])
  const deviceDist = computed(() => overview.value?.deviceDist ?? [])
  const browserTop = computed(() => overview.value?.browserTop ?? [])
  const geo = shallowRef<Awaited<ReturnType<typeof fetchTrackGeo>> | null>(null)
  const regions = computed(() => geo.value?.regions ?? [])
  const geoPoints = computed(() => geo.value?.points ?? [])
  const geoCount = computed(() => geo.value?.geoCount ?? 0)
  // 构建期开关 && 后端 /auth/info 的 gisEnabled && 有精确坐标，才显示热力图
  const heatState = computed(() =>
    geoHeatState(userStore.info, geoPoints.value.length, !!GisHeatMap)
  )
  const regionLabels = computed(() => regions.value.map((r) => r.region))
  const regionValues = computed(() => regions.value.map((r) => Number(r.eventCount) || 0))

  // ===== 趋势（days≤2 小时粒度 time=epochMs；days>2 天粒度 date） =====
  const trend = computed(() =>
    trendData(trendRows.value, fmtTrackClock, {
      sessions: t('pages.track.shared.sessionCount'),
      events: t('pages.track.shared.eventCount')
    })
  )
  const chart = useChart({ autoTheme: false })
  const {
    chartRef: trendChartRef,
    initChart: initTrendChart,
    getChartInstance: getTrendChartInstance,
    emptyStateManager: trendEmptyState,
    isDark: trendIsDark
  } = chart

  const renderTrendChart = (): void => {
    if (loading.value || !trendChartRef.value) return
    if (trend.value.empty) {
      initTrendChart({}, true)
      return
    }
    const option = buildTrendOption(trend.value, chart)
    const inst = getTrendChartInstance()
    if (inst) {
      trendEmptyState.remove()
      inst.setOption(option, true)
    } else {
      initTrendChart(option, false)
    }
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

  // ===== 数据加载 =====
  const loading = ref(true)

  const loadFailed = ref(false)
  const refreshOverview = async (): Promise<void> => {
    if (appsError.value) {
      const previous = appKey.value
      await loadApps(true)
      if (appsError.value || previous !== appKey.value) return
    }
    if (!appKey.value) {
      ElMessage.warning(t('pages.track.overview.needApp'))
      return
    }
    void loadAll()
  }

  let loadAllSeq = 0

  const loadAll = async (): Promise<void> => {
    const seq = ++loadAllSeq
    loadFailed.value = false
    grades.value = undefined
    if (!appKey.value) {
      ++pagesSeq
      topPages.value = []
      overview.value = null
      trendRows.value = []
      geo.value = null
      pagesLoading.value = appsLoading.value
      loading.value = appsLoading.value
      return
    }

    loading.value = true
    const range = { appKey: appKey.value, days: days.value }
    void loadGrades(seq)
    // 各卡片独立降级，失败时不沿用上一应用或时间段的数据。
    const [ov, rows, location] = await Promise.all([
      fetchTrackOverview(range).catch(() => null),
      fetchTrackTrend({ ...range, dimType: 'overview' }).catch(() => null),
      fetchTrackGeo(range).catch(() => null),
      loadPages()
    ])
    if (seq !== loadAllSeq) return
    loadFailed.value = !ov || !rows
    overview.value = ov
    trendRows.value = rows ?? []
    geo.value = location
    loading.value = false
  }

  onScopeDispose(() => {
    ++loadAllSeq
    ++pagesSeq
  })
  useActiveWatch([appKey, days], loadAll, { immediate: true })
  watch([appKey, appsLoading], ([key, busy]) => {
    if (!key && !busy) {
      loading.value = false
      pagesLoading.value = false
    }
  })
  useActiveWatch(pageRankType, loadPages)
  watch([trendIsDark, trend, loading], renderTrendChart, { flush: 'post' })
  onMounted(renderTrendChart)
</script>

<style scoped lang="scss">
  .track-overview-page {
    // 指标卡 + 趋势/在线 + 页面排行/分布三行均为自然高度内容（合计约 900px+）：
    // art-full-height 定高下页面须自备纵向滚动，否则矮视口底部卡片被切断无法到达。
    // 横向要明确关掉：ElRow 的 gutter 靠负外边距左右各探出 8px，不关会多出一条没用的横向滚动条
    overflow: hidden auto;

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
  }
</style>
