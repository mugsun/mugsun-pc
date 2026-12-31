import type { TrackRetentionResult } from '@/api/track'
import { isFutureRetentionDay } from '../../shared/retentionDate'

export type RetentionRow = TrackRetentionResult['rows'][number]

export function retainedCount(row: RetentionRow, offset: number) {
  const count = Number(row.retained?.[offset] ?? 0)
  return Number.isFinite(count) ? Math.min(row.cohortSize, Math.max(count, 0)) : 0
}

export function cellPct(row: RetentionRow, offset: number) {
  return row.cohortSize > 0 ? (retainedCount(row, offset) / row.cohortSize) * 100 : 0
}

type Decay = { from: number; to: number; points: number }
type RetentionDay = { offset: number; total: number; retained: number; rate: number }

export function retentionSummary(rows: readonly RetentionRow[], days: number, today: string) {
  const byDay: (RetentionDay | null)[] = []
  let last: RetentionDay | null = null
  let biggestDecay: Decay | null = null
  for (let offset = 0; offset < days; offset++) {
    let total = 0
    let retained = 0
    let previous = 0
    for (const row of rows) {
      if (row.cohortSize <= 0 || isFutureRetentionDay(row.cohortDate, offset, today)) continue
      total += row.cohortSize
      retained += retainedCount(row, offset)
      // Compare adjacent days on the same eligible cohorts, even when later days have fewer users.
      if (offset > 0) previous += retainedCount(row, offset - 1)
    }
    if (!total) {
      byDay.push(null)
      continue
    }
    last = { offset, total, retained, rate: (retained / total) * 100 }
    byDay.push(last)
    const points = ((previous - retained) / total) * 100
    if (points > (biggestDecay?.points ?? 0)) {
      biggestDecay = { from: offset - 1, to: offset, points }
    }
  }
  return { day1: byDay[1] ?? null, day7: byDay[7] ?? null, last, biggestDecay }
}
