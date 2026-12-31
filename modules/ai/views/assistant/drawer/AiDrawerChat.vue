<template>
  <div ref="rootRef" class="ai-dchat" :class="{ 'is-narrow': narrow }">
    <!-- 顶栏：一行，左会话标题（点开历史），右三个图标按钮 -->
    <header class="ai-dchat__hd">
      <AiDrawerHistory
        :title-text="titleText"
        :sessions="sessions"
        :active-id="activeId"
        @pick="selectSession"
        @command="onSessionCommand"
      />
      <div class="ai-dchat__tools">
        <ElTooltip :content="$t('aiDrawer.newChat')" placement="bottom">
          <ElButton
            data-gate-action="create"
            text
            class="ai-dchat__icon-btn"
            :aria-label="$t('aiDrawer.newChat')"
            :disabled="streaming"
            @click="newChat"
          >
            <ElIcon :size="20"><Plus /></ElIcon>
          </ElButton>
        </ElTooltip>
        <ElTooltip
          v-if="canFullscreen"
          :content="fullscreen ? $t('aiDrawer.restore') : $t('aiDrawer.fullscreen')"
          placement="bottom"
        >
          <ElButton
            data-gate-action="toggle"
            text
            class="ai-dchat__icon-btn"
            :aria-label="fullscreen ? $t('aiDrawer.restore') : $t('aiDrawer.fullscreen')"
            @click="$emit('toggle-fullscreen')"
          >
            <ElIcon :size="16"><component :is="fullscreen ? Aim : FullScreen" /></ElIcon>
          </ElButton>
        </ElTooltip>
        <AiDrawerCloseButton @close="$emit('close')" />
      </div>
    </header>

    <!-- 消息区 -->
    <main
      class="ai-dchat__main"
      v-loading="historyLoading"
      tabindex="0"
      :aria-label="$t('aiDrawer.messages')"
      @click="onMainClick"
    >
      <ElAlert
        v-if="historyError || sessionListError"
        type="error"
        :closable="false"
        :title="$t('common.session.loadFailed')"
      >
        <ElButton
          data-gate-action="query"
          link
          @click="sessionListError ? loadSessions(false) : selectSession(activeSession)"
          >{{ $t('common.session.retry') }}</ElButton
        >
      </ElAlert>
      <AiDrawerWelcome v-if="!messages.length" :prompt-single="promptSingle" @ask="ask" />
      <div
        v-else
        ref="messageBox"
        class="ai-dchat__list"
        role="log"
        aria-live="polite"
        tabindex="-1"
        @scroll.passive="onMessageScroll"
      >
        <article
          v-for="item in bubbleItems"
          :key="item.key"
          class="ai-dchat__message"
          :class="{ 'is-user': item.role === 'user' }"
        >
          <div v-if="item.role === 'user'" class="ai-dmsg-user">{{ item.content }}</div>
          <div v-else class="ai-dmsg-ai">
            <ChatMessageContent :msg="item.raw" drawer>
              <div
                v-if="item.raw.pending && !item.raw.content"
                class="ai-dmsg-typing"
                :aria-label="$t('aiDrawer.generating')"
              >
                <i /><i /><i />
              </div>
              <ElAlert
                v-if="item.raw.error"
                class="ai-dmsg-ai__err"
                type="error"
                :title="item.raw.error"
                :closable="false"
                show-icon
              >
                <ElButton
                  data-gate-action="edit"
                  size="small"
                  :disabled="streaming"
                  @click="retry(item.raw)"
                >
                  {{ $t('aiDrawer.retry') }}
                </ElButton>
              </ElAlert>
            </ChatMessageContent>
          </div>
          <div
            v-if="!item.raw.pending && !item.raw.error"
            class="ai-dmsg-actions"
            :class="{ 'is-user': item.role === 'user' }"
          >
            <ElTag
              v-if="isUserStoppedMessage(item.raw)"
              data-test="msg-stopped-badge"
              type="warning"
            >
              {{ t('c5AiStudio.assistant.stopped') }}
            </ElTag>
            <ElButton
              v-if="item.role === 'assistant' && item.raw.question"
              data-gate-action="edit"
              size="small"
              text
              :disabled="streaming || preparing || historyLoading"
              @click="retry(item.raw)"
            >
              {{ t('c5AiStudio.assistant.regenerate') }}
            </ElButton>
            <ElTooltip
              v-if="item.content"
              :content="copiedKey === item.key ? $t('aiDrawer.copied') : $t('aiDrawer.copy')"
              placement="top"
            >
              <ElButton
                data-gate-action="query"
                text
                size="small"
                class="ai-dmsg-actions__btn"
                :aria-label="$t('aiDrawer.copy')"
                @click="copyMessage(item)"
              >
                <ElIcon :size="16">
                  <component :is="copiedKey === item.key ? Check : CopyDocument" />
                </ElIcon>
              </ElButton>
            </ElTooltip>
            <span v-if="item.role === 'assistant' && item.raw.modelName" class="ai-dmsg-meta">
              {{ item.raw.modelName }}
              <template v-if="item.raw.tokens"> · {{ item.raw.tokens }} tokens</template>
            </span>
          </div>
        </article>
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
    </main>

    <!-- 没配模型 -->
    <div v-if="modelsLoaded && !chatModels.length" class="ai-dchat__nomodel" role="status">
      <ElIcon :size="16"><WarningFilled /></ElIcon>
      <span class="ai-dchat__nomodel-text">{{ $t('aiDrawer.noModel') }}</span>
      <ElButton
        data-gate-action="edit"
        v-if="canConfigModel"
        type="primary"
        link
        @click="goConfigModel"
        >{{ $t('aiDrawer.goConfig') }}</ElButton
      >
      <span v-else class="ai-dchat__nomodel-hint">{{ $t('aiDrawer.contactAdmin') }}</span>
    </div>

    <!-- 输入卡片 -->
    <div ref="composerRef" class="ai-dchat__composer" @keydown.capture="onComposerTab">
      <KeepAlive :max="12">
        <XSender
          :key="activeId ?? 'new'"
          ref="senderRef"
          class="ai-dchat__sender"
          :placeholder="$t('aiDrawer.placeholder')"
          :auto-focus="false"
          :disabled="false"
          submit-type="enter"
          :custom-style="senderStyle"
          @change="onSenderChange"
          @submit="onSubmit"
        >
          <template #action-list><span /></template>
          <template #footer>
            <div class="ai-dchat__toolbar">
              <AiDrawerSettings
                :narrow="narrow"
                :model-id="modelId"
                :knowledge-id="knowledgeId"
                :chat-models="chatModels"
                :knowledge-list="knowledgeList"
                @model="pickModel"
                @knowledge="knowledgeId = $event"
              />
              <div class="ai-dchat__actions">
                <ElTooltip
                  :content="streaming ? $t('aiDrawer.stop') : $t('aiDrawer.send')"
                  placement="top"
                >
                  <button
                    type="button"
                    class="ai-dchat__send"
                    :class="{ 'is-stop': streaming }"
                    :disabled="!streaming && (senderEmpty || historyLoading || preparing)"
                    :aria-label="streaming ? $t('aiDrawer.stop') : $t('aiDrawer.send')"
                    @click="streaming ? stopAndFocus() : onSubmit()"
                  >
                    <span v-if="streaming" class="ai-dchat__stop-square" />
                    <ElIcon v-else :size="16"><Top /></ElIcon>
                  </button>
                </ElTooltip>
              </div>
            </div>
          </template>
        </XSender>
      </KeepAlive>
      <div class="ai-dchat__disclaimer">{{ $t('aiDrawer.disclaimer') }}</div>
    </div>
  </div>
