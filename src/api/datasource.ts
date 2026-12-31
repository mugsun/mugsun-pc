import request from '@/utils/http'

// ===== 租户独立数据源配置 =====
export function fetchTenantDatasourcePage(params: ApiPageQuery & { tenantCode?: string }) {
  return request.get<ApiPageResult<ApiRow<'SysTenantDatasource'>>>({
    url: '/api/system/tenant-datasource/page',
    params
  })
}
export function fetchSubmitTenantDatasource(data: ApiEntity<'SysTenantDatasource'>) {
  return request.post<void>({ url: '/api/system/tenant-datasource/submit', data })
}
export function fetchTestTenantDatasource(data: ApiEntity<'SysTenantDatasource'>) {
  return request.post<void>({
    url: '/api/system/tenant-datasource/test',
    data,
    showSuccessMessage: true
  })
}
export function fetchRemoveTenantDatasource(ids: (number | string)[] | number | string) {
  return request.post<void>({
    url: '/api/system/tenant-datasource/remove',
    data: Array.isArray(ids) ? ids : [ids]
  })
}

// ===== 演示业务：客户（按租户数据源路由） =====
export function fetchCustomerPage(params: ApiPageQuery & { name?: string }) {
  return request.get<ApiPageResult<ApiRow<'BizCustomer'>>>({
    url: '/api/system/customer/page',
    params
  })
}
export function fetchSubmitCustomer(data: ApiEntity<'BizCustomer'>) {
  return request.post<void>({ url: '/api/system/customer/submit', data, showSuccessMessage: true })
}
export function fetchRemoveCustomer(ids: (number | string)[] | number | string) {
  return request.post<void>({
    url: '/api/system/customer/remove',
    data: Array.isArray(ids) ? ids : [ids],
    showSuccessMessage: true
  })
}
