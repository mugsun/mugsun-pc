import type { useChart } from '@/hooks/core/useChart'
import { graphic, type EChartsOption } from '@/plugins/echarts'
import { getCssVar, hexToRgba } from '@/utils/ui'
import type { trendData } from './metrics'

const trendTokens = ['primary', 'success', 'warning', 'danger']

export function buildTrendOption(
  { axis, series }: ReturnType<typeof trendData>,
  chart: ReturnType<typeof useChart>
): EChartsOption {
  const {
    getAxisLineStyle,
    getAxisLabelStyle,
    getAxisTickStyle,
    getSplitLineStyle,
    getTooltipStyle,
    getLegendStyle,
    getGridWithLegend
  } = chart
  return {
    animation: true,
    animationDuration: 220,
    animationDurationUpdate: 200,
    grid: getGridWithLegend(true, 'bottom', { top: 15, right: 15, left: 0 }),
    tooltip: getTooltipStyle(),
    legend: getLegendStyle('bottom'),
    xAxis: {
      type: 'category',
      boundaryGap: false,
      data: axis,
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
    series: series.map((item, idx) => {
      const color = getCssVar('--el-color-' + trendTokens[idx % trendTokens.length]).trim()
      return {
        name: item.name,
        type: 'line' as const,
        data: item.data,
        color,
        smooth: true,
        symbol: axis.length <= 1 ? 'circle' : 'none',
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
  }
}
