import { ref, reactive, onScopeDispose, watch, type Ref } from 'vue'
import { useI18n } from 'vue-i18n'
import { ElMessage, ElMessageBox } from 'element-plus'
import {
  fetchAiKnowledgeDetail,
  fetchKbAssetPage,
  fetchKbVectorStats,
  fetchKbVectorStart,
  fetchKbVectorRebuild,
  fetchRemoveKbAsset,
  fetchResegmentKbAsset
} from '../../../api'
import { useLatestRequest } from '../../datasource/useLatestRequest'
import {
  classifyAssetStatus,
  useKbAssetList,
  useKbAssetOps,
  type KbAssetItem
} from './useKbAssetOps'
import { useKbSegments } from './useKbSegments'
import type { KbAssetResult, KbVectorizeResult } from '../kbVectorNotice'

interface Knowledge {
  id?: string | number
  name?: string
  description?: string
  status?: number
  retrievalMode?: string
  topK?: number
  minScore?: number
}

type Action = 'start' | 'rebuild'
export function useKbWorkspace(
  kbId: Ref<string>,
  segLoading: Ref<boolean>,
  onReseg: (r: KbAssetResult | undefined | null) => void,
  onVector: (act: Action, r: KbVectorizeResult) => void
) {
  const { t } = useI18n()
  const detail = useLatestRequest()
  const vector = useLatestRequest()
  const kb = ref<Knowledge | null>(null)
  const notFound = ref(false)
  const tab = ref('asset')
  const seg = useKbSegments(kbId, tab, segLoading)
  const ops = useKbAssetOps({
    resegment: (id) => fetchResegmentKbAsset(id),
    notify: onReseg,
    refresh
  })
  const list = useKbAssetList(fetchAssets, ops.retrying)
  const vecActing = ref<Action | ''>('')
  const emptyStats = { total: 0, success: 0, pending: 0, failed: 0 }
  const vecStats = reactive({ ...emptyStats })
  let epoch = 0
  function capture() {
    const started = epoch
    return () => detail.active() && started === epoch
  }
  function reset() {
    epoch++
    detail.invalidate()
    vector.invalidate()
    kb.value = null
    notFound.value = false
    tab.value = 'asset'
    ops.resetRetries()
    list.resetAssets()
    seg.resetSegments()
    Object.assign(vecStats, emptyStats)
    vecActing.value = ''
  }
  watch(kbId, reset, { flush: 'sync' })
  onScopeDispose(() => {
    epoch++
  })

  function loadKb() {
    return detail.load(
      () => fetchAiKnowledgeDetail(kbId.value, { showErrorMessage: false }),
      (value) => {
        if (value?.id == null) {
          reset()
          notFound.value = true
          return
        }
        kb.value = value
        notFound.value = false
      }
    )
  }
  async function fetchAssets(): Promise<KbAssetItem[]> {
    const res = await fetchKbAssetPage({ knowledgeId: kbId.value })
    const list = Array.isArray(res) ? res : (res?.records ?? [])
    return list.flatMap((asset) => (asset.id == null ? [] : [{ ...asset, id: asset.id }]))
  }

  function loadVecStats() {
    return vector.load(
      () => fetchKbVectorStats(kbId.value),
      (s) => {
        Object.assign(vecStats, {
          total: s?.total ?? 0,
          success: s?.success ?? 0,
          pending: s?.pending ?? 0,
          failed: s?.failed ?? 0
        })
      }
    )
  }

  async function refresh() {
    await Promise.all([list.loadAssets(), seg.loadSegs(), loadVecStats(), loadKb()])
  }

  async function reseg(row: KbAssetItem) {
    if (ops.retrying.value) return
    const current = capture()
    if (classifyAssetStatus(row.vectorStatus) !== 'failed') {
      try {
        await ElMessageBox.confirm(
          t('aiKbDetail.resegConfirm', { name: row.fileName }),
          t('aiKbDetail.reseg')
        )
      } catch {
        return
      }
    }
    if (current()) await ops.retryAsset(row)
  }

  async function rmAsset(row: KbAssetItem) {
    const current = capture()
    try {
      await ElMessageBox.confirm(
        t('aiKbDetail.removeConfirm', { name: row.fileName }),
        t('aiKbDetail.confirmTitle')
      )
      if (!current() || ops.retrying.value) return
      await fetchRemoveKbAsset(row.id)
      if (!current()) return
      if (seg.segAssetId.value === String(row.id)) seg.resetSegments()
      await refresh()
    } catch {
      // Keep the current list on cancellation or a rejected request.
    }
  }

  async function vec(act: Action) {
    if (vecActing.value || vector.loading.value) return
    const current = capture()
    vecActing.value = act
    try {
      if (act === 'rebuild') {
        try {
          await ElMessageBox.confirm(t('aiKbDetail.rebuildConfirm'), t('aiKbDetail.vecRebuild'))
        } catch {
          return
        }
      }
      if (!current()) return
      const fn = act === 'start' ? fetchKbVectorStart : fetchKbVectorRebuild
      const result = await fn({ knowledgeId: kbId.value })
      if (!current()) return
      onVector(act, result)
      await refresh()
    } catch (e) {
      if (current())
        ElMessage.error(e instanceof Error && e.message ? e.message : t('aiKbDetail.vecFailed'))
    } finally {
      if (current()) vecActing.value = ''
    }
  }
  return {
    ...seg,
    ...ops,
    ...list,
    tab,
    kb,
    notFound,
    detailFailed: detail.failed,
    detailLoading: detail.loading,
    vecLoading: vector.loading,
    vecFailed: vector.failed,
    vecStats,
    vecActing,
    loadKb,
    loadVecStats,
    vec,
    reset,
    capture,
    refresh,
    reseg,
    rmAsset
  }
}
