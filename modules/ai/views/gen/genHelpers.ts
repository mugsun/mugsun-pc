import DOMPurify from 'dompurify'
import type { GenForm, GenMode } from './genPrompt'

export type GenStatus = 'idle' | 'streaming' | 'completed' | 'aborted' | 'error'
export const HISTORY_LIMIT = 10

export interface GenSnapshot {
  readonly id: string
  readonly mode: GenMode
  readonly createdAt: number
  readonly modelId: string | number | null
  readonly form: Readonly<GenForm & { preset: string }>
  readonly prompt: string
  readonly content: string
}

let sequence = 0
export function snapshotId() {
  const provider = globalThis.crypto
  const { randomUUID } = provider ?? {}
  if (typeof randomUUID === 'function') return randomUUID.call(provider)
  return `gen-${Date.now()}-${++sequence}`
}

export function pushSnapshot(
  entries: readonly GenSnapshot[],
  snapshot: GenSnapshot
): GenSnapshot[] {
  return [
    { ...snapshot, form: { ...snapshot.form } },
    ...entries.filter((entry) => entry.mode === snapshot.mode && entry.id !== snapshot.id)
  ].slice(0, HISTORY_LIMIT)
}

export function removeSnapshot(entries: readonly GenSnapshot[], id: string) {
  return entries.filter((entry) => entry.id !== id)
}

export function contentStats(content: string) {
  return {
    chars: Array.from(content).length,
    lines: content ? content.split(/\r\n?|\n/).length : 0
  }
}

export function isAbortError(error: unknown) {
  if (error && typeof error === 'object' && 'name' in error && error.name === 'AbortError')
    return true
  return typeof error === 'string' && /\bAbortError\b/i.test(error)
}

