/**
 * 剪贴板写入工具：优先使用 Clipboard API，非安全上下文（如局域网纯 HTTP）下自动降级为
 * 隐藏 textarea + document.execCommand('copy')，不抛出未捕获异常。
 */
function legacyCopyText(text: string): boolean {
  if (typeof document === 'undefined' || !document.body) return false
  const activeElement = document.activeElement as HTMLElement | null
  const textarea = document.createElement('textarea')
  textarea.setAttribute('data-track-mask', '')
  textarea.classList.add('rr-block')
  textarea.value = text
  textarea.setAttribute('readonly', '')
  textarea.style.position = 'fixed'
  textarea.style.top = '-9999px'
  textarea.style.left = '-9999px'
  textarea.style.opacity = '0'
  textarea.style.pointerEvents = 'none'
  document.body.appendChild(textarea)
  try {
    textarea.focus({ preventScroll: true })
    textarea.select()
    textarea.setSelectionRange(0, text.length)
    return document.execCommand('copy')
  } catch {
    return false
  } finally {
    document.body.removeChild(textarea)
    if (activeElement && typeof activeElement.focus === 'function') {
      activeElement.focus({ preventScroll: true })
    }
  }
}

export async function copyText(text: string): Promise<boolean> {
  if (typeof navigator !== 'undefined' && navigator.clipboard?.writeText) {
    try {
      await navigator.clipboard.writeText(text)
      return true
    } catch {
      // 权限拒绝或非安全上下文回落到传统复制路径
    }
  }
  return legacyCopyText(text)
}
