import { computed, getCurrentScope, onScopeDispose, reactive, ref, watch, type Ref } from 'vue'
import { assetNeedsPoll } from '../kbUploadFile'
import type { KbAssetResult } from '../kbVectorNotice'

export interface KbAssetItem {
  id: string | number
  fileName?: string
  vectorStatus?: string
  progress?: number
  failReason?: string
}

export type KbAssetStatusFilter = 'all' | 'indexing' | 'ready' | 'failed'

export function classifyAssetStatus(vectorStatus?: string): Exclude<KbAssetStatusFilter, 'all'> {
  switch (vectorStatus?.trim().toLowerCase()) {
    case 'failed':
    case 'error':
      return 'failed'
    case 'success':
    case 'keyword':
    case 'ready':
      return 'ready'
    default:
      return 'indexing'
  }
}

export function computeAssetStatusCounts(list: KbAssetItem[]) {
  const counts = { all: list.length, indexing: 0, ready: 0, failed: 0 }
  for (const asset of list) counts[classifyAssetStatus(asset.vectorStatus)]++
  return counts
}

export function filterAssetsByStatus(list: KbAssetItem[], filter: KbAssetStatusFilter) {
  return filter === 'all'
    ? list
    : list.filter((asset) => classifyAssetStatus(asset.vectorStatus) === filter)
}

export interface RetryProgress {
  total: number
  completed: number
  failed: number
  checkedAt: string
}

export interface RetryRecord {
  attempts: number
  checkedAt: string
  result: 'accepted' | 'failed'
}

interface RetryOptions {
  resegment: (id: KbAssetItem['id']) => Promise<KbAssetResult | undefined | null>
  refresh: () => Promise<unknown>
  notify?: (result: KbAssetResult | undefined | null) => void
}

export function useKbAssetOps({ resegment, refresh, notify }: RetryOptions) {
  const retryingIds = reactive(new Set<KbAssetItem['id']>())
  const retryHistory = reactive(new Map<KbAssetItem['id'], RetryRecord>())
  const batchRetryProgress = reactive<RetryProgress>({
    total: 0,
    completed: 0,
    failed: 0,
    checkedAt: ''
  })
  const retrying = ref(false)

  let epoch = 0
  let disposed = false
  function resetRetries() {
    epoch++
    retryingIds.clear()
    retryHistory.clear()
    retrying.value = false
    Object.assign(batchRetryProgress, { total: 0, completed: 0, failed: 0, checkedAt: '' })
  }
  if (getCurrentScope())
    onScopeDispose(() => {
      disposed = true
      resetRetries()
    })

  async function run(rows: KbAssetItem[], batch: boolean) {
    if (disposed || retrying.value || !rows.length) return
    const current = epoch
    retrying.value = true
    Object.assign(batchRetryProgress, {
      total: rows.length,
      completed: 0,
      failed: 0,
      checkedAt: ''
    })
    try {
      // Serialize server jobs and continue after an individual document fails.
      for (const { id } of rows) {
        retryingIds.add(id)
        let failed = true
        try {
          const response = await resegment(id)
          failed = classifyAssetStatus(response?.vectorStatus ?? '') === 'failed'
          if (current === epoch && !batch) notify?.(response)
        } catch {
          // The request layer displays transport errors.
        }
        if (current !== epoch) return
        retryingIds.delete(id)
        retryHistory.set(id, {
          attempts: (retryHistory.get(id)?.attempts ?? 0) + 1,
          checkedAt: new Date().toISOString(),
          result: failed ? 'failed' : 'accepted'
        })
        batchRetryProgress.completed++
        if (failed) batchRetryProgress.failed++
      }
      batchRetryProgress.checkedAt = new Date().toISOString()
      await refresh()
    } finally {
      if (current === epoch) retrying.value = false
    }
  }

  return {
    retrying,
    retryingIds,
    retryHistory,
    batchRetryProgress,
    resetRetries,
    retryAsset: (row: KbAssetItem) => run([row], false),
    retryAllFailed: (list: KbAssetItem[]) => run(filterAssetsByStatus(list, 'failed'), true)
  }
}

export function useKbAssetList(fetchAssets: () => Promise<KbAssetItem[]>, retrying: Ref<boolean>) {
  const assetLoading = ref(false)
  const assetFailed = ref(false)
  const allAssets = ref<KbAssetItem[]>([])
  const assetPage = ref(1)
  const assetSize = ref(20)
  const assetFilter = ref<KbAssetStatusFilter>('all')
  const assetCounts = computed(() => computeAssetStatusCounts(allAssets.value))
  const filteredAssets = computed(() => filterAssetsByStatus(allAssets.value, assetFilter.value))
  const assetTotal = computed(() => filteredAssets.value.length)
  const assets = computed(() => {
    const start = (assetPage.value - 1) * assetSize.value
    return filteredAssets.value.slice(start, start + assetSize.value)
  })
  watch(assetFilter, () => {
    assetPage.value = 1
  })
  watch(assetTotal, (count) => {
    assetPage.value = Math.min(assetPage.value, Math.max(1, Math.ceil(count / assetSize.value)))
  })
  const assetPager = computed(() => ({
    current: assetPage.value,
    size: assetSize.value,
    total: assetTotal.value
  }))

  const polling = computed(
    () => !assetFailed.value && allAssets.value.some((asset) => assetNeedsPoll(asset.vectorStatus))
  )
  let timer: ReturnType<typeof setTimeout> | undefined
  let generation = 0
  let disposed = false

  function schedulePoll() {
    clearTimeout(timer)
    if (disposed || !polling.value) return
    timer = setTimeout(() => {
      if (retrying.value) schedulePoll()
      else void loadAssets(true)
    }, 2500)
  }

  async function loadAssets(quiet = false): Promise<void> {
    if (disposed) return
    clearTimeout(timer)
    const request = ++generation
    if (!quiet) assetLoading.value = true
    try {
      const items = await fetchAssets()
      if (disposed || request !== generation) return
      allAssets.value = items
      assetFailed.value = false
    } catch {
      // Pause the timer after an error. A manual retry resumes pending jobs.
      if (!disposed && request === generation) assetFailed.value = true
    } finally {
      if (!disposed && request === generation) {
        assetLoading.value = false
        schedulePoll()
      }
    }
  }

  function resetAssets() {
    generation++
    clearTimeout(timer)
    assetLoading.value = false
    assetFailed.value = false
    allAssets.value = []
    assetPage.value = 1
    assetFilter.value = 'all'
  }
  onScopeDispose(() => {
    disposed = true
    resetAssets()
  })
  return {
    resetAssets,
    assetFailed,
    assetFilter,
    assetCounts,
    assetLoading,
    allAssets,
    assets,
    assetPager,
    assetPage,
    assetSize,
    polling,
    loadAssets
  }
}