</template>

<script setup lang="ts">
  import { computed, nextTick, onBeforeUnmount, onMounted, ref, watch } from 'vue'
  import { useI18n } from 'vue-i18n'
  import { useElementSize } from '@vueuse/core'
  import { ElMessage, ElMessageBox } from 'element-plus'

  import {
    Aim,
    Check,
    CopyDocument,
    FullScreen,
    Plus,
    Top,
    WarningFilled
  } from '@element-plus/icons-vue'
  import { XSender } from 'vue-element-plus-x'
  import { hasPerm } from '@/utils/permission'
  import { displaySessionTitle, newSessionTitle } from '../sessionTitle'
  import { newTraceId } from '../../shared/traceId'
  import AiDrawerCloseButton from './AiDrawerCloseButton.vue'
  import AiDrawerHistory from './AiDrawerHistory.vue'
  import AiDrawerSettings from './AiDrawerSettings.vue'
  import AiDrawerWelcome from './AiDrawerWelcome.vue'

  import ChatMessageContent from '../shared/ChatMessageContent.vue'
  import { parseChatEvent, type ChatMsg, type ChatSession } from '../shared/chatMessages'
  import { useChatAssistant } from '../shared/useChatAssistant'
  import { isUserStoppedMessage } from '../shared/chatMessageGuards'
  import {
    fetchAiChatRegenerate,
    fetchAiChatStream,
    fetchAiSessionPage,
    fetchClearAiSession,
    fetchExportAiSession,
    fetchRemoveAiSession,
    fetchSaveAiSession
  } from '../../../api'
  import { pickAssistantMessageId, applyChatRetry } from './chatRegenerate'

  const props = defineProps<{ fullscreen?: boolean; canFullscreen?: boolean; openedSeq?: number }>()
  const emit = defineEmits<{ 'toggle-fullscreen': []; close: [] }>()

  const { t } = useI18n()
  // —— 尺寸 ——
  const rootRef = ref<HTMLElement | null>(null)
  const { width: rootWidth } = useElementSize(rootRef)
  /** 390 这类窄宽：两个 chip 合成「设置」 */
  const narrow = computed(() => rootWidth.value > 0 && rootWidth.value < 440)
  /** 抽屉内容宽小于 480：示例问题改一列 */
  const promptSingle = computed(() => rootWidth.value > 0 && rootWidth.value < 480)
  /** 1–8 行：行高 22px，上下内边距 12px */
  const senderStyle = { maxHeight: `${22 * 8 + 24}px`, minHeight: `${22 + 24}px` }

  // —— 数据 ——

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
    beginPreparation,
    nextUid,
    loadModels,
    loadKnowledge,
    selectSession,
    pickModel,
    retryMessage,
    answerHandlers,
    runAnswer,
    scrollLocked,
    onMessageScroll,
    resumeFollow,
    historyLoading,
    historyError,
    clear,
    current,
    sessionListError,
    refreshSessionList,
    streaming,
    stopStream,
    messageBox,
    modelsLoaded,
    copyMessage,
    copiedKey,
    onCodeClick: onMainClick
  } = useChatAssistant({ view: 'drawer' })

  const senderRef = ref<{
    getModelValue?: () => { text?: string }
    onClear?: () => void
    focus?: (position?: 'first' | 'last' | 'mark') => void
  } | null>(null)
  const senderEmpty = ref(true)
  const canConfigModel = computed(() => hasPerm('ai:model:save'))

  const titleText = computed(() =>
    activeSession.value?.title
      ? displaySessionTitle(activeSession.value.title, t)
      : t('aiDrawer.title')
  )
  const bubbleItems = computed(() => {
    return messages.value
      .filter((m) => m.role !== 'system')
      .map((m) => ({
        key: m.uid,
        role: m.role,
        content: m.content,
        raw: m
      }))
  })

  function loadSessions(selectFirst = true) {
    const owns = current()
    return refreshSessionList(
      () => fetchAiSessionPage({ pageNum: 1, pageSize: 50, source: 'assistant' }),
      async (res) => {
        sessions.value = res?.records ?? []
        if (
          selectFirst &&
          owns() &&
          !preparing.value &&
          activeId.value == null &&
          sessions.value[0]
        ) {
          await selectSession(sessions.value[0])
        }
      }
    )
  }

  function focusEditor() {
    composerRef.value
      ?.querySelector<HTMLElement>('.ai-dchat__sender [contenteditable="true"]')
      ?.focus()
    senderRef.value?.focus?.('last')
  }
  function focusEditorIfOutside() {
    if (unmounted) return
    const active = typeof document !== 'undefined' ? document.activeElement : null
    if (active && rootRef.value?.contains(active)) return
    focusEditor()
  }
  let openFocusRaf: number | undefined
  let unmounted = false
  onBeforeUnmount(() => {
    unmounted = true
    if (openFocusRaf !== undefined) {
      cancelAnimationFrame(openFocusRaf)
      openFocusRaf = undefined
    }
  })
  watch(
    () => props.openedSeq,
    () => {
      void nextTick(focusEditorIfOutside)
    }
  )

  function newChat() {
    // 在空白会话中再次新建也必须使未完成的创建请求失效。
    if (activeId.value == null) clear(null)
    else activeId.value = null
    activeSession.value = null
    messages.value = []
    const owns = current()
    void nextTick(() => {
      if (owns()) focusEditor()
    })
  }

  async function ensureSession(acceptDraft?: () => void) {
    const owns = current()
    const row = await fetchSaveAiSession({
      title: newSessionTitle(sessions.value.length + 1),
      source: 'assistant',
      modelId: modelId.value
    })
    if (!owns() || row?.id == null) return
    if (!(await loadSessions(false))) return
    if (!owns()) return
    const found = sessions.value.find((x) => x.id === row.id) || row
    acceptDraft?.()
    activeId.value = found.id
    activeSession.value = found
    return current()
  }

  async function onSessionCommand(command: unknown, s: ChatSession) {
    if (command === 'rename') {
      let title: string
      try {
        const { value } = await ElMessageBox.prompt('', t('aiDrawer.rename'), {
          inputValue: displaySessionTitle(s.title, t),
          inputPlaceholder: t('aiDrawer.renamePlaceholder'),
          inputValidator: (v: string) => !!v?.trim() || t('aiDrawer.renamePlaceholder')
        })
        title = value.trim()
      } catch {
        return
      }
      if (!title || title === s.title) return
      await fetchSaveAiSession({ id: s.id, title })
      s.title = title
      if (activeSession.value?.id === s.id) activeSession.value.title = title
    } else if (command === 'export') {
      await fetchExportAiSession(s.id)
    } else if (command === 'clear') {
      try {
        await ElMessageBox.confirm(t('aiChat.clearConfirm'), t('aiChat.confirmTitle'))
      } catch {
        return
      }
      await fetchClearAiSession(s.id)
      clear(s.id)
    } else if (command === 'delete') {
      try {
        await ElMessageBox.confirm(
          t('aiChat.removeConfirm', { name: displaySessionTitle(s.title, t) }),
          t('aiChat.confirmTitle'),
          { type: 'warning' }
        )
      } catch {
        return
      }
      await fetchRemoveAiSession(s.id)
      sessions.value = sessions.value.filter((x) => x.id !== s.id)
      if (s.id === activeId.value) newChat()
      clear(s.id)
    }
  }

  function goConfigModel() {
    emit('close')
    window.location.hash = '#/ai/model'
  }

  // —— 输入 ——
  type SwapFocusTarget = { kind: 'editor' } | { kind: 'chip'; index: number } | null
  let pendingSwapFocus: SwapFocusTarget = null
  watch(
    activeId,
    () => {
      pendingSwapFocus = null
      const active =
        typeof document !== 'undefined' ? (document.activeElement as HTMLElement | null) : null
      if (!active || !composerRef.value?.contains(active)) return
      if (active.isContentEditable || active.tagName === 'TEXTAREA') {
        pendingSwapFocus = { kind: 'editor' }
        return
      }
      const chips = Array.from(
        composerRef.value.querySelectorAll<HTMLElement>('.ai-dchat__chips button')
      )
      const index = chips.indexOf(active)
      if (index >= 0) pendingSwapFocus = { kind: 'chip', index }
    },
    { flush: 'sync' }
  )
  watch(
    activeId,
    () => {
      const owns = current()
      const restore = pendingSwapFocus
      pendingSwapFocus = null
      if (!owns()) return
      onSenderChange()
      if (!restore) return
      const active =
        typeof document !== 'undefined' ? (document.activeElement as HTMLElement | null) : null
      if (
        active &&
        active !== document.body &&
        !composerRef.value?.contains(active) &&
        !active.closest('.el-drawer__body, .el-drawer')?.contains(composerRef.value)
      ) {
        return
      }
      if (restore.kind === 'editor') {
        focusEditor()
        void nextTick(() => {
          if (!owns()) return
          const cur = typeof document !== 'undefined' ? document.activeElement : null
          if (!cur || cur === document.body || !composerRef.value?.contains(cur)) focusEditor()
        })
      } else {
        composerRef.value
          ?.querySelectorAll<HTMLElement>('.ai-dchat__chips button')
          [restore.index]?.focus()
      }
    },
    { flush: 'post' }
  )
  function onSenderChange() {
    const v = senderRef.value?.getModelValue?.()
    senderEmpty.value = !v?.text?.trim()
  }

  function stopAndFocus() {
    const owns = current()
    stopStream()
    void nextTick(() => {
      if (owns() && !streaming.value) focusEditor()
    })
  }

  function onSubmit() {
    if (streaming.value || preparing.value || historyLoading.value) return
    const sender = senderRef.value
    const draft = String(sender?.getModelValue?.()?.text || '')
    if (!draft.trim()) return
    // 在建会话成功、切换 KeepAlive 实例之前才消费原稿。失败和迟到的响应都保留输入。
    void ask(draft.trim(), () => {
      if (!sender || sender !== senderRef.value || sender.getModelValue?.()?.text !== draft) return
      sender.onClear?.()
      senderEmpty.value = true
    })
  }

  // —— 发送 / 流式 ——
  async function ask(text: string, acceptDraft?: () => void) {
    if (!text.trim() || streaming.value || preparing.value || historyLoading.value) return
    if (activeId.value == null) {
      const owns = current()
      const release = beginPreparation()
      try {
        const ownsTarget = await ensureSession(acceptDraft)
        if (!ownsTarget) {
          if (owns()) ElMessage.warning(t('aiChat.createFirst'))
          return
        }
        if (!ownsTarget() || historyLoading.value || streaming.value) return
      } catch {
        if (owns()) ElMessage.warning(t('aiChat.createFirst'))
        return
      } finally {
        release()
      }
    } else {
      acceptDraft?.()
    }
    messages.value.push({ uid: nextUid(), role: 'user', content: text })
    const assistant: ChatMsg = {
      uid: nextUid(),
      role: 'assistant',
      content: '',
      pending: true,
      question: text
    }
    messages.value.push(assistant)
    resumeFollow()
    await stream(assistant)
  }

  /**
   * 重试：只在出错的那条回答上出现，原地替换这一条，界面上不再插入一遍问题。
   * 已入库（或能解析到 messageId）时走 regenerate 接口，不重复写提问；
   * 校验阶段就失败（未入库）仍走 stream。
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
  /**
   * XSender 的编辑区会吞掉 Tab（焦点出不去）。在捕获阶段接管：
   * Tab 去模型 chip（窄宽时是「设置」），Shift+Tab 回到消息区。
   */
  const composerRef = ref<HTMLElement | null>(null)
  function onComposerTab(e: KeyboardEvent) {
    if (e.key !== 'Tab') return
    const target = e.target as HTMLElement | null
    if (!target?.isContentEditable) return
    e.preventDefault()
    e.stopPropagation()
    if (e.shiftKey) {
      const controls = rootRef.value?.querySelectorAll<HTMLElement>(
        '.ai-dchat__main button:not(:disabled)'
      )
      const previous = controls?.length
        ? controls[controls.length - 1]
        : rootRef.value?.querySelector<HTMLElement>('.ai-dchat__main')
      previous?.focus()
    } else {
      composerRef.value
        ?.querySelector<HTMLElement>('.ai-dchat__chips button, .ai-dchat__send:not(:disabled)')
        ?.focus()
    }
  }

  onMounted(async () => {
    // 抽屉打开时焦点落到输入框；ElDrawer FocusTrap 会在首帧与 @opened 接管焦点，两处均兜底一次
    await nextTick()
    if (unmounted) return
    focusEditorIfOutside()
    if (typeof requestAnimationFrame === 'function') {
      openFocusRaf = requestAnimationFrame(() => {
        openFocusRaf = undefined
        focusEditorIfOutside()
      })
    }
    await Promise.all([loadModels(), loadKnowledge(), loadSessions()])
  })
