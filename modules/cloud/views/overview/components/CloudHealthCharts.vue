<template>
  <ElCard v-if="error || renderFailed" class="cloud-panel-card" shadow="never">
    <ArtEmptyState
      error
      size="compact"
      :title="t('c6CloudCi.charts.failed')"
      :description="error || t('c6CloudCi.charts.retryHint')"
    >
      <template #actions>
        <ElButton type="primary" data-gate-action="query" :loading="loading" @click="emit('retry')">
          <ArtSvgIcon icon="ri:refresh-line" class="mr-1" />
          {{ t('pages.cloud.common.retry') }}
        </ElButton>
      </template>
    </ArtEmptyState>
  </ElCard>
  <div v-else class="cloud-chart-grid">
    <ElCard class="cloud-panel-card" shadow="never">
      <template #header>
        <div class="cloud-card-header">
          <span class="cloud-card-header__title">
            <ArtSvgIcon icon="ri:bar-chart-box-line" />
            {{ $t('pages.cloud.overview.chartHeapTitle') }}
          </span>
          <ElSwitch
            v-if="canShowRatio"
            v-model="showRatio"
            :aria-label="t('c6CloudCi.charts.ratio')"
            :active-text="t('c6CloudCi.charts.ratio')"
            inactive-text="MiB"
            size="small"
          />
        </div>
      </template>
      <div v-if="serviceHeapRows.length > 0" ref="heapChartRef" class="cloud-chart-box" />
      <ArtEmptyState
        v-else
        size="compact"
        scene="empty-chart"
        :title="$t('pages.cloud.overview.chartEmpty')"
      />
    </ElCard>

    <ElCard class="cloud-panel-card" shadow="never">
      <template #header>
        <div class="cloud-card-header">
          <span class="cloud-card-header__title">
            <ArtSvgIcon icon="ri:line-chart-line" />
            {{ $t('pages.cloud.overview.chartHealthTitle') }}
          </span>
        </div>
      </template>
      <div v-if="instances.length > 0" ref="healthChartRef" class="cloud-chart-box" />
      <ArtEmptyState
        v-else
        size="compact"
        scene="empty-chart"
        :title="$t('pages.cloud.overview.chartEmpty')"
      />
    </ElCard>
  </div>
</template>

