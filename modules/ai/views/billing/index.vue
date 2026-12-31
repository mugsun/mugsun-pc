<template>
  <div class="art-full-height">
    <ElCard class="art-table-card billing-card" shadow="never">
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
      <section v-if="!allEmpty && records.length" class="attribution">
        <div class="attribution-tools">
          <h3>{{ t('c5AiRagOps.billing.title') }}</h3>
          <ElRadioGroup
            v-model="dimension"
            size="small"
            :aria-label="t('c5AiRagOps.billing.dimension')"
          >
            <ElRadioButton value="model">{{ t('aiBilling.colModel') }}</ElRadioButton>
            <ElRadioButton value="app">{{ t('c5AiRagOps.billing.app') }}</ElRadioButton>
          </ElRadioGroup>
          <ElRadioGroup v-model="metric" size="small" :aria-label="t('c5AiRagOps.billing.metric')">
            <ElRadioButton value="totalTokens">Token</ElRadioButton>
            <ElRadioButton value="totalAmount">{{ t('aiBilling.colAmount') }}</ElRadioButton>
          </ElRadioGroup>
        </div>
        <div class="totals tabular-nums">
          <span
            >{{ t('c5AiRagOps.billing.calls') }} <b>{{ attribution.totals.callCount }}</b></span
          >
          <span
            >Token <b>{{ formatValue(attribution.totals.totalTokens) }}</b></span
          >
          <span
            >{{ t('aiBilling.colInput') }}
            <b>{{ formatValue(attribution.totals.promptTokens) }}</b></span
          >
          <span
            >{{ t('aiBilling.colOutput') }}
            <b>{{ formatValue(attribution.totals.completionTokens) }}</b></span
          >
          <span
            >{{ t('aiBilling.colAmount') }}
            <b>{{ formatValue(attribution.totals.totalAmount, true) }}</b></span
          >
        </div>
        <ol class="ranking tabular-nums">
          <li v-for="item in attribution.items" :key="String(item.isOther) + item.key">
            <span class="group-label" :title="item.key">{{
              item.isOther
                ? t('c5AiRagOps.billing.other')
                : item.key || t('c5AiRagOps.billing.unknown')
            }}</span>
            <ElProgress
              :show-text="false"
              :percentage="share(item)"
              :stroke-width="8"
              :color="
                item.isOther
                  ? 'var(--el-color-info)'
                  : metric === 'totalAmount'
                    ? 'var(--el-color-success)'
                    : 'var(--el-color-primary)'
              "
            />
            <span>{{ formatValue(item[metric], metric === 'totalAmount') }}</span>
            <b>{{ share(item).toFixed(1) }}%</b>
          </li>
        </ol>
      </section>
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
  import { getCssVar } from '@/utils/ui/colors'
  import { resolveChartColor } from '@/config/modules/chartColors'
  import {
    buildBillingAttribution,
    type BillingRow,
    type AttributionDimension,
    type AttributionMetric
  } from './billingAttribution'
  import { echarts } from '@/plugins/echarts'
  import { fetchAiBillingPage, fetchAiBillingTrend, fetchExportAiBilling } from '../../api'
  defineOptions({ name: 'AiBilling' })
  const { t, locale } = useI18n()
  const days = ref(30)
  const loading = ref(false)
  const trendLoading = ref(true)
  const records = ref<BillingRow[]>([])
  const dimension = ref<AttributionDimension>('model')
  const metric = ref<AttributionMetric>('totalTokens')
  const attribution = computed(() =>
    buildBillingAttribution(records.value, dimension.value, metric.value)
  )
  function share(item: { tokenShare: number; amountShare: number }) {
    return Math.min(100, metric.value === 'totalTokens' ? item.tokenShare : item.amountShare)
  }
  function formatValue(value: number, amount = false) {
    return value.toLocaleString(locale.value, { maximumFractionDigits: amount ? 8 : 0 })
  }
  const pageNum = ref(1)
  const pageSize = ref(20)
  const total = ref(0)
  const chartRef = ref<HTMLElement | null>(null)
  let chart: echarts.ECharts | null = null
  let resizeObserver: ResizeObserver | null = null
  let themeObserver: MutationObserver | undefined
  function trendColors() {
    const root = document.documentElement
    const isDark = root.classList.contains('dark') || root.dataset.theme === 'dark'
    const text = getCssVar('--el-text-color-regular')
    return {
      color: [resolveChartColor('primary', isDark)],
      xAxis: { axisLabel: { color: text } },
      yAxis: {
        nameTextStyle: { color: text },
        axisLabel: { color: text },
        splitLine: {
          lineStyle: {
            color: getCssVar('--el-border-color-lighter')
          }
        }
      }
    }
  }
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
      formatter: (row: BillingRow) =>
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
      const list: { tokens?: number; date?: string; day?: string }[] = Array.isArray(rawList)
        ? rawList
        : []
      trendEmpty.value = !list.some((x) => Number(x.tokens ?? 0) > 0)
      trendLoading.value = false
      await nextTick()
      if (!chartRef.value || trendEmpty.value) return
      if (!chart) {
        chart = echarts.init(chartRef.value)
        if (typeof MutationObserver !== 'undefined') {
          themeObserver = new MutationObserver(() => chart?.setOption(trendColors()))
          themeObserver.observe(document.documentElement, {
            attributes: true,
            attributeFilter: ['class', 'style', 'data-theme']
          })
        }
        if (typeof ResizeObserver !== 'undefined') {
          resizeObserver = new ResizeObserver(() => chart?.resize())
          resizeObserver.observe(chartRef.value)
        }
      }
      const colors = trendColors()
      chart.setOption({
        color: colors.color,
        tooltip: { trigger: 'axis', renderMode: 'richText' },
        xAxis: { ...colors.xAxis, type: 'category', data: list.map((x) => x.date || x.day) },
        yAxis: { ...colors.yAxis, type: 'value', name: 'Tokens' },
        series: [{ type: 'line', data: list.map((x) => x.tokens ?? 0), smooth: true }]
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
    themeObserver?.disconnect()
    resizeObserver?.disconnect()
    resizeObserver = null
    chart?.dispose()
    chart = null
  })
