/**
 * 上传文件魔数（Magic Bytes）预检工具（P2-6）
 *
 * 读取文件头部 16 字节校验真实格式，拦截伪造扩展名或 MIME 的 SVG / HTML / 脚本等危险文件。
 *
 * @module utils/file/validateFile
 */

export type SupportedFileKind = 'png' | 'jpeg' | 'gif' | 'webp' | 'pdf' | 'zip' | 'xlsx'

export interface FileSignatureResult {
  valid: boolean
  detected: SupportedFileKind | 'unknown'
  reason?: string
}

const PNG_MAGIC = [0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a] as const
const JPEG_MAGIC = [0xff, 0xd8, 0xff] as const
const GIF87_MAGIC = [0x47, 0x49, 0x46, 0x38, 0x37, 0x61] as const
const GIF89_MAGIC = [0x47, 0x49, 0x46, 0x38, 0x39, 0x61] as const
const RIFF_MAGIC = [0x52, 0x49, 0x46, 0x46] as const
const WEBP_MAGIC = [0x57, 0x45, 0x42, 0x50] as const
const PDF_MAGIC = [0x25, 0x50, 0x44, 0x46, 0x2d] as const
const ZIP_LOCAL_MAGIC = [0x50, 0x4b, 0x03, 0x04] as const
const ZIP_EMPTY_MAGIC = [0x50, 0x4b, 0x05, 0x06] as const
const ZIP_SPANNED_MAGIC = [0x50, 0x4b, 0x07, 0x08] as const

function matchesAt(bytes: Uint8Array, signature: readonly number[], offset = 0): boolean {
  if (bytes.length < offset + signature.length) return false
  for (let i = 0; i < signature.length; i += 1) {
    if (bytes[offset + i] !== signature[i]) return false
  }
  return true
}

/** 根据文件头字节识别真实格式；SVG/HTML/文本/脚本一律返回 `'unknown'` */
export function detectFileSignature(bytes: Uint8Array): SupportedFileKind | 'unknown' {
  if (matchesAt(bytes, PNG_MAGIC)) return 'png'
  if (matchesAt(bytes, JPEG_MAGIC)) return 'jpeg'
  if (matchesAt(bytes, GIF87_MAGIC) || matchesAt(bytes, GIF89_MAGIC)) return 'gif'
  if (matchesAt(bytes, RIFF_MAGIC, 0) && matchesAt(bytes, WEBP_MAGIC, 8)) return 'webp'
  if (matchesAt(bytes, PDF_MAGIC)) return 'pdf'
  if (
    matchesAt(bytes, ZIP_LOCAL_MAGIC) ||
    matchesAt(bytes, ZIP_EMPTY_MAGIC) ||
    matchesAt(bytes, ZIP_SPANNED_MAGIC)
  ) {
    return 'zip'
  }
  return 'unknown'
}

/**
 * 读取 `file.slice(0, 16).arrayBuffer()` 校验魔数是否在允许集合内。
 * 注：`.xlsx` 本质为 OOXML ZIP 容器，当 `allowed` 包含 `'xlsx'` 且魔数为 `'zip'` 时视为匹配。
 */
export async function validateFileSignature(
  file: Blob,
  allowed: readonly SupportedFileKind[]
): Promise<FileSignatureResult> {
  if (!file || file.size === 0) {
    return { valid: false, detected: 'unknown', reason: 'empty-file' }
  }
  try {
    const buffer = await file.slice(0, 16).arrayBuffer()
    const detected = detectFileSignature(new Uint8Array(buffer))
    if (detected === 'unknown') {
      return { valid: false, detected: 'unknown', reason: 'unsupported-signature' }
    }
    const isMatched = allowed.includes(detected) || (detected === 'zip' && allowed.includes('xlsx'))
    if (!isMatched) {
      return { valid: false, detected, reason: 'disallowed-type' }
    }
    return {
      valid: true,
      detected:
        detected === 'zip' && !allowed.includes('zip') && allowed.includes('xlsx')
          ? 'xlsx'
          : detected
    }
  } catch {
    return { valid: false, detected: 'unknown', reason: 'read-failed' }
  }
}
