import {
  computed,
  getCurrentInstance,
  nextTick,
  onScopeDispose,
  onActivated,
  onBeforeUnmount,
  onDeactivated,
  onMounted,
  provide,
  ref,
  shallowRef,
  watch
} from 'vue'
import { ElMessage, ElMessageBox } from 'element-plus'
import { $t } from '@/locales'
import {
  useTable,
  type ApiResponse,
  type UseTableConfig,
  type UseTableSyncUrlOptions
} from './useTable'
import { useTableColumnPersist } from './useTableColumnPersist'
import { useDangerousActionPlan, type DangerousActionResult } from './useDangerousActionPlan'
import { useEntityEditSession } from './useEntityEditSession'
import { useFormDirtyGuard } from './useFormDirtyGuard'
import { isEditableTarget, hasOpenDialog, useShortcutRegistry } from './useShortcutRegistry'
import {
  tableWorkbenchKey,
  type SelectionTable
} from '@/components/core/tables/art-table/workbench'
import type { DialogType } from '@/types'
import type { ColumnOption } from '@/types/component'
import { cloneFormValue } from '@/utils/form/deepClone'

export type CrudRow = Record<string, unknown>
export type CrudBulkResult = DangerousActionResult<CrudRow>
type ListApi = UseTableConfig['core']['apiFn']

// 单删接口也可能接受数组。批量计划中的每个目标只能携带一个有效主键。
function isRowId(id: unknown): id is string | number {
  return typeof id === 'string'
    ? id.trim().length > 0
    : typeof id === 'number' && Number.isFinite(id)
}

export interface CrudShortcuts {
  /** 快捷键速查面板的分组名。 */
  scope?: string
  onFocusSearch?: () => void
  onCreate?: () => void
  onRefresh?: () => void
}

export interface UseCrudOptions<TApiFn extends ListApi = ListApi> {
  listApi: TApiFn
  saveApi?(form: CrudRow): Promise<unknown>
  removeApi?(id: unknown): Promise<unknown>
  /** 默认复用 removeApi，每次调用只传一个不可变快照中的主键。 */
  bulkRemoveApi?(id: unknown): Promise<unknown>
  /** 仅编辑时调用。可用 detailLoading / detailError 渲染状态，保存按钮绑定 !canSubmit。 */
  detailApi?(id: unknown, signal: AbortSignal): Promise<CrudRow>
  columnsFactory?: () => ColumnOption[]
  /** 与 useTable.syncUrl 相同，支持指定筛选字段白名单。 */
  urlSync?: boolean | UseTableSyncUrlOptions
  /** 与 columnsFactory 同用，按当前用户保存列顺序、显隐和宽度。 */
  persistKey?: string
  /** true 默认使用当前页面的搜索框和已有新增按钮。自定义控件可显式传回调。 */
  shortcuts?: boolean | CrudShortcuts
  apiParams?: CrudRow
  paginationKey?: { current?: string; size?: string }
  idKey?: string
  label?: string
  rowName?: (row: CrudRow) => unknown
  responseAdapter?: NonNullable<UseTableConfig<TApiFn>['transform']>['responseAdapter']
  serverSuccess?: boolean
  dangerConfirm?: {
    expectedText: (row: CrudRow) => string
    title?: (row: CrudRow) => string
    description?: (row: CrudRow) => string
    expectedLabel?: string
    confirmButtonText?: string
    cancelButtonText?: string
  }
}

/** MyBatis-Flex、标准分页体与纯数组。 */
function smartAdapter<T>(resp: unknown): ApiResponse<T> {
  if (Array.isArray(resp)) {
    return { records: resp, total: resp.length, current: 1, size: resp.length || 10 }
  }
  const page = resp as ApiResponse<T> & {
    totalRow?: number
    pageNumber?: number
    pageSize?: number
  }
  return {
    records: page?.records ?? [],
    total: page?.totalRow ?? page?.total ?? 0,
    current: page?.pageNumber ?? page?.current ?? 1,
    size: page?.pageSize ?? page?.size ?? 10
  }
}

