import { onActivated, onDeactivated, onScopeDispose, ref, watch } from 'vue'
import { useI18n } from 'vue-i18n'
import { ElMessageBox, ElMessage } from 'element-plus'
import {
  fetchCloudInstanceLoggers,
  updateCloudInstanceLogger,
  type CloudLoggerItem,
  type CloudLoggersResponse
} from '@/api/cloud'

type Instance = { serviceId: string; instanceId: string }
interface LoggerWrites {
  applied: number
  pending: Map<number, Promise<unknown>>
  timer?: ReturnType<typeof setTimeout>
}
export const INHERIT_SENTINEL = '__INHERIT__'
const matches = (target: Instance, data: Instance) =>
  data?.serviceId === target.serviceId && data.instanceId === target.instanceId

export function useInstanceLoggers(isStale: () => boolean = () => false) {
  const { t } = useI18n()
  const drawerVisible = ref(false)
  const activeInstance = ref<Instance | null>(null)
  const loggerPrefix = ref('')
  const loggersLoading = ref(false)
  const loggerError = ref('')
  const loggerMeta = ref<CloudLoggersResponse | null>(null)
  const loggers = ref<CloudLoggerItem[]>([])
  const loggerPage = ref(1)
  const draftLevels = ref<Record<string, string>>(Object.create(null))
  const applyingLogger = ref('')
  const restoreMinutes = ref(0)
  let generation = 0
  let disposed = false
  let active = true
  // 抽屉重查只重置展示状态。同一个日志器的写入和恢复计划跨代次保留。
  let writeSeq = 0
  const writes = new Map<string, LoggerWrites>()

  function reset() {
    generation++
    loggerError.value = ''
    loggers.value = []
    loggerMeta.value = null
    draftLevels.value = Object.create(null)
    loggerPage.value = 1
    applyingLogger.value = ''
    loggersLoading.value = false
  }
  watch([drawerVisible, activeInstance, loggerPrefix], reset, { flush: 'sync' })
  onDeactivated(() => {
    active = false
    drawerVisible.value = false
  })
  onActivated(() => {
    active = true
  })
  onScopeDispose(() => {
    disposed = true
    drawerVisible.value = false
    reset()
    writes.forEach((state) => clearTimeout(state.timer))
    writes.clear()
  })

  async function open(row: Instance) {
    if (disposed || !active) return
    activeInstance.value = Object.freeze({ serviceId: row.serviceId, instanceId: row.instanceId })
    loggerPrefix.value = ''
    restoreMinutes.value = 0
    drawerVisible.value = true
    await loadLoggers()
  }

  async function loadLoggers() {
    const target = activeInstance.value
    if (!active || !target || !drawerVisible.value || disposed) return
    const prefix = loggerPrefix.value
    reset()
    const seq = generation
    loggersLoading.value = true
    try {
      const res = await fetchCloudInstanceLoggers(target.serviceId, target.instanceId, prefix)
      if (seq !== generation || activeInstance.value !== target || prefix !== loggerPrefix.value)
        return
      if (!matches(target, res)) {
        loggerError.value = t('reliability.instanceChanged')
        return
      }
      if (!Array.isArray(res.loggers) || res.loggers.some((row) => !row?.name)) {
        loggerError.value = t('pages.cloud.overview.loggerLoadFailed')
        return
      }
      loggerMeta.value = res
      loggers.value = res.loggers
      for (const row of loggers.value)
        draftLevels.value[row.name] = row.configuredLevel || INHERIT_SENTINEL
    } catch (error) {
      if (seq === generation)
        loggerError.value =
          error instanceof Error && error.message
            ? error.message
            : t('pages.cloud.overview.loggerLoadFailed')
    } finally {
      if (seq === generation) loggersLoading.value = false
    }
  }

  function changed(row: CloudLoggerItem) {
    const draft = draftLevels.value[row.name]
    return (
      !!draft && loggers.value.includes(row) && draft !== (row.configuredLevel || INHERIT_SENTINEL)
    )
  }

  function releaseIdle(key: string, state: LoggerWrites) {
    if (!state.pending.size && state.timer == null) writes.delete(key)
  }

  // 后端没有定时恢复字段。仅在当前页面存活且配置仍为本次设置值时尝试恢复。
  function scheduleRestore(
    key: string,
    state: LoggerWrites,
    target: Instance,
    row: CloudLoggerItem,
    level: string | null,
    minutes: number
  ) {
    clearTimeout(state.timer)
    state.timer = undefined
    if (!minutes) return
    const { serviceId, instanceId } = target
    const version = state.applied
    const ownsPlan = () => !disposed && state.applied === version
    const newerWrites = () =>
      [...state.pending].filter(([id]) => id > version).map(([, request]) => request)
    state.timer = setTimeout(async () => {
      try {
        // 同键新写入成功才取代计划。等待期间失败则重新核对服务器现值。
        let result: CloudLoggersResponse
        while (true) {
          const pending = newerWrites()
          if (pending.length) {
            await Promise.allSettled(pending)
            if (!ownsPlan()) return
            continue
          }
          result = await fetchCloudInstanceLoggers(serviceId, instanceId, row.name)
          if (!ownsPlan()) return
          if (!newerWrites().length) break
        }
        const current = result.loggers.find((item) => item.name === row.name)
        if (!matches(target, result) || !current || current.configuredLevel !== level) {
          ElMessage.warning(t('reliability.restoreSkipped', { name: row.name }))
          return
        }
        const restored = await updateCloudInstanceLogger(serviceId, instanceId, {
          loggerName: row.name,
          configuredLevel: row.configuredLevel
        })
        if (!ownsPlan()) return
        if (!restored.applied || !matches(target, restored) || restored.loggerName !== row.name)
          throw new Error()
        if (
          activeInstance.value &&
          matches(target, activeInstance.value) &&
          drawerVisible.value &&
          !applyingLogger.value
        ) {
          const visibleRow = loggers.value.find((item) => item.name === row.name)
          if (visibleRow && !changed(visibleRow)) await loadLoggers()
        }
      } catch {
        if (ownsPlan()) ElMessage.error(t('reliability.restoreFailed', { name: row.name }))
      } finally {
        if (ownsPlan()) {
          state.timer = undefined
          releaseIdle(key, state)
        }
      }
    }, minutes * 60_000)
  }

  async function writeLevel(
    target: Instance,
    row: CloudLoggerItem,
    configuredLevel: string | null,
    minutes: number
  ) {
    const key = JSON.stringify([target.serviceId, target.instanceId, row.name])
    const state = writes.get(key) ?? { applied: 0, pending: new Map<number, Promise<unknown>>() }
    const version = ++writeSeq
    const request = updateCloudInstanceLogger(target.serviceId, target.instanceId, {
      loggerName: row.name,
      configuredLevel
    })
    writes.set(key, state)
    state.pending.set(version, request)
    try {
      const res = await request
      if (disposed || version < state.applied) return false
      if (!res.applied || !matches(target, res) || res.loggerName !== row.name) return false
      state.applied = version
      scheduleRestore(key, state, target, row, configuredLevel, minutes)
      return true
    } finally {
      state.pending.delete(version)
      releaseIdle(key, state)
    }
  }

  async function applyLoggerLevel(row: CloudLoggerItem) {
    const target = activeInstance.value
    if (
      !active ||
      disposed ||
      isStale() ||
      !target ||
      !drawerVisible.value ||
      !changed(row) ||
      applyingLogger.value
    )
      return
    const seq = generation
    const selected = draftLevels.value[row.name]
    const configuredLevel = selected === INHERIT_SENTINEL ? null : selected
    const inherit = t('pages.cloud.overview.inheritDefault')
    const minutes = restoreMinutes.value
    applyingLogger.value = row.name
    try {
      const prompt =
        t('reliability.confirmLevel', {
          ...target,
          name: row.name,
          old: row.configuredLevel || inherit,
          level: configuredLevel || inherit
        }) + (minutes ? t('reliability.restoreHint', { minutes }) : '')
      const ok = await ElMessageBox.confirm(prompt, t('pages.cloud.overview.drawerTitle'), {
        type: 'warning'
      }).then(
        () => true,
        () => false
      )
      if (!ok || isStale() || seq !== generation || draftLevels.value[row.name] !== selected) return
      if (!(await writeLevel(target, { ...row }, configuredLevel, minutes))) {
        if (seq === generation) loggerError.value = t('pages.cloud.overview.loggerApplyFailed')
        return
      }
      if (seq !== generation) return
      ElMessage.success(
        configuredLevel
          ? t('pages.cloud.overview.loggerApplied', { name: row.name, level: configuredLevel })
          : t('pages.cloud.overview.loggerInherited', { name: row.name })
      )
      await loadLoggers()
    } catch (error) {
      if (seq === generation)
        loggerError.value =
          error instanceof Error && error.message
            ? error.message
            : t('pages.cloud.overview.loggerApplyFailed')
    } finally {
      if (seq === generation) applyingLogger.value = ''
    }
  }
  return {
    drawerVisible,
    activeInstance,
    loggerPrefix,
    loggersLoading,
    loggerError,
    loggerMeta,
    loggers,
    loggerPage,
    draftLevels,
    applyingLogger,
    restoreMinutes,
    open,
    changed,
    loadLoggers,
    applyLoggerLevel
  }
}
