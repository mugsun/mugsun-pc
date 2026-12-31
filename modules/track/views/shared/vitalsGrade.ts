import type { TrackVital } from '@/api/track'

export const VITAL_LIMITS = {
  LCP: [2500, 4000],
  INP: [200, 500],
  CLS: [0.1, 0.25],
  FCP: [1800, 3000],
  TTFB: [800, 1800]
} as const

export type VitalMetric = keyof typeof VITAL_LIMITS
export type VitalGrade = 'good' | 'needsImprovement' | 'poor' | 'unknown'
export const VITAL_METRICS = Object.keys(VITAL_LIMITS) as VitalMetric[]

const tags = {
  good: 'success',
  needsImprovement: 'warning',
  poor: 'danger',
  unknown: 'info'
} as const

// The pure classifier accepts dimensionless CLS. Only the API adapter below scales it.
export function gradeVital(metric: VitalMetric, value: number | null | undefined) {
  const [good, upper] = VITAL_LIMITS[metric]
  const valid = typeof value === 'number' && Number.isFinite(value) && value >= 0
  const grade: VitalGrade = !valid
    ? 'unknown'
    : value <= good
      ? 'good'
      : value <= upper
        ? 'needsImprovement'
        : 'poor'
  const tagType = tags[grade]
  const unit = metric === 'CLS' ? '' : ' ms'
  return {
    metric,
    grade,
    tagType,
    color: `var(--el-color-${tagType})`,
    threshold: `≤ ${good}${unit} · > ${good} – ${upper}${unit} · > ${upper}${unit}`,
    goodLimit: `${good}${unit}`,
    upperLimit: `${upper}${unit}`,
    formatted: !valid ? '—' : metric === 'CLS' ? value.toFixed(3) : `${Math.round(value)} ms`,
    progress: valid ? Math.min(100, (value / upper) * 100) : 0,
    tipKey: `c5TrackDeep.vitals.tips.${valid ? metric.toLowerCase() : 'unknown'}`
  }
}

export function gradeVitalSample(
  metric: VitalMetric,
  row?: TrackVital,
  field: 'avg' | 'p50' | 'p75' | 'p95' = 'p75'
) {
  const value = row && Number.isFinite(row.count) && row.count > 0 ? row[field] : undefined
  if (value == null || !Number.isFinite(value) || value < 0) return gradeVital(metric, undefined)
  return gradeVital(metric, metric === 'CLS' ? value / 1000 : value)
}

export function summarizeVitalsGrades(samples: readonly { grade: VitalGrade }[]) {
  const counts = { good: 0, needsImprovement: 0, poor: 0, unknown: 0 }
  for (const sample of samples) counts[sample.grade]++
  const grade: VitalGrade = counts.poor
    ? 'poor'
    : counts.needsImprovement
      ? 'needsImprovement'
      : counts.good
        ? 'good'
        : 'unknown'
  return { ...counts, grade, tagType: tags[grade], measured: samples.length - counts.unknown }
}

// Compare contiguous, equal length slices. Exclude the live bucket, which is incomplete.
export function compareActivity(points: readonly { eventCount: number }[]) {
  const size = Math.floor((points.length - 1) / 2)
  if (size < 1) return null
  const closed = points.slice(-2 * size - 1, -1)
  if (closed.some((p) => !Number.isSafeInteger(p.eventCount) || p.eventCount < 0)) return null
  const total = (start: number) =>
    closed.slice(start, start + size).reduce((sum, p) => sum + p.eventCount, 0)
  const previous = total(0)
  const current = total(size)
  if (!Number.isSafeInteger(previous) || !Number.isSafeInteger(current)) return null
  const delta = previous > 0 ? ((current - previous) / previous) * 100 : null
  return { current, previous, size, delta }
}
