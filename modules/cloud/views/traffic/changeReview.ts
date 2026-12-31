export interface FieldChange {
  field: string
  kind: 'added' | 'removed' | 'changed'
  before: unknown
  after: unknown
}

export interface CheckTarget {
  id: string
  label: string
  payload: unknown
  issue?: string
  skip?: boolean
}

export interface ChangeReview {
  diff: FieldChange[]
  risk: 'low' | 'medium' | 'high'
  warnings: string[]
  targets: CheckTarget[]
}

export function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === 'object' && value !== null && !Array.isArray(value)
}

export function nonBlank(value: unknown): value is string {
  return typeof value === 'string' && value.trim().length > 0
}

// Keep object keys and array indexes separate. A missing value differs from JSON null.
export function diffFields(before: unknown, after: unknown, field: string): FieldChange[] {
  if (Object.is(before, after)) return []
  if (Array.isArray(before) && Array.isArray(after)) {
    return Array.from({ length: Math.max(before.length, after.length) }, (_, index) =>
      diffFields(before[index], after[index], field + '[' + index + ']')
    ).flat()
  }
  if (isRecord(before) && isRecord(after)) {
    const keys = new Set([...Object.keys(before), ...Object.keys(after)])
    return [...keys].flatMap((key) =>
      diffFields(
        Object.hasOwn(before, key) ? before[key] : undefined,
        Object.hasOwn(after, key) ? after[key] : undefined,
        field + (/^\w+$/.test(key) ? '.' + key : '[' + JSON.stringify(key) + ']')
      )
    )
  }
  return [
    {
      field,
      before,
      after,
      kind: before === undefined ? 'added' : after === undefined ? 'removed' : 'changed'
    }
  ]
}

export function unique(values: string[]) {
  return [...new Set(values)]
}

export function duplicates(values: string[]) {
  const seen = new Set<string>()
  const repeated = new Set<string>()
  for (const value of values) {
    if (seen.has(value)) repeated.add(value)
    seen.add(value)
  }
  return repeated
}
