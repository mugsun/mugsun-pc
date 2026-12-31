import { getCurrentScope, onScopeDispose, reactive, ref } from 'vue'
import { ElMessageBox } from 'element-plus'
import { useEditDialog } from './useEditDialog'
import { useI18n } from 'vue-i18n'
import {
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
  const editor = useEditDialog(form, keys)
  const pending = new Map<ConnectionId, number>()
  let lastTest = 0
  let disposed = false
  function invalidateTests() {
    pending.clear()
    testingIds.clear()
    latest.value = undefined
  }
  if (getCurrentScope())
    onScopeDispose(() => {
      disposed = true
      invalidateTests()
      removingIds.clear()
    })

  function busy(id: ConnectionId) {
    return testingIds.has(id) || removingIds.has(id)
  }
  function clearOutcome(id?: ConnectionId) {
    if (id == null) return
    pending.delete(id)
    testingIds.delete(id)
    outcomes.delete(id)
    if (latest.value?.id === id) latest.value = undefined
  }
  async function runTest(
    row: { id: ConnectionId; name: string },
    request: () => Promise<AiTestResult | undefined>
  ) {
    const { id, name } = row
    if (disposed || busy(id)) return
    const ticket = ++lastTest
    pending.set(id, ticket)
    testingIds.add(id)
    const start = performance.now()
    try {
      let result: AiTestResult | undefined
      try {
        result = await request()
      } catch (error) {
        result = { success: false, message: error instanceof Error ? error.message : '' }
      }
      if (pending.get(id) !== ticket || row.id !== id || row.name !== name) return
      const outcome = normalizeTestOutcome(
        result,
        performance.now() - start,
        new Date().toISOString()
      )
      outcomes.set(id, outcome)
      if (ticket === lastTest) latest.value = { id, name, outcome }
    } finally {
      if (pending.get(id) === ticket) {
        pending.delete(id)
        testingIds.delete(id)
      }
    }
  }
  async function runRemove(
    id: ConnectionId,
    message: string,
    title: string,
    remove: () => Promise<unknown>,
    reload: () => Promise<void>
  ) {
    if (disposed || busy(id)) return
    removingIds.add(id)
    try {
      await ElMessageBox.confirm(message, title)
      if (disposed) return
      await remove()
      if (disposed) return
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
    ...editor,
    busy,
    clearOutcome,
    invalidateTests,
    runTest,
    runRemove,
    statusText,
    diagnostic
  }
}
