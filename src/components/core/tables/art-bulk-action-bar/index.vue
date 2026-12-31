<!-- 表格批量操作条：勾选后平滑显现，展示已选数量、批量动作插槽与取消选择 -->
<template>
  <Transition name="art-bulk-bar">
    <div
      v-if="selectedCount > 0 || failedCount > 0"
      class="art-bulk-action-bar"
      :class="`is-${mode}`"
      role="region"
      :aria-label="t('table.bulkAction.label')"
      :aria-busy="executing"
      aria-live="polite"
    >
      <div class="art-bulk-action-bar__info">
        <template v-if="selectedCount > 0">
          <span class="art-bulk-action-bar__dot" aria-hidden="true" />
          <span class="art-bulk-action-bar__text tabular-nums">{{ selectedText }}</span>
        </template>
        <span v-if="failedCount > 0" class="art-bulk-action-bar__failed tabular-nums">
          {{ t('table.bulkAction.failed', { count: failedCount }) }}
        </span>
      </div>
      <div class="art-bulk-action-bar__actions">
        <slot v-if="selectedCount > 0" />
        <ElButton
          v-if="failedCount > 0"
          type="danger"
          plain
          size="small"
          data-gate-action="delete"
          :loading="executing"
          @click="emit('retry')"
        >
          <ArtSvgIcon icon="ri:refresh-line" class="btn-icon" />
          {{ t('table.bulkAction.retry') }}
        </ElButton>
        <ElButton
          v-if="selectedCount > 0"
          :disabled="executing"
          link
          type="info"
          size="small"
          data-gate-action="query"
          class="art-bulk-action-bar__clear"
          @click="emit('clear')"
        >
          <ArtSvgIcon icon="ri:close-line" class="btn-icon" />
          {{ clearText }}
        </ElButton>
      </div>
    </div>
  </Transition>
</template>

<script setup lang="ts">
  import { computed } from 'vue'
  import { ElButton } from 'element-plus'
  import { useI18n } from 'vue-i18n'
  import ArtSvgIcon from '@/components/core/base/art-svg-icon/index.vue'

  defineOptions({ name: 'ArtBulkActionBar' })

  const props = withDefaults(
    defineProps<{
      /** 当前已勾选行数量 */
      selectedCount: number
      /** 可独立于当前勾选显示上次操作的失败项。 */
      failedCount?: number
      executing?: boolean
      /** 呈现模式：inline 紧贴表头下方不遮挡分页；floating 底部悬浮胶囊 */
      mode?: 'inline' | 'floating'
    }>(),
    {
      mode: 'inline',
      failedCount: 0,
      executing: false
    }
  )

  const emit = defineEmits<{
    (e: 'clear'): void
    (e: 'retry'): void
  }>()

  const { t, te } = useI18n()

  const selectedText = computed(() => {
    if (te('table.bulkAction.selected')) {
      return t('table.bulkAction.selected', { count: props.selectedCount })
    }
    return `已选 ${props.selectedCount} 项`
  })

  const clearText = computed(() =>
    te('table.bulkAction.clear') ? t('table.bulkAction.clear') : '取消选择'
  )
</script>

<style lang="scss" scoped>
  .art-bulk-action-bar {
    box-sizing: border-box;
    display: flex;
    flex-wrap: wrap;
    gap: 8px 16px;
    align-items: center;
    justify-content: space-between;
    padding: 8px 14px;
    background-color: color-mix(in srgb, var(--el-color-primary) 8%, var(--default-box-color));
    border: 1px solid color-mix(in srgb, var(--el-color-primary) 26%, var(--default-border));
    border-radius: var(--art-radius-sm, 6px);

    &.is-inline {
      margin-top: 10px;
    }

    &.is-floating {
      position: fixed;
      bottom: 24px;
      left: 50%;
      z-index: 1200;
      min-width: min(420px, calc(100vw - 32px));
      padding: 10px 18px;
      background-color: color-mix(in srgb, var(--default-box-color) 92%, transparent);
      border-radius: 999px;
      box-shadow: var(--art-shadow-lg, 0 12px 32px rgb(15 23 42 / 14%));
      backdrop-filter: blur(12px);
      transform: translateX(-50%);
    }

    &__info {
      display: inline-flex;
      flex-wrap: wrap;
      gap: 8px;
      align-items: center;
      font-size: 13px;
      font-weight: 500;
      color: var(--art-gray-900);
    }

    &__dot {
      width: 8px;
      height: 8px;
      background-color: var(--el-color-primary);
      border-radius: 50%;
    }

    &__failed {
      color: var(--el-text-color-primary);
      border-bottom: 2px solid var(--el-color-danger);
    }

    &__actions {
      display: inline-flex;
      flex-wrap: wrap;
      gap: 8px;
      align-items: center;

      :deep(.el-button + .el-button) {
        margin-left: 0;
      }
    }

    &__clear {
      font-size: 13px;
    }
  }

  @media (width <= 480px) {
    .art-bulk-action-bar {
      gap: 8px;
      max-width: 100%;
      padding: 8px 12px;

      &.is-floating {
        bottom: calc(12px + env(safe-area-inset-bottom));
        width: calc(100vw - 32px);
        min-width: 0;
        padding: 12px;
        border-radius: var(--art-radius-sm, 6px);
      }

      &__actions {
        width: 100%;
        min-width: 0;

        :deep(.el-button) {
          max-width: 100%;
          height: auto;
          min-height: 32px;
          line-height: 1.4;
          overflow-wrap: anywhere;
          white-space: normal;
        }
      }
    }
  }

  html.dark .art-bulk-action-bar {
    background-color: color-mix(in srgb, var(--el-color-primary) 14%, var(--default-box-color));
    border-color: color-mix(in srgb, var(--el-color-primary) 34%, var(--default-border));

    &.is-floating {
      background-color: color-mix(in srgb, var(--default-box-color) 90%, transparent);
      box-shadow: 0 14px 36px rgb(0 0 0 / 45%);
    }
  }

  .art-bulk-bar-enter-active,
  .art-bulk-bar-leave-active {
    transition:
      opacity 0.18s ease,
      transform 0.18s ease;
  }

  .art-bulk-bar-enter-from,
  .art-bulk-bar-leave-to {
    opacity: 0;
    transform: translateY(-4px);
  }

  .is-floating.art-bulk-bar-enter-from,
  .is-floating.art-bulk-bar-leave-to {
    transform: translate(-50%, 10px);
  }
</style>
