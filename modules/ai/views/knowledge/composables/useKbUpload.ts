import { computed, ref, reactive, onScopeDispose, watch, type Ref } from 'vue'
import { useI18n } from 'vue-i18n'
import { ElMessage, type UploadFile, type UploadInstance, type UploadRawFile } from 'element-plus'
import { fetchUploadKbAsset, fetchUploadKbAssetFile } from '../../../api'
import { useEditDialog } from '../../datasource/useEditDialog'
import { useLatestRequest } from '../../datasource/useLatestRequest'
import { checkKbUploadFile, kbUploadAcceptAttr } from '../kbUploadFile'
import { KB_SEGMENT_LENGTH_MIN, KB_SEGMENT_LENGTH_MAX, kbOverlapMax } from '../kbSegmentLimits'
import type { KbAssetResult } from '../kbVectorNotice'

export function useKbUpload(
  kbId: Ref<string>,
  canUpload: Ref<boolean>,
  onSuccess: (result: KbAssetResult) => void
) {
  const { t } = useI18n()
  const request = useLatestRequest()
  const uploadVisible = ref(false)
  const uploadFailed = ref(false)
  const uploadPercent = ref(0)
  const uploadRef = ref<UploadInstance>()
  const uploadMode = ref<'file' | 'text' | ''>('')
  const acceptAttr = kbUploadAcceptAttr()

  const defaults = { segmentType: 'paragraph', segmentLength: 800, segmentOverlap: 80 }
  const uploadForm = reactive({ ...defaults, file: null as File | null })
  const pickedFile = computed(() => uploadForm.file)
  const {
    beforeClose,
    resetForm,
    saving: uploading,
    confirming
  } = useEditDialog(uploadForm, ['file', ...Object.keys(defaults)])
  const validSettings = computed(() => {
    const { segmentLength: length, segmentOverlap: overlap } = uploadForm
    return (
      Number.isInteger(length) &&
      length >= KB_SEGMENT_LENGTH_MIN &&
      length <= KB_SEGMENT_LENGTH_MAX &&
      Number.isInteger(overlap) &&
      overlap >= 0 &&
      overlap <= kbOverlapMax(length)
    )
  })
  function cancelUpload() {
    void beforeClose(() => {
      uploadVisible.value = false
    })
  }

  function formatBytes(n: number) {
    if (!Number.isFinite(n) || n < 0) return '-'
    if (n < 1024) return `${n} B`
    if (n < 1024 * 1024) return `${(n / 1024).toFixed(1)} KB`
    return `${(n / (1024 * 1024)).toFixed(1)} MB`
  }
  function openUpload() {
    if (!request.active()) return
    if (!canUpload.value) {
      ElMessage.warning(t('aiKbDetail.noUploadPerm'))
      return
    }
    if (uploadVisible.value || uploading.value || confirming.value) return
    resetUpload()
    uploadVisible.value = true
  }

  function resetUpload() {
    request.invalidate()
    uploadFailed.value = false
    uploadVisible.value = false
    uploadRef.value?.clearFiles()
    uploadMode.value = ''
    uploadPercent.value = 0
    resetForm({ ...defaults, file: null })
  }
  function afterClosed() {
    if (!uploadVisible.value) resetUpload()
  }
  watch(kbId, resetUpload, { flush: 'sync' })
  onScopeDispose(resetUpload)
  function warnCheck(reason: 'type' | 'empty' | 'size') {
    if (reason === 'empty') ElMessage.warning(t('aiKbDetail.fileEmpty'))
    else if (reason === 'size') ElMessage.warning(t('aiKbDetail.fileTooLarge'))
    else ElMessage.warning(t('aiKbDetail.onlyDocs'))
  }

  function applyPicked(raw: File) {
    if (!uploadVisible.value || uploading.value) return false
    uploadFailed.value = false
    const check = checkKbUploadFile(raw)
    if (!check.ok) {
      warnCheck(check.reason)
      uploadRef.value?.clearFiles()
      uploadForm.file = null
      uploadMode.value = ''
      return false
    }
    uploadForm.file = raw
    uploadMode.value = check.mode
    if (check.mode === 'text' && (check.ext === '.md' || check.ext === '.markdown')) {
      uploadForm.segmentType = 'markdown'
      uploadForm.segmentLength = 800
    } else {
      uploadForm.segmentType = 'paragraph'
      uploadForm.segmentLength = check.mode === 'file' ? 800 : 500
    }
    return true
  }

  function handleFileChange(file: UploadFile) {
    if (file.raw && file.raw !== pickedFile.value) applyPicked(file.raw)
  }
  function handleFileRemove(file?: UploadFile) {
    if (!uploadVisible.value || uploading.value || (file?.raw && file.raw !== pickedFile.value))
      return
    uploadFailed.value = false
    uploadPercent.value = 0
    uploadForm.file = null
    uploadMode.value = ''
  }
  function handleFileExceed(files: File[]) {
    if (!files.length || uploading.value || !uploadVisible.value) return
    uploadRef.value?.clearFiles()
    const raw = files[0] as UploadRawFile
    if (applyPicked(raw)) uploadRef.value?.handleStart(raw)
  }

  async function doUpload() {
    const file = pickedFile.value
    if (!request.active() || uploading.value || confirming.value || !uploadVisible.value) return
    if (!file || !uploadMode.value) {
      ElMessage.warning(t('aiKbDetail.pickFile'))
      return
    }
    if (!canUpload.value) {
      ElMessage.warning(t('aiKbDetail.noUploadPerm'))
      return
    }
    if (!validSettings.value) return
    const { segmentLength, segmentOverlap, segmentType } = uploadForm
    const knowledgeId = kbId.value
    const current = request.begin()
    const valid = () => current() && uploadVisible.value && kbId.value === knowledgeId
    uploading.value = true
    uploadFailed.value = false
    uploadPercent.value = 0
    try {
      let result: KbAssetResult
      if (uploadMode.value === 'file') {
        const body = new FormData()
        body.append('knowledgeId', knowledgeId)
        body.append('file', file)
        body.append('segmentType', segmentType)
        body.append('segmentLength', String(segmentLength))
        body.append('segmentOverlap', String(segmentOverlap))
        result = await fetchUploadKbAssetFile(body, {
          onUploadProgress: ({ total, loaded }) => {
            if (!valid() || !uploading.value || !Number.isFinite(loaded)) return
            const percent = Math.round((loaded / (total && total > 0 ? total : file.size)) * 100)
            uploadPercent.value = Math.max(uploadPercent.value, Math.min(99, percent))
          }
        })
      } else {
        const contentText = await file.text()
        if (!valid() || !canUpload.value) return
        if (!contentText.trim()) {
          ElMessage.warning(t('aiKbDetail.fileEmpty'))
          return
        }
        uploadPercent.value = 30
        result = await fetchUploadKbAsset({
          knowledgeId,
          fileName: file.name,
          fileType: segmentType === 'markdown' ? 'markdown' : 'text',
          contentText,
          segmentType,
          segmentLength,
          segmentOverlap
        })
      }
      if (!valid()) return
      uploadPercent.value = 100
      uploadVisible.value = false
      onSuccess(result)
    } catch {
      if (valid()) uploadFailed.value = true
    } finally {
      if (current()) uploading.value = false
    }
  }

  return {
    uploadVisible,
    uploading,
    uploadFailed,
    uploadPercent,
    uploadRef,
    pickedFile,
    acceptAttr,
    uploadForm,
    validSettings,
    beforeClose,
    cancelUpload,
    afterClosed,
    openUpload,
    resetUpload,
    handleFileChange,
    handleFileRemove,
    handleFileExceed,
    doUpload,
    formatBytes
  }
}
