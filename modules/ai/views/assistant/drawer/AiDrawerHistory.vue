<template>
  <ElPopover
    v-model:visible="historyOpen"
    trigger="click"
    placement="bottom-start"
    :width="320"
    :show-arrow="false"
    popper-class="ai-dchat-history"
    :teleported="true"
  >
    <template #reference>
      <button
        type="button"
        class="ai-dchat__title"
        :aria-label="$t('aiDrawer.history')"
        :aria-expanded="historyOpen"
      >
        <span class="ai-dchat__title-text">{{ titleText }}</span>
        <ElIcon :size="16"><ArrowDown /></ElIcon>
      </button>
    </template>
    <div class="ai-dchat-history__body">
      <ElInput
        v-model="historyKeyword"
        :prefix-icon="Search"
        :placeholder="$t('aiDrawer.searchHistory')"
        clearable
      />
      <div v-if="!filteredSessions.length" class="ai-dchat-history__empty">{{
        $t('aiDrawer.noHistory')
      }}</div>
      <Conversations
        v-else
        :active="activeId ?? undefined"
        :items="conversationItems"
        row-key="id"
        label-key="label"
        :groupable="{ sort: groupSort }"
        :menu="sessionMenu"
        :show-built-in-menu="true"
        :label-height="20"
        :items-style="{ height: '36px', padding: '0 8px', marginBottom: '0' }"
        :style="{
          maxHeight: 'calc(60vh - 56px)',
          padding: '0',
          backgroundColor: 'var(--el-bg-color-overlay)'
        }"
        show-tooltip
        @change="onPickSession"
        @menu-command="onSessionCommand"
      />
    </div>
  </ElPopover>
</template>

<script setup lang="ts">
  import { computed, ref } from 'vue'
  import { useI18n } from 'vue-i18n'
  import { ArrowDown, Search } from '@element-plus/icons-vue'
  import { Conversations } from 'vue-element-plus-x'
  import type { AiId } from '../../../api'
  import type { ChatSession } from '../shared/chatMessages'
  import { displaySessionTitle } from '../sessionTitle'
  import { SESSION_GROUP_ORDER, sessionGroupOf } from './drawerLayout'

  const props = defineProps<{ sessions: ChatSession[]; activeId: AiId | null; titleText: string }>()
  const emit = defineEmits<{
    pick: [session: ChatSession]
    command: [command: unknown, session: ChatSession]
  }>()
  const { t } = useI18n()
  const historyOpen = ref(false)
  const historyKeyword = ref('')
  const groupLabel = (g: string) => t(`aiDrawer.group${g.charAt(0).toUpperCase()}${g.slice(1)}`)
  const filteredSessions = computed(() => {
    const kw = historyKeyword.value.trim().toLowerCase()
    return props.sessions.filter(
      (s) => !kw || displaySessionTitle(s.title, t).toLowerCase().includes(kw)
    )
  })
  const conversationItems = computed(() =>
    filteredSessions.value.map((s) => ({
      ...s,
      id: s.id,
      label: displaySessionTitle(s.title, t),
      group: groupLabel(sessionGroupOf(s.updateTime || s.createTime))
    }))
  )
  const groupOrder = computed(() => SESSION_GROUP_ORDER.map(groupLabel))
  const groupSort = (a: string, b: string) =>
    groupOrder.value.indexOf(a) - groupOrder.value.indexOf(b)
  const sessionMenu = computed(() => [
    { label: t('aiDrawer.rename'), key: 'rename', command: 'rename' },
    { label: t('aiDrawer.export'), key: 'export', command: 'export' },
    { label: t('aiDrawer.clear'), key: 'clear', command: 'clear' },
    { label: t('aiDrawer.delete'), key: 'delete', command: 'delete', divided: true }
  ])

  function onPickSession(item: unknown) {
    historyOpen.value = false
    const session = findSession(item)
    if (session && session.id !== props.activeId) emit('pick', session)
  }
  function onSessionCommand(command: unknown, item: unknown) {
    const session = findSession(item)
    if (session) emit('command', command, session)
  }
  function findSession(item: unknown) {
    if (item && typeof item === 'object' && 'id' in item)
      return props.sessions.find((s) => s.id === item.id)
  }
</script>

<style lang="scss" scoped>
  .ai-dchat__title {
    display: inline-flex;
    gap: 4px;
    align-items: center;
    min-width: 0;
    max-width: 240px;
    height: 32px;
    padding: 0 8px;
    margin-left: -8px;
    font-size: 14px;
    font-weight: 500;
    color: var(--el-text-color-primary);
    cursor: pointer;
    background: none;
    border: none;
    border-radius: 8px;
  }

  .ai-dchat__title:hover {
    background: var(--el-fill-color-light);
  }

  .ai-dchat__title-text {
    overflow: hidden;
    text-overflow: ellipsis;
    white-space: nowrap;
  }

  .ai-dchat__title:focus-visible {
    outline: 2px solid var(--el-color-primary) !important;
    outline-offset: 2px;
  }
</style>
<style>
  .ai-dchat-history.el-popover.el-popper {
    max-height: 60vh;
    padding: 8px;
  }

  .ai-dchat-history__body {
    display: flex;
    flex-direction: column;
    gap: 8px;
  }

  .ai-dchat-history__empty {
    padding: 8px;
    font-size: 13px;
    line-height: 20px;
    color: var(--el-text-color-secondary);
    text-align: center;
  }

  /* vue-element-plus-x 的 Conversations 写死了浅色值，这里统一换成 Element Plus 变量（暗色可用） */
  .el-popover.ai-dchat-history .elx-conversations {
    --elx-conversations-list-auto-bg-color: var(--el-bg-color-overlay);
  }

  .el-popover.ai-dchat-history .elx-conversations__group .elx-conversations__group-title {
    width: 100%;
    padding: 4px 8px;
    margin: 0;
    font-size: 12px;
    line-height: 20px;
    color: var(--el-text-color-secondary);
    background-color: var(--el-bg-color-overlay);
  }

  .el-popover.ai-dchat-history .elx-conversations-item {
    display: flex;
    align-items: center;
    height: 36px;
    padding: 0 8px;
    margin: 0;
  }

  .el-popover.ai-dchat-history .elx-conversations-item:hover,
  .el-popover.ai-dchat-history .elx-conversations-item.elx-conversations-item--hovered,
  .el-popover.ai-dchat-history .elx-conversations-item.elx-conversations-item--menu-opened {
    background-color: var(--el-fill-color-light);
  }

  .el-popover.ai-dchat-history .elx-conversations-item.elx-conversations-item--active {
    background-color: var(--art-active-color, var(--el-color-primary-light-9));
  }

  .el-popover.ai-dchat-history .elx-conversations-item__content .elx-conversations-item__label {
    font-size: 13px;
    color: var(--el-text-color-primary);
  }

  .el-popover.ai-dchat-history .elx-conversations-item--active .elx-conversations-item__label {
    font-weight: 500;
    color: var(--art-primary-text, var(--el-color-primary));
  }

  .el-popover.ai-dchat-history
    .elx-conversations-item__content
    .elx-conversations-dropdown-more-icon:hover {
    background-color: var(--el-fill-color);
  }
</style>
