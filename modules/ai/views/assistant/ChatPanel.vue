<template>
  <div class="ai-chat-panel" :class="{ compact, narrow }">
    <aside v-show="!collapsed" class="ai-chat-sessions">
      <div class="ai-chat-sessions__hd">
        <ElButton data-gate-action="create" type="primary" size="small" @click="createSession"
          ><ArtSvgIcon icon="ri:add-line" class="btn-icon" />{{ $t('aiChat.newChat') }}</ElButton
        >
        <ElButton data-gate-action="query" text size="small" @click="collapsed = true"
          ><ArtSvgIcon icon="ri:arrow-left-s-line" class="btn-icon" />{{
            $t('aiChat.collapse')
          }}</ElButton
        >
      </div>
      <div v-loading="sessionLoading" class="ai-chat-sessions__list">
        <div
          v-for="s in sessions"
          :key="s.id"
          class="ai-chat-session"
          :class="{ active: s.id === activeId }"
          @click="selectSession(s)"
        >
          <div class="ai-chat-session__title" @dblclick.stop="startRename(s)">
            <ElInput
              v-if="renamingId === s.id"
              v-model="renameTitle"
              size="small"
              @keyup.enter="confirmRename(s)"
              @keyup.esc="renamingId = null"
              @blur="confirmRename(s)"
            />
            <span v-else>{{ displaySessionTitle(s.title, t) }}</span>
          </div>
          <div class="ai-chat-session__meta">
            <span>{{ formatTime(s.updateTime || s.createTime) }}</span>
            <ElButton
              data-gate-action="delete"
              link
              type="danger"
              size="small"
              @click.stop="removeSession(s)"
              >{{ $t('aiChat.delete') }}</ElButton
            >
          </div>
        </div>
        <div v-if="!sessionLoading && !sessions.length" class="ai-chat-sessions__empty">
          <ArtSvgIcon icon="ri:chat-history-line" class="ai-chat-sessions__empty-icon" />
          <span>{{ $t('aiChat.emptySessions') }}</span>
        </div>
      </div>
    </aside>

    <section class="ai-chat-main">
      <header class="ai-chat-main__hd">
        <ElButton
          v-if="collapsed"
          data-gate-action="query"
          class="ai-chat-sessions-toggle"
          size="small"
          @click="collapsed = false"
          ><ArtSvgIcon icon="ri:chat-history-line" class="btn-icon" />{{
            $t('aiChat.sessions')
          }}</ElButton
        >
        <span class="ai-chat-main__title">{{
          activeSession?.title
            ? displaySessionTitle(activeSession.title, t)
            : $t('aiChat.assistantTitle')
        }}</span>
        <div class="ai-chat-main__tools">
          <ElSelect
            v-model="modelId"
            :placeholder="$t('aiChat.selectModel')"
            filterable
            clearable
            style="width: 200px"
            @change="persistModel"
          >
            <ElOption v-for="m in chatModels" :key="m.id" :label="m.modelName" :value="m.id" />
          </ElSelect>
          <ElSelect
            v-model="knowledgeId"
            :placeholder="$t('aiChat.knowledgeOptional')"
            filterable
            clearable
            style="width: 180px"
          >
            <ElOption v-for="k in knowledgeList" :key="k.id" :label="k.name" :value="k.id" />
          </ElSelect>
          <ElButton
            data-gate-action="delete"
            :disabled="!activeId || streaming"
            @click="clearMessages"
            ><ArtSvgIcon icon="ri:delete-bin-line" class="btn-icon" />{{
              $t('aiChat.clear')
            }}</ElButton
          >
          <ElButton data-gate-action="export" :disabled="!activeId" @click="exportSession"
            ><ArtSvgIcon icon="ri:download-line" class="btn-icon" />{{
              $t('aiChat.export')
            }}</ElButton
          >
        </div>
      </header>

      <div
        v-loading="historyLoading"
        ref="msgBoxRef"
        class="ai-chat-msgs"
        role="log"
        aria-live="polite"
        @click="onMsgsClick"
      >
        <div v-for="msg in messages" :key="msg.uid" class="ai-msg" :class="msg.role">
          <div class="ai-msg__role">{{
            msg.role === 'user' ? $t('aiChat.me') : $t('aiChat.assistant')
          }}</div>
          <div class="ai-msg__body">
            <ElCollapse v-if="msg.thinkContent" class="ai-msg__think">
              <ElCollapseItem :title="$t('aiChat.thinking')" name="1">
                <pre>{{ msg.thinkContent }}</pre>
              </ElCollapseItem>
            </ElCollapse>
            <!-- 经 renderMarkdown（转义 + hljs + DOMPurify.sanitize）净化 -->
            <!-- eslint-disable-next-line vue/no-v-html -->
            <div class="ai-msg__content" v-html="renderMd(msg.content)" />
            <ElAlert
              v-if="msg.error"
              class="ai-msg__err"
              type="error"
              :title="msg.error"
              :closable="false"
              show-icon
            >
              <ElButton
                data-gate-action="edit"
                size="small"
                :disabled="streaming"
                @click="retry(msg)"
              >
                {{ $t('aiDrawer.retry') }}
              </ElButton>
            </ElAlert>
            <ElButton
              data-gate-action="query"
              v-if="msg.role === 'assistant' && msg.requestId && !msg.error && !msg.pending"
              link
              type="primary"
              :disabled="streaming"
              @click="replayMessage(msg)"
            >
              {{ $t('aiChat.resume') }}
            </ElButton>
            <div v-if="msg.refs?.length" class="ai-msg__refs">
              <div class="ai-msg__refs-title">{{ $t('aiChat.refs', { n: msg.refs.length }) }}</div>
              <div v-for="(r, ri) in msg.refs" :key="ri" class="ai-msg__ref">
                <span class="ai-msg__ref-meta">
                  #{{ ri + 1 }}
                  <template v-if="r.score != null"> · {{ Number(r.score).toFixed(3) }}</template>
                  <template v-if="r.source"> · {{ r.source }}</template>
                </span>
                <div class="ai-msg__ref-body">{{ r.content }}</div>
              </div>
            </div>
            <div
              v-if="msg.role === 'assistant' && (msg.modelName || msg.tokens)"
              class="ai-msg__foot"
            >
              <span v-if="msg.modelName">{{ msg.modelName }}</span>
              <span v-if="msg.tokens">{{ msg.tokens }} tokens</span>
              <span v-if="msg.durationMs">{{ msg.durationMs }} ms</span>
            </div>
          </div>
        </div>
        <ElAlert
          v-if="historyError"
          type="error"
          :closable="false"
          :title="$t('common.session.loadFailed')"
        >
          <ElButton data-gate-action="query" link @click="selectSession(activeSession)">{{
            $t('common.session.retry')
          }}</ElButton>
        </ElAlert>
        <div v-if="!messages.length" class="ai-chat-welcome">
          <div class="ai-chat-welcome__inner">
            <ArtEmptyState
              scene="empty-ai"
              :title="$t('aiDrawer.welcomeTitle')"
              :description="$t('aiDrawer.welcomeDesc')"
            />
            <div class="ai-chat-starters">
              <button
                v-for="item in starterPrompts"
                :key="item.key"
                type="button"
                class="ai-chat-starter"
                :disabled="streaming"
                @click="useStarter(item.text)"
              >
                <ArtSvgIcon :icon="item.icon" class="ai-chat-starter__icon" />
                <span class="ai-chat-starter__text">{{ item.text }}</span>
                <ArtSvgIcon icon="ri:arrow-right-s-line" class="ai-chat-starter__arrow" />
              </button>
            </div>
          </div>
        </div>
      </div>

      <footer class="ai-chat-input">
        <div class="ai-chat-composer">
          <ElInput
            v-model="input"
            type="textarea"
            resize="none"
            :autosize="{ minRows: compact ? 2 : 2, maxRows: 5 }"
            :placeholder="$t('aiChat.inputPlaceholder')"
            :disabled="streaming"
            @keydown="onKeydown"
          />
          <div class="ai-chat-input__actions">
            <ElButton
              data-gate-action="delete"
              v-if="streaming"
              type="danger"
              size="small"
              @click="stopStream"
              ><ArtSvgIcon icon="ri:delete-bin-line" class="btn-icon" />{{
                $t('aiChat.stop')
              }}</ElButton
            >
            <ElButton
              data-gate-action="edit"
              class="ai-chat-send-btn"
              type="primary"
              size="small"
              :loading="streaming"
              :disabled="!input.trim() || preparing || historyLoading"
              @click="send"
            >
              <ArtSvgIcon icon="ri:send-plane-line" class="mr-1" />
              {{ $t('aiChat.send') }}
            </ElButton>
          </div>
        </div>
      </footer>
    </section>
  </div>
