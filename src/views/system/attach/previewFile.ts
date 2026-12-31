import request from '@/utils/http'
import { classifyFile, MAX_TEXT_PREVIEW_BYTES, MAX_UPLOAD_BYTES } from './filePreflight'

export type AttachmentRow = ApiRow<'SysAttach'>

export const attachmentKind = (row: AttachmentRow) =>
  classifyFile(row.contentType || '', row.ext || row.name || row.filename || '')

export const streamPath = (row: AttachmentRow) =>
  '/api/system/file/download-stream/' + encodeURIComponent(String(row.id))

export class PreviewTooLarge extends Error {}

/** 只向本服务的鉴权下载端点请求字节。大小以实际响应为准，不能只相信列表元数据。 */
export async function readPreview(row: AttachmentRow, signal: AbortSignal): Promise<Blob> {
  const limit = attachmentKind(row) === 'image' ? MAX_UPLOAD_BYTES : MAX_TEXT_PREVIEW_BYTES
  if ((row.fileSize ?? 0) > limit) throw new PreviewTooLarge()
  const controller = new AbortController()
  const abort = () => controller.abort()
  if (signal.aborted) abort()
  signal.addEventListener('abort', abort, { once: true })
  let oversized = false
  try {
    const blob = await request.request<Blob>({
      url: streamPath(row),
      responseType: 'blob',
      skipEnvelope: true,
      transformResponse: [(data: unknown) => data],
      showErrorMessage: false,
      signal: controller.signal,
      onDownloadProgress: ({ loaded, total }) => {
        if (loaded > limit || (total ?? 0) > limit) {
          oversized = true
          abort()
        }
      }
    })
    if (blob.size > limit) throw new PreviewTooLarge()
    if (!(blob instanceof Blob) || !blob.size) throw new Error()
    return blob
  } catch (error) {
    if (oversized) throw new PreviewTooLarge()
    throw error
  } finally {
    signal.removeEventListener('abort', abort)
  }
}

/** 只用已验证的图片响应创建临时地址，拒绝错误信封和主动内容。 */
export function imageObjectUrl(blob: Blob): string {
  if (classifyFile(blob.type) !== 'image') throw new Error()
  return URL.createObjectURL(blob)
}
