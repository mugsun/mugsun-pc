<template>
  <div class="track-api-body-view rr-block" data-track-mask>
    <div class="body-actions">
      <ElButton
        data-gate-action="query"
        v-perm="'sys:track-user:view-body'"
        size="small"
        class="track-api-body-btn"
        :loading="loading"
        @click="loadBody"
      >
        <ArtSvgIcon
          :icon="failed || preview ? 'ri:refresh-line' : 'ri:eye-line'"
          class="btn-icon"
        />
        {{
          t(
            loading
              ? 'pages.track.user.bodyLoading'
              : failed
                ? 'common.session.retry'
                : preview
                  ? 'pages.track.errorIssue.reload'
                  : 'pages.track.user.viewBody'
          )
        }}
      </ElButton>
      <ElButton
        v-if="preview"
        v-perm="'sys:track-user:view-body'"
        size="small"
        data-gate-action="query"
        @click="copyPreview"
      >
        <ArtSvgIcon icon="ri:file-copy-line" class="btn-icon" />
        {{ t(preview.truncated ? 'c6TrackRum.user.copyPreview' : 'c6TrackRum.user.copyJson') }}
      </ElButton>
    </div>
    <p v-if="failed" role="alert">{{ t('pages.track.user.bodyGone') }}</p>
    <template v-if="preview">
      <ElAlert
        v-if="preview.truncated"
        type="warning"
        :closable="false"
        :title="t('c6TrackRum.user.truncated', { kb: PREVIEW_BYTES / 1024 })"
      />
      <pre
        class="art-code-pre track-api-body-pre rr-block"
        data-track-mask
      ><code class="rr-block" data-track-mask>{{ preview.text }}</code></pre>
    </template>
  </div>
</template>

<script setup lang="ts">
  import { onBeforeUnmount, ref, shallowRef, watch } from 'vue'
  import { useI18n } from 'vue-i18n'
  import { ElAlert, ElButton, ElMessage } from 'element-plus'
  import ArtSvgIcon from '@/components/core/base/art-svg-icon/index.vue'
  import { fetchTrackUserApiBody, type TrackId } from '@/api/track'
  import { copyText } from '@/utils/clipboard'
  import { hasPerm } from '@/utils/permission'
  import { responsePreview, PREVIEW_BYTES } from './response-preview'

  const props = defineProps<{ eventId: TrackId }>()
  const { t } = useI18n()
  const loading = ref(false)
  const failed = ref(false)
  const preview = shallowRef<ReturnType<typeof responsePreview>>()
  let generation = 0

  function reset() {
    generation++
    preview.value = undefined
    loading.value = false
    failed.value = false
  }
  watch(() => props.eventId, reset, { flush: 'sync' })
  onBeforeUnmount(reset)

  async function loadBody() {
    if (loading.value || !hasPerm('sys:track-user:view-body')) return
    reset()
    const id = generation
    loading.value = true
    try {
      const body = await fetchTrackUserApiBody({ eventId: props.eventId })
      if (id === generation && hasPerm('sys:track-user:view-body'))
        preview.value = responsePreview(body)
    } catch {
      if (id === generation) failed.value = true
    } finally {
      if (id === generation) loading.value = false
    }
  }

  async function copyPreview() {
    if (!preview.value || !hasPerm('sys:track-user:view-body')) return
    if (await copyText(preview.value.text)) ElMessage.success(t('c6TrackRum.copied'))
    else ElMessage.error(t('c6TrackRum.copyFailed'))
  }
</script>

<style scoped>
  .body-actions {
    display: flex;
    flex-wrap: wrap;
    gap: 8px;
    margin: 8px 0;
  }

  .body-actions .el-button {
    margin: 0;
  }

  .track-api-body-pre {
    max-width: 100%;
    max-height: 320px;
    overflow: auto;
    overflow-wrap: anywhere;
    white-space: pre-wrap;
  }
</style>
