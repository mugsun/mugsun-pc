import { onBeforeUnmount, onDeactivated, ref } from 'vue'
import { ElMessage } from 'element-plus'
import { useI18n } from 'vue-i18n'
import {
  downloadFeedbackAttachment,
  fetchFeedbackAttachment,
  type fetchFeedbackPage
} from '@/api/feedback'

type Attachment = Pick<
  Awaited<ReturnType<typeof fetchFeedbackPage>>['records'][number],
  'id' | 'attachName'
>

export function useFeedbackAttachment() {
  const { t } = useI18n()
  // 图片附件通过受鉴权的下载接口预览。
  const IMAGE_EXTS = ['png', 'jpg', 'jpeg', 'gif', 'webp', 'bmp']
  const openingId = ref<number | string>()
  const viewerUrl = ref('')

  const isImageName = (name?: string) =>
    IMAGE_EXTS.includes(
      String(name || '')
        .split('.')
        .pop()!
        .toLowerCase()
    )

  let attachmentSeq = 0
  const closeViewer = () => {
    attachmentSeq++
    openingId.value = undefined
    if (viewerUrl.value) URL.revokeObjectURL(viewerUrl.value)
    viewerUrl.value = ''
  }

  const openAttachment = async (row: Attachment) => {
    if (openingId.value === row.id) return
    closeViewer()
    const seq = attachmentSeq
    openingId.value = row.id
    try {
      if (!isImageName(row.attachName)) {
        await downloadFeedbackAttachment(row.id, row.attachName)
        return
      }
      const blob = await fetchFeedbackAttachment(row.id)
      if (seq !== attachmentSeq) return
      // 出错时后端回的不是图片字节，这种内容不拿来显示
      if (!(blob instanceof Blob) || !blob.type.startsWith('image/'))
        throw new Error('not an image')
      viewerUrl.value = URL.createObjectURL(blob)
    } catch {
      if (seq === attachmentSeq) ElMessage.error(t('pages.system.feedback.attachOpenFailed'))
    } finally {
      if (seq === attachmentSeq) openingId.value = undefined
    }
  }

  onDeactivated(closeViewer)
  onBeforeUnmount(closeViewer)

  return { openingId, viewerUrl, openAttachment, closeViewer }
}
