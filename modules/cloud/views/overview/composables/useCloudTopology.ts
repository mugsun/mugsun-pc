import { computed, type Ref } from 'vue'
import type { CloudOverview, CloudServiceInstance } from '@/api/cloud'

const CORE_SERVICE_ORDER = [
  'mugsun-gateway',
  'mugsun-auth',
  'mugsun-system',
  'mugsun-flow',
  'mugsun-resource',
  'mugsun-log'
]
const CORE_SERVICE_IDS = new Set(CORE_SERVICE_ORDER)
const SELF_MONITOR_SERVICES = new Set(['mugsun-admin'])

export interface InstanceRow extends CloudServiceInstance {
  rowKey: string
}
export function isCoreService(serviceId: string): boolean {
  return CORE_SERVICE_IDS.has(serviceId)
}

export function canManageLoggers(row: InstanceRow): boolean {
  return !SELF_MONITOR_SERVICES.has(row.serviceId)
}

export function useCloudTopology(overview: Ref<CloudOverview | null>) {
  const allInstances = computed<InstanceRow[]>(() => {
    if (!overview.value?.services) return []
    const rows: InstanceRow[] = []
    for (const svc of overview.value.services) {
      for (const inst of svc.instances || []) {
        rows.push({
          ...inst,
          rowKey: `${inst.serviceId}::${inst.instanceId}`
        })
      }
    }
    return rows.sort((a, b) => {
      const aCore = CORE_SERVICE_ORDER.indexOf(a.serviceId)
      const bCore = CORE_SERVICE_ORDER.indexOf(b.serviceId)
      if (aCore !== -1 && bCore !== -1) {
        return aCore !== bCore ? aCore - bCore : a.instanceId.localeCompare(b.instanceId)
      }
      if (aCore !== -1) return -1
      if (bCore !== -1) return 1
      const svcCmp = a.serviceId.localeCompare(b.serviceId)
      return svcCmp !== 0 ? svcCmp : a.instanceId.localeCompare(b.instanceId)
    })
  })
  const topologyCounts = computed(() => {
    let core = 0
    let optional = 0
    for (const svc of overview.value?.services || []) {
      if (isCoreService(svc.serviceId)) core++
      else optional++
    }
    return { core, optional }
  })

  return { allInstances, topologyCounts }
}
