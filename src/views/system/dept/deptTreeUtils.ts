import type { DeptTreeNode } from '@/api/system-manage'

export interface MemberCounts {
  userCount?: number | string | null
  memberCount?: number | string | null
}

export type DeptId = NonNullable<DeptTreeNode['id']>
export type DeptForm = ApiEntity<'SysDept'>
export type PostForm = ApiEntity<'SysPost'>
export type DeptNode = Omit<DeptTreeNode, 'children'> & MemberCounts & { children?: DeptNode[] }
export type ExpandLevel = 1 | 2 | 'all'

export function readMemberCount(node: MemberCounts): number | undefined {
  for (const value of [node.userCount, node.memberCount]) {
    if (value == null || !/^\d+$/.test(String(value).trim())) continue
    const count = Number(value)
    if (Number.isSafeInteger(count)) return count
  }
}

export type PostRow = ApiRow<'SysPost'> & MemberCounts & { assignedUserCount?: number | string }

export function analyzePostDeleteImpact(rows: readonly PostRow[]) {
  return rows.map((row) => ({
    name: [row.postName, row.postCode].filter(Boolean).join(' / ') || String(row.id),
    memberCount: readMemberCount(row) ?? readMemberCount({ userCount: row.assignedUserCount })
  }))
}

export function collectExpandedKeysByLevel(nodes: DeptNode[], level: ExpandLevel): ApiId[] {
  const keys: ApiId[] = []
  function visit(rows: DeptNode[], depth: number) {
    for (const row of rows) {
      if (!row.children?.length) continue
      if (row.id != null) keys.push(row.id)
      if (level === 'all' || depth < level) visit(row.children, depth + 1)
    }
  }
  visit(nodes, 1)
  return keys
}

export function filterDeptTreeWithAncestors(
  nodes: DeptNode[],
  keyword: string,
  fullName = ''
): DeptNode[] {
  const query = keyword.trim().toLowerCase()
  const full = fullName.trim().toLowerCase()
  if (!query && !full) return nodes

  function filter(rows: DeptNode[]): DeptNode[] {
    const result: DeptNode[] = []
    for (const row of rows) {
      const children = filter(row.children ?? [])
      const name = (row.deptName ?? '').toLowerCase()
      const title = (row.fullName ?? '').toLowerCase()
      if (
        children.length ||
        ((name.includes(query) || title.includes(query)) && title.includes(full))
      ) {
        result.push(row.children ? { ...row, children } : row)
      }
    }
    return result
  }
  return filter(nodes)
}

// Traverse the original tree. A selected child may already be covered by its selected parent.
export function selectedDeptRoots(nodes: DeptNode[], ids: Set<string>): DeptNode[] {
  return nodes.flatMap((node): DeptNode[] =>
    node.id != null && ids.has(String(node.id))
      ? [node]
      : selectedDeptRoots(node.children ?? [], ids)
  )
}

export function analyzeDeptDeleteImpact(deptNode: DeptNode) {
  const descendantNames: string[] = []
  let memberCount = 0
  let unknownCount = 0
  function visit(node: DeptNode) {
    const count = readMemberCount(node)
    if (count === undefined) unknownCount++
    else memberCount += count
    for (const child of node.children ?? []) {
      descendantNames.push(child.deptName || child.fullName || String(child.id ?? '—'))
      visit(child)
    }
  }
  visit(deptNode)
  return { descendantCount: descendantNames.length, descendantNames, memberCount, unknownCount }
}
