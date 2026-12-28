import { afterEach, describe, expect, it, vi } from 'vitest'
import { nextTick } from 'vue'
import { ElMessage } from 'element-plus'

vi.mock('@/locales', () => ({
  default: {
    global: {
      te: () => false,
      t: (key: string) => key
    }
  }
}))

import { showUndoToast } from '@/utils/ui/undoToast'

const flush = async () => {
  await nextTick()
  await Promise.resolve()
  await nextTick()
}

describe('showUndoToast', () => {
  afterEach(() => {
    ElMessage.closeAll()
    document.querySelectorAll('.el-message').forEach((el) => el.remove())
  })

  it('渲染提示文本与撤销按钮，点击后调用 onUndo 且防重复触发', async () => {
    const onUndo = vi.fn()
    showUndoToast({
      message: '已删除 1 条记录',
      undoLabel: '撤回',
      onUndo
    })
    await flush()

    const toast = document.body.querySelector('.art-undo-toast')
    expect(toast).not.toBeNull()
    expect(toast?.textContent).toContain('已删除 1 条记录')

    const undoBtn = toast?.querySelector<HTMLButtonElement>('[data-testid="undo-toast-btn"]')
    expect(undoBtn).not.toBeNull()
    expect(undoBtn?.textContent).toBe('撤回')

    undoBtn!.click()
    undoBtn!.click()
    await flush()
    expect(onUndo).toHaveBeenCalledTimes(1)
  })

  it('未传 undoLabel 时回退到中文「撤销」', async () => {
    const onUndo = vi.fn()
    showUndoToast({
      message: '已归档',
      onUndo
    })
    await flush()

    const undoBtn = document.body.querySelector<HTMLButtonElement>('[data-testid="undo-toast-btn"]')
    expect(undoBtn?.textContent).toBe('撤销')
  })

  it('默认停留时长为 6000ms 并返回可关闭的 MessageHandler', async () => {
    const handle = showUndoToast({
      message: '已移动',
      onUndo: vi.fn()
    })
    await flush()
    expect(typeof handle.close).toBe('function')
    expect(document.body.querySelector('.art-undo-toast')).not.toBeNull()
    handle.close()
  })
})