function useCrudDialog(
  { detailApi, saveApi, idKey = 'id' }: UseCrudOptions,
  table: Pick<ReturnType<typeof useTable>, 'refreshCreate' | 'refreshUpdate'>
) {
  const dialogVisible = ref(false)
  const dialogType = ref<DialogType>('add')
  const currentRow = ref<CrudRow>({})
  const saving = ref(false)
  const detail = useEntityEditSession<PropertyKey, CrudRow>()
  const guard = useFormDirtyGuard(currentRow, { enabled: dialogVisible })
  const needsDetail = computed(() => dialogType.value === 'edit' && !!detailApi)
  const canSubmit = computed(() => !saving.value && (!needsDetail.value || detail.canSubmit.value))
  let dialogSeq = 0
  onScopeDispose(() => {
    // 使已排队的打开弹窗、确认关闭和提交回调失效。
    dialogSeq++
  })

  const invalidateDialog = () => {
    ++dialogSeq
    detail.close()
    saving.value = false
    guard.resetGuard()
  }
  // v-model 关闭也必须中止详情，不能只处理主动调用 requestCloseDialog 的路径。
  watch(
    dialogVisible,
    (visible) => {
      if (!visible) invalidateDialog()
    },
    { flush: 'sync' }
  )
  onBeforeUnmount(invalidateDialog)
  const closeDialog = () => {
    if (dialogVisible.value) dialogVisible.value = false
    else invalidateDialog()
  }
  // 只有已被实体会话作废的详情弹窗需要同步关闭，普通 CRUD 保留原有缓存行为。
  onDeactivated(() => {
    if (needsDetail.value) closeDialog()
  })

  watch(
    detail.draft,
    (draft) => {
      if (!draft) return
      currentRow.value = draft
      guard.markClean()
    },
    { flush: 'sync' }
  )

  const showDialog = (type: DialogType, row?: CrudRow): void => {
    const openingSeq = ++dialogSeq
    detail.close()
    saving.value = false
    dialogType.value = type
    const initial = row ? cloneFormValue(row) : {}
    currentRow.value = initial
    guard.markClean()
    if (type === 'edit' && detailApi) {
      const id = initial[idKey]
      if (isRowId(id)) {
        void detail.open(id, async (target, signal) => ({
          ...initial,
          ...(await detailApi(target, signal)),
          [idKey]: target
        }))
      }
    }
    nextTick(() => {
      if (dialogSeq === openingSeq) dialogVisible.value = true
    })
  }

  const retryDetail = async () => {
    if (detail.status.value === 'error') await detail.retry()
  }

  /** 直接绑定 ElDialog 的 :before-close，或由取消按钮主动调用。 */
  const requestCloseDialog = async (done?: () => void): Promise<boolean> => {
    const mine = dialogSeq
    if (!(await guard.confirmDiscard()) || mine !== dialogSeq) return false
    closeDialog()
    if (typeof done === 'function') done()
    return true
  }

  const handleSubmit = async (form: CrudRow): Promise<void> => {
    if (!canSubmit.value) return
    const submitSeq = dialogSeq
    const submitType = dialogType.value
    saving.value = true
    try {
      if (saveApi) await saveApi(form)
      if (submitSeq !== dialogSeq) return
      closeDialog()
      if (!saveApi) return
      ElMessage.success($t('common.saveSuccess'))
      await (submitType === 'add' ? table.refreshCreate() : table.refreshUpdate())
    } finally {
      if (submitSeq === dialogSeq) saving.value = false
    }
  }

  return {
    dialogVisible,
    dialogType,
    currentRow,
    showDialog,
    handleSubmit,
    dialogDirty: guard.isDirty,
    requestCloseDialog,
    markDialogClean: guard.markClean,
    detailLoading: computed(() => detail.status.value === 'loading'),
    detailError: detail.error,
    detailStatus: detail.status,
    canSubmit,
    retryDetail,
    saving
  }
}

