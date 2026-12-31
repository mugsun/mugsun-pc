import { computed, getCurrentInstance, ref, watch, type Ref } from 'vue'
import { useI18n } from 'vue-i18n'
import { ElMessage } from 'element-plus'
import { fetchResetTableColumn } from '@/api/table-column'
import type { ColumnOption } from '@/types/component'
import { TableSizeEnum } from '@/enums/formEnum'
import { useTableStore } from '@/store/modules/table'

const densityKey = 'art-table-density'
const densityOptions = [
  { density: 'compact', value: TableSizeEnum.SMALL },
  { density: 'default', value: TableSizeEnum.DEFAULT },
  { density: 'relaxed', value: TableSizeEnum.LARGE }
] as const

export function useTableDensity() {
  const { t } = useI18n()
  const tableStore = useTableStore()
  const tableSizeOptions = computed(() =>
    densityOptions.map((option) => ({
      ...option,
      label: t('c5ShellUx.tableHeader.density.' + option.density)
    }))
  )

  try {
    const saved = localStorage.getItem(densityKey)
    const option = densityOptions.find((item) => item.density === saved)
    if (option) tableStore.setTableSize(option.value)
  } catch {
    // 浏览器未开放存储时沿用当前会话的密度。
  }

  function handleTableSizeChange(size: TableSizeEnum) {
    const option = densityOptions.find((item) => item.value === size)
    if (!option) return
    tableStore.setTableSize(size)
    try {
      localStorage.setItem(densityKey, option.density)
    } catch {
      // 隐私模式下仍允许在本次会话内调整密度。
    }
  }

  return { tableSizeOptions, handleTableSizeChange }
}

interface ColumnBaseline {
  key: string
  visible: boolean
  checked: boolean
  fixed: ColumnOption['fixed']
}

const columnKey = (column: ColumnOption) => column.prop || column.type || column.label || ''
const getColumnVisibility = (column: ColumnOption) => column.visible ?? column.checked ?? true

export function useColumnSettings(
  columns: Ref<ColumnOption[]>,
  props: { tableKey?: string },
  linkedWorkbench: Readonly<Ref<{ resetToDefault?: () => Promise<void> } | null>>,
  notifyReset: () => void
) {
  const { t } = useI18n()
  const columnQuery = ref('')
  const resettingColumns = ref(false)
  const instance = getCurrentInstance()
  // 每次重置重新检查父级监听器，兼容运行时绑定和移除。
  function hasResetColumnsListener() {
    const listeners = instance?.vnode.props
    return Boolean(listeners?.onResetColumns || listeners?.['onReset-columns'])
  }
  const filter = computed(() => columnQuery.value.trim().toLowerCase())
  const filtering = computed(() => !!filter.value)
  const visibleColumnCount = computed(() => columns.value.filter(getColumnVisibility).length)
  const clearColumnSearch = () => {
    columnQuery.value = ''
  }

  function columnLabel(column: ColumnOption) {
    if (column.label) return column.label
    if (column.type === 'selection') return t('table.selection')
    if (column.type === 'index' || column.type === 'globalIndex') return t('table.column.index')
    return column.prop || ''
  }

  const displayedColumns = computed({
    get: () =>
      filtering.value
        ? columns.value.filter((column) =>
            [columnLabel(column), column.prop].some((value) =>
              value?.toLowerCase().includes(filter.value)
            )
          )
        : columns.value,
    set: (next: ColumnOption[]) => {
      if (!filtering.value) columns.value = next
    }
  })

  function updateColumnVisibility(column: ColumnOption, value: boolean | string | number) {
    column.checked = column.visible = Boolean(value)
  }

  function checkColumnMove(event: { related?: HTMLElement }) {
    return !filtering.value && !event.related?.classList.contains('fixed-column')
  }

  // 只复制设置字段，顺序由快照数组表示，避免冻结动态标题、插槽和格式化函数。
  let baseline: ColumnBaseline[] = []
  watch(
    [() => props.tableKey, () => JSON.stringify(columns.value.map(columnKey).sort())],
    () => {
      if (!columns.value.length) return
      baseline = columns.value.map((column) => ({
        key: columnKey(column),
        visible: getColumnVisibility(column),
        checked: column.checked ?? getColumnVisibility(column),
        fixed: column.fixed
      }))
    },
    { immediate: true }
  )

  function restoreLocalColumns() {
    const remaining = [...columns.value]
    const defaults: ColumnOption[] = []
    for (const { key, ...settings } of baseline) {
      const index = remaining.findIndex((column) => columnKey(column) === key)
      if (index < 0) continue
      const [column] = remaining.splice(index, 1)
      defaults.push({ ...column, ...settings })
    }
    columns.value = [...defaults, ...remaining]
  }

  async function handleResetColumns() {
    if (resettingColumns.value) return
    clearColumnSearch()
    const workbench = linkedWorkbench.value
    const key = props.tableKey
    resettingColumns.value = true
    try {
      if (workbench?.resetToDefault) await workbench.resetToDefault()
      else {
        if (key && !hasResetColumnsListener()) await fetchResetTableColumn(key)
        if (key !== props.tableKey || workbench !== linkedWorkbench.value) return
        restoreLocalColumns()
      }
      notifyReset()
    } catch {
      ElMessage.error(t('c5ShellUx.tableHeader.resetFailed'))
    } finally {
      resettingColumns.value = false
    }
  }

  return {
    columnQuery,
    filtering,
    displayedColumns,
    visibleColumnCount,
    columnLabel,
    columnKey,
    getColumnVisibility,
    updateColumnVisibility,
    clearColumnSearch,
    checkColumnMove,
    resettingColumns,
    handleResetColumns
  }
}
