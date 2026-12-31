interface Candidate {
  type: string
  value: string | number
}
export interface DesignNode {
  name: string
  candidates: Candidate[]
  fieldPerms: Record<string, string>
}

export interface DesignOption {
  label: string
  value: string | number
}
export interface FormField {
  field: string
  title: string
}

/** Only named fields participate in node-level permissions. */
export function collectFormFields(rules: unknown): FormField[] {
  const fields: FormField[] = []
  function visit(items: unknown) {
    if (!Array.isArray(items)) return
    for (const item of items as unknown[]) {
      if (!item || typeof item !== 'object') continue
      if ('field' in item && typeof item.field === 'string' && item.field) {
        const title =
          'title' in item && typeof item.title === 'string' && item.title ? item.title : item.field
        fields.push({ field: item.field, title })
      }
      if ('children' in item) visit(item.children)
    }
  }
  visit(rules)
  return fields
}
