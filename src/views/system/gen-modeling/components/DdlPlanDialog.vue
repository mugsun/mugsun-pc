<template>
  <ElDialog
    v-if="ddlVisible"
    v-model="ddlVisible"
    :title="$t('pages.system.genModeling.ddlPreviewTitle')"
    width="min(820px, 94vw)"
    align-center
    destroy-on-close
    :show-close="!applying"
    :close-on-press-escape="!applying"
    :close-on-click-modal="false"
  >
    <div class="plan-panel">
      <strong>{{ planTitle }}</strong>
      <div v-if="plan.length" class="risk-summary" role="status">
        <ElTag v-for="(count, risk) in summary.counts" :key="risk" :type="riskTypes[risk]"
          >{{ riskLabel(risk) }} · {{ count }}</ElTag
        >
        <strong>{{ t('c5LowcodeGen.ddl.highest', { risk: riskLabel(summary.highest) }) }}</strong>
      </div>
      <p v-else>{{ t('pages.system.genModeling.noChanges') }}</p>
      <ol v-if="plan.length" class="plan-items" :aria-label="t('c6LowcodeSlim.model.plan')">
        <li v-for="(entry, i) in plan" :key="i">
          <ElTag size="small" :type="riskTypes[entry.risk]">{{ riskLabel(entry.risk) }}</ElTag>
          <span
            >{{ describe(entry) }}<code>{{ entry.subject }}</code></span
          >
        </li>
      </ol>
      <div v-if="ddlText" class="ddl-code-block">
        <pre class="art-code-pre ddl-pre" :class="{ 'has-copy': !!ddlText }">{{ ddlText }}</pre>
        <ElButton
          v-if="ddlText"
          data-gate-action="query"
          link
          type="primary"
          size="small"
          class="ddl-copy-btn"
          @click="copyDdl"
          ><ArtSvgIcon icon="ri:file-copy-line" class="btn-icon" />{{ $t('common.copy') }}</ElButton
        >
      </div>
    </div>
    <template v-if="canApply" #footer>
      <div v-if="applyState.status === 'failed'" role="alert" class="stage-error"
        >{{ t('c5LowcodeGen.stage.apply') }} · {{ applyState.error }}</div
      >
      <ElButton data-gate-ignore="shell" :disabled="applying" @click="ddlVisible = false">{{
        t('common.cancel')
      }}</ElButton>
      <ElButton
        data-gate-action="submit"
        :type="summary.highest === 'high' ? 'danger' : 'primary'"
        :loading="applying"
        @click="emit('apply')"
      >
        {{
          t(applyState.status === 'failed' ? 'c5LowcodeGen.ddl.retry' : 'c5LowcodeGen.ddl.apply')
        }}
      </ElButton>
    </template>
  </ElDialog>
</template>

<script setup lang="ts">
  import { useClipboard } from '@vueuse/core'
  import { ElMessage } from 'element-plus'
  import { useI18n } from 'vue-i18n'
  import type { Change, summarizePlan } from '../ddlRiskGrader'
  import { useDdlLabels, type StageState } from '../useModelingPlan'
  const ddlVisible = defineModel<boolean>({ required: true })
  const props = defineProps<{
    plan: Change[]
    planTitle: string
    summary: ReturnType<typeof summarizePlan>
    ddlText: string
    applying: boolean
    canApply: boolean
    applyState: StageState
  }>()
  const emit = defineEmits<{ apply: [] }>()
  const { riskLabel, describe } = useDdlLabels()
  const { t } = useI18n()
  const { copy } = useClipboard({ legacy: true })
  const riskTypes = { safe: 'success', caution: 'warning', high: 'danger' } as const
  const copyDdl = async (): Promise<void> => {
    if (!props.ddlText) return
    try {
      await copy(props.ddlText)
      ElMessage.success(t('common.copied'))
    } catch {
      ElMessage.warning(t('common.copyFailed'))
    }
  }
</script>

<style scoped lang="scss">
  @use '../stage-error';

  .plan-panel {
    max-height: 60vh;
    overflow: auto;
    overflow-wrap: anywhere;
  }

  .risk-summary,
  .plan-items li {
    display: flex;
    gap: 8px;
    align-items: center;
    padding: 8px 0;
  }

  .risk-summary,
  .plan-items li {
    flex-wrap: wrap;
  }

  .plan-items {
    padding: 0;
    margin: 8px 0;
  }

  .plan-items li {
    align-items: flex-start;
    border-top: 1px solid var(--el-border-color-lighter);
  }

  .plan-items code {
    display: block;
    color: var(--el-text-color-secondary);
  }

  .ddl-code-block {
    position: relative;
    width: 100%;
  }

  .ddl-pre {
    max-height: 440px;
  }

  .ddl-pre.has-copy {
    padding-right: 72px;
  }

  .ddl-copy-btn {
    position: absolute;
    top: 8px;
    right: 8px;
    padding: 3px 8px;
    color: var(--art-primary-text, var(--el-color-primary));
    background: var(--el-bg-color-overlay, var(--default-box-color));
    border: 1px solid var(--default-border);
    border-radius: 5px;
  }
</style>
