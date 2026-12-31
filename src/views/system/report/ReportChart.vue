<template>
  <div ref="host" class="dashboard-chart"></div>
</template>

<script setup lang="ts">
  import { onActivated, onBeforeUnmount, onDeactivated, onMounted, ref, watch } from 'vue'
  import { echarts } from '@/plugins/echarts'
  import { useSettingStore } from '@/store/modules/setting'
  import { buildOption, type PreviewChart } from './reportChart'

  const props = defineProps<{ item: PreviewChart }>()
  const emit = defineEmits<{ failed: [] }>()
  const settings = useSettingStore()
  const host = ref<HTMLElement>()
  let chart: echarts.ECharts | undefined
  let observer: ResizeObserver | undefined
  let active = false
  let renderedType: string | undefined
  const resize = () => chart?.resize()

  function dispose() {
    observer?.disconnect()
    observer = undefined
    window.removeEventListener('resize', resize)
    chart?.dispose()
    chart = undefined
    renderedType = undefined
  }

  function draw() {
    if (!active || !host.value) return
    try {
      if (chart && renderedType !== props.item.chartType) dispose()
      if (!chart) {
        chart = echarts.init(host.value)
        renderedType = props.item.chartType
        if (typeof ResizeObserver !== 'undefined') {
          const current = new ResizeObserver(() => {
            // 断开前已入队的回调不能操作下一次激活的新实例。
            if (observer === current) resize()
          })
          observer = current
          current.observe(host.value)
        } else {
          window.addEventListener('resize', resize)
        }
      }
      const color =
        getComputedStyle(document.documentElement)
          .getPropertyValue('--el-text-color-regular')
          .trim() || 'currentColor'
      chart.setOption(buildOption(props.item.chartType, props.item.data, color), true)
    } catch {
      dispose()
      emit('failed')
    }
  }

  function activate() {
    if (active) return
    active = true
    draw()
  }

  function deactivate() {
    active = false
    dispose()
  }

  onMounted(activate)
  onActivated(activate)
  onDeactivated(deactivate)
  onBeforeUnmount(deactivate)
  watch([() => settings.isDark, () => props.item.chartType, () => props.item.data], draw, {
    flush: 'post'
  })
</script>

<style scoped>
  .dashboard-chart {
    width: 100%;
    height: 300px;
  }
</style>
