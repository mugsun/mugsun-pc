import request, { getAuthTransportContext, type AuthTransportContext } from '@/utils/http'
import { mergeAbortSignals } from '@/utils/http/retry'
import { readSseFrames, type SseFrame } from './sse'
import { $t } from '@/locales'
import { TRACE_HEADER } from './views/shared/traceId'

export type AiSessionInput = Omit<ApiEntity<'AiSession'>, 'modelId'> & { modelId?: ApiId | null }
export type AiSessionRow = AiSessionInput & { id: ApiId }
export type AiMessageRow = ApiEntity<'AiMessage'> & {
  role: 'user' | 'assistant' | 'system'
  content: string
  modelName?: string
  tokens?: number
  durationMs?: number
  refs?: KbHit[]
}
type AiList<T> = T[] | { records: T[] }
export type AiChatInput = {
  sessionId?: ApiId | null
  modelId?: ApiId | null
  messageId?: ApiId
  requestId?: string
  content?: string
  prompt?: string
  knowledgeId?: ApiId
} & ApiRecord
export type AiAppInput = { id: ApiId; dsl?: string; dslJson?: string; input?: unknown } & ApiRecord
export type AiRunNode = {
  nodeId?: string
  node_id?: string
  nodeType?: string
  node_type?: string
  outputJson?: string | ApiRecord
  output_json?: string | ApiRecord
}
export type AiRunResult = {
  runId?: ApiId
  output?: unknown
  message?: string
  nodes?: AiRunNode[]
  controlOutputs?: ApiRecord
}
export type AiShare = { url?: string; token?: string; shareToken?: string; shareUrl?: string }
export type AiTestResult = {
  ok?: boolean
  success?: boolean
  message?: string
  latencyMs?: number
  errorSummary?: string
}
export type AiTrend = {
  date?: string
  day?: string
  count?: number
  tokens?: number
  totalTokens?: number
  amount?: number
}
export type KbHit = {
  id?: ApiId
  content?: string
  score?: number
  source?: string
  fileName?: string
}
export type KbTestResult = AiTestResult & {
  hits?: KbHit[]
  records?: KbHit[]
  vectorAvailable?: boolean
  count?: number
}
export type VectorStats = {
  total?: number
  pending?: number
  success?: number
  failed?: number
  progress?: number
  message?: string
  vectorAvailable?: boolean
}
export type DatasetQuestion = (
  { datasetId: ApiId; id?: ApiId } | { datasetId?: ApiId; id: ApiId }
) & { question: string } & ApiRecord
export type DatasetAnswer = {
  sql?: string
  rows?: ApiRecord[]
  columns?: string[]
  message?: string
  analysis?: string
  suggestion?: string
}
export type DatasetTable = ApiEntity<'AiDatasetTable'> & {
  name?: string
  comment?: string
  columns?: ApiRecord[]
}
export type AiGenerationInput = {
  modelId?: ApiId | null
  prompt?: string
  content?: string
  topic?: string
  title?: string
  subtitle?: string
  extra?: string
  width?: number
  height?: number
  style?: string
  category?: string
} & ApiRecord

export type AiId = ApiId

/** 仅显式终止帧表示成功。没有 onInterrupted 的旧调用方通过 onError 收尾。 */
export interface AiSseHandlers {
  onChunk?: (text: string, id?: string) => void
  onThink?: (text: string, id?: string) => void
  onUsage?: (usage: Record<string, unknown>) => void
  onRefs?: (refs: unknown) => void
  onDone?: (payload?: unknown) => void
  onInterrupted?: () => void
  onError?: (message: string) => void
  onEvent?: (event: string, data: string, lastEventId?: string) => void
}

function dispatchSseFrame(frame: SseFrame, handlers: AiSseHandlers): boolean {
  const { event, data } = frame
  const parsed = tryParseJson(data)
  const offset = parsed && typeof parsed === 'object' && 'offset' in parsed ? parsed.offset : null
  const id =
    frame.id ??
    (typeof offset === 'string' || Number.isSafeInteger(offset) ? String(offset) : undefined)
  if (event === 'error') {
    handlers.onError?.(extractSseText(parsed, data, 'message') || data || 'error')
    return true
  }
  if (event === 'done' || event === 'complete' || data === '[DONE]') {
    handlers.onDone?.(parsed ?? data)
    return true
  }
  switch (event) {
    case 'message':
    case 'chunk':
      handlers.onChunk?.(extractSseText(parsed, data, 'content'), id)
      break
    case 'think':
      handlers.onThink?.(extractSseText(parsed, data, 'content'), id)
      break
    case 'usage':
      handlers.onUsage?.(
        parsed && typeof parsed === 'object' ? (parsed as Record<string, unknown>) : { raw: data }
      )
      break
    case 'refs':
      handlers.onRefs?.(parsed ?? data)
      break
  }
  return false
}

async function streamFailure(response: Response): Promise<string> {
  try {
    const parsed = tryParseJson(await response.text())
    if (parsed && typeof parsed === 'object' && 'msg' in parsed) {
      if (typeof parsed.msg === 'string' && parsed.msg.trim()) return parsed.msg
    }
  } catch {
    // 读不到正文时用状态说明。
  }
  return response.statusText || `HTTP ${response.status}`
}

