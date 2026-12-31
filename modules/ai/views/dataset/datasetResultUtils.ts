export type DatasetRow = Record<string, unknown>

export function escapeCsvCell(value: unknown): string {
  const text = value == null ? '' : String(value)
  const dangerous = /^[\t\r\n]|^[\s\uFEFF]*[=+@-]/u.test(text)
  if (!dangerous && !/[",\r\n]/.test(text)) return text
  return '"' + (dangerous ? "'" : '') + text.replace(/"/g, '""') + '"'
}

function collectColumns(rows: DatasetRow[]): string[] {
  const columns = new Set<string>()
  for (const row of rows) Object.keys(row).forEach((key) => columns.add(key))
  return [...columns]
}

export function buildSafeCsv(rows: DatasetRow[], columns = collectColumns(rows)): string {
  if (!columns.length) return '\uFEFF'
  const header = columns.map(escapeCsvCell).join(',')
  const data = rows.map((row) => columns.map((key) => escapeCsvCell(row[key])).join(','))
  return '\uFEFF' + [header, ...data].join('\r\n')
}

function toNumber(value: unknown): number | null {
  if (typeof value === 'number') return Number.isFinite(value) ? value : null
  if (typeof value !== 'string' || !/^[+-]?(?:\d+\.?\d*|\.\d+)(?:e[+-]?\d+)?$/i.test(value.trim()))
    return null
  const number = Number(value)
  return Number.isFinite(number) ? number : null
}

function isMissing(value: unknown): boolean {
  return value == null || (typeof value === 'string' && !value.trim())
}

export function detectChartableDataset(rows: DatasetRow[]) {
  const columns = collectColumns(rows)
  const numericColumns: string[] = []
  let categoryColumn: string | undefined
  for (const key of columns) {
    const values = rows.map((row) => row[key]).filter((value) => !isMissing(value))
    if (!values.length) continue
    if (values.every((value) => toNumber(value) !== null)) {
      numericColumns.push(key)
    } else if (categoryColumn === undefined && values.every((value) => typeof value === 'string')) {
      categoryColumn = key
    }
  }
  const categories = rows.map((row, index) => {
    const label = categoryColumn === undefined ? undefined : row[categoryColumn]
    return isMissing(label) ? String(index + 1) : String(label)
  })
  const series = numericColumns.map((name) => ({
    name,
    data: rows.map((row) => toNumber(row[name]))
  }))
  return {
    columns,
    canChart: numericColumns.length > 0,
    numericColumns,
    categoryColumn,
    categories,
    series
  }
}

export type ChartableDataset = ReturnType<typeof detectChartableDataset>

export function formatDurationMs(ms?: number): string {
  return ms == null || !Number.isFinite(ms) || ms < 0 ? '—' : Math.round(ms) + ' ms'
}
