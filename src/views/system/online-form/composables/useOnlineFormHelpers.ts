export interface OnlineColumn {
  columnName: string
  columnComment?: string
  javaField?: string
  htmlType?: string
  isQuery?: number
  isList?: number
}
type Row = Record<string, unknown>
const reserved = new Set([
  'tableId',
  'pageNum',
  'pageSize',
  '__proto__',
  'constructor',
  'prototype'
])
export const isQueryColumn = (column: OnlineColumn) =>
  column.isQuery === 1 && !!column.columnName?.trim() && !reserved.has(column.columnName)

function dateValid(value: string, withTime: boolean) {
  const match = /^(\d{4})-(\d{2})-(\d{2})(?: (\d{2}):(\d{2}):(\d{2}))?$/.exec(value)
  if (!match || withTime !== (match[4] !== undefined)) return false
  const [, y, m, d, h = 0, min = 0, s = 0] = match.map(Number)
  return (
    y >= 1 &&
    m >= 1 &&
    m <= 12 &&
    d >= 1 &&
    d <= new Date(Date.UTC(y, m, 0)).getUTCDate() &&
    h < 24 &&
    min < 60 &&
    s < 60
  )
}

export function validateOnlineQuery(query: Row, queryColumns: readonly OnlineColumn[]) {
  const errors: Record<string, string> = Object.create(null)
  const params: Record<string, string | number | boolean> = Object.create(null)
  for (const col of queryColumns) {
    const key = col.columnName
    if (
      !key?.trim() ||
      reserved.has(key) ||
      (col.isQuery != null && !isQueryColumn(col)) ||
      !Object.prototype.hasOwnProperty.call(query, key)
    )
      continue
    const raw = query[key]
    const value = typeof raw === 'string' ? raw.trim() : raw
    if (value == null || value === '') continue
    const type = col.htmlType
    if (typeof value !== 'string' && typeof value !== 'number' && typeof value !== 'boolean') {
      errors[key] = 'invalid'
    } else if (
      type === 'number' &&
      (typeof value === 'boolean' ||
        !/^[+-]?(?:\d+(?:\.\d*)?|\.\d+)(?:e[+-]?\d+)?$/i.test(String(value)) ||
        !Number.isFinite(Number(value)))
    ) {
      errors[key] = 'number'
    } else if (
      (type === 'datetime' || type === 'date') &&
      !dateValid(String(value), type === 'datetime')
    ) {
      errors[key] = 'date'
    } else if (typeof value === 'string' && value.length > 200) {
      errors[key] = 'length'
    } else params[key] = value
  }
  return { valid: Object.keys(errors).length === 0, errors, params }
}

export function escapeCsvCell(value: unknown): string {
  let text = String(value ?? '')
  if (/^[=+\-@\t\r\n]|^\s+[=+\-@]/.test(text)) text = "'" + text
  return /[",\r\n]/.test(text) ? '"' + text.replace(/"/g, '""') + '"' : text
}

export function buildOnlineCsv(
  columns: readonly OnlineColumn[],
  rows: readonly Row[],
  format: (row: Row, column: OnlineColumn) => unknown = (row, column) => row[column.columnName]
): string {
  const fields = columns.filter((column) => column.isList == null || column.isList === 1)
  if (
    !fields.length ||
    !rows.length ||
    fields.some((column) => !column.columnName?.trim()) ||
    new Set(fields.map((column) => column.columnName)).size !== fields.length ||
    rows.some((row) => !row || typeof row !== 'object' || Array.isArray(row))
  )
    return ''
  const header = fields.map((c) => escapeCsvCell(c.columnComment || c.javaField || c.columnName))
  const lines = rows.map((row) =>
    fields
      .map((c) =>
        escapeCsvCell(Object.prototype.hasOwnProperty.call(row, c.columnName) ? format(row, c) : '')
      )
      .join(',')
  )
  return '\uFEFF' + [header.join(','), ...lines].join('\r\n') + '\r\n'
}