const forbiddenTags = [
  'script',
  'foreignObject',
  'foreignobject',
  'iframe',
  'object',
  'embed',
  'style',
  'animate',
  'animateMotion',
  'animateTransform',
  'set',
  'discard'
]
const unsafeScheme = /(?:java|vb)script:|data:|file:|blob:/i
const localReference = /^#[\w.-]+$/
const localPaint = /^url\(\s*#[\w.-]+\s*\)$/i

/** Only allow in-document paint servers and references. No global DOMPurify hooks. */
export function sanitizeSvg(raw: string): string {
  const start = raw.search(/<svg(?=[\s>])/i)
  if (start < 0 || !DOMPurify.isSupported) return ''
  const clean = DOMPurify.sanitize(raw.slice(start), {
    USE_PROFILES: { svg: true, svgFilters: true },
    FORBID_TAGS: forbiddenTags,
    FORBID_ATTR: ['style', 'src', 'xml:base'],
    ALLOW_DATA_ATTR: false,
    RETURN_DOM_FRAGMENT: true
  })
  const svg = clean?.querySelector('svg')
  if (!svg || svg.namespaceURI !== 'http://www.w3.org/2000/svg') return ''
  for (const element of [svg, ...Array.from(svg.querySelectorAll('*'))]) {
    for (const attribute of Array.from(element.attributes)) {
      const name = attribute.localName.toLowerCase()
      const value = attribute.value.trim()
      if (
        name.startsWith('on') ||
        (name === 'href' && !localReference.test(value)) ||
        unsafeScheme.test(value.replace(/[\s\p{Cc}]/gu, '')) ||
        /\\|\/\*/.test(value) ||
        (/url\s*\(/i.test(value) && !localPaint.test(value))
      ) {
        element.removeAttributeNode(attribute)
      }
    }
  }
  // The serializer supplies the namespace from namespaceURI, even for HTML-parsed SVG.
  // Setting a second, non-namespaced xmlns attribute would make the XML invalid.
  svg.removeAttribute('xmlns')
  return new XMLSerializer().serializeToString(svg)
}

/** Restrict exported HTML to formatting; no remote resources, links, forms or author CSS. */
function sanitizeHtmlFragment(raw: string): string {
  if (!DOMPurify.isSupported) return ''
  return DOMPurify.sanitize(raw, {
    ALLOWED_TAGS: [
      'article',
      'section',
      'div',
      'span',
      'p',
      'br',
      'hr',
      'h1',
      'h2',
      'h3',
      'h4',
      'h5',
      'h6',
      'strong',
      'em',
      'b',
      'i',
      's',
      'u',
      'pre',
      'code',
      'blockquote',
      'ul',
      'ol',
      'li',
      'table',
      'thead',
      'tbody',
      'tr',
      'th',
      'td'
    ],
    ALLOWED_ATTR: [],
    ALLOW_ARIA_ATTR: false,
    ALLOW_DATA_ATTR: false,
    FORBID_TAGS: forbiddenTags
  })
}

export function sanitizeHtmlExport(raw: string, mode: GenMode = 'article'): string {
  const body = mode === 'svg' ? sanitizeSvg(raw) : sanitizeHtmlFragment(raw)
  if (!body.trim()) return ''
  return `<!doctype html>
<html><head><meta charset="utf-8">
<meta http-equiv="Content-Security-Policy" content="default-src 'none'; style-src 'unsafe-inline'; base-uri 'none'; form-action 'none'">
<meta name="viewport" content="width=device-width,initial-scale=1">
<title>${mode.replace(/[^a-z]/g, '')}</title>
<style>html{color-scheme:light dark}body{margin:2rem auto;padding:0 1rem;max-width:72ch;font:1rem/1.65 system-ui;white-space:pre-wrap;overflow-wrap:anywhere}svg{max-width:100%;height:auto}pre{white-space:pre-wrap}</style></head>
<body>${body}</body></html>`
}

const htmlReference = /&(?:#(?:x[\da-f]+|\d+)|[a-z][a-z\d]+);/gi
const dangerousScheme = /^(?:javascript|vbscript|data|file|blob):/i
const markdownLinkScheme = /^[a-z][a-z\d+.-]*:/i
const markdownAngleOpen = '\uE000'
const markdownAngleClose = '\uE001'
const namedHtmlReferences: Record<string, string> = {
  amp: '&',
  apos: "'",
  ast: '*',
  bsol: '\\',
  colon: ':',
  comma: ',',
  commat: '@',
  dash: '\u2010',
  dollar: '$',
  equals: '=',
  excl: '!',
  gt: '>',
  hyphen: '\u2010',
  lowbar: '_',
  lpar: '(',
  lt: '<',
  nbsp: '\u00a0',
  newline: '\n',
  num: '#',
  percnt: '%',
  period: '.',
  plus: '+',
  quest: '?',
  quot: '"',
  rpar: ')',
  semi: ';',
  sol: '/',
  tab: '\t',
  zerowidthspace: '\u200b'
}

function decodeHtmlReferences(value: string): string {
  let decoded = value
  for (let pass = 0; pass < 8; pass++) {
    const next = decoded.replace(htmlReference, (entity) => {
      const body = entity.slice(1, -1)
      const lower = body.toLowerCase()
      if (Object.hasOwn(namedHtmlReferences, lower)) return namedHtmlReferences[lower]
      if (body.startsWith('#x') || body.startsWith('#X')) {
        const codePoint = Number.parseInt(body.slice(2), 16)
        return Number.isInteger(codePoint) && codePoint >= 0 && codePoint <= 0x10ffff
          ? String.fromCodePoint(codePoint)
          : entity
      }
      if (body.startsWith('#')) {
        const codePoint = Number.parseInt(body.slice(1), 10)
        return Number.isInteger(codePoint) && codePoint >= 0 && codePoint <= 0x10ffff
          ? String.fromCodePoint(codePoint)
          : entity
      }
      return entity
    })
    if (next === decoded) return decoded
    decoded = next
  }
  return decoded
}

function isSafeMarkdownTarget(target: string): boolean {
  const normalized = decodeHtmlReferences(target).replace(/[\s\p{Cc}\p{Cf}]/gu, '')
  if (!normalized || normalized.startsWith('//')) return false
  if (normalized.startsWith('#')) return true
  const scheme = normalized.match(markdownLinkScheme)?.[0]
  return !scheme || /^(?:https?|mailto):$/i.test(scheme)
}

function sanitizeMarkdownLinks(source: string): string {
  let result = ''
  let cursor = 0
  const inline = /\[[^\]\n]*\]\(/g
  let match: RegExpExecArray | null
  while ((match = inline.exec(source))) {
    const open = match.index + match[0].length
    if (open < cursor) continue
    let end: number
    let depth = 0
    let targetStart = open
    while (targetStart < source.length && /[\t\n\r ]/.test(source[targetStart])) targetStart++
    if (source[targetStart] === '<') {
      const close = source.indexOf('>', targetStart + 1)
      if (close < 0) continue
      const target = source.slice(targetStart + 1, close)
      end = close + 1
      while (end < source.length) {
        const char = source[end]
        if (char === '\\') end += 2
        else if (char === '(') {
          depth++
          end++
        } else if (char === ')' && depth > 0) {
          depth--
          end++
        } else if (char === ')' && depth === 0) break
        else end++
      }
      if (end >= source.length) continue
      result += source.slice(cursor, targetStart)
      if (isSafeMarkdownTarget(target)) {
        result += markdownAngleOpen + target + markdownAngleClose + source.slice(close + 1, end)
      }
      result += ')'
      cursor = end + 1
      inline.lastIndex = cursor
      continue
    }
    end = targetStart
    while (end < source.length) {
      const char = source[end]
      if (char === '\\') end += 2
      else if (char === '(') {
        depth++
        end++
      } else if (char === ')' && depth > 0) {
        depth--
        end++
      } else if (char === ')' && depth === 0) break
      else end++
    }
    if (end >= source.length) continue
    const target = source.slice(targetStart, end)
    result += source.slice(cursor, targetStart)
    if (isSafeMarkdownTarget(target)) result += target
    result += ')'
    cursor = end + 1
    inline.lastIndex = cursor
  }
  result += source.slice(cursor)

  return result.replace(
    /^(\s{0,3}\[[^\]\n]+\]:[\t ]*)(<[^>\n]*>|[^\s]+)(.*)$/gm,
    (_whole, prefix: string, target: string, suffix: string) => {
      const angle = target.startsWith('<') && target.endsWith('>')
      const value = angle ? target.slice(1, -1) : target
      if (!isSafeMarkdownTarget(value)) return prefix + suffix
      return prefix + (angle ? markdownAngleOpen + value + markdownAngleClose : target) + suffix
    }
  )
}

function stripDangerousTextSchemes(source: string): string {
  let output = ''
  let cursor = 0
  for (let index = 0; index < source.length; index++) {
    if (!/[a-z&]/i.test(source[index])) continue
    let end = index
    let found = false
    for (; end < source.length && end - index < 256; end++) {
      const normalized = decodeHtmlReferences(source.slice(index, end + 1)).replace(
        /[\s\p{Cc}\p{Cf}]/gu,
        ''
      )
      if (dangerousScheme.test(normalized)) {
        output += source.slice(cursor, index)
        cursor = end + 1
        index = end
        found = true
        break
      }
      if (/^[^a-z&#]/i.test(normalized)) break
    }
    if (found) continue
  }
  return output + source.slice(cursor)
}

export function sanitizeMarkdown(raw: string): string {
  const text = raw.replace(/\r\n?/g, '\n').replace(/(?!\n|\t)[\p{Cc}\p{Cf}]/gu, '')
  const prepared = sanitizeMarkdownLinks(text)
  const clean = DOMPurify.isSupported
    ? DOMPurify.sanitize(prepared, {
        ALLOWED_TAGS: [],
        ALLOWED_ATTR: [],
        FORBID_TAGS: forbiddenTags
      })
    : prepared.replaceAll('<', '&lt;').replaceAll('>', '&gt;')
  // Text can still be interpreted as a Markdown URL after stripping HTML tags.
  return stripDangerousTextSchemes(
    clean.replaceAll(markdownAngleOpen, '<').replaceAll(markdownAngleClose, '>')
  )
}
