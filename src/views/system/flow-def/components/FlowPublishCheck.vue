<template>
  <section :aria-label="t('c6LowcodeSlim.flow.publishCheck')" class="flow-check" aria-live="polite">
    <strong>{{ defText(publishReport.valid ? 'ready' : 'blocked') }}</strong>
    <ul v-if="publishReport.issues.length">
      <li
        v-for="issue in publishReport.issues"
        :key="issue.code + String(issue.nodeIndex) + String(issue.candidateIndex)"
      >
        <ElTag size="small" :type="issue.severity === 'error' ? 'danger' : 'warning'">{{
          defText(issue.severity)
        }}</ElTag>
        <span v-if="issue.nodeIndex != null"
          >{{ defText('node') }} {{ issue.nodeIndex + 1 }} ·
        </span>
        <span v-if="issue.candidateIndex != null"
          >{{ defText('candidateRow') }} {{ issue.candidateIndex + 1 }} ·
        </span>
        {{
          defText(issue.code, {
            row: issue.candidateIndex == null ? '' : issue.candidateIndex + 1
          })
        }}
      </li>
    </ul>
  </section>
</template>

<script setup lang="ts">
  import { useI18n } from 'vue-i18n'
  import type { validateFlowDefForPublish } from '../composables/useFlowDefValidation'
  defineProps<{ publishReport: ReturnType<typeof validateFlowDefForPublish> }>()
  const { t } = useI18n()
  const defText = (key: string, params?: Record<string, unknown>) =>
    t(`c5LowcodeFlow.flowDef.${key}`, params ?? {})
</script>

<style scoped>
  .flow-check {
    max-height: 24vh;
    padding: 12px;
    margin-bottom: 12px;
    overflow: auto;
    color: var(--el-text-color-primary);
    background: var(--el-fill-color-light);
    border-radius: 8px;
  }

  .flow-check ul {
    padding: 0;
    margin: 0;
    list-style: none;
  }

  .flow-check li {
    margin-top: 8px;
  }
</style>
