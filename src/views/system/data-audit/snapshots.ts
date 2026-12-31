import { formatPayload, rawText } from '../log/shared/payload'

const record = (value: unknown): value is Record<string, unknown> =>
  !!value && typeof value === 'object' && !Array.isArray(value)

function decode(value: unknown): unknown {
  if (typeof value !== 'string') return value
  try {
    return JSON.parse(value)
  } catch {
    return null
  }
}

export function parseChanges(raw: unknown) {
  const values = decode(raw)
  if (!Array.isArray(values)) return []
  return values.flatMap((entry: unknown) => {
    if (!record(entry) || typeof entry.label !== 'string' || !entry.label.trim()) return []
    return [{ label: entry.label, old: rawText(entry.old), new: rawText(entry.new) }]
  })
}

// 缺少一侧是正常的新增或删除。畸形快照保留原文，不参与结构比较。
export function snapshotText(value: unknown): string | null {
  const text = rawText(value)
  if (!text.trim()) return ''
  if (!text.trimStart().startsWith('{')) return null
  return formatPayload(text) ?? null
}
