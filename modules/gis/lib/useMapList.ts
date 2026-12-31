import { computed, ref, shallowRef } from 'vue'
import type { GisId } from '../api'
import type { LabMapBag } from './labBoot'
import { useLabMap } from './useLabMap'

interface Page<Row> {
  records: Row[]
  totalRow: number
  total?: number
}

/** 目录和地图预览各自只接受最后一次请求。列表就绪后可立即改选，不等待旧图层。 */
export function useMapList<Row extends { id?: GisId }>(
  fetchPage: (params: Record<string, unknown>) => Promise<Page<Row>>,
  paint: (row: Row, bag: LabMapBag, current: () => boolean, changed: boolean) => Promise<void>,
  resetPreview?: () => void
) {
  const rows = shallowRef<Row[]>([])
  const total = ref(0)
  const pageNum = ref(1)
  const pageSize = 20
  const keyword = ref('')
  const searching = ref(false)
  const selectedId = ref('')
  const loading = ref(true)
  const listFailed = ref(false)
  const previewFailed = ref(false)
  const previewing = ref(false)
  let bag: LabMapBag | undefined
  let listSeq = 0
  let previewSeq = 0

  function cancelPreview() {
    previewSeq++
    previewFailed.value = previewing.value = false
    resetPreview?.()
  }

  async function preview(row: Row) {
    const target = bag
    if (!target || row.id == null || row.id === '') return
    cancelPreview()
    const seq = previewSeq
    const current = () => seq === previewSeq && target === bag
    const id = String(row.id)
    const changed = selectedId.value !== id
    selectedId.value = id
    previewing.value = true
    try {
      await paint(row, target, current, changed)
    } catch {
      if (current()) previewFailed.value = true
    } finally {
      if (current()) previewing.value = false
    }
  }

  async function load() {
    if (!bag) return
    const seq = ++listSeq
    cancelPreview()
    loading.value = true
    listFailed.value = false
    const name = keyword.value.trim()
    searching.value = Boolean(name)
    try {
      const page = await fetchPage({ pageNum: pageNum.value, pageSize, name: name || undefined })
      if (seq !== listSeq) return
      rows.value = Array.isArray(page?.records)
        ? page.records.filter((row) => row?.id != null && row.id !== '')
        : []
      total.value = Number(page?.totalRow ?? page?.total ?? rows.value.length)
      const next = rows.value.find((row) => String(row.id) === selectedId.value) ?? rows.value[0]
      if (next) void preview(next)
      else {
        cancelPreview()
        selectedId.value = ''
        bag.overlays.clear()
      }
    } catch {
      if (seq !== listSeq) return
      cancelPreview()
      listFailed.value = true
      rows.value = []
      total.value = 0
      bag.overlays.clear()
    } finally {
      if (seq === listSeq) loading.value = false
    }
  }

  function retry() {
    const row = rows.value.find((item) => String(item.id) === selectedId.value)
    if (previewFailed.value && row) return preview(row)
    return load()
  }
  function onPage(page: number) {
    pageNum.value = page
    void load()
  }
  const map = useLabMap(
    (created) => {
      bag = created
      void load()
    },
    () => {
      ++listSeq
      cancelPreview()
      bag = undefined
      loading.value = true
    }
  )

  return {
    ...map,
    getMap: () => bag,
    rows,
    total,
    pageNum,
    pageSize,
    keyword,
    searching,
    selectedId,
    loading: computed(() => !map.mapError.value && (map.mapLoading.value || loading.value)),
    listFailed,
    previewFailed,
    previewing,
    load,
    preview,
    retry,
    onPage,
    onSearch: () => onPage(1)
  }
}
