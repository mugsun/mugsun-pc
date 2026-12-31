<template>
  <ElDialog
    v-model="viewVisible"
    :title="viewTitle"
    width="min(960px, 94vw)"
    align-center
    destroy-on-close
    :close-on-click-modal="false"
  >
    <div v-if="viewLoading" v-loading="true" class="help-loading"></div>
    <div v-else-if="viewFailed" role="alert">
      {{ t('common.session.loadFailed') }}
      <ElButton data-gate-action="query" @click="emit('retry')">{{
        t('common.session.retry')
      }}</ElButton>
    </div>
    <div v-else-if="outline" class="help-preview">
      <nav v-if="outline.headings.length" :aria-label="t('c5LowcodeGen.help.outline')">
        <strong>{{ t('c5LowcodeGen.help.outline') }}</strong>
        <ElButton
          v-for="heading in outline.headings"
          :key="heading.id"
          data-gate-ignore="shell"
          text
          :aria-current="activeHeading === heading.id ? 'location' : undefined"
          :style="{ paddingInlineStart: (heading.level - 1) * 12 + 8 + 'px' }"
          @click="jumpToHeading(heading.id)"
        >
          {{ heading.title }}
        </ElButton>
      </nav>
      <article ref="viewBody" class="help-content" tabindex="0"></article>
    </div>
  </ElDialog>
</template>

<script setup lang="ts">
  import { ref, watch } from 'vue'
  import { useI18n } from 'vue-i18n'
  import type { buildDocOutline } from './docOutlineHelper'

  const { t } = useI18n()
  const viewVisible = defineModel<boolean>({ required: true })
  const activeHeading = defineModel<string>('heading', { required: true })
  const props = defineProps<{
    viewTitle: string
    viewLoading: boolean
    viewFailed: boolean
    outline?: ReturnType<typeof buildDocOutline>
  }>()
  const emit = defineEmits<{ retry: [] }>()
  const viewBody = ref<HTMLElement>()
  const jumpToHeading = (id: string) => {
    const element = Array.from(
      viewBody.value?.querySelectorAll<HTMLElement>('[data-toc-id]') ?? []
    ).find((node) => node.id === id)
    if (!element) return
    activeHeading.value = id
    element.scrollIntoView?.({ behavior: 'smooth', block: 'start' })
  }
  watch(
    [viewBody, () => props.outline],
    ([body, result]) => {
      if (body && result) body.replaceChildren(result.fragment.cloneNode(true))
    },
    { flush: 'post' }
  )
  defineExpose({ jumpToHeading })
</script>

<style scoped>
  .help-loading {
    min-height: 128px;
  }

  .help-preview {
    display: flex;
    gap: 16px;
  }

  .help-preview nav {
    flex: 0 0 26%;
    max-height: 62vh;
    overflow: auto;
    border-inline-end: 1px solid var(--el-border-color-light);
  }

  .help-preview nav :deep(.el-button) {
    display: flex;
    justify-content: start;
    width: 100%;
    height: auto;
    margin: 4px 0;
    line-height: 1.5;
    text-align: start;
    overflow-wrap: anywhere;
    white-space: normal;
  }

  .help-preview nav [aria-current] {
    color: var(--el-color-primary);
    background: var(--el-color-primary-light-9);
  }

  .help-content {
    flex: 1;
    min-width: 0;
    max-height: 62vh;
    overflow: auto;
    line-height: 1.7;
    overflow-wrap: anywhere;
  }

  .help-content :deep(img) {
    max-width: 100%;
  }

  .help-content :deep([data-toc-id]) {
    margin: 12px 0;
    font-weight: 600;
    scroll-margin-top: 8px;
  }

  @media (width <= 768px) {
    .help-preview {
      flex-direction: column;
    }

    .help-preview nav {
      flex-basis: auto;
      max-height: 18vh;
    }

    .help-content {
      flex: auto;
      max-height: 44vh;
    }
  }
</style>
