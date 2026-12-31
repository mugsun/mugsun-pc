/** Quote every cell, including column names. Prefix the original text before escaping it. */
export function escapeAskCsvCell(value: unknown): string {
  const text = value == null ? '' : String(value)
  const safe = /^[\s\u200B]*[=+\-@\t\r\n\uFF1D\uFF0B\uFF0D\uFF20]/u.test(text) ? "'" + text : text
  return '"' + safe.replace(/"/g, '""') + '"'
}

export function buildAskCsv(
  columns: readonly string[],
  rows: readonly Record<string, unknown>[]
): string {
  const line = (values: readonly unknown[]) => values.map(escapeAskCsvCell).join(',')
  return (
    '\uFEFF' +
    [line(columns), ...rows.map((row) => line(columns.map((col) => row[col])))].join('\r\n') +
    '\r\n'
  )
}
