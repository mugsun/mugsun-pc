import type { TrackFunnelResult } from '@/api/track'

export type FunnelResultStep = TrackFunnelResult['steps'][number]

export function funnelMetrics(steps: readonly FunnelResultStep[]) {
  const base = steps[0]?.count ?? 0
  let previousDrop: number | null = null
  const rows = steps.map(({ eventName, count }, index) => {
    const previous = steps[index - 1]?.count ?? 0
    const dropped = Math.max(0, previous - count)
    // A zero denominator means no transition could be measured.
    const dropRate = previous > 0 ? (dropped / previous) * 100 : null
    const stepRate = previous > 0 ? Math.min(100, (count / previous) * 100) : null
    const totalRate = base > 0 ? Math.min(100, (count / base) * 100) : 0
    const dropDelta = dropRate !== null && previousDrop !== null ? dropRate - previousDrop : null
    previousDrop = dropRate
    return { index, eventName, count, dropped, stepRate, totalRate, dropRate, dropDelta }
  })
  let biggestDropIndex: number | null = null
  let highest = 0
  for (const { index, dropRate } of rows) {
    if (dropRate !== null && dropRate > highest) {
      highest = dropRate
      biggestDropIndex = index
    }
  }
  return { rows, biggestDropIndex }
}
