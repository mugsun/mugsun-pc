import { onScopeDispose, ref, toRef, type Ref } from 'vue'
import { ElMessage } from 'element-plus'
import { canWriteBackToSession } from './chatMessageGuards'
import { useI18n } from 'vue-i18n'
import { useClipboard } from '@vueuse/core'
import {
  fetchAiChatStop,
  fetchAiKnowledgePage,
  fetchAiMessageList,
  fetchAiModelPage,
  fetchSaveAiSession,
  type AiId,
  type AiSseHandlers
} from '../../../api'
import { useAiSession } from '../useAiSession'
import { handleCodeCopy } from '../renderMarkdown'
import {
  historyMessages,
  messageHandlers,
  type ChatSession,
  type ChatMsg,
  type ChatModel,
  type ChatKnowledge
} from './chatMessages'
import type { SessionMessageRow } from '../drawer/chatRegenerate'

type ChatOptions = { view: 'panel'; input: Ref<string>; onSelect: () => void } | { view: 'drawer' }
type AnswerRequest = {
  requestId: Ref<string | undefined>
  params: { sessionId: AiId | null; modelId: AiId | null; knowledgeId?: AiId }
  handlers: AiSseHandlers
  question?: string
}

export function useChatAssistant(options: ChatOptions) {
  const { t } = useI18n()
  const { copy } = useClipboard({ legacy: true })
  const copiedKey = ref<number | null>(null)
  let copiedTimer: ReturnType<typeof setTimeout> | undefined
  onScopeDispose(() => clearTimeout(copiedTimer))
  async function copyMessage(item: { key: number; content: string }) {
    if (!item.content) return
    const owns = current()
    try {
      await copy(item.content)
      if (!owns()) return
      copiedKey.value = item.key
      clearTimeout(copiedTimer)
      copiedTimer = setTimeout(() => (copiedKey.value = null), 1500)
      ElMessage.success(t('c5AiStudio.assistant.copied'))
    } catch {
      if (owns()) ElMessage.error(t('common.copyFailed'))
    }
  }
  const onCodeClick = (event: MouseEvent) => {
    void handleCodeCopy(event, copy, t('aiDrawer.copy'), t('aiDrawer.copied'))
  }
  let uidSeed = 0
  const nextUid = () => ++uidSeed

  const sessions = ref<ChatSession[]>([])
  const activeId = ref<AiId | null>(null)
  const activeSession = ref<ChatSession | null>(null)
  const messages = ref<ChatMsg[]>([])
  const modelId = ref<AiId | null>(null)
  const knowledgeId = ref<AiId | null>(null)
  const chatModels = ref<ChatModel[]>([])
  const knowledgeList = ref<ChatKnowledge[]>([])
  const modelsLoaded = ref(false)
  const messageBox = ref<HTMLElement | null>(null)
  const session = useAiSession(
    activeId,
    messages,
    () => messageBox.value,
    fetchAiChatStop,
    options.view === 'panel' ? options.input : undefined
  )
  const { streaming, historyLoading, current, history, generate, preparing, beginPreparation } =
    session

  async function loadModels() {
    try {
      const res = await fetchAiModelPage({ pageNum: 1, pageSize: 100, modelType: 'chat' })
      chatModels.value = (res?.records ?? []).filter((m: ChatModel) => m.activateFlag !== 0)
      const def =
        chatModels.value.find((m: ChatModel) => m.defaultFlag === 1) ||
        (options.view === 'drawer' ? chatModels.value[0] : undefined)
      if (!modelId.value && def) modelId.value = def.id
    } catch {
      chatModels.value = []
    } finally {
      modelsLoaded.value = true
    }
  }

  async function loadKnowledge() {
    try {
      const res = await fetchAiKnowledgePage({ pageNum: 1, pageSize: 100 })
      knowledgeList.value = res?.records ?? []
    } catch {
      knowledgeList.value = []
    }
  }

  async function selectSession(s: ChatSession | null) {
    const owns = current()
    if (!s || !owns()) return
    if (options.view === 'panel') options.onSelect()
    if (streaming.value && activeId.value === s.id) return
    activeId.value = s.id
    activeSession.value = s
    modelId.value = s.modelId || modelId.value
    await history(s.id, async () => {
      const list = await fetchAiMessageList(s.id)
      return historyMessages(list, nextUid, options.view === 'panel')
    })
  }

  // 分会话记录最新一次模型选择。切换到其他会话不应丢掉原会话的保存结果。
  const modelWrites = new Map<AiId, symbol>()
  async function pickModel(id: AiId | null) {
    modelId.value = id
    const target = activeSession.value
    if (!target || target.id !== activeId.value) return
    const sessionId = target.id
    const revision = Symbol()
    modelWrites.set(sessionId, revision)
    try {
      await fetchSaveAiSession({ id: sessionId, modelId: id })
      if (modelWrites.get(sessionId) !== revision || target.id !== sessionId) return
      target.modelId = id
      if (activeSession.value === target) modelId.value = id
    } finally {
      if (modelWrites.get(sessionId) === revision) modelWrites.delete(sessionId)
    }
  }

  // 保留获取历史前的代次，取回消息后同步校验并交给入口重试。
  async function retryMessage(
    msg: ChatMsg,
    retry: (target: ChatMsg, list: SessionMessageRow[] | null) => Promise<void>
  ) {
    if (streaming.value || historyLoading.value || preparing.value || !msg.question) return
    const target = messages.value.find((m) => m.uid === msg.uid)
    if (!target) return
    const originSessionId = activeId.value
    const owns = current()
    const release = beginPreparation()
    let list: SessionMessageRow[] | null = null
    if (originSessionId != null && (target.id == null || target.persisted || target.requestId)) {
      try {
        list = await fetchAiMessageList(originSessionId)
      } catch {
        list = null
      }
    }
    release()
    if (
      !canWriteBackToSession(
        originSessionId,
        activeId.value,
        owns(),
        messages.value.includes(target)
      ) ||
      streaming.value
    )
      return

    target.state = undefined
    target.thinkContent = ''
    target.refs = undefined
    target.tokens = undefined
    if (options.view === 'panel') target.durationMs = undefined
    target.error = undefined
    await retry(target, list)
  }

  function answerHandlers(msg: ChatMsg, started?: number) {
    return messageHandlers(
      msg,
      () => chatModels.value.find((m) => m.id === modelId.value)?.modelName,
      started
    )
  }

  async function runAnswer(
    assistant: ChatMsg,
    bind: (msg: ChatMsg, started?: number) => AiSseHandlers,
    start: (request: AnswerRequest) => Promise<AbortController>
  ) {
    const msg = messages.value.find((m) => m.uid === assistant.uid)
    if (!msg || streaming.value || historyLoading.value) return
    msg.lastEventId = undefined
    const requestId = toRef(msg, 'requestId')
    const params = {
      sessionId: activeId.value,
      modelId: modelId.value,
      knowledgeId: knowledgeId.value || undefined
    }

    await generate(
      msg,
      (handlers) => start({ requestId, params, handlers, question: msg.question }),
      bind(msg, options.view === 'panel' ? Date.now() : undefined)
    )
  }

  return {
    ...session,
    sessions,
    activeId,
    activeSession,
    messages,
    modelId,
    knowledgeId,
    chatModels,
    knowledgeList,
    modelsLoaded,
    messageBox,
    nextUid,
    loadModels,
    loadKnowledge,
    selectSession,
    pickModel,
    retryMessage,
    answerHandlers,
    runAnswer,
    copyMessage,
    copiedKey,
    copy,
    onCodeClick
  }
}
