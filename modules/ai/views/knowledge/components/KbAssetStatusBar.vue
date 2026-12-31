<template>
  <div class="filters" role="group" :aria-label="t('aiKbDetail.colVectorStatus')">
    <ElButton
      v-for="filter in filters"
      :key="filter"
      data-gate-action="query"
      round
      size="small"
      :type="assetFilter === filter ? 'primary' : 'default'"
      :aria-pressed="assetFilter === filter"
      @click="assetFilter = filter"
    >
      {{ t(filterLabels[filter]) }} · {{ counts[filter] }}
    </ElButton>
  </div>
  <div v-if="counts.failed || progress.total" class="retry-bar" aria-live="polite">
    <ElButton
      v-if="counts.failed"
      data-gate-action="edit"
      type="warning"
      plain
      :loading="retrying"
      :disabled="loading || retrying"
      @click="emit('retry')"
    >
      {{ t('c5AiRagOps.asset.retryAll', { n: counts.failed }) }}
    </ElButton>
    <template v-if="progress.total">
      <ElProgress
        v-if="retrying"
        :percentage="Math.round((100 * progress.completed) / progress.total)"
      />
      <span>{{
        t('c5AiRagOps.asset.summary', {
          completed: progress.completed,
          total: progress.total,
          failed: progress.failed
        })
      }}</span>
      <time v-if="progress.checkedAt" :datetime="progress.checkedAt">{{
        new Date(progress.checkedAt).toLocaleString(locale)
      }}</time>
    </template>
  </div>
</template>

<script setup lang="ts">
  import { useI18n } from 'vue-i18n'
  import type { KbAssetStatusFilter, RetryProgress } from '../composables/useKbAssetOps'

  const { t, locale } = useI18n()
  const assetFilter = defineModel<KbAssetStatusFilter>({ required: true })
  defineProps<{
    counts: Record<KbAssetStatusFilter, number>
    progress: RetryProgress
    loading: boolean
    retrying: boolean
  }>()
  const emit = defineEmits<{ retry: [] }>()
  const filterLabels: Record<KbAssetStatusFilter, string> = {
    all: 'c5AiRagOps.asset.all',
    indexing: 'c5AiRagOps.asset.indexing',
    ready: 'c5AiRagOps.asset.ready',
    failed: 'c5AiRagOps.asset.failed'
  }
  const filters: KbAssetStatusFilter[] = ['all', 'indexing', 'ready', 'failed']
</script>

<style scoped>
  .filters,
  .retry-bar {
    display: flex;
    flex-wrap: wrap;
    gap: 8px;
    align-items: center;
    margin-bottom: 12px;
  }

  .filters :deep(.el-button) {
    margin: 0;
  }

  .retry-bar {
    padding: 10px;
    font-size: 13px;
    color: var(--el-text-color-regular);
    overflow-wrap: anywhere;
    background: var(--el-fill-color-light);
    border-radius: 6px;
  }

  .retry-bar :deep(.el-progress) {
    flex: 1;
    min-width: 120px;
  }

  .retry-bar time {
    color: var(--el-text-color-secondary);
  }

  @media (width <= 640px) {
    .filters {
      display: grid;
      grid-template-columns: repeat(2, minmax(0, 1fr));
    }

    .filters :deep(.el-button),
    .retry-bar :deep(.el-button) {
      width: 100%;
      height: auto;
      min-height: 32px;
      overflow-wrap: anywhere;
      white-space: normal;
    }

    .retry-bar :deep(.el-progress) {
      flex-basis: 100%;
    }
  }
</style>
