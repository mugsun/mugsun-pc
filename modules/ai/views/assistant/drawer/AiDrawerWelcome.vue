<template>
  <div class="ai-dchat__welcome">
    <Welcome
      variant="borderless"
      :title="$t('aiDrawer.welcomeTitle')"
      :description="$t('aiDrawer.welcomeDesc')"
      :class-names="{ title: 'ai-dchat__w-title', description: 'ai-dchat__w-desc' }"
    >
      <template #image>
        <div class="ai-dchat__logo"><ArtLogo :size="44" on-dark /></div>
      </template>
    </Welcome>
    <div class="ai-dchat__prompts" :class="{ 'is-single': promptSingle }">
      <Prompts :items="promptItems" wrap @item-click="onPromptClick" />
    </div>
  </div>
</template>

<script setup lang="ts">
  import { computed } from 'vue'
  import { useI18n } from 'vue-i18n'
  import { Prompts, Welcome } from 'vue-element-plus-x'

  defineProps<{ promptSingle: boolean }>()
  const emit = defineEmits<{ ask: [text: string] }>()
  const { t } = useI18n()
  function onPromptClick(item: { label?: string }) {
    if (item?.label) emit('ask', item.label)
  }
  const promptItems = computed(() =>
    ['ex1', 'ex2', 'ex3', 'ex4'].map((k) => ({ key: k, label: t(`aiDrawer.${k}`) }))
  )
</script>

<style lang="scss" scoped>
  /* —— 空状态 —— */
  .ai-dchat__welcome {
    display: flex;
    flex-direction: column;
    gap: 16px;
    align-items: center;
    height: 100%;
    padding: 0 16px;
    padding-top: 30%;
    overflow: auto;
  }

  .ai-dchat__welcome :deep(.elx-welcome) {
    flex-direction: column;
    gap: 12px;
    align-items: center;
    padding: 0;
    text-align: center;
    background: transparent;
  }

  .ai-dchat__welcome :deep(.ai-dchat__w-title) {
    margin: 0;
    font-size: 18px;
    font-weight: 500;
    line-height: 28px;
    color: var(--el-text-color-primary);
  }

  .ai-dchat__welcome :deep(.ai-dchat__w-desc) {
    margin: 4px 0 0;
    font-size: 13px;
    line-height: 20px;
    color: var(--el-text-color-secondary);
  }

  .ai-dchat__logo {
    display: flex;
    align-items: center;
    justify-content: center;
    width: 48px;
    height: 48px;
    border-radius: 12px;
  }

  .ai-dchat__prompts {
    width: 100%;
    max-width: 480px;
  }

  .ai-dchat__prompts :deep(.elx-prompts) {
    width: 100%;
  }

  .ai-dchat__prompts :deep(.elx-prompts__items) {
    display: grid;
    grid-template-columns: repeat(2, minmax(0, 1fr));
    gap: 8px;
  }

  .ai-dchat__prompts.is-single :deep(.elx-prompts__items) {
    grid-template-columns: minmax(0, 1fr);
  }

  .ai-dchat__prompts :deep(.elx-prompts__item) {
    min-height: 40px;
    padding: 8px 12px;
    margin: 0;
    font-size: 13px;
    color: var(--el-text-color-regular);
    background: var(--el-bg-color);
    border: 1px solid var(--el-border-color-lighter);
    border-radius: 8px;
    transition:
      background-color 0.15s ease,
      border-color 0.15s ease;
  }

  html.dark .ai-dchat__prompts :deep(.elx-prompts__item) {
    background: var(--el-fill-color-light);
    border-color: color-mix(in srgb, var(--el-color-white) 9%, transparent);
  }

  .ai-dchat__prompts :deep(.elx-prompts__item .elx-prompts__item-label) {
    margin: 0;
    font-size: 13px;
    color: var(--el-text-color-regular);
  }

  .ai-dchat__prompts :deep(.elx-prompts__item:hover) {
    background: var(--art-surface-subtle, var(--el-bg-color));
    border-color: color-mix(in srgb, var(--el-color-primary) 55%, var(--el-border-color));
  }

  html.dark .ai-dchat__prompts :deep(.elx-prompts__item:hover) {
    background: var(--el-fill-color-dark);
    border-color: color-mix(in srgb, var(--art-primary-text) 55%, transparent);
  }
</style>
