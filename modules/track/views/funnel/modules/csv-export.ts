type Cell = string | number | null | undefined

// Quote every field so delimiters and newlines can never start another cell.
// Apply the text prefix before quoting, including when spaces obscure the trigger.
export function csvCell(value: Cell): string {
  const text = String(value ?? '')
  const prefix = /^[\s\u200B]*[=+\-@\t\r\n＝＋－＠]/u.test(text) ? "'" : ''
  return `"${prefix}${text.replaceAll('"', '""')}"`
}

export function serializeCsv(rows: readonly (readonly Cell[])[]): string {
  return rows.map((row) => row.map(csvCell).join(',')).join('\r\n')
}

export function downloadCsv(fileName: string, rows: readonly (readonly Cell[])[]) {
  const csv = new Blob(['\uFEFF', serializeCsv(rows)], { type: 'text/csv;charset=utf-8' })
  const url = URL.createObjectURL(csv)
  const anchor = document.createElement('a')
  anchor.href = url
  anchor.download = fileName
  anchor.hidden = true
  document.body.appendChild(anchor)
  try {
    anchor.click()
  } finally {
    anchor.remove()
    setTimeout(() => URL.revokeObjectURL(url), 1000)
  }
}
