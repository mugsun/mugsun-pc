import { isRecord, walkFormRules } from './useFormSchemaValidation'

export interface FormSnapshot {
  schema: string
  option: string
}

export interface FieldSummary {
  field: string
  path: string
  type: string
  title: string
  required: boolean
  optionsCount: number
  fingerprint: string
}
export interface FieldChange {
  field: string
  before?: FieldSummary
  after?: FieldSummary
  changedProps: string[]
}
export interface SchemaDiff {
  added: FieldChange[]
  modified: FieldChange[]
  removed: FieldChange[]
  optionChanged: boolean
  structureChanged: boolean
  hasChanges: boolean
  counts: { added: number; modified: number; removed: number }
}

// Ignore object key order and preserve array order (including validation and option ordering).
export function fingerprint(value: unknown): string {
  return JSON.stringify(value, (_key, entry: unknown) =>
    isRecord(entry)
      ? Object.fromEntries(
          Object.keys(entry)
            .sort()
            .map((key) => [key, entry[key]])
        )
      : entry
  )
}

export function snapshotKey(source: FormSnapshot): string {
  return fingerprint([JSON.parse(source.schema || '[]'), JSON.parse(source.option || '{}')])
}

function summarize(schema: string) {
  const fields = new Map<string, { summary: FieldSummary; attrs: Record<string, unknown> }>()
  const sequence: Array<{ field: string; path: string }> = []
  const layout: string[] = []
  walkFormRules(JSON.parse(schema || '[]'), (rule, path) => {
    const field = typeof rule.field === 'string' ? rule.field.trim() : ''
    if (!field) {
      layout.push(
        fingerprint({
          path,
          type: String(rule.type ?? ''),
          attrs: Object.fromEntries(
            Object.entries(rule).filter(([key]) => key !== 'children' && key !== 'control')
          )
        })
      )
      return
    }
    // Child fields are compared separately, keeping control conditions on the owning field.
    const { children, control, ...attrs } = rule
    if (Array.isArray(control))
      attrs.control = control.map((item) =>
        isRecord(item)
          ? Object.fromEntries(Object.entries(item).filter(([key]) => key !== 'rule'))
          : item
      )
    if (Array.isArray(children) && children.every((child) => !isRecord(child)))
      attrs.children = children
    const options = rule.options ?? (isRecord(rule.props) ? rule.props.options : undefined)
    const summary: FieldSummary = {
      field,
      path,
      type: String(rule.type ?? ''),
      title: String(rule.title ?? ''),
      required: Boolean(
        rule.required ||
        (Array.isArray(rule.validate) && rule.validate.some((v) => isRecord(v) && v.required))
      ),
      optionsCount: Array.isArray(options) ? options.length : 0,
      fingerprint: fingerprint(attrs)
    }
    fields.set(field, { summary, attrs })
    sequence.push({ field, path })
  })
  return { fields, sequence, layout }
}

export function diffFormSchema(baseline: FormSnapshot, draft: FormSnapshot): SchemaDiff {
  const original = summarize(baseline.schema)
  const current = summarize(draft.schema)
  const added: FieldChange[] = []
  const modified: FieldChange[] = []
  const removed: FieldChange[] = []
  for (const [field, { summary: after, attrs }] of current.fields) {
    const item = original.fields.get(field)
    if (!item) added.push({ field, after, changedProps: [] })
    else if (item.summary.fingerprint !== after.fingerprint) {
      const keys = new Set([...Object.keys(item.attrs), ...Object.keys(attrs)])
      const changedProps = [...keys].filter(
        (key) => fingerprint(item.attrs[key]) !== fingerprint(attrs[key])
      )
      modified.push({ field, before: item.summary, after, changedProps })
    }
  }
  for (const [field, { summary: before }] of original.fields) {
    if (!current.fields.has(field)) removed.push({ field, before, changedProps: [] })
  }
  const optionChanged =
    fingerprint(JSON.parse(baseline.option || '{}')) !==
    fingerprint(JSON.parse(draft.option || '{}'))
  const structureChanged =
    fingerprint({ sequence: original.sequence, layout: original.layout }) !==
    fingerprint({ sequence: current.sequence, layout: current.layout })
  const hasChanges =
    snapshotKey(baseline) !== snapshotKey(draft) ||
    added.length > 0 ||
    modified.length > 0 ||
    removed.length > 0 ||
    optionChanged ||
    structureChanged
  return {
    added,
    modified,
    removed,
    optionChanged,
    structureChanged,
    hasChanges,
    counts: { added: added.length, modified: modified.length, removed: removed.length }
  }
}

export const diffGroups = [
  { key: 'added', mark: '+', type: 'success' },
  { key: 'modified', mark: '~', type: 'warning' },
  { key: 'removed', mark: '−', type: 'danger' }
] as const
