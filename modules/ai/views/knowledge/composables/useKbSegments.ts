import { computed, ref, watch, type Ref } from 'vue'
import { fetchKbSegmentPage, fetchStatusKbSegment } from '../../../api'
import { useLatestRequest } from '../../datasource/useLatestRequest'
import type { KbSegmentRow } from '../kbSegmentColumns'
import type { KbAssetItem } from './useKbAssetOps'

export function useKbSegments(kbId: Ref<string>, tab: Ref<string>, loading: Ref<boolean>) {
  const request = useLatestRequest(loading)
  const all = ref<KbSegmentRow[]>([])
  const segPage = ref(1)
  const segSize = ref(20)
  const segAssetId = ref('')
  const segTotal = computed(() => all.value.length)
  const segPager = computed(() => ({
    current: segPage.value,
    size: segSize.value,
    total: segTotal.value
  }))
  const segments = computed(() => {
    const start = (segPage.value - 1) * segSize.value
    return all.value.slice(start, start + segSize.value)
  })
  const toggling = new Set<KbSegmentRow['id']>()
  let epoch = 0
  function resetSegments() {
    epoch++
    toggling.clear()
    request.invalidate()
    segPage.value = 1
    segAssetId.value = ''
    all.value = []
  }

  function loadSegs() {
    const params: Record<string, string> = { knowledgeId: kbId.value }
    if (segAssetId.value) params.assetId = segAssetId.value
    return request.load(
      () => fetchKbSegmentPage(params),
      (res) => {
        const list = Array.isArray(res) ? res : (res?.records ?? [])
        all.value = list.flatMap((item) =>
          item.id == null
            ? []
            : [
                {
                  ...item,
                  id: item.id,
                  content: item.content ?? '',
                  enabled: item.enabled ?? 0
                }
              ]
        )
        segPage.value = Math.min(
          segPage.value,
          Math.max(1, Math.ceil(segTotal.value / segSize.value))
        )
      }
    )
  }

  function onSegAssetChange() {
    segPage.value = 1
    all.value = []
    void loadSegs()
  }

  function viewSegs(row: KbAssetItem) {
    segAssetId.value = String(row.id)
    segPage.value = 1
    all.value = []
    if (tab.value === 'segment') void loadSegs()
    else tab.value = 'segment'
  }
  watch(tab, (name) => {
    if (name === 'segment') void loadSegs()
  })

  async function toggleSeg(row: KbSegmentRow, enabled: boolean) {
    if (toggling.has(row.id)) return
    const started = epoch
    toggling.add(row.id)
    try {
      await fetchStatusKbSegment({ id: row.id, enabled: enabled ? 1 : 0 })
      if (started !== epoch || !request.active()) return
      const item = all.value.find((entry) => entry.id === row.id)
      if (item) item.enabled = enabled ? 1 : 0
    } catch {
      // The switch is controlled by the last acknowledged value.
    } finally {
      if (started === epoch) toggling.delete(row.id)
    }
  }
  return {
    segments,
    segPage,
    segSize,
    segTotal,
    segAssetId,
    segPager,
    segFailed: request.failed,
    loadSegs,
    onSegAssetChange,
    viewSegs,
    resetSegments,
    toggleSeg
  }
}