/** 首次 401 仅在读取 SSE 正文前重放一次。流中断后由用户选择回放。 */
export async function consumeAiSse(
  url: string,
  body: Record<string, unknown> | undefined,
  handlers: AiSseHandlers,
  method: 'POST' | 'GET' = 'POST',
  lastEventId?: string
): Promise<AbortController> {
  const controller = new AbortController()
  const auth = getAuthTransportContext()
  const payload = method === 'POST' && body ? JSON.stringify(body) : undefined
  const { signal, cleanup } = mergeAbortSignals(controller.signal, auth.signal)
  const path = url.startsWith('/') ? url : `/${url}`
  const endpoint = /^https?:\/\//i.test(url)
    ? url
    : `${auth.baseURL.replace(/\/+$/, '')}/api${path.replace(/^\/api(?=\/|$)/, '')}`
  const open = (context: AuthTransportContext) =>
    fetch(endpoint, {
      method,
      body: payload,
      signal,
      credentials: context.credentials,
      headers: {
        Accept: 'text/event-stream',
        ...(method === 'POST' ? { 'Content-Type': 'application/json' } : {}),
        ...(lastEventId ? { 'Last-Event-ID': lastEventId } : {}),
        ...context.headers
      }
    })

  // 终止回调本身也可能同步切换会话。先记录终态，避免随后重复报告中断。
  let settled = false
  const finish = (notify: () => void) => {
    if (settled || signal.aborted) return
    settled = true
    notify()
  }
  const fail = (message: string) => finish(() => handlers.onError?.(message))
  const callbacks: AiSseHandlers = {
    ...handlers,
    onError: fail,
    onDone: (payload) => finish(() => handlers.onDone?.(payload))
  }
  const endSession = () => {
    if (settled || controller.signal.aborted) return
    settled = true
    controller.abort(auth.signal.reason)
    handlers.onInterrupted?.()
  }
  auth.signal.addEventListener('abort', endSession, { once: true })
  void (async () => {
    try {
      let response = await open(auth)
      if (response.status === 401 && !signal.aborted) {
        void response.body?.cancel().catch(() => {})
        await auth.ensureFreshToken()
        if (signal.aborted) return
        response = await open(getAuthTransportContext())
      }
      if (signal.aborted) {
        void response.body?.cancel().catch(() => {})
        return
      }
      const type = response.headers.get('content-type')?.split(';')[0].trim().toLowerCase()
      if (!response.ok && type === 'text/event-stream') {
        // 非成功状态的流可能永不关闭，不能用 text() 等待整个响应体。
        void response.body?.cancel().catch(() => {})
        fail(response.statusText || `HTTP ${response.status}`)
        return
      }
      if (!response.ok || !response.body || type !== 'text/event-stream') {
        fail(await streamFailure(response))
        return
      }
      for await (const frame of readSseFrames(response.body, signal)) {
        if (signal.aborted) return
        handlers.onEvent?.(frame.event, frame.data, frame.lastEventId)
        if (signal.aborted || dispatchSseFrame(frame, callbacks)) return
      }
      finish(() => {
        if (handlers.onInterrupted) handlers.onInterrupted()
        else handlers.onError?.($t('aiApi.sseAborted'))
      })
    } catch (error: unknown) {
      fail(aiErrorInfo(error)?.message || $t('aiApi.sseAborted'))
    } finally {
      auth.signal.removeEventListener('abort', endSession)
      cleanup()
    }
  })()
  return controller
}

function aiErrorInfo(error: unknown) {
  if (!error || typeof error !== 'object') return
  return {
    name: 'name' in error ? error.name : undefined,
    message: 'message' in error && typeof error.message === 'string' ? error.message : undefined
  }
}

function tryParseJson(data: string): unknown {
  if (!data || (data[0] !== '{' && data[0] !== '[')) return undefined
  try {
    return JSON.parse(data)
  } catch {
    return undefined
  }
}

function extractSseText(parsed: unknown, raw: string, field: string): string {
  if (parsed && typeof parsed === 'object' && parsed !== null && field in (parsed as object)) {
    const v = (parsed as Record<string, unknown>)[field]
    return v == null ? '' : String(v)
  }
  // 非 JSON 时回退原文（兼容纯文本 chunk）
  return raw
}

// ===== 大模型 =====
export function fetchAiModelPage(params: ApiPageQuery & { modelType?: string; name?: string }) {
  return request.get<ApiPageResult<ApiRow<'AiModel'> & { modelName: string }>>({
    url: '/api/system/ai/model/page',
    params
  })
}
export function fetchSaveAiModel(data: ApiEntity<'AiModel'>) {
  return request.post<ApiEntity<'AiModel'>>({
    url: '/api/system/ai/model/submit',
    data,
    showSuccessMessage: true
  })
}
export function fetchRemoveAiModel(id: AiId) {
  return request.post<void>({
    url: '/api/system/ai/model/remove',
    data: { id },
    showSuccessMessage: true
  })
}
export function fetchDefaultAiModel(id: AiId) {
  return request.post<void>({
    url: '/api/system/ai/model/default',
    data: { id },
    showSuccessMessage: true
  })
}
export interface AiCheckResult {
  ok: boolean
  success: boolean
  latencyMs: number
  provider: string
  model: string
  checkedAt: string
  errorSummary: string
  message: string
}

export interface AiModelCheckResult extends AiCheckResult {
  activateFlag: 0 | 1
}

export interface AiChannelCheckResult extends AiCheckResult {
  sent: boolean
  channelCode: string
  alias: string
  content: string
  httpSent: boolean
  httpStatus: number
  errorCode: string
  httpResp: string
}