</script>
<style scoped>
  .billing-card :deep(.el-card__body) {
    overflow: auto;
  }

  .attribution {
    flex: none;
    padding: 12px;
    margin-bottom: 12px;
    border: 1px solid var(--el-border-color-lighter);
    border-radius: 8px;
  }

  .attribution-tools,
  .totals {
    display: flex;
    flex-wrap: wrap;
    gap: 8px 16px;
    align-items: center;
  }

  h3 {
    margin: 0 auto 0 0;
    font-size: 15px;
  }

  .totals {
    margin-block: 12px;
    font-size: 13px;
    color: var(--el-text-color-secondary);
  }

  b {
    color: var(--el-text-color-primary);
  }

  .ranking {
    display: grid;
    grid-template-columns: repeat(auto-fit, minmax(min(100%, 420px), 1fr));
    gap: 8px 24px;
    padding: 0;
    margin: 0;
    list-style: none;
  }

  .ranking li {
    display: grid;
    grid-template-columns: minmax(0, 1.2fr) minmax(36px, 2fr) auto 54px;
    gap: 8px;
    align-items: center;
    font-size: 13px;
    text-align: right;
  }

  .group-label {
    overflow: hidden;
    text-overflow: ellipsis;
    text-align: left;
    white-space: nowrap;
  }

  @media (width <= 640px) {
    .ranking li {
      grid-template-columns: minmax(0, 1fr) auto 54px;
    }

    .ranking li :deep(.el-progress) {
      grid-row: 2;
      grid-column: 1 / -1;
    }
  }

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
    min-height: 300px;
  }

  .chart-wrap {
    position: relative;
    display: flex;
    flex: none;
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
