export const PREVIEW_LIMIT = 12000
export const FORMAT_LIMIT = 100000

export function rawText(value: unknown): string {
  if (typeof value === 'string') return value
  if (value == null) return ''
  try {
    return JSON.stringify(value) ?? ''
  } catch {
    return ''
  }
}

// 仅验证语法，不使用解析后的数值。缩进时原样保留数字、转义字符和重复键。
export function formatPayload(raw: string): string | undefined {
  if (!raw || raw.length > FORMAT_LIMIT) return
  try {
    JSON.parse(raw)
  } catch {
    return
  }
  let depth = 0
  let result = ''
  let previous = ''
  const newline = () => '\n' + '  '.repeat(depth)
  for (const [token] of raw.matchAll(/"(?:[^"\\]|\\.)*"|[{}[\],:]|[^\s{}[\],:"]+/g)) {
    const opens = previous === '{' || previous === '['
    if (token === '}' || token === ']') {
      depth--
      if (!opens) result += newline()
    } else if (opens || previous === ',') {
      result += newline()
    }
    if (token === '{' || token === '[') depth++
    result += token === ':' ? ': ' : token
    if (depth > 64 || result.length > FORMAT_LIMIT * 4) return
    previous = token
  }
  return result
}
