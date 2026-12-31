import type { EChartsOption } from '@/plugins/echarts'

export interface ChartCfg {
  title: string
  dataset: string
  chartType: string
}

export interface ReportRow {
  id?: string | number
  remark?: string
  reportName: string
  charts?: string
  reportKey?: string
  chartType?: string
}
export interface ChartPoint {
  name: string
  value: number | string
}
export interface PreviewChart extends ChartCfg {
  status: 'idle' | 'loading' | 'ready' | 'empty' | 'error'
  data: ChartPoint[]
  errorKey: string
  updatedAt?: number
  duration?: number
}

export const validChart = (item: unknown): item is ChartCfg => {
  const cfg = item as Partial<ChartCfg> | null
  return (
    typeof cfg?.title === 'string' &&
    typeof cfg.dataset === 'string' &&
    !!cfg.dataset.trim() &&
    ['bar', 'line', 'pie'].includes(cfg.chartType ?? '')
  )
}

export const parseCharts = (row: ReportRow): ChartCfg[] | null => {
  try {
    // 仅缺少多图配置的旧报表可回退到单图。损坏的配置不能静默降级或被覆盖。
    const parsed: unknown = row.charts
      ? JSON.parse(row.charts)
      : [{ title: row.reportName, dataset: row.reportKey, chartType: row.chartType || 'bar' }]
    return Array.isArray(parsed) && parsed.length && parsed.every(validChart) ? parsed : null
  } catch {
    return null
  }
}

export const validPoint = (point: unknown): point is ChartPoint => {
  const item = point as Partial<ChartPoint> | null
  return (
    typeof item?.name === 'string' &&
    (typeof item.value === 'number' || (typeof item.value === 'string' && !!item.value.trim())) &&
    Number.isFinite(Number(item.value))
  )
}

export const buildOption = (type: string, data: ChartPoint[], textColor: string): EChartsOption => {
  const items = data.map((d) => ({ name: d.name, value: Number(d.value) }))
  if (type === 'pie') {
    return {
      tooltip: { renderMode: 'richText', trigger: 'item', formatter: '{b}: {c} ({d}%)' },
      legend: { bottom: 0, textStyle: { color: textColor } },
      series: [{ type: 'pie', radius: '60%', data: items }]
    }
  }
  return {
    tooltip: { renderMode: 'richText', trigger: 'axis' },
    grid: { left: 40, right: 20, top: 30, bottom: 40 },
    xAxis: { type: 'category', data: items.map((i) => i.name), axisLabel: { color: textColor } },
    yAxis: { type: 'value', minInterval: 1, axisLabel: { color: textColor } },
    series: [{ type: type === 'line' ? 'line' : 'bar', data: items.map((i) => i.value) }]
  }
}
