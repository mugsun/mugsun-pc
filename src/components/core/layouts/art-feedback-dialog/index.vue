<!-- 全局意见反馈弹窗：任意页面经顶栏用户菜单触发，支持附件上传 -->
<template>
  <ElDialog
    v-model="visible"
    :title="$t('components.feedbackDialog.title')"
    width="min(520px, 94vw)"
    align-center
    :close-on-click-modal="false"
  >
    <ElForm :model="form" label-width="88px" class="feedback-form" :disabled="submitting">
      <ElFormItem :label="$t('components.feedbackDialog.contentLabel')" required>
        <ElInput
          v-model="form.content"
          type="textarea"
          :rows="5"
          maxlength="2000"
          show-word-limit
          :placeholder="$t('components.feedbackDialog.contentPlaceholder')"
        />
      </ElFormItem>
      <ElFormItem :label="$t('components.feedbackDialog.contactLabel')">
        <ElInput
          v-model="form.contact"
          maxlength="64"
          :placeholder="$t('components.feedbackDialog.contactPlaceholder')"
        />
      </ElFormItem>
      <ElFormItem :label="$t('components.feedbackDialog.attachLabel')" class="feedback-attach-item">
        <ElUpload
          ref="uploadRef"
          class="feedback-upload"
          :auto-upload="false"
          :limit="1"
          accept=".png,.jpg,.jpeg,.webp,.gif"
          :on-change="handleFileChange"
          :on-remove="handleRemove"
          :on-exceed="handleExceed"
        >
          <ElButton :loading="uploading">
            <ArtSvgIcon icon="ri:upload-line" class="text-sm" />
            <span>{{ $t('components.feedbackDialog.selectImage') }}</span>
          </ElButton>
          <template #tip>
            <span class="upload-tip">{{ $t('components.feedbackDialog.uploadTip') }}</span>
          </template>
        </ElUpload>
      </ElFormItem>
    </ElForm>
    <template #footer>
      <ElButton @click="visible = false">{{ $t('common.cancel') }}</ElButton>
      <ElButton
        type="primary"
        :loading="submitting"
        :disabled="uploading || submitting"
        @click="submit"
        >{{ $t('components.feedbackDialog.submit') }}</ElButton
      >
    </template>
  </ElDialog>
</template>

<script setup lang="ts">
  import { onMounted, onUnmounted, reactive, ref, watch } from 'vue'
  import { ElMessage, type UploadFile, type UploadInstance } from 'element-plus'
  import { useI18n } from 'vue-i18n'
  import { mittBus } from '@/utils/sys'
  import { uploadFeedbackFile, submitFeedback } from '@/api/feedback'
  import { validateFileSignature } from '@/utils/file/validateFile'

  defineOptions({ name: 'ArtFeedbackDialog' })

  const { t } = useI18n()

  const visible = ref(false)
  const uploading = ref(false)
  const submitting = ref(false)
  const uploadRef = ref<UploadInstance>()
  let dialogRevision = 0
  let uploadRevision = 0
  const form = reactive<Parameters<typeof submitFeedback>[0]>({
    content: '',
    contact: '',
    attachId: undefined,
    attachName: ''
  })

  const invalidatePending = () => {
    dialogRevision += 1
    uploadRevision += 1
    uploading.value = false
    submitting.value = false
  }

  const open = () => {
    invalidatePending()
    Object.assign(form, { content: '', contact: '', attachId: undefined, attachName: '' })
    uploadRef.value?.clearFiles()
    visible.value = true
  }

  watch(
    visible,
    (isVisible) => {
      if (!isVisible) invalidatePending()
    },
    { flush: 'sync' }
  )

  // 选择文件后立即上传，回填附件引用
  const handleFileChange = async (uploadFile: UploadFile) => {
    if (!uploadFile.raw || submitting.value || !visible.value) return
    const revision = dialogRevision
    const fileRevision = ++uploadRevision
    const isCurrent = () => revision === dialogRevision && fileRevision === uploadRevision
    uploading.value = true
    // 类型、魔数与大小校验：仅允许真实 PNG/JPEG/GIF/WEBP（显式拦截 SVG），≤5MB
    const allowedMimes = new Set(['image/png', 'image/jpeg', 'image/gif', 'image/webp'])
    const allowedExts = new Set(['png', 'jpg', 'jpeg', 'gif', 'webp'])
    const ext = uploadFile.raw.name.split('.').pop()?.toLowerCase() || ''
    if (!allowedMimes.has(uploadFile.raw.type) || !allowedExts.has(ext)) {
      ElMessage.warning(t('components.feedbackDialog.imageOnlyWarning'))
      uploadRef.value?.clearFiles()
      handleRemove()
      return
    }
    if (uploadFile.raw.size > 5 * 1024 * 1024) {
      ElMessage.warning(t('components.feedbackDialog.sizeExceededWarning'))
      uploadRef.value?.clearFiles()
      handleRemove()
      return
    }
    try {
      const sig = await validateFileSignature(uploadFile.raw, ['png', 'jpeg', 'gif', 'webp'])
      if (!isCurrent()) return
      if (!sig.valid) {
        ElMessage.warning(t('components.feedbackDialog.imageOnlyWarning'))
        uploadRef.value?.clearFiles()
        handleRemove()
        return
      }
      const attach = await uploadFeedbackFile(uploadFile.raw)
      if (!isCurrent()) return
      form.attachId = attach?.id
      form.attachName = attach?.name
    } catch {
      if (!isCurrent()) return
      uploadRef.value?.clearFiles()
      handleRemove()
      ElMessage.error(t('components.feedbackDialog.uploadFailed'))
    } finally {
      if (isCurrent()) uploading.value = false
    }
  }

  const handleRemove = () => {
    if (submitting.value) return
    uploadRevision += 1
    uploading.value = false
    form.attachId = undefined
    form.attachName = ''
  }

  const handleExceed = () => {
    ElMessage.warning(t('components.feedbackDialog.singleAttachmentWarning'))
  }

  const submit = async () => {
    if (!visible.value || uploading.value || submitting.value) return
    if (!form.content?.trim())
      return ElMessage.warning(t('components.feedbackDialog.contentRequired'))
    const revision = dialogRevision
    submitting.value = true
    try {
      await submitFeedback({ ...form })
      if (revision === dialogRevision) visible.value = false
    } catch {
      // HTTP 层负责提示，保留当前草稿供重试。
    } finally {
      if (revision === dialogRevision) submitting.value = false
    }
  }

  onMounted(() => mittBus.on('openFeedback', open))
  onUnmounted(() => {
    invalidatePending()
    mittBus.off('openFeedback', open)
  })
</script>

<style lang="scss" scoped>
  .feedback-form {
    .feedback-attach-item {
      margin-bottom: 0;
    }

    .feedback-upload {
      width: 100%;
    }
  }

  .upload-tip {
    display: block;
    margin-top: 6px;
    font-size: 12px;
    line-height: 1.5;
    color: var(--art-gray-500);
  }
</style>
