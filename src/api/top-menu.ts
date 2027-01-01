import request from '@/utils/http'

export type MenuGrantNode = {
  id: ApiId
  label?: string
  menuName: string
  children?: MenuGrantNode[]
}

export function fetchTopMenuPage(params: ApiPageQuery & { name?: string; code?: string }) {
  return request.get<ApiPageResult<ApiRow<'SysTopMenu'>>>({
    url: '/api/system/top-menu/page',
    params
  })
}

export function fetchSaveTopMenu(data: ApiEntity<'SysTopMenu'>) {
  return request.post<void>({ url: '/api/system/top-menu/submit', data, showSuccessMessage: true })
}

export function fetchRemoveTopMenu(ids: Array<string | number>) {
  return request.post<void>({
    url: '/api/system/top-menu/remove',
    data: ids,
    showSuccessMessage: true
  })
}

export function fetchTopMenuGrant(id: string | number) {
  return request.get<{ tree: MenuGrantNode[]; checked: string[] }>({
    url: '/api/system/top-menu/menus',
    params: { id }
  })
}

export function fetchGrantTopMenu(id: string | number, menuIds: Array<string | number>) {
  return request.post<void>({
    url: '/api/system/top-menu/grant',
    data: { id, menuIds },
    showSuccessMessage: true
  })
}

export function fetchTopMenuHome(id: string | number) {
  return request.post<void>({
    url: '/api/system/top-menu/home',
    data: { id },
    showSuccessMessage: true
  })
}

export interface TopMenuScheme {
  id: string
  name: string
  code: string
  icon?: string
  path?: string
  home: boolean
  menuIds: string[]
}

export function fetchMyTopMenus() {
  return request.get<TopMenuScheme[]>({ url: '/api/system/top-menu/mine', skipCancel: true })
}
