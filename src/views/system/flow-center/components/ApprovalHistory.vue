<template>
  <ElDivider content-position="left">{{ $t('pages.system.flowCenter.historyDivider') }}</ElDivider>
  <ElTimeline :aria-label="t('c6LowcodeSlim.approval.history')">
    <ElTimelineItem
      v-for="(h, i) in timeline"
      :key="i"
      :type="h.statusTagType"
      :timestamp="h.createTime ? formatTableTime(h.createTime) : ''"
    >
      <div class="fc-his-node">
        <strong>{{ h.nodeName }}</strong>
        <ElTag :type="h.statusTagType" size="small">
          <ArtSvgIcon :icon="h.statusIcon" />
          {{ h.flowStatus == null && h.skipType ? skipText(h.skipType) : statusText(h) }}
        </ElTag>
        <span v-if="h.durationLabel" class="fc-duration">
          <ArtSvgIcon icon="ri:timer-line" /> {{ h.durationLabel }}
        </span>
      </div>
      <div v-if="h.approver || h.handler" class="fc-his-meta">
        {{ $t('pages.system.flowCenter.handlerText', { name: h.approver || h.handler }) }}
      </div>
      <div v-if="h.message" class="fc-opinion-card">{{ h.message }}</div>
      <div
        v-if="h.aiTrace"
        class="fc-ai-trace"
        :class="{ 'is-error': !!h.aiTrace.errorCode || !!h.aiTrace.errorMsg }"
      >
        <div class="fc-ai-trace-hd">{{ $t('pages.system.flowCenter.aiTraceTitle') }}</div>
        <div v-if="h.aiTrace.inputSummary" class="fc-ai-line">
          <span class="fc-ai-k">{{ $t('pages.system.flowCenter.aiInputSummary') }}</span>
          {{ h.aiTrace.inputSummary }}
        </div>
        <div v-if="h.aiTrace.output" class="fc-ai-line">
          <span class="fc-ai-k">{{ $t('pages.system.flowCenter.aiSummary') }}</span>
          {{ h.aiTrace.output.ai_summary }}
        </div>
        <div v-if="h.aiTrace.output && h.aiTrace.output.ai_pass != null" class="fc-ai-line">
          <span class="fc-ai-k">{{ $t('pages.system.flowCenter.aiPass') }}</span>
          {{
            h.aiTrace.output.ai_pass
              ? $t('pages.system.flowCenter.pass')
              : $t('pages.system.flowCenter.reject')
          }}
        </div>
        <div v-if="h.aiTrace.output?.ai_reason" class="fc-ai-line">
          <span class="fc-ai-k">{{ $t('pages.system.flowCenter.aiReason') }}</span>
          {{ h.aiTrace.output.ai_reason }}
        </div>
        <div v-if="h.aiTrace.errorCode || h.aiTrace.errorMsg" class="fc-ai-line fc-ai-err">
          <span class="fc-ai-k">{{ $t('pages.system.flowCenter.aiError') }}</span>
          {{ h.aiTrace.errorCode }} {{ h.aiTrace.errorMsg }}
        </div>
        <div class="fc-ai-line fc-ai-meta">
          <span v-if="h.aiTrace.runId"
            >{{ t('c6LowcodeSlim.approval.runId') }} · {{ h.aiTrace.runId }}</span
          >
          <span v-if="h.aiTrace.aiFlowId">
            · {{ t('c6LowcodeSlim.approval.workflow') }} · {{ h.aiTrace.aiFlowId }}</span
          >
          <span v-if="h.aiTrace.durationMs != null"> · {{ h.aiTrace.durationMs }}ms </span>
        </div>
      </div>
    </ElTimelineItem>
  </ElTimeline>
</template>

<script setup lang="ts">
  import { computed } from 'vue'
  import { useI18n } from 'vue-i18n'
  import { buildApprovalTimeline } from '../composables/useApprovalTimeline'
  import { useApprovalLabels } from '../composables/useApprovalLabels'
  import type { FlowHistory } from '@/api/system-manage'
  import { formatTableTime } from '@/utils/date'
  const props = defineProps<{ history: FlowHistory[] }>()
  const { t, locale } = useI18n()
  const { skipText, statusText } = useApprovalLabels()
  const timeline = computed(() => buildApprovalTimeline(props.history, locale.value))
</script>

<style scoped>
  .fc-opinion-card {
    padding: 12px;
    margin: 8px 0 16px;
    line-height: 1.6;
    color: var(--el-text-color-regular);
    overflow-wrap: anywhere;
    white-space: pre-wrap;
    background: var(--el-fill-color-light);
    border-left: 3px solid var(--el-border-color-darker);
    border-radius: 4px;
  }

  .fc-his-node {
    display: flex;
    flex-wrap: wrap;
    gap: 8px;
    align-items: center;
  }

  .fc-duration {
    padding: 2px 8px;
    font-size: 12px;
    color: var(--el-text-color-regular);
    background: var(--el-fill-color-light);
    border-radius: 12px;
  }

  .fc-his-node {
    font-weight: 500;
  }

  .fc-his-meta {
    margin-top: 2px;
    font-size: 12px;
    color: var(--art-gray-600);
  }

  .fc-ai-trace {
    padding: 8px 10px;
    margin-top: 6px;
    font-size: 12px;
    line-height: 1.5;
    background: var(--art-surface-subtle);
    border: 1px solid var(--default-border);
    border-left: 3px solid var(--el-color-primary);
    border-radius: 6px;
  }

  .fc-ai-trace.is-error {
    border-left-color: var(--el-color-danger);
  }

  .fc-ai-trace-hd {
    margin-bottom: 4px;
    font-weight: 600;
    color: var(--el-text-color-primary);
  }

  .fc-ai-line {
    color: var(--el-text-color-regular);
  }

  .fc-ai-k {
    margin-right: 4px;
    color: var(--el-text-color-secondary);
  }

  .fc-ai-err {
    color: var(--el-color-danger);
  }

  .fc-ai-meta {
    margin-top: 2px;
    font-family: var(--art-font-mono);
    font-size: 11.5px;
    color: var(--el-text-color-secondary);
  }
</style>
