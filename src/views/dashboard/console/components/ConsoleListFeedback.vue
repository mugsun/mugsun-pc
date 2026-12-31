<template>
  <div v-if="state.failed" class="card-error" role="alert" :data-test="kind + '-error'">
    <span>{{
      kind === 'todo'
        ? t('pages.dashboard.console.todoFailed')
        : t('pages.dashboard.console.noticeFailed')
    }}</span>
    <span v-if="count">{{ t('pages.dashboard.console.showingPrevious') }}</span>
    <ElButton data-gate-action="query" size="small" :loading="state.pending" @click="emit('retry')">
      {{ t('common.session.retry') }}
    </ElButton>
  </div>
  <ArtEmptyState
    v-if="empty && !state.failed"
    :scene="kind === 'todo' ? 'empty-todo' : 'empty-notice'"
    size="compact"
    :description="
      kind === 'todo' ? t('pages.dashboard.console.noTodo') : t('pages.dashboard.console.noNotice')
    "
  >
    <template v-if="action" #actions>
      <ElButton
        data-gate-action="query"
        size="small"
        plain
        type="primary"
        @click="emit('open', action.path)"
      >
        {{ action.label }}
      </ElButton>
    </template>
  </ArtEmptyState>
</template>

<script setup lang="ts">
  import { useI18n } from 'vue-i18n'
  import ArtEmptyState from '@/components/core/others/art-empty-state/index.vue'
  import type { CardState } from '../composables/consoleCard'
  defineProps<{
    kind: 'todo' | 'notice'
    state: CardState
    count: number
    empty: boolean
    action: { path: string; label: string } | null
  }>()
  const emit = defineEmits<{ retry: []; open: [path: string] }>()
  const { t } = useI18n()
</script>

<style lang="scss" scoped>
  .console-page {
    .card-error {
      display: flex;
      flex-wrap: wrap;
      gap: 8px;
      align-items: center;
      padding: 12px;
      font-size: 13px;
      color: var(--el-text-color-primary);
      background: var(--el-color-warning-light-9);
      border-radius: 8px;
    }
  }
</style>
