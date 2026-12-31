<template>
  <ElDrawer
    :model-value="true"
    :title="t('c6JobOss.preview.title')"
    size="min(680px, 100%)"
    @close="emit('close')"
  >
    <div class="file-heading">
      <h3>{{ row.name || row.filename || '—' }}</h3>
      <ElTag size="small">{{ t('c6JobOss.preview.' + kind) }}</ElTag>
    </div>
    <dl class="metadata" data-track-mask>
      <dt>{{ t('pages.system.attach.colSize') }}</dt>
      <dd>{{ formatFileSize(row.fileSize) }}</dd>
      <dt>{{ t('c6JobOss.preview.mime') }}</dt>
      <dd>{{ row.contentType || row.ext || '—' }}</dd>
      <dt>{{ t('pages.system.attach.colPlatform') }}</dt>
      <dd>{{ row.platform || '—' }}</dd>
      <dt>{{ t('pages.system.attach.colUploadTime') }}</dt>
      <dd>{{ formatTableTime(row.createTime) }}</dd>
      <dt>{{ t('c6JobOss.preview.url') }}</dt>
      <dd v-if="safeUrl" class="file-url">
        <span>{{ safeUrl }}</span>
        <CopyUrlButton :url="safeUrl" />
      </dd>
      <dd v-else>{{ t('c6JobOss.url.unsafe') }}</dd>
    </dl>
    <section v-loading="loading" class="preview" :aria-busy="loading">
      <ElAlert
        v-if="row.downloadable === false"
        type="warning"
        :closable="false"
        :title="t('c6JobOss.preview.unavailable')"
      />
      <ElAlert
        v-else-if="tooLarge"
        type="info"
        :closable="false"
        :title="t('c6JobOss.preview.tooLarge', { limit: formatFileSize(limit) })"
      />
      <div v-else-if="failed" class="retry" role="alert">
        <span>{{ t('c6JobOss.preview.loadFailed') }}</span>
        <ElButton data-gate-action="query" @click="load">
          <ArtSvgIcon icon="ri:refresh-line" class="btn-icon" />{{ t('common.session.retry') }}
        </ElButton>
      </div>
      <template v-else-if="!loading">
        <ElImage
          v-if="kind === 'image' && imageUrl"
          class="image"
          fit="contain"
          :src="imageUrl"
          :alt="row.name || row.filename"
          :preview-src-list="[imageUrl]"
          preview-teleported
          @error="failed = true"
        />
        <template v-else-if="kind === 'json' || kind === 'text'">
          <ElAlert
            v-if="invalidJson"
            type="info"
            :closable="false"
            :title="t('c6JobOss.preview.invalidJson')"
          />
          <pre tabindex="0" class="file-content rr-block" data-track-mask>{{ content }}</pre>
        </template>
        <a
          v-else-if="kind === 'pdf' && safeUrl"
          :href="safeUrl"
          target="_blank"
          rel="noopener noreferrer"
          class="pdf-link"
        >
          <ArtSvgIcon icon="ri:external-link-line" class="btn-icon" />
          {{ t('c6JobOss.preview.openPdf') }}
        </a>
        <p v-else>{{ t('c6JobOss.preview.unsupported') }}</p>
      </template>
    </section>
    <template #footer>
      <ElButton data-gate-action="export" type="primary" @click="emit('download', row)">
        <ArtSvgIcon icon="ri:download-line" class="btn-icon" />{{
          t('pages.system.attach.downloadBtn')
        }}
      </ElButton>
    </template>
  </ElDrawer>
</template>

<script setup lang="ts">
  import { computed, onBeforeUnmount, onMounted, ref } from 'vue'
  import { useI18n } from 'vue-i18n'
  import { formatTableTime } from '@/utils/date'
  import CopyUrlButton from './copy-url-button.vue'
  import {
    formatFileSize,
    isSafeUrl,
    MAX_TEXT_PREVIEW_BYTES,
    MAX_UPLOAD_BYTES
  } from '../filePreflight'
  import {
    attachmentKind,
    imageObjectUrl,
    PreviewTooLarge,
    readPreview,
    type AttachmentRow
  } from '../previewFile'

  const props = defineProps<{ row: AttachmentRow; thumbnail?: string }>()
  const emit = defineEmits<{ close: []; download: [row: AttachmentRow] }>()
  const { t } = useI18n()
  const kind = computed(() => attachmentKind(props.row))
  const limit = computed(() => (kind.value === 'image' ? MAX_UPLOAD_BYTES : MAX_TEXT_PREVIEW_BYTES))
  const safeUrl = computed(() => (isSafeUrl(props.row.url) ? props.row.url : ''))
  const loading = ref(false)
  const failed = ref(false)
  const tooLarge = ref(false)
  const invalidJson = ref(false)
  const content = ref('')
  const imageUrl = ref('')
  let localUrl = ''
  const controller = new AbortController()

  async function load() {
    const { row } = props
    if (
      loading.value ||
      row.downloadable === false ||
      kind.value === 'other' ||
      kind.value === 'pdf'
    )
      return
    if (kind.value === 'image' && props.thumbnail && !failed.value) {
      imageUrl.value = props.thumbnail
      return
    }

    loading.value = true
    failed.value = false
    invalidJson.value = false
    try {
      const blob = await readPreview(row, controller.signal)
      if (controller.signal.aborted) return
      if (kind.value === 'image') {
        if (localUrl) URL.revokeObjectURL(localUrl)
        localUrl = imageObjectUrl(blob)
        imageUrl.value = localUrl
        return
      }
      const raw = await blob.text()
      if (controller.signal.aborted) return
      content.value = raw
      if (kind.value === 'json') {
        try {
          const parsed: unknown = JSON.parse(raw)
          // 深度过大时缩进会放大文本，超限则保留原始内容。
          const formatted = JSON.stringify(parsed, null, 2)
          if (formatted.length <= MAX_TEXT_PREVIEW_BYTES * 2) content.value = formatted
        } catch {
          invalidJson.value = true
        }
      }
    } catch (error) {
      if (error instanceof PreviewTooLarge) tooLarge.value = true
      else if (!controller.signal.aborted) failed.value = true
    } finally {
      loading.value = false
    }
  }

  onMounted(load)
  onBeforeUnmount(() => {
    controller.abort()
    if (localUrl) URL.revokeObjectURL(localUrl)
  })
</script>

<style scoped>
  .file-heading,
  .file-url,
  .retry {
    display: flex;
    flex-wrap: wrap;
    gap: 8px 12px;
    align-items: center;
  }

  h3 {
    margin: 0;
    font-size: 16px;
    overflow-wrap: anywhere;
  }

  .metadata {
    display: grid;
    grid-template-columns: minmax(0, 30%) minmax(0, 1fr);
    gap: 8px 16px;
    margin: 16px 0 24px;
    overflow-wrap: anywhere;
  }

  dt {
    color: var(--el-text-color-regular);
  }

  dd {
    margin: 0;
    color: var(--el-text-color-primary);
  }

  .preview {
    min-height: 96px;
  }

  .image {
    display: block;
    width: 100%;
    height: min(48vh, 440px);
  }

  .file-content {
    padding: 16px;
    margin: 8px 0;
    overflow: auto;
    line-height: 1.6;
    color: var(--el-text-color-primary);
    overflow-wrap: anywhere;
    white-space: pre-wrap;
    background: var(--el-fill-color-light);
    border: 1px solid var(--el-border-color);
    border-radius: var(--el-border-radius-base);
  }

  .pdf-link {
    display: inline-flex;
    align-items: center;
    color: var(--el-color-primary);
    text-decoration: underline;
  }
</style>