// 业务 400 的 R.data 由拦截器保存在 HttpError.data。仅恢复诊断结果，普通错误仍抛给页面。
async function requestCheck<T extends AiCheckResult>(url: string, id: AiId): Promise<T> {
  try {
    return await request.post<T>({ url, data: { id }, showErrorMessage: false })
  } catch (error) {
    const failure = error as { code?: number; data?: Partial<T> }
    const check = failure?.data
    if (
      failure?.code === 400 &&
      check?.ok === false &&
      typeof check.latencyMs === 'number' &&
      typeof check.checkedAt === 'string'
    ) {
      return check as T
    }
    throw error
  }
}

export function fetchTestAiModel(id: AiId) {
  return requestCheck<AiModelCheckResult>('/api/system/ai/model/test', id)
}

// ===== 提示词 =====
export function fetchAiPromptPage(params: ApiPageQuery & { name?: string; category?: string }) {
  return request.get<ApiPageResult<ApiRow<'AiPrompt'>>>({
    url: '/api/system/ai/prompt/page',
    params
  })
}
export function fetchSaveAiPrompt(data: ApiEntity<'AiPrompt'>) {
  return request.post<ApiEntity<'AiPrompt'>>({
    url: '/api/system/ai/prompt/submit',
    data,
    showSuccessMessage: true
  })
}
export function fetchRemoveAiPrompt(id: AiId) {
  return request.post<void>({
    url: '/api/system/ai/prompt/remove',
    data: { id },
    showSuccessMessage: true
  })
}
export function fetchOptimizeAiPrompt(data: { id?: ApiId; content: string }) {
  return request.post<{ content?: string; result?: string; optimized?: string }>({
    url: '/api/system/ai/prompt/optimize',
    data,
    showSuccessMessage: true
  })
}
export function fetchAiPromptVersions(params: { id?: ApiId; promptId?: ApiId }) {
  return request.get<ApiEntity<'AiPrompt'>[]>({ url: '/api/system/ai/prompt/version/list', params })
}
export function fetchRollbackAiPrompt(data: { id: ApiId; version: number }) {
  return request.post<void>({ url: '/api/system/ai/prompt/rollback', data })
}
export function fetchTryAiPrompt(
  data: { id?: ApiId; content?: string; variables?: ApiRecord } & ApiRecord
) {
  return request.post<{ content?: string; result?: string; message?: string }>({
    url: '/api/system/ai/prompt/try',
    data
  })
}

// ===== MCP =====
/**
 * MCP 工具列表。页面自己展示错误态（含错误编号），所以不弹全局 toast；
 * traceId 放进 X-Trace-Id 头，后端沿用它作为本次请求的链路编号。
 */
export function fetchAiMcpPage(
  params: ApiPageQuery & { name?: string; category?: string },
  opts: { traceId?: string } = {}
) {
  return request.get<ApiPageResult<ApiRow<'AiMcpTool'>>>({
    url: '/api/system/ai/mcp/page',
    params,
    showErrorMessage: false,
    headers: opts.traceId ? { [TRACE_HEADER]: opts.traceId } : undefined
  })
}
export function fetchSaveAiMcp(data: ApiEntity<'AiMcpTool'>) {
  return request.post<ApiEntity<'AiMcpTool'>>({
    url: '/api/system/ai/mcp/submit',
    data,
    showSuccessMessage: true
  })
}
export function fetchRemoveAiMcp(id: AiId) {
  return request.post<void>({
    url: '/api/system/ai/mcp/remove',
    data: { id },
    showSuccessMessage: true
  })
}
export function fetchParseAiMcp(data: { id: ApiId }) {
  return request.post<
    AiTestResult & { toolCount?: number; toolsJson?: string | ApiRecord[]; tools?: ApiRecord[] }
  >({
    url: '/api/system/ai/mcp/parse',
    data,
    showSuccessMessage: true
  })
}
export function fetchDebugAiMcp(data: { id: ApiId; prompt: string }) {
  return request.post<AiTestResult & { result?: string; content?: string }>({
    url: '/api/system/ai/mcp/debug',
    data,
    showSuccessMessage: true
  })
}
export function fetchLockAiMcp(data: { id: ApiId; lockFlag: number }) {
  return request.post<void>({
    url: '/api/system/ai/mcp/lock',
    data,
    showSuccessMessage: true
  })
}
export function fetchDefaultAiMcp(id: AiId) {
  return request.post<void>({
    url: '/api/system/ai/mcp/default',
    data: { id },
    showSuccessMessage: true
  })
}
export function fetchAiMcpServerList() {
  return request.get<ApiEntity<'AiMcpTool'>[]>({ url: '/api/system/ai/mcp/server/list' })
}
export function fetchToggleAiMcpServer(data: { id: ApiId; status: number }) {
  return request.post<void>({
    url: '/api/system/ai/mcp/server/toggle',
    data,
    showSuccessMessage: true
  })
}

