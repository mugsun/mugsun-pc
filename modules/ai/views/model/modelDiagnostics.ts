export function formatPrice(value: unknown): string {
  const n = numeric(value)
  return n === undefined || n < 0 ? '—' : String(n)
}

function numeric(value: unknown): number | undefined {
  if (typeof value !== 'number' && (typeof value !== 'string' || !value.trim())) return
  const n = Number(value)
  return Number.isFinite(n) ? n : undefined
}

/** Accept both decimal and binary token windows, without rounding up partial windows. */
export function formatContextWindow(value: unknown): string {
  if (
    typeof value === 'string' &&
    /^\d+(?:\.\d+)?[km]$/i.test(value.trim()) &&
    parseFloat(value) > 0
  )
    return value.trim().toUpperCase()
  const n = numeric(value)
  if (!n || n < 0 || !Number.isSafeInteger(n)) return '—'
  for (const [unit, suffix] of [
    [1048576, 'M'],
    [1000000, 'M'],
    [1000, 'K'],
    [1024, 'K']
  ] as const) {
    if (n % unit === 0) return n / unit + suffix
  }
  return String(n)
}

const aliases = {
  vision: ['vision', 'imageinput', 'multimodal'],
  tools: ['tools', 'tool', 'toolcall', 'toolcalling', 'functioncalling', 'functioncall'],
  reasoning: ['reasoning', 'thinking'],
  structured: [
    'structured',
    'structuredoutput',
    'structuredoutputs',
    'json',
    'jsonmode',
    'jsonschema'
  ],
  streaming: ['streaming', 'stream']
} as const
export type Capability = keyof typeof aliases
const enabled = (v: unknown) => v === true || v === 1 || v === '1' || v === 'true'
const normalize = (name: string) =>
  name
    .toLowerCase()
    .replace(/[-_\s]/g, '')
    .replace(/^supports?/, '')
    .replace(/flag$/, '')

export function parseCapabilities(row: Record<string, unknown>): Capability[] {
  const names = new Set<string>()
  function collect(raw: unknown) {
    if (typeof raw === 'string') {
      if (/^\s*[[{]/.test(raw)) {
        try {
          collect(JSON.parse(raw))
        } catch {
          /* Ignore malformed optional metadata. */
        }
      } else {
        for (const name of raw.split(/[,;|\s]+/)) names.add(normalize(name))
      }
    } else if (Array.isArray(raw)) {
      for (const name of raw) if (typeof name === 'string') names.add(normalize(name))
    } else if (raw && typeof raw === 'object') {
      for (const [name, flag] of Object.entries(raw)) if (enabled(flag)) names.add(normalize(name))
    }
  }
  collect(row)
  collect(row.capabilities)
  collect(row.capabilitiesJson)
  collect(row.features)
  return (Object.keys(aliases) as Capability[]).filter((key) =>
    aliases[key].some((name) => names.has(name))
  )
}

export function latencyLevel(ms: number): 'fast' | 'normal' | 'slow' | 'critical' {
  if (ms < 500) return 'fast'
  if (ms < 1500) return 'normal'
  if (ms < 3000) return 'slow'
  return 'critical'
}

const fields = (value: unknown): Record<string, unknown> =>
  value && typeof value === 'object' ? (value as Record<string, unknown>) : {}

function statusCode(value: unknown) {
  const data = fields(value)
  const response = fields(data.response)
  for (const candidate of [
    response.status,
    data.httpStatus,
    data.httpCode,
    data.statusCode,
    data.status,
    data.code,
    value
  ]) {
    const n = numeric(candidate)
    if (n && n >= 400 && n < 600 && Number.isInteger(n)) return n
  }
}

function messageOf(value: unknown) {
  const error = fields(value)
  return [
    value,
    error.name,
    error.code,
    error.message,
    error.errorMsg,
    error.msg,
    error.error,
    error.errorMessage,
    error.failReason,
    error.reason,
    error.detail
  ]
    .filter((item) => typeof item === 'string')
    .join(' ')
}

export function classifyProbeError(error: unknown) {
  const message = messageOf(error)
  const code = statusCode(error) ?? Number(message.match(/\b([45]\d\d)\b/)?.[1])
  if (code === 401 || code === 403) return 'auth'
  if (code === 429) return 'rate_limit'
  if (code === 408 || code === 504 || /abort|timed?\s*out|timeout|ETIMEDOUT|超时/i.test(message))
    return 'timeout'
  if (code >= 400 && code < 500) return 'http_client'
  if (code >= 500 && code < 600) return 'http_server'
  if (
    /network|ECONN|ENOTFOUND|EAI_AGAIN|failed to fetch|fetch failed|connection|socket|DNS|连接失败|网络/i.test(
      message
    )
  )
    return 'network'
  return 'unknown'
}

export function diagnoseProbe(result: unknown, elapsedMs: number, rejected = false) {
  const check = fields(result)
  const reported = numeric(
    check.latencyMs ??
      check.durationMs ??
      check.elapsedMs ??
      check.costMs ??
      check.responseTimeMs ??
      check.latency
  )
  const ms = Math.max(0, Math.round(reported !== undefined && reported >= 0 ? reported : elapsedMs))
  const kind = classifyProbeError(result)
  const ok =
    typeof result === 'boolean'
      ? result
      : (check.success ?? check.ok ?? check.passed ?? check.activateFlag)
  const failed =
    rejected ||
    statusCode(result) !== undefined ||
    (ok === undefined
      ? !!(check.error || check.errorMessage || check.errorMsg) || kind !== 'unknown'
      : !enabled(ok))
  return { ms, level: latencyLevel(ms), error: failed ? kind : null }
}

export type ProbeDiagnostic = ReturnType<typeof diagnoseProbe>

/** Observe the same request as useAiCheck, preserving its response, exceptions and permission flow. */
export function withDiagnostics<Args extends unknown[], R>(
  probe: (...args: Args) => Promise<R>,
  publish: (data: ProbeDiagnostic) => void
) {
  return async (...args: Args): Promise<R> => {
    const start = performance.now()
    try {
      const result = await probe(...args)
      publish(diagnoseProbe(result, performance.now() - start))
      return result
    } catch (error) {
      publish(diagnoseProbe(error, performance.now() - start, true))
      throw error
    }
  }
}
