<!-- 事件分析：事件名筛选 + 次数/会话/UV/最近发生 + 抽屉趋势图 + 实时事件流（5s 轮询可暂停） -->
<template>
  <div class="track-event-page art-full-height">
    <!-- 工具栏：应用选择（5 页共享选中态）+ 统计天数 + 事件名筛选 -->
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
      <ElInput
        v-model="eventName"
        :placeholder="$t('pages.track.shared.eventFilterPlaceholder')"
        clearable
        class="track-event-input"
        @keyup.enter="handleSearch"
        @clear="handleSearch"
      />
      <ElButton data-gate-action="query" :loading="loading" @click="handleSearch" v-ripple
        ><ArtSvgIcon icon="ri:search-line" class="btn-icon" />{{
          $t('pages.track.shared.search')
        }}</ElButton
      >
      <ElButton data-gate-action="query" @click="handleReset" v-ripple>{{
        $t('table.searchBar.reset')
      }}</ElButton>
      <ElButton data-gate-action="query" :disabled="!appKey" @click="copyShareLink">
        <ArtSvgIcon icon="ri:file-copy-line" class="btn-icon" />{{ t('c5TrackDeep.share.action') }}
      </ElButton>
    </div>

    <ElCard class="art-table-card">
      <ArtTableHeader v-model:columns="columnChecks" :loading="loading" @refresh="refreshData" />

      <ArtTable
        :loading="loading"
        :data="data"
        :columns="displayColumns"
        :pagination="pagination"
        @pagination:size-change="handleSizeChange"
        @pagination:current-change="handleCurrentChange"
      >
      </ArtTable>
    </ElCard>

    <!-- 实时事件流 -->
    <ElCard class="art-table-card track-realtime-card">
      <div class="track-realtime-head">
        <span class="track-card-title">{{ $t('pages.track.event.realtimeStream') }}</span>
        <div class="track-realtime-ops">
          <ElTag :type="paused ? 'info' : 'success'" size="small">
            {{ paused ? $t('pages.track.event.paused') : $t('pages.track.event.live') }}
          </ElTag>
          <ElButton data-gate-action="query" size="small" @click="togglePause">{{
            paused ? $t('pages.track.event.resume') : $t('pages.track.event.pause')
          }}</ElButton>
        </div>
      </div>
      <ElTable :data="realtimeList" v-loading="realtimeLoading && !realtimeLoaded" max-height="320">
        <ElTableColumn
          :label="$t('pages.track.shared.time')"
          width="110"
          :fixed="isNarrow ? undefined : 'left'"
          class-name="tabular-nums"
        >
          <template v-slot:default="{ row }">{{ fmtTrackClock(row.ts) }}</template>
        </ElTableColumn>
        <ElTableColumn
          prop="eventName"
          :label="$t('pages.track.event.eventCol')"
          min-width="160"
          class-name="font-mono-code"
          show-overflow-tooltip
        />
        <ElTableColumn
          prop="distinctId"
          :label="$t('pages.track.shared.visitor')"
          min-width="140"
          class-name="font-mono-code"
          show-overflow-tooltip
        />
        <ElTableColumn :label="$t('pages.track.shared.session')" min-width="140">
          <template v-slot:default="{ row }">
            <span class="font-mono-code" :title="row.sessionId">{{ shortId(row.sessionId) }}</span>
          </template>
        </ElTableColumn>
        <ElTableColumn
          prop="urlPath"
          :label="$t('pages.track.shared.page')"
          min-width="180"
          class-name="font-mono-code"
          show-overflow-tooltip
        />
        <template #empty
          ><ArtEmptyState
            v-if="!realtimeLoading || realtimeLoaded"
            scene="empty-chart"
            size="compact"
            :description="$t('pages.track.event.noRealtimeEvents')"
        /></template>
      </ElTable>
    </ElCard>

    <!-- 事件趋势抽屉 -->
    <ElDrawer
      v-model="trendVisible"
      :title="$t('pages.track.event.trendTitle', { name: trendEventName })"
      size="min(560px, 100vw)"
      @opened="renderTrendChart"
    >
      <div
        ref="trendChartRef"
        v-loading="trendLoading"
        class="track-event-trend-chart"
        data-testid="track-event-trend-chart"
      ></div>
    </ElDrawer>
  </div>
</template>

