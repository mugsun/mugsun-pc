<template>
  <div class="diagnostic" role="status">
    <ElTag :type="colors[result.level]" size="small">
      {{ result.ms }} ms · {{ t(levelLabel[result.level]) }}
    </ElTag>
    <template v-if="result.error">
      <ElTag type="danger" size="small">{{ t(errorKeys[result.error].label) }}</ElTag>
      <span>{{ t(errorKeys[result.error].tip) }}</span>
    </template>
  </div>
</template>
<script setup lang="ts">
  import { useI18n } from 'vue-i18n'
  import type { ProbeDiagnostic } from './modelDiagnostics'
  defineProps<{ result: ProbeDiagnostic }>()
  const { t } = useI18n()
  const levelLabel: Record<ProbeDiagnostic['level'], string> = {
    fast: 'c6AiGen.probe.fast',
    normal: 'c6AiGen.probe.normal',
    slow: 'c6AiGen.probe.slow',
    critical: 'c6AiGen.probe.critical'
  }
  const errorKeys: Record<NonNullable<ProbeDiagnostic['error']>, { label: string; tip: string }> = {
    auth: { label: 'c6AiGen.probe.errors.auth', tip: 'c6AiGen.probe.tips.auth' },
    rate_limit: { label: 'c6AiGen.probe.errors.rate_limit', tip: 'c6AiGen.probe.tips.rate_limit' },
    timeout: { label: 'c6AiGen.probe.errors.timeout', tip: 'c6AiGen.probe.tips.timeout' },
    network: { label: 'c6AiGen.probe.errors.network', tip: 'c6AiGen.probe.tips.network' },
    http_client: {
      label: 'c6AiGen.probe.errors.http_client',
      tip: 'c6AiGen.probe.tips.http_client'
    },
    http_server: {
      label: 'c6AiGen.probe.errors.http_server',
      tip: 'c6AiGen.probe.tips.http_server'
    },
    unknown: { label: 'c6AiGen.probe.errors.unknown', tip: 'c6AiGen.probe.tips.unknown' }
  }
  const colors = {
    fast: 'success',
    normal: 'primary',
    slow: 'warning',
    critical: 'danger'
  } as const
</script>
<style scoped>
  .diagnostic {
    display: flex;
    flex-wrap: wrap;
    gap: 8px;
    align-items: center;
    margin-bottom: 12px;
    font-size: 13px;
    color: var(--el-text-color-regular);
  }
</style>
