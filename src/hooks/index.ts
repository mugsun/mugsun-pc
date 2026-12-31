// 通用功能集合
export { useCommon } from './core/useCommon'

// 应用模式
export { useAppMode } from './core/useAppMode'

// 权限控制
export { useAuth } from './core/useAuth'

// 字典运行时
export { useDict } from './core/useDict'

// 表格数据管理方案
export { useTable, type UseTableSyncUrlOptions } from './core/useTable'

// 页面级 CRUD 一体封装
export {
  useCrud,
  type UseCrudOptions,
  type CrudShortcuts,
  type CrudBulkResult,
  type CrudRow
} from './core/useCrud'

// 表格列配置管理
export { useTableColumns } from './core/useTableColumns'

// 主题相关
export { useTheme } from './core/useTheme'

// 礼花+文字滚动
export { useCeremony } from './core/useCeremony'

// 顶栏快速入口
export { useFastEnter } from './core/useFastEnter'

// 顶栏功能管理
export { useHeaderBar } from './core/useHeaderBar'

// 图表相关
export { useChart, useChartComponent, useChartOps } from './core/useChart'

// 布局高度
export { useLayoutHeight, useAutoLayoutHeight } from './core/useLayoutHeight'

// 用户选择器远程搜索（成千账号场景不下全量）
export { useUserSelectSearch } from './core/useUserSelectSearch'

// 异步会话原语
export {
  useAsyncSession,
  type AsyncSession,
  type AsyncSessionContext,
  type AsyncSessionRunOptions,
  type AsyncSessionStatus
} from './core/useAsyncSession'

// 编辑实体会话原语
export {
  useEntityEditSession,
  type EntityEditSession,
  type EntityEditSessionStatus,
  type EntityLoader,
  type EntitySaver
} from './core/useEntityEditSession'

// 高危操作计划原语
export {
  useDangerousActionPlan,
  type DangerousActionContext,
  type DangerousActionExecuteOptions,
  type DangerousActionPlan,
  type DangerousActionPlanInput,
  type DangerousActionPlanSnapshot,
  type DangerousActionResult,
  type DangerousActionRunner
} from './core/useDangerousActionPlan'
