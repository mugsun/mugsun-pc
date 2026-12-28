<template>
  <div class="art-full-height">
    <ElCard class="art-table-card" shadow="never">
      <div class="art-page-toolbar">
        <div class="art-page-toolbar__left">
          <ElSelect v-model="days" style="width: 132px" @change="loadTrend">
            <ElOption :value="7" :label="$t('aiBilling.lastDays', { n: 7 })" /><ElOption
              :value="30"
              :label="$t('aiBilling.lastDays', { n: 30 })"
            />
          </ElSelect>
          <ElButton data-gate-action="query" @click="refreshAll"
            ><ArtSvgIcon icon="ri:refresh-line" class="btn-icon" />{{
              $t('aiBilling.refresh')
            }}</ElButton
          >
        </div>
        <div class="art-page-toolbar__right">
          <ElButton data-gate-action="export" @click="doExport"
            ><ArtSvgIcon icon="ri:download-line" class="btn-icon" />{{
              $t('aiBilling.export')
            }}</ElButton
          >
        </div>
      </div>
      <div v-if="allEmpty" class="billing-empty">
        <ArtEmptyState
          scene="empty-chart"
          icon="ri:line-chart-line"
          :title="$t('aiBilling.emptyTitle', { n: days })"
          :description="$t('aiBilling.emptyDesc')"
        />
      </div>
      <div v-show="!allEmpty" class="chart-wrap">
        <div ref="chartRef" v-show="!trendEmpty" class="chart" />
        <!-- 仅趋势无数据时显示紧凑空状态；图表和明细皆空时走上方统一空态，避免双重空插画 -->
        <ArtEmptyState
          v-if="trendEmpty && !trendLoading"
          class="chart-empty"
          size="compact"
          icon="ri:line-chart-line"
          :title="$t('aiBilling.emptyTitle', { n: days })"
          :description="$t('aiBilling.emptyDesc')"
        />
      </div>
      <div v-show="!allEmpty" class="billing-table-wrap">
        <ArtTable
          :loading="loading"
          :data="records"
          :columns="columns"
          :pagination="pager"
          @pagination:size-change="
            (s: number) => {
              pageSize = s
              reload()
            }
          "
          @pagination:current-change="
            (p: number) => {
              pageNum = p
              reload()
            }
          "
        />
      </div>
    </ElCard>
  </div>
