/**
 * AI 流 foreach / parallel 契约（对齐 boot AiFlowControlConstants / AiFlowExecutor）。
 * 设计器 P0：属性面板有序 nodeId，不做画布子框；禁嵌套 foreach/parallel。
 */

export const TYPE_FOREACH = 'foreach'
export const TYPE_PARALLEL = 'parallel'

export const FOREACH_DEFAULT_MAX_ITERATIONS = 20
export const FOREACH_HARD_MAX_ITERATIONS = 100
export const PARALLEL_DEFAULT_MAX_BRANCHES = 8
export const PARALLEL_HARD_MAX_BRANCHES = 16
export const DEFAULT_TIMEOUT_MS = 120_000
export const MAX_TIMEOUT_MS = 300_000

export const AGG_ARRAY = 'array'
export const AGG_LAST = 'last'
export const AGG_NONE = 'none'
export const ON_FAIL_CONTINUE = 'continue'
export const ON_FAIL_ABORT = 'abort'

export const ERR_FOREACH_INPUT_NOT_ARRAY = 'AI_FOREACH_INPUT_NOT_ARRAY'
export const ERR_FOREACH_MAX_ITERATIONS = 'AI_FOREACH_MAX_ITERATIONS'
export const ERR_FOREACH_TIMEOUT = 'AI_FOREACH_TIMEOUT'
export const ERR_FOREACH_BODY_INVALID = 'AI_FOREACH_BODY_INVALID'
export const ERR_FOREACH_ITEM_ERROR = 'AI_FOREACH_ITEM_ERROR'
export const ERR_PARALLEL_BRANCH_INVALID = 'AI_PARALLEL_BRANCH_INVALID'
export const ERR_PARALLEL_TIMEOUT = 'AI_PARALLEL_TIMEOUT'
export const ERR_PARALLEL_BRANCH_FAILED = 'AI_PARALLEL_BRANCH_FAILED'

export type ParallelBranch = {
  id: string
  label?: string
  bodyNodeIds: string[]
  outputVar?: string
}

export function flowRecord(value: unknown): value is Record<string, unknown> {
  return value !== null && typeof value === 'object' && !Array.isArray(value)
}

function textValue(value: unknown): string {
  return typeof value === 'string' ? value.trim() : ''
}

export function flowNodeType(value: unknown): string {
  return textValue(value).toLowerCase()
}

export function isControlType(type: unknown): boolean {
  const t = flowNodeType(type)
  return t === TYPE_FOREACH || t === TYPE_PARALLEL
}

function numberValue(value: unknown): number {
  return typeof value === 'number' || typeof value === 'string' ? Number(value) : NaN
}

function limit(value: unknown, fallback: number, max: number): number {
  const n = numberValue(value)
  return Number.isFinite(n) && n >= 1 ? Math.min(Math.floor(n), max) : fallback
}

function exceedsLimit(value: unknown, max: number): boolean {
  if (value == null || value === '') return false
  const n = numberValue(value)
  return !Number.isInteger(n) || n < 0 || n > max
}

export function clampMaxIterations(configured: number): number {
  return limit(configured, FOREACH_DEFAULT_MAX_ITERATIONS, FOREACH_HARD_MAX_ITERATIONS)
}

export function clampMaxBranches(configured: number): number {
  return limit(configured, PARALLEL_DEFAULT_MAX_BRANCHES, PARALLEL_HARD_MAX_BRANCHES)
}

export function clampTimeoutMs(timeoutMs: number): number {
  return limit(timeoutMs, DEFAULT_TIMEOUT_MS, MAX_TIMEOUT_MS)
}

/** 有序合并：保留旧序，再追加新选 */
export function syncOrderedIds(prev: string[] | undefined, next: string[]): string[] {
  const pending = new Set(next)
  const kept = (prev ?? []).filter((id) => pending.delete(id))
  return [...kept, ...pending]
}

export function defaultForeachData(): Record<string, unknown> {
  return {
    type: TYPE_FOREACH,
    inputPath: '',
    itemVar: 'item',
    indexVar: 'index',
    maxIterations: FOREACH_DEFAULT_MAX_ITERATIONS,
    timeoutMs: DEFAULT_TIMEOUT_MS,
    aggregate: AGG_ARRAY,
    onItemFailure: ON_FAIL_CONTINUE,
    bodyMode: 'nodeIds',
    bodyNodeIds: [] as string[],
    outputVar: 'foreachResults'
  }
}

