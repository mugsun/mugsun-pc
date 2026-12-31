import { computed, reactive, ref } from 'vue'
import { ElMessageBox } from 'element-plus'
import { useI18n } from 'vue-i18n'
import {
  isFormSnapshotDirty,
  normalizeTestOutcome,
  type AiTestResult,
  type ConnectionId,
  type TestOutcome
} from './datasourceOps'

export function useConnectionOps(form: Record<string, unknown>, keys: string[]) {
  const { t } = useI18n()
  const testingIds = reactive(new Set<ConnectionId>())
  const removingIds = reactive(new Set<ConnectionId>())
  const outcomes = reactive(new Map<ConnectionId, TestOutcome>())
  const latest = ref<{ id: ConnectionId; name: string; outcome: TestOutcome }>()
  const saving = ref(false)
  const baseline = ref<Record<string, unknown>>({})
  const dirty = computed(() => isFormSnapshotDirty(form, baseline.value, keys))
  const confirming = ref(false)

  function busy(id: ConnectionId) {
    return testingIds.has(id) || removingIds.has(id)
  }
  function resetForm(values: Record<string, unknown>) {
    for (const key of Object.keys(form)) delete form[key]
    Object.assign(form, values)
    baseline.value = { ...form }
  }
  async function beforeClose(done: () => void) {
    if (saving.value || confirming.value) return
    if (dirty.value) {
      confirming.value = true
      try {
        await ElMessageBox.confirm(t('c5AiRagOps.discard'), t('c5AiRagOps.unsaved'), {
          type: 'warning'
        })
      } catch {
        return
      } finally {
        confirming.value = false
      }
    }
    done()
  }
  function clearOutcome(id?: ConnectionId) {
    if (id == null) return
    outcomes.delete(id)
    if (latest.value?.id === id) latest.value = undefined
  }
  async function runTest(
    row: { id: ConnectionId; name: string },
    request: () => Promise<AiTestResult | undefined>
  ) {
    if (busy(row.id)) return
    testingIds.add(row.id)
    const start = performance.now()
    try {
      let result: AiTestResult | undefined
      try {
        result = await request()
      } catch (error) {
        result = { success: false, message: error instanceof Error ? error.message : '' }
      }
      const outcome = normalizeTestOutcome(
        result,
        performance.now() - start,
        new Date().toISOString()
      )
      outcomes.set(row.id, outcome)
      latest.value = { id: row.id, name: row.name, outcome }
    } finally {
      testingIds.delete(row.id)
    }
  }
  async function runRemove(
    id: ConnectionId,
    message: string,
    title: string,
    remove: () => Promise<unknown>,
    reload: () => Promise<void>
  ) {
    if (busy(id)) return
    removingIds.add(id)
    try {
      await ElMessageBox.confirm(message, title)
      await remove()
      clearOutcome(id)
      await reload()
    } catch {
      // Cancellation and request errors keep the row available for another attempt.
    } finally {
      removingIds.delete(id)
    }
  }
  function statusText(outcome: TestOutcome) {
    return outcome.success
      ? t('c5AiRagOps.connection.connected', { ms: outcome.latencyMs })
      : t('c5AiRagOps.connection.failed')
  }
  function diagnostic(outcome: TestOutcome) {
    const reason = outcome.success
      ? ''
      : outcome.errorSummary || t('c5AiRagOps.connection.unavailable')
    return [reason, new Date(outcome.checkedAt).toLocaleString()].filter(Boolean).join(' · ')
  }
  return {
    testingIds,
    removingIds,
    outcomes,
    latest,
    saving,
    dirty,
    confirming,
    busy,
    resetForm,
    beforeClose,
    clearOutcome,
    runTest,
    runRemove,
    statusText,
    diagnostic
  }
}