function useBulkDelete(
  { bulkRemoveApi, removeApi, idKey = 'id', dangerConfirm }: UseCrudOptions,
  label: string,
  nameOf: (row: CrudRow) => string,
  table: Pick<ReturnType<typeof useTable>, 'refreshRemove' | 'data'>
) {
  const remove = bulkRemoveApi ?? removeApi
  const selectedRows = shallowRef<CrudRow[]>([])
  const selectedCount = computed(() => selectedRows.value.length)
  const selectionTable = shallowRef<SelectionTable>()
  const handleSelectionChange = (rows: readonly CrudRow[]) => {
    selectedRows.value = [...rows]
  }
  let clearSeq = 0
  const clearSelection = () => {
    clearSeq++
    selectedRows.value = []
    selectionTable.value?.clearSelection()
  }

  const plan = useDangerousActionPlan<CrudRow>()
  const bulkExecuting = ref(false)
  const lastBulkResult = shallowRef<CrudBulkResult | null>(null)
  // 重试来源与实时勾选、向外展示的结果数组分离。
  let failedRows: readonly CrudRow[] = []
  const invalidate = () => {
    bulkExecuting.value = false
    failedRows = []
    lastBulkResult.value = null
  }
  onBeforeUnmount(invalidate)
  onDeactivated(invalidate)

  const run = async (items: readonly CrudRow[], retry: boolean) => {
    if (!remove || !items.length || bulkExecuting.value) return
    const targetLabel = $t('hooks.crud.bulkConfirm', {
      label,
      count: items.length,
      names: items.slice(0, 3).map(nameOf).join(', ') + (items.length > 3 ? '…' : '')
    })
    const snapshot = plan.prepare({ targetLabel, items })
    bulkExecuting.value = true
    try {
      if (!retry) {
        const title = $t('hooks.crud.deleteConfirmTitle', { label })
        if (dangerConfirm) {
          const { confirmDangerAction } = await import('@/utils/ui/confirmDanger')
          if (plan.snapshot.value !== snapshot) return
          const confirmed = await confirmDangerAction({
            title,
            description: snapshot.targetLabel,
            expectedText: snapshot.frozenItems.map(dangerConfirm.expectedText).join(', '),
            expectedLabel: dangerConfirm.expectedLabel,
            confirmButtonText: dangerConfirm.confirmButtonText,
            cancelButtonText: dangerConfirm.cancelButtonText
          })
          if (!confirmed) return
        } else {
          try {
            await ElMessageBox.confirm(snapshot.targetLabel, title, {
              confirmButtonText: $t('common.confirm'),
              cancelButtonText: $t('common.cancel'),
              type: 'warning',
              closeOnClickModal: false
            })
          } catch {
            return
          }
        }
      }
      if (plan.snapshot.value !== snapshot) return
      const seen = new Set<string | number>()
      const result = await plan.execute(
        async (row) => {
          await remove(row[idKey])
        },
        {
          batchSize: 10,
          context: snapshot,
          skip: (row) => {
            const id = row[idKey]
            if (!isRowId(id) || seen.has(id)) return true
            seen.add(id)
            return false
          }
        }
      )
      if (plan.snapshot.value !== snapshot) return
      failedRows = result.failed.map(({ item }) => item)
      lastBulkResult.value = result
      const deleted = new Set(result.succeeded.map((row) => row[idKey]))
      const remaining = selectedRows.value.filter((row) => !deleted.has(row[idKey]))
      for (const row of selectedRows.value) {
        if (deleted.has(row[idKey])) selectionTable.value?.toggleRowSelection(row, false)
      }
      selectedRows.value = remaining
      const summary = $t('hooks.crud.bulkSummary', {
        succeeded: result.succeeded.length,
        failed: result.failed.length,
        skipped: result.skipped.length
      })
      if (result.failed.length || result.skipped.length) ElMessage.warning(summary)
      else ElMessage.success(summary)
      // 刷新失败保留 table.error 和失败快照，不把已删除的行算进重试。
      const beforeRefresh = clearSeq
      await table.refreshRemove().catch(() => undefined)
      // ElTable 换入新的数据数组时会自动清空勾选。只还原当前页仍在的行，
      // 主动取消、换选、卸载或失活后都不覆盖用户操作。
      const linked = selectionTable.value
      if (
        linked &&
        plan.snapshot.value === snapshot &&
        beforeRefresh === clearSeq &&
        !selectedCount.value &&
        remaining.length
      ) {
        const keep = new Set(remaining.map((row) => row[idKey]).filter(isRowId))
        for (const row of table.data.value) {
          if (!row || typeof row !== 'object') continue
          const id = (row as CrudRow)[idKey]
          if (isRowId(id) && keep.has(id)) linked.toggleRowSelection(row, true)
        }
      }
      return result
    } finally {
      if (plan.snapshot.value === snapshot) {
        plan.invalidate()
        bulkExecuting.value = false
      }
    }
  }

  return {
    selectionTable,
    selectedRows,
    selectedCount,
    handleSelectionChange,
    clearSelection,
    bulkExecuting,
    lastBulkResult,
    handleBulkDelete: () => run(selectedRows.value, false),
    retryFailedBulkDelete: () => run(failedRows, true)
  }
}

