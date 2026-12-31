import request from '@/utils/http'

type DataScopePage = ApiPageResult<ApiRow<'SysDataScope'>>

export function fetchDataScopePage(params: ApiPageQuery & { name?: string }) {
  return request.get<DataScopePage & { data?: DataScopePage }>({
    url: '/api/system/data-scope/page',
    params
  })
}

type EffectiveScope = { table: string; deptColumn: string; userColumn: string; scopeType: number }

export function fetchDataScopeEffective() {
  return request.get<EffectiveScope[] | { data?: EffectiveScope[] }>({
    url: '/api/system/data-scope/effective'
  })
}

export function fetchSaveDataScope(data: ApiEntity<'SysDataScope'>) {
  return request.post<void>({
    url: '/api/system/data-scope/submit',
    data,
    showSuccessMessage: true
  })
}

export function fetchRemoveDataScope(ids: Array<string | number>) {
  return request.post<void>({
    url: '/api/system/data-scope/remove',
    data: ids,
    showSuccessMessage: true
  })
}
