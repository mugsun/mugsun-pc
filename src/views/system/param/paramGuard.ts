export type ParamForm = ApiEntity<'SysParam'>
export type ParamRow = ApiRow<'SysParam'>
export const paramModes = ['auto', 'json', 'boolean', 'integer', 'text'] as const
export type ParamMode = (typeof paramModes)[number]
type ValueType = Exclude<ParamMode, 'auto'>

export function inferParamType(value: string, key = ''): ValueType {
  const hint = key.trim().split(/[._-]/).pop()?.toLowerCase()
  if (hint === 'json') return 'json'
  if (hint === 'bool' || hint === 'boolean') return 'boolean'
  if (hint === 'int' || hint === 'integer') return 'integer'
  const text = value.trim()
  if (text.startsWith('{') || text.startsWith('[')) return 'json'
  if (/^(true|false)$/i.test(text)) return 'boolean'
  if (/^[+-]?\d+$/.test(text)) return 'integer'
  return 'text'
}

export function validateParamValue(value: string, mode: ParamMode = 'auto', key = ''): boolean {
  const text = value.trim()
  if (!text) return false
  const kind = mode === 'auto' ? inferParamType(value, key) : mode
  if (kind === 'boolean') return /^(true|false)$/i.test(text)
  if (kind === 'integer') return /^[+-]?\d+$/.test(text)
  if (kind === 'json') {
    try {
      JSON.parse(text)
    } catch {
      return false
    }
  }
  return true
}

export function isSensitiveKey(key = ''): boolean {
  return /secret|password|passwd|token|key|credential/i.test(key)
}

export function isSensitiveParam(row: ParamForm): boolean {
  return row.sensitive === true || isSensitiveKey(row.paramKey)
}

export function maskParamValue(row: ParamForm, revealed = false): string {
  if (!row.paramValue) return '—'
  return isSensitiveParam(row) && !revealed ? '••••••' : row.paramValue
}
