/**
 * useTableColumnPersist - 表格列配置持久化
 *
 * 与 useTable 配合：将列的顺序、显隐、列宽按「当前用户 + 表格标识」持久化到后端，
 * 刷新或重新登录后自动恢复，并支持一键恢复默认。
 *
 * 列宽走 el-table 表头拖拽（header-dragend），顺序/显隐复用工具栏列设置面板。
 *
 * @module useTableColumnPersist
 */

import { watch, nextTick, onScopeDispose, type Ref } from 'vue'
import type { ColumnOption } from '@/types/component'
import { getColumnKey, getColumnVisibility } from '@/hooks/core/useTableColumns'
import {
  fetchGetTableColumn,
  fetchSaveTableColumn,
  fetchResetTableColumn
} from '@/api/table-column'

/** 持久化的单列结构（后端不解析，前端自定义） */
export interface PersistedColumn {
  key: string
  visible: boolean
  width?: number | string
}

const toPositiveNumber = (v: number | string | undefined): number | null => {
  if (typeof v === 'number') return Number.isFinite(v) && v > 0 ? v : null
  if (typeof v === 'string') {
    const trimmed = v.trim()
    if (/^\d+(?:\.\d+)?(?:px)?$/i.test(trimmed)) {
      const n = parseFloat(trimmed)
      return Number.isFinite(n) && n > 0 ? n : null
    }
  }
  return null
}

/**
 * 将持久化的列配置合并进出厂默认列：
 * 1. 兼容代码侧新增/删除列；
 * 2. 数值列宽下限取 Math.max(saved, factory)，防止历史窄列宽覆盖升级后的安全列宽；
 * 3. 严格保持 fixed: 'left' -> 中间列 -> fixed: 'right' 连续分区，避免固定列错位。
 */
export function mergePersistedColumns(
  saved: PersistedColumn[],
  factory: ColumnOption[]
): ColumnOption[] {
  const byKey = new Map(factory.map((c) => [getColumnKey(c), c]))
  const factoryOrder = new Map(factory.map((c, idx) => [getColumnKey(c), idx]))
  const merged: ColumnOption[] = []

  const resolveWidth = (
    savedWidth: number | string | undefined,
    col: ColumnOption
  ): number | string | undefined => {
    if (savedWidth == null || savedWidth === '') return col.width
    const savedNum = toPositiveNumber(savedWidth)
    if (savedNum == null) return col.width
    const factoryNum = toPositiveNumber(col.width)
    const factoryMinNum = toPositiveNumber(col.minWidth)
    const floor = Math.max(factoryNum ?? 0, factoryMinNum ?? 0)
    return floor > 0 ? Math.max(savedNum, floor) : savedNum
  }

  // 1. 按保存的顺序恢复仍存在的列
  for (const s of saved) {
    if (!s || typeof s.key !== 'string' || typeof s.visible !== 'boolean') continue
    const col = byKey.get(s.key)
    if (!col) continue // 代码已移除的列，丢弃
    const width = resolveWidth(s.width, col)
    merged.push({
      ...col,
      visible: s.visible,
      checked: s.visible,
      ...(width != null ? { width } : {})
    })
    byKey.delete(s.key)
  }

  // 2. 追加保存中没有、出厂新增的列（保持出厂相对顺序）
  for (const col of factory) {
    if (byKey.has(getColumnKey(col))) merged.push(col)
  }

  // 3. 保持左侧固定列与右侧固定列连续性（固定列不可拖拽，按出厂相对顺序锁定两端）
  const leftFixed: ColumnOption[] = []
  const middle: ColumnOption[] = []
  const rightFixed: ColumnOption[] = []

  for (const col of merged) {
    if (col.fixed === 'left' || col.fixed === true) {
      leftFixed.push(col)
    } else if (col.fixed === 'right') {
      rightFixed.push(col)
    } else {
      middle.push(col)
    }
  }

  const byFactoryIndex = (a: ColumnOption, b: ColumnOption) =>
    (factoryOrder.get(getColumnKey(a)) ?? 0) - (factoryOrder.get(getColumnKey(b)) ?? 0)
  leftFixed.sort(byFactoryIndex)
  rightFixed.sort(byFactoryIndex)

  return [...leftFixed, ...middle, ...rightFixed]
}

interface UseTableColumnPersistOptions {
  /** 表格唯一标识（同一用户下区分不同表格） */
  tableKey: string
  /** useTable 暴露的列勾选状态 */
  columnChecks: Ref<ColumnOption[]>
  /** 出厂默认列工厂（与 useTable 同一个），用于合并与恢复 */
  columnsFactory: () => ColumnOption[]
  /** useTable 暴露的整表列重设 */
  setColumns: (cols: ColumnOption[]) => void
  /** useTable 暴露的重置到出厂默认 */
  resetColumns: () => void
  /** 保存防抖毫秒，默认 600 */
  debounce?: number
}

const TABLE_KEY_PATTERN = /^[A-Za-z][A-Za-z0-9_-]{0,127}$/

/** 对齐后端 TableColumnController.TABLE_KEY 正则，避免冒号等非法字符触发全页 biz code=400 */
export function normalizeTableKey(raw: string): string {
  return String(raw ?? '')
    .trim()
    .replace(/:/g, '-')
}

