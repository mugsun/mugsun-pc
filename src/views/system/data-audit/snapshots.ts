import { formatPayload, rawText } from '../log/shared/payload'

const record = (value: unknown): value is Record<string, unknown> =>
  !!value && typeof value === 'object' && !Array.isArray(value)

export function formatBigIntSafeJson(value: unknown): string {
  const text = rawText(value)
  // 共享格式化器只用 JSON.parse 校验语法，输出直接取自原始数字字面量。
  return formatPayload(text) ?? text
}

function decode(value: unknown): unknown {
  if (typeof value !== 'string') return value
  try {
    // 变更明细需要解码为对象。跳过字符串、浮点数及指数，直接保留长整数原文。
    const safe = value.replace(/"(?:[^"\\]|\\.)*"|-?\d+(?:\.\d+)?(?:[eE][+-]?\d+)?/g, (part) =>
      /^-?\d{16,}$/.test(part) ? JSON.stringify(part) : part
    )
    return JSON.parse(safe)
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

export function hasUnchangedSnapshots(before: unknown, after: unknown, changed: number) {
  if (changed) return false
  const left = snapshotText(before)
  const right = snapshotText(after)
  return left !== null && right !== null && Boolean(left || right)
}

export interface DiffEntry {
  key: string
  before?: string
  after?: string
  changed: boolean
}

// 在已校验、缩进统一的 JSON 中扫描第一层字段。保留值的 JSON 表示，
// 从而区分缺失、null、字符串和数字，筛选后也能重建原类型的快照。
function fields(snapshot: string) {
  const values = new Map<string, string>()
  if (!snapshot || snapshot === '{}') return values
  const tokens = snapshot.matchAll(/"(?:[^"\\]|\\.)*"|[{}[\],:]/g)
  let depth = 0
  let key: string | undefined
  let start = 0
  for (const match of tokens) {
    const token = match[0]
    const index = match.index!
    if (depth === 1) {
      if (key === undefined && token.startsWith('"')) key = JSON.parse(token)
      else if (token === ':') start = index + 1
      else if ((token === ',' || token === '}') && key !== undefined) {
        values.set(key, snapshot.slice(start, index).trim())
        key = undefined
      }
    }
    if (token === '{' || token === '[') depth++
    else if (token === '}' || token === ']') depth--
  }
  return values
}

export function buildDiffEntries(
  before: unknown,
  after: unknown,
  changedOnly = false
): DiffEntry[] {
  const left = snapshotText(before)
  const right = snapshotText(after)
  if (left === null || right === null) return []
  const oldValues = fields(left)
  const newValues = fields(right)
  const keys = new Set([...oldValues.keys(), ...newValues.keys()])
  const entries: DiffEntry[] = []
  for (const key of keys) {
    const previous = oldValues.get(key)
    const next = newValues.get(key)
    const changed = previous !== next
    if (changed || !changedOnly) entries.push({ key, before: previous, after: next, changed })
  }
  return entries
}

export function filteredSnapshot(entries: DiffEntry[], side: 'before' | 'after'): string {
  const pairs = entries
    .filter((entry) => entry.changed && entry[side] !== undefined)
    .map((entry) => JSON.stringify(entry.key) + ':' + entry[side])
  return pairs.length ? formatBigIntSafeJson('{' + pairs.join(',') + '}') : ''
}
