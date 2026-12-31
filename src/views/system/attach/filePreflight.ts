import { c6JobOss as en } from '@/locales/langs/en.json'
import { c6JobOss as zh } from '@/locales/langs/zh.json'

export const MAX_UPLOAD_BYTES = 20 * 1024 * 1024
export const MAX_TEXT_PREVIEW_BYTES = 1024 * 1024
export type FileKind = 'image' | 'json' | 'pdf' | 'text' | 'other'
type Failure = 'empty' | 'size' | 'extension' | 'blocked' | 'mime'
export type PreflightResult =
  | { ok: true; kind: FileKind; extension: string; mime: string }
  | { ok: false; code: Failure; reason: string }

const blockedExtensions = new Set(
  (
    'exe dll com scr msi msp cpl bat cmd ps1 psm1 vbs vbe js mjs cjs jse wsf wsh hta reg lnk ' +
    'sh bash zsh fish run bin apk app dmg pkg deb rpm jar class war jsp jspx asp aspx php php3 php4 php5 phtml ' +
    'py pl rb cgi html htm xhtml svg svgz shtml iso scf url desktop'
  ).split(' ')
)
const blockedMime =
  /(?:javascript|ecmascript|x-(?:msdownload|msdos|dosexec|executable|msi|bat|cmd|sh|shellscript|powershell|php|python|perl|elf)|java-archive|portable-executable|html|svg|vbs|android\.package-archive)/
const imageMime = new Map([
  ['png', 'image/png'],
  ['jpg', 'image/jpeg'],
  ['jpeg', 'image/jpeg'],
  ['gif', 'image/gif'],
  ['webp', 'image/webp'],
  ['bmp', 'image/bmp'],
  ['avif', 'image/avif'],
  ['ico', 'image/x-icon'],
  ['tif', 'image/tiff'],
  ['tiff', 'image/tiff']
])
const inlineImages = new Set(imageMime.values())
const textExtensions = new Set([
  'txt',
  'log',
  'md',
  'csv',
  'tsv',
  'xml',
  'yaml',
  'yml',
  'ini',
  'conf'
])
const knownMime = new Map([
  ['zip', 'application/zip'],
  ['doc', 'application/msword'],
  ['xls', 'application/vnd.ms-excel'],
  ['docx', 'application/vnd.openxmlformats-officedocument.wordprocessingml.document'],
  ['xlsx', 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet'],
  ['pptx', 'application/vnd.openxmlformats-officedocument.presentationml.presentation']
])

function normalizeMime(value = ''): string {
  const mime = value.split(';', 1)[0].trim().toLowerCase()
  if (mime === 'image/jpg' || mime === 'image/pjpeg') return 'image/jpeg'
  if (mime === 'image/x-png') return 'image/png'
  if (mime === 'image/vnd.microsoft.icon') return 'image/x-icon'
  if (mime === 'application/x-zip-compressed') return 'application/zip'
  return mime
}

function extensionOf(name: string) {
  return name.trim().toLowerCase().split('.').pop() ?? ''
}

export function classifyFile(contentType = '', extension = ''): FileKind {
  const mime = normalizeMime(contentType)
  const ext = extensionOf(extension)
  if (blockedExtensions.has(ext) || blockedMime.test(mime)) return 'other'
  if (inlineImages.has(mime)) return 'image'
  if (mime === 'application/pdf' || mime === 'application/x-pdf') return 'pdf'
  if (mime === 'application/json' || mime.endsWith('+json') || mime === 'text/json') return 'json'
  if (ext === 'json' && mime === 'text/plain') return 'json'
  if (mime.startsWith('text/') || mime === 'application/xml' || mime === 'application/yaml')
    return 'text'
  if (mime && mime !== 'application/octet-stream') return 'other'
  if (imageMime.has(ext)) return 'image'
  if (ext === 'json' || ext === 'geojson') return 'json'
  if (ext === 'pdf') return 'pdf'
  return textExtensions.has(ext) ? 'text' : 'other'
}

export function formatFileSize(bytes?: number): string {
  if (bytes == null || !Number.isFinite(bytes) || bytes < 0) return '—'
  const units = ['B', 'KB', 'MB', 'GB', 'TB']
  let unit = 0
  while (bytes >= 1024 && unit < units.length - 1) {
    bytes /= 1024
    unit++
  }
  return Number(bytes.toFixed(unit === 0 ? 0 : 1)) + ' ' + units[unit]
}

/** 浏览器可能没有提供 MIME。此时仍检查名称、大小和危险后缀，最终由服务端判定。 */
export function preflightFile(
  file: Pick<File, 'name' | 'size' | 'type'>,
  maxBytes = MAX_UPLOAD_BYTES,
  locale: 'zh' | 'en' = 'zh'
): PreflightResult {
  const fail = (code: Failure): PreflightResult => {
    const message = (locale === 'zh' ? zh : en).upload[code]
    return { ok: false, code, reason: message.replace('{limit}', formatFileSize(maxBytes)) }
  }
  if (file.size === 0) return fail('empty')
  if (
    !Number.isSafeInteger(file.size) ||
    file.size < 0 ||
    !Number.isSafeInteger(maxBytes) ||
    file.size > maxBytes
  )
    return fail('size')
  const name = file.name.normalize('NFKC')
  const extension = extensionOf(name)
  if (
    name !== name.trim() ||
    name.lastIndexOf('.') <= 0 ||
    !/^[a-z0-9]{1,16}$/.test(extension) ||
    /[\\/:<>"|?*\p{Cc}\p{Cf}]/u.test(name)
  )
    return fail('extension')
  const mime = normalizeMime(file.type)
  if (
    name
      .toLowerCase()
      .split('.')
      .slice(1)
      .some((part) => blockedExtensions.has(part.trim())) ||
    blockedMime.test(mime)
  )
    return fail('blocked')

  const kind = classifyFile('', extension)
  if (mime && mime !== 'application/octet-stream') {
    if (!/^[\w.+-]+\/[\w.+-]+$/.test(mime)) return fail('mime')
    const expected = imageMime.get(extension) ?? knownMime.get(extension)
    const csv = extension === 'csv' && mime === 'application/vnd.ms-excel'
    const actualKind = classifyFile(mime, extension)
    if (expected ? expected !== mime : !csv && actualKind !== kind) return fail('mime')
  }
  return { ok: true, kind, extension, mime }
}

/** 仅允许显式 HTTP(S) 或站内相对地址，拒绝协议相对地址、反斜线、控制字符及凭据。 */
export function isSafeUrl(value: unknown): value is string {
  if (
    typeof value !== 'string' ||
    !value ||
    value !== value.trim() ||
    /[\\\p{Cc}\p{Cf}]/u.test(value)
  )
    return false
  if (value.startsWith('//') || /^[?#]/.test(value) || /^\/%(?:2f|5c)/i.test(value)) return false
  try {
    if (/^https?:\/\/[^/?#]/i.test(value)) {
      const url = new URL(value)
      return (
        (url.protocol === 'http:' || url.protocol === 'https:') && !url.username && !url.password
      )
    }
    const head = decodeURIComponent(value.split(/[/?#]/, 1)[0])
    if (/[:/\\\p{Cc}\p{Cf}]/u.test(head)) return false
    // 首段没有协议、网络路径或反斜线，浏览器将其解析为相对路径。
    return true
  } catch {
    return false
  }
}
