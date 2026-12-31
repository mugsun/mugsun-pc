/** Require an explicit web origin before parsing. URL alone repairs missing slashes. */
export function resolveSafeIframeUrl(raw: unknown): string {
  if (typeof raw !== 'string') return ''
  const value = raw.trim()
  if (!/^https?:\/\/[^/?#]/i.test(value) || /[\s\\]/.test(value)) return ''
  if (Array.from(value).some((char) => char.charCodeAt(0) < 32 || char.charCodeAt(0) === 127))
    return ''
  try {
    const url = new URL(value)
    if (url.protocol !== 'https:' && url.protocol !== 'http:') return ''
    if (!url.hostname || url.username || url.password) return ''
    return url.href
  } catch {
    return ''
  }
}
