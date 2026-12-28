/**
 * 前端生成的链路编号（32 位十六进制，与后端 IdUtil.fastSimpleUUID 同格式）。
 *
 * 请求时放进 X-Trace-Id 头：后端 TraceIdFilter 收到合法值（非空、≤64 字符）会沿用它，
 * 写进日志 MDC 并回写响应头。所以页面上显示的「错误编号」能直接对上后端日志；
 * 网络不通、没有响应时也有编号可报。
 *
 * 用 crypto.getRandomValues 而不是 randomUUID：后者只在安全上下文（HTTPS / localhost）可用，
 * 内网 HTTP 部署会拿不到。
 */
export const TRACE_HEADER = 'X-Trace-Id'

export function newTraceId(): string {
  const bytes = new Uint8Array(16)
  globalThis.crypto.getRandomValues(bytes)
  return Array.from(bytes, (b) => b.toString(16).padStart(2, '0')).join('')
}

/**
 * 大小写不敏感读取单个 header 值（兼容 AxiosHeaders 实例与普通对象）。
 */
function readHeaderCaseInsensitive(headers: unknown, name: string): string | undefined {
  if (!headers || typeof headers !== 'object') return undefined
  const maybeGetter = headers as { get?: (key: string) => unknown }
  if (typeof maybeGetter.get === 'function') {
    const value = maybeGetter.get(name)
    return typeof value === 'string' && value.trim() ? value.trim() : undefined
  }
  const target = name.toLowerCase()
  const record = headers as Record<string, unknown>
  for (const key of Object.keys(record)) {
    if (key.toLowerCase() === target) {
      const value = record[key]
      if (typeof value === 'string' && value.trim()) return value.trim()
    }
  }
  return undefined
}

/**
 * 从响应头或请求头中提取链路编号（响应头 x-trace-id 优先，回退请求头 X-Trace-Id）。
 */
export function extractTraceId(
  responseHeaders?: unknown,
  requestHeaders?: unknown
): string | undefined {
  return (
    readHeaderCaseInsensitive(responseHeaders, TRACE_HEADER) ||
    readHeaderCaseInsensitive(requestHeaders, TRACE_HEADER)
  )
}
