<template>
  <div class="cloud-chart-grid">
    <ElCard class="cloud-panel-card" shadow="never">
      <template #header>
        <div class="cloud-card-header">
          <span class="cloud-card-header__title">
            <ArtSvgIcon icon="ri:bar-chart-box-line" />
            {{ $t('pages.cloud.overview.chartHeapTitle') }}
          </span>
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
      <div v-if="overview.instanceCount > 0" ref="healthChartRef" class="cloud-chart-box" />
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
  import { GridComponent, LegendComponent, TooltipComponent } from 'echarts/components'
  import { CanvasRenderer } from 'echarts/renderers'
  import type { ECharts } from 'echarts/core'
  import ArtSvgIcon from '@/components/core/base/art-svg-icon/index.vue'
  import ArtEmptyState from '@/components/core/others/art-empty-state/index.vue'

  import { computed, onBeforeUnmount, ref, toRef, watch } from 'vue'
  import { useI18n } from 'vue-i18n'
  import { useRuntimePalette } from '@/utils/ui/runtimePalette'
  import type { CloudOverview } from '@/api/cloud'
  import type { InstanceRow } from '../composables/useCloudTopology'
  const props = defineProps<{ overview: CloudOverview; instances: InstanceRow[] }>()
  const overview = toRef(props, 'overview')
  const allInstances = toRef(props, 'instances')
  const { t, locale } = useI18n()
  const palette = useRuntimePalette()
  echarts.use([
    BarChart,
    PieChart,
    GridComponent,
    LegendComponent,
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
        for (const inst of svc.instances || []) {
          const u = inst.metrics?.['jvm.memory.used']
          const m = inst.metrics?.['jvm.memory.max']
          if (typeof u === 'number' && Number.isFinite(u)) usedBytes += u
          if (typeof m === 'number' && Number.isFinite(m) && m > 0) maxBytes += m
        }
        return {
          serviceId: svc.serviceId,
          usedMiB: Number((usedBytes / (1024 * 1024)).toFixed(1)),
          maxMiB: Number((maxBytes / (1024 * 1024)).toFixed(1))
        }
      })
      .filter((r) => r.usedMiB > 0 || r.maxMiB > 0)
  })
  function renderHeapChart(): void {
    if (!heapChartRef.value || serviceHeapRows.value.length === 0) return
    if (!heapChart) {
      heapChart = echarts.init(heapChartRef.value)
    }

    const { muted: textColor, border: splitLine, primary, track } = palette.value
    heapChart.setOption({
      tooltip: {
        trigger: 'axis',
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
        data: serviceHeapRows.value.map((r) => r.serviceId.replace(/^mugsun-/, '')),
        axisLabel: { color: textColor, fontSize: 11, interval: 0, hideOverlap: true },
        axisLine: { lineStyle: { color: splitLine } }
      },
      yAxis: {
        type: 'value',
        name: 'MiB',
        nameTextStyle: { color: textColor, fontSize: 11 },
        axisLabel: { color: textColor, fontSize: 11 },
        splitLine: { lineStyle: { color: splitLine } }
      },
      series: [
        {
          name: t('pages.cloud.overview.chartHeapUsed'),
          type: 'bar',
          barMaxWidth: 28,
          data: serviceHeapRows.value.map((r) => r.usedMiB),
          itemStyle: { color: primary, borderRadius: [4, 4, 0, 0] }
        },
        {
          name: t('pages.cloud.overview.chartHeapMax'),
          type: 'bar',
          barMaxWidth: 28,
          data: serviceHeapRows.value.map((r) => r.maxMiB),
          itemStyle: { color: track, borderRadius: [4, 4, 0, 0] }
        }
      ]
    })
  }

  function renderHealthChart(): void {
    if (!healthChartRef.value || !overview.value) return
    if (!healthChart) {
      healthChart = echarts.init(healthChartRef.value)
    }
    const counts = { UP: 0, DOWN: 0, OUT_OF_SERVICE: 0, UNREACHABLE: 0, UNKNOWN: 0 }
    for (const inst of allInstances.value) {
      const s = (inst.healthStatus || 'UNKNOWN').toUpperCase()
      if (s === 'UP') counts.UP++
      else if (s === 'DOWN') counts.DOWN++
      else if (s === 'OUT_OF_SERVICE') counts.OUT_OF_SERVICE++
      else if (s === 'UNREACHABLE') counts.UNREACHABLE++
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
      tooltip: {
        trigger: 'item',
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

  // 空数据会卸载图表宿主。重新出现时必须在新的 DOM 节点上初始化。
  watch(
    [heapChartRef, healthChartRef],
    ([heap, health], [oldHeap, oldHealth]) => {
      if (heap !== oldHeap) {
        heapChart?.dispose()
        heapChart = null
      }
      if (health !== oldHealth) {
        healthChart?.dispose()
        healthChart = null
      }
      resizeObserver?.disconnect()
      if (typeof ResizeObserver !== 'undefined') {
        resizeObserver = new ResizeObserver(resizeCharts)
        if (heap) resizeObserver.observe(heap)
        if (health) resizeObserver.observe(health)
      }
    },
    { flush: 'post' }
  )

  function resizeCharts() {
    heapChart?.resize()
    healthChart?.resize()
  }

  function syncCharts() {
    renderHeapChart()
    renderHealthChart()
    resizeCharts()
  }
  watch([palette, locale], syncCharts, { flush: 'post' })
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
