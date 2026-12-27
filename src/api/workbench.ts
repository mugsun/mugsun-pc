import request from '@/utils/http'

export interface WorkbenchChartItem {
  name: string
  key?: string | null
  value: number
}

export interface WorkbenchActivityDay {
  date: string
  loginCount: number
  operCount: number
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

export interface WorkbenchOverview {
  userCount?: number
  deptCount?: number
  roleCount?: number
  todoCount?: number
  noticeUnread?: number
  todayLoginCount?: number
  todayOperCount?: number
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
export function fetchWorkbenchOverview() {
  return request.get<WorkbenchOverview>({ url: '/api/system/workbench/overview' })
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
