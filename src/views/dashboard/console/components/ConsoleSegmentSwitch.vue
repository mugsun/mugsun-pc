<template>
  <div class="seg-switch" role="tablist">
    <button
      v-for="tab in tabs"
      :key="tab.key"
      type="button"
      role="tab"
      class="seg-switch__btn"
      :class="{ 'is-active': selected === tab.key }"
      :aria-selected="selected === tab.key"
      :data-test="tab.testId"
      @click="emit('select', tab.key)"
    >
      <template v-if="tab.count !== undefined">
        <span>{{ tab.label }}</span>
        <span class="seg-count tabular-nums">{{ tab.count }}</span>
      </template>
      <template v-else>{{ tab.label }}</template>
    </button>
  </div>
</template>

<script setup lang="ts" generic="T extends string">
  defineProps<{
    selected: T
    tabs: { key: T; label: string; count?: number | string; testId?: string }[]
  }>()
  const emit = defineEmits<{ select: [key: T] }>()
</script>

<style lang="scss" scoped>
  .console-page {
    // 分段切换器（租户/部门 + 待办/最近操作共用）
    .seg-switch {
      display: inline-flex;
      gap: 2px;
      padding: 2px;
      background: var(--art-surface-subtle);
      border: 1px solid var(--default-border);
      border-radius: 7px;

      &__btn {
        display: inline-flex;
        gap: 5px;
        align-items: center;
        height: 24px;
        padding: 0 9px;
        font-size: 12px;
        font-weight: 500;
        color: var(--art-gray-500);
        cursor: pointer;
        background: transparent;
        border: none;
        border-radius: 5px;
        transition:
          background-color 0.15s ease,
          color 0.15s ease,
          box-shadow 0.15s ease;

        &:hover {
          color: var(--art-gray-900);
        }

        &:focus-visible {
          outline: 2px solid var(--el-color-primary);
          outline-offset: 1px;
        }

        &.is-active {
          font-weight: 600;
          color: var(--art-gray-900);
          background: var(--default-box-color);
          box-shadow: var(--art-shadow-xs);
        }
      }

      &--lg {
        .seg-switch__btn {
          height: 26px;
          padding: 0 10px;
          font-size: 13px;
        }
      }
    }

    .seg-count {
      display: inline-flex;
      align-items: center;
      justify-content: center;
      min-width: 18px;
      height: 17px;
      padding: 0 5px;
      font-size: 11px;
      font-weight: 600;
      color: var(--art-gray-600);
      background: var(--art-gray-200);
      border-radius: 999px;
    }

    .seg-switch__btn.is-active .seg-count {
      color: var(--art-primary-text);
      background: color-mix(in srgb, var(--el-color-primary) 12%, transparent);
    }
  }
</style>
