<template>
  <ElTooltip placement="top" :show-after="150">
    <template #content>
      <div class="sms-inspection rr-block" data-track-mask>
        <p>{{ summary }}</p>
        <p v-if="inspection.missing.includes('secretKey')">{{ t('c6JobOss.sms.secretHint') }}</p>
        <div>{{ t('c6JobOss.sms.accessKey') }} · {{ maskCredential(row.accessKey) }}</div>
        <div>{{ t('c6JobOss.sms.secretKey') }} · {{ maskCredential(row.secretKey) }}</div>
      </div>
    </template>
    <ElTag
      :type="inspection.complete ? 'success' : 'warning'"
      size="small"
      tabindex="0"
      :aria-label="summary"
    >
      {{
        inspection.complete
          ? t('c6JobOss.sms.complete')
          : t('c6JobOss.sms.missing', { count: inspection.missingCount })
      }}
    </ElTag>
  </ElTooltip>
</template>

<script lang="ts" setup>
  import { computed } from 'vue'
  import { useI18n } from 'vue-i18n'
  import {
    inspectSmsConfig,
    maskCredential,
    type SmsConfig,
    type SmsField
  } from '../smsConfigInspect'

  const props = defineProps<{ row: SmsConfig }>()
  const { t, locale } = useI18n()
  const labels: Record<SmsField, string> = {
    category: 'pages.system.sms.colCategory',
    signature: 'pages.system.sms.colSignature',
    templateId: 'pages.system.sms.colTemplate',
    accessKey: 'c6JobOss.sms.accessKey',
    secretKey: 'c6JobOss.sms.secretKey',
    endpoint: 'pages.system.sms.colEndpoint',
    sender: 'pages.system.sms.colSender',
    templateVar: 'pages.system.sms.colTemplateVar'
  }
  const inspection = computed(() => inspectSmsConfig(props.row))
  const summary = computed(() => {
    const { missing, total } = inspection.value
    if (!missing.length) return t('c6JobOss.sms.ready', { total })
    const fields = missing
      .map((field) => t(labels[field]))
      .join(locale.value.startsWith('zh') ? '、' : ', ')
    return t('c6JobOss.sms.fields', { fields })
  })
</script>

<style scoped>
  .sms-inspection {
    max-width: min(320px, 80vw);
    line-height: 1.6;
    overflow-wrap: anywhere;
  }

  .sms-inspection p {
    margin: 0 0 4px;
  }
</style>
