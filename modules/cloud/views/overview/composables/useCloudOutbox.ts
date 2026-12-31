import { computed, onBeforeUnmount, ref } from 'vue'
import { useI18n } from 'vue-i18n'
import { ElMessage } from 'element-plus'
import {
  fetchCloudOutboxSummary,
  replayCloudOutboxEvents,
  type CloudOutboxSummary,
  type CloudOutboxDeadEvent
} from '@/api/cloud'

export function useCloudOutbox() {
  const { t } = useI18n()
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
  let outboxSeq = 0
  async function loadOutboxSummary(): Promise<void> {
    const seq = ++outboxSeq
    outboxLoading.value = true
    outboxError.value = ''
    try {
      const data = await fetchCloudOutboxSummary()
      if (seq === outboxSeq) outboxSummary.value = data
    } catch (err: unknown) {
      if (seq !== outboxSeq) return
      outboxError.value =
        err instanceof Error ? err.message : t('pages.cloud.overview.outboxLoadFailed')
    } finally {
      if (seq === outboxSeq) outboxLoading.value = false
    }
  }

  async function handleReplayOutbox(ids?: string[]): Promise<void> {
    const singleId = ids && ids.length === 1 ? ids[0] : ''
    if (singleId) {
      replayingEventId.value = singleId
    } else {
      replayingAllOutbox.value = true
    }
    try {
      const res = await replayCloudOutboxEvents(ids)
      ElMessage.success(t('pages.cloud.overview.outboxReplaySuccess', { count: res.replayed }))
      await loadOutboxSummary()
    } catch (err: unknown) {
      ElMessage.error(
        err instanceof Error ? err.message : t('pages.cloud.overview.outboxReplayFailed')
      )
    } finally {
      replayingEventId.value = ''
      replayingAllOutbox.value = false
    }
  }

  onBeforeUnmount(() => {
    outboxSeq++
  })
  return {
    outboxLoading,
    outboxError,
    replayingAllOutbox,
    replayingEventId,
    outboxCounts,
    outboxDeadCount,
    outboxDeadEvents,
    loadOutboxSummary,
    handleReplayOutbox
  }
}