export function useTableColumnPersist(options: UseTableColumnPersistOptions) {
  const { columnChecks, columnsFactory, setColumns, resetColumns } = options
  const tableKey = normalizeTableKey(options.tableKey)
  const validTableKey = TABLE_KEY_PATTERN.test(tableKey)
  const debounce = options.debounce ?? 600
  // 加载 / 恢复期间抑制自动保存，避免回写刚拉取的配置
  let applying = false
  let disposed = false
  let operationSeq = 0

  /** 序列化当前列状态：顺序即数组序 */
  const serialize = (): PersistedColumn[] =>
    columnChecks.value.map((c) => {
      const item: PersistedColumn = { key: getColumnKey(c), visible: getColumnVisibility(c) }
      if (c.width != null && c.width !== '') item.width = c.width
      return item
    })

  /** 将保存的配置合并进出厂默认列（兼容代码侧新增/删除列的演进） */
  const snapshot = () => JSON.stringify(serialize())
  const defaults = snapshot()
  let baseline = defaults

  const merge = (saved: PersistedColumn[]): ColumnOption[] =>
    mergePersistedColumns(saved, columnsFactory())

  /** 拉取后端配置并应用 */
  const load = async () => {
    if (!validTableKey) return
    const mine = ++operationSeq
    const columnsAtStart = baseline
    applying = true
    try {
      const record = await fetchGetTableColumn(tableKey)
      if (mine !== operationSeq || !record?.configJson) return
      const saved: unknown = JSON.parse(record.configJson)
      if (!Array.isArray(saved) || !saved.length) return
      // 用户在请求期间已经调整过列时，迟到的旧配置不得覆盖本地操作。
      if (snapshot() !== columnsAtStart) return
      setColumns(merge(saved))
      baseline = snapshot()
      await nextTick()
    } catch (e) {
      console.warn('[表格列配置] 加载失败', e)
    } finally {
      if (mine === operationSeq) {
        applying = false
        if (snapshot() !== baseline) save()
      }
    }
  }

  /** 防抖保存 */
  // 保存与恢复共用同一写入顺序。失败不会阻塞后续操作，基线仅在保存成功后推进。
  let pendingWrite: Promise<void> | undefined
  let pendingValue: string | undefined
  const enqueueWrite = (write: () => Promise<void>, value?: string) => {
    const next = pendingWrite ? pendingWrite.then(write, write) : write()
    pendingWrite = next
    pendingValue = value
    const release = () => {
      if (pendingWrite !== next) return
      pendingWrite = undefined
      pendingValue = undefined
    }
    void next.then(release, release)
    return next
  }

  let timer: ReturnType<typeof setTimeout> | null = null
  const flushSave = () => {
    if (timer) {
      clearTimeout(timer)
      timer = null
    }
    if (!validTableKey) return
    const value = snapshot()
    if (value === (pendingValue ?? baseline)) return
    enqueueWrite(async () => {
      await fetchSaveTableColumn(tableKey, value)
      // 写入严格串行，即使后续重置已排队，这仍是最近一次成功持久化的值。
      baseline = value
    }, value).catch((e) => console.warn('[表格列配置] 保存失败', e))
  }
  const save = () => {
    if (applying || !validTableKey) return
    if (timer) clearTimeout(timer)
    timer = setTimeout(flushSave, debounce)
  }

  // 列状态变化即保存（顺序 / 显隐 / 列宽）
  watch(columnChecks, save, { deep: true })

  // 卸载时兜底 flush 未决的防抖保存，避免改动后 debounce 窗内立即离开路由丢失最后一次
  onScopeDispose(() => {
    disposed = true
    operationSeq++
    // 加载或恢复期间以及本轮 watch 执行前的本地修改也需要保存。
    flushSave()
  })

  /** 恢复默认：删后端记录成功后才回出厂默认列 */
  const resetToDefault = async () => {
    if (disposed) return
    if (!validTableKey) {
      resetColumns()
      return
    }
    const mine = ++operationSeq
    if (timer) {
      clearTimeout(timer)
      timer = null
    }
    const columnsAtStart = snapshot()
    applying = true
    try {
      // 重置未决时，卸载不应把即将被重置的列再写回去。
      await enqueueWrite(async () => {
        await fetchResetTableColumn(tableKey)
        baseline = defaults
      }, columnsAtStart)
      if (mine !== operationSeq || snapshot() !== columnsAtStart) return
      resetColumns()
      baseline = snapshot()
      await nextTick()
    } catch (error) {
      // 若等待重置时已经卸载，失败后补做被挂起的兜底保存。
      if (disposed && !pendingWrite) flushSave()
      throw error
    } finally {
      if (mine === operationSeq) {
        applying = false
        if (snapshot() !== baseline) save()
      }
    }
  }

  /** el-table 表头拖拽结束：写回列宽（经 setColumns 保证与顺序一致） */
  const onHeaderDragend = (newWidth: number, _oldWidth: number, column: { property?: string }) => {
    const key = column?.property
    if (disposed || !key || !Number.isFinite(newWidth) || newWidth <= 0) return
    setColumns(
      columnChecks.value.map((c) =>
        getColumnKey(c) === key ? { ...c, width: newWidth } : { ...c }
      )
    )
  }

  load()

  return { resetToDefault, onHeaderDragend }
}
