export interface QueryField {
  name: string
  value: string
  type: 'text' | 'date' | 'number'
  required?: boolean
  min?: number
  max?: number
}

function validDate(value: string) {
  if (!/^\d{4}-\d{2}-\d{2}$/.test(value)) return false
  const time = Date.parse(value + 'T00:00:00Z')
  return Number.isFinite(time) && new Date(time).toISOString().slice(0, 10) === value
}

export function validateQuery(fields: QueryField[]) {
  const params: Record<string, string | number> = {}
  const errors: Record<number, 'name' | 'required' | 'date' | 'range' | 'format' | 'order'> = {}
  const names = new Set(['key', 'constructor', 'prototype', '__proto__'])
  fields.forEach(({ name, value, type, required, min, max }, i) => {
    if (!/^[a-zA-Z][a-zA-Z0-9_]{0,63}$/.test(name) || names.has(name)) {
      errors[i] = 'name'
      return
    }
    names.add(name)
    const text = value.trim()
    if (!text) {
      if (required) errors[i] = 'required'
      return
    }
    if (type === 'date' || name === 'startDate' || name === 'endDate') {
      if (!validDate(text)) errors[i] = 'date'
      else params[name] = text
    } else if (type === 'number') {
      const number = Number(text)
      if (!/^[+-]?(?:\d+\.?\d*|\.\d+)$/.test(text) || !Number.isFinite(number)) errors[i] = 'format'
      else if (
        number < (min ?? Number.MIN_SAFE_INTEGER) ||
        number > (max ?? Number.MAX_SAFE_INTEGER)
      )
        errors[i] = 'range'
      else params[name] = number
    } else if (type !== 'text' || text.length > 256 || /[\p{Cc}]/u.test(value)) errors[i] = 'format'
    else params[name] = text
  })
  if (params.startDate && params.endDate && params.startDate > params.endDate)
    errors[fields.findIndex((f) => f.name === 'endDate')] = 'order'
  return { errors, params, valid: !Object.keys(errors).length }
}

export function csvFilename(title: string) {
  const cleaned = title
    .normalize('NFKC')
    .replace(/[\\/:*?"<>|\p{Cc}\p{Cf}]/gu, '_')
    .trim()
    .replace(/\.csv$/i, '')
    .replace(/^[. ]+|[. ]+$/g, '')
  // Leave space for the extension even when each code point uses four UTF-8 bytes.
  const stem =
    Array.from(cleaned)
      .slice(0, 60)
      .join('')
      .replace(/[. ]+$/, '') || 'report'
  const reserved = /^(?:con|prn|aux|nul|com[1-9]|lpt[1-9])(?:\.|$)/i.test(stem)
  return (reserved ? '_' : '') + stem + '.csv'
}

function csvCell(value: string | number | null | undefined) {
  const raw = String(value ?? '')
  const safe = /^\s*[=+\-@\t\r\n]/.test(raw) ? "'" + raw : raw
  return /[",\n\r]/.test(safe) ? '"' + safe.replaceAll('"', '""') + '"' : safe
}

export function buildSafeCsv(
  rows: ReadonlyArray<ReadonlyArray<string | number | null | undefined>>
) {
  return '\uFEFF' + rows.map((row) => row.map(csvCell).join(',')).join('\r\n') + '\r\n'
}
