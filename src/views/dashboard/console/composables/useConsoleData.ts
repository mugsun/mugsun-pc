import { computed, nextTick, provide, reactive, ref, shallowRef, watch } from 'vue'
import { useI18n } from 'vue-i18n'
import { fetchFlowMyTodo, fetchMyNoticePage, fetchTenantList } from '@/api/system-manage'
import {
  fetchWorkbenchOverview,
  type WorkbenchActivityDay,
  type ActivityDays,
  type WorkbenchChartItem,
  type WorkbenchRecentOp
} from '@/api/workbench'

import {
  buildRankedBars,
  formatCalendarDate,
  workbenchCount,
  workbenchRows,
  workbenchSummary
} from '../workbenchUtils'
import { calculateKpiDelta, isStale, overviewDeltas, type KpiDelta } from './consoleMetrics'
import {
  cardState,
  changelogRetryKey,
  FRESH_MS,
  loadCard,
  type CardState,
  type ChangelogRetry
} from './consoleCard'
import { useConsoleCharts } from './useConsoleCharts'
import { useConsoleShortcuts } from './useConsoleShortcuts'

interface Todo {
  taskId: string | number
  flowName?: string
  nodeName?: string
  businessId?: string | number
  createTime?: string
}

interface Notice {
  id: string | number
  title?: string
  isTop?: number
  releaseTime?: string
  createTime?: string
}