// ===== 向量库 =====
export function fetchAiVectorPage(params: ApiPageQuery & { name?: string }) {
  return request.get<ApiPageResult<ApiRow<'AiVectorStore'>>>({
    url: '/api/system/ai/vector/page',
    params
  })
}
export function fetchSaveAiVector(data: ApiEntity<'AiVectorStore'>) {
  return request.post<ApiEntity<'AiVectorStore'>>({
    url: '/api/system/ai/vector/submit',
    data,
    showSuccessMessage: true
  })
}
export function fetchRemoveAiVector(id: AiId) {
  return request.post<void>({
    url: '/api/system/ai/vector/remove',
    data: { id },
    showSuccessMessage: true
  })
}
export function fetchTestAiVector(id: AiId) {
  return request.post<AiTestResult>({
    url: '/api/system/ai/vector/test',
    data: { id },
    showSuccessMessage: true
  })
}

// ===== 数据源 =====
export function fetchAiDatasourcePage(params: ApiPageQuery & { name?: string }) {
  return request.get<ApiPageResult<ApiRow<'AiDatasource'>>>({
    url: '/api/system/ai/datasource/page',
    params
  })
}
export function fetchSaveAiDatasource(data: ApiEntity<'AiDatasource'>) {
  return request.post<ApiEntity<'AiDatasource'>>({
    url: '/api/system/ai/datasource/submit',
    data,
    showSuccessMessage: true
  })
}
export function fetchRemoveAiDatasource(id: AiId) {
  return request.post<void>({
    url: '/api/system/ai/datasource/remove',
    data: { id },
    showSuccessMessage: true
  })
}
export function fetchTestAiDatasource(id: AiId) {
  return request.post<AiTestResult>({
    url: '/api/system/ai/datasource/test',
    data: { id },
    showSuccessMessage: true
  })
}
export function fetchAiDatasourceTables(id: AiId) {
  return request.get<string[]>({ url: '/api/system/ai/datasource/tables', params: { id } })
}

// ===== 消息渠道 =====
export function fetchAiChannelPage(params: ApiPageQuery & { alias?: string }) {
  return request.get<ApiPageResult<ApiRow<'AiChannelBind'>>>({
    url: '/api/system/ai/channel/page',
    params
  })
}
export function fetchSaveAiChannel(data: ApiEntity<'AiChannelBind'>) {
  return request.post<ApiEntity<'AiChannelBind'>>({
    url: '/api/system/ai/channel/submit',
    data,
    showSuccessMessage: true
  })
}
export function fetchRemoveAiChannel(id: AiId) {
  return request.post<void>({
    url: '/api/system/ai/channel/remove',
    data: { id },
    showSuccessMessage: true
  })
}
export function fetchDebugAiChannel(id: AiId) {
  return requestCheck<AiChannelCheckResult>('/api/system/ai/channel/debug', id)
}

// ===== 会话 / 对话 =====
export function fetchAiSessionPage(params: ApiPageQuery & { source?: string }) {
  return request.get<ApiPageResult<AiSessionRow>>({ url: '/api/system/ai/session/page', params })
}
export function fetchSaveAiSession(data: AiSessionInput) {
  return request.post<AiSessionRow>({
    url: '/api/system/ai/session/submit',
    data,
    showSuccessMessage: true
  })
}
export function fetchRemoveAiSession(id: AiId) {
  return request.post<void>({
    url: '/api/system/ai/session/remove',
    data: { id },
    showSuccessMessage: true
  })
}
export function fetchClearAiSession(id: AiId) {
  return request.post<void>({
    url: '/api/system/ai/session/clear',
    data: { id },
    showSuccessMessage: true
  })
}
export function fetchExportAiSession(id: AiId) {
  return request.download({ url: '/api/system/ai/session/export', params: { id } })
}
export function fetchAiMessageList(sessionId: AiId) {
  return request.get<AiMessageRow[]>({
    url: '/api/system/ai/session/messages',
    params: { sessionId }
  })
}
export function fetchAiChatStream(data: AiChatInput, handlers: AiSseHandlers) {
  return consumeAiSse('/api/system/ai/chat/stream', data, handlers)
}
/** 重新生成：不重复写提问；SSE 同 stream；messageId 须为会话内最后一条助手消息 */
export function fetchAiChatRegenerate(
  data: AiChatInput & { messageId: ApiId },
  handlers: AiSseHandlers
) {
  return consumeAiSse('/api/system/ai/chat/regenerate', data, handlers)
}
export function fetchAiChatReceive(requestId: string) {
  return request.post<ApiEntity<'AiMessage'> & { done?: boolean; error?: string }>({
    url: '/api/system/ai/chat/receive',
    data: { requestId },
    showSuccessMessage: true
  })
}
export function fetchAiChatReplay(
  requestId: string,
  handlers: AiSseHandlers,
  lastEventId?: string
) {
  return consumeAiSse(
    `/api/system/ai/chat/replay?requestId=${encodeURIComponent(requestId)}`,
    undefined,
    handlers,
    'GET',
    lastEventId
  )
}
export function fetchAiChatStop(requestId: string) {
  return request.post<void>({
    url: `/api/system/ai/chat/stop?requestId=${encodeURIComponent(String(requestId))}`,
    data: {},
    showSuccessMessage: true
  })
}

