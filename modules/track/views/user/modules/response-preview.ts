export const PREVIEW_BYTES = 64 * 1024

/** UTF-8 byte cap applies to rendered text and clipboard, including pretty-print whitespace. */
export function responsePreview(input: unknown, limit = PREVIEW_BYTES) {
  const encoder = new TextEncoder()
  const capacity = Number.isFinite(limit)
    ? Math.max(0, Math.min(PREVIEW_BYTES, Math.floor(limit)))
    : PREVIEW_BYTES
  const bytes = new Uint8Array(capacity)
  let length = 0
  let truncated = false

  function append(text: string) {
    const { read, written } = encoder.encodeInto(text, bytes.subarray(length))
    length += written
    if (read < text.length) truncated = true
  }

  // String bodies may already contain raw JSON. Do not parse a large payload for display.
  if (typeof input === 'string') {
    if (input.length > capacity || encoder.encode(input).length > capacity) {
      append(input)
    } else {
      try {
        input = JSON.parse(input)
      } catch {
        return { text: input as string, truncated: false }
      }
    }
  }

  function quote(value: string) {
    // Slicing first keeps the cost of escaping a single huge string bounded as well.
    const remaining = capacity - length
    append(JSON.stringify(value.slice(0, remaining)))
  }

  const parents = new WeakSet<object>()
  function visit(value: unknown, depth: number) {
    if (truncated) return
    if (typeof value === 'string') return quote(value)
    if (value === null || typeof value !== 'object') {
      append(
        typeof value === 'number' || typeof value === 'boolean' ? JSON.stringify(value) : 'null'
      )
      return
    }
    if (parents.has(value) || depth >= 64) {
      truncated = true
      return
    }
    parents.add(value)
    const array = Array.isArray(value)
    const indent = '  '.repeat(depth)
    append(array ? '[' : '{')
    let first = true
    const separator = () => {
      append((first ? '' : ',') + '\n' + indent + '  ')
      first = false
    }
    if (array) {
      // Avoid enumerating all indices when a large list exceeds the budget.
      for (let i = 0; i < value.length && !truncated; i++) {
        separator()
        visit(value[i], depth + 1)
      }
    } else {
      for (const key in value) {
        if (truncated) break
        if (!Object.prototype.hasOwnProperty.call(value, key)) continue
        separator()
        if (!truncated) quote(key)
        if (!truncated) append(': ')
        if (!truncated) visit((value as Record<string, unknown>)[key], depth + 1)
      }
    }
    parents.delete(value)
    if (!truncated) append((first ? '' : '\n' + indent) + (array ? ']' : '}'))
  }

  if (!truncated) visit(input, 0)
  return { text: new TextDecoder().decode(bytes.subarray(0, length)), truncated }
}
