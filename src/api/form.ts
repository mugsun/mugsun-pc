import request from '@/utils/http'

// ===== 低代码表单 =====
export function fetchFormPage(params: ApiPageQuery & { name?: string; status?: number }) {
  return request.get<ApiPageResult<ApiRow<'SysForm'>>>({ url: '/api/system/form/page', params })
}
export function fetchFormDetail(id: number | string) {
  return request.get<ApiEntity<'SysForm'>>({ url: '/api/system/form/detail', params: { id } })
}
export function fetchFormByKey(formKey: string) {
  return request.get<ApiEntity<'SysForm'>>({
    url: `/api/system/form/by-key/${encodeURIComponent(formKey)}`
  })
}
/** 保存表单设计（schema + option） */
export function fetchSubmitForm(data: ApiEntity<'SysForm'>) {
  return request.post<void>({ url: '/api/system/form/submit', data, showSuccessMessage: true })
}
export function fetchRemoveForm(ids: (number | string)[] | number | string) {
  return request.post<void>({
    url: '/api/system/form/remove',
    data: Array.isArray(ids) ? ids : [ids],
    showSuccessMessage: true
  })
}
/** 运行时填报：保存填报数据 */
export function fetchSubmitFormData(formKey: string, data: ApiRecord) {
  return request.post<void>({
    url: `/api/system/form/submit-data/${encodeURIComponent(formKey)}`,
    data,
    showSuccessMessage: true
  })
}
/** 填报记录 */
export function fetchFormData(formKey: string, params: ApiPageQuery) {
  return request.get<ApiPageResult<ApiRow<'SysFormData'>>>({
    url: `/api/system/form/data/${encodeURIComponent(formKey)}`,
    params
  })
}
