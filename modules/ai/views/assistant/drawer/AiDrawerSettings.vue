<template>
  <div class="ai-dchat__chips">
    <template v-if="!narrow">
      <ElDropdown
        trigger="click"
        placement="top-start"
        max-height="280px"
        popper-class="ai-dchat-chip-menu"
        @command="pickModel"
      >
        <button type="button" class="ai-dchat__chip" :aria-label="$t('aiDrawer.model')">
          <ElTooltip :content="modelLabel" placement="top" :show-after="300">
            <span class="ai-dchat__chip-text">{{ modelLabel }}</span>
          </ElTooltip>
          <ElIcon :size="12"><ArrowDown /></ElIcon>
        </button>
        <template #dropdown>
          <ElDropdownMenu>
            <ElDropdownItem
              v-for="m in chatModels"
              :key="m.id"
              :command="m.id"
              :class="{ 'is-active': m.id === modelId }"
              >{{ m.modelName }}</ElDropdownItem
            >
            <ElDropdownItem v-if="!chatModels.length" disabled>{{
              $t('aiDrawer.noModel')
            }}</ElDropdownItem>
          </ElDropdownMenu>
        </template>
      </ElDropdown>
      <ElDropdown
        trigger="click"
        placement="top-start"
        max-height="280px"
        popper-class="ai-dchat-chip-menu"
        @command="pickKnowledge"
      >
        <button
          type="button"
          class="ai-dchat__chip"
          :class="{ 'is-placeholder': !knowledgeId }"
          :aria-label="$t('aiDrawer.knowledge')"
        >
          <ElTooltip :content="knowledgeLabel" placement="top" :show-after="300">
            <span class="ai-dchat__chip-text">{{ knowledgeLabel }}</span>
          </ElTooltip>
          <ElIcon :size="12"><ArrowDown /></ElIcon>
        </button>
        <template #dropdown>
          <ElDropdownMenu>
            <ElDropdownItem :command="NONE">{{ $t('aiDrawer.noKnowledge') }}</ElDropdownItem>
            <ElDropdownItem
              v-for="k in knowledgeList"
              :key="k.id"
              :command="k.id"
              :class="{ 'is-active': k.id === knowledgeId }"
              >{{ k.name }}</ElDropdownItem
            >
          </ElDropdownMenu>
        </template>
      </ElDropdown>
    </template>
    <ElPopover v-else trigger="click" placement="top-start" :width="260">
      <template #reference>
        <ElButton
          data-gate-action="edit"
          text
          class="ai-dchat__icon-btn"
          :aria-label="$t('aiDrawer.settings')"
        >
          <ElIcon :size="16"><Setting /></ElIcon>
        </ElButton>
      </template>
      <div class="ai-dchat__settings">
        <label>{{ $t('aiDrawer.model') }}</label>
        <ElSelect
          :model-value="modelId ?? undefined"
          :placeholder="$t('aiDrawer.selectModel')"
          :teleported="false"
          @change="pickModel"
        >
          <ElOption v-for="m in chatModels" :key="m.id" :label="m.modelName" :value="m.id" />
        </ElSelect>
        <label>{{ $t('aiDrawer.knowledge') }}</label>
        <ElSelect :model-value="knowledgeId ?? NONE" :teleported="false" @change="pickKnowledge">
          <ElOption :label="$t('aiDrawer.noKnowledge')" :value="NONE" />
          <ElOption v-for="k in knowledgeList" :key="k.id" :label="k.name" :value="k.id" />
        </ElSelect>
      </div>
    </ElPopover>
  </div>
</template>

<script setup lang="ts">
  import { computed } from 'vue'
  import { useI18n } from 'vue-i18n'
  import { ArrowDown, Setting } from '@element-plus/icons-vue'
  import type { AiId } from '../../../api'
  import type { ChatModel, ChatKnowledge } from '../shared/chatMessages'
  const props = defineProps<{
    narrow: boolean
    modelId: AiId | null
    knowledgeId: AiId | null
    chatModels: ChatModel[]
    knowledgeList: ChatKnowledge[]
  }>()
  const emit = defineEmits<{ model: [id: AiId]; knowledge: [id: AiId | null] }>()
  const { t } = useI18n()
  const NONE = '__none__'
  function pickModel(id: AiId) {
    emit('model', id)
  }
  function pickKnowledge(id: AiId) {
    emit('knowledge', id === NONE ? null : id)
  }
  const modelLabel = computed(
    () =>
      props.chatModels.find((m) => m.id === props.modelId)?.modelName || t('aiDrawer.selectModel')
  )
  const knowledgeLabel = computed(
    () =>
      props.knowledgeList.find((k) => k.id === props.knowledgeId)?.name || t('aiDrawer.knowledge')
  )
</script>

<style lang="scss" scoped>
  .ai-dchat__icon-btn.el-button {
    width: 32px;
    height: 32px;
    padding: 0;
    margin: 0;
    color: var(--el-text-color-regular);
    border-radius: 8px;
  }

  .ai-dchat__chips {
    display: flex;
    gap: 8px;
    align-items: center;
    min-width: 0;
  }

  .ai-dchat__chip {
    display: inline-flex;
    gap: 4px;
    align-items: center;
    max-width: 180px;
    height: 24px;
    padding: 0 8px;
    font-size: 12px;
    color: var(--el-text-color-regular);
    cursor: pointer;
    background: var(--el-fill-color-light);
    border: none;
    border-radius: 6px;
  }

  .ai-dchat__chip:hover {
    background: var(--el-fill-color);
  }

  .ai-dchat__chip:focus-visible,
  .ai-dchat__icon-btn.el-button:focus-visible {
    outline: 2px solid var(--el-color-primary) !important;
    outline-offset: 2px;
  }

  .ai-dchat__chip.is-placeholder {
    color: var(--el-text-color-secondary);
  }

  .ai-dchat__chip-text {
    min-width: 0;
    overflow: hidden;
    text-overflow: ellipsis;
    white-space: nowrap;
  }

  .ai-dchat__settings {
    display: flex;
    flex-direction: column;
    gap: 8px;
    font-size: 12px;
    color: var(--el-text-color-secondary);
  }
</style>
<style>
  .ai-dchat-chip-menu .el-dropdown-menu__item.is-active {
    font-weight: 500;
    color: var(--art-primary-text, var(--el-color-primary));
  }
</style>
