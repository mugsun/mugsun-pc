/**
 * 高危操作 Type-to-Confirm 命令式二次确认（P0-4）
 *
 * 使用示例：
 * ```ts
 * const confirmed = await confirmDangerAction({
 *   title: '清除缓存分组',
 *   description: '此操作将删除该分组下的全部缓存键，可能影响在线会话。',
 *   expectedText: groupName
 * })
 * if (!confirmed) return
 * ```
 *
 * @module utils/ui/confirmDanger
 */
import { createVNode, render, type AppContext } from 'vue'
import ArtDangerConfirmDialog from '@/components/core/others/art-danger-confirm-dialog/index.vue'

export interface ConfirmDangerOptions {
  /** 弹窗标题 */
  title: string
  /** 风险说明 */
  description: string
  /** 用户必须原样输入的确认文本（严格区分大小写） */
  expectedText: string
  /** 确认文本上方提示标签 */
  expectedLabel?: string
  /** 危险确认按钮文案 */
  confirmButtonText?: string
  /** 取消按钮文案 */
  cancelButtonText?: string
  /** 输入框占位符 */
  placeholder?: string
  /** 可选应用上下文（用于继承自定义插件/指令） */
  appContext?: AppContext | null
}

/** 严格匹配校验：仅当输入非空且完全等于期望文本时返回 true */
export function isDangerTextMatch(input: string, expected: string): boolean {
  return expected.length > 0 && input === expected
}

/**
 * 弹出高危 Type-to-Confirm 确认框，返回 `Promise<boolean>`
 * - 返回 `true`：用户输入了完整匹配的 `expectedText` 并点击确认 / 按下 Enter
 * - 返回 `false`：用户点击取消、按 Esc 或关闭弹窗
 */
export function confirmDangerAction(options: ConfirmDangerOptions): Promise<boolean> {
  if (typeof document === 'undefined' || !document.body) {
    return Promise.resolve(false)
  }

  return new Promise<boolean>((resolve) => {
    const container = document.createElement('div')
    document.body.appendChild(container)

    let resolved = false
    let cleaned = false
    let cleanupTimer: ReturnType<typeof setTimeout> | undefined

    const cleanup = (): void => {
      if (cleaned) return
      cleaned = true
      if (cleanupTimer) {
        clearTimeout(cleanupTimer)
        cleanupTimer = undefined
      }
      render(null, container)
      if (container.parentNode) {
        container.parentNode.removeChild(container)
      }
    }

    const settle = (result: boolean): void => {
      if (resolved) return
      resolved = true
      resolve(result)
      updateVisibility(false)
    }

    const buildVNode = (visible: boolean) => {
      const vnode = createVNode(ArtDangerConfirmDialog, {
        visible,
        title: options.title,
        description: options.description,
        expectedText: options.expectedText,
        expectedLabel: options.expectedLabel,
        confirmButtonText: options.confirmButtonText,
        cancelButtonText: options.cancelButtonText,
        placeholder: options.placeholder,
        'onUpdate:visible': (next: boolean) => {
          if (!next) settle(false)
        },
        onConfirm: () => settle(true),
        onCancel: () => settle(false),
        onClosed: cleanup
      })
      if (options.appContext) {
        vnode.appContext = options.appContext
      }
      return vnode
    }

    const updateVisibility = (visible: boolean): void => {
      if (cleaned) return
      render(buildVNode(visible), container)
      // 兜底：若动画关闭回调未触发（如测试环境或无过渡），确保容器最终被释放
      if (!visible) {
        if (cleanupTimer) clearTimeout(cleanupTimer)
        cleanupTimer = setTimeout(cleanup, 400)
      }
    }

    updateVisibility(true)
  })
}
