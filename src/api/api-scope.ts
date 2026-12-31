import request from '@/utils/http'

export function fetchApiScopePage(
  params: ApiPageQuery & { name?: string; scopeType?: number; status?: number }
) {
  return request.get<ApiPageResult<ApiRow<'SysApiScope'>>>({
    url: '/api/system/api-scope/page',
    params
  })
}

export function fetchSaveApiScope(data: ApiEntity<'SysApiScope'>) {
  return request.post<void>({ url: '/api/system/api-scope/submit', data, showSuccessMessage: true })
}

export function fetchRemoveApiScope(ids: Array<string | number>) {
  return request.post<void>({
    url: '/api/system/api-scope/remove',
    data: ids,
    showSuccessMessage: true
  })
}

export function fetchApiScopeRoles(id: string | number) {
  return request.get<{
    roles: Array<{ id: string; roleName: string; roleCode: string }>
    checked: string[]
  }>({
    url: '/api/system/api-scope/roles',
    params: { id }
  })
}

export function fetchGrantApiScope(id: string | number, roleIds: string[]) {
  return request.post<void>({
    url: '/api/system/api-scope/grant',
    data: { id, roleIds },
    showSuccessMessage: true
  })
}
