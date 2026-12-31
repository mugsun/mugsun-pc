import {
  collectControlBodyNodeIds,
  findLooseFlowNodes,
  validateControlNode,
  type FlowNodeLike
} from './flowControl'

export type WorkflowIssueSeverity = 'error' | 'warning'
export type WorkflowIssueCode =
  | 'MISSING_START'
  | 'MULTIPLE_START'
  | 'MISSING_END'
  | 'MULTIPLE_END'
  | 'ORPHAN_NODE'
  | 'UNREACHABLE_NODE'
  | 'CYCLE_DETECTED'
  | 'MISSING_REQUIRED_INPUT'
  | 'CONTROL_INVALID'
  | 'UNBOUND_VARIABLE'

export interface WorkflowDiagnosticIssue {
  id: string
  code: WorkflowIssueCode
  severity: WorkflowIssueSeverity
  nodeId?: string
  nodeLabel?: string
  field?: string
  messageKey: string
  params?: Record<string, string | number>
}

export interface WorkflowValidationReport {
  issues: WorkflowDiagnosticIssue[]
  errorCount: number
  warningCount: number
  hasBlockingErrors: boolean
}

const requiredFields = new Map(
  Object.entries({
    llm: 'prompt',
    optimize: 'prompt',
    extract: 'prompt',
    text: 'text',
    http: 'url',
    db: 'sql',
    rag: 'knowledgeId',
    switch: 'expression',
    foreach: 'inputPath'
  })
)
const builtins = ['input', 'query', 'sys', 'item', 'index', 'user', 'context', 'env']
const nodeType = (node: FlowNodeLike) => String(node.data?.type ?? '').toLowerCase()

function declaredVariables(nodes: FlowNodeLike[]) {
  const names = new Set(builtins)
  function declare(value: unknown) {
    if (typeof value === 'string' && value.trim()) names.add(value.trim().split('.')[0])
  }
  for (const node of nodes) {
    declare(node.data?.outputVar)
    const branches = node.data?.branches
    if (nodeType(node) === 'parallel' && Array.isArray(branches)) {
      for (const branch of branches) declare(branch?.outputVar)
    }
  }
  return names
}

// A reference can also occur inside nested request parameters or a list of messages.
function references(data: unknown, visit: (field: string, name: string) => void) {
  const seen = new WeakSet<object>()
  function scan(value: unknown, path: string) {
    if (typeof value === 'string') {
      const roots = new Set<string>()
      for (const match of value.matchAll(/\{\{\s*([\w-]+)(?:\.[\w-]+)*\s*\}\}/g)) {
        roots.add(match[1])
      }
      for (const name of roots) visit(path, name)
    } else if (value && typeof value === 'object' && !seen.has(value)) {
      seen.add(value)
      for (const [key, child] of Object.entries(value)) scan(child, path ? path + '.' + key : key)
    }
  }
  scan(data, '')
}

// Only edges to the current (grey) path close a cycle. A shared DAG tail is already black.
function cycleEntries(graph: Map<string, string[]>) {
  const color = new Map<string, 'grey' | 'black'>()
  const reported = new Set<string>()
  const entries: string[] = []
  for (const id of graph.keys()) {
    if (color.has(id)) continue
    const stack = [{ id, index: 0 }]
    color.set(id, 'grey')
    while (stack.length) {
      const frame = stack[stack.length - 1]
      const next = graph.get(frame.id)?.[frame.index++]
      if (next === undefined) {
        color.set(frame.id, 'black')
        stack.pop()
      } else if (color.get(next) === 'grey') {
        const start = stack.findIndex((item) => item.id === next)
        const key = JSON.stringify(
          stack
            .slice(start)
            .map((item) => item.id)
            .sort()
        )
        if (!reported.has(key)) entries.push(next)
        reported.add(key)
      } else if (!color.has(next)) {
        color.set(next, 'grey')
        stack.push({ id: next, index: 0 })
      }
    }
  }
  return entries
}

export function validateWorkflowGraph(
  nodes: FlowNodeLike[],
  edges: { source: string; target: string }[],
  resolveLabel: (node: FlowNodeLike) => string
): WorkflowValidationReport {
  const issues: WorkflowDiagnosticIssue[] = []
  const byId = new Map(nodes.map((node) => [node.id, node]))
  const graph = new Map(nodes.map(({ id }) => [id, [] as string[]]))
  const links = edges.filter(({ source, target }) => byId.has(source) && byId.has(target))
  for (const { source, target } of links) graph.get(source)?.push(target)
  function add(
    code: WorkflowIssueCode,
    severity: WorkflowIssueSeverity,
    node?: FlowNodeLike,
    field?: string,
    params?: WorkflowDiagnosticIssue['params'],
    messageKey = 'c5AiStudio.workflow.' + code
  ) {
    issues.push({
      id: [code, node?.id, field, issues.length].join(':'),
      code,
      severity,
      nodeId: node?.id,
      nodeLabel: node && (resolveLabel(node) || node.id),
      field,
      params,
      messageKey
    })
  }

  const starts = nodes.filter((node) => nodeType(node) === 'start')
  const ends = nodes.filter((node) => nodeType(node) === 'end')
  if (!starts.length) add('MISSING_START', 'error')
  if (starts.length > 1)
    add('MULTIPLE_START', 'error', starts[1], undefined, { count: starts.length })
  if (!ends.length) add('MISSING_END', 'error')
  if (ends.length > 1) add('MULTIPLE_END', 'error', ends[1], undefined, { count: ends.length })

  for (const node of findLooseFlowNodes(nodes, links)) add('ORPHAN_NODE', 'error', node)
  const declared = declaredVariables(nodes)
  for (const node of nodes) {
    const type = nodeType(node)
    const field = requiredFields.get(type)
    if (field && !String(node.data?.[field] ?? '').trim()) {
      add('MISSING_REQUIRED_INPUT', 'error', node, field, { field })
    }
    if (type === 'foreach' || type === 'parallel') {
      const invalid = validateControlNode(node, byId)
      if (invalid && invalid.messageKey !== 'aiAppDesign.errCtrlMissingInputPath') {
        add('CONTROL_INVALID', 'error', node, undefined, invalid.params, invalid.messageKey)
      }
    }
  }
  if (starts.length && links.length) {
    const reachable = new Set(starts.map(({ id }) => id))
    for (const id of reachable) {
      for (const target of graph.get(id) ?? []) reachable.add(target)
    }
    const body = collectControlBodyNodeIds(nodes)
    for (const node of nodes) {
      if (!reachable.has(node.id) && !body.has(node.id)) add('UNREACHABLE_NODE', 'warning', node)
    }
  }
  for (const id of cycleEntries(graph)) add('CYCLE_DETECTED', 'warning', byId.get(id))
  for (const node of nodes) {
    references(node.data, (field, name) => {
      if (!declared.has(name)) add('UNBOUND_VARIABLE', 'warning', node, field, { field, name })
    })
  }
  const errorCount = issues.filter((issue) => issue.severity === 'error').length
  return {
    issues,
    errorCount,
    warningCount: issues.length - errorCount,
    hasBlockingErrors: errorCount > 0
  }
}
