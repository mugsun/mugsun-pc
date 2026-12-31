import type { WorkspaceMap } from './useWorkspaceMap'
import { useI18n } from 'vue-i18n'
import { computed, ref, watch } from 'vue'
import {
  fetchGisSpatialBbox,
  fetchGisSpatialRadius,
  fetchGisSpatialNearest,
  fetchGisAnalyze,
  type GisSpatialResult
} from '../../../api'
import { collectionToSketch, type OlOverlayHandle } from '@/gis/olOverlay'
import { skippedCount } from '@/gis/skippedHint'
import type { useWorkspaceLayers } from './useWorkspaceLayers'

export function useSpatialQuery(
  workspace: WorkspaceMap,
  layers: Pick<ReturnType<typeof useWorkspaceLayers>, 'catalogLayers' | 'syncOverlayRows'>
) {
  const { t } = useI18n()

  const { runtime, palette, baseProvider, selectedFeat } = workspace
  const { catalogLayers, syncOverlayRows } = layers
  const queryLayerId = ref<string>('')
  const queryMeters = ref(2000)
  const queryBusy = ref(false)
  const queryHint = ref('')
  const querySkipped = ref(0)
  const QUERY_OVERLAY_ID = 'ov-spatial-query'
  const beginQuery = workspace.createOverlayRequest()
  const beginBuffer = workspace.createOverlayRequest()

  watch(
    [() => runtime.loadGeneration, () => runtime.overlays],
    () => {
      queryBusy.value = false
      queryHint.value = ''
      querySkipped.value = 0
    },
    { flush: 'sync' }
  )

  /** 只有矢量 / 热力图层有几何可查，栅格与三维切片没有 */
  const queryableLayers = computed(() =>
    (Array.isArray(catalogLayers.value) ? catalogLayers.value : []).filter(
      (row) => row.kind === 'vector' || row.kind === 'heatmap'
    )
  )

  // 目录到位后默认选要素最多的那层：多数情况就是用户想查的，省掉一次必然的下拉操作
  watch(queryableLayers, (rows) => {
    if (queryLayerId.value || !rows.length) {
      return
    }
    const biggest = rows.reduce((a, b) => ((b.featureCount ?? 0) > (a.featureCount ?? 0) ? b : a))
    queryLayerId.value = String(biggest.id)
  })

  /** 把命中要素画成一个临时叠加层，再查一次就整层替换 */

  const showQueryResult = (target: OlOverlayHandle, result: GisSpatialResult): void => {
    const feats = collectionToSketch(result)
    target.set(QUERY_OVERLAY_ID, feats, baseProvider.value, {
      name: t('pages.gis.wsSideQuery'),
      kind: 'vector',
      visible: true,
      color: palette.value.query
    })
    syncOverlayRows()
    querySkipped.value = skippedCount(result)
    queryHint.value = feats.length
      ? `${t('pages.gis.wsQueryHitCount')} ${result.count} · ${t('pages.gis.wsQueryEngine')} ${result.engine}` +
        (result.truncated ? ` · ${t('pages.gis.wsQueryTruncated')}` : '')
      : t('pages.gis.wsQueryEmpty')
    if (feats.length) {
      target.fit(QUERY_OVERLAY_ID)
    }
  }

  /** 三个查询共用的前置检查与异常收口，避免各自重复 try/catch */
  const runQuery = async (fn: (layerId: string) => Promise<GisSpatialResult>): Promise<void> => {
    const request = beginQuery()
    if (!request) return
    if (!queryLayerId.value) {
      queryBusy.value = false
      querySkipped.value = 0
      queryHint.value = t('pages.gis.wsQueryNoLayer')
      return
    }
    queryBusy.value = true
    try {
      const result = await fn(queryLayerId.value)
      if (request.current()) showQueryResult(request.target, result)
    } catch (e) {
      if (!request.current()) return
      querySkipped.value = 0
      queryHint.value = e instanceof Error ? e.message : String(e)
    } finally {
      if (request.current()) queryBusy.value = false
    }
  }

  const runQueryBbox = (): Promise<void> =>
    runQuery(async (layerId) => {
      if (!runtime.olMap || !runtime.olApi) {
        throw new Error('map not ready')
      }
      const box = runtime.olApi.readOlExtentLonLat(runtime.olMap, baseProvider.value)
      return fetchGisSpatialBbox({ layerId, ...box })
    })

  const runQueryRadius = (): Promise<void> =>
    runQuery(async (layerId) => {
      const center = currentCenter()
      return fetchGisSpatialRadius({
        layerId,
        lon: center[0],
        lat: center[1],
        meters: queryMeters.value
      })
    })

  const runQueryNearest = (): Promise<void> =>
    runQuery(async (layerId) => {
      const center = currentCenter()
      return fetchGisSpatialNearest({ layerId, lon: center[0], lat: center[1], limit: 10 })
    })

  /** 半径与最近邻以当前地图中心为基准点，省掉一个额外的取点交互 */

  const currentCenter = (): [number, number] => {
    if (runtime.olMap && runtime.olApi) {
      return runtime.olApi.readOlView(runtime.olMap, baseProvider.value).center
    }
    return [116.397428, 39.90923]
  }

  const bufferSelected = async (): Promise<void> => {
    const feat = selectedFeat.value
    if (!feat) {
      return
    }
    const request = beginBuffer()
    if (!request) return
    const data = await fetchGisAnalyze({
      op: 'buffer',
      distance: 500,
      payload: { type: 'FeatureCollection', features: [feat] }
    }).catch(() => null)
    if (!data || !request.current()) return
    request.target.set('ov-buffer-tmp', collectionToSketch(data.collection), baseProvider.value, {
      name: t('pages.gis.opBuffer'),
      kind: 'vector',
      color: palette.value.buffer
    })
    request.target.fit('ov-buffer-tmp')
    syncOverlayRows()
  }

  return {
    queryLayerId,
    queryMeters,
    queryBusy,
    queryHint,
    querySkipped,
    queryableLayers,
    runQueryBbox,
    runQueryRadius,
    runQueryNearest,
    bufferSelected
  }
}
