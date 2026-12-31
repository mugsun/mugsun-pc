import { computed, ref } from 'vue'
import { ElMessageBox } from 'element-plus'
import { useI18n } from 'vue-i18n'
import { isFormSnapshotDirty } from './datasourceOps'
import { useLatestRequest } from './useLatestRequest'

/** A pending confirmation belongs only to the draft that opened it. */
export function useEditDialog(form: Record<string, unknown>, keys: string[]) {
  const { t } = useI18n()
  const saving = ref(false)
  const confirming = ref(false)
  const baseline = ref<Record<string, unknown>>({})
  const dirty = computed(() => isFormSnapshotDirty(form, baseline.value, keys))
  const draft = useLatestRequest()

  function resetForm(values: Record<string, unknown>) {
    draft.invalidate()
    confirming.value = saving.value = false
    for (const key of Object.keys(form)) delete form[key]
    Object.assign(form, values)
    baseline.value = { ...form }
  }

  async function beforeClose(done: () => void) {
    if (!draft.active() || saving.value || confirming.value) return
    if (dirty.value) {
      const current = draft.begin()
      confirming.value = true
      try {
        await ElMessageBox.confirm(t('c5AiRagOps.discard'), t('c5AiRagOps.unsaved'), {
          type: 'warning'
        })
      } catch {
        return
      } finally {
        if (current()) confirming.value = false
      }
      if (!current() || saving.value) return
    }
    done()
  }

  async function submit(
    validate: () => Promise<boolean> | undefined,
    save: () => Promise<unknown>,
    saved: () => void
  ) {
    if (!draft.active() || saving.value || confirming.value) return
    const current = draft.begin()
    saving.value = true
    try {
      if (!(await validate()) || !current()) return
      await save()
      if (current()) saved()
    } catch {
      // Validation and HTTP errors leave the draft open for correction.
    } finally {
      if (current()) saving.value = false
    }
  }
  return { saving, confirming, dirty, resetForm, beforeClose, submit }
}
