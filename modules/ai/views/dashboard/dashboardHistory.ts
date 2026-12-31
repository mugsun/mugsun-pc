/** Snapshots are serialized DSL, so later edits cannot mutate either stack. */
export interface DashboardHistory {
  readonly past: readonly string[]
  readonly present: string
  readonly future: readonly string[]
  readonly limit: number
}

function freezeHistory(state: DashboardHistory): DashboardHistory {
  Object.freeze(state.past)
  Object.freeze(state.future)
  return Object.freeze(state)
}

export function createHistory(initial: string, limit = 50): DashboardHistory {
  return freezeHistory({
    past: [],
    present: initial,
    future: [],
    limit: Number.isSafeInteger(limit) && limit > 0 ? limit : 50
  })
}

export const canUndo = (history: DashboardHistory) => history.past.length > 0
export const canRedo = (history: DashboardHistory) => history.future.length > 0

export function push(history: DashboardHistory, next: string): DashboardHistory {
  if (next === history.present) return history
  return freezeHistory({
    ...history,
    past: [...history.past, history.present].slice(-history.limit),
    present: next,
    future: []
  })
}

export function undo(history: DashboardHistory): DashboardHistory {
  if (!canUndo(history)) return history
  return freezeHistory({
    ...history,
    past: history.past.slice(0, -1),
    present: history.past[history.past.length - 1],
    future: [history.present, ...history.future]
  })
}

export function redo(history: DashboardHistory): DashboardHistory {
  if (!canRedo(history)) return history
  return freezeHistory({
    ...history,
    past: [...history.past, history.present],
    present: history.future[0],
    future: history.future.slice(1)
  })
}

export const GRID_COLUMNS = 24
export const GRID_ROWS = 1000
export const viewportWidths = { desktop: 1440, tablet: 768, mobile: 390 } as const
export type Viewport = keyof typeof viewportWidths

export interface LayoutItem {
  id: string
  type: string
  title: string
  x: number
  y: number
  w: number
  h: number
}

type Reason =
  | 'syntax'
  | 'root'
  | 'list'
  | 'item'
  | 'id'
  | 'duplicate'
  | 'type'
  | 'title'
  | 'coordinate'
  | 'size'
  | 'bounds'
  | 'unsafeKey'
  | 'depth'
  | 'ambiguous'
  | 'number'

export interface SchemaError {
  path: string
  reason: Reason
}

type SchemaResult =
  | { ok: true; schema: Record<string, unknown>; items: LayoutItem[]; errors: [] }
  | { ok: false; errors: SchemaError[] }

const forbiddenKeys = new Set(['__proto__', 'constructor', 'prototype'])
const isRecord = (value: unknown): value is Record<string, unknown> =>
  typeof value === 'object' && value !== null && !Array.isArray(value)

// Inspect nested options too, including objects inside arrays. Never merge untrusted objects.
function inspect(value: unknown, path: string, errors: SchemaError[], depth = 0) {
  if (depth > 64) {
    errors.push({ path, reason: 'depth' })
    return
  }
  if (typeof value === 'number' && !Number.isFinite(value)) errors.push({ path, reason: 'number' })
  if (!value || typeof value !== 'object') return
  for (const [key, child] of Object.entries(value)) {
    const field = Array.isArray(value) ? `${path}[${key}]` : `${path}.${key}`
    if (forbiddenKeys.has(key)) errors.push({ path: field, reason: 'unsafeKey' })
    else inspect(child, field, errors, depth + 1)
  }
}

const integer = (n: unknown): n is number => typeof n === 'number' && Number.isSafeInteger(n)

/** Accept the native charts DSL or a components list. Keep extra chart options intact. */
export function validateDashboardSchema(text: string): SchemaResult {
  let root: unknown
  try {
    root = JSON.parse(text)
  } catch {
    return { ok: false, errors: [{ path: '$', reason: 'syntax' }] }
  }
  if (!isRecord(root)) return { ok: false, errors: [{ path: '$', reason: 'root' }] }
  const errors: SchemaError[] = []
  inspect(root, '$', errors)
  if ('charts' in root && 'components' in root) errors.push({ path: '$', reason: 'ambiguous' })
  const key = 'components' in root ? 'components' : 'charts'
  const list = root[key]
  if (!Array.isArray(list)) {
    errors.push({ path: `$.${key}`, reason: 'list' })
    return { ok: false, errors }
  }

  const ids = new Set<string>()
  const items: LayoutItem[] = []
  list.forEach((item: unknown, index) => {
    const path = `$.${key}[${index}]`
    if (!isRecord(item)) {
      errors.push({ path, reason: 'item' })
      return
    }
    const error = (field: string, reason: Reason) =>
      errors.push({ path: `${path}.${field}`, reason })
    const id =
      typeof item.id === 'string' ? item.id.trim() : integer(item.id) ? String(item.id) : ''
    if (!id) error('id', 'id')
    else if (ids.has(id)) error('id', 'duplicate')
    else ids.add(id)
    const { type, title, x, y } = item
    if (typeof type !== 'string' || !type.trim()) error('type', 'type')
    if ('title' in item && typeof title !== 'string') error('title', 'title')
    if ('width' in item && 'w' in item) error('width', 'ambiguous')
    if ('height' in item && 'h' in item) error('height', 'ambiguous')
    const wk = 'width' in item ? 'width' : 'w'
    const hk = 'height' in item ? 'height' : 'h'
    const w = item[wk]
    const h = item[hk]
    if (!integer(x) || x < 0 || x >= GRID_COLUMNS) error('x', 'coordinate')
    if (!integer(y) || y < 0 || y >= GRID_ROWS) error('y', 'coordinate')
    if (!integer(w) || w < 1 || w > GRID_COLUMNS) error(wk, 'size')
    else if (integer(x) && x + w > GRID_COLUMNS) error(wk, 'bounds')
    if (!integer(h) || h < 1 || h > GRID_ROWS) error(hk, 'size')
    else if (integer(y) && y + h > GRID_ROWS) error(hk, 'bounds')
    if (typeof type === 'string' && integer(x) && integer(y) && integer(w) && integer(h)) {
      items.push({ id, type, title: typeof title === 'string' ? title : '', x, y, w, h })
    }
  })
  return errors.length ? { ok: false, errors } : { ok: true, schema: root, items, errors: [] }
}

export function exportDashboardSchema(text: string): string {
  const result = validateDashboardSchema(text)
  if (!result.ok) {
    const { path, reason } = result.errors[0]
    throw new Error(`${path}: ${reason}`)
  }
  return JSON.stringify(result.schema, null, 2)
}
