import { JOURNEY_STEPS_MAX } from '../../journey-shape'

export function parseJourneySteps(raw: string): string[] {
  if (!raw || raw.length > 8192) return []
  try {
    const pages: unknown = JSON.parse(raw)
    if (
      !Array.isArray(pages) ||
      pages.length > JOURNEY_STEPS_MAX ||
      pages.some((p) => typeof p !== 'string' || !p.trim())
    )
      return []
    return pages
  } catch {
    return []
  }
}

/** stepCount is one-based for breadcrumbs, zero clears the path. */
export function rewindJourney(pages: readonly string[], stepCount: number) {
  return pages.slice(0, Math.max(0, Math.trunc(stepCount)))
}

export function setJourneyStart(page: string) {
  return page.trim() ? [page] : []
}

// Sessions which chose a different branch are not exits.
export function journeyDropOff(ended: number, reached: number) {
  if (!Number.isFinite(ended) || !Number.isFinite(reached) || reached <= 0 || ended < 0) return null
  const percent = ended >= reached ? 100 : (ended / reached) * 100
  const severity = percent >= 50 ? 'high' : percent >= 20 ? 'moderate' : 'low'
  const color = {
    high: 'var(--el-color-danger)',
    moderate: 'var(--el-color-warning)',
    low: 'var(--el-color-success)'
  }[severity]
  return { percent, severity, color }
}
