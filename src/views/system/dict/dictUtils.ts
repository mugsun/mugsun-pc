import { copyText } from '@/utils/clipboard'

export function copyDictCode(code: string) {
  return code.trim() ? copyText(code) : Promise.resolve(false)
}

export function dictPreviewLabel(value: string | undefined, fallback: string) {
  return value?.trim() || fallback
}

export const tagTypes = ['primary', 'success', 'warning', 'danger', 'info'] as const
export type DictTagType = (typeof tagTypes)[number]

export function normalizeTagType(value: unknown): DictTagType {
  const type = typeof value === 'string' ? value.trim().toLowerCase() : ''
  return tagTypes.find((entry) => entry === type) ?? 'info'
}

export type DictRow = ApiRow<'SysDict'>
export type DictField = 'code' | 'dictKey' | 'dictValue'
type DictEntry = Pick<ApiEntity<'SysDict'>, 'id' | 'parentId' | DictField>

const canonical = (value: unknown) =>
  String(value ?? '')
    .trim()
    .toLowerCase()

export function findDuplicateDictEntry(
  siblings: readonly DictEntry[],
  candidate: DictEntry,
  editingId?: ApiId
): DictField | undefined {
  const root =
    candidate.parentId == null
      ? !!candidate.code && !canonical(candidate.dictKey)
      : String(candidate.parentId) === '0' || candidate.parentId === ''
  const fields: DictField[] = root ? ['code'] : ['dictKey', 'dictValue']
  return fields.find((field) => {
    const value = canonical(candidate[field])
    return (
      value !== '' &&
      siblings.some(
        (entry) =>
          (editingId == null || String(entry.id) !== String(editingId)) &&
          canonical(entry[field]) === value
      )
    )
  })
}

export function dictSiblings(
  nodes: ApiEntity<'SysDict'>[],
  parentId: ApiId | undefined
): ApiEntity<'SysDict'>[] {
  if (parentId == null || parentId === '' || String(parentId) === '0') return nodes
  for (const node of nodes) {
    if (String(node.id) === String(parentId)) return node.children ?? []
    if (node.children?.length) {
      const found = dictSiblings(node.children, parentId)
      if (found.length) return found
    }
  }
  return []
}
