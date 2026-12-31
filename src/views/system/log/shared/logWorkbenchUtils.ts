export const LOG_TIME_PRESETS = ['15m', '1h', '24h', '7d'] as const
export type LogTimePreset = (typeof LOG_TIME_PRESETS)[number]

const minutes: Record<LogTimePreset, number> = { '15m': 15, '1h': 60, '24h': 1440, '7d': 10080 }

/** 日期选择器需要 Date，查询参数则与其 value-format 一样使用本地时间。 */
export function logPresetDates(
  preset: LogTimePreset,
  now: Date | number = Date.now()
): [Date, Date] {
  const end = new Date(now)
  return [new Date(end.getTime() - minutes[preset] * 60000), end]
}

export function buildTimeRangePreset(preset: LogTimePreset, now?: Date | number): [string, string] {
  const [start, end] = logPresetDates(preset, now)
  const format = (date: Date) => {
    const pad = (n: number) => String(n).padStart(2, '0')
    const day = [date.getFullYear(), pad(date.getMonth() + 1), pad(date.getDate())].join('-')
    return day + ' ' + [date.getHours(), date.getMinutes(), date.getSeconds()].map(pad).join(':')
  }
  return [format(start), format(end)]
}

type TagType = 'success' | 'info' | 'warning' | 'danger'

export function gradeLatency(ms?: number | null) {
  if (ms == null || !Number.isFinite(ms) || ms < 0)
    return { level: 'unknown', type: 'info' } as const
  if (ms < 200) return { level: 'fast', type: 'success' } as const
  if (ms <= 1000) return { level: 'moderate', type: 'warning' } as const
  return { level: 'slow', type: 'danger' } as const
}

export function gradeHttpStatus(status?: number | null): TagType {
  if (status == null || !Number.isInteger(status)) return 'info'
  switch (Math.floor(status / 100)) {
    case 2:
      return 'success'
    case 4:
      return 'warning'
    case 5:
      return 'danger'
    default:
      return 'info'
  }
}

export function escapeCsvCell(value: unknown): string {
  const text = value == null ? '' : String(value)
  // 不能先 trim，制表符和换行本身也会触发表格软件的特殊解析。
  const safe = /^\s*[=+\-@\t\r\n]/u.test(text) ? "'" + text : text
  return /[",\r\n]/.test(safe) ? '"' + safe.replace(/"/g, '""') + '"' : safe
}

export type CsvColumn<Row> = {
  key: keyof Row & string
  label: string
}

export function buildFormulaSafeCsv<Row extends object>(
  columns: readonly CsvColumn<Row>[],
  rows: readonly Row[]
): string {
  const header = columns.map(({ label }) => escapeCsvCell(label)).join(',')
  const body = rows.map((row) => columns.map(({ key }) => escapeCsvCell(row[key])).join(','))
  return '\uFEFF' + [header, ...body].join('\r\n')
}

export function exportRowsToCsv<Row extends object>(
  filename: string,
  columns: readonly CsvColumn<Row>[],
  rows: readonly Row[]
): void {
  const blob = new Blob([buildFormulaSafeCsv(columns, rows)], { type: 'text/csv;charset=utf-8' })
  const link = document.createElement('a')
  const url = URL.createObjectURL(blob)
  try {
    link.href = url
    link.download = /\.csv$/i.test(filename) ? filename : filename + '.csv'
    document.body.appendChild(link)
    link.click()
  } finally {
    link.remove()
    setTimeout(() => URL.revokeObjectURL(url), 1000)
  }
}
