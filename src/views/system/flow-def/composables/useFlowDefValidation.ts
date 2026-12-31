export type PublishFilter = 'all' | 'published' | 'unpublished'
interface Definition {
  flowCode: string
  flowName?: string
  isPublish?: number
}
interface Candidate {
  type: string
  value?: string | number
}
interface Design {
  flowCode: string
  flowName: string
  nodes: { name: string; candidates: Candidate[] }[]
}

export function filterFlowDefinitions<T extends Definition>(
  rows: readonly T[],
  keyword: string,
  status: PublishFilter
) {
  const search = keyword.trim().toLowerCase()
  const matching = rows.filter(
    (row) =>
      !search || [row.flowCode, row.flowName].some((value) => value?.toLowerCase().includes(search))
  )
  const published = matching.filter((row) => row.isPublish === 1).length
  return {
    counts: { all: matching.length, published, unpublished: matching.length - published },
    rows:
      status === 'all'
        ? matching
        : matching.filter((row) => (row.isPublish === 1) === (status === 'published'))
  }
}

export function candidateToken(candidate: Candidate): string {
  const { type, value } = candidate
  if (type === 'initiator' || type === 'deptLeader') return type
  const id = String(value ?? '').trim()
  return id && ['user', 'role', 'dept'].includes(type) ? `${type}:${id}` : ''
}

export interface PublishIssue {
  code:
    | 'codeRequired'
    | 'codeInvalid'
    | 'nameRequired'
    | 'nodesRequired'
    | 'nodeRequired'
    | 'duplicateNode'
    | 'candidateRequired'
    | 'candidateIncomplete'
    | 'duplicateCandidate'
    | 'newVersion'
  severity: 'error' | 'warning'
  nodeIndex?: number
  candidateIndex?: number
}

export function validateFlowDefForPublish(
  design: Design,
  existingDefs: readonly Definition[] = []
) {
  const issues: PublishIssue[] = []
  const issue = (
    code: PublishIssue['code'],
    nodeIndex?: number,
    severity: PublishIssue['severity'] = 'error',
    candidateIndex?: number
  ) => issues.push({ code, nodeIndex, severity, candidateIndex })
  const flowCode = design.flowCode.trim()
  if (!flowCode) issue('codeRequired')
  else if (!/^[A-Za-z][A-Za-z0-9_]*$/.test(flowCode)) issue('codeInvalid')
  else if (existingDefs.some((row) => row.flowCode === flowCode))
    issue('newVersion', undefined, 'warning')
  if (!design.flowName.trim()) issue('nameRequired')
  if (!design.nodes.length) issue('nodesRequired')
  const names = new Set<string>()
  design.nodes.forEach((node, index) => {
    const name = node.name.trim()
    if (!name) issue('nodeRequired', index)
    else if (names.has(name)) issue('duplicateNode', index, 'warning')
    names.add(name)
    const tokens = node.candidates
      .map((candidate, candidateIndex) => {
        const token = candidateToken(candidate)
        if (!token) issue('candidateIncomplete', index, 'error', candidateIndex)
        return token
      })
      .filter(Boolean)
    if (!tokens.length) issue('candidateRequired', index)
    if (new Set(tokens).size !== tokens.length) issue('duplicateCandidate', index)
  })
  const errors = issues.filter((item) => item.severity === 'error').length
  return { valid: errors === 0, errors, warnings: issues.length - errors, issues }
}
