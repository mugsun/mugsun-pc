<template>
  <div class="result-chart">
    <ElSelect
      v-if="data.numericColumns.length > 1"
      v-model="metric"
      :aria-label="t('c5AiRagOps.dataset.metric')"
      size="small"
      class="metric"
    >
      <ElOption
        v-for="column in data.numericColumns"
        :key="column"
        :value="column"
        :label="column"
      />
    </ElSelect>
    <div ref="container" role="img" :aria-label="metric" class="canvas" />
  </div>
</template>

<script setup lang="ts">
  import { onMounted, onUnmounted, ref, watch } from 'vue'
  import { useI18n } from 'vue-i18n'
  import { echarts } from '@/plugins/echarts'
  import { getCssVar } from '@/utils/ui/colors'
  import { resolveChartColor } from '@/config/modules/chartColors'
  import type { ChartableDataset } from '../datasetResultUtils'

  const { t } = useI18n()
  const props = defineProps<{ data: ChartableDataset; type: 'bar' | 'line' }>()
  const metric = ref(props.data.numericColumns[0])
  const container = ref<HTMLElement>()
  let chart: echarts.ECharts | undefined
  let resizeObserver: ResizeObserver | undefined
  let themeObserver: MutationObserver | undefined

  function render() {
    if (!container.value || !container.value.clientWidth) return
    const selected =
      props.data.series.find((item) => item.name === metric.value) ?? props.data.series[0]
    if (!selected) return
    chart ??= echarts.init(container.value)
    const root = document.documentElement
    const isDark = root.classList.contains('dark') || root.dataset.theme === 'dark'
    const label = getCssVar('--el-text-color-regular')
    chart.setOption(
      {
        color: [resolveChartColor('primary', isDark)],
        grid: { top: 20, left: 12, right: 18, bottom: 12, containLabel: true },
        tooltip: { trigger: 'axis', renderMode: 'richText' },
        xAxis: {
          type: 'category',
          data: props.data.categories,
          axisLabel: { color: label, hideOverlap: true, width: 100, overflow: 'truncate' }
        },
        yAxis: {
          type: 'value',
          axisLabel: { color: label },
          splitLine: {
            lineStyle: {
              color: getCssVar('--el-border-color-lighter')
            }
          }
        },
        series: [{ name: selected.name, type: props.type, data: selected.data, barMaxWidth: 48 }]
      },
      true
    )
  }
  watch(
    () => props.data,
    (value) => {
      if (!value.numericColumns.includes(metric.value)) metric.value = value.numericColumns[0]
    }
  )
  watch([() => props.data, () => props.type, metric], render, { flush: 'post' })
  onMounted(() => {
    render()
    if (typeof ResizeObserver !== 'undefined' && container.value) {
      resizeObserver = new ResizeObserver(() => {
        if (chart) chart.resize()
        else render()
      })
      resizeObserver.observe(container.value)
    }
    if (typeof MutationObserver !== 'undefined') {
      themeObserver = new MutationObserver(render)
      themeObserver.observe(document.documentElement, {
        attributes: true,
        attributeFilter: ['class', 'style', 'data-theme']
      })
    }
  })
  onUnmounted(() => {
    resizeObserver?.disconnect()
    themeObserver?.disconnect()
    chart?.dispose()
    chart = undefined
  })
</script>

<style scoped>
  .result-chart {
    width: 100%;
    margin-top: 12px;
  }

  .metric {
    width: min(220px, 100%);
  }

  .canvas {
    width: 100%;
    height: 280px;
  }
</style>