</template>

<script setup lang="ts">
  import ArtEmptyState from '@/components/core/others/art-empty-state/index.vue'
  import { useI18n } from 'vue-i18n'
  import { displaySessionTitle, newSessionTitle } from './sessionTitle'
  import { computed, nextTick, onMounted, ref, toRef, watch } from 'vue'
  import { useClipboard, useWindowSize } from '@vueuse/core'
  import { ElMessage, ElMessageBox } from 'element-plus'
  import { handleCodeCopy, renderMarkdown } from './renderMarkdown'
  import { useAiSession, type GenerationState } from './useAiSession'
  import { newTraceId } from '../shared/traceId'
  import {
    fetchAiChatRegenerate,
    fetchAiChatReplay,
    fetchAiChatStop,
    fetchAiChatStream,
    fetchAiMessageList,
    fetchAiModelPage,
    fetchAiSessionPage,
    fetchClearAiSession,
    fetchExportAiSession,
    fetchAiKnowledgePage,
    fetchRemoveAiSession,
    fetchSaveAiSession
  } from '../../api'
  import { pickAssistantMessageId, applyChatRetry } from './drawer/chatRegenerate'

  const { t } = useI18n()

  defineProps<{ compact?: boolean }>()

  interface ChatMsg {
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

  let uidSeed = 0
  const nextUid = () => ++uidSeed

  const collapsed = ref(false)
  /** 窄屏：单栏，会话列表收成覆盖层，默认收起，选中会话后自动收起 */
  const { width: viewportWidth } = useWindowSize()
  const narrow = computed(() => viewportWidth.value <= 640)
  watch(narrow, (v) => (collapsed.value = v), { immediate: true })
  const sessionLoading = ref(false)
  const sessions = ref<any[]>([])
  const activeId = ref<string | number | null>(null)
  const activeSession = ref<any>(null)
  const messages = ref<ChatMsg[]>([])
  const input = ref('')
  const modelId = ref<string | number | null>(null)
  const knowledgeId = ref<string | number | null>(null)
  const knowledgeList = ref<any[]>([])
  const chatModels = ref<any[]>([])
  const msgBoxRef = ref<HTMLElement | null>(null)
  const { history, historyLoading, historyError, clear, current, generate, streaming, stopStream } =
    useAiSession(activeId, messages, () => msgBoxRef.value, fetchAiChatStop, input)
  const preparing = ref(false)
  const renamingId = ref<string | number | null>(null)
  const renameTitle = ref('')

  const starterPrompts = computed(() => [
    { key: 'ex1', icon: 'ri:shield-keyhole-line', text: t('aiDrawer.ex1') },
    { key: 'ex2', icon: 'ri:line-chart-line', text: t('aiDrawer.ex2') },
    { key: 'ex3', icon: 'ri:code-box-line', text: t('aiDrawer.ex3') },
    { key: 'ex4', icon: 'ri:question-line', text: t('aiDrawer.ex4') }
  ])

  function useStarter(text: string) {
    if (streaming.value || historyLoading.value || preparing.value || !text.trim()) return
    input.value = text
    void send()
  }

  function formatTime(v?: string) {
    if (!v) return ''
    return String(v).replace('T', ' ').slice(0, 16)
  }

  /** 与 AI 助手抽屉共用同一套 Markdown 渲染 */
  const renderMd = (text?: string) => renderMarkdown(text, t('aiDrawer.copy'))
  const { copy } = useClipboard({ legacy: true })
  function onMsgsClick(e: MouseEvent) {
    void handleCodeCopy(e, copy, t('aiDrawer.copy'), t('aiDrawer.copied'))
  }

  async function scrollBottom() {
    await nextTick()
    if (msgBoxRef.value) msgBoxRef.value.scrollTop = msgBoxRef.value.scrollHeight
  }

  async function loadModels() {
    try {
      const res = await fetchAiModelPage({
        pageNum: 1,
        pageSize: 100,
        modelType: 'chat'
      })
      const records = res?.records ?? []
      chatModels.value = records.filter((m: any) => m.activateFlag !== 0)
      const def = chatModels.value.find((m: any) => m.defaultFlag === 1)
      if (!modelId.value && def) modelId.value = def.id
    } catch {
      chatModels.value = []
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

  async function loadSessions(autoSelect = true) {
    sessionLoading.value = true
    try {
      const res = await fetchAiSessionPage({
        pageNum: 1,
        pageSize: 50,
        source: 'assistant'
      })
      sessions.value = res?.records ?? []
      if (autoSelect && !activeId.value && sessions.value[0]) {
        await selectSession(sessions.value[0])
      }
    } finally {
      sessionLoading.value = false
    }
  }

  async function selectSession(s: any) {
    if (narrow.value) collapsed.value = true
    if (streaming.value && activeId.value === s.id) return
    activeId.value = s.id
    activeSession.value = s
    modelId.value = s.modelId || modelId.value
    await history(s.id, async () => {
      const list = await fetchAiMessageList(s.id)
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
          durationMs: m.durationMs,
          requestId: m.requestId,
          question: m.role === 'assistant' ? lastQuestion : undefined
        }
      })
    })
  }

  async function createSession() {
    const owns = current()
    const n = sessions.value.length + 1
    const row = await fetchSaveAiSession({
      title: newSessionTitle(n),
      source: 'assistant',
      modelId: modelId.value
    })
    if (!owns()) return false
    await loadSessions(!row?.id)
    if (row?.id) {
      if (!owns()) return false
      const found = sessions.value.find((x) => x.id === row.id) || row
      await selectSession(found)
      return activeId.value === found.id && !historyLoading.value && !historyError.value
    }
    return !!activeId.value
  }

  function startRename(s: any) {
    renamingId.value = s.id
    renameTitle.value = s.title || ''
  }

  async function confirmRename(s: any) {
    if (renamingId.value !== s.id) return
    renamingId.value = null
    const title = renameTitle.value.trim()
    if (!title || title === s.title) return
    await fetchSaveAiSession({ id: s.id, title })
    s.title = title
    if (activeSession.value?.id === s.id) activeSession.value.title = title
  }

  async function removeSession(s: any) {
    try {
      await ElMessageBox.confirm(
        t('aiChat.removeConfirm', {
          name: s.title ? displaySessionTitle(s.title, t) : t('aiChat.thisSession')
        }),
        t('aiChat.confirmTitle')
      )
    } catch {
      return
    }
    try {
      await fetchRemoveAiSession(s.id)
      if (activeId.value === s.id) {
        activeId.value = null
        activeSession.value = null
        messages.value = []
      }
      clear(s.id)
      await loadSessions()
    } catch {
      /* 失败提示由请求层展示 */
    }
  }

  async function clearMessages() {
    const id = activeId.value
    if (!id) return
    try {
      await ElMessageBox.confirm(t('aiChat.clearConfirm'), t('aiChat.confirmTitle'))
    } catch {
      return
    }
    try {
      await fetchClearAiSession(id)
      clear(id)
    } catch {
      /* 失败提示由请求层展示 */
    }
  }

  async function exportSession() {
    if (!activeId.value) return
    await fetchExportAiSession(activeId.value)
  }

  async function persistModel() {
    if (!activeId.value) return
    await fetchSaveAiSession({ id: activeId.value, modelId: modelId.value })
    if (activeSession.value) activeSession.value.modelId = modelId.value
  }

  function onKeydown(e: Event | KeyboardEvent) {
    if (!(e instanceof KeyboardEvent)) return
    if (e.key === 'Enter' && !e.shiftKey) {
      e.preventDefault()
      void send()
    }
  }

  function bindStreamHandlers(msg: ChatMsg, started?: number) {
    return {
      onChunk: (c: string) => {
        msg.content += c
        void scrollBottom()
      },
      onThink: (chunk: string) => {
        msg.thinkContent = (msg.thinkContent || '') + chunk
      },
      onRefs: (refs: any) => {
        const list = Array.isArray(refs) ? refs : refs?.refs
        if (Array.isArray(list)) {
          msg.refs = list
          void scrollBottom()
        }
      },
      onUsage: (u: any) => {
        msg.tokens = u?.totalTokens ?? u?.tokens
        msg.modelName =
          u?.modelName || chatModels.value.find((m) => m.id === modelId.value)?.modelName
      },
      onEvent: (_ev: string, data: string) => {
        msg.persisted = true
        try {
          const parsed = JSON.parse(data)
          if (parsed?.requestId) {
            msg.requestId = parsed.requestId
          }
          if (parsed?.messageId != null) msg.id = parsed.messageId
        } catch {
          /* ignore */
        }
      },
      onDone: (payload?: unknown) => {
        if (payload && typeof payload === 'object' && payload !== null && 'messageId' in payload) {
          const mid = (payload as { messageId?: unknown }).messageId
          if (mid != null) msg.id = mid as string | number
        }
        if (started != null) msg.durationMs = Date.now() - started
      },
      onError: (m: string) => {
        // 与抽屉一致：错误留在本条 ElAlert + 重试，不叠 toast
        msg.error = m || t('aiChat.genFailed')
      }
    }
  }

  async function stream(assistant: ChatMsg) {
    await startAnswer(assistant)
  }

  async function regenerate(assistant: ChatMsg, messageId: string | number) {
    await startAnswer(assistant, messageId)
  }

  async function startAnswer(assistant: ChatMsg, messageId?: string | number) {
    const msg = messages.value.find((m) => m.uid === assistant.uid)
    if (!msg || streaming.value || historyLoading.value) return
    const requestId = toRef(msg, 'requestId')
    const params = {
      sessionId: activeId.value,
      modelId: modelId.value,
      knowledgeId: knowledgeId.value || undefined
    }
    await generate(
      msg,
      (handlers) => {
        if (messageId == null) {
          requestId.value = newTraceId()
          return fetchAiChatStream(
            { ...params, requestId: requestId.value, content: msg.question },
            handlers
          )
        }
        requestId.value = newTraceId()
        return fetchAiChatRegenerate({ ...params, requestId: requestId.value, messageId }, handlers)
      },
      bindStreamHandlers(msg, Date.now())
    )
  }

  async function send() {
    const text = input.value.trim()
    if (!text || streaming.value || preparing.value || historyLoading.value) return
    if (!activeId.value) {
      preparing.value = true
      if (
        !(await createSession().finally(() => {
          preparing.value = false
        }))
      )
        return
    }
    if (!activeId.value || historyLoading.value) {
      ElMessage.warning(t('aiChat.createFirst'))
      return
    }
    input.value = ''
    messages.value.push({ uid: nextUid(), role: 'user', content: text })
    const assistant: ChatMsg = {
      uid: nextUid(),
      role: 'assistant',
      content: '',
      thinkContent: '',
      pending: true,
      question: text
    }
    messages.value.push(assistant)
    void scrollBottom()
    await stream(assistant)
  }

  /**
   * 失败重试：与抽屉同语义——已入库走 regenerate（不重复写提问）；
   * 校验阶段失败仍走 stream；只更新本条助手消息。
   */
  async function retry(msg: ChatMsg) {
    if (streaming.value || historyLoading.value || preparing.value || !msg.question) return
    const target = messages.value.find((m) => m.uid === msg.uid)
    if (!target) return
    const owns = current()
    preparing.value = true
    let list: any[] | null = null
    if (activeId.value && (target.id == null || target.persisted || target.requestId)) {
      try {
        list = await fetchAiMessageList(activeId.value)
      } catch {
        list = null
      }
    }
    preparing.value = false
    if (!owns() || !messages.value.includes(target) || streaming.value) return
    target.content = ''
    target.thinkContent = ''
    target.refs = undefined
    target.tokens = undefined
    target.durationMs = undefined
    target.error = undefined
    const messageId = pickAssistantMessageId(target, list)
    await applyChatRetry(target, messageId, !!activeId.value, {
      regenerate: (id) => regenerate(target, id),
      stream: () => stream(target),
      onNeedRefresh: () => {
        target.pending = false
        target.state = 'failed'
        target.error = t('aiChat.genFailed')
        ElMessage.warning(t('aiDrawer.retryNeedRefresh'))
      }
    })
  }

  async function replayMessage(msg: ChatMsg) {
    const id = msg.requestId
    if (!id || streaming.value || preparing.value || historyLoading.value) return
    await generate(
      msg,
      (handlers) => fetchAiChatReplay(id, handlers),
      {
        onChunk: (c) => {
          if (c && !msg.content.includes(c)) msg.content += c
        },
        onThink: (chunk) => {
          if (chunk && !(msg.thinkContent || '').includes(chunk)) {
            msg.thinkContent = (msg.thinkContent || '') + chunk
          }
        },
        onError: (m) => {
          ElMessage.error(m || t('aiChat.nothingToResume'))
        },
        onDone: (payload) => {
          const text =
            payload && typeof payload === 'object' && 'message' in payload
              ? String((payload as { message?: unknown }).message || '')
              : ''
          ElMessage.success(text || t('aiChat.resumed'))
        }
      },
      false
    )
  }

  onMounted(async () => {
    await Promise.all([loadModels(), loadKnowledge(), loadSessions()])
  })
