<template>
  <ElCollapse v-if="msg.thinkContent" :class="prefix + '__think'">
    <ElCollapseItem :title="$t('aiChat.thinking')" name="1">
      <pre>{{ msg.thinkContent }}</pre>
    </ElCollapseItem>
  </ElCollapse>
  <!-- renderMarkdown 负责转义、高亮和 DOMPurify 净化。 -->
  <!-- eslint-disable vue/no-v-html -->
  <div
    v-if="!drawer || msg.content"
    :class="drawer ? 'ai-dmsg-ai__md' : 'ai-msg__content'"
    v-html="renderMarkdown(msg.content, $t('aiDrawer.copy'))"
  />
  <!-- eslint-enable vue/no-v-html -->
  <slot />
  <div v-if="msg.refs?.length" :class="prefix + '__refs'">
    <div :class="prefix + '__refs-title'">{{ $t('aiChat.refs', { n: msg.refs.length }) }}</div>
    <div v-for="(r, ri) in msg.refs" :key="ri" :class="prefix + '__ref'">
      <span :class="prefix + '__ref-meta'">
        #{{ ri + 1 }}
        <template v-if="r.score != null"> · {{ Number(r.score).toFixed(3) }}</template>
        <template v-if="r.source"> · {{ r.source }}</template>
      </span>
      <div :class="drawer ? undefined : 'ai-msg__ref-body'">{{ r.content }}</div>
    </div>
  </div>
</template>

<script setup lang="ts">
  import { computed } from 'vue'
  import { renderMarkdown } from '../renderMarkdown'
  import type { ChatMsg } from './chatMessages'
  const props = defineProps<{ msg: ChatMsg; drawer?: boolean }>()
  const prefix = computed(() => (props.drawer ? 'ai-dmsg-ai' : 'ai-msg'))
</script>

<style lang="scss" scoped>
  .ai-msg__content {
    font-size: 14px;
    line-height: 1.6;
    overflow-wrap: break-word;
  }

  .ai-msg__refs {
    padding-top: 8px;
    margin-top: 10px;
    border-top: 1px dashed var(--el-border-color-lighter);
  }

  .ai-msg__refs-title {
    margin-bottom: 6px;
    font-size: 12px;
    color: var(--el-text-color-secondary);
  }

  .ai-msg__ref {
    padding: 6px 8px;
    margin-bottom: 6px;
    font-size: 12px;
    background: var(--el-fill-color-light);
    border-radius: 6px;
  }

  .ai-msg__ref-meta {
    color: var(--el-text-color-secondary);
  }

  .ai-msg__ref-body {
    margin-top: 2px;
    line-height: 1.45;
    color: var(--el-text-color-regular);
    overflow-wrap: break-word;
  }

  .ai-msg__think {
    margin-bottom: 8px;
  }

  .ai-msg__think pre {
    margin: 0;
    white-space: pre-wrap;
  }

  .ai-dmsg-ai__think {
    margin-bottom: 8px;
  }

  .ai-dmsg-ai__think pre {
    max-height: 240px;
    padding: 10px 12px;
    margin: 0;
    overflow: auto;
    font-family: var(--art-font-mono);
    font-size: 12px;
    line-height: 1.55;
    color: var(--el-text-color-secondary);
    overflow-wrap: break-word;
    white-space: pre-wrap;
    background: var(--art-surface-subtle, var(--el-fill-color-light));
    border: 1px solid var(--default-border, var(--el-border-color-lighter));
    border-radius: var(--art-radius-sm, 6px);
  }

  html.dark .ai-dmsg-ai__think pre {
    background: var(--art-gray-100);
    border-color: color-mix(in srgb, var(--el-color-white) 8%, transparent);
  }

  .ai-dmsg-ai__refs {
    padding-top: 8px;
    margin-top: 8px;
    font-size: 12px;
    line-height: 20px;
    border-top: 1px dashed var(--el-border-color-lighter);
  }

  .ai-dmsg-ai__refs-title,
  .ai-dmsg-ai__ref-meta {
    color: var(--el-text-color-secondary);
  }

  .ai-dmsg-ai__ref {
    padding: 4px 8px;
    margin-top: 4px;
    background: var(--el-fill-color-light);
    border-radius: 4px;
  }
</style>