export function defaultParallelData(): Record<string, unknown> {
  return {
    type: TYPE_PARALLEL,
    waitAll: true,
    onBranchFailure: ON_FAIL_CONTINUE,
    maxBranches: PARALLEL_DEFAULT_MAX_BRANCHES,
    timeoutMs: DEFAULT_TIMEOUT_MS,
    branches: [
      { id: 'b1', label: '', bodyNodeIds: [] as string[], outputVar: 'branch_b1' },
      { id: 'b2', label: '', bodyNodeIds: [] as string[], outputVar: 'branch_b2' }
    ] as ParallelBranch[]
  }
}

export function defaultDataForType(type: string): Record<string, unknown> {
  if (type === TYPE_FOREACH) return defaultForeachData()
  if (type === TYPE_PARALLEL) return defaultParallelData()
  return {
    type,
    prompt: '',
    text: '',
    url: '',
    sql: '',
    knowledgeId: '',
    expression: '',
    value: 'true',
    outputVar: ''
  }
}

export type FlowNodeLike = {
  id: string
  data?: { type?: string; label?: unknown; [k: string]: unknown }
}

/** 可选 body 节点：排除自身与 foreach/parallel（禁嵌套） */
export function bodyCandidateNodes(
  nodes: FlowNodeLike[],
  selfId: string | undefined
): FlowNodeLike[] {
  return nodes.filter((n) => n.id !== selfId && !isControlType(n.data?.type))
}

export type ControlValidateMsg = {
  code: string
  /** i18n key（aiAppDesign.*），toast 走 t，不硬编码中文 */
  messageKey: string
  params?: Record<string, string | number>
}

function nodeId(value: unknown): string {
  return typeof value === 'number' && Number.isFinite(value) ? String(value) : textValue(value)
}

function asStringArray(value: unknown): string[] {
  return Array.isArray(value) ? value.map(nodeId).filter(Boolean) : []
}

export function readBranches(data: Record<string, unknown>): ParallelBranch[] {
  const raw: unknown[] = Array.isArray(data.branches) ? data.branches : []
  return raw.map((entry) => {
    const branch = flowRecord(entry) ? entry : {}
    const nested = flowRecord(branch.data) ? branch.data : {}
    return {
      id: nodeId(branch.id),
      label: typeof branch.label === 'string' ? branch.label : '',
      bodyNodeIds: asStringArray(branch.bodyNodeIds ?? nested.bodyNodeIds),
      outputVar: textValue(branch.outputVar)
    }
  })
}

/** 收集 foreach/parallel 引用的 body 节点 id（画布可无边，不算孤立） */
export function collectControlBodyNodeIds(nodes: FlowNodeLike[]): Set<string> {
  const ids = new Set<string>()
  for (const n of nodes) {
    const type = flowNodeType(n.data?.type)
    const data = n.data ?? {}
    if (type === TYPE_FOREACH) {
      for (const id of asStringArray(data.bodyNodeIds)) ids.add(id)
    } else if (type === TYPE_PARALLEL) {
      for (const b of readBranches(data)) {
        for (const id of b.bodyNodeIds) ids.add(id)
      }
    }
  }
  return ids
}

/**
 * 孤立节点：无入/无出边，且不是 start/end，且不是控制节点 body 引用。
 * 对齐 boot lab：body 仅靠 bodyNodeIds 挂接、无 edges。
 */
export function findLooseFlowNodes(
  nodes: FlowNodeLike[],
  edges: Array<{ source: string; target: string }>
): FlowNodeLike[] {
  const bodyIds = collectControlBodyNodeIds(nodes)
  const ids = new Set(nodes.map((node) => node.id))
  const incoming = new Set<string>()
  const outgoing = new Set<string>()
  for (const { source, target } of edges) {
    if (!ids.has(source) || !ids.has(target)) continue
    incoming.add(target)
    outgoing.add(source)
  }
  const loose = new Set<FlowNodeLike>()
  for (const node of nodes) {
    if (bodyIds.has(node.id)) continue
    const type = flowNodeType(node.data?.type)
    if (
      (type !== 'start' && !incoming.has(node.id)) ||
      (type !== 'end' && !outgoing.has(node.id))
    ) {
      loose.add(node)
    }
  }
  return [...loose]
}

/**
 * 保存前校验 foreach/parallel；返回首个错误（code 对齐 boot）。
 * messageKey 供界面 i18n；缺 inputPath 与运行时「非数组」共用 AI_FOREACH_INPUT_NOT_ARRAY（boot 同码）。
 */
