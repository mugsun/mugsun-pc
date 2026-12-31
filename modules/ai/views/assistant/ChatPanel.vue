<template>
  <div class="ai-chat-panel" :class="{ compact, narrow }">
    <aside v-show="!collapsed" class="ai-chat-sessions">
      <div class="ai-chat-sessions__hd">
        <ElButton data-gate-action="create" type="primary" size="small" @click="createSession()"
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
        @scroll.passive="onMessageScroll"
        @click="onMsgsClick"
      >
        <div v-for="msg in messages" :key="msg.uid" class="ai-msg" :class="msg.role">
          <div class="ai-msg__role">{{
            msg.role === 'user' ? $t('aiChat.me') : $t('aiChat.assistant')
          }}</div>
          <div class="ai-msg__body">
            <ChatMessageContent :msg="msg">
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
            </ChatMessageContent>
            <div v-if="msg.role === 'assistant' && !msg.pending" class="ai-msg-actions">
              <ElTag v-if="isUserStoppedMessage(msg)" data-test="msg-stopped-badge" type="warning">
                {{ t('c5AiStudio.assistant.stopped') }}
              </ElTag>
              <ElButton
                v-if="msg.content"
                data-gate-ignore="shell"
                size="small"
                text
                :aria-label="t('aiDrawer.copy')"
                :title="t('aiDrawer.copy')"
                @click="copyMessage({ key: msg.uid, content: msg.content })"
              >
                <ArtSvgIcon :icon="copiedKey === msg.uid ? 'ri:check-line' : 'ri:file-copy-line'" />
              </ElButton>
              <ElButton
                v-if="msg.question && !msg.error"
                data-gate-action="edit"
                size="small"
                text
                :disabled="streaming || preparing || historyLoading"
                @click="retry(msg)"
              >
                {{ t('c5AiStudio.assistant.regenerate') }}
              </ElButton>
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
        <ChatPanelWelcome v-if="!messages.length" :streaming="streaming" @start="useStarter" />
      </div>

      <ElButton
        v-if="scrollLocked"
        data-gate-action="query"
        class="ai-return-bottom"
        size="small"
        round
        @click="resumeFollow"
      >
        {{ $t('aiChat.backToBottom') }}
      </ElButton>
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
  import { useI18n } from 'vue-i18n'
  import { displaySessionTitle, newSessionTitle } from './sessionTitle'
  import { computed, onMounted, ref, watch } from 'vue'
  import { useWindowSize } from '@vueuse/core'
  import { ElMessage, ElMessageBox } from 'element-plus'

  import ChatMessageContent from './shared/ChatMessageContent.vue'
  import { parseChatEvent, type ChatMsg, type ChatSession } from './shared/chatMessages'
  import { useChatAssistant } from './shared/useChatAssistant'
  import { isUserStoppedMessage } from './shared/chatMessageGuards'
  import ChatPanelWelcome from './ChatPanelWelcome.vue'
  import { newTraceId } from '../shared/traceId'
  import {
    fetchAiChatRegenerate,
    fetchAiChatReplay,
    fetchAiChatStream,
    fetchAiSessionPage,
    fetchClearAiSession,
    fetchExportAiSession,
    fetchRemoveAiSession,
    fetchSaveAiSession
  } from '../../api'
  import { pickAssistantMessageId, applyChatRetry } from './drawer/chatRegenerate'

  const { t } = useI18n()

  defineProps<{ compact?: boolean }>()

  const collapsed = ref(false)
  /** 窄屏：单栏，会话列表收成覆盖层，默认收起，选中会话后自动收起 */
  const { width: viewportWidth } = useWindowSize()
  const narrow = computed(() => viewportWidth.value <= 640)
  watch(narrow, (v) => (collapsed.value = v), { immediate: true })
  const sessionLoading = ref(false)
  const input = ref('')
  let inputRevision = 0
  watch(
    input,
    () => {
      inputRevision++
    },
    { flush: 'sync' }
  )

  const {
    sessions,
    activeId,
    activeSession,
    messages,
    modelId,
    knowledgeId,
    chatModels,
    knowledgeList,
    preparing,
    nextUid,
    loadModels,
    loadKnowledge,
    selectSession,
    pickModel: persistModel,
    retryMessage,
    copyMessage,
    copiedKey,
    answerHandlers,
    runAnswer,
    scrollLocked,
    onMessageScroll,
    resumeFollow,
    historyLoading,
    historyError,
    clear,
    current,
    streaming,
    stopStream,
    messageBox: msgBoxRef,
    generate,
    onCodeClick: onMsgsClick
  } = useChatAssistant({
    view: 'panel',
    input,
    onSelect: () => {
      if (narrow.value) collapsed.value = true
    }
  })
  const renamingId = ref<string | number | null>(null)
  const renameTitle = ref('')

  function useStarter(text: string) {
    if (streaming.value || historyLoading.value || preparing.value || !text.trim()) return
    input.value = text
    void send()
  }

  function formatTime(v?: string) {
    if (!v) return ''
    return String(v).replace('T', ' ').slice(0, 16)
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

  async function createSession(draft?: string) {
    const owns = current()
    const sourceRevision = inputRevision
    const row = await fetchSaveAiSession({
      title: newSessionTitle(sessions.value.length + 1),
      source: 'assistant',
      modelId: modelId.value
    })
    if (!owns()) return
    // 首发缺少目标 ID 时只刷新列表，避免自动选中其他会话并切走原稿。
    if (draft !== undefined && !row?.id) {
      await loadSessions(false)
      return
    }
    await loadSessions(!row?.id)
    if (!owns() || !row?.id) return
    const found = sessions.value.find((x) => x.id === row.id) || row

    // activeId 的同步监听会缓存原输入。首发稿由这次操作托管，新输入跟随新会话。
    const edited = sourceRevision !== inputRevision
    const nextDraft = edited ? input.value : ''
    if (draft !== undefined) input.value = ''
    const selecting = selectSession(found)
    const ownsTarget = current()
    if (draft !== undefined && !input.value) input.value = nextDraft
    const targetRevision = inputRevision
    await selecting
    if (!ownsTarget()) return
    if (historyError.value) {
      if (draft !== undefined && !edited && targetRevision === inputRevision && !input.value) {
        input.value = draft
      }
      return
    }
    return ownsTarget
  }

  function startRename(s: ChatSession) {
    renamingId.value = s.id
    renameTitle.value = s.title || ''
  }

  async function confirmRename(s: ChatSession) {
    if (renamingId.value !== s.id) return
    renamingId.value = null
    const title = renameTitle.value.trim()
    if (!title || title === s.title) return
    await fetchSaveAiSession({ id: s.id, title })
    s.title = title
    if (activeSession.value?.id === s.id) activeSession.value.title = title
  }

  async function removeSession(s: ChatSession) {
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

  function onKeydown(e: Event | KeyboardEvent) {
    if (!(e instanceof KeyboardEvent)) return
    if (e.key === 'Enter' && !e.shiftKey) {
      e.preventDefault()
      void send()
    }
  }

  async function send() {
    const draft = input.value
    const text = draft.trim()
    if (!text || streaming.value || preparing.value || historyLoading.value) return
    if (!activeId.value) {
      preparing.value = true
      try {
        const ownsTarget = await createSession(draft)
        if (!ownsTarget?.()) return
      } catch {
        // 建会话或刷新列表失败，原稿仍保留在输入框。
        return
      } finally {
        preparing.value = false
      }
    } else {
      input.value = ''
    }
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
    resumeFollow()
    await stream(assistant)
  }

  /**
   * 失败重试：与抽屉同语义——已入库走 regenerate（不重复写提问）；
   * 校验阶段失败仍走 stream；只更新本条助手消息。
   */
  async function retry(msg: ChatMsg) {
    await retryMessage(msg, async (target, list) => {
      target.content = ''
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
    })
  }

  function bindStreamHandlers(msg: ChatMsg, started?: number) {
    return {
      ...answerHandlers(msg, started),
      onEvent: (_ev: string, data: string) => {
        msg.persisted = true
        const parsed = parseChatEvent(data)
        if (parsed?.requestId) msg.requestId = parsed.requestId
        if (parsed?.messageId != null) msg.id = parsed.messageId
      },
      onError: (m: string) => {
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
    await runAnswer(assistant, bindStreamHandlers, ({ requestId, params, handlers, question }) => {
      if (messageId == null) {
        requestId.value = newTraceId()
        return fetchAiChatStream(
          { ...params, requestId: requestId.value, content: question },
          handlers
        )
      }
      requestId.value = newTraceId()
      return fetchAiChatRegenerate({ ...params, requestId: requestId.value, messageId }, handlers)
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
  .ai-msg-actions {
    display: flex;
    flex-wrap: wrap;
    gap: 4px;
    align-items: center;
    margin-top: 8px;
  }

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
    --el-button-disabled-text-color: var(--art-gray-700);
    --el-button-disabled-bg-color: color-mix(
      in srgb,
      var(--el-color-primary) 22%,
      var(--el-bg-color)
    );
    --el-button-disabled-border-color: color-mix(
      in srgb,
      var(--el-color-primary) 44%,
      var(--art-gray-400)
    );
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
