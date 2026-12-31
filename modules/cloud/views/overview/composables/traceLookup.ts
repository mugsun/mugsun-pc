import type { CloudObservabilityLink } from '@/api/cloud'
import { isSafeToolUrl } from '../../../utils'

interface TraceSource {
  metadata?: Record<string, string>
  lastError?: string | null
  error?: string | null
}

const validId = /^[a-z0-9][a-z0-9._-]{0,127}$/i
function fromText(value: string, direct: boolean) {
  const raw = value.trim()
  const match = raw.match(/\btrace[-_]?id\b["']?\s*[:=]\s*["']?([^"',;\s()[\]{}]+)/i)
  const id = match?.[1] ?? (direct || /^[\da-f]{16,32}$/i.test(raw) ? raw : '')
  return validId.test(id) ? id : ''
}

export function extractTraceId(source: TraceSource | string | null | undefined) {
  if (typeof source === 'string') return fromText(source, true)
  const meta = source?.metadata
  return (
    fromText(meta?.traceId ?? meta?.trace_id ?? '', true) ||
    fromText(source?.lastError ?? source?.error ?? '', false)
  )
}

export function traceToolUrl(tool: CloudObservabilityLink, id: string) {
  if (
    !tool.configured ||
    !validId.test(id) ||
    !isSafeToolUrl(tool.url) ||
    (!['skywalking', 'grafana', 'jaeger', 'zipkin'].includes(tool.id.toLowerCase()) &&
      tool.category !== 'tracing')
  )
    return ''
  const raw = tool.url.trim()
  if (
    raw.includes('\\') ||
    [...raw].some((char) => char.charCodeAt(0) < 32 || char.charCodeAt(0) === 127)
  )
    return ''
  try {
    const relative = raw.startsWith('/')
    const url = new URL(raw, 'https://localhost')
    if (url.username || url.password) return ''
    url.searchParams.set('traceId', id)
    const href = relative ? url.pathname + url.search + url.hash : url.href
    return isSafeToolUrl(href) ? href : ''
  } catch {
    return ''
  }
}