function useListShortcuts(
  config: CrudShortcuts,
  refresh: () => void,
  clear: () => void,
  muted: () => boolean
) {
  const registry = useShortcutRegistry()
  const instance = getCurrentInstance()
  const id = 'crud-' + instance?.uid
  const group = config.scope || $t('hooks.crud.shortcutGroup')
  const root = () =>
    instance?.proxy?.$el instanceof HTMLElement ? (instance.proxy.$el as HTMLElement) : document
  const actions = [
    {
      key: '/',
      description: 'focusSearch',
      run:
        config.onFocusSearch ??
        (() =>
          root()
            .querySelector<HTMLElement>(
              '.art-search-bar input:not([disabled]):not([type="hidden"]), input[type="search"]:not([disabled])'
            )
            ?.focus())
    },
    { key: 'r', description: 'refresh', run: config.onRefresh ?? refresh },
    // 复用页面上经权限指令筛选的新增按钮，避免绕过禁用态或权限校验。
    {
      key: 'n',
      description: 'create',
      run:
        config.onCreate ??
        (() =>
          root()
            .querySelector<HTMLElement>(
              '[data-gate-action="create"]:not([disabled]):not([aria-disabled="true"])'
            )
            ?.click())
    },
    { key: 'Escape', description: 'clearSelection', run: clear }
  ]
  const onKey = (event: KeyboardEvent) => {
    if (
      event.defaultPrevented ||
      event.isComposing ||
      event.repeat ||
      event.ctrlKey ||
      event.metaKey ||
      event.altKey ||
      event.shiftKey ||
      muted()
    )
      return
    const action = actions.find(({ key }) => key === event.key)
    if (
      !action ||
      isEditableTarget(event.target) ||
      isEditableTarget(document.activeElement) ||
      hasOpenDialog()
    )
      return
    event.preventDefault()
    action.run()
  }
  let active = false
  const bind = () => {
    if (active) return
    active = true
    actions.forEach(({ key, description }) =>
      registry.registerShortcut({
        id: id + '-' + description,
        group,
        keys: [key === 'Escape' ? 'Esc' : key.toUpperCase()],
        description: $t('hooks.crud.' + description)
      })
    )
    window.addEventListener('keydown', onKey)
  }
  const unbind = () => {
    if (!active) return
    active = false
    window.removeEventListener('keydown', onKey)
    actions.forEach(({ description }) => registry.unregisterShortcut(id + '-' + description))
  }
  onMounted(bind)
  onActivated(bind)
  onDeactivated(unbind)
  onBeforeUnmount(unbind)
}

/**
 * 分页列表、列偏好、选择、危险操作和编辑弹窗共用同一个页面生命周期。
 * ArtTable 绑定 data，ArtTableHeader 双向绑定 columnChecks，即可自动关联。
 * 对于自行包装的表格，手动绑定 handleSelectionChange、onHeaderDragend 和 resetColumns。
 * 批量条绑定 selectedCount、lastBulkResult?.failed.length、bulkExecuting，
 * clear / retry 分别调用 clearSelection / retryFailedBulkDelete。
 */
