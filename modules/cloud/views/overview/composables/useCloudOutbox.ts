import { computed, onActivated, onBeforeUnmount, onDeactivated, ref, shallowRef } from 'vue'
import {
  useDangerousActionPlan,
  type DangerousActionResult
} from '@/hooks/core/useDangerousActionPlan'
import { useI18n } from 'vue-i18n'
import { ElMessage, ElMessageBox } from 'element-plus'
import {
  fetchCloudOutboxSummary,
  replayCloudOutboxEvents,
  type CloudOutboxSummary,
  type CloudOutboxDeadEvent
} from '@/api/cloud'

export function useCloudOutbox() {
  const { t } = useI18n()
  let active = true
  let pageSeq = 0
  let outboxSeq = 0
  const outboxLoading = ref(false)
  const outboxError = ref('')
  const outboxSummary = ref<CloudOutboxSummary | null>(null)
  const replayingAllOutbox = ref(false)
  const replayingEventId = ref('')
  const outboxCounts = computed(() => {
    const raw = outboxSummary.value?.counts || {}
    return {
      PENDING: Number(raw.PENDING || 0),
      PROCESSING: Number(raw.PROCESSING || 0),
      SENT: Number(raw.SENT || 0),
      DEAD: Number(raw.DEAD || 0)
    }
  })

  const outboxDeadCount = computed(() => outboxCounts.value.DEAD)
  const outboxDeadEvents = computed<CloudOutboxDeadEvent[]>(
    () => outboxSummary.value?.deadEvents || []
  )
  const plan = useDangerousActionPlan<CloudOutboxDeadEvent>()
  const selectedEvents = shallowRef<CloudOutboxDeadEvent[]>([])
  const batchResult = shallowRef<DangerousActionResult<CloudOutboxDeadEvent>>()
  const batchBusy = ref(false)
  let batchExecuting = false
  const replayBusy = computed(
    () => batchBusy.value || replayingAllOutbox.value || !!replayingEventId.value
  )
  function selectEvents(items: CloudOutboxDeadEvent[]) {
    if (!active) return
    selectedEvents.value = items
  }
  function failureReason(reason: unknown) {
    return (
      (reason instanceof Error ? reason.message : typeof reason === 'string' ? reason : '') ||
      t('pages.cloud.overview.outboxReplayFailed')
    )
  }
  async function replaySelected(items: readonly CloudOutboxDeadEvent[] = selectedEvents.value) {
    if (!active || replayBusy.value || !items.length) return
    const targets = [
      ...new Map(items.filter((item) => item.id?.trim()).map((item) => [item.id, item])).values()
    ]
    if (!targets.length) return
    const snapshot = plan.prepare({ targetLabel: t('c5CloudOpen.plan.replay'), items: targets })
    batchBusy.value = true
    try {
      await ElMessageBox.confirm(
        t('c5CloudOpen.plan.confirm', {
          count: snapshot.frozenItems.length,
          ids: snapshot.frozenItems.map((item) => item.id).join(', ')
        }),
        snapshot.targetLabel,
        { type: 'warning', closeOnClickModal: false }
      )
    } catch {
      if (snapshot === plan.snapshot.value) {
        plan.invalidate()
        batchBusy.value = false
      }
      return
    }
    if (snapshot !== plan.snapshot.value) return
    batchExecuting = true
    try {
      const result = await plan.execute(
        async (item) => {
          const response = await replayCloudOutboxEvents([item.id])
          if (!response.replayed) throw new Error(t('c5CloudOpen.plan.notReplayed'))
        },
        { context: snapshot }
      )
      if (snapshot !== plan.snapshot.value) return
      batchResult.value = result
      selectedEvents.value = []
      await loadOutboxSummary()
    } finally {
      batchExecuting = false
      batchBusy.value = false
    }
  }
  function retryFailed() {
    return replaySelected(batchResult.value?.failed.map(({ item }) => item) ?? [])
  }
  function invalidate() {
    active = false
    pageSeq++
    outboxSeq++
    outboxLoading.value = false
    // 确认框可作废，已发出的重放需等请求结束再允许下一次重放。
    if (!batchExecuting) batchBusy.value = false
    selectedEvents.value = []
    batchResult.value = undefined
  }
  onDeactivated(invalidate)
  onBeforeUnmount(invalidate)
  onActivated(() => {
    active = true
  })
  async function loadOutboxSummary(): Promise<void> {
    if (!active) return
    const seq = ++outboxSeq
    outboxLoading.value = true
    outboxError.value = ''
    try {
      const data = await fetchCloudOutboxSummary()
      if (seq === outboxSeq) {
        outboxSummary.value = data
        selectedEvents.value = []
      }
    } catch (err: unknown) {
      if (seq !== outboxSeq) return
      outboxError.value =
        err instanceof Error && err.message
          ? err.message
          : t('pages.cloud.overview.outboxLoadFailed')
    } finally {
      if (seq === outboxSeq) outboxLoading.value = false
    }
  }

  async function handleReplayOutbox(ids?: string[]): Promise<void> {
    if (!active || replayBusy.value || (ids && (!ids.length || ids.some((id) => !id.trim()))))
      return
    const seq = pageSeq
    const singleId = ids && ids.length === 1 ? ids[0] : ''
    if (singleId) {
      replayingEventId.value = singleId
    } else {
      replayingAllOutbox.value = true
    }
    try {
      const res = await replayCloudOutboxEvents(ids)
      if (seq !== pageSeq) return
      ElMessage.success(t('pages.cloud.overview.outboxReplaySuccess', { count: res.replayed }))
      await loadOutboxSummary()
    } catch (err: unknown) {
      if (seq === pageSeq) ElMessage.error(failureReason(err))
    } finally {
      replayingEventId.value = ''
      replayingAllOutbox.value = false
    }
  }

  return {
    outboxLoading,
    outboxError,
    replayingAllOutbox,
    replayingEventId,
    outboxCounts,
    outboxDeadCount,
    outboxDeadEvents,
    loadOutboxSummary,
    handleReplayOutbox,
    replaySelected,
    retryFailed,
    selectedEvents,
    selectEvents,
    batchResult,
    batchBusy,
    replayBusy,
    failureReason
  }
}
