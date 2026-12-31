<template>
  <div class="quick-grid">
    <button
      v-for="q in shortcuts"
      :key="q.path"
      type="button"
      class="quick-item"
      @click="emit('open', q.path)"
    >
      <span
        class="quick-badge"
        :style="{ '--badge-tint': shortcutMeta(q.path).tint }"
        aria-hidden="true"
      >
        <ArtSvgIcon :icon="shortcutMeta(q.path).icon" class="quick-icon" />
      </span>
      <span class="quick-name" :title="q.name">{{ q.name }}</span>
    </button>
  </div>
</template>

<script setup lang="ts">
  import type { Shortcut } from '../composables/useConsoleShortcuts'
  defineProps<{ shortcuts: Shortcut[] }>()
  const emit = defineEmits<{ open: [path: string] }>()
  const SHORTCUT_META: Record<string, { icon: string; tint: string }> = {
    '/system/user': { icon: 'ri:user-3-line', tint: 'var(--el-color-primary)' },
    '/system/role': { icon: 'ri:shield-keyhole-line', tint: 'var(--el-color-warning)' },
    '/system/menu': { icon: 'ri:menu-line', tint: 'var(--el-color-primary)' },
    '/system/dept': { icon: 'ri:building-line', tint: 'var(--el-color-success)' },
    '/system/post': { icon: 'ri:user-settings-line', tint: 'var(--el-color-success)' },
    '/system/dict': { icon: 'ri:book-2-line', tint: 'var(--art-console-accent)' },
    '/system/param': { icon: 'ri:settings-3-line', tint: 'var(--el-color-info)' },
    '/saas/tenant': { icon: 'ri:community-line', tint: 'var(--el-color-primary)' },
    '/system/notice': { icon: 'ri:notification-2-line', tint: 'var(--el-color-warning)' },
    '/system/my-notice': { icon: 'ri:mail-open-line', tint: 'var(--el-color-primary)' },
    '/system/message': { icon: 'ri:message-3-line', tint: 'var(--art-console-accent)' },
    '/system/flow-todo': { icon: 'ri:task-line', tint: 'var(--el-color-warning)' },
    '/system/flow-center': { icon: 'ri:git-branch-line', tint: 'var(--el-color-success)' },
    '/system/holiday': { icon: 'ri:calendar-line', tint: 'var(--art-console-accent)' },
    '/system/gen': { icon: 'ri:code-box-line', tint: 'var(--el-color-info)' },
    '/system/job': { icon: 'ri:timer-line', tint: 'var(--el-color-warning)' },
    '/system/report': { icon: 'ri:bar-chart-2-line', tint: 'var(--art-console-accent)' },
    '/ai/assistant': { icon: 'ri:chat-ai-line', tint: 'var(--el-color-success)' },
    '/gis/workspace': { icon: 'ri:map-2-line', tint: 'var(--el-color-success)' },
    '/track/overview': { icon: 'ri:line-chart-line', tint: 'var(--art-console-accent)' },
    '/system/help-doc': { icon: 'ri:question-line', tint: 'var(--el-color-info)' },
    '/system/changelog': { icon: 'ri:history-line', tint: 'var(--el-color-info)' }
  }
  const shortcutMeta = (path: string) =>
    SHORTCUT_META[path] || { icon: 'ri:apps-2-line', tint: 'var(--el-color-primary)' }
</script>

<style lang="scss" scoped>
  .console-page {
    .quick-grid {
      --art-console-accent: color-mix(
        in srgb,
        var(--el-color-primary) 68%,
        var(--el-color-success)
      );

      display: grid;
      grid-template-columns: repeat(2, minmax(0, 1fr));
      gap: 8px;
    }

    .quick-item {
      display: flex;
      gap: 9px;
      align-items: center;
      min-width: 0;
      padding: 8px 10px;
      color: var(--art-gray-800);
      text-align: left;
      cursor: pointer;
      background: var(--art-surface-subtle);
      border: 1px solid var(--default-border);
      border-radius: 8px;
      transition:
        transform 0.16s cubic-bezier(0.16, 1, 0.3, 1),
        color 0.15s ease,
        background-color 0.15s ease,
        border-color 0.15s ease,
        box-shadow 0.15s ease;

      &:hover {
        color: var(--art-primary-text);
        background: var(--default-box-color);
        border-color: color-mix(in srgb, var(--el-color-primary) 34%, var(--default-border));
        box-shadow: var(--art-shadow-xs);
        transform: translateY(-1px);
      }

      &:focus-visible {
        outline: 2px solid var(--el-color-primary);
        outline-offset: 2px;
      }
    }

    .quick-badge {
      display: inline-flex;
      flex-shrink: 0;
      align-items: center;
      justify-content: center;
      width: 30px;
      height: 30px;
      color: var(--badge-tint);
      background: color-mix(in srgb, var(--badge-tint) 11%, transparent);
      border: 1px solid color-mix(in srgb, var(--badge-tint) 20%, transparent);
      border-radius: 7px;
    }

    .quick-icon {
      font-size: 15px;
    }

    .quick-name {
      overflow: hidden;
      text-overflow: ellipsis;
      font-size: 12.5px;
      font-weight: 500;
      white-space: nowrap;
    }
  }

  html.dark .console-page {
    .quick-badge {
      color: color-mix(in srgb, var(--badge-tint) 68%, var(--el-color-white));
      background: color-mix(in srgb, var(--badge-tint) 18%, transparent);
      border-color: color-mix(in srgb, var(--badge-tint) 32%, transparent);
    }
  }
</style>
