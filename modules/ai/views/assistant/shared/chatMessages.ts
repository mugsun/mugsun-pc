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

export function messageHandlers(
  msg: ChatMsg,
  modelName: () => string | undefined,
  started?: number
): AiSseHandlers {
  return {
    onChunk: (chunk) => {
      msg.content += chunk
    },
    onThink: (chunk) => {
      msg.thinkContent = (msg.thinkContent || '') + chunk
    },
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
