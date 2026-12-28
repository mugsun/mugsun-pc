/**
 * 带「撤销」操作按钮的轻提示（P2-2）
 *
 * 默认停留 6000ms，点击撤销后立即关闭提示并执行 `onUndo`，内置防重复点击保护。
 *
 * @module utils/ui/undoToast
 */
import { h } from 'vue'
import { ElMessage, type MessageHandler } from 'element-plus'
import i18n from '@/locales'

export interface ShowUndoToastOptions {
  /** 提示主文案 */
  message: string
  /** 撤销按钮文案（默认「撤销」） */
  undoLabel?: string
  /** 撤销回调 */
  onUndo: () => void | Promise<void>
  /** 停留时长，默认 6000ms */
  duration?: number
}

function tr(key: string, fallback: string): string {
  const globalI18n = i18n?.global as
    | { te?: (k: string) => boolean; t?: (k: string) => string }
    | undefined
  if (globalI18n?.te?.(key) && globalI18n.t) {
    return globalI18n.t(key)
  }
  return fallback
}

export function showUndoToast(options: ShowUndoToastOptions): MessageHandler {
  const { message, onUndo, duration = 6000 } = options
  const undoText = options.undoLabel || tr('common.undo', '撤销')
  let triggered = false
  let handle: MessageHandler | null = null

  const triggerUndo = (): void => {
    if (triggered) return
    triggered = true
    handle?.close()
    try {
      const result = onUndo()
      if (result instanceof Promise) {
        void result.catch((error: unknown) => {
          console.error('[undoToast] onUndo failed:', error)
        })
      }
    } catch (error) {
      console.error('[undoToast] onUndo failed:', error)
    }
  }

  handle = ElMessage({
    type: 'info',
    duration,
    showClose: true,
    customClass: 'art-undo-toast',
    message: h(
      'span',
      {
        style: {
          display: 'inline-flex',
          alignItems: 'center',
          gap: '12px'
        }
      },
      [
        h('span', null, message),
        h(
          'button',
          {
            type: 'button',
            'data-testid': 'undo-toast-btn',
            style: {
              padding: '2px 8px',
              minHeight: '24px',
              fontSize: '13px',
              fontWeight: '600',
              lineHeight: '1.4',
              color: 'var(--el-color-primary)',
              background: 'transparent',
              border: '1px solid var(--el-color-primary-light-5)',
              borderRadius: '4px',
              cursor: 'pointer'
            },
            onClick: triggerUndo
          },
          undoText
        )
      ]
    )
  })

  return handle
}
