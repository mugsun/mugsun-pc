import request from '@/utils/http'

export function fetchNotifyChannelPage(params: ApiPageQuery & { name?: string }) {
  return request.get<ApiPageResult<ApiRow<'SysNotifyChannel'>>>({
    url: '/api/system/notify/channel/page',
    params
  })
}
export function fetchSaveNotifyChannel(data: ApiEntity<'SysNotifyChannel'>) {
  return request.post<void>({
    url: '/api/system/notify/channel/submit',
    data,
    showSuccessMessage: true
  })
}
export function fetchRemoveNotifyChannel(ids: (number | string)[]) {
  return request.post<void>({
    url: '/api/system/notify/channel/remove',
    data: ids,
    showSuccessMessage: true
  })
}

export function fetchNotifyTemplatePage(params: ApiPageQuery & { name?: string }) {
  return request.get<ApiPageResult<ApiRow<'SysNotifyTemplate'>>>({
    url: '/api/system/notify/template/page',
    params
  })
}
export function fetchSaveNotifyTemplate(data: ApiEntity<'SysNotifyTemplate'>) {
  return request.post<void>({
    url: '/api/system/notify/template/submit',
    data,
    showSuccessMessage: true
  })
}
export function fetchRemoveNotifyTemplate(ids: (number | string)[]) {
  return request.post<void>({
    url: '/api/system/notify/template/remove',
    data: ids,
    showSuccessMessage: true
  })
}
