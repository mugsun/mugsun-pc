import { onActivated, onBeforeUnmount, onDeactivated, ref, watch } from 'vue'
import { onBeforeRouteLeave } from 'vue-router'

/** 一次性凭据不能在请求途中丢弃，也不能被上一个弹窗的回调重新展示。 */
export function useCredentialSession() {
  const submitting = ref(false)
  const dialogVisible = ref(false)
  const resultVisible = ref(false)
  let active = true
  let revision = 0

  const invalidate = () => {
    revision++
    submitting.value = false
  }
  const deactivate = () => {
    active = false
    invalidate()
  }
  onActivated(() => {
    active = true
  })
  onDeactivated(deactivate)
  onBeforeUnmount(deactivate)
  // 先于表单的放弃修改确认执行，保存期间不允许离开。
  onBeforeRouteLeave(() => !submitting.value)
  watch(dialogVisible, invalidate, { flush: 'sync' })

  function openEditor() {
    if (!active || submitting.value || resultVisible.value) return false
    revision++
    return true
  }

  async function closeEditor(confirmDiscard: () => Promise<boolean>, done: () => void) {
    if (submitting.value || !dialogVisible.value) return
    const current = revision
    if ((await confirmDiscard()) && current === revision && active) done()
  }

  async function run(action: (current: () => boolean) => Promise<void>) {
    if (!active || submitting.value || resultVisible.value) return
    const owner = ++revision
    const current = () => active && owner === revision
    submitting.value = true
    try {
      await action(current)
    } catch {
      // 表单校验和请求错误由各自的交互层提示。
    } finally {
      if (current()) submitting.value = false
    }
  }

  return { submitting, dialogVisible, resultVisible, openEditor, closeEditor, run }
}