</template>
<script setup lang="ts">
  import { useI18n } from 'vue-i18n'
  import ArtEmptyState from '@/components/core/others/art-empty-state/index.vue'
  import type { ColumnOption } from '@/types/component'
  import { computed, h, nextTick, onActivated, onMounted, onUnmounted, ref } from 'vue'
  import { ElTag } from 'element-plus'
  import { echarts } from '@/plugins/echarts'
  import { fetchAiBillingPage, fetchAiBillingTrend, fetchExportAiBilling } from '../../api'
  defineOptions({ name: 'AiBilling' })
  const { t } = useI18n()
  const days = ref(30)
  const loading = ref(false)
  const trendLoading = ref(true)
  const records = ref<any[]>([])
  const pageNum = ref(1)
  const pageSize = ref(20)
  const total = ref(0)
  const chartRef = ref<HTMLElement | null>(null)
  let chart: echarts.ECharts | null = null
  let resizeObserver: ResizeObserver | null = null
  const trendEmpty = ref(true)
  const allEmpty = computed(
    () => !loading.value && !trendLoading.value && trendEmpty.value && records.value.length === 0
  )
  const pager = computed(() => ({
    current: pageNum.value,
    size: pageSize.value,
    total: total.value
  }))
  const columns = computed<ColumnOption[]>(() => [
    { type: 'index', width: 64, fixed: 'left', label: t('table.column.index') },
    {
      prop: 'callTime',
      label: t('aiBilling.colTime'),
      width: 176,
      fixed: 'left',
      className: 'tabular-nums'
    },
    { prop: 'userId', label: t('aiBilling.colUser'), width: 160, className: 'font-mono-code' },
    { prop: 'modelName', label: t('aiBilling.colModel'), minWidth: 140 },
    {
      prop: 'promptTokens',
      label: t('aiBilling.colInput'),
      width: 96,
      align: 'right',
      headerAlign: 'right',
      className: 'tabular-nums'
    },
    {
      prop: 'completionTokens',
      label: t('aiBilling.colOutput'),
      width: 96,
      align: 'right',
      headerAlign: 'right',
      className: 'tabular-nums'
    },
    {
      prop: 'amount',
      label: t('aiBilling.colAmount'),
      width: 104,
      align: 'right',
      headerAlign: 'right',
      className: 'tabular-nums'
    },
    {
      prop: 'bizType',
      label: t('aiBilling.colSource'),
      width: 112,
      showOverflowTooltip: false,
      formatter: (row: any) =>
        row.bizType
          ? h(ElTag, { size: 'small', type: 'info', effect: 'light' }, () => row.bizType)
          : '-'
    }
  ])
  async function reload() {
    loading.value = true
    try {
      const res = await fetchAiBillingPage({ pageNum: pageNum.value, pageSize: pageSize.value })
      records.value = res?.records ?? []
      total.value = res?.totalRow ?? res?.total ?? 0
    } finally {
      loading.value = false
    }
  }
  async function loadTrend() {
    trendLoading.value = true
    try {
      const rawList = await fetchAiBillingTrend({ days: days.value })
      const list = Array.isArray(rawList) ? rawList : []
      trendEmpty.value = !list.some((x: any) => Number(x.tokens ?? 0) > 0)
      trendLoading.value = false
      await nextTick()
      if (!chartRef.value || trendEmpty.value) return
      if (!chart) {
        chart = echarts.init(chartRef.value)
        if (typeof ResizeObserver !== 'undefined') {
          resizeObserver = new ResizeObserver(() => chart?.resize())
          resizeObserver.observe(chartRef.value)
        }
      }
      chart.setOption({
        tooltip: { trigger: 'axis' },
        xAxis: { type: 'category', data: list.map((x: any) => x.date || x.day) },
        yAxis: { type: 'value', name: 'Tokens' },
        series: [{ type: 'line', data: list.map((x: any) => x.tokens ?? 0), smooth: true }]
      })
      chart.resize()
    } catch {
      trendEmpty.value = true
      /* 失败提示由请求层展示 */
    } finally {
      trendLoading.value = false
    }
  }
  async function refreshAll() {
    await Promise.all([reload(), loadTrend()])
  }
  async function doExport() {
    try {
      await fetchExportAiBilling({})
    } catch {
      /* 失败提示由请求层展示 */
    }
  }
  onMounted(refreshAll)
  onActivated(() => chart?.resize())
  onUnmounted(() => {
    resizeObserver?.disconnect()
    resizeObserver = null
    chart?.dispose()
    chart = null
  })
</script>
<style scoped>
  .billing-empty {
    display: flex;
    flex: 1;
    align-items: center;
    justify-content: center;
    min-height: 360px;
  }

  .billing-table-wrap {
    display: flex;
    flex: 1;
    flex-direction: column;
    min-height: 0;
  }

  .chart-wrap {
    position: relative;
    display: flex;
    align-items: center;
    justify-content: center;
    height: 220px;
    margin-bottom: 12px;
    background: var(--el-fill-color-extra-light);
    border: 1px solid var(--el-border-color-lighter);
    border-radius: var(--art-radius-sm, 6px);
  }

  .chart {
    width: 100%;
    height: 100%;
  }

  .chart-empty {
    position: absolute;
    inset: 0;
    display: flex;
    align-items: center;
    justify-content: center;
    width: 100%;
    height: 100%;
    padding: 12px;
  }
</style>
