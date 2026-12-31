import type { RoleForm } from '@/api/role/type'
import {
  isButton,
  permissionCode,
  type MenuId,
  type MenuNode
} from '../../menu/modules/menuWorkbenchUtils'

export { permissionCode, type MenuNode }

export type RoleRow = ApiRow<'SysRole'>
export type RoleDialogRow = Partial<ApiEntity<'SysRole'>>
export type RoleDialogForm = Pick<RoleForm, 'id'> & Required<Omit<RoleForm, 'id'>>

// Reject malformed or ambiguous node keys before applying selections to ElTree.
export function checkedGrantTree(value: unknown): MenuNode[] {
  const seen = new Set<string>()
  function valid(nodes: unknown): nodes is MenuNode[] {
    return (
      Array.isArray(nodes) &&
      nodes.every((node: unknown) => {
        if (!node || typeof node !== 'object' || !('id' in node)) return false
        const { id } = node
        if (typeof id !== 'string' && !(typeof id === 'number' && Number.isFinite(id))) return false
        if (!String(id).trim() || seen.has(String(id))) return false
        seen.add(String(id))
        return !('children' in node) || node.children == null || valid(node.children)
      })
    )
  }
  if (!valid(value)) throw new Error('Invalid grant tree keys')
  return value
}

export function grantCategory(node: MenuNode) {
  if (isButton(node)) return 'button'
  const type = String(node.menuType).toUpperCase()
  if (['3', 'A', 'API', 'INTERFACE'].includes(type)) return 'api'
  if (['4', 'D', 'DATA', 'SCOPE', 'DATA_SCOPE', 'DATASCOPE'].includes(type)) return 'scope'
  return 'menu'
}

function idDiff(baseline: readonly MenuId[], draft: readonly MenuId[]) {
  const before = new Set(baseline.map(String))
  const after = new Set(draft.map(String))
  return {
    added: [...after].filter((id) => !before.has(id)),
    removed: [...before].filter((id) => !after.has(id))
  }
}

export function diffGrants(
  tree: readonly MenuNode[],
  baseline: readonly MenuId[],
  draft: readonly MenuId[]
) {
  const index = new Map<string, MenuNode>()
  function visit(nodes: readonly MenuNode[]) {
    for (const node of nodes) {
      index.set(String(node.id), node)
      if (node.children) visit(node.children)
    }
  }
  visit(tree)
  const changes = idDiff(baseline, draft)
  function summarize(ids: string[]) {
    const counts = { menu: 0, button: 0, api: 0, scope: 0 }
    const nodes = ids.map((id) => {
      const node = index.get(id) ?? { id }
      const category = grantCategory(node)
      counts[category]++
      return {
        id,
        category,
        menuType: node.menuType,
        menuName: node.menuName || id,
        code: permissionCode(node)
      }
    })
    return { nodes, counts, total: nodes.length }
  }
  return {
    added: summarize(changes.added),
    removed: summarize(changes.removed),
    highRisk: changes.removed.length > 0
  }
}

// Keep the original tree mounted so filtering never changes the checked keys.
export function visibleGrantIds(
  tree: readonly MenuNode[],
  query: string,
  selected?: readonly MenuId[]
) {
  const term = query.trim().toLowerCase()
  const checked = selected && new Set(selected.map(String))
  const visible = new Set<string>()
  function visit(node: MenuNode): boolean {
    const id = String(node.id)
    let match =
      (!checked || checked.has(id)) &&
      (!term || [node.menuName, permissionCode(node)].some((s) => s?.toLowerCase().includes(term)))
    for (const child of node.children ?? []) {
      if (visit(child)) match = true
    }
    if (match) visible.add(id)
    return match
  }
  tree.forEach(visit)
  return visible
}

interface Scope {
  dataScope: number
  deptIds?: readonly MenuId[]
}

export function diffDataScope(before: Scope, after: Scope) {
  const { added, removed } = idDiff(
    before.dataScope === 5 ? (before.deptIds ?? []) : [],
    after.dataScope === 5 ? (after.deptIds ?? []) : []
  )
  const expandedToAll = before.dataScope !== 1 && after.dataScope === 1
  return {
    from: before.dataScope,
    to: after.dataScope,
    added,
    removed,
    changed: before.dataScope !== after.dataScope || added.length + removed.length > 0,
    expandedToAll,
    highRisk: expandedToAll || removed.length > 0
  }
}
