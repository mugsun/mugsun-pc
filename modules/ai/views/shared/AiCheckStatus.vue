<template>
  <section class="ai-check-status" role="status" aria-live="polite">
    <strong>{{ name }}</strong>
    <template v-if="result">
      <ElTag :type="result.ok ? 'success' : 'danger'" effect="plain" size="small">
        {{ $t(result.ok ? 'aiCheck.connected' : 'aiCheck.failed') }}
      </ElTag>
      <span class="tabular-nums">{{ result.latencyMs }} ms</span>
      <span v-if="result.provider || result.model">{{
        [result.provider, result.model].filter(Boolean).join(' / ')
      }}</span>
      <time :datetime="result.checkedAt">{{
        $t('aiCheck.checkedAt', { time: result.checkedAt })
      }}</time>
      <span v-if="!result.ok && result.errorSummary" class="ai-check-error">{{
        result.errorSummary
      }}</span>
    </template>
    <template v-else>
      <span>{{ $t('aiCheck.unavailable') }}</span>
      <ElButton v-if="retry" data-gate-action="query" size="small" @click="retry">{{
        $t('aiCheck.retry')
      }}</ElButton>
    </template>
  </section>
</template>

<script setup lang="ts">
  import type { AiCheckSummary } from './useAiCheck'
  defineProps<{ name: string; result?: AiCheckSummary; retry?: () => void }>()
</script>

<style scoped>
  .ai-check-status {
    display: flex;
    flex: none;
    flex-wrap: wrap;
    gap: 8px 16px;
    align-items: center;
    padding: 12px 16px;
    margin-bottom: 12px;
    color: var(--el-text-color-primary);
    overflow-wrap: anywhere;
    background: var(--el-fill-color-light);
    border-radius: var(--el-border-radius-base);
  }

  .ai-check-error {
    flex-basis: 100%;
    padding-inline-start: 8px;
    border-inline-start: 3px solid var(--el-color-danger);
  }
</style>
