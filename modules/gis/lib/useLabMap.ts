import { nextTick, ref, shallowRef } from 'vue'
import { fetchGisStatus, type GisStatus } from '../api'
import { rememberedOrFirst } from './preferProvider'
import { bootLabMap, type LabMapBag } from './labBoot'
import { createMapLifetime, useActiveMap } from './mapLifetime'

/** 每次显示独占一份地图和请求代次。重试、缓存和卸载都先关闭旧生命周期。 */
export function useLabMap(ready: (bag: LabMapBag, status: GisStatus) => void, detach: () => void) {
  const mapHost = ref<HTMLElement>()
  const mapStatus = shallowRef<GisStatus>()
  const mapError = shallowRef<unknown>()
  const mapLoading = ref(true)
  let lifetime: ReturnType<typeof createMapLifetime> | undefined
  let active = false

  function release() {
    const previous = lifetime
    lifetime = undefined
    previous?.dispose()
  }

  async function retryMap() {
    if (!active) return
    release()
    const visit = createMapLifetime()
    lifetime = visit
    mapLoading.value = true
    mapError.value = undefined
    try {
      const status = await fetchGisStatus({ silent: true })
      if (!visit.alive()) return
      mapStatus.value = status
      await nextTick()
      if (!visit.alive() || !mapHost.value) return
      const provider = rememberedOrFirst(status.providers)
      const bag = await visit.acquire(bootLabMap(mapHost.value, provider))
      if (!bag || !visit.alive()) return
      visit.own(detach)
      ready(bag, status)
    } catch (error) {
      if (!visit.alive()) return
      mapError.value = error ?? new Error('Map initialization failed')
      visit.dispose()
    } finally {
      if (lifetime === visit) mapLoading.value = false
    }
  }

  useActiveMap(
    () => {
      active = true
      return retryMap()
    },
    () => {
      active = false
      release()
    }
  )
  return { mapHost, mapStatus, mapLoading, mapError, retryMap }
}