// ===== 应用 =====
export function fetchAiAppPage(params: ApiPageQuery & { name?: string; appType?: string }) {
  return request.get<ApiPageResult<ApiRow<'AiApp'>>>({ url: '/api/system/ai/app/page', params })
}
export function fetchSaveAiApp(data: ApiEntity<'AiApp'>) {
  return request.post<ApiEntity<'AiApp'>>({
    url: '/api/system/ai/app/submit',
    data,
    showSuccessMessage: true
  })
}
export function fetchRemoveAiApp(id: AiId) {
  return request.post<void>({
    url: '/api/system/ai/app/remove',
    data: { id },
    showSuccessMessage: true
  })
}
export function fetchCopyAiApp(id: AiId) {
  return request.post<ApiEntity<'AiApp'>>({
    url: '/api/system/ai/app/copy',
    data: { id },
    showSuccessMessage: true
  })
}
export function fetchExportAiApp(id: AiId) {
  return request.download({ url: '/api/system/ai/app/export', params: { id } })
}
export function fetchImportAiApp(data: FormData | ApiEntity<'AiApp'>) {
  return request.post<ApiEntity<'AiApp'>>({ url: '/api/system/ai/app/import', data })
}
export function fetchAiAppDetail(id: AiId) {
  return request.get<ApiRow<'AiApp'> & { dslJson?: string }>({
    url: `/api/system/ai/app/detail/${id}`
  })
}
// 表单和旧调用方可能跳过类型检查，避免把缺失的标识发往后端。
function requireAiId(id: ApiId | undefined): ApiId {
  if (id == null || id === '') throw new TypeError('Missing ID')
  return id
}

export function fetchSaveAiAppDsl(data: AiAppInput) {
  const id = requireAiId(data.id)
  const payload = { dsl: data.dsl ?? data.dslJson, dslJson: data.dslJson ?? data.dsl, id }
  return request.post<ApiEntity<'AiApp'>>({
    url: `/api/system/ai/app/dsl/save?id=${id}`,
    data: payload
  })
}
/**
 * 试运行要等整条流程跑完：数据库节点一条查询最长 120 秒，模型节点也要等。
 * 按默认的 15 秒，页面会先报「网络连接异常」，看不到后端给的结果或原因。
 * nginx 转发接口最多等 300 秒（docker/nginx/default.conf.template），这里要比它短。
 */
export const AI_APP_RUN_TIMEOUT = 280_000
export function fetchRunAiApp(data: AiAppInput) {
  const id = requireAiId(data.id)
  const input: ApiRecord = { ...data }
  delete input.id
  delete input.dsl
  delete input.dslJson
  return request.post<AiRunResult>({
    url: `/api/system/ai/app/run?id=${id}`,
    data: input,
    timeout: AI_APP_RUN_TIMEOUT
  })
}
export function fetchRunAiAppStream(data: AiAppInput, handlers: AiSseHandlers) {
  requireAiId(data.id)
  return consumeAiSse('/api/system/ai/app/run/stream', data, handlers)
}
export function fetchAiAppRunPage(params: ApiPageQuery & { appId?: ApiId }) {
  return request.get<ApiPageResult<ApiRow<'AiAppRun'>>>({
    url: '/api/system/ai/app/run/page',
    params
  })
}
export function fetchAiAppRunDetail(runId: AiId) {
  return request.get<ApiEntity<'AiAppRun'> & AiRunResult>({
    url: '/api/system/ai/app/run/detail',
    params: { runId }
  })
}
export function fetchShareAiApp(data: { id: ApiId; enable?: boolean }) {
  return request.post<AiShare>({ url: '/api/system/ai/app/share', data })
}

// ===== 知识库 =====
export function fetchAiKnowledgePage(params: ApiPageQuery & { name?: string }) {
  return request.get<ApiPageResult<ApiRow<'AiKnowledge'> & { name: string }>>({
    url: '/api/system/ai/knowledge/page',
    params
  })
}
export function fetchAiKnowledgeDetail(id: AiId, opts?: { showErrorMessage?: boolean }) {
  return request.get<ApiEntity<'AiKnowledge'>>({
    url: `/api/system/ai/knowledge/detail/${id}`,
    ...opts
  })
}
export function fetchSaveAiKnowledge(data: ApiEntity<'AiKnowledge'>) {
  return request.post<ApiEntity<'AiKnowledge'>>({
    url: '/api/system/ai/knowledge/submit',
    data,
    showSuccessMessage: true
  })
}
export function fetchRemoveAiKnowledge(id: AiId) {
  // POST 的 params 会被 HTTP 层挪到 JSON body；后端要 @RequestParam，须写进 URL
  return request.post<void>({
    url: `/api/system/ai/knowledge/remove?ids=${encodeURIComponent(String(id))}`,
    data: {},
    showSuccessMessage: true
  })
}
export function fetchCopyAiKnowledge(id: AiId) {
  return request.post<ApiEntity<'AiKnowledge'>>({
    url: '/api/system/ai/knowledge/copy',
    data: { id },
    showSuccessMessage: true
  })
}
export function fetchTestAiKnowledge(data: { id: ApiId; query: string }) {
  return request.post<KbTestResult>({ url: '/api/system/ai/knowledge/test', data })
}
export function fetchStatusAiKnowledge(data: { id: ApiId; status: number }) {
  return request.post<void>({ url: '/api/system/ai/knowledge/status', data })
}
/** JSON 上传（正文 contentText；文本类仍兼容） */
export function fetchUploadKbAsset(data: ApiEntity<'AiKnowledgeAsset'>) {
  return request.post<ApiEntity<'AiKnowledgeAsset'>>({
    url: '/api/system/ai/knowledge/asset/upload',
    data
  })
}
/**
 * multipart 文档上传（PDF/DOCX/PPTX）。
 * 字段：knowledgeId + file；可选 segmentType/segmentLength/segmentOverlap 等同现 upload。
 * 权限：ai:kb-asset:upload；进度可经 onUploadProgress 读 xhr。
 */
