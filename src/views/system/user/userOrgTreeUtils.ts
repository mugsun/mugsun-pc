import { readMemberCount, type DeptNode } from '../dept/deptTreeUtils'

export type UserRow = ApiSchema<'SysUser'> & { id: number }
export type UserTarget = Pick<
  ApiRow<'SysUser'>,
  'id' | 'username' | 'realName' | 'nickname' | 'status'
>

export function wouldDisableSelf(
  users: readonly UserTarget[],
  selfId: ApiId | undefined,
  status: number
): boolean {
  return status === 0 && selfId != null && users.some((row) => String(row.id) === String(selfId))
}

export function userImpactPreview(users: readonly UserTarget[], limit = 5) {
  const names = users.slice(0, limit).map((row) => {
    const account = row.username || String(row.id)
    const name = row.realName || row.nickname
    return name && name !== account ? `${account} (${name})` : account
  })
  return { count: users.length, names, remaining: users.length - names.length }
}

// Backend counts are direct membership. Only fall back to the loaded page where missing.
export function buildDeptUserCounts(nodes: DeptNode[], users: readonly Pick<UserRow, 'deptId'>[]) {
  const pageCounts = new Map<string, number>()
  for (const { deptId } of users) {
    if (deptId == null) continue
    const key = String(deptId)
    pageCounts.set(key, (pageCounts.get(key) ?? 0) + 1)
  }

  const counts = new Map<string, { count: number; partial: boolean }>()
  function rollUp(node: DeptNode) {
    const key = String(node.id)
    const known = readMemberCount(node)
    let count = known ?? pageCounts.get(key) ?? 0
    let partial = known === undefined
    for (const child of node.children ?? []) {
      const subtree = rollUp(child)
      count += subtree.count
      partial ||= subtree.partial
    }
    if (node.id != null) counts.set(key, { count, partial })
    return { count, partial }
  }
  nodes.forEach(rollUp)
  return counts
}
