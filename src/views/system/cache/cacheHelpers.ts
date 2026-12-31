interface TtlLabels {
  never: string
  expired: string
  day?: string
  hour?: string
  minute?: string
  second?: string
}

export function formatHumanTtl(ttl: number | string | null | undefined, labels: TtlLabels) {
  if (ttl == null || (typeof ttl === 'string' && !ttl.trim())) return '—'
  const seconds = Number(ttl)
  if (seconds === -1) return labels.never
  if (seconds === -2 || seconds === 0) return labels.expired
  if (!Number.isFinite(seconds) || seconds < 0) return '—'
  const days = Math.floor(seconds / 86400)
  const hours = Math.floor((seconds % 86400) / 3600)
  const minutes = Math.floor((seconds % 3600) / 60)
  const rest = Math.floor(seconds % 60)
  return (
    [
      days && days + (labels.day ?? 'd'),
      hours && hours + (labels.hour ?? 'h'),
      minutes && minutes + (labels.minute ?? 'm'),
      !days && rest && rest + (labels.second ?? 's')
    ]
      .filter(Boolean)
      .join(' ') || '<1' + (labels.second ?? 's')
  )
}

function valueText(value: unknown): string {
  if (value == null) return ''
  if (typeof value === 'string') return value
  try {
    return JSON.stringify(value) ?? ''
  } catch {
    return String(value)
  }
}

export function prepareCacheValuePreview(rawValue: unknown, limitBytes = 102400) {
  const full = valueText(rawValue)
  const previewLimit = Math.min(limitBytes, 4096)
  let bytes = 0
  let end = 0
  // 按码点计数，避免给超长文本再分配等大的编码缓冲区，也不会截断代理对。
  for (let i = 0; i < full.length;) {
    const point = full.codePointAt(i)!
    bytes += point <= 0x7f ? 1 : point <= 0x7ff ? 2 : point <= 0xffff ? 3 : 4
    i += point > 0xffff ? 2 : 1
    if (bytes <= previewLimit) end = i
  }
  const truncated = bytes > limitBytes
  const size =
    bytes < 1024
      ? `${bytes} B`
      : bytes < 1048576
        ? `${(bytes / 1024).toFixed(1)} KB`
        : `${(bytes / 1048576).toFixed(1)} MB`
  return { bytes, size, full, truncated, preview: truncated ? full.slice(0, end) : full }
}

export function filterCacheKeys(keys: readonly string[], keyword: string) {
  const query = keyword.trim().toLowerCase()
  return query ? keys.filter((key) => key.toLowerCase().includes(query)) : keys
}