export function fetchUploadKbAssetFile(
  data: FormData,
  opts?: { onUploadProgress?: (e: { loaded: number; total?: number }) => void }
) {
  return request.post<ApiEntity<'AiKnowledgeAsset'>>({
    url: '/api/system/ai/knowledge/asset/upload-file',
    data,
    timeout: 120_000,
    onUploadProgress: opts?.onUploadProgress
  })
}
export function fetchKbAssetPage(params: ApiPageQuery & { knowledgeId: ApiId }) {
  return request.get<AiList<ApiEntity<'AiKnowledgeAsset'>>>({
    url: '/api/system/ai/knowledge/asset/list',
    params
  })
}
export function fetchRemoveKbAsset(id: AiId) {
  return request.post<void>({
    url: `/api/system/ai/knowledge/asset/remove?ids=${encodeURIComponent(String(id))}`,
    data: {},
    showSuccessMessage: true
  })
}
export function fetchResegmentKbAsset(id: AiId) {
  return request.post<ApiEntity<'AiKnowledgeAsset'>>({
    url: `/api/system/ai/knowledge/asset/resegment?id=${encodeURIComponent(String(id))}`
  })
}
export function fetchKbSegmentPage(
  params: ApiPageQuery & { knowledgeId?: ApiId; assetId?: ApiId }
) {
  return request.get<AiList<ApiEntity<'AiKnowledgeSegment'>>>({
    url: '/api/system/ai/knowledge/segment/list',
    params
  })
}
export function fetchSaveKbSegment(data: ApiEntity<'AiKnowledgeSegment'>) {
  return request.post<ApiEntity<'AiKnowledgeSegment'>>({
    url: '/api/system/ai/knowledge/segment/submit',
    data
  })
}
export function fetchStatusKbSegment(data: { id: ApiId; enabled: number }) {
  return request.post<void>({
    url: '/api/system/ai/knowledge/segment/status',
    data,
    showSuccessMessage: true
  })
}
export function fetchKbVectorStart(data: { knowledgeId: ApiId; assetId?: ApiId }) {
  return request.post<VectorStats>({
    url: '/api/system/ai/knowledge/vectorize',
    data: { ...data, rebuild: false }
  })
}
export function fetchKbVectorPause() {
  return Promise.reject(new Error($t('aiApi.noPause')))
}
export function fetchKbVectorRebuild(data: { knowledgeId: ApiId; assetId?: ApiId }) {
  return request.post<VectorStats>({
    url: '/api/system/ai/knowledge/vectorize',
    data: { ...data, rebuild: true }
  })
}
export function fetchKbVectorStats(knowledgeId: AiId) {
  return request.get<VectorStats>({
    url: '/api/system/ai/knowledge/vector-stats',
    params: { knowledgeId }
  })
}
export function fetchKbHitTest(data: { knowledgeId: ApiId; query: string; topK?: number }) {
  return request.post<KbHit[] | KbTestResult>({ url: '/api/system/ai/knowledge/hit-test', data })
}

// ===== 问数 =====
export function fetchAiDatasetPage(params: ApiPageQuery & { name?: string }) {
  return request.get<ApiPageResult<ApiRow<'AiDataset'>>>({
    url: '/api/system/ai/dataset/page',
    params
  })
}
export function fetchAiDatasetDetail(id: AiId, opts?: { showErrorMessage?: boolean }) {
  return request.get<ApiEntity<'AiDataset'>>({
    url: `/api/system/ai/dataset/detail/${encodeURIComponent(String(id))}`,
    ...opts
  })
}
export function fetchSaveAiDataset(data: ApiEntity<'AiDataset'>) {
  return request.post<ApiEntity<'AiDataset'>>({
    url: '/api/system/ai/dataset/submit',
    data,
    showSuccessMessage: true
  })
}
export function fetchRemoveAiDataset(id: AiId) {
  return request.post<void>({
    url: '/api/system/ai/dataset/remove',
    data: { id },
    showSuccessMessage: true
  })
}
export function fetchCopyAiDataset(id: AiId) {
  return request.post<ApiEntity<'AiDataset'>>({
    url: '/api/system/ai/dataset/copy',
    data: { id },
    showSuccessMessage: true
  })
}
export function fetchExportAiDataset(id: AiId) {
  return request.download({ url: '/api/system/ai/dataset/export', params: { id } })
}
export function fetchSaveDatasetTables(data: {
  id: ApiId
  tables: string[]
  bizDesc?: string
  datasourceId: ApiId
}) {
  return request.post<void>({
    url: '/api/system/ai/dataset/config/tables',
    data,
    showSuccessMessage: true
  })
}
export function fetchDatasetTables(id: AiId) {
  return request.get<{
    tables?: string[]
    selected?: string[]
    bizDesc?: string
    datasourceId?: ApiId
  }>({ url: '/api/system/ai/dataset/config/tables', params: { id } })
}
export function fetchAiTerminologyPage(params: ApiPageQuery & { datasetId: ApiId }) {
  return request.get<ApiEntity<'AiTerminology'>[]>({
    url: '/api/system/ai/dataset/term/list',
    params: { datasetId: params.datasetId }
  })
}
export function fetchSaveAiTerminology(data: ApiEntity<'AiTerminology'> & { datasetId: ApiId }) {
  return request.post<ApiEntity<'AiTerminology'>>({
    url: '/api/system/ai/dataset/term/save',
    data,
    showSuccessMessage: true
  })
}
export function fetchRemoveAiTerminology(datasetId: AiId, id: AiId) {
  return request.post<void>({
    url: '/api/system/ai/dataset/term/remove',
    data: { datasetId, id },
    showSuccessMessage: true
  })
}
export function fetchSaveDatasetTerms(data: {
  datasetId: ApiId
  terms: ApiEntity<'AiTerminology'>[]
}) {
  return request.post<void>({ url: '/api/system/ai/dataset/terms', data })
}
/**
 * 后端一条查询最长跑 120 秒，连接和收尾另算。页面等得比它久，才能看到后端给的「查询超过 N 秒，已停止」，
 * 而不是 15 秒一到就报「网络连接异常」。
 */