<script setup lang="ts">
  import { useTrackUrlState } from '../shared/useTrackUrlState'
  import { useTrackQuery } from '../shared/useTrackQuery'
  import ArtEmptyState from '@/components/core/others/art-empty-state/index.vue'
  import { computed, h, nextTick, onDeactivated, ref, watch } from 'vue'
  import { useI18n } from 'vue-i18n'
  import { useWindowSize } from '@vueuse/core'
  import { onBeforeRouteLeave } from 'vue-router'
  import ArtButtonTable from '@/components/core/forms/art-button-table/index.vue'
  import { useChart } from '@/hooks/core/useChart'
  import { useTable } from '@/hooks/core/useTable'
  import { graphic, type EChartsOption } from '@/plugins/echarts'
  import { getCssVar } from '@/utils/ui'
  import {
    fetchTrackEventPage,
    fetchTrackEventRealtime,
    fetchTrackTrend,
    type TrackEventRow,
    type TrackRealtimeEvent
  } from '@/api/track'
  import {
    fmtTrackClock,
    fmtTrackTime,
    useActiveWatch,
    useTrackApp
  } from '@/views/track/shared/useTrackApp'
  import type { LineDataItem } from '@/types/component/chart'
  import {
    ElButton,
    ElInput,
    ElOption,
    ElRadioButton,
    ElRadioGroup,
    ElSelect,
    ElTag
  } from 'element-plus'

  defineOptions({ name: 'TrackEvent' })

  const { t } = useI18n()

  const { appOptions, appKey, days, appsLoading } = useTrackApp()
  const eventName = ref('')
  const { copyShareLink, revision } = useTrackUrlState(
    { appKey, days, eventName },
    {
      defaults: { eventName: '' }
    }
  )
  const { width: viewportWidth } = useWindowSize()
  const isNarrow = computed(() => viewportWidth.value <= 640)

  const {
    columns,
    columnChecks,
    data,
    loading,
    pagination,
    handleSizeChange,
    handleCurrentChange,
    refreshData,
    fetchData,
    replaceSearchParams
  } = useTable({
    core: {
      apiFn: fetchTrackEventPage,
      apiParams: { pageNum: 1, pageSize: 20 },
      // 首载等 appKey 就绪后手动触发，避免空 appKey 打一次无效请求
      immediate: false,
      paginationKey: { current: 'pageNum', size: 'pageSize' },
      columnsFactory: () => [
        { type: 'index', width: 64, fixed: 'left', label: t('pages.track.shared.index') },
        {
          prop: 'eventName',
          label: t('pages.track.shared.eventName'),
          minWidth: 180,
          fixed: 'left',
          className: 'font-mono-code',
          showOverflowTooltip: true
        },
        {
          prop: 'eventCount',
          label: t('pages.track.shared.count'),
          width: 110,
          align: 'right',
          headerAlign: 'right',
          className: 'tabular-nums'
        },
        {
          prop: 'sessionCount',
          label: t('pages.track.shared.sessionCount'),
          width: 110,
          align: 'right',
          headerAlign: 'right',
          className: 'tabular-nums'
        },
        {
          prop: 'uv',
          label: 'UV',
          width: 100,
          align: 'right',
          headerAlign: 'right',
          className: 'tabular-nums'
        },
        {
          prop: 'lastTime',
          label: t('pages.track.shared.lastSeen'),
          width: 176,
          className: 'tabular-nums',
          formatter: (row: TrackEventRow) => fmtTrackTime(row.lastTime)
        },
        {
          prop: 'operation',
          label: t('pages.track.shared.operation'),
          width: 92,
          fixed: 'right',
          formatter: (row: TrackEventRow) =>
            h(ArtButtonTable, { type: 'view', onClick: () => showTrend(row) })
        }
      ]
    },
    transform: {
      responseAdapter: (resp: Awaited<ReturnType<typeof fetchTrackEventPage>>) => ({
        records: resp?.records ?? [],
        total: resp?.totalRow ?? 0,
        current: resp?.pageNumber ?? 1,
        size: resp?.pageSize ?? 20
      })
    }
  })

  const displayColumns = computed(() =>
    (columns?.value ?? []).map((col) => {
      if (!isNarrow.value) return col
      if (col.type === 'index') return { ...col, width: 48, fixed: undefined }
      if (col.prop === 'eventName') return { ...col, minWidth: 124, fixed: undefined }
      if (col.prop === 'eventCount') return { ...col, width: 72 }
      if (col.prop === 'sessionCount') return { ...col, width: 76 }
      if (col.prop === 'uv') return { ...col, width: 64 }
      if (col.prop === 'operation') return { ...col, width: 72, fixed: undefined }
      return { ...col, fixed: undefined }
    })
  )

  const buildParams = (): Record<string, string | number> => {
    const params: Record<string, string | number> = {
      appKey: appKey.value,
      days: days.value,
      pageNum: 1,
      pageSize: pagination.size || 20
    }
    if (eventName.value) params.eventName = eventName.value
    return params
  }

  const handleReset = async (): Promise<void> => {
    eventName.value = ''
    await handleSearch()
  }

  const handleSearch = async (): Promise<void> => {
    if (!appKey.value) return
    // 替换全部查询参数（防旧条件残留），回到第一页
    replaceSearchParams(buildParams())
    await fetchData()
  }

  // 应用/天数变化即重查（keepAlive 失活时不发后台无效请求，切回时同步）
  useActiveWatch([appKey, days, revision], () => void handleSearch(), { immediate: true })

  // ===== 事件趋势抽屉（days≤2 小时粒度 time=epochMs；days>2 天粒度 date） =====
  const trendVisible = ref(false)
  const trendEventName = ref('')
  const trend = useTrackQuery(
    () => JSON.stringify([appKey.value, days.value, trendEventName.value, trendVisible.value]),
    () => {
      trendLabels.value = []
      trendSeries.value = []
    }
  )
  const { loading: trendLoading } = trend
  watch([appKey, days], () => {
    trendVisible.value = false
  })
  const trendLabels = ref<string[]>([])
  const trendSeries = ref<LineDataItem[]>([])

  const trendTokens = ['--el-color-primary', '--el-color-success']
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
    animationDuration: 200,
    animationDurationUpdate: 180,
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
      const color = getCssVar(trendTokens[idx % trendTokens.length]).trim()
      return {
        name: item.name,
        type: 'line' as const,
        data: item.data,
        color,
        smooth: true,
        symbol: trendLabels.value.length <= 1 ? 'circle' : 'none',
        symbolSize: 6,
        lineStyle: { width: 2.5, color },
        areaStyle: {
          opacity: 0.2,
          color: new graphic.LinearGradient(0, 0, 0, 1, [
            { offset: 0, color },
            { offset: 1, color: 'transparent' }
          ])
        },
        emphasis: { focus: 'series' as const, lineStyle: { width: 3.5 } }
      }
    })
  })

  const renderTrendChart = (): void => {
    if (!trendVisible.value || trendLoading.value || !trendChartRef.value) return
    if (isTrendEmpty.value) {
      initTrendChart({}, true)
      return
    }
    const option = buildTrendOption()
    const inst = getTrendChartInstance()
    if (inst) {
      trendEmptyState.remove()
      inst.setOption(option, true)
      inst.resize()
    } else {
      initTrendChart(option, false)
    }
  }

  watch(trendIsDark, () => {
    if (trendVisible.value && !trendLoading.value) void nextTick(renderTrendChart)
  })

  const showTrend = async (row: TrackEventRow): Promise<void> => {
    trendEventName.value = row.eventName
    trendVisible.value = true
    await trend.run(
      () =>
        fetchTrackTrend({
          appKey: appKey.value,
          days: days.value,
          dimType: 'event',
          dimKey: row.eventName
        }),
      (data) => {
        const rows: { date?: string; time?: number; eventCount?: number; sessionCount?: number }[] =
          data ?? []
        const byDay = rows.some((r) => r.date !== undefined)
        trendLabels.value = rows.map((r) =>
          byDay ? String(r.date).slice(5) : fmtTrackClock(r.time)
        )
        trendSeries.value = [
          {
            name: t('pages.track.shared.count'),
            data: rows.map((r) => Number(r.eventCount ?? 0)),
            showAreaColor: true
          },
          {
            name: t('pages.track.shared.sessionCount'),
            data: rows.map((r) => Number(r.sessionCount ?? 0))
          }
        ]
      }
    )
    await nextTick()
    if (trendVisible.value && trendEventName.value === row.eventName) renderTrendChart()
  }

  const realtimeList = ref<TrackRealtimeEvent[]>([])
  const realtimeLoaded = ref(false)
  const paused = ref(false)
  const realtime = useTrackQuery(() => (paused.value ? '' : appKey.value))
  const { loading: realtimeLoading } = realtime
  watch(
    appKey,
    () => {
      realtimeList.value = []
      realtimeLoaded.value = false
    },
    { flush: 'sync' }
  )
  realtime.auto(
    () =>
      realtime.run(
        () => fetchTrackEventRealtime({ appKey: appKey.value, limit: 20 }),
        (rows) => {
          realtimeList.value = rows ?? []
          realtimeLoaded.value = true
        }
      ),
    5000
  )

  const togglePause = () => {
    paused.value = !paused.value
  }

  const shortId = (id?: string): string => (id ? `${id.slice(0, 8)}…` : '-')

  const closeOverlays = (): void => {
    trendVisible.value = false
  }

  // keepAlive 页面切走暂停轮询，切回且未手动暂停时恢复并立即拉一次
  onDeactivated(() => {
    closeOverlays()
  })
  onBeforeRouteLeave(() => {
    closeOverlays()
  })
</script>

<style lang="scss" scoped>
  .track-event-page {
    // 双卡均为 flex:1 会互挤：视口偏矮时实时流卡片（表头 24 + 表 320 + 内边距）
    // 超出分得高度，被全局 .art-table-card .el-card__body 的 overflow:hidden 把表尾横向切断。
    // 改为卡片自然高度 + 页面级纵向滚动
    overflow-y: auto;

    .art-table-card {
      flex: none;
    }

    .track-toolbar {
      display: flex;
      flex-wrap: wrap;
      gap: 8px;
      align-items: center;
      margin-bottom: 16px;

      :deep(.el-button + .el-button) {
        margin-left: 0;
      }

      .track-app-select {
        width: 220px;
      }

      .track-event-input {
        width: 240px;
      }
    }

    .track-card-title {
      font-size: 16px;
      font-weight: 500;
    }

    .track-realtime-card {
      margin-top: 16px;

      .track-realtime-head {
        display: flex;
        align-items: center;
        justify-content: space-between;
        margin-bottom: 12px;
      }

      .track-realtime-ops {
        display: flex;
        gap: 8px;
        align-items: center;
      }
    }

    .track-event-trend-chart {
      position: relative;
      width: 100%;
      height: 320px;
    }
  }
</style>
