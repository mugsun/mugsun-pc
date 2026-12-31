<template>
  <div class="cron-panel">
    <div class="cron-presets">
      <ElButton
        v-for="preset in cronPresets"
        :key="preset.expression"
        round
        size="small"
        data-gate-action="edit"
        :type="model === preset.expression ? 'primary' : 'default'"
        :title="preset.expression"
        @click="model = preset.expression"
      >
        {{ t('pages.system.job.' + preset.label) }}
      </ElButton>
    </div>
    <div v-if="cronTouched && !expression" role="alert" class="cron-result cron-invalid">
      {{ t('pages.system.job.cronRequired') }}
    </div>
    <div v-if="expression" aria-live="polite" class="cron-result">
      <p class="explanation">
        <strong>{{ t('c6JobOss.cron.heading') }}</strong>
        {{ explanation }}
      </p>
      <template v-if="previewFailed">
        <span class="cron-invalid">{{ t('pages.system.job.cronFailed') }}</span>
        <ElButton data-gate-action="query" link type="primary" @click="emit('retry')">{{
          t('common.session.retry')
        }}</ElButton>
      </template>
      <span v-else-if="!preview">{{ t('pages.system.job.cronChecking') }}</span>
      <template v-else-if="preview.valid">
        <strong class="cron-valid">{{ t('pages.system.job.cronValid') }}</strong>
        <ol v-if="preview.nextFireTimes.length" class="tabular-nums">
          <li v-for="time in preview.nextFireTimes" :key="time">{{ time }}</li>
        </ol>
        <span v-else>{{ t('pages.system.job.cronNoRuns') }}</span>
      </template>
      <strong v-else class="cron-invalid">{{
        preview.error || t('pages.system.job.cronInvalid')
      }}</strong>
    </div>
  </div>
</template>

<script setup lang="ts">
  import { computed } from 'vue'
  import { useI18n } from 'vue-i18n'
  import type { JobCronPreview } from '@/api/system-manage'
  import { explainCron } from '../cronExplain'

  const model = defineModel<string>({ required: true })
  const expression = computed(() => model.value.trim())
  defineProps<{ cronTouched: boolean; preview?: JobCronPreview; previewFailed: boolean }>()
  const emit = defineEmits<{ retry: [] }>()
  const { t, locale } = useI18n()
  const explanation = computed(() =>
    explainCron(expression.value, locale.value.startsWith('zh') ? 'zh' : 'en')
  )
  const cronPresets = [
    { label: 'cronMinute', expression: '0 * * * * ?' },
    { label: 'cronHour', expression: '0 0 * * * ?' },
    { label: 'cronDay', expression: '0 0 2 * * ?' },
    { label: 'cronWeek', expression: '0 0 8 ? * MON' },
    { label: 'cronMonth', expression: '0 0 0 1 * ?' }
  ]
</script>

<style scoped>
  .explanation {
    padding: 8px 12px;
    margin: 0 0 8px;
    color: var(--el-text-color-primary);
    background: var(--el-fill-color-light);
    border-left: 3px solid var(--el-color-primary);
  }

  .explanation strong {
    margin-right: 8px;
  }

  .cron-panel {
    width: 100%;
    min-width: 0;
    margin-top: 8px;
    line-height: 1.6;
    overflow-wrap: anywhere;
  }

  .cron-presets {
    display: flex;
    flex-wrap: wrap;
    gap: 8px;
  }

  .cron-presets .el-button {
    margin-left: 0;
  }

  .cron-result {
    margin-top: 8px;
  }

  .cron-valid {
    color: var(--el-color-success-dark-2);
  }

  .cron-invalid {
    color: var(--el-color-danger-dark-2);
  }

  .cron-result ol {
    padding-left: 20px;
    margin: 4px 0 0;
  }
</style>