export const AI_DATASET_QUERY_TIMEOUT = 150_000
/** 提问要先等模型写出查询（后端最长等 120 秒），再执行查询。同样要比 nginx 的 300 秒短 */
export const AI_DATASET_ASK_TIMEOUT = 280_000
/** 分析、预测各等模型回答一次（后端最长等 120 秒），不执行查询。页面等得比它久，比 nginx 的 300 秒短 */
export const AI_DATASET_MODEL_TIMEOUT = 150_000
export function fetchDatasetAsk(data: DatasetQuestion) {
  const datasetId = requireAiId(data.datasetId ?? data.id)
  return request.post<DatasetAnswer>({
    url: '/api/system/ai/dataset/ask',
    data: { datasetId, question: data.question },
    timeout: AI_DATASET_ASK_TIMEOUT
  })
}
/** @deprecated 后端为同步 ask；保留别名避免旧引用断裂 */
export function fetchDatasetAskStream(data: DatasetQuestion, handlers: AiSseHandlers) {
  void (async () => {
    try {
      const r = await fetchDatasetAsk(data)
      if (r?.sql) handlers.onEvent?.('sql', String(r.sql))
      if (r?.rows) handlers.onEvent?.('rows', JSON.stringify(r.rows))
      const summary =
        r?.message ||
        (Array.isArray(r?.rows)
          ? $t('aiApi.queryDoneRows', { n: r.rows.length })
          : $t('aiApi.queryDone'))
      handlers.onChunk?.(summary)
      handlers.onDone?.(r)
    } catch (error: unknown) {
      const e = aiErrorInfo(error)
      handlers.onError?.(e?.message || $t('aiApi.askFailed'))
    }
  })()
  return new AbortController()
}
export function fetchDatasetSqlRerun(data: { datasetId: ApiId; id?: ApiId; sql: string }) {
  return request.post<DatasetAnswer>({
    url: '/api/system/ai/dataset/sql/rerun',
    data,
    timeout: AI_DATASET_QUERY_TIMEOUT
  })
}
export function fetchDatasetSuggest(id: AiId) {
  return request.get<string[]>({ url: '/api/system/ai/dataset/suggest', params: { id } })
}
export function fetchDatasetAnalyze(data: DatasetQuestion) {
  return request.post<DatasetAnswer>({
    url: '/api/system/ai/dataset/analyze',
    data,
    timeout: AI_DATASET_MODEL_TIMEOUT
  })
}
export function fetchDatasetPredict(data: DatasetQuestion) {
  return request.post<DatasetAnswer>({
    url: '/api/system/ai/dataset/predict',
    data,
    timeout: AI_DATASET_MODEL_TIMEOUT
  })
}
export function fetchDatasetSchema(datasourceId: AiId) {
  return request.get<DatasetTable[]>({
    url: '/api/system/ai/dataset/schema',
    params: { datasourceId }
  })
}

// ===== 仪表盘 =====
export function fetchAiDashboardPage(params: ApiPageQuery & { name?: string }) {
  return request.get<ApiPageResult<ApiRow<'AiDashboard'>>>({
    url: '/api/system/ai/dashboard/page',
    params
  })
}
export function fetchSaveAiDashboard(data: ApiEntity<'AiDashboard'>) {
  return request.post<ApiEntity<'AiDashboard'>>({
    url: '/api/system/ai/dashboard/submit',
    data,
    showSuccessMessage: true
  })
}
export function fetchRemoveAiDashboard(id: AiId) {
  return request.post<void>({
    url: '/api/system/ai/dashboard/remove',
    data: { id },
    showSuccessMessage: true
  })
}
export function fetchAiDashboardDetail(id: AiId, opts?: { showErrorMessage?: boolean }) {
  return request.get<ApiEntity<'AiDashboard'>>({
    url: '/api/system/ai/dashboard/detail',
    params: { id },
    ...opts
  })
}
export function fetchSaveAiDashboardDsl(data: {
  id: ApiId
  name?: string
  dsl?: string
  dslJson?: string
}) {
  return request.post<ApiEntity<'AiDashboard'>>({
    url: '/api/system/ai/dashboard/dsl/save',
    data,
    showSuccessMessage: true
  })
}
export function fetchShareAiDashboard(data: { id: ApiId; enable?: boolean }) {
  return request.post<AiShare>({
    url: '/api/system/ai/dashboard/share',
    data,
    showSuccessMessage: true
  })
}
export function fetchDashboardChartSessions(datasetId: AiId) {
  return request.get<ApiEntity<'AiSession'>[]>({
    url: '/api/system/ai/dashboard/chart-sessions',
    params: { datasetId }
  })
}