<script setup lang="ts">
  import * as echarts from 'echarts/core'
  import { BarChart, PieChart } from 'echarts/charts'
  import {
    GridComponent,
    LegendComponent,
    MarkLineComponent,
    TooltipComponent
  } from 'echarts/components'
  import { CanvasRenderer } from 'echarts/renderers'
  import type { ECharts } from 'echarts/core'
  import ArtSvgIcon from '@/components/core/base/art-svg-icon/index.vue'
  import ArtEmptyState from '@/components/core/others/art-empty-state/index.vue'

  import { computed, onBeforeUnmount, ref, toRef, watch } from 'vue'
  import { useI18n } from 'vue-i18n'
  import { useRuntimePalette } from '@/utils/ui/runtimePalette'
  import { resolveChartColor } from '@/config/modules/chartColors'
  import type { CloudOverview } from '@/api/cloud'
  import type { InstanceRow } from '../composables/useCloudTopology'
  const props = defineProps<{
    overview: CloudOverview
    instances: InstanceRow[]
    error?: string
    loading?: boolean
  }>()
  const emit = defineEmits<{ retry: [] }>()
  const renderFailed = ref(false)
  const showRatio = ref(true)
  const overview = toRef(props, 'overview')
  const allInstances = toRef(props, 'instances')
  const { t, locale } = useI18n()
  const palette = useRuntimePalette()
  echarts.use([
    BarChart,
    PieChart,
    GridComponent,
    LegendComponent,
    MarkLineComponent,
    TooltipComponent,
    CanvasRenderer
  ])
  const heapChartRef = ref<HTMLElement | null>(null)
  const healthChartRef = ref<HTMLElement | null>(null)
  let heapChart: ECharts | null = null
  let healthChart: ECharts | null = null
  let resizeObserver: ResizeObserver | null = null
  const serviceHeapRows = computed(() => {
    if (!overview.value?.services) return []
    return overview.value.services
      .map((svc) => {
        let usedBytes = 0
        let maxBytes = 0
        let complete = true
        for (const inst of svc.instances || []) {
          const u = inst.metrics?.['jvm.memory.used']
          const m = inst.metrics?.['jvm.memory.max']
          if (typeof u === 'number' && Number.isFinite(u) && u >= 0) usedBytes += u
          else complete = false
          if (typeof m === 'number' && Number.isFinite(m) && m > 0) maxBytes += m
          else complete = false
        }
        return {
          serviceId: svc.serviceId,
          percent:
            complete && maxBytes > 0 ? Number(((usedBytes / maxBytes) * 100).toFixed(1)) : null,
          usedMiB: Number((usedBytes / (1024 * 1024)).toFixed(1)),
          maxMiB: Number((maxBytes / (1024 * 1024)).toFixed(1))
        }
      })
      .filter((r) => r.percent !== null || r.usedMiB > 0 || r.maxMiB > 0)
  })

  // 容量不同的服务不能共用一条 MiB 阈值线。仅在可计算占比时显示与健康分级相同的告警线。
  const canShowRatio = computed(() => serviceHeapRows.value.some((row) => row.percent !== null))
  const HEAP_SLA_PERCENT = 85
  function heapMarkLine(color: string) {
    return {
      silent: true,
      symbol: 'none',
      lineStyle: { color, type: 'dashed', width: 2 },
      label: {
        formatter: t('c6CloudCi.charts.sla', { value: HEAP_SLA_PERCENT }),
        position: 'insideEndTop',
        color: palette.value.text,
        backgroundColor: palette.value.surface,
        padding: [2, 4]
      },
      data: [{ yAxis: HEAP_SLA_PERCENT }]
    }
  }

  function renderHeapChart(): void {
    if (!heapChartRef.value || serviceHeapRows.value.length === 0) return
    if (!heapChart) {
      heapChart = echarts.init(heapChartRef.value)
    }

    const { muted: textColor, border: splitLine, primary, dark, danger } = palette.value
    const track = resolveChartColor('muted', dark)
    const ratio = showRatio.value && canShowRatio.value
    const rows = serviceHeapRows.value
    heapChart.setOption({
      darkMode: dark,
      tooltip: {
        trigger: 'axis',
        renderMode: 'richText',
        confine: true,
        axisPointer: { type: 'shadow' },
        backgroundColor: palette.value.overlay,
        borderColor: palette.value.border,
        textStyle: { color: palette.value.text, fontSize: 12 }
      },
      legend: {
        top: 0,
        right: 0,
        textStyle: { color: textColor, fontSize: 12 }
      },
      grid: { top: 36, right: 16, bottom: 28, left: 52 },
      xAxis: {
        type: 'category',
        data: rows.map((r) => r.serviceId.replace(/^mugsun-/, '')),
        axisLabel: { color: textColor, fontSize: 11, interval: 0, hideOverlap: true },
        axisLine: { lineStyle: { color: splitLine } }
      },
      yAxis: {
        type: 'value',
        name: ratio ? '%' : 'MiB',
        min: 0,
        nameTextStyle: { color: textColor, fontSize: 11 },
        axisLabel: { color: textColor, fontSize: 11 },
        splitLine: { lineStyle: { color: splitLine } }
      },
      series: [
        {
          id: 'heap-used',
          name: t(ratio ? 'c6CloudCi.charts.used' : 'pages.cloud.overview.chartHeapUsed'),
          type: 'bar',
          stack: ratio ? 'heap' : '',
          barMaxWidth: 28,
          data: rows.map((r) => (ratio ? r.percent : r.usedMiB)),
          markLine: ratio ? heapMarkLine(danger) : { data: [] },
          itemStyle: { color: primary, borderRadius: ratio ? 0 : [4, 4, 0, 0] }
        },
        {
          id: 'heap-capacity',
          name: t(ratio ? 'c6CloudCi.charts.free' : 'pages.cloud.overview.chartHeapMax'),
          type: 'bar',
          stack: ratio ? 'heap' : '',
          barMaxWidth: 28,
          data: rows.map((r) => {
            if (!ratio) return r.maxMiB
            return r.percent === null ? null : Number(Math.max(0, 100 - r.percent).toFixed(1))
          }),
          itemStyle: { color: track, borderRadius: [4, 4, 0, 0] }
        }
      ]
    })
  }

  function renderHealthChart(): void {
    if (!healthChartRef.value || !allInstances.value.length) return
    if (!healthChart) {
      healthChart = echarts.init(healthChartRef.value)
    }
    const counts = { UP: 0, DOWN: 0, OUT_OF_SERVICE: 0, UNREACHABLE: 0, UNKNOWN: 0 }
    for (const inst of allInstances.value) {
      const s = (inst.healthStatus || 'UNKNOWN').trim().toUpperCase()
      if (inst.reachable === false || s === 'UNREACHABLE') counts.UNREACHABLE++
      else if (s === 'UP' || s === 'HEALTHY') counts.UP++
      else if (s === 'DOWN') counts.DOWN++
      else if (s === 'OUT_OF_SERVICE') counts.OUT_OF_SERVICE++
      else counts.UNKNOWN++
    }
    const data = [
      {
        name: t('pages.cloud.overview.healthUp'),
        value: counts.UP,
        itemStyle: { color: palette.value.success }
      },
      {
        name: t('pages.cloud.overview.healthDown'),
        value: counts.DOWN,
        itemStyle: { color: palette.value.danger }
      },
      {
        name: t('pages.cloud.overview.healthOutOfService'),
        value: counts.OUT_OF_SERVICE,
        itemStyle: { color: palette.value.warning }
      },
      {
        name: t('pages.cloud.overview.healthUnreachable'),
        value: counts.UNREACHABLE,
        itemStyle: { color: palette.value.unreachable }
      },
      {
        name: t('pages.cloud.overview.healthUnknown'),
        value: counts.UNKNOWN,
        itemStyle: { color: palette.value.unknown }
      }
    ].filter((item) => item.value > 0)

    healthChart.setOption({
      darkMode: palette.value.dark,
      tooltip: {
        trigger: 'item',
        renderMode: 'richText',
        confine: true,
        backgroundColor: palette.value.overlay,
        borderColor: palette.value.border,
        textStyle: { color: palette.value.text, fontSize: 12 }
      },
      legend: {
        bottom: 0,
        type: 'scroll',
        pageTextStyle: { color: palette.value.muted },
        icon: 'circle',
        itemWidth: 8,
        itemHeight: 8,
        textStyle: { color: palette.value.muted, fontSize: 12 }
      },
      series: [
        {
          type: 'pie',
          radius: ['52%', '74%'],
          center: ['50%', '44%'],
          avoidLabelOverlap: true,
          itemStyle: {
            borderRadius: 4,
            borderColor: palette.value.surface,
            borderWidth: 2
          },
          label: {
            show: true,
            formatter: '{c}',
            color: palette.value.text,
            fontSize: 12
          },
          data
        }
      ]
    })
  }

  // 新一次刷新允许在新宿主上重试绘制，绘制失败不影响其余概览数据。
  watch([overview, () => props.loading], () => {
    if (!props.loading) renderFailed.value = false
  })

  // useRuntimePalette 同步监听 isDark 和品牌色。等主题和宿主 DOM 更新后统一重绘。
  watch(
    [heapChartRef, healthChartRef, serviceHeapRows, allInstances, palette, locale, showRatio],
    ([heap, health], [oldHeap, oldHealth]) => {
      if (heap !== oldHeap) {
        heapChart?.dispose()
        heapChart = null
      }
      if (health !== oldHealth) {
        healthChart?.dispose()
        healthChart = null
      }
      if (heap !== oldHeap || health !== oldHealth) {
        resizeObserver?.disconnect()
        if (typeof ResizeObserver !== 'undefined' && (heap || health)) {
          resizeObserver = new ResizeObserver(resizeCharts)
          if (heap) resizeObserver.observe(heap)
          if (health) resizeObserver.observe(health)
        }
      }
      syncCharts()
    },
    { flush: 'post' }
  )

  function resizeCharts() {
    try {
      heapChart?.resize()
      healthChart?.resize()
    } catch {
      renderFailed.value = true
    }
  }

  function syncCharts() {
    if (props.error || renderFailed.value) return
    try {
      renderHeapChart()
      renderHealthChart()
      resizeCharts()
    } catch {
      renderFailed.value = true
    }
  }
  defineExpose({ syncCharts })

  onBeforeUnmount(() => {
    resizeObserver?.disconnect()
    resizeObserver = null
    heapChart?.dispose()
    healthChart?.dispose()
    heapChart = null
    healthChart = null
  })
</script>

<style scoped lang="scss">
  @use '../styles/panel';

  .cloud-chart-grid {
    display: grid;
    grid-template-columns: minmax(0, 1.6fr) minmax(280px, 1fr);
    gap: 14px;

    @media (width <= 960px) {
      grid-template-columns: minmax(0, 1fr);
    }
  }

  .cloud-chart-box {
    width: 100%;
    height: 268px;
  }
</style>