export function useCrud<TApiFn extends ListApi>(options: UseCrudOptions<TApiFn>) {
  const {
    listApi,
    removeApi,
    columnsFactory,
    persistKey,
    shortcuts,
    apiParams = { pageNum: 1, pageSize: 20 },
    paginationKey = { current: 'pageNum', size: 'pageSize' },
    idKey = 'id',
    label = $t('hooks.crud.defaultLabel'),
    rowName,
    responseAdapter = smartAdapter,
    serverSuccess = false,
    dangerConfirm
  } = options

  const table = useTable<TApiFn>({
    core: {
      apiFn: listApi,
      apiParams: apiParams as UseTableConfig<TApiFn>['core']['apiParams'],
      paginationKey,
      columnsFactory
    },
    syncUrl: options.urlSync,
    transform: { responseAdapter }
  })
  const { columnChecks, setColumns, resetColumns } = table
  const persistence =
    persistKey && columnsFactory && columnChecks && setColumns && resetColumns
      ? useTableColumnPersist({
          tableKey: persistKey,
          columnsFactory,
          columnChecks,
          setColumns,
          resetColumns
        })
      : undefined
  const nameOf = (row: CrudRow): string =>
    String(rowName ? rowName(row) : (row.name ?? row[`${label}Name`] ?? row[idKey] ?? ''))

  const dialog = useCrudDialog(options, table)
  const { selectionTable, ...bulk } = useBulkDelete(options, label, nameOf, table)
  if (shortcuts) {
    useListShortcuts(
      shortcuts === true ? {} : shortcuts,
      table.refreshData,
      bulk.clearSelection,
      () => dialog.dialogVisible.value || bulk.bulkExecuting.value
    )
  }
  provide(tableWorkbenchKey, {
    ownsData: (data) => data === table.data.value,
    ownsColumns: (checks) => checks === columnChecks?.value,
    selectionTable,
    handleSelectionChange: bulk.handleSelectionChange,
    shortcuts: !!shortcuts,
    ...persistence
  })

  /** 删除（确认 → removeApi → 删后页码自动回退） */
  const handleDelete = async (row: Record<string, unknown>): Promise<void> => {
    try {
      if (dangerConfirm) {
        const { confirmDangerAction } = await import('@/utils/ui/confirmDanger')
        const confirmed = await confirmDangerAction({
          title: dangerConfirm.title
            ? dangerConfirm.title(row)
            : $t('hooks.crud.deleteConfirmTitle', { label }),
          description: dangerConfirm.description
            ? dangerConfirm.description(row)
            : $t('hooks.crud.deleteConfirmMessage', { label, name: nameOf(row) }),
          expectedText: dangerConfirm.expectedText(row),
          expectedLabel: dangerConfirm.expectedLabel,
          confirmButtonText: dangerConfirm.confirmButtonText,
          cancelButtonText: dangerConfirm.cancelButtonText
        })
        if (!confirmed) return
      } else {
        await ElMessageBox.confirm(
          $t('hooks.crud.deleteConfirmMessage', { label, name: nameOf(row) }),
          $t('hooks.crud.deleteConfirmTitle', { label }),
          {
            confirmButtonText: $t('common.confirm'),
            cancelButtonText: $t('common.cancel'),
            type: 'warning'
          }
        )
      }
      if (!removeApi) return
      await removeApi(row[idKey])
      if (!serverSuccess) ElMessage.success($t('common.deleteSuccess'))
      await table.refreshRemove()
    } catch {
      // 取消无需提示，删除和刷新失败已由请求层提示。
    }
  }

  return {
    ...table,
    ...dialog,
    ...bulk,
    handleDelete,
    resetColumns: persistence?.resetToDefault ?? resetColumns,
    onHeaderDragend: persistence?.onHeaderDragend
  }
}