</script>

<style scoped>
  .ai-chat-panel {
    display: flex;
    height: 100%;
    min-height: 480px;
    overflow: hidden;
    background: var(--default-box-color, var(--el-bg-color));
    border: 1px solid var(--default-border, var(--el-border-color-lighter));
    border-radius: 8px;
  }

  .ai-chat-panel.compact {
    min-height: 360px;
    border: none;
  }

  .ai-chat-sessions {
    display: flex;
    flex-direction: column;
    width: 260px;
    background: var(--art-surface-subtle, var(--el-fill-color-extra-light));
    border-right: 1px solid var(--default-border, var(--el-border-color-lighter));
  }

  .ai-chat-sessions__hd {
    display: flex;
    gap: 8px;
    justify-content: space-between;
    padding: 12px;
  }

  .ai-chat-sessions__list {
    flex: 1;
    overflow: auto;
  }

  .ai-chat-session {
    padding: 10px 12px;
    cursor: pointer;
    transition: background-color 0.15s ease;
  }

  .ai-chat-session:hover {
    background: var(--art-hover-color, var(--el-fill-color-light));
  }

  .ai-chat-session.active {
    background: color-mix(in srgb, var(--el-color-primary) 10%, transparent);
  }

  .ai-chat-session.active .ai-chat-session__title {
    font-weight: 600;
    color: var(--art-primary-text, var(--el-color-primary));
  }

  .ai-chat-session__title {
    font-size: 14px;
  }

  .ai-chat-session__meta {
    display: flex;
    align-items: center;
    justify-content: space-between;
    margin-top: 4px;
    font-size: 12px;
    color: var(--el-text-color-secondary);
  }

  .ai-chat-main {
    display: flex;
    flex: 1;
    flex-direction: column;
    min-width: 0;
  }

  .ai-chat-main__hd {
    display: flex;
    flex-wrap: wrap;
    gap: 12px;
    align-items: center;
    padding: 10px 12px;
    border-bottom: 1px solid var(--el-border-color-lighter);
  }

  .ai-chat-main__title {
    flex: 1;
    font-weight: 600;
  }

  .ai-chat-main__tools {
    display: flex;
    flex-wrap: wrap;
    gap: 8px;
    align-items: center;
  }

  /* 窄屏单栏：会话列表覆盖在聊天区上，工具栏下拉各占半行 */
  .ai-chat-panel.narrow {
    position: relative;
  }

  .ai-chat-panel.narrow .ai-chat-sessions {
    position: absolute;
    inset: 0;
    z-index: 20;
    width: 100%;
    background: var(--default-box-color, var(--el-bg-color));
    border-right: none;
  }

  .ai-chat-sessions-toggle {
    padding: 0 10px;
    background: var(--art-surface-subtle, var(--el-fill-color-extra-light));
    border-color: var(--default-border, var(--el-border-color-lighter));
  }

  .ai-chat-sessions-toggle:hover {
    background: var(--art-hover-color, var(--el-fill-color-light));
    border-color: var(--el-border-color);
  }

  html.dark .ai-chat-send-btn.is-disabled,
  html.dark .ai-chat-send-btn.is-disabled:hover {
    --el-button-disabled-text-color: #cbd5e1;
    --el-button-disabled-bg-color: #1e2d4a;
    --el-button-disabled-border-color: #334e7d;
  }

  .ai-chat-panel.narrow .ai-chat-main__tools {
    width: 100%;
  }

  .ai-chat-panel.narrow .ai-chat-main__tools .el-select {
    width: calc(50% - 4px) !important;
  }

  .ai-chat-msgs {
    flex: 1;
    padding: 16px;
    overflow: auto;
  }

  .ai-msg {
    display: flex;
    gap: 10px;
    margin-bottom: 14px;
  }

  .ai-msg.user {
    flex-direction: row-reverse;
  }

  .ai-msg__role {
    flex-shrink: 0;
    width: 36px;
    height: 36px;
    font-size: 12px;
    line-height: 36px;
    text-align: center;
    background: var(--el-fill-color);
    border-radius: 50%;
  }

  .ai-msg__body {
    max-width: 78%;
    padding: 10px 12px;
    background: var(--el-fill-color-blank);
    border: 1px solid var(--el-border-color-lighter);
    border-radius: 10px;
  }

  .ai-msg.user .ai-msg__body {
    background: var(--el-color-primary-light-9);
  }

  .ai-msg__content {
    font-size: 14px;
    line-height: 1.6;
    overflow-wrap: break-word;
  }

  .ai-msg__refs {
    padding-top: 8px;
    margin-top: 10px;
    border-top: 1px dashed var(--el-border-color-lighter);
  }

  .ai-msg__refs-title {
    margin-bottom: 6px;
    font-size: 12px;
    color: var(--el-text-color-secondary);
  }

  .ai-msg__ref {
    padding: 6px 8px;
    margin-bottom: 6px;
    font-size: 12px;
    background: var(--el-fill-color-light);
    border-radius: 6px;
  }

  .ai-msg__ref-meta {
    color: var(--el-text-color-secondary);
  }

  .ai-msg__ref-body {
    margin-top: 2px;
    line-height: 1.45;
    color: var(--el-text-color-regular);
    overflow-wrap: break-word;
  }

  .ai-msg__foot {
    display: flex;
    gap: 10px;
    margin-top: 6px;
    font-size: 12px;
    color: var(--el-text-color-secondary);
  }

  .ai-msg__err {
    margin-top: 8px;
  }

  .ai-msg__think {
    margin-bottom: 8px;
  }

  .ai-msg__think pre {
    margin: 0;
    white-space: pre-wrap;
  }

  .ai-chat-sessions__empty {
    display: flex;
    flex-direction: column;
    gap: 6px;
    align-items: center;
    padding: 28px 12px;
    font-size: 12px;
    color: var(--art-gray-500);
    text-align: center;
  }

  .ai-chat-sessions__empty-icon {
    font-size: 22px;
    color: var(--art-gray-400);
  }

  .ai-chat-welcome {
    display: flex;
    align-items: center;
    justify-content: center;
    min-height: 100%;
    padding: 16px;
  }

  .ai-chat-welcome__inner {
    display: flex;
    flex-direction: column;
    gap: 16px;
    align-items: center;
    width: 100%;
    max-width: 560px;
  }

  .ai-chat-starters {
    display: grid;
    grid-template-columns: repeat(2, minmax(0, 1fr));
    gap: 10px;
    width: 100%;
  }

  .ai-chat-panel.narrow .ai-chat-starters {
    grid-template-columns: 1fr;
  }

  .ai-chat-starter {
    display: flex;
    gap: 8px;
    align-items: center;
    padding: 10px 12px;
    font: inherit;
    font-size: 13px;
    line-height: 1.4;
    color: var(--el-text-color-primary);
    text-align: left;
    cursor: pointer;
    background: var(--art-surface-subtle, var(--el-fill-color-extra-light));
    border: 1px solid var(--default-border, var(--el-border-color-lighter));
    border-radius: 8px;
    transition:
      border-color 0.16s ease,
      background-color 0.16s ease,
      transform 0.12s ease;
  }

  .ai-chat-starter:hover:not(:disabled) {
    background: color-mix(
      in srgb,
      var(--el-color-primary) 8%,
      var(--default-box-color, var(--el-bg-color))
    );
    border-color: var(--art-primary-text, var(--el-color-primary));
    transform: translateY(-1px);
  }

  .ai-chat-starter:focus-visible {
    outline: none;
    box-shadow: var(--art-focus-ring);
  }

  .ai-chat-starter:disabled {
    cursor: not-allowed;
    opacity: 0.6;
  }

  .ai-chat-starter__icon {
    flex-shrink: 0;
    font-size: 15px;
    color: var(--art-primary-text, var(--el-color-primary));
  }

  .ai-chat-starter__text {
    flex: 1;
    min-width: 0;
    overflow: hidden;
    text-overflow: ellipsis;
    white-space: nowrap;
  }

  .ai-chat-starter__arrow {
    flex-shrink: 0;
    font-size: 14px;
    color: var(--el-text-color-placeholder);
  }

  .ai-chat-input {
    padding: 12px 16px;
    background: var(--default-box-color);
    border-top: 1px solid var(--default-border);
  }

  .ai-chat-composer {
    padding: 8px 10px;
    background: var(--art-surface-subtle);
    border: 1px solid var(--default-border);
    border-radius: 10px;
    transition:
      border-color 0.16s ease,
      box-shadow 0.16s ease;

    &:focus-within {
      background: var(--default-box-color);
      border-color: var(--el-color-primary);
      box-shadow: 0 0 0 3px color-mix(in srgb, var(--el-color-primary) 12%, transparent);
    }

    :deep(.el-textarea__inner) {
      padding: 4px 2px;
      resize: none;
      background: transparent;
      border: none;
      box-shadow: none !important;
    }
  }

  .ai-chat-input__actions {
    display: flex;
    flex-wrap: wrap;
    gap: 8px;
    justify-content: flex-end;
    margin-top: 6px;
  }
</style>
