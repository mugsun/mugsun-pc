import { nextTick, onScopeDispose, watch, type Ref } from 'vue'
import type { FormInstance } from 'element-plus'
import type { FormDirtyGuardResult } from '@/hooks/core/useFormDirtyGuard'

/** 同一条记录也可能关闭后重开。异步回调只能操作发起它的那次打开。 */
export function useDialogSession<T>(
  visible: Readonly<Ref<boolean>>,
  guard: FormDirtyGuardResult<T>,
  formRef?: Readonly<Ref<FormInstance | undefined>>
) {
  let openSeq = 0
  const invalidate = () => {
    openSeq++
  }
  watch(
    visible,
    (open) => {
      if (!open) invalidate()
    },
    { flush: 'sync' }
  )
  onScopeDispose(invalidate)

  function captureOpen() {
    const seq = openSeq
    return () => seq === openSeq && visible.value
  }

  function beginOpen() {
    invalidate()
    const current = captureOpen()
    if (formRef) {
      nextTick(() => {
        if (current()) formRef.value?.clearValidate?.()
      })
    }
    return current
  }

  // 原 beforeClose 会在 done 之前重置基线，必须在重置之前校验会话。
  async function beforeClose(done: () => void) {
    const current = captureOpen()
    if (!(await guard.confirmDiscard()) || !current()) return
    guard.markClean()
    done()
  }

  return { markClean: guard.markClean, beginOpen, captureOpen, beforeClose }
}