</script>

<style scoped>
  .ai-dchat {
    display: flex;
    flex-direction: column;
    height: 100%;
    color: var(--el-text-color-primary);
    background: var(--el-bg-color);
  }

  html.dark .ai-dchat {
    background: var(--el-bg-color-overlay);
  }

  /* —— 顶栏 —— */
  .ai-dchat__hd {
    display: flex;
    flex-shrink: 0;
    gap: 8px;
    align-items: center;
    justify-content: space-between;
    height: 48px;
    padding: 0 8px 0 16px;
    border-bottom: 1px solid var(--el-border-color-lighter);
  }

  .ai-dchat__tools {
    display: flex;
    flex-shrink: 0;
    gap: 4px;
    align-items: center;
  }

  .ai-dchat__icon-btn.el-button {
    width: 32px;
    height: 32px;
    padding: 0;
    margin: 0;
    color: var(--el-text-color-regular);
    border-radius: 8px;
  }

  .ai-return-bottom {
    position: absolute;
    bottom: 12px;
    left: 50%;
    transform: translateX(-50%);
  }

  .ai-dmsg-user {
    padding: 8px 12px;
    font-size: 14px;
    line-height: 22px;
    overflow-wrap: break-word;
    white-space: pre-wrap;
    background: color-mix(in srgb, var(--el-color-primary) 10%, transparent);
    border-radius: 12px;
  }

  html.dark .ai-dmsg-user {
    background: color-mix(in srgb, var(--el-color-primary) 18%, transparent);
  }

  .ai-dmsg-ai {
    width: 100%;
    font-size: 14px;
    line-height: 22px;
    overflow-wrap: break-word;
  }

  .ai-dmsg-ai__err {
    margin-top: 8px;
  }

  .ai-dmsg-ai__err :deep(.el-alert__description) {
    margin-top: 8px;
  }

  .ai-dmsg-typing {
    display: inline-flex;
    gap: 4px;
    align-items: center;
    height: 22px;
  }

  .ai-dmsg-typing i {
    width: 6px;
    height: 6px;
    background: var(--el-text-color-secondary);
    border-radius: 50%;
    animation: ai-dot 1.2s infinite ease-in-out;
  }

  .ai-dmsg-typing i:nth-child(2) {
    animation-delay: 0.2s;
  }

  .ai-dmsg-typing i:nth-child(3) {
    animation-delay: 0.4s;
  }

  @keyframes ai-dot {
    0%,
    80%,
    100% {
      opacity: 0.3;
      transform: translateY(0);
    }

    40% {
      opacity: 1;
      transform: translateY(-3px);
    }
  }

  .ai-dmsg-actions {
    display: flex;
    flex-wrap: wrap;
    gap: 4px;
    align-items: center;
    min-height: 24px;
    margin-top: 4px;
    opacity: 0;
  }
</style>
<style lang="scss" src="./drawerComposer.scss" scoped></style>
