import { computed, ref, watch, type Ref } from 'vue'
import { useI18n } from 'vue-i18n'
import { color } from 'echarts/core'
import { echarts } from '@/plugins/echarts'
import type { WorkbenchActivityDay, WorkbenchChartItem } from '@/api/workbench'
import { useSettingStore } from '@/store/modules/setting'
import { getUserStatusColor, normalizeUserStatus, workbenchCount } from '../workbenchUtils'

// Canvas 不解析 CSS var()。每次重绘时读取当前主题，避免缓存上一主题的颜色。
function chartTokens() {
  const style = getComputedStyle(document.documentElement)
  return (name: string) => style.getPropertyValue(name).trim()
}
const alpha = (value: string, opacity: number) => color.modifyAlpha(value, opacity) || value

export function useConsoleCharts(
  activityData: Ref<WorkbenchActivityDay[]>,
  userStatusRaw: Ref<WorkbenchChartItem[]>,
  logUnavailable: Ref<boolean>
) {
  const { t, locale } = useI18n()
  const { isDark } = storeToRefs(useSettingStore())
  // ===== 用户状态语义规范化（KPI 启用率条 + 中空环形图 + 右侧明细共源）=====
  const userStatusNorm = computed(() => normalizeUserStatus(userStatusRaw.value))
  const pieEmpty = computed(() => userStatusNorm.value.slices.length === 0)

  const formatUserStatusLabel = (
    kind: 'enabled' | 'disabled' | 'other',
    rawName: string
  ): string => {
    if (kind === 'enabled') return t('pages.system.user.status.enabled')
    if (kind === 'disabled') return t('pages.system.user.status.disabled')
    return rawName
  }

  const userStatusBreakdown = computed(() =>
    userStatusNorm.value.breakdown.map((item) => ({
      ...item,
      label: formatUserStatusLabel(item.kind, item.rawName),
      color: getUserStatusColor(item.kind, isDark.value)
    }))
  )

  const trendRef = ref<HTMLElement>()
  const pieRef = ref<HTMLElement>()
  let trendChart: echarts.ECharts | null = null
  let pieChart: echarts.ECharts | null = null
  const activityEmpty = computed(
    () =>
      logUnavailable.value ||
      activityData.value.length === 0 ||
      !activityData.value.some(
        (d) => Number(d?.loginCount || 0) > 0 || Number(d?.operCount || 0) > 0
      )
  )

  const buildTooltip = (trigger: 'item' | 'axis', token: ReturnType<typeof chartTokens>) => ({
    trigger,
    backgroundColor: token('--el-bg-color-overlay'),
    borderColor: token('--el-border-color'),
    borderWidth: 1,
    padding: [8, 12],
    textStyle: { color: token('--art-gray-900'), fontSize: 12.5 },
    ...(trigger === 'axis'
      ? {
          axisPointer: {
            type: 'line',
            lineStyle: {
              color: alpha(token('--art-gray-600'), isDark.value ? 0.35 : 0.28),
              type: 'dashed'
            }
          }
        }
      : { formatter: '{b}: {c} ({d}%)' })
  })

  const renderTrend = () => {
    if (!trendRef.value || activityEmpty.value) return
    if (!trendChart) trendChart = echarts.init(trendRef.value)

    const token = chartTokens()
    const axisText = token(isDark.value ? '--art-gray-600' : '--art-gray-500')
    const axisLineColor = token('--art-card-border')
    const splitLine = token('--el-border-color-lighter')
    // 暗色文字令牌包含 color-mix，使用基础色计算折线及对应渐变的透明度。
    const base = token('--el-color-primary')
    const white = token('--el-color-white')
    const primary = isDark.value && base && white ? color.lerp(0.24, [base, white]) || base : base
    const emerald = token('--el-color-success')
    const operValues = activityData.value.map((d) => workbenchCount(d.operCount))
    const loginValues = activityData.value.map((d) => workbenchCount(d.loginCount))
    const activePoints = activityData.value.filter(
      (d) => Number(d.operCount || 0) > 0 || Number(d.loginCount || 0) > 0
    ).length
    const showPointDots = activePoints <= 2

    trendChart.setOption(
      {
        tooltip: buildTooltip('axis', token),
        grid: { left: 36, right: 16, top: 18, bottom: 26 },
        xAxis: {
          type: 'category',
          boundaryGap: false,
          data: activityData.value.map((d) => String(d.date || '').slice(5)),
          axisLine: { lineStyle: { color: axisLineColor } },
          axisTick: { show: false },
          axisLabel: { color: axisText, fontSize: 11.5, margin: 10 }
        },
        yAxis: {
          type: 'value',
          minInterval: 1,
          splitNumber: 4,
          axisLine: { show: false },
          axisTick: { show: false },
          splitLine: { lineStyle: { type: 'dashed', color: splitLine } },
          axisLabel: { color: axisText, fontSize: 11.5 }
        },
        series: [
          {
            name: t('pages.dashboard.console.seriesOper'),
            type: 'line',
            smooth: 0.35,
            showSymbol: showPointDots,
            symbol: 'circle',
            symbolSize: 6,
            lineStyle: { width: 2.2, color: primary },
            itemStyle: { color: primary },
            areaStyle: {
              color: {
                type: 'linear',
                x: 0,
                y: 0,
                x2: 0,
                y2: 1,
                colorStops: [
                  {
                    offset: 0,
                    color: alpha(primary, isDark.value ? 0.24 : 0.16)
                  },
                  {
                    offset: 1,
                    color: alpha(primary, 0.01)
                  }
                ]
              }
            },
            data: operValues
          },
          {
            name: t('pages.dashboard.console.seriesLogin'),
            type: 'line',
            smooth: 0.35,
            showSymbol: showPointDots,
            symbol: 'circle',
            symbolSize: 6,
            lineStyle: { width: 2, color: emerald },
            itemStyle: { color: emerald },
            areaStyle: {
              color: {
                type: 'linear',
                x: 0,
                y: 0,
                x2: 0,
                y2: 1,
                colorStops: [
                  {
                    offset: 0,
                    color: alpha(emerald, isDark.value ? 0.16 : 0.11)
                  },
                  {
                    offset: 1,
                    color: alpha(emerald, 0)
                  }
                ]
              }
            },
            data: loginValues
          }
        ]
      },
      true
    )
  }

  const renderPie = () => {
    if (!pieRef.value || pieEmpty.value) return
    if (!pieChart) pieChart = echarts.init(pieRef.value)

    const token = chartTokens()
    const borderColor = token('--default-box-color')
    const slices = userStatusNorm.value.slices
    const multi = slices.length > 1

    pieChart.setOption(
      {
        tooltip: buildTooltip('item', token),
        series: [
          {
            type: 'pie',
            radius: ['70%', '90%'],
            center: ['50%', '50%'],
            padAngle: multi ? 3 : 0,
            avoidLabelOverlap: false,
            label: { show: false },
            labelLine: { show: false },
            emphasis: { scale: true, scaleSize: 3 },
            itemStyle: {
              borderColor,
              borderWidth: multi ? 2 : 0,
              borderRadius: multi ? 5 : 0
            },
            data: slices.map((s) => ({
              name: formatUserStatusLabel(s.kind, s.rawName),
              value: s.value,
              itemStyle: { color: getUserStatusColor(s.kind, isDark.value) }
            }))
          }
        ]
      },
      true
    )
  }

  const resizeCharts = () => {
    trendChart?.resize()
    pieChart?.resize()
  }

  watch([isDark, locale], () => {
    if (!activityEmpty.value) renderTrend()
    if (!pieEmpty.value) renderPie()
  })

  function disposeCharts() {
    trendChart?.dispose()
    pieChart?.dispose()
    trendChart = null
    pieChart = null
  }
  return {
    trendRef,
    pieRef,
    userStatusNorm,
    userStatusBreakdown,
    activityEmpty,
    pieEmpty,
    renderTrend,
    renderPie,
    resizeCharts,
    disposeCharts
  }
}