// ===== 超级密钥 =====
export function fetchAiSecretPage(params: ApiPageQuery) {
  return request.get<ApiPageResult<ApiRow<'AiSecret'>>>({
    url: '/api/system/ai/secret/page',
    params
  })
}
export type AiSecretSaved = { id: AiId; apiKeyMask: string } & (
  | { createdOnce: true; apiKey: string; secretKey: string; secretPrefix: string; message: string }
  | { createdOnce: false }
)

export function fetchSaveAiSecret(data: Record<string, unknown>) {
  return request.post<AiSecretSaved>({
    url: '/api/system/ai/secret/submit',
    data,
    showSuccessMessage: true
  })
}
export function fetchRemoveAiSecret(id: AiId) {
  return request.post<void>({
    url: '/api/system/ai/secret/remove',
    data: { id },
    showSuccessMessage: true
  })
}
export function fetchStatusAiSecret(data: { id: ApiId; status: number }) {
  return request.post<void>({
    url: '/api/system/ai/secret/status',
    data,
    showSuccessMessage: true
  })
}

// ===== 对话记录 / 账单 / 配额 =====
export function fetchAiConversationPage(params: ApiPageQuery & { keyword?: string }) {
  return request.get<ApiPageResult<AiSessionRow>>({
    url: '/api/system/ai/conversation/page',
    params
  })
}
export function fetchAiConversationDetail(id: AiId) {
  return request.get<AiMessageRow[] | { messages?: AiMessageRow[]; records?: AiMessageRow[] }>({
    url: '/api/system/ai/conversation/detail',
    params: { id }
  })
}
export function fetchAiConversationTrend(params: { days?: number }) {
  return request.get<AiTrend[]>({ url: '/api/system/ai/conversation/trend', params })
}
export function fetchExportAiConversation(params: {
  keyword?: string
  source?: string
  startTime?: string
  endTime?: string
}) {
  return request.download({ url: '/api/system/ai/conversation/export', params })
}
export function fetchAiBillingPage(params: ApiPageQuery) {
  return request.get<ApiPageResult<ApiRow<'AiBill'>>>({
    url: '/api/system/ai/billing/page',
    params
  })
}
export function fetchAiBillingTrend(params: { days?: number }) {
  return request.get<AiTrend[]>({ url: '/api/system/ai/billing/trend', params })
}
export function fetchExportAiBilling(params: {
  bizType?: string
  startTime?: string
  endTime?: string
}) {
  return request.download({ url: '/api/system/ai/billing/export', params })
}
export function fetchAiQuotaPage(params: ApiPageQuery) {
  return request.get<ApiPageResult<ApiRow<'AiQuota'>>>({
    url: '/api/system/ai/quota/page',
    params
  })
}
export function fetchSaveAiQuota(data: ApiEntity<'AiQuota'>) {
  return request.post<ApiEntity<'AiQuota'>>({ url: '/api/system/ai/quota/submit', data })
}

// ===== 生成器 =====
export function fetchAiGenStream(type: string, data: AiGenerationInput, handlers: AiSseHandlers) {
  return consumeAiSse(`/api/system/ai/gen/${type}/stream`, data, handlers)
}
export async function fetchAiGenExport(type: string, data: AiGenerationInput) {
  const saved = await request.post<{ filename?: string; content?: string }>({
    url: `/api/system/ai/gen/${type}/export`,
    data
  })
  const content = saved?.content ?? ''
  const blob = new Blob([content], { type: 'text/plain;charset=utf-8' })
  const link = document.createElement('a')
  link.href = URL.createObjectURL(blob)
  link.download = saved?.filename || `${type}.txt`
  link.click()
  URL.revokeObjectURL(link.href)
}

// ===== 平台织入（只读候选） =====
export function fetchAiWeaveGenDraft(data: { description: string }) {
  return request.post<import('@/api/system-manage').GenMeta>({
    url: '/api/system/ai/weave/genDraft',
    data
  })
}
export function fetchAiWeaveApprovalSummary(
  data: { taskId?: ApiId; instanceId?: ApiId; content?: string } & ApiRecord
) {
  return request.post<{ summary: string }>({ url: '/api/system/ai/weave/approvalSummary', data })
}
export function fetchAiWeaveReportCharts(
  data: { description?: string; datasets?: string[] } & ApiRecord
) {
  return request.post<{ charts: { title: string; dataset: string; chartType: string }[] }>({
    url: '/api/system/ai/weave/reportCharts',
    data
  })
}
export function fetchAiWeaveGisAsk(data: { question: string } & ApiRecord) {
  return request.post<{ answer: string; layers?: ApiRecord[] }>({
    url: '/api/system/ai/weave/gisAsk',
    data
  })
}
export function fetchAiWeaveTrackInsight(data: { appKey: string; days?: number } & ApiRecord) {
  return request.post<{ insight: string; summary?: string }>({
    url: '/api/system/ai/weave/trackInsight',
    data
  })
}

/** 详情页存在性探测：静默请求，报错或返回空都视为不存在 */
export async function aiDatasetExists(id: AiId): Promise<boolean> {
  if (!/^\d{1,19}$/.test(String(id || ''))) return false
  try {
    const d = await fetchAiDatasetDetail(id, { showErrorMessage: false })
    return !!d?.id
  } catch {
    return false
  }
}