export function useConsoleData(canOpen: (path: string) => boolean) {
  const { t, locale } = useI18n()
  // ===== 概览与 Tier-2 聚合数据 =====
  const overview = reactive(workbenchSummary())

  const deltas = ref(overviewDeltas(overview))
  const activityDeltas = ref<Record<'login' | 'oper', KpiDelta | null>>({ login: null, oper: null })

  const userStatusRaw = ref<WorkbenchChartItem[]>([])
  const tenantRaw = ref<WorkbenchChartItem[]>([])
  const deptRaw = ref<WorkbenchChartItem[]>([])
  const hasTenantField = ref(false)
  const hasDeptField = ref(false)
  const selectedDays = ref<ActivityDays>(7)
  const activityDays = ref<ActivityDays>(7)
  const activityOptions = computed(() =>
    ([7, 14, 30] as const).map((days) => ({
      value: days,
      label: t('pages.dashboard.console.activityWindow', { days })
    }))
  )
  const activityData = ref<WorkbenchActivityDay[]>([])
  const recentOpsList = ref<WorkbenchRecentOp[]>([])

  const logUnavailable = computed(() => overview.logAvailable === false)
  const todayOperCount = computed(() => overview.todayOperCount)
  const todayLoginCount = computed(() => overview.todayLoginCount)

  const consoleCharts = useConsoleCharts(activityData, userStatusRaw, logUnavailable)
  const { activityEmpty, pieEmpty, renderTrend, renderPie } = consoleCharts
  // ===== 租户 / 部门分布（横向排名进度条 + 超管切换）=====
  const distMode = ref<'tenant' | 'dept'>('tenant')
  const canToggleDist = computed(() => hasTenantField.value && hasDeptField.value)

  const formatTenantLabel = (item: WorkbenchChartItem): WorkbenchChartItem => {
    const raw = String(item?.name ?? '').trim()
    if (raw === '000000' || (locale.value === 'en' && raw === '平台租户')) {
      return { ...item, name: t('pages.dashboard.console.platformTenant') }
    }
    return item
  }

  const activeRankedBars = computed(() => {
    if (distMode.value === 'tenant' && hasTenantField.value) {
      return buildRankedBars(tenantRaw.value.map(formatTenantLabel), 6)
    }
    return buildRankedBars(deptRaw.value, 6)
  })

  const distEmpty = computed(() => activeRankedBars.value.length === 0)
  const distCardTitle = computed(() => {
    return distMode.value === 'tenant' && hasTenantField.value
      ? t('pages.dashboard.console.tenantDistTitle')
      : t('pages.dashboard.console.deptUserChart')
  })

  // ===== 工作事务标签卡（待办 / 最近操作）=====
  const queueTab = ref<'todo' | 'ops'>('todo')
  const userTouchedQueueTab = ref(false)

  const todoList = ref<Todo[]>([])
  const noticeList = ref<Notice[]>([])
  const todoState = cardState()
  const noticeState = cardState()
  const overviewState = cardState()
  watch(
    () => overviewState.pending,
    (pending) => {
      if (!pending && overviewState.failed) selectedDays.value = activityDays.value
    }
  )
  const shortcutsState = cardState()
  const states = [todoState, noticeState, overviewState, shortcutsState]
  const initialLoading = (state: CardState) =>
    computed(() => state.lastSuccess === null && !state.failed)
  const todoLoading = initialLoading(todoState)
  const noticeLoading = initialLoading(noticeState)
  const overviewLoading = initialLoading(overviewState)
  const shortcutsLoading = initialLoading(shortcutsState)
  const refreshing = computed(() => states.some((state) => state.pending))
  // Use the oldest displayed data, including retained data after a failed refresh.
  const oldestSuccess = computed(() => {
    const times = states.flatMap(({ lastSuccess }) => (lastSuccess === null ? [] : [lastSuccess]))
    return times.length ? Math.min(...times) : null
  })
  const updatedAt = computed(() =>
    oldestSuccess.value === null
      ? ''
      : new Date(oldestSuccess.value).toLocaleTimeString(locale.value)
  )
  const stale = ref(false)
  watch(oldestSuccess, (time, _, onCleanup) => {
    const now = Date.now()
    stale.value = isStale(time, now, FRESH_MS)
    if (time === null || stale.value) return
    const timer = setTimeout(
      () => {
        stale.value = true
      },
      time + FRESH_MS - now
    )
    onCleanup(() => clearTimeout(timer))
  })

  const distributionTabs = computed(() => [
    { key: 'tenant' as const, label: t('pages.dashboard.console.distTenantTab') },
    { key: 'dept' as const, label: t('pages.dashboard.console.distDeptTab') }
  ])
  const queueTabs = computed(() => [
    {
      key: 'todo' as const,
      label: t('pages.dashboard.console.myTodo'),
      testId: 'queue-tab-todo',
      count: todoState.failed || todoLoading.value ? '—' : (overview.todoCount ?? '—')
    },
    {
      key: 'ops' as const,
      label: t('pages.dashboard.console.recentOps'),
      testId: 'queue-tab-ops',
      count: logUnavailable.value ? '—' : recentOpsList.value.length
    }
  ])

  const selectQueueTab = (tab: 'todo' | 'ops') => {
    userTouchedQueueTab.value = true
    queueTab.value = tab
  }

  // 若无待办且存在个人最近操作，自动切到「最近操作」避免首页底部空置
  watch([todoLoading, overviewLoading, todoList, recentOpsList, () => todoState.failed], () => {
    if (todoLoading.value || overviewLoading.value || userTouchedQueueTab.value) return
    queueTab.value =
      !todoState.failed &&
      !todoList.value.length &&
      !logUnavailable.value &&
      recentOpsList.value.length
        ? 'ops'
        : 'todo'
  })

  const todoEmptyAction = computed(() => {
    if (canOpen('/system/flow-center')) {
      return { path: '/system/flow-center', label: t('pages.dashboard.console.goFlowCenter') }
    }
    if (canOpen('/system/flow-todo')) {
      return { path: '/system/flow-todo', label: t('pages.dashboard.console.goFlowTodo') }
    }
    return null
  })

  const noticeEmptyAction = computed(() => {
    if (canOpen('/system/notice')) {
      return { path: '/system/notice', label: t('pages.dashboard.console.goPublishNotice') }
    }
    if (canOpen('/system/my-notice')) {
      return { path: '/system/my-notice', label: t('pages.dashboard.console.goViewNotice') }
    }
    return null
  })

  /** 租户名称反查：后端返回纯数字编号（如 000000）时补名称，失败保留编号 */
  const isTenantCode = (v: unknown) => /^\d+$/.test(String(v ?? ''))
  const withTenantNames = async (rows: WorkbenchChartItem[]): Promise<WorkbenchChartItem[]> => {
    if (!rows.length) return rows
    const platform = (r: WorkbenchChartItem) =>
      String(r.name) === '000000' ? { ...r, name: t('pages.dashboard.console.platformTenant') } : r
    if (!rows.some((r) => isTenantCode(r.name))) return rows
    try {
      const tenants = (await fetchTenantList()) || []
      const names = new Map<string, string>()
      for (const item of tenants) {
        if (!item?.tenantName) continue
        for (const k of [item.tenantId, item.tenantCode]) {
          if (k != null) names.set(String(k), item.tenantName)
        }
      }
      return rows.map((r) =>
        isTenantCode(r.name) ? platform({ ...r, name: names.get(String(r.name)) ?? r.name }) : r
      )
    } catch {
      return rows.map(platform)
    }
  }

  const selectDays = (days: ActivityDays) => {
    selectedDays.value = days
    void loadOverview()
  }
  const loadOverview = () =>
    loadCard(
      overviewState,
      () => fetchWorkbenchOverview(selectedDays.value),
      (d) => {
        if (!d || typeof d !== 'object' || Array.isArray(d)) throw new TypeError()
        const seq = overviewState.seq
        const days = d.activityDays
        activityDays.value = days === 7 || days === 14 || days === 30 ? days : selectedDays.value
        selectedDays.value = activityDays.value
        const now = new Date()
        const summary = workbenchSummary(d, now)
        deltas.value = overviewDeltas(summary, overview)
        Object.assign(overview, summary)

        const charts = d.charts || {}
        userStatusRaw.value = Array.isArray(charts.userStatus) ? charts.userStatus : []
        activityData.value = workbenchRows(charts.activity7d)
        // Match the previous calendar day even when the series is sparse or unordered.
        const yesterday = new Date(now)
        yesterday.setDate(now.getDate() - 1)
        const date = formatCalendarDate(yesterday)
        const prior = activityData.value.find((day) => day?.date === date)
        activityDeltas.value = {
          login: calculateKpiDelta(summary.todayLoginCount, workbenchCount(prior?.loginCount)),
          oper: calculateKpiDelta(summary.todayOperCount, workbenchCount(prior?.operCount))
        }
        recentOpsList.value = workbenchRows(d.myRecentOps).slice(0, 6)

        hasTenantField.value = Object.prototype.hasOwnProperty.call(charts, 'tenantUser')
        hasDeptField.value = Object.prototype.hasOwnProperty.call(charts, 'deptUser')
        tenantRaw.value = workbenchRows(charts.tenantUser)
        if (tenantRaw.value.length) {
          void withTenantNames(tenantRaw.value).then((rows) => {
            if (seq === overviewState.seq) tenantRaw.value = rows
          })
        }
        deptRaw.value = workbenchRows(charts.deptUser)

        if (!hasTenantField.value) {
          distMode.value = 'dept'
        } else if (tenantRaw.value.length === 0 && deptRaw.value.length > 0) {
          distMode.value = 'dept'
        } else if (overviewState.lastSuccess === null || !deptRaw.value.length) {
          // 静默刷新不改变用户手选的分布维度。
          distMode.value = 'tenant'
        }

        nextTick(() => {
          if (seq !== overviewState.seq) return
          if (!activityEmpty.value) renderTrend()
          if (!pieEmpty.value) renderPie()
        })
      }
    )

  const loadTodo = () =>
    loadCard(todoState, fetchFlowMyTodo, (rows) => {
      if (!Array.isArray(rows)) throw new TypeError()
      todoList.value = workbenchRows(rows)
        .slice(0, 6)
        .map((row) => ({ ...row, taskId: row.taskId ?? row.id }))
    })

  const loadNotice = () =>
    loadCard(
      noticeState,
      () => fetchMyNoticePage({ pageNum: 1, pageSize: 5 }),
      (page) => {
        if (!Array.isArray(page?.records)) throw new TypeError()
        noticeList.value = workbenchRows(page.records)
      }
    )

  const shortcuts = useConsoleShortcuts(canOpen, shortcutsState)
  const { saving, loadShortcuts } = shortcuts
  const widgets = [
    { key: 'overview', state: overviewState, load: loadOverview },
    { key: 'todo', state: todoState, load: loadTodo },
    { key: 'notice', state: noticeState, load: loadNotice },
    { key: 'shortcuts', state: shortcutsState, load: loadShortcuts }
  ] as const
  const changelogRetry = shallowRef<ChangelogRetry>(null)
  provide(changelogRetryKey, changelogRetry)

  const failedWidgets = computed(() => {
    const failed = widgets.filter(({ state }) => state.failed && !state.pending)
    return changelogRetry.value
      ? [...failed, { key: 'changelog', load: changelogRetry.value }]
      : failed
  })
  const retryFailedWidgets = () => {
    for (const { key, load } of failedWidgets.value) {
      if (key !== 'shortcuts' || !saving.value) void load()
    }
  }
  const refreshBusiness = (force = false) => {
    const now = Date.now()
    for (const { key, state, load } of widgets) {
      if (state.pending || (key === 'shortcuts' && saving.value)) continue
      if (
        force ||
        state.failed ||
        state.lastSuccess === null ||
        isStale(state.lastSuccess, now, FRESH_MS)
      ) {
        void load()
      }
    }
    if (force) void changelogRetry.value?.()
  }

  const invalidatePending = () => {
    for (const state of states) {
      state.seq++
      if (state.pending) {
        state.pending = false
        state.failed = true
      }
    }
  }

  return {
    ...shortcuts,
    ...consoleCharts,
    activityDays,
    selectedDays,
    selectDays,
    activityOptions,
    overview,
    logUnavailable,
    todayOperCount,
    todayLoginCount,
    distMode,
    canToggleDist,
    distEmpty,
    distCardTitle,
    activeRankedBars,
    queueTab,
    distributionTabs,
    queueTabs,
    selectQueueTab,
    todoList,
    noticeList,
    recentOpsList,
    todoEmptyAction,
    noticeEmptyAction,
    todoState,
    noticeState,
    overviewState,
    shortcutsState,
    todoLoading,
    noticeLoading,
    overviewLoading,
    shortcutsLoading,
    refreshing,
    updatedAt,
    stale,
    deltas,
    activityDeltas,
    failedWidgets,
    retryFailedWidgets,
    loadTodo,
    loadNotice,
    refreshBusiness,
    invalidatePending
  }
}
