import type { WorkspaceMap } from './useWorkspaceMap'
import { useI18n } from 'vue-i18n'
import { computed, nextTick, ref, watch } from 'vue'
import { ElMessage } from 'element-plus'
import { fetchGisSearch, type GisPoi } from '../../../api'
import { DEFAULT_SCENE } from '@/gis/types'

export function useMapSearch(workspace: WorkspaceMap) {
  const { t } = useI18n()

  const { runtime, baseProvider, viewMode, placeText } = workspace
  const searchText = ref('')
  const searchRef = ref<{ blur?: () => void } | null>(null)
  /** xyz 自定义瓦片没有地名检索源（后端对 xyz 直接拒绝）：搜索框置灰说明原因，不让人对着死输入框打字 */
  const searchAvailable = computed(() => baseProvider.value !== 'xyz')
  const gotoOpen = ref(false)
  const gotoText = ref('116.397428, 39.90923')

  const flyTo = (lon: number, lat: number, zoom = 15): void => {
    if (runtime.olMap && runtime.olApi) {
      runtime.olApi.setOlView(
        runtime.olMap,
        { center: [lon, lat], zoom, rotation: 0 },
        baseProvider.value
      )
    }
    if (viewMode.value === '3d' && runtime.cesiumMod && runtime.cesiumViewer && runtime.cesiumApi) {
      runtime.cesiumApi.flyCesiumTo(
        runtime.cesiumMod,
        runtime.cesiumViewer,
        { lon, lat, height: Math.max(1200, 40000000 / Math.pow(2, zoom)), heading: 0, pitch: -45 },
        baseProvider.value
      )
    }
  }

  const parseLonLatText = (raw: string): [number, number] | undefined => {
    const parts = raw
      .trim()
      .split(/[,，\s]+/)
      .filter(Boolean)
    if (parts.length < 2) {
      return undefined
    }
    const a = Number(parts[0])
    const b = Number(parts[1])
    if (!Number.isFinite(a) || !Number.isFinite(b)) {
      return undefined
    }
    if (Math.abs(a) <= 180 && Math.abs(b) <= 90) {
      return [a, b]
    }
    if (Math.abs(a) <= 90 && Math.abs(b) <= 180) {
      return [b, a]
    }
    return undefined
  }
  type GisPoiSuggest = GisPoi & { value: string }

  let searchSeq = 0
  let providerRevision = 0
  watch(
    baseProvider,
    () => {
      providerRevision++
    },
    { flush: 'sync' }
  )
  const queryPoi = async (q: string): Promise<GisPoiSuggest[] | void> => {
    const seq = ++searchSeq
    const generation = runtime.loadGeneration
    const revision = providerRevision
    const current = () =>
      seq === searchSeq &&
      generation === runtime.loadGeneration &&
      runtime.workspaceActive &&
      revision === providerRevision
    // 有后继查询时由它结束 loading；仅切换供应商时仍须交给自动补全一个数组。
    const staleResult = () => (seq === searchSeq ? [] : undefined)
    const keyword = q.trim()
    if (keyword.length < 2 || !searchAvailable.value) {
      return []
    }
    try {
      const center =
        runtime.olMap && runtime.olApi
          ? runtime.olApi.readOlView(runtime.olMap, baseProvider.value).center
          : DEFAULT_SCENE.view2d.center
      const list = await fetchGisSearch({
        q: keyword,
        lon: center[0],
        lat: center[1],
        provider: baseProvider.value
      })
      if (!current()) return staleResult()
      return (list ?? []).map((item) => ({
        ...item,
        value: item.name
      }))
    } catch (e) {
      if (!current()) return staleResult()
      // 搜索失败要让用户看见（后端文案优先），不能静默空结果让人以为没这个地方；grouping 防逐字输入刷屏
      ElMessage.error({
        message: e instanceof Error && e.message ? e.message : t('pages.gis.searchFailed'),
        duration: 5000,
        grouping: true
      })
      return []
    }
  }

  const onPoiSelect = (item: Record<string, unknown>): void => {
    const name = String(item.name ?? '')
    const lon = Number(item.lon)
    const lat = Number(item.lat)
    if (!name || !Number.isFinite(lon) || !Number.isFinite(lat)) {
      return
    }
    searchSeq++
    searchText.value = name
    flyTo(lon, lat, 16)
    runtime.sketch?.addWgs84Point([lon, lat], baseProvider.value, name, String(item.address ?? ''))
    placeText.value = [name, item.address].filter(Boolean).join(' · ')
    ElMessage.success(t('pages.gis.located'))
    // 选中后收起建议浮层，避免挡住地图点击（逆地理 / 标绘）
    void nextTick(() => searchRef.value?.blur?.())
  }

  const applyGoto = (): void => {
    const lonlat = parseLonLatText(gotoText.value)
    if (!lonlat) {
      ElMessage.warning(t('pages.gis.gotoInvalid'))
      return
    }
    flyTo(lonlat[0], lonlat[1], 15)
    runtime.sketch?.addWgs84Point(
      lonlat,
      baseProvider.value,
      t('pages.gis.gotoPoint'),
      `${lonlat[0]}, ${lonlat[1]}`
    )
    gotoOpen.value = false
  }

  let locateSeq = 0
  const locateMe = (): void => {
    if (!navigator.geolocation) {
      ElMessage.warning(t('pages.gis.locateDenied'))
      return
    }
    const generation = runtime.loadGeneration
    const seq = ++locateSeq
    const current = () =>
      seq === locateSeq && runtime.workspaceActive && generation === runtime.loadGeneration
    navigator.geolocation.getCurrentPosition(
      (pos) => {
        if (!current()) return
        const center: [number, number] = [pos.coords.longitude, pos.coords.latitude]
        if (runtime.olMap && runtime.olApi) {
          runtime.olApi.setOlView(
            runtime.olMap,
            { center, zoom: 15, rotation: 0 },
            baseProvider.value
          )
        }
        if (
          viewMode.value === '3d' &&
          runtime.cesiumMod &&
          runtime.cesiumViewer &&
          runtime.cesiumApi
        ) {
          runtime.cesiumApi.flyCesiumTo(
            runtime.cesiumMod,
            runtime.cesiumViewer,
            { lon: center[0], lat: center[1], height: 2500, heading: 0, pitch: -45 },
            baseProvider.value
          )
        }
      },
      () => {
        if (current()) ElMessage.warning(t('pages.gis.locateDenied'))
      },
      { enableHighAccuracy: true, timeout: 8000 }
    )
  }

  return {
    searchText,
    searchAvailable,
    searchRef,
    queryPoi,
    onPoiSelect,
    gotoOpen,
    gotoText,
    applyGoto,
    locateMe
  }
}
