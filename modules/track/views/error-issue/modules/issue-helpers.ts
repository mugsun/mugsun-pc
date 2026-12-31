import type { TrackErrorDetailRow } from '@/api/track'
import type { ErrorIssueDetail } from '../../../error-issue'
import { errorIssueSummary } from '../../../error-issue'

type Attributes = Record<string, unknown>

function fields(value: unknown): Attributes {
  return value && typeof value === 'object' && !Array.isArray(value) ? (value as Attributes) : {}
}

function parseProps(raw: string | null): Attributes {
  try {
    return raw ? fields(JSON.parse(raw)) : {}
  } catch {
    return {}
  }
}

function label(value: unknown): string {
  const name = typeof value === 'string' ? value : fields(value).name
  return typeof name === 'string' ? name.trim().slice(0, 96) : ''
}

export function issueEnvironment(row: TrackErrorDetailRow) {
  const props = parseProps(row.props)
  const env = fields(props.environment ?? props.env ?? props.device)
  const event = fields(row)
  return {
    browser:
      label(event.browser) ||
      label(props.browser ?? props.browserName ?? props.browser_name) ||
      label(env.browser ?? env.browserName),
    os:
      label(event.os) ||
      label(props.os ?? props.osName ?? props.os_name) ||
      label(env.os ?? env.osName),
    release: label(row.release) || label(props.release ?? env.release)
  }
}

export const dimensions = ['browser', 'os', 'release'] as const

/** Denominator is the current event page, including events with no environment data. */
export function environmentDistribution(events: readonly TrackErrorDetailRow[]) {
  const samples = events.map(issueEnvironment)
  return dimensions.map((dimension) => {
    const counts = new Map<string, number>()
    for (const sample of samples) {
      const name = sample[dimension]
      counts.set(name, (counts.get(name) ?? 0) + 1)
    }
    const rows = Array.from(counts, ([name, count]) => ({
      name,
      count,
      percent: Math.round((count * 100) / samples.length)
    })).sort((a, b) => b.count - a.count || a.name.localeCompare(b.name))
    return { dimension, rows }
  })
}

// Remove the entire query/fragment, including unrecognised or encoded parameter names.
// Header values may contain spaces, quotes and multiple cookies. Never stop at the first space.
const secretField =
  /(?:authorization|cookie|bearer\b|(?:(?:access|refresh|id|api|auth|csrf|xsrf)?[-_]?token|pass(?:word|wd)?|secret|api[-_]?key|x[-_]?(?:auth|key)|session(?:id)?|credentials?|signature|auth|pwd|access[-_]?key)["']?\s*[:=])/i

export function redactReportText(value: string): string {
  const text = value
    .slice(0, 2048)
    .replace(/[\p{Cc}\p{Zl}\p{Zp}]/gu, ' ')
    .trim()
  const sensitive = text.search(secretField)
  const safe = sensitive < 0 ? text : text.slice(0, sensitive) + '[…]'
  return safe
    .replace(/(\/\/)[^\s/?#]*@/g, '$1[…]@')
    .replace(/(?:[?#]|%3f|%23).*/i, '[…]')
    .replace(/[^\s@]+@[^\s@]+/g, '[…]')
    .slice(0, 512)
    .replaceAll('<', '‹')
    .replaceAll('>', '›')
}

export function issueFingerprint(detail: ErrorIssueDetail) {
  return {
    fingerprint: detail.fingerprint,
    summary: errorIssueSummary(detail),
    release: [...new Set([detail.firstRelease, detail.lastRelease].filter(Boolean))].join(' → '),
    page: [detail.latestUrlPath, detail.latestRoutePath].filter(Boolean).join(' · ')
  }
}

export interface ReportField {
  label: string
  value: string
}

/** Only approved summary fields enter the export. Keep untrusted text inside Markdown code blocks. */
export function buildIssueReport(title: string, fields: readonly ReportField[]): string {
  return [
    `## ${redactReportText(title)}`,
    ...fields.map(
      ({ label, value }) =>
        `**${redactReportText(label)}**\n\n    ${redactReportText(value) || '-'}`
    )
  ].join('\n\n')
}
