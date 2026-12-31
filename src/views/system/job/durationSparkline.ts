export type JobLog = ApiEntity<'InstanceInfoDTO'>

export interface DurationSparkline {
  points: string
  count: number
  min: number
  avg: number
  max: number
  latest: number
}

export const chartWidth = 480
export const chartHeight = 80

/** 输入按触发时间从早到晚排列。未完成、缺失和负耗时不参与统计，零毫秒有效。 */
export function durationSparkline(
  durations: readonly number[],
  width = chartWidth,
  height = chartHeight
): DurationSparkline | null {
  const values = durations.filter((n) => Number.isFinite(n) && n >= 0)
  const count = values.length
  if (!count) return null
  let min = values[0]
  let max = min
  let avg = 0
  values.forEach((value, i) => {
    min = Math.min(min, value)
    max = Math.max(max, value)
    avg += (value - avg) / (i + 1)
  })
  const w = Number.isFinite(width) && width > 0 ? width : chartWidth
  const h = Number.isFinite(height) && height > 0 ? height : chartHeight
  const points = values.map((value, i) => {
    const x = count === 1 ? w / 2 : (i / (count - 1)) * w
    const y = min === max ? h / 2 : ((max - value) / (max - min)) * h
    return Number(x.toFixed(2)) + ',' + Number(y.toFixed(2))
  })
  return { points: points.join(' '), count, min, avg, max, latest: values[count - 1] }
}

export function elapsedMs(log: JobLog): number | undefined {
  const { actualTriggerTime: start, finishedTime: end } = log
  if (start == null || end == null || start <= 0 || end < start || !Number.isFinite(end - start))
    return undefined
  return end - start
}
