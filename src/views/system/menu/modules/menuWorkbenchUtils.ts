export type MenuId = ApiId
export type MenuForm = Omit<ApiEntity<'SysMenu'>, 'id' | 'parentId'> & {
  id?: MenuId
  parentId: MenuId
}

export interface MenuNode {
  id: MenuId
  menuName?: string
  menuType?: string | number
  path?: string
  perms?: string | null
  permission?: string | null
  authMark?: string | null
  children?: MenuNode[]
}

export function permissionCode(node: Pick<MenuNode, 'perms' | 'permission' | 'authMark'>) {
  for (const value of [node.perms, node.permission, node.authMark]) {
    if (typeof value === 'string' && value.trim()) return value.trim()
  }
  return ''
}

export function isButton(node: MenuNode) {
  return ['F', 'B', '2', 'BUTTON', 'ACTION'].includes(String(node.menuType).toUpperCase())
}

export function auditPermissions(tree: readonly MenuNode[]) {
  const byCode = new Map<string, Set<string>>()
  const missing = new Set<string>()
  function visit(nodes: readonly MenuNode[]) {
    for (const node of nodes) {
      const code = permissionCode(node)
      const id = String(node.id)
      if (code) {
        const ids = byCode.get(code) ?? new Set<string>()
        ids.add(id)
        byCode.set(code, ids)
      } else if (isButton(node)) {
        missing.add(id)
      }
      if (node.children) visit(node.children)
    }
  }
  visit(tree)
  const duplicates = new Map([...byCode].filter(([, ids]) => ids.size > 1))
  const duplicateIds = new Set([...duplicates.values()].flatMap((ids) => [...ids]))
  return { duplicates, duplicateIds, missing, issues: new Set([...duplicateIds, ...missing]) }
}

// Only direct matches count. Ancestors provide context and keep table expansion working.
export function filterMenuTree(
  tree: readonly MenuNode[],
  query: string,
  onlyIds?: ReadonlySet<string>
) {
  const term = query.trim().toLowerCase()
  let count = 0
  function visit(nodes: readonly MenuNode[]): MenuNode[] {
    const result: MenuNode[] = []
    for (const node of nodes) {
      const hit =
        (!onlyIds || onlyIds.has(String(node.id))) &&
        (!term ||
          [node.menuName, node.path, permissionCode(node)].some((value) =>
            value?.toLowerCase().includes(term)
          ))
      if (hit) count++
      const children = node.children ? visit(node.children) : []
      if (hit || children.length) {
        result.push(node.children ? { ...node, children } : node)
      }
    }
    return result
  }
  const nodes = visit(tree)
  return { nodes, count }
}

export function parentBreadcrumb(
  tree: readonly MenuNode[],
  parentId: MenuId | null | undefined,
  root: string
): string[] {
  function pathTo(nodes: readonly MenuNode[]): string[] | undefined {
    for (const node of nodes) {
      const title = node.menuName || String(node.id)
      if (String(node.id) === String(parentId)) return [title]
      const branch = node.children && pathTo(node.children)
      if (branch) return [title, ...branch]
    }
  }
  if (parentId == null || String(parentId) === '0') return [root]
  return [root, ...(pathTo(tree) ?? [String(parentId)])]
}
