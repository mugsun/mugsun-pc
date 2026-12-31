<template>
  <section :aria-label="t('c6LowcodeSlim.form.draftStatus')" class="fd-checks" aria-live="polite">
    <div class="fd-status">
      <ElTag
        :type="draftState === 'failed' ? 'danger' : draftState === 'saved' ? 'success' : 'info'"
      >
        {{ fdText(draftState) }}
      </ElTag>
      <span v-if="pendingDraft && recoveryDiff">
        {{ fdText('found') }} {{ new Date(pendingDraft.savedAt).toLocaleString(locale) }} ·
        {{ diffStats(recoveryDiff) }}
      </span>
      <template v-if="pendingDraft">
        <ElButton data-gate-action="edit" size="small" type="primary" @click="emit('restore')">{{
          fdText('restore')
        }}</ElButton>
        <ElButton data-gate-ignore="shell" size="small" @click="emit('discard')">{{
          fdText('discard')
        }}</ElButton>
      </template>
      <span v-if="report">{{
        report.valid ? fdText('passed') : fdText('blocked') + ' ' + report.errors
      }}</span>
    </div>
    <div
      v-if="pendingDraft"
      class="fd-draft-gate"
      role="alert"
      :aria-label="fdText('pendingGateTitle')"
    >
      <strong>{{ fdText('pendingGateTitle') }}</strong>
      <span>{{ fdText('pendingGateHint') }}</span>
    </div>
    <ul v-if="report?.issues.length" class="fd-issues">
      <li v-for="issue in report.issues" :key="issue.id">
        <ElButton data-gate-action="query" link type="danger" @click="emit('locate', issue)">
          {{ t(issue.detailKey, issue.detailParams) }} · {{ issue.label || issue.field }}
          {{ issue.path }}
        </ElButton>
      </li>
    </ul>
  </section>
</template>

<script setup lang="ts">
  import { useI18n } from 'vue-i18n'
  import type { FormDraft } from '../composables/useFormDraftPersistence'
  import { diffGroups, type SchemaDiff } from '../composables/useFormSchemaDiff'
  import type { SchemaIssue, SchemaValidationReport } from '../composables/useFormSchemaValidation'

  defineProps<{
    draftState: 'clean' | 'saved' | 'failed' | 'pending'
    pendingDraft: FormDraft | null
    recoveryDiff: SchemaDiff | null
    report?: SchemaValidationReport
  }>()
  const emit = defineEmits<{ restore: []; discard: []; locate: [issue: SchemaIssue] }>()
  const { t, locale } = useI18n()
  const fdText = (key: string) => t(`c5LowcodeFlow.formDesigner.${key}`)
  const diffStats = (diff: SchemaDiff) =>
    [
      ...diffGroups.map(({ key, mark }) => `${mark} ${fdText(key)} ${diff.counts[key]}`),
      diff.optionChanged ? fdText('optionChanged') : '',
      diff.structureChanged ? fdText('structureChanged') : ''
    ]
      .filter(Boolean)
      .join(' · ')
</script>

<style scoped lang="scss">
  .fd-checks {
    flex: none;
    max-height: 28vh;
    padding: 8px 12px;
    overflow: auto;
    background: var(--el-fill-color-light);
    border-radius: 8px;
  }

  .fd-status {
    display: flex;
    flex-wrap: wrap;
    gap: 8px;
    align-items: center;
    font-size: 13px;
    color: var(--el-text-color-regular);
  }

  .fd-issues {
    padding-left: 16px;
    margin: 8px 0 0;
    color: var(--el-color-danger);

    :deep(.el-button) {
      height: auto;
      text-align: left;
      overflow-wrap: anywhere;
      white-space: normal;
    }
  }

  .fd-draft-gate {
    display: flex;
    flex-wrap: wrap;
    gap: 4px 8px;
    margin-top: 8px;
    color: var(--el-text-color-primary);
    overflow-wrap: anywhere;
  }

  .fd-draft-gate span {
    color: var(--el-text-color-secondary);
  }
</style>