export function validateControlNode(
  node: FlowNodeLike,
  nodesById: Map<string, FlowNodeLike>
): ControlValidateMsg | null {
  const type = flowNodeType(node.data?.type)
  const data = node.data ?? {}
  if (type === TYPE_FOREACH) {
    const inputPath = textValue(data.inputPath)
    if (!inputPath) {
      return {
        code: ERR_FOREACH_INPUT_NOT_ARRAY,
        messageKey: 'aiAppDesign.errCtrlMissingInputPath'
      }
    }
    const bodyIds = asStringArray(data.bodyNodeIds)
    if (!bodyIds.length) {
      return { code: ERR_FOREACH_BODY_INVALID, messageKey: 'aiAppDesign.errCtrlEmptyBody' }
    }
    const nest = checkBodyNoNest(node.id, bodyIds, nodesById)
    if (nest) return { code: ERR_FOREACH_BODY_INVALID, ...nest }
    if (exceedsLimit(data.maxIterations, FOREACH_HARD_MAX_ITERATIONS)) {
      return {
        code: ERR_FOREACH_MAX_ITERATIONS,
        messageKey: 'aiAppDesign.errCtrlMaxIterations',
        params: { n: FOREACH_HARD_MAX_ITERATIONS }
      }
    }
    if (exceedsLimit(data.timeoutMs, MAX_TIMEOUT_MS)) {
      return {
        code: ERR_FOREACH_TIMEOUT,
        messageKey: 'aiAppDesign.errCtrlTimeout',
        params: { n: MAX_TIMEOUT_MS }
      }
    }
    return null
  }
  if (type === TYPE_PARALLEL) {
    const branches = readBranches(data)
    const maxBranches = clampMaxBranches(numberValue(data.maxBranches))
    if (branches.length < 2) {
      return {
        code: ERR_PARALLEL_BRANCH_INVALID,
        messageKey: 'aiAppDesign.errCtrlParallelMinBranches'
      }
    }
    if (
      branches.length > PARALLEL_HARD_MAX_BRANCHES ||
      exceedsLimit(data.maxBranches, PARALLEL_HARD_MAX_BRANCHES)
    ) {
      return {
        code: ERR_PARALLEL_BRANCH_INVALID,
        messageKey: 'aiAppDesign.errCtrlParallelHardBranches',
        params: { n: PARALLEL_HARD_MAX_BRANCHES }
      }
    }
    if (branches.length > maxBranches) {
      return {
        code: ERR_PARALLEL_BRANCH_INVALID,
        messageKey: 'aiAppDesign.errCtrlParallelMaxBranches',
        params: { n: maxBranches }
      }
    }
    const seen = new Set<string>()
    for (const b of branches) {
      if (!b.id) {
        return {
          code: ERR_PARALLEL_BRANCH_INVALID,
          messageKey: 'aiAppDesign.errCtrlBranchIdEmpty'
        }
      }
      if (seen.has(b.id)) {
        return {
          code: ERR_PARALLEL_BRANCH_INVALID,
          messageKey: 'aiAppDesign.errCtrlBranchIdDup',
          params: { id: b.id }
        }
      }
      seen.add(b.id)
      if (!b.bodyNodeIds.length) {
        return {
          code: ERR_PARALLEL_BRANCH_INVALID,
          messageKey: 'aiAppDesign.errCtrlBranchBodyEmpty',
          params: { id: b.id }
        }
      }
      const nest = checkBodyNoNest(node.id, b.bodyNodeIds, nodesById)
      if (nest) return { code: ERR_PARALLEL_BRANCH_INVALID, ...nest }
    }
    if (exceedsLimit(data.timeoutMs, MAX_TIMEOUT_MS)) {
      return {
        code: ERR_PARALLEL_TIMEOUT,
        messageKey: 'aiAppDesign.errCtrlTimeout',
        params: { n: MAX_TIMEOUT_MS }
      }
    }
    return null
  }
  return null
}

function checkBodyNoNest(
  ownerId: string,
  bodyIds: string[],
  nodesById: Map<string, FlowNodeLike>
): Pick<ControlValidateMsg, 'messageKey' | 'params'> | null {
  for (const id of bodyIds) {
    if (id === ownerId) return { messageKey: 'aiAppDesign.errCtrlBodyNest', params: { id } }
    const n = nodesById.get(id)
    if (!n) return { messageKey: 'aiAppDesign.errCtrlBodyMissing', params: { id } }
    if (isControlType(n.data?.type))
      return { messageKey: 'aiAppDesign.errCtrlBodyNest', params: { id } }
  }
  return null
}

