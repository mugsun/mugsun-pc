export type SchemaIssueCode =
  'duplicate_field' | 'empty_label' | 'missing_field' | 'malformed_options'
export interface SchemaIssue {
  id: string
  code: SchemaIssueCode
  severity: 'error' | 'warning'
  field: string
  path: string
  label: string
  ruleIndex: number
  detailKey: string
  detailParams: Record<string, string | number>
}
export interface SchemaValidationReport {
  valid: boolean
  errors: number
  warnings: number
  issues: SchemaIssue[]
}

type Rule = Record<string, unknown>
export const isRecord = (value: unknown): value is Rule =>
  !!value && typeof value === 'object' && !Array.isArray(value)

export function walkFormRules(
  rules: readonly unknown[],
  visit: (rule: Rule, path: string, index: number) => void,
  prefix = 'rules'
): void {
  rules.forEach((rule, index) => {
    if (!isRecord(rule)) return
    const path = `${prefix}[${index}]`
    visit(rule, path, index)
    if (Array.isArray(rule.children)) walkFormRules(rule.children, visit, `${path}.children`)
    if (Array.isArray(rule.control)) {
      rule.control.forEach((control, i) => {
        if (isRecord(control) && Array.isArray(control.rule)) {
          walkFormRules(control.rule, visit, `${path}.control[${i}].rule`)
        }
      })
    }
  })
}

const layouts = new Set([
  'row',
  'col',
  'fcrow',
  'fccol',
  'div',
  'divider',
  'alert',
  'span',
  'card',
  'tabs',
  'tabpane',
  'groupbox',
  'space',
  'container',
  'collapse',
  'collapseitem'
])
const choices = new Set([
  'select',
  'selectv2',
  'radio',
  'radiogroup',
  'checkbox',
  'checkboxgroup',
  'cascader',
  'treeselect'
])
const inputs = new Set([
  'input',
  'inputnumber',
  'number',
  'textarea',
  'password',
  'date',
  'datetime',
  'datepicker',
  'time',
  'timepicker',
  'timeselect',
  'daterange',
  'switch',
  'slider',
  'rate',
  'upload',
  'colorpicker',
  'autocomplete',
  'transfer',
  'tree',
  'editor',
  'signature',
  'subform',
  'group',
  'inputtag'
])

const blank = (value: unknown) => value == null || (typeof value === 'string' && !value.trim())
function invalidOptions(options: unknown, remote: boolean): boolean {
  if (options == null) return !remote || options === null
  if (!Array.isArray(options)) return true
  if (!options.length) return !remote
  const values = new Set<unknown>()
  return options.some((item) => {
    if (!isRecord(item) || blank(item.label) || blank(item.value) || values.has(item.value))
      return true
    values.add(item.value)
    return (
      item.children != null &&
      (!Array.isArray(item.children) ||
        (item.children.length > 0 && invalidOptions(item.children, false)))
    )
  })
}

export function validateFormSchema(rules: readonly unknown[]): SchemaValidationReport {
  const issues: SchemaIssue[] = []
  const seen = new Set<string>()
  walkFormRules(rules, (rule, path, ruleIndex) => {
    const type = String(rule.type ?? '')
      .toLowerCase()
      .replace(/[-_]/g, '')
      .replace(/^el/, '')
    const field = typeof rule.field === 'string' ? rule.field.trim() : ''
    const label = typeof rule.title === 'string' ? rule.title.trim() : ''
    const issue = (code: SchemaIssueCode) => {
      issues.push({
        id: `${path}:${code}`,
        code,
        severity: 'error',
        field,
        path,
        label,
        ruleIndex,
        detailKey: `c5LowcodeFlow.formDesigner.${code}`,
        detailParams: { field, label, path }
      })
    }
    if (field && seen.has(field)) issue('duplicate_field')
    if (field) seen.add(field)
    if (layouts.has(type)) return
    const input = inputs.has(type) || choices.has(type)
    if (input && !field) issue('missing_field')
    if ((input || 'field' in rule) && !label) issue('empty_label')
    if (choices.has(type)) {
      const props = isRecord(rule.props) ? rule.props : {}
      const remote = Boolean(
        rule.remote ||
        props.remote ||
        props.remoteMethod ||
        props.lazy ||
        rule.fetch ||
        (isRecord(rule.effect) && rule.effect.fetch)
      )
      if (invalidOptions('options' in rule ? rule.options : props.options, remote))
        issue('malformed_options')
    }
  })
  const errors = issues.filter((item) => item.severity === 'error').length
  return { valid: errors === 0, errors, warnings: issues.length - errors, issues }
}
