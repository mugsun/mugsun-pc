import { nextTick, ref, useId, type Ref } from 'vue'
import { useI18n } from 'vue-i18n'
import type { FormInstance, FormValidateCallback } from 'element-plus'
import { applyElementPlusA11yDefaults } from '@/utils/sys/a11y'

type InvalidFields = NonNullable<Parameters<FormValidateCallback>[1]>
const controlSelector = [
  'input:not([type="hidden"])',
  'textarea',
  'select',
  'button',
  '[contenteditable="true"]',
  '[tabindex]:not([tabindex="-1"])'
]
  .map((selector) => selector + ':not(:disabled):not([aria-disabled="true"]):not([hidden])')
  .join(',')

export function useFormValidationFocus(
  formInstance: Readonly<Ref<FormInstance | null>>,
  scrollToError: Readonly<Ref<boolean>>
) {
  const { t } = useI18n()
  const announcement = ref('')
  const announcementId = 'art-form-alert-' + useId()
  let fallbackControl: HTMLElement | undefined
  let resetGeneration = 0

  function clearAnnouncement() {
    announcement.value = ''
    if (fallbackControl) {
      const ids = fallbackControl
        .getAttribute('aria-describedby')
        ?.split(/\s+/)
        .filter((id) => id && id !== announcementId)
      if (ids?.length) fallbackControl.setAttribute('aria-describedby', ids.join(' '))
      else fallbackControl.removeAttribute('aria-describedby')
      fallbackControl = undefined
    }
  }

  function syncAria() {
    const root = formInstance.value?.$el
    if (root instanceof HTMLElement) applyElementPlusA11yDefaults(root)
  }

  async function scrollToFirstError(invalidFields?: InvalidFields) {
    const generation = resetGeneration
    await nextTick()
    const form = formInstance.value
    if (!form || generation !== resetGeneration) return
    const root: HTMLElement = form.$el
    const fields = Array.from(root.querySelectorAll<HTMLElement>('.el-form-item[data-form-field]'))
    const item =
      fields.find((el) => invalidFields?.[el.dataset.formField!]?.length) ??
      root.querySelector<HTMLElement>('.el-form-item.is-error')
    if (!item) return
    const prop = item.dataset.formField
    const error = item.querySelector<HTMLElement>('.el-form-item__error')
    clearAnnouncement()
    announcement.value =
      (prop && invalidFields?.[prop]?.[0]?.message) ||
      error?.textContent?.trim() ||
      t('c5ShellUx.form.invalid')
    syncAria()
    if (!scrollToError.value) return

    const behavior = window.matchMedia?.('(prefers-reduced-motion: reduce)').matches
      ? 'auto'
      : 'smooth'
    if (prop && form.scrollToField) {
      try {
        form.scrollToField(prop)
      } catch {
        item.scrollIntoView?.({ behavior, block: 'center' })
      }
    } else {
      item.scrollIntoView?.({ behavior, block: 'center' })
    }

    const control = item.querySelector<HTMLElement>(controlSelector)
    if (!control) return
    // Element Plus 的错误节点可能晚于校验结果渲染，先关联已挂载的播报区域。
    if (!error?.id) {
      const describedBy = control.getAttribute('aria-describedby')
      control.setAttribute(
        'aria-describedby',
        [describedBy, announcementId].filter(Boolean).join(' ')
      )
      fallbackControl = control
    }
    control.focus({ preventScroll: true })
  }

  function clearValidation() {
    resetGeneration++
    clearAnnouncement()
    formInstance.value?.clearValidate()
    void nextTick(() => {
      formInstance.value?.clearValidate()
      syncAria()
    })
  }

  async function validate(callback?: FormValidateCallback) {
    const form = formInstance.value
    if (!form) return false
    const generation = resetGeneration
    let valid = false
    let errors: InvalidFields | undefined
    try {
      valid = await form.validate()
    } catch (reason) {
      if (reason instanceof Error) throw reason
      errors = reason as InvalidFields
    }
    if (generation !== resetGeneration) {
      form.clearValidate()
      await nextTick()
      syncAria()
      return false
    }
    if (valid) {
      clearAnnouncement()
      await nextTick()
      syncAria()
    } else await scrollToFirstError(errors)

    if (callback) await callback(valid, errors)
    else if (errors) throw errors
    return valid
  }

  return { announcementId, announcement, validate, scrollToFirstError, clearValidation }
}
