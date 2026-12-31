<template>
  <div class="ai-chat-welcome">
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
          @click="emit('start', item.text)"
        >
          <ArtSvgIcon :icon="item.icon" class="ai-chat-starter__icon" />
          <span class="ai-chat-starter__text">{{ item.text }}</span>
          <ArtSvgIcon icon="ri:arrow-right-s-line" class="ai-chat-starter__arrow" />
        </button>
      </div>
    </div>
  </div>
</template>

<script setup lang="ts">
  import ArtEmptyState from '@/components/core/others/art-empty-state/index.vue'
  import { useI18n } from 'vue-i18n'

  import { computed } from 'vue'
  const { t } = useI18n()
  defineProps<{ streaming: boolean }>()
  const emit = defineEmits<{ start: [text: string] }>()
  const starterPrompts = computed(() => [
    { key: 'ex1', icon: 'ri:shield-keyhole-line', text: t('aiDrawer.ex1') },
    { key: 'ex2', icon: 'ri:line-chart-line', text: t('aiDrawer.ex2') },
    { key: 'ex3', icon: 'ri:code-box-line', text: t('aiDrawer.ex3') },
    { key: 'ex4', icon: 'ri:question-line', text: t('aiDrawer.ex4') }
  ])
</script>

<style lang="scss" scoped>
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
</style>
