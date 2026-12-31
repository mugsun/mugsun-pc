import type { InjectionKey, ShallowRef } from 'vue'
import type { TableInstance } from 'element-plus'
import type { useTableColumnPersist } from '@/hooks/core/useTableColumnPersist'

export type SelectionTable = Pick<TableInstance, 'clearSelection' | 'toggleRowSelection'>

/** 只接管使用同一份数据/列的表格，防止弹窗里的嵌套表格改写主表。 */
interface TableWorkbench extends Partial<ReturnType<typeof useTableColumnPersist>> {
  ownsData: (data: unknown) => boolean
  ownsColumns: (columns: unknown) => boolean
  selectionTable: ShallowRef<SelectionTable | undefined>
  handleSelectionChange: (rows: Record<string, unknown>[]) => void
  shortcuts: boolean
}

export const tableWorkbenchKey: InjectionKey<TableWorkbench> = Symbol('tableWorkbench')
