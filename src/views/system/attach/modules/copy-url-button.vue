<template>
  <ElButton
    data-gate-action="special"
    link
    type="primary"
    :aria-label="t('c6JobOss.url.copy')"
    :title="t('c6JobOss.url.copy')"
    @click.stop="copyUrl"
  >
    <ArtSvgIcon icon="ri:file-copy-line" :class="{ 'btn-icon': !compact }" />
    <span v-if="!compact">{{ t('c6JobOss.url.copy') }}</span>
  </ElButton>
</template>

<script setup lang="ts">
  import { ElMessage } from 'element-plus'
  import { useI18n } from 'vue-i18n'
  import { copyText } from '@/utils/clipboard'
  import { isSafeUrl } from '../filePreflight'

  const props = defineProps<{ url: string; compact?: boolean }>()
  const { t } = useI18n()

  async function copyUrl() {
    if (!isSafeUrl(props.url)) {
      ElMessage.warning(t('c6JobOss.url.unsafe'))
      return
    }
    // copyText 优先使用 navigator.clipboard，拒绝授权时回退到临时文本框。
    const copied = await copyText(props.url).catch(() => false)
    if (copied) ElMessage.success(t('c6JobOss.url.copied'))
    else ElMessage.error(t('c6JobOss.url.failed'))
  }
</script>
