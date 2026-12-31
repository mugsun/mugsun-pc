import request from '@/utils/http'

export interface WorkbenchChartItem {
  name: string
  key?: string | null
  value?: number | null
}

export interface WorkbenchActivityDay {
  date: string
  loginCount?: number | null
  operCount?: number | null
}

export interface WorkbenchLastLogin {
  loginTime?: string
  ip?: string
  loginLocation?: string
  browser?: string
  os?: string
}

export interface WorkbenchRecentOp {
  title?: string
  requestMethod?: string
  status?: number
  duration?: number
  createTime?: string
}

export type ActivityDays = 7 | 14 | 30

export interface WorkbenchOverview {
  activityDays?: number
  pendingTodoCount?: number
  unreadNoticeCount?: number
  userCount?: number | null
  deptCount?: number | null
  roleCount?: number | null
  todoCount?: number | null
  noticeUnread?: number | null
  todayLoginCount?: number | null
  todayOperCount?: number | null
  /** 日志服务是否可用（Cloud 跨服务熔断降级时为 false，前端显式展示降级态而非 0/无数据） */
  logAvailable?: boolean | null
  currentTenantId?: string | null
  currentTenantName?: string | null
  tenantViewAll?: boolean
  myLastLogin?: WorkbenchLastLogin | null
  myRecentOps?: WorkbenchRecentOp[]
  charts?: {
    userStatus?: WorkbenchChartItem[]
    tenantUser?: WorkbenchChartItem[]
    deptUser?: WorkbenchChartItem[]
    activity7d?: WorkbenchActivityDay[]
  }
}

/** 工作台概览：统计计数 + 图表聚合数据 + 个人动态 */
export function fetchWorkbenchOverview(days?: ActivityDays) {
  return request.get<WorkbenchOverview>({ url: '/api/system/workbench/overview', params: { days } })
}

/** 当前用户快捷入口 JSON（无则 null） */
export function fetchWorkbenchShortcuts() {
  return request.get<string | null>({ url: '/api/system/workbench/shortcuts' })
}

/** 保存当前用户快捷入口（原子 upsert） */
export function saveWorkbenchShortcuts(configJson: string) {
  return request.post<void>({
    url: '/api/system/workbench/shortcuts',
    data: { configJson },
    showSuccessMessage: true
  })
}
