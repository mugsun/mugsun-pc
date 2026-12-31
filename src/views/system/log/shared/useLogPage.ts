import { computed, watch, onBeforeUnmount, onDeactivated, ref, shallowRef } from 'vue'
import { useI18n } from 'vue-i18n'
import './logRange.scss'

type LogId = string | number
type LogRow = { id?: LogId }

export function rangeQuery({ timeRange, ...other }: Record<string, unknown>) {
  return Array.isArray(timeRange) && timeRange.length === 2 && timeRange.every(Boolean)
    ? { ...other, beginTime: timeRange[0], endTime: timeRange[1] }
    : other
}

export function readLogRange(params: Record<string, unknown>) {
  const { beginTime, endTime } = params
  return typeof beginTime === 'string' && typeof endTime === 'string' && beginTime && endTime
    ? [beginTime, endTime]
    : undefined
}

// 采用 useCrud 的列持久化与快捷键注册，筛选参数只同步本页声明的字段。
export function logListOptions(persistKey: string, fields: string[], shortcuts = true) {
  return { persistKey, shortcuts, urlSync: { keys: [...fields, 'beginTime', 'endTime'] } }
}

export function bindLogFilters(
  params: Record<string, unknown>,
  keys: string[],
  sync: (params: Record<string, unknown>) => void
) {
  // 翻页或刷新时不覆盖尚未提交的输入。
  watch(
    [...keys, 'beginTime', 'endTime'].map((key) => () => params[key]),
    () => sync(params),
    { immediate: true }
  )
}

export function useLogPage<T extends LogRow>(load?: (id: LogId) => Promise<T>) {
  const { t } = useI18n()
  const timeItem = computed(() => ({
    key: 'timeRange',
    label: t('pages.system.log.searchTimeRange'),
    type: 'datetimerange' as const,
    span: 10,
    props: {
      type: 'datetimerange' as const,
      valueFormat: 'YYYY-MM-DD HH:mm:ss',
      popperClass: 'log-range-popper',
      startPlaceholder: t('pages.system.log.startTime'),
      endPlaceholder: t('pages.system.log.endTime'),
      clearable: true,
      shortcuts: [15, 60, 1440, 10080].map((minutes, i) => ({
        text: t('pages.system.logShared.' + ['last15m', 'lastHour', 'lastDay', 'lastWeek'][i]),
        value: () => {
          const now = Date.now()
          return [new Date(now - minutes * 60000), new Date(now)]
        }
      }))
    }
  }))

  const detail = shallowRef<T>()
  const detailLoading = ref(false)
  const detailFailed = ref(false)
  const selected = shallowRef<T>()
  let targetId: LogId | undefined
  let generation = 0
  const closeDetail = () => {
    generation++
    selected.value = undefined
    targetId = undefined
    detail.value = undefined
    detailLoading.value = false
    detailFailed.value = false
  }
  // 显式关闭时同步作废，避免等到弹窗离场动画结束才清掉新打开的对象。
  const detailVisible = computed({
    get: () => !!selected.value,
    set: (visible) => {
      if (!visible) closeDetail()
    }
  })
  async function openDetail(row: T) {
    const id = row.id
    const mine = ++generation
    selected.value = row
    targetId = id
    detail.value = undefined
    detailFailed.value = false
    detailLoading.value = !!load
    const owns = () => mine === generation && targetId === id
    try {
      if (load && id == null) {
        detailFailed.value = true
        return
      }
      const result = load && id != null ? await load(id) : row
      if (!owns()) return
      if (!result || (result.id != null && String(result.id) !== String(id))) {
        detailFailed.value = true
        return
      }
      detail.value = result
    } catch {
      if (owns()) detailFailed.value = true
    } finally {
      if (owns()) detailLoading.value = false
    }
  }
  const retryDetail = () => {
    if (selected.value) return openDetail({ ...selected.value, id: targetId })
  }
  onDeactivated(closeDetail)
  onBeforeUnmount(closeDetail)
  return {
    timeItem,
    detail,
    detailVisible,
    detailLoading,
    detailFailed,
    openDetail,
    closeDetail,
    retryDetail
  }
}
