import type { AiId, AiSseHandlers } from '../../../api'
import type { GenerationState } from '../useAiSession'

export interface ChatSession {
  id: AiId
  title?: string
  modelId?: AiId | null
  updateTime?: string
  createTime?: string
}
export interface ChatModel {
  id: AiId
  modelName: string
  activateFlag?: number
  defaultFlag?: number
}
export interface ChatKnowledge {
  id: AiId
  name: string
}

export interface ChatMsg {
  id?: string | number
  /** 列表渲染稳定键；与后端 messageId 分开 */
  uid: number
  role: 'user' | 'assistant' | 'system'
  content: string
  thinkContent?: string
  modelName?: string
  tokens?: number
  durationMs?: number
  requestId?: string
  lastEventId?: string
  refs?: Array<{ content?: string; score?: number; source?: string; segmentId?: string | number }>
  pending?: boolean
  state?: GenerationState
  /** 出错前是否已收到过 SSE（提问/助手行多半已入库） */
  persisted?: boolean
  error?: string
  /** 这条回答对应的提问，用于重试/重新生成 */
  question?: string
}

export function historyMessages(
  list: Array<Omit<ChatMsg, 'uid'>>,
  nextUid: () => number,
  withDuration: boolean
): ChatMsg[] {
  let lastQuestion = ''
  return (list || []).map((m: Omit<ChatMsg, 'uid'>) => {
    if (m.role === 'user') lastQuestion = m.content || ''
    return {
      id: m.id,
      uid: nextUid(),
      role: m.role,
      content: m.content || '',
      thinkContent: m.thinkContent,
      modelName: m.modelName,
      tokens: m.tokens,
      ...(withDuration ? { durationMs: m.durationMs } : {}),
      requestId: m.requestId,
      lastEventId: numericCursor(m.lastEventId),
      question: m.role === 'assistant' ? lastQuestion : undefined
    }
  })
}

export function parseChatEvent(data: string): { requestId?: string; messageId?: AiId } | undefined {
  try {
    return JSON.parse(data)
  } catch {
    // 普通增量文本也可能触发 onEvent。
    return undefined
  }
}

/**
 * 把回放开头当作逐字增长的 KMP 模式串，已渲染文本只扫描一次。
 * 当模式串在原文中仍有机会延伸到末尾时，暂不显示。扫描到末尾时，
 * matched 就是最长重叠，之后直接追加。待定缓冲和前缀表至多与原文等长。
 */
export function createReplayChunkMerger(initial: string) {
  let rendered = initial
  let scanned = 0
  let matched = 0
  const pending: string[] = []
  const prefix: number[] = []

  function scan(final: boolean) {
    while (scanned < initial.length && (final || matched < pending.length)) {
      const current = initial[scanned++]
      while (matched && pending[matched] !== current) matched = prefix[matched - 1]
      if (pending[matched] === current) matched++
    }
    if (scanned === initial.length) {
      rendered += pending.slice(matched).join('')
      pending.length = prefix.length = 0
    }
  }

  function merge(chunk: string): string {
    let offset = 0
    while (scanned < initial.length && offset < chunk.length) {
      const char = chunk[offset++]
      let border = prefix.at(-1) ?? 0
      while (border && pending[border] !== char) border = prefix[border - 1]
      if (pending[border] === char) border++
      pending.push(char)
      prefix.push(border)

      scan(false)
    }
    rendered += chunk.slice(offset)
    return rendered
  }

  // 文本段结束时排除仍需后续字符的候选。中断时保留最后一次确定的文本。
  function finish() {
    if (pending.length) scan(true)
    return rendered
  }

  return Object.assign(merge, { finish, hasPending: () => pending.length > 0 })
}

function numericCursor(id?: string) {
  return id && /^\d+$/.test(id) ? id : undefined
}

/** 正文与推理共享服务端的递增事件序号，文本重叠则按各自的内容独立判断。 */
function chatDeltas(
  msg: ChatMsg,
  replay: boolean
): Pick<AiSseHandlers, 'onChunk' | 'onThink' | 'onDone'> {
  const resumeId = replay ? numericCursor(msg.lastEventId) : undefined
  let latest = resumeId
  let lastFrameCursor = resumeId
  const mergers = {
    content: replay ? createReplayChunkMerger(msg.content) : undefined,
    thinkContent: replay ? createReplayChunkMerger(msg.thinkContent || '') : undefined
  }

  function append(field: 'content' | 'thinkContent', text: string, id?: string) {
    const cursor = numericCursor(id)
    if (!text && id === undefined) return
    if (cursor && latest && BigInt(cursor) <= BigInt(latest)) return
    // 空 id 使下一次续传回退到文本，但不抹掉本次回放已确认的序号。
    if (cursor || (!resumeId && id === '')) latest = cursor
    lastFrameCursor = cursor
    const merge = mergers[field]
    if (cursor && resumeId) {
      // 新游标结束无编号段，不能把本帧的文字交给旧段做重叠判断。
      // 正文和推理共用游标，提交前也要结算另一字段的待定文本。
      const other = field === 'content' ? 'thinkContent' : 'content'
      if (mergers[other]?.hasPending()) msg[other] = mergers[other].finish()
      mergers[other] = undefined
      mergers[field] = undefined
      msg[field] = (merge?.finish() ?? msg[field] ?? '') + text
      msg.lastEventId = cursor
      return
    }
    msg[field] = merge ? merge(text) : (msg[field] || '') + text
    // 暂存中的文本尚未提交，断线后不能从它之后继续。
    msg.lastEventId =
      mergers.content?.hasPending() || mergers.thinkContent?.hasPending() ? undefined : cursor
  }

  return {
    onChunk: (text, id) => append('content', text, id),
    onThink: (text, id) => append('thinkContent', text, id),
    onDone: () => {
      if (mergers.content?.hasPending()) msg.content = mergers.content.finish()
      if (mergers.thinkContent?.hasPending()) msg.thinkContent = mergers.thinkContent.finish()
      msg.lastEventId = lastFrameCursor
    }
  }
}

export function replayDeltas(msg: ChatMsg) {
  return chatDeltas(msg, true)
}

export function messageHandlers(
  msg: ChatMsg,
  modelName: () => string | undefined,
  started?: number
): AiSseHandlers {
  return {
    ...chatDeltas(msg, false),
    onRefs: (refs) => {
      const list =
        refs && typeof refs === 'object' && !Array.isArray(refs) && 'refs' in refs
          ? refs.refs
          : refs
      if (Array.isArray(list)) msg.refs = list
    },
    onUsage: (usage) => {
      const u = usage as { totalTokens?: number; tokens?: number; modelName?: string }
      msg.tokens = u?.totalTokens ?? u?.tokens
      msg.modelName = u?.modelName || modelName()
    },
    onDone: (payload?: unknown) => {
      if (payload && typeof payload === 'object' && payload !== null && 'messageId' in payload) {
        const mid = (payload as { messageId?: unknown }).messageId
        if (mid != null) msg.id = mid as string | number
      }
      if (started != null) msg.durationMs = Date.now() - started
    }
  }
}
