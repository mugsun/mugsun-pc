export type SerialRule = ApiEntity<'SysSerialNumber'>
export type SerialRow = ApiRow<'SysSerialNumber'>
export type SerialRecord = ApiRow<'SysSerialNumberRecord'> & { genCount?: number }

/** 同一周期内从初始值起算，以步长上限演示。预览不读取或推进真实计数器。 */
export function previewSerialNumbers(rule: SerialRule, reference: Date, count = 3): string[] {
  const format = rule.format?.trim() ?? ''
  const start = rule.initNumber ?? 0
  const step = rule.stepRandomRange ?? 1
  if (!Number.isFinite(reference.getTime()) || !format || format.length > 64) return []
  if (!Number.isInteger(count) || count < 1 || count > 1000) return []
  if (
    !Number.isSafeInteger(start) ||
    start < 0 ||
    !Number.isInteger(step) ||
    step < 1 ||
    step > 100
  )
    return []
  if (!Number.isSafeInteger(start + (count - 1) * step)) return []

  const year = String(reference.getFullYear()).padStart(4, '0')
  const month = String(reference.getMonth() + 1).padStart(2, '0')
  const day = String(reference.getDate()).padStart(2, '0')
  const tokens = new Map([
    ['yyyy', year],
    ['yy', year.slice(-2)],
    ['mm', month],
    ['dd', day],
    ['yyyymm', year + month],
    ['yyyymmdd', year + month + day]
  ])
  const template = format.replace(
    /\[(yyyy(?:mm(?:dd)?)?|yy|mm|dd)\]/gi,
    (_, token: string) => tokens.get(token.toLowerCase()) ?? ''
  )
  const parts = /^([^[\]]*)\[(n+)\]([^[\]]*)$/i.exec(template)
  if (!parts) return []
  const [, prefix, digits, suffix] = parts
  return Array.from(
    { length: count },
    (_, i) => prefix + String(start + i * step).padStart(digits.length, '0') + suffix
  )
}

export function previewSerialNumber(rule: SerialRule, reference: Date): string {
  return previewSerialNumbers(rule, reference, 1)[0] ?? ''
}
