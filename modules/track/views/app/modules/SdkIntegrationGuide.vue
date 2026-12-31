<template>
  <section class="sdk-guide">
    <div class="sdk-controls">
      <ElSelect
        v-model="appKey"
        :placeholder="t('c5TrackDeep.sdk.select')"
        :loading="loading"
        :aria-label="t('c5TrackDeep.sdk.select')"
        filterable
      >
        <ElOption
          v-for="option in options"
          :key="option.value"
          :label="option.label"
          :value="option.value"
        />
      </ElSelect>
      <ElRadioGroup v-model="platform" :aria-label="t('c5TrackDeep.sdk.platform')">
        <ElRadioButton value="web">{{ t('c5TrackDeep.sdk.web') }}</ElRadioButton>
        <ElRadioButton value="uniappx">{{ t('c5TrackDeep.sdk.uniappx') }}</ElRadioButton>
      </ElRadioGroup>
    </div>
    <ElAlert v-if="!appKey" type="info" :closable="false" :title="t('c5TrackDeep.sdk.select')" />
    <template v-else>
      <div class="sdk-health" aria-live="polite">
        <strong>{{ t('c5TrackDeep.sdk.ingestion') }}</strong>
        <ElTag v-if="health.error.value" type="danger">{{
          t('c5TrackDeep.sdk.fetchFailed')
        }}</ElTag>
        <ElTag v-else-if="!checked" type="info">{{ t('c5TrackDeep.sdk.checking') }}</ElTag>
        <ElTag v-else :type="badge.tagType">{{ t('c5TrackDeep.sdk.' + badge.grade) }}</ElTag>
        <span v-if="summary?.lastReceivedAt">{{
          t('c5TrackDeep.sdk.last', { time: fmtTrackTimeAuto(summary.lastReceivedAt) })
        }}</span>
        <span v-if="summary && !summary.enabled">{{ t('c5TrackDeep.sdk.disabled') }}</span>
        <span v-if="summary?.fail7d">{{
          t('c5TrackDeep.sdk.failures', { count: summary.fail7d })
        }}</span>
        <ElButton data-gate-action="query" :loading="health.loading.value" @click="refresh">
          <ArtSvgIcon icon="ri:refresh-line" class="btn-icon" />{{ t('c5TrackDeep.sdk.refresh') }}
        </ElButton>
      </div>
      <div class="sdk-controls">
        <span>{{ t('c5TrackDeep.sdk.' + (platform === 'web' ? 'install' : 'uts')) }}</span>
        <ElButton type="primary" data-gate-action="query" @click="copySnippet">
          <ArtSvgIcon icon="ri:file-copy-line" class="btn-icon" />{{ t('c5TrackDeep.sdk.copy') }}
        </ElButton>
      </div>
      <pre tabindex="0"><code>{{ snippet }}</code></pre>
    </template>
  </section>
</template>

<script setup lang="ts">
  import { computed, ref } from 'vue'
  import { useI18n } from 'vue-i18n'
  import { ElMessage } from 'element-plus'
  import { fetchTrackAppHealthSummary, type TrackAppHealthSummary } from '@/api/track'
  import { copyText } from '@/utils/clipboard'
  import { fmtTrackTimeAuto } from '../../shared/useTrackApp'
  import { useTrackQuery } from '../../shared/useTrackQuery'
  import {
    buildSdkSnippet,
    gradeIngestionHealth,
    runtimeEndpoint,
    type SdkPlatform
  } from '../composables/sdkSnippets'

  defineProps<{ options: { label: string; value: string }[]; loading: boolean }>()
  const appKey = defineModel<string>({ required: true })
  const { t } = useI18n()
  const platform = ref<SdkPlatform>('web')
  const snippet = computed(() =>
    buildSdkSnippet(
      platform.value,
      appKey.value,
      runtimeEndpoint(window.location.origin, import.meta.env.VITE_TRACK_ENDPOINT)
    )
  )
  const summary = ref<TrackAppHealthSummary>()
  const checked = ref(0)
  const badge = computed(() => gradeIngestionHealth(summary.value, checked.value))
  const health = useTrackQuery(
    () => appKey.value,
    () => {
      summary.value = undefined
      checked.value = 0
    }
  )
  async function refresh() {
    await health.run(fetchTrackAppHealthSummary, (rows) => {
      summary.value = rows?.find((row) => row.appKey === appKey.value)
      checked.value = Date.now()
    })
  }
  health.auto(refresh, 30000)

  async function copySnippet() {
    if (!snippet.value) return
    if (await copyText(snippet.value)) ElMessage.success(t('c5TrackDeep.sdk.copied'))
    else ElMessage.error(t('c5TrackDeep.copyFailed'))
  }
</script>

<style scoped lang="scss">
  .sdk-guide {
    display: grid;
    grid-template-columns: minmax(0, 1fr);
    gap: 16px;
    color: var(--el-text-color-regular);

    :deep(.el-tag__content) {
      color: var(--el-text-color-primary);
    }

    .sdk-controls,
    .sdk-health {
      display: flex;
      flex-wrap: wrap;
      gap: 12px;
      align-items: center;
      line-height: 1.6;
      overflow-wrap: anywhere;

      :deep(.el-select) {
        width: min(100%, 260px);
      }

      :deep(.el-button) {
        margin-inline-start: auto;
      }
    }

    .sdk-health,
    pre {
      padding: 16px;
      background: var(--el-fill-color-light);
      border: 1px solid var(--el-border-color-lighter);
      border-radius: var(--el-border-radius-base);
    }

    pre {
      margin: 0;
      overflow: auto;
      font-size: 13px;
      line-height: 1.7;
      color: var(--el-text-color-primary);
      overflow-wrap: anywhere;
      white-space: pre-wrap;
    }
  }
</style>
