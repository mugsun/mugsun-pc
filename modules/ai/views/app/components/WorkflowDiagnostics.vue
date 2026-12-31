<template>
  <section class="diagnostics" :aria-label="t('c5AiStudio.workflow.title')">
    <header>
      <strong>{{ t('c5AiStudio.workflow.title') }}</strong>
      <ElButton data-gate-ignore="shell" text size="small" @click="$emit('close')">
        {{ t('c5AiStudio.workflow.collapse') }}
      </ElButton>
    </header>
    <div v-if="!issues.length" role="status">{{ t('c5AiStudio.workflow.passed') }}</div>
    <ElButton
      v-for="issue in issues"
      :key="issue.id"
      text
      data-gate-action="query"
      class="issue"
      @click="$emit('focus', issue)"
    >
      <ElTag :type="issue.severity === 'error' ? 'danger' : 'warning'" size="small">
        {{ t('c5AiStudio.workflow.' + issue.severity) }}
      </ElTag>
      <span
        ><b v-if="issue.nodeLabel">{{ issue.nodeLabel }} · </b
        >{{ t(issue.messageKey, issue.params ?? {}) }}</span
      >
    </ElButton>
  </section>
</template>

<script setup lang="ts">
  import { useI18n } from 'vue-i18n'
  import type { WorkflowDiagnosticIssue } from '../validateWorkflowGraph'

  defineProps<{ issues: WorkflowDiagnosticIssue[] }>()
  defineEmits<{ close: []; focus: [issue: WorkflowDiagnosticIssue] }>()
  const { t } = useI18n()
</script>

<style scoped>
  .diagnostics {
    position: absolute;
    inset: 8px 8px auto;
    z-index: 6;
    max-height: 35%;
    padding: 0 12px 8px;
    overflow: auto;
    font-size: 13px;
    color: var(--el-text-color-primary);
    background: var(--el-bg-color-overlay);
    border: 1px solid var(--el-border-color);
    border-radius: var(--el-border-radius-base);
    box-shadow: var(--el-box-shadow-light);
  }

  header {
    position: sticky;
    top: 0;
    z-index: 1;
    display: flex;
    align-items: center;
    justify-content: space-between;
    padding: 8px 0;
    background: var(--el-bg-color-overlay);
  }

  .issue.el-button {
    justify-content: flex-start;
    width: 100%;
    height: auto;
    padding: 6px 0;
    margin-left: 0;
    line-height: 1.5;
    text-align: left;
    white-space: normal;
  }

  .issue :deep(> span) {
    gap: 8px;
    min-width: 0;
    overflow-wrap: anywhere;
  }
</style>
