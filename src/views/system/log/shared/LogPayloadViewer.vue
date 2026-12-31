<template>
  <span v-if="!raw">{{ emptyText || '—' }}</span>
  <div v-else class="log-payload">
    <div class="payload-actions">
      <ElButton data-gate-action="query" size="small" @click="copyText(raw)">
        {{ t('pages.system.logShared.copyRaw') }}
      </ElButton>
      <ElButton v-if="formatted" data-gate-action="query" size="small" @click="copyText(formatted)">
        {{ t('pages.system.logShared.copyFormatted') }}
      </ElButton>
      <ElButton
        v-if="formatted"
        data-gate-action="query"
        size="small"
        text
        @click="original = !original"
      >
        {{
          t(original ? 'pages.system.logShared.showFormatted' : 'pages.system.logShared.showRaw')
        }}
      </ElButton>
      <ElButton
        data-gate-action="query"
        size="small"
        text
        :aria-expanded="!collapsed"
        @click="collapsed = !collapsed"
      >
        {{ t(collapsed ? 'pages.system.logShared.expand' : 'pages.system.logShared.collapse') }}
      </ElButton>
    </div>
    <template v-if="!collapsed">
      <p v-if="shown.length > PREVIEW_LIMIT" role="status">{{
        t('pages.system.logShared.truncated', { count: PREVIEW_LIMIT })
      }}</p>
      <pre tabindex="0" :class="{ stack: kind === 'stack' }">{{
        shown.slice(0, PREVIEW_LIMIT)
      }}</pre>
    </template>
  </div>
</template>

<script setup lang="ts">
  import { computed, ref, watch } from 'vue'
  import { useClipboard } from '@vueuse/core'
  import { ElMessage } from 'element-plus'
  import { useI18n } from 'vue-i18n'
  import { formatPayload, PREVIEW_LIMIT, rawText } from './payload'

  const props = defineProps<{
    value: unknown
    kind?: 'json' | 'stack' | 'text'
    emptyText?: string
  }>()
  const { t } = useI18n()
  const { copy } = useClipboard({ legacy: true })
  const collapsed = ref(false)
  const original = ref(false)
  const raw = computed(() => rawText(props.value))
  const formatted = computed(() =>
    !props.kind || props.kind === 'json' ? formatPayload(raw.value) : undefined
  )
  const shown = computed(() => (original.value ? raw.value : (formatted.value ?? raw.value)))
  watch(raw, () => {
    original.value = false
    collapsed.value = false
  })
  async function copyText(text: string) {
    try {
      await copy(text)
      ElMessage.success(t('common.copied'))
    } catch {
      ElMessage.warning(t('common.copyFailed'))
    }
  }
</script>

<style scoped>
  .log-payload {
    min-width: 0;
    max-width: 100%;
    container-type: inline-size;
    color: var(--el-text-color-primary);
  }

  .payload-actions {
    display: flex;
    flex-wrap: wrap;
    gap: 8px;
  }

  .payload-actions :deep(.el-button) {
    margin: 0;
  }

  @container (width <= 300px) {
    .payload-actions :deep(.el-button) {
      flex: 1 1 112px;
      min-height: 32px;
    }
  }

  pre {
    max-height: min(36vh, 320px);
    padding: 12px;
    margin: 8px 0 0;
    overflow: auto;
    font: 13px/1.6 var(--art-font-mono, monospace);
    color: var(--el-text-color-primary);
    overflow-wrap: anywhere;
    white-space: pre-wrap;
    background: var(--el-fill-color-light);
    border-radius: 6px;
  }

  pre:focus-visible {
    outline: 2px solid var(--el-color-primary);
  }

  .stack {
    border-inline-start: 3px solid var(--el-color-danger);
  }

  p {
    margin: 8px 0;
    font-size: 12px;
    color: var(--el-text-color-regular);
  }
</style>
