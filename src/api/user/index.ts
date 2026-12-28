import i18n, { $t } from '@/locales'
import request from '@/utils/http'
import type { UserPage, UserPageQuery, UserForm, UserVO, UserQuery, UserImportResult } from './type'

const tOr = (key: string, fallback: string): string => (i18n.global.te(key) ? $t(key) : fallback)

/** 用户分页（强类型：返回 openapi 生成的 PageSysUser） */
export function fetchUserPage(params: UserPageQuery) {
  return request.get<UserPage>({ url: '/api/system/user/page', params })
}

/** 用户详情 */
export function fetchUserDetail(id: number | string) {
  return request.get<UserVO>({ url: '/api/system/user/detail', params: { id } })
}

/** 新建且未填密时响应带 initialPassword（一次性口令，仅此一次） */
export interface SaveUserResult {
  initialPassword?: string
}

/** 保存用户（新增/编辑同端点） */
export function saveUser(data: UserForm, opts: { showSuccessMessage?: boolean } = {}) {
  return request.post<SaveUserResult | null>({
    url: '/api/system/user/submit',
    data,
    showSuccessMessage: opts.showSuccessMessage ?? true
  })
}

/** 删除用户（批量 id 数组） */
export function removeUser(ids: Array<number | string>) {
  return request.post<void>({ url: '/api/system/user/remove', data: ids, showSuccessMessage: true })
}

/** 启用/停用用户 */
export function updateUserStatus(id: number | string, status: number) {
  return request.post<void>({ url: '/api/system/user/status', data: { id, status } })
}

/** 管理员锁定账号。minutes 为空则一直锁定到解锁。 */
export function lockUser(data: { id: string; reason: string; minutes?: number }) {
  return request.post<void>({ url: '/api/system/user/lock', data })
}

/** 解锁。传 lockKey 或 id。 */
export function unlockUser(data: { lockKey?: string; id?: string }) {
  return request.post<void>({ url: '/api/system/user/unlock', data })
}

/** 当前租户锁定中的账号 */
export function fetchUserLocks() {
  return request.get<
    Array<{
      lockKey: string
      username: string
      reason: string
      operator: string
      permanent: boolean
      remainMinutes: number | null
    }>
  >({ url: '/api/system/user/locks' })
}

/** 重置口令结果行（一次性口令仅响应返回） */
export interface ResetPasswordItem {
  id: number | string
  username: string
  initialPassword: string
}

/** 重置为一次性随机口令（批量 id 数组；口令仅响应返回一次） */
export function resetUserPassword(ids: Array<number | string>) {
  return request.post<ResetPasswordItem[]>({ url: '/api/system/user/reset-password', data: ids })
}

/** 用户已授权角色 id（回显） */
export function fetchUserRoleIds(userId: number | string) {
  return request.get<Array<number | string>>({
    url: '/api/system/user/role-ids',
    params: { userId }
  })
}

/** 用户授权角色（body 信封 {userId, roleIds}） */
export function grantUser(userId: number | string, roleIds: Array<number | string>) {
  return request.post<void>({ url: '/api/system/user/grant', data: { userId, roleIds } })
}

/** 导出用户（按查询条件，授权流式下载；手机号由后端按字段级权限裁决明文/脱敏） */
export function exportUser(params?: UserQuery) {
  return request.download({
    url: '/api/system/user/export',
    params,
    filename: tOr('pages.system.user.exportFilename', '用户数据.xlsx')
  })
}

/** 下载用户导入模板（表头 + 一行示例） */
export function downloadUserImportTemplate() {
  return request.download({
    url: '/api/system/user/import-template',
    filename: tOr('pages.system.user.importTemplateFilename', '用户导入模板.xlsx')
  })
}

/** 导入用户（multipart 上传；updateSupport=true 覆盖更新已存在账号，返回成败明细） */
export function importUser(file: File, updateSupport: boolean) {
  const form = new FormData()
  form.append('file', file)
  form.append('updateSupport', String(updateSupport))
  return request.post<UserImportResult>({ url: '/api/system/user/import', data: form })
}

/** 切换是否主管（is_leader 0↔1）；须走 query（后端 @RequestParam，不可被 http 层 params→body 转换） */
export function setUserLeader(userId: number | string) {
  return request.post<void>({ url: `/api/system/user/set-leader?userId=${userId}` })
}

/** 当前用户的直属主管信息 */
export function fetchLeaderInfo(userId: number | string) {
  return request.get<UserVO[]>({
    url: '/api/system/user/leader-info',
    params: { userId }
  })
}

/** 主管候选列表（is_leader=1，供选直属主管） */
export function fetchLeaderList(realName?: string) {
  return request.get<Array<{ value: number | string; label: string; realName?: string }>>({
    url: '/api/system/user/leader-list',
    params: realName ? { realName } : undefined
  })
}