/** 规范化写入 DSL 的 data（补默认、钳位） */
export function normalizeControlData(
  type: string | undefined,
  data: Record<string, unknown> | undefined
): Record<string, unknown> {
  const t = flowNodeType(type || data?.type)
  const d = { ...(data || {}) }
  if (t === TYPE_FOREACH) {
    d.type = TYPE_FOREACH
    d.inputPath = textValue(d.inputPath)
    d.itemVar = textValue(d.itemVar) || 'item'
    d.indexVar = textValue(d.indexVar) || 'index'
    d.maxIterations = clampMaxIterations(numberValue(d.maxIterations))
    d.timeoutMs = clampTimeoutMs(numberValue(d.timeoutMs))
    const agg = flowNodeType(d.aggregate)
    d.aggregate = [AGG_ARRAY, AGG_LAST, AGG_NONE].includes(agg) ? agg : AGG_ARRAY
    const onFail = flowNodeType(d.onItemFailure)
    d.onItemFailure = onFail === ON_FAIL_ABORT ? ON_FAIL_ABORT : ON_FAIL_CONTINUE
    d.bodyMode = 'nodeIds'
    d.bodyNodeIds = asStringArray(d.bodyNodeIds)
    d.outputVar = textValue(d.outputVar) || 'foreachResults'
    return d
  }
  if (t === TYPE_PARALLEL) {
    d.type = TYPE_PARALLEL
    d.waitAll = true // P0 boot 唯一 waitAll，面板禁用不可关
    d.onBranchFailure = ON_FAIL_CONTINUE
    d.maxBranches = clampMaxBranches(numberValue(d.maxBranches))
    d.timeoutMs = clampTimeoutMs(numberValue(d.timeoutMs))
    const branches = readBranches(d)
    d.branches = branches.length
      ? branches.map((branch, index) => {
          const id = branch.id || `b${index + 1}`
          return { ...branch, id, outputVar: branch.outputVar || `branch_${id}` }
        })
      : defaultParallelData().branches
    return d
  }
  return d
}

export type ControlNodeOutput = {
  nodeId: string
  nodeType: string
  status?: string
  truncated?: boolean
  partial?: boolean
  iterations?: unknown[]
  branches?: unknown[]
  parallelResults?: Record<string, unknown>
  inputCount?: number
  ranCount?: number
  errorCode?: string
  output?: string
  raw?: unknown
}

function count(value: unknown) {
  return typeof value === 'number' && Number.isSafeInteger(value) && value >= 0 ? value : undefined
}

function parseOutput(value: unknown): Record<string, unknown> {
  if (typeof value === 'string') {
    try {
      value = JSON.parse(value)
    } catch {
      return {}
    }
  }
  return flowRecord(value) ? value : {}
}

/** 运行失败时 outputJson 可能为空，仍保留节点本身的状态和错误码。 */
export function extractControlOutputs(nodes: readonly unknown[]): ControlNodeOutput[] {
  const out: ControlNodeOutput[] = []
  if (!Array.isArray(nodes)) return out
  for (const n of nodes) {
    if (!flowRecord(n)) continue
    const nodeType = flowNodeType(n.nodeType) || flowNodeType(n.type)
    if (!isControlType(nodeType)) continue
    const parsed = parseOutput(n.outputJson)
    out.push({
      nodeId: nodeId(n.nodeId),
      nodeType,
      status: textValue(n.status) || textValue(parsed.status) || undefined,
      truncated: parsed.truncated === true,
      partial: parsed.partial === true,
      iterations: Array.isArray(parsed.iterations) ? parsed.iterations : undefined,
      branches: Array.isArray(parsed.branches) ? parsed.branches : undefined,
      parallelResults: flowRecord(parsed.parallelResults) ? parsed.parallelResults : undefined,
      inputCount: count(parsed.inputCount),
      ranCount: count(parsed.ranCount),
      errorCode: textValue(n.errorCode) || textValue(parsed.errorCode) || undefined,
      output: typeof parsed.output === 'string' ? parsed.output : undefined,
      raw: parsed
    })
  }
  return out
}

/** DEV + 显式 true 才启用本地假数据（默认关） */
export function isAiFlowControlMockEnabled(
  env: { DEV?: boolean; VITE_AI_FLOW_CONTROL_MOCK?: string } = import.meta.env as {
    DEV?: boolean
    VITE_AI_FLOW_CONTROL_MOCK?: string
  }
): boolean {
  return (
    Boolean(env.DEV) &&
    String(env.VITE_AI_FLOW_CONTROL_MOCK ?? '')
      .trim()
      .toLowerCase() === 'true'
  )
}
