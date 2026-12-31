<!-- 流程图进度：节点链横向高亮（已过/当前/驳回/待处理），对接 /flow/progress -->
<template>
  <div class="flow-progress">
    <template v-for="(node, idx) in nodes" :key="node.nodeCode">
      <div class="fp-node" :class="`fp-node--${node.status}`" :title="statusText(node.status)">
        <ArtSvgIcon class="fp-icon" :icon="statusIcon(node.status)" />
        <span class="fp-name">{{ node.nodeName }}</span>
      </div>
      <ArtSvgIcon
        v-if="idx < nodes.length - 1"
        class="fp-arrow"
        :class="{ 'fp-arrow--done': nodes[idx].status === 'passed' }"
        icon="ri:arrow-right-line"
      />
    </template>
  </div>
</template>

<script setup lang="ts">
  import { computed } from 'vue'
  import { useI18n } from 'vue-i18n'

  defineProps<{ nodes: Array<{ nodeCode: string; nodeName: string; status: string }> }>()

  const { t } = useI18n()

  const STATUS = computed<Record<string, { text: string; icon: string }>>(() => ({
    passed: { text: t('pages.system.flowCenter.approved'), icon: 'ri:check-line' },
    current: { text: t('pages.system.flowCenter.progressCurrent'), icon: 'ri:time-line' },
    rejected: { text: t('pages.system.flowCenter.returned'), icon: 'ri:close-line' },
    pending: { text: t('pages.system.flowCenter.progressPending'), icon: 'ri:more-line' }
  }))
  const statusText = (s: string): string => STATUS.value[s]?.text ?? s
  const statusIcon = (s: string): string => STATUS.value[s]?.icon ?? 'ri:circle-line'
</script>

<style scoped>
  .flow-progress {
    display: flex;
    flex-wrap: wrap;
    gap: 6px;
    align-items: center;
    padding: 16px 12px;
    background: var(--el-fill-color-lighter);
    border-radius: 8px;
  }

  .fp-node {
    display: flex;
    gap: 6px;
    align-items: center;
    padding: 8px 14px;
    font-size: 13px;
    color: var(--el-color-white);
    border-radius: 16px;
  }

  .fp-node--passed {
    background: var(--el-color-success);
  }

  .fp-node--current {
    background: var(--el-color-primary);
    box-shadow: 0 0 0 4px var(--el-color-primary-light-7);
  }

  .fp-node--rejected {
    background: var(--el-color-danger);
  }

  .fp-node--pending {
    color: var(--el-text-color-secondary);
    background: var(--el-fill-color-dark);
  }

  .fp-icon {
    font-size: 15px;
  }

  .fp-arrow {
    font-size: 18px;
    color: var(--el-text-color-placeholder);
  }

  .fp-arrow--done {
    color: var(--el-color-success);
  }
</style>
