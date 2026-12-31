import { onActivated, onBeforeUnmount, onDeactivated } from 'vue'
import { useI18n } from 'vue-i18n'
import { ElMessageBox } from 'element-plus'

/** 同一页面的删除共用执行锁。失活时废弃待确认操作，已发出的请求仍持锁至完成。 */
export function useDeleteConfirmation(titleKey: string) {
  const { t } = useI18n()
  let active = true
  let owner: { writing: boolean } | undefined

  onDeactivated(() => {
    active = false
    if (!owner?.writing) owner = undefined
  })
  onActivated(() => {
    active = true
  })
  onBeforeUnmount(() => {
    active = false
    owner = undefined
  })

  return async (message: string, remove: () => Promise<unknown>, onSuccess: () => unknown) => {
    if (!active || owner) return
    const operation = { writing: false }
    owner = operation
    try {
      await ElMessageBox.confirm(message, t(titleKey), {
        confirmButtonText: t('common.confirm'),
        cancelButtonText: t('common.cancel'),
        type: 'warning'
      })
      if (!active || owner !== operation) return
      operation.writing = true
      await remove()
      if (owner === operation) await onSuccess()
    } catch {
      // 取消无需处理，请求失败由拦截器提示。
    } finally {
      if (owner === operation) owner = undefined
    }
  }
}
