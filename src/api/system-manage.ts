import request from '@/utils/http'
import { TRACE_HEADER } from '@/utils/http/traceId'
import i18n, { $t } from '@/locales'
import { AppRouteRecord } from '@/types/router'
import type { MenuTreeNode } from './menu'

export type DeptTreeNode = Omit<ApiEntity<'SysDept'>, 'children'> & { children?: DeptTreeNode[] }
export type GenDatasource = {
  id?: ApiId
  name?: string
  driver?: string
  url?: string
  dsName?: string
  jdbcUrl?: string
  username?: string
  password?: string
  connectStatus?: number
  connectMsg?: string
  status?: number
  remark?: string
}
export type GenScheme = {
  id?: ApiId
  schemeName?: string
  schemeCode?: string
  basePackage?: string
  moduleName?: string
  author?: string
  tablePrefix?: string
  parentMenuId?: ApiId
  status?: number
  remark?: string
}
export type GenMeta = {
  table: ApiEntity<'GenTable'>
  columns: (ApiEntity<'GenColumn'> & { columnName: string })[]
}
export type OnlineRow = ApiRecord & { id?: ApiId }
export type FlowDefinition = {
  id: ApiId
  flowCode: string
  flowName: string
  version: string | number
  formKey?: string
  formSchema?: string
  isPublish: number
  status: number
  createTime?: string
}
export type FlowNode = { nodeCode: string; nodeName: string }
export type FlowTask = {
  id?: ApiId
  taskId: ApiId
  instanceId: ApiId
  flowName: string
  businessId?: string
  nodeCode?: string
  nodeName?: string
  flowStatus?: string | number
  createTime?: string
}
export type FlowHistory = FlowTask & {
  message?: string
  skipType?: string
  handler?: string
  approver?: string
  aiTrace?: {
    runId?: ApiId
    aiFlowId?: ApiId
    durationMs?: number
    errorCode?: string
    errorMsg?: string
    inputSummary?: string
    output?: { ai_summary?: string; ai_pass?: boolean; ai_reason?: string }
  }
}
export type FlowForm = {
  taskId?: ApiId
  instanceId?: ApiId
  option?: string
  data?: ApiRecord
  fieldPerms?: Record<string, 'READ' | 'WRITE' | 'NONE'>
} & ({ hasForm: true; schema: string } | { hasForm?: false; schema?: string })
export type JobServer = {
  id?: ApiId
  serverName?: string
  serverUrl?: string
  appName?: string
  password?: string
  syncStatus?: number
  remark?: string
}
export type ReportPoint = { name: string; value: number | string }
export type OnlineSession = {
  stale?: boolean | 0 | 1
  loginId: ApiId
  username: string
  nickname?: string
  deviceType?: string
  ip?: string
  loginTime?: string
  tokenMask?: string
  userAgent?: string
}

const tOr = (key: string, fallback: string): string => (i18n.global.te(key) ? $t(key) : fallback)

// 用户域 → @/api/user，角色域 → @/api/role，字典域 → @/api/dict（均使用 OpenAPI 生成类型）
// ===== 部门 =====
export function fetchDeptTree(params?: ApiPageQuery & { deptName?: string; fullName?: string }) {
  return request.get<DeptTreeNode[]>({ url: '/api/system/dept/tree', params })
}
/** 用户、角色表单的部门树。管理页仍走 /tree。 */
export function fetchDeptOptions() {
  return request.get<DeptTreeNode[]>({ url: '/api/system/dept/options' })
}
export function fetchDeptSelect() {
  return request.get<Array<{ label: string; value: string }>>({ url: '/api/system/dept/select' })
}
export function fetchDeptLeaders(keyword?: string) {
  return request.get<Array<{ label: string; value: string }>>({
    url: '/api/system/dept/leaders',
    params: keyword ? { keyword } : undefined
  })
}
export function fetchSaveDept(data: ApiEntity<'SysDept'>) {
  return request.post<void>({ url: '/api/system/dept/submit', data })
}
export function fetchRemoveDept(ids: (number | string)[] | number | string) {
  return request.post<void>({
    url: '/api/system/dept/remove',
    data: Array.isArray(ids) ? ids : [ids]
  })
}

// ===== 岗位 =====
export function fetchGetPostList(
  params: ApiPageQuery & { postName?: string; postCode?: string; category?: string }
) {
  return request.get<ApiPageResult<ApiRow<'SysPost'>>>({ url: '/api/system/post/page', params })
}
/** 岗位下拉选项（value=id / label=岗位名） */
export function fetchPostSelect() {
  return request.get<Array<{ label: string; value: number }>>({ url: '/api/system/post/select' })
}
export function fetchSavePost(data: ApiEntity<'SysPost'>) {
  return request.post<void>({ url: '/api/system/post/submit', data })
}
export function fetchRemovePost(ids: (number | string)[] | number | string) {
  return request.post<void>({
    url: '/api/system/post/remove',
    data: Array.isArray(ids) ? ids : [ids]
  })
}

// 获取角色列表
// ===== 角色 =====（CRUD/授权/下拉已迁至 @/api/role）
// 菜单树
export function fetchMenuTree() {
  return request.get<MenuTreeNode[]>({ url: '/api/system/menu/tree' })
}
export function fetchSaveMenu(data: ApiEntity<'SysMenu'>) {
  return request.post<void>({ url: '/api/system/menu/submit', data })
}
export function fetchRemoveMenu(ids: (number | string)[] | number | string) {
  return request.post<void>({
    url: '/api/system/menu/remove',
    data: Array.isArray(ids) ? ids : [ids]
  })
}

// ===== 参数 =====
export function fetchParamPage(
  params?: ApiPageQuery & { paramName?: string; paramKey?: string; paramValue?: string }
) {
  return request.get<ApiPageResult<ApiRow<'SysParam'>>>({
    url: '/api/system/param/page',
    params
  })
}
export function fetchSaveParam(data: ApiEntity<'SysParam'>) {
  return request.post<void>({ url: '/api/system/param/submit', data })
}
export function fetchRemoveParam(ids: (number | string)[] | number | string) {
  return request.post<void>({
    url: '/api/system/param/remove',
    data: Array.isArray(ids) ? ids : [ids]
  })
}

// ===== 邮件模板 =====
export function fetchMailTemplatePage(params: ApiPageQuery & { name?: string; code?: string }) {
  return request.get<ApiPageResult<ApiRow<'SysMailTemplate'>>>({
    url: '/api/system/mail-template/page',
    params
  })
}
export function fetchSaveMailTemplate(data: ApiEntity<'SysMailTemplate'>) {
  return request.post<void>({
    url: '/api/system/mail-template/submit',
    data,
    showSuccessMessage: true
  })
}
export function fetchRemoveMailTemplate(ids: (number | string)[] | number | string) {
  return request.post<void>({
    url: '/api/system/mail-template/remove',
    data: Array.isArray(ids) ? ids : [ids],
    showSuccessMessage: true
  })
}
export function fetchSendTestMail(data: { code: string; to: string; params?: ApiRecord }) {
  return request.post<string>({ url: '/api/system/mail-template/send-test', data })
}

export function fetchSerialNumberPage(params: ApiPageQuery & { name?: string; code?: string }) {
  return request.get<ApiPageResult<ApiRow<'SysSerialNumber'>>>({
    url: '/api/system/serial-number/page',
    params
  })
}
export function fetchSaveSerialNumber(data: ApiEntity<'SysSerialNumber'>) {
  return request.post<void>({
    url: '/api/system/serial-number/submit',
    data,
    showSuccessMessage: true
  })
}
export function fetchRemoveSerialNumber(ids: (number | string)[] | number | string) {
  return request.post<void>({
    url: '/api/system/serial-number/remove',
    data: Array.isArray(ids) ? ids : [ids],
    showSuccessMessage: true
  })
}
export function fetchGenerateSerialNumber(code: string, count: number) {
  return request.post<string[]>({
    url: `/api/system/serial-number/generate?code=${encodeURIComponent(code)}&count=${count}`,
    data: {},
    showSuccessMessage: true
  })
}
export function fetchSerialNumberRecords(params: ApiPageQuery & { code?: string }) {
  return request.get<ApiPageResult<ApiRow<'SysSerialNumberRecord'>>>({
    url: '/api/system/serial-number/record/page',
    params
  })
}

// ===== 系统字典 / 业务字典 =====（树/批量/CRUD 已迁至 @/api/dict）

// ===== 租户 =====
export function fetchTenantList(
  params?: ApiPageQuery & { tenantName?: string; tenantCode?: string; status?: number }
) {
  return request.get<(ApiRow<'SysTenant'> & { tenantId?: string })[]>({
    url: '/api/system/tenant/list',
    params
  })
}
/** 创建租户：返回编号与管理员一次性口令（仅此一次） */
export interface CreateTenantResult {
  tenantCode: string
  initialPassword: string
}

export function fetchCreateTenant(data: ApiEntity<'SysTenant'>) {
  return request.post<CreateTenantResult>({ url: '/api/system/tenant/create', data })
}
export function fetchRemoveTenant(ids: (number | string)[] | number | string) {
  return request.post<void>({
    url: '/api/system/tenant/remove',
    data: Array.isArray(ids) ? ids : [ids]
  })
}
export function fetchUpdateTenant(data: ApiEntity<'SysTenant'>) {
  return request.post<void>({ url: '/api/system/tenant/update', data })
}

/** 租户验证码开关与启用题型（仅平台超管）；types 缺省不改，[] 恢复平台默认。响应 data.warning 为后端提示文案 */
export function fetchTenantCaptcha(
  data: {
    id: number | string
    enabled: boolean
    types?: string[] | null
  },
  opts: { traceId?: string } = {}
) {
  // 失败不弹 toast，弹窗内显示错误提示；traceId 进 X-Trace-Id 头，即提示里的错误编号
  return request.post<{ warning?: string } | null>({
    url: '/api/system/tenant/captcha',
    data,
    showErrorMessage: false,
    headers: opts.traceId ? { [TRACE_HEADER]: opts.traceId } : undefined
  })
}

// ===== 租户套餐 =====
export function fetchTenantPackagePage(params: ApiPageQuery & { name?: string; status?: number }) {
  return request.get<ApiPageResult<ApiRow<'SysTenantPackage'>>>({
    url: '/api/system/tenant-package/page',
    params
  })
}
export function fetchTenantPackageList() {
  return request.get<ApiEntity<'SysTenantPackage'>[]>({ url: '/api/system/tenant-package/list' })
}
export function fetchSubmitTenantPackage(data: ApiEntity<'SysTenantPackage'>) {
  return request.post<void>({ url: '/api/system/tenant-package/submit', data })
}
export function fetchRemoveTenantPackage(ids: (number | string)[] | number | string) {
  return request.post<void>({
    url: '/api/system/tenant-package/remove',
    data: Array.isArray(ids) ? ids : [ids]
  })
}

// ===== 用户最终生效权限 =====
export interface EffectiveDataScopeSummary {
  roleScopes: Array<{ roleId: string | number; roleName: string; scopeType: number | null }>
  effectiveScopeTypes: number[]
  tableScopes: Array<{
    resourceCode: string | null
    tableName: string
    configuredScopeType: number
    effectiveScopeType: number | null
    effectiveScopeTypes: number[]
  }>
  restricted: boolean
  hasCustomSql: boolean
}

export interface UserEffectivePermissions {
  userId: string | number
  username: string
  nickName: string
  isSuperAdmin: boolean
  effectiveDataScope?: EffectiveDataScopeSummary | null
  roles: Array<{
    id: string | number
    roleName: string
    roleCode: string
    status: number | string
  }>
  menus: Array<{
    id: string | number
    parentId: string | number
    name: string
    path: string
    perms: string
    menuType: number | string
    sourceRoleNames: string[]
  }>
  permissions: Array<{ perm: string; menuName: string; sourceRoleNames: string[] }>
  dataScopes: Array<{
    id: string | number
    scopeName: string
    resourceCode: string
    scopeType: number | string
    sourceRoleNames: string[]
  }>
  apiScopes: Array<{
    id: string | number
    scopeName: string
    resourceCode: string
    scopePath: string
    sourceRoleNames: string[]
  }>
}

export function fetchUserEffectivePermissions(userId: string | number) {
  return request.get<UserEffectivePermissions>({
    url: `/api/system/user/${encodeURIComponent(userId)}/effective-permissions`,
    showErrorMessage: false
  })
}

// ===== 通知公告 =====
export function fetchNoticePage(
  params: ApiPageQuery & { title?: string; category?: string; beginTime?: string; endTime?: string }
) {
  return request.get<ApiPageResult<ApiRow<'SysNotice'>>>({ url: '/api/system/notice/page', params })
}
export type NoticeScope = Required<ApiEntity<'NoticeScopeItem'>>
export function fetchNoticeDetail(id: ApiId) {
  return request.get<Omit<ApiRow<'SysNotice'>, 'scopeList'> & { scopeList: NoticeScope[] }>({
    url: '/api/system/notice/detail',
    params: { id }
  })
}
export function fetchSaveNotice(data: ApiEntity<'SysNotice'>) {
  return request.post<void>({ url: '/api/system/notice/submit', data })
}
export function fetchRemoveNotice(ids: (number | string)[] | number | string) {
  return request.post<void>({
    url: '/api/system/notice/remove',
    data: Array.isArray(ids) ? ids : [ids]
  })
}
/** 某公告的阅读记录分页（谁读了/次数/首末时间） */
export function fetchNoticeReadPage(params: ApiPageQuery & { noticeId: ApiId }) {
  return request.get<ApiPageResult<ApiRow<'SysNoticeRead'>>>({
    url: '/api/system/notice/read/page',
    params
  })
}
/** 我可见的通知分页（按可见范围过滤 + 已读标记） */
export function fetchMyNoticePage(params: ApiPageQuery & { category?: string }) {
  return request.get<ApiPageResult<ApiRow<'SysNotice'>>>({
    url: '/api/system/notice/my/page',
    params
  })
}
/** 标记通知已读（幂等，首读计 UV） */
export function fetchReadNotice(noticeId: number | string) {
  return request.post<void>({ url: `/api/system/notice/read/${noticeId}` })
}
/** 我的未读通知数 */
export function fetchMyNoticeUnreadCount() {
  return request.get<number>({ url: '/api/system/notice/my/unread-count' })
}

// ===== 附件 =====
export function fetchUploadFile(file: File) {
  const form = new FormData()
  form.append('file', file)
  return request.post<ApiEntity<'SysAttach'>>({ url: '/api/system/file/upload', data: form })
}
/** 直传签发回执（supported=false 表示当前平台不支持预签名，回退 multipart） */
export interface PresignedPutResult {
  supported: boolean
  uploadUrl?: string
  headers?: Record<string, string>
  ticket?: string
  expiresIn?: number
}
/**
 * 两段式直传·签发 PUT 预签名（一次性 ticket 凭证）。
 * fileSize 必填：后端把文件大小绑进签名，没带会直接拒绝，当前存储不支持直传时也一样。
 */
export function fetchPresignedPut(data: {
  filename: string
  fileSize: number
  accessLevel?: string
}) {
  return request.post<PresignedPutResult>({ url: '/api/system/file/presigned-put', data })
}
/** 两段式直传·回填登记（ticket 一次性，fileSize 客户端上报展示值） */
export function fetchCreateAttach(data: { ticket: string; fileSize?: number }) {
  return request.post<ApiEntity<'SysAttach'>>({ url: '/api/system/file/create', data })
}
export function fetchRemoveAttach(ids: (number | string)[] | number | string) {
  return request.post<void>({
    url: '/api/system/file/remove',
    data: Array.isArray(ids) ? ids : [ids]
  })
}

// ===== 操作日志 =====
export function fetchOperLogPage(
  params: ApiPageQuery & {
    title?: string
    operator?: string
    status?: number
    beginTime?: string
    endTime?: string
  }
) {
  return request.get<ApiPageResult<ApiRow<'SysOperLog'>>>({
    url: '/api/system/oper-log/page',
    params
  })
}
/** 审计完整性验签：重算哈希链 + SM2 验签，定位首个被篡改记录（limit>0 只校最近 N 条） */
export function fetchOperLogVerify(limit?: number) {
  return request.get<{
    valid: boolean
    message: string
    tamperedId?: ApiId
    reason?: string
    verifiedBefore?: number
  }>({
    url: '/api/system/oper-log/verify',
    params: { limit },
    // 全量验签可能遍历数千条 SM3/SM2，默认 15s 易超时
    timeout: 120_000
  })
}

// ===== 访问日志 =====
export type LogTraceSource = 'oper' | 'api' | 'error' | 'usual' | 'audit'
export interface LogTraceEvent {
  source: LogTraceSource
  id: string | number
  timestamp: string
  title: string
  status: number | string | null
  durationMs: number | null
  operator: string | null
  path: string | null
  method: string | null
  summary: string | null
}
export interface LogTraceTimeline {
  traceId: string
  allowedSources?: LogTraceSource[]
  total: number
  truncated: boolean
  counts: Record<LogTraceSource, number>
  events: LogTraceEvent[]
}

export function fetchLogTraceTimeline(traceId: string) {
  return request.get<LogTraceTimeline>({
    url: `/api/system/log/trace/${encodeURIComponent(traceId)}`,
    showErrorMessage: false
  })
}

export function fetchApiLogPage(
  params: ApiPageQuery & { slow?: number; traceId?: string; uri?: string }
) {
  return request.get<ApiPageResult<ApiRow<'SysApiLog'>>>({
    url: '/api/system/api-log/page',
    params
  })
}

// ===== 错误日志 =====
export function fetchErrorLogPage(params: ApiPageQuery & { status?: number; traceId?: string }) {
  return request.get<ApiPageResult<ApiRow<'SysErrorLog'>>>({
    url: '/api/system/error-log/page',
    params
  })
}
export function fetchErrorLogDetail(id: number | string) {
  return request.get<ApiEntity<'SysErrorLog'>>({
    url: '/api/system/error-log/detail',
    params: { id }
  })
}
/** 认领处理：status 1 已处理 / 2 已忽略，附处理备注 */
export function fetchHandleErrorLog(data: { id: number | string; status: number; note?: string }) {
  return request.post<void>({ url: '/api/system/error-log/handle', data, showSuccessMessage: true })
}
export function fetchRemoveErrorLog(id: number | string) {
  return request.del<void>({
    url: '/api/system/error-log/remove',
    params: { id },
    showSuccessMessage: true
  })
}

// ===== 服务监控 =====
/** 拉取 actuator 指标明细（经 /api 代理转发；端点受 sys:monitor:list 鉴权，请求头自动携带 token；裸 micrometer JSON 无 R 信封，走 skipEnvelope 旁路） */
export function fetchActuatorMetric(name: string) {
  return request.get<{
    name: string
    description?: string
    baseUnit?: string
    measurements: { statistic: string; value: number }[]
    availableTags?: { tag: string; values: string[] }[]
  }>({ url: `/api/actuator/metrics/${name}`, skipEnvelope: true })
}
/** 在线数据库文档 markdown（在线查看 + 下载） */
export function fetchDbDoc() {
  return request.get<string>({ url: '/api/system/monitor/db-doc' })
}

// ===== 数据变更记录 =====
export function fetchDataAuditPage(
  params: ApiPageQuery & { bizTable?: string; action?: string; requestPath?: string }
) {
  return request.get<ApiPageResult<ApiRow<'SysDataAudit'>>>({
    url: '/api/system/data-audit/page',
    params
  })
}
export function fetchDataAuditDetail(params: { id: ApiId } & ApiRecord) {
  return request.get<ApiRow<'SysDataAudit'> & { bizTable: string; operatorName?: string }>({
    url: '/api/system/data-audit/detail',
    params
  })
}

// ===== 对象存储配置 =====
export function fetchOssPage(params: ApiPageQuery) {
  return request.get<ApiPageResult<ApiRow<'SysOss'>>>({ url: '/api/system/oss/page', params })
}
export function fetchSaveOss(data: ApiEntity<'SysOss'>) {
  return request.post<void>({ url: '/api/system/oss/submit', data })
}
export function fetchRemoveOss(ids: (number | string)[] | number | string) {
  return request.post<void>({
    url: '/api/system/oss/remove',
    data: Array.isArray(ids) ? ids : [ids]
  })
}
export function fetchEnableOss(id: number | string) {
  return request.post<void>({ url: `/api/system/oss/enable/${id}` })
}
export function fetchProbeOss(id: number | string) {
  return request.post<string>({ url: `/api/system/oss/probe/${id}` })
}

// ===== 短信平台配置 =====
export function fetchSmsPage(params: ApiPageQuery) {
  return request.get<ApiPageResult<ApiRow<'SysSms'>>>({ url: '/api/system/sms/page', params })
}
export function fetchSaveSms(data: ApiEntity<'SysSms'>) {
  return request.post<void>({ url: '/api/system/sms/submit', data })
}
export function fetchRemoveSms(ids: (number | string)[] | number | string) {
  return request.post<void>({
    url: '/api/system/sms/remove',
    data: Array.isArray(ids) ? ids : [ids]
  })
}
export function fetchEnableSms(id: number | string) {
  return request.post<void>({ url: `/api/system/sms/enable/${id}` })
}
export function fetchDebugSms(data: { id: number | string; phone: string }) {
  return request.post<string>({ url: '/api/system/sms/debug', data })
}

// ===== 在线代码生成 =====
export function fetchGenDatasource() {
  return request.get<GenDatasource>({ url: '/api/system/gen/datasource' })
}
export function fetchGenTables(datasourceId?: string) {
  return request.get<
    { tableName: string; tableComment?: string; name?: string; comment?: string }[]
  >({
    url: '/api/system/gen/tables',
    params: datasourceId ? { datasourceId } : {}
  })
}
export function fetchGenDatasourcePage(params: {
  pageNum: number
  pageSize: number
  name?: string
}) {
  return request.get<ApiPageResult<GenDatasource>>({
    url: '/api/system/gen-datasource/page',
    params
  })
}
export function fetchGenDatasourceOptions() {
  return request.get<Array<{ id: string; dsName: string }>>({
    url: '/api/system/gen-datasource/options'
  })
}
export function fetchSaveGenDatasource(data: GenDatasource) {
  return request.post<{ id: string; connected: boolean; message: string }>({
    url: '/api/system/gen-datasource/save',
    data
  })
}
export function fetchRemoveGenDatasource(ids: Array<string | number>) {
  return request.post<void>({
    url: '/api/system/gen-datasource/remove',
    data: { ids },
    showSuccessMessage: true
  })
}
export function fetchTestGenDatasource(id: string) {
  return request.post<{ connected: boolean; message: string }>({
    url: '/api/system/gen-datasource/test',
    data: { id }
  })
}
export function fetchGenSchemePage(params: { pageNum: number; pageSize: number; name?: string }) {
  return request.get<ApiPageResult<GenScheme>>({
    url: '/api/system/gen-scheme/page',
    params
  })
}
export function fetchEnabledGenScheme() {
  return request.get<GenScheme | null>({ url: '/api/system/gen-scheme/enabled' })
}
export function fetchSaveGenScheme(data: GenScheme) {
  return request.post<{ id: string; enabled: boolean }>({
    url: '/api/system/gen-scheme/save',
    data
  })
}
export function fetchEnableGenScheme(id: string) {
  return request.post<{ id: string; schemeName: string }>({
    url: '/api/system/gen-scheme/enable',
    data: { id }
  })
}
export function fetchRemoveGenScheme(ids: Array<string | number>) {
  return request.post<void>({
    url: '/api/system/gen-scheme/remove',
    data: { ids },
    showSuccessMessage: true
  })
}
// 元数据驱动代码生成（gen_table/gen_column）
export function fetchGenImport(data: {
  tableName: string
  moduleName?: string
  basePackage?: string
  tablePrefix?: string
  author?: string
}) {
  return request.post<number | string>({
    url: '/api/system/gen/import',
    data,
    showSuccessMessage: true
  })
}
export function fetchGenList() {
  return request.get<ApiRow<'GenTable'>[]>({ url: '/api/system/gen/list' })
}
export function fetchGenRemove(tableId: number | string) {
  return request.post<void>({
    url: `/api/system/gen/remove?tableId=${encodeURIComponent(String(tableId))}`,
    data: {},
    showSuccessMessage: true
  })
}
export function fetchGenMeta(tableId: number | string) {
  return request.get<GenMeta>({
    url: '/api/system/gen/meta',
    params: { tableId }
  })
}
export function fetchSaveGenMeta(data: GenMeta) {
  return request.post<void>({
    url: '/api/system/gen/meta/save',
    data,
    showSuccessMessage: true
  })
}
export function fetchGenSync(tableId: number | string) {
  // 后端 @RequestParam：POST 仅 params 时 axios 封装会误写入 JSON body，须走 query
  return request.post<void>({
    url: `/api/system/gen/sync?tableId=${encodeURIComponent(String(tableId))}`,
    data: {},
    showSuccessMessage: true
  })
}
export function fetchGenPreviewMeta(tableId: number | string) {
  return request.get<Record<string, string>>({
    url: '/api/system/gen/preview-meta',
    params: { tableId }
  })
}
export function downloadGenZip(tableId: number | string) {
  return request.download({
    url: '/api/system/gen/download',
    params: { tableId },
    filename: `mugsun-gen-${tableId}.zip`
  })
}
// 在线（低代码）运行时表单
export function fetchOnlineForms() {
  return request.get<ApiRow<'GenTable'>[]>({ url: '/api/system/online-form/forms' })
}
export function fetchOnlineMeta(tableId: number | string) {
  return request.get<GenMeta>({
    url: '/api/system/online-form/meta',
    params: { tableId }
  })
}
export function fetchOnlineData(tableId: number | string, params: ApiPageQuery) {
  return request.get<ApiPageResult<OnlineRow>>({
    url: '/api/system/online-form/page',
    params: { tableId, ...params }
  })
}
export function fetchOnlineDetail(tableId: number | string, id: number | string) {
  return request.get<OnlineRow>({ url: '/api/system/online-form/detail', params: { tableId, id } })
}
export function fetchOnlineSave(tableId: number | string, data: OnlineRow) {
  return request.post<void>({
    url: '/api/system/online-form/save',
    params: { tableId },
    data,
    showSuccessMessage: true
  })
}
export function fetchOnlineRemove(tableId: number | string, ids: (number | string)[]) {
  return request.post<void>({
    url: '/api/system/online-form/remove',
    params: { tableId },
    data: ids,
    showSuccessMessage: true
  })
}

// 动态建表 / AI 辅助建模（data:{} 保 params 留在 query，供 @RequestParam 绑定）
export function fetchDdlPreview(tableId: number | string, force = false) {
  return request.get<string[]>({ url: '/api/system/gen/ddl/preview', params: { tableId, force } })
}
export function fetchDdlCreate(tableId: number | string) {
  return request.post<void>({ url: '/api/system/gen/ddl/create', params: { tableId }, data: {} })
}
export function fetchDdlSync(tableId: number | string, force = false, showSuccessMessage = false) {
  return request.post<void>({
    url: '/api/system/gen/ddl/sync',
    params: { tableId, force },
    data: {},
    showSuccessMessage
  })
}
export function fetchAiDraft(description: string) {
  return request.post<GenMeta>({
    url: '/api/system/gen/ai/draft',
    data: { description }
  })
}
export function fetchAiConfirm(data: GenMeta & { build: boolean }) {
  return request.post<number | string>({ url: '/api/system/gen/ai/confirm', data })
}

// ===== 工作流治理 =====
export function fetchFlowDefinitions() {
  return request.get<FlowDefinition[]>({ url: '/api/system/flow/definitions' })
}
export function fetchFlowDeploy() {
  return request.post<string>({ url: '/api/system/flow/deploy' })
}
export function fetchFlowStart(businessId: string) {
  return request.post<string>({ url: `/api/system/flow/start/${encodeURIComponent(businessId)}` })
}
/**
 * 发起、办理的等待时间。流程里下一个节点是 AI 预审时，服务端要等模型答完才答复：一个 AI 节点默认等 120 秒、最长 300 秒
 * （AiApprovalConstants）。比 nginx 转发接口的等待上限（300 秒）略短，这样等不到时是页面自己先停下来。
 */
export const FLOW_ACTION_TIMEOUT = 290_000

export function fetchLeaveStart(data: {
  businessId: string
  startTime: string
  endTime: string
  reason: string
}) {
  return request.post<string>({
    url: '/api/system/flow/leave/start',
    data,
    timeout: FLOW_ACTION_TIMEOUT,
    noAnswerYetMessage: $t('pages.system.flowDef.msgStartNoAnswer')
  })
}
/** 图形设计部署：结构化设计生成 warm-flow 定义并发布 */
export function fetchFlowDesign(
  data: Omit<ApiSchema<'FlowDesign'>, 'formKey'> & { formKey?: string | null }
) {
  return request.post<number>({ url: '/api/system/flow/design', data })
}
/** 图形流程部署：递归节点树（条件分支/并行/会签）翻译并发布 */
export function fetchFlowDesignGraph(
  data: Omit<ApiSchema<'GraphDesign'>, 'formKey' | 'category'> & {
    formKey?: string | null
    category?: string | null
  }
) {
  return request.post<number>({ url: '/api/system/flow/design-graph', data })
}
/** 定义管理：发布/取消发布/启用/停用/复制新版本/删除 */
export function fetchFlowDefPublish(id: number | string) {
  return request.post<void>({ url: `/api/system/flow/definition/publish/${id}` })
}
export function fetchFlowDefUnpublish(id: number | string) {
  return request.post<void>({ url: `/api/system/flow/definition/unpublish/${id}` })
}
export function fetchFlowDefActive(id: number | string) {
  return request.post<void>({ url: `/api/system/flow/definition/active/${id}` })
}
export function fetchFlowDefSuspend(id: number | string) {
  return request.post<void>({ url: `/api/system/flow/definition/suspend/${id}` })
}
export function fetchFlowDefCopy(id: number | string) {
  return request.post<void>({ url: `/api/system/flow/definition/copy/${id}` })
}
export function fetchFlowDefRemove(ids: (number | string)[]) {
  return request.post<void>({
    url: '/api/system/flow/definition/remove',
    data: ids.map(String),
    showSuccessMessage: true
  })
}
/** 发起指定流程码实例；可选发起业务数据 variable。审批人只按流程设计解析，请求里带 handlers 会被服务端拒绝 */
export function fetchFlowStartBy(
  flowCode: string,
  businessId: string,
  param?: { variable?: ApiRecord }
) {
  return request.post<string>({
    url: `/api/system/flow/start-by/${encodeURIComponent(flowCode)}/${encodeURIComponent(businessId)}`,
    data: param ?? {},
    timeout: FLOW_ACTION_TIMEOUT,
    noAnswerYetMessage: $t('pages.system.flowDef.msgStartNoAnswer')
  })
}
/** 发起表单：流程发起节点绑定表单（发起页填业务数据） */
export function fetchFlowStartForm(flowCode: string) {
  return request.get<FlowForm>({
    url: '/api/system/flow/form/start',
    params: { flowCode }
  })
}
/** 办理表单：任务节点绑定表单 + 已填数据 + 字段级权限 */
export function fetchFlowTaskForm(taskId: number | string) {
  return request.get<FlowForm>({
    url: '/api/system/flow/form/task',
    params: { taskId }
  })
}
/** 查看表单：实例业务数据只读回显 */
export function fetchFlowInstanceForm(instanceId: number | string) {
  return request.get<FlowForm>({
    url: '/api/system/flow/form/instance',
    params: { instanceId }
  })
}
export function fetchFlowMyTodo() {
  return request.get<FlowTask[]>({ url: '/api/system/flow/my-todo' })
}
export function fetchFlowClaimList() {
  return request.get<FlowTask[]>({ url: '/api/system/flow/claim-list' })
}
export function fetchFlowClaim(taskId: number | string) {
  return request.post<void>({ url: `/api/system/flow/claim/${taskId}` })
}
export function fetchFlowRunning(params?: { instanceId?: string; flowCode?: string }) {
  return request.get<FlowTask[]>({ url: '/api/system/flow/running', params })
}
export function fetchStopRunningFlow(instanceId: string, reason: string) {
  return request.post<void>({
    url: '/api/system/flow/running/terminate',
    data: { instanceId, reason }
  })
}
export function fetchSuspendRunningFlow(instanceId: string) {
  return request.post<void>({ url: '/api/system/flow/running/suspend', data: { instanceId } })
}
export function fetchResumeRunningFlow(instanceId: string) {
  return request.post<void>({ url: '/api/system/flow/running/resume', data: { instanceId } })
}
export function fetchFlowMyCopy() {
  return request.get<FlowTask[]>({ url: '/api/system/flow/my-copy' })
}
/** 审批中心·我发起 */
export function fetchFlowMyStarted() {
  return request.get<FlowTask[]>({ url: '/api/system/flow/my-started' })
}
/** 审批中心·已办 */
export function fetchFlowMyDone() {
  return request.get<FlowTask[]>({ url: '/api/system/flow/my-done' })
}
/** 流程图进度：节点+状态 */
export function fetchFlowProgress(instanceId: number | string) {
  return request.get<
    (FlowNode & {
      status: string
      seq?: number
      handlers?: string
      message?: string
      createTime?: string
    })[]
  >({ url: '/api/system/flow/progress', params: { instanceId } })
}
/** 下一节点审批人预测 */
export function fetchFlowNextApprovers(taskId: number | string) {
  return request.get<(FlowNode & { end: boolean; approvers: { id: ApiId; name: string }[] })[]>({
    url: '/api/system/flow/next-approvers',
    params: { taskId }
  })
}
export function fetchFlowTaskBatchActions(taskIds: Array<string | number>) {
  return request.post<Record<string, string[]>>({
    url: '/api/system/flow/task/batch-actions',
    sharePending: true,
    data: { taskIds },
    showErrorMessage: false
  })
}

/** 通用审批弹窗按钮 buttonList */
export function fetchFlowTaskButtons(taskId: number | string) {
  return request.get<string[]>({ url: '/api/system/flow/task-buttons', params: { taskId } })
}
/**
 * 转办、委派、加签、减签、抄送的候选人：只有这条待办的办理人能取，范围是本租户的启用用户，不要求用户管理的权限。
 * 失败原因由选人框自己显示，这里不弹全局提示。
 */
export function fetchFlowTaskUserSelect(taskId: number | string, keyword?: string) {
  return request.get<Array<{ label: string; value: number | string }>>({
    url: '/api/system/flow/task/user-select',
    params: keyword ? { taskId, keyword } : { taskId },
    showErrorMessage: false
  })
}
export function fetchFlowHandle(taskId: number | string, message?: string, variable?: ApiRecord) {
  return request.post<string>({
    url: `/api/system/flow/task/handle/${taskId}`,
    data: { message, variable },
    timeout: FLOW_ACTION_TIMEOUT,
    noAnswerYetMessage: $t('pages.system.flowCenter.msgHandleNoAnswer')
  })
}
/** 退回上一步（修正后语义：退回而非终止作废） */
export function fetchFlowReject(taskId: number | string, message?: string) {
  return request.post<string>({ url: `/api/system/flow/task/reject/${taskId}`, data: { message } })
}
/** 退回指定历史节点 */
export function fetchFlowRejectNode(taskId: number | string, nodeCode: string, message?: string) {
  return request.post<string>({
    url: `/api/system/flow/task/reject-node/${taskId}`,
    data: { nodeCode, message }
  })
}
/** 撤回（发起人） */
export function fetchFlowRevoke(instanceId: number | string, message?: string) {
  return request.post<string>({
    url: `/api/system/flow/task/revoke/${instanceId}`,
    data: { message }
  })
}
/** 作废（终止实例） */
export function fetchFlowTerminate(taskId: number | string, message?: string) {
  return request.post<string>({
    url: `/api/system/flow/task/terminate/${taskId}`,
    data: { message }
  })
}
/** 转办/委派/加签/减签 单入口 */
export function fetchFlowOperation(
  taskId: number | string,
  op: string,
  handlers: (number | string)[],
  message?: string
) {
  return request.post<void>({
    url: `/api/system/flow/task/operation/${taskId}`,
    data: { op, handlers: handlers.map(String), message },
    showSuccessMessage: true
  })
}
/** 抄送 */
export function fetchFlowCopy(taskId: number | string, userIds: (number | string)[]) {
  return request.post<void>({
    url: `/api/system/flow/task/copy/${taskId}`,
    data: { userIds: userIds.map(String) },
    showSuccessMessage: true
  })
}
/** 可退回的历史审批节点 */
export function fetchFlowBackNodes(instanceId: number | string) {
  return request.get<FlowNode[]>({ url: '/api/system/flow/back-nodes', params: { instanceId } })
}
export function fetchFlowHistory(instanceId: number | string) {
  return request.get<FlowHistory[]>({ url: '/api/system/flow/history', params: { instanceId } })
}

// ===== 定时任务 =====
export interface JobCronPreview {
  valid: boolean
  expression: string
  nextFireTimes: string[]
  error: string
}
export function fetchJobCronPreview(expression: string, count = 5) {
  return request.get<JobCronPreview>({
    url: '/api/system/job/cron-preview',
    params: { expression, count },
    showErrorMessage: false
  })
}

export function fetchJobList(serverId?: string, name?: string) {
  return request.get<(ApiRow<'JobInfoDTO'> & { jobName: string; status: number })[]>({
    url: '/api/system/job/list',
    params: { serverId: serverId || undefined, name: name || undefined },
    showErrorMessage: false
  })
}
/** 处理器注册表（BasicProcessor 实现，value=全限定类名 label=简单类名） */
export function fetchJobProcessors() {
  return request.get<Array<{ label: string; value: string }>>({ url: '/api/system/job/processors' })
}
export function fetchSaveJob(data: ApiEntity<'JobParam'>) {
  return request.post<void>({ url: '/api/system/job/save', data, showSuccessMessage: true })
}
export function fetchRunJob(jobId: number | string, serverId?: string) {
  return request.post<void>({
    url: `/api/system/job/run/${jobId}`,
    params: serverId ? { serverId } : undefined,
    data: {},
    showSuccessMessage: true
  })
}
export function fetchEnableJob(jobId: number | string, serverId?: string) {
  return request.post<void>({
    url: `/api/system/job/enable/${jobId}`,
    params: serverId ? { serverId } : undefined,
    data: {},
    showSuccessMessage: true
  })
}
export function fetchDisableJob(jobId: number | string, serverId?: string) {
  return request.post<void>({
    url: `/api/system/job/disable/${jobId}`,
    params: serverId ? { serverId } : undefined,
    data: {},
    showSuccessMessage: true
  })
}
export function fetchDeleteJob(jobId: number | string, serverId?: string) {
  return request.post<void>({
    url: `/api/system/job/delete/${jobId}`,
    params: serverId ? { serverId } : undefined,
    data: {},
    showSuccessMessage: true
  })
}
export function fetchJobInstances(jobId: number | string, serverId?: string) {
  return request.get<ApiEntity<'InstanceInfoDTO'>[]>({
    url: '/api/system/job/instances',
    params: serverId ? { jobId, serverId } : { jobId }
  })
}

export function fetchJobServerPage(params: ApiPageQuery & { name?: string }) {
  return request.get<ApiPageResult<JobServer>>({ url: '/api/system/job-server/page', params })
}
export function fetchJobServerOptions() {
  return request.get<Array<{ id: string; serverName: string; serverUrl: string }>>({
    url: '/api/system/job-server/options'
  })
}
export function fetchSaveJobServer(data: JobServer) {
  return request.post<{ id: string; synced: boolean; message: string }>({
    url: '/api/system/job-server/save',
    data
  })
}
export function fetchRemoveJobServer(ids: Array<string | number>) {
  return request.post<void>({
    url: '/api/system/job-server/remove',
    data: { ids },
    showSuccessMessage: true
  })
}
export function fetchSyncJobServer(id?: string) {
  return request.post<{ ok: number; fail: number; message: string }>({
    url: '/api/system/job-server/sync',
    data: id ? { id } : {}
  })
}

// ===== 报表 =====
export function fetchReportDatasets() {
  return request.get<{ key: string; label: string; name?: string }[]>({
    url: '/api/system/report/datasets'
  })
}
export function fetchReportList(name?: string) {
  return request.get<ApiEntity<'SysReport'>[]>({
    url: '/api/system/report/list',
    params: name ? { name } : {}
  })
}
export function fetchSaveReport(data: ApiEntity<'SysReport'>) {
  return request.post<void>({ url: '/api/system/report/submit', data })
}
export function fetchRemoveReport(id: number | string) {
  return request.post<void>({ url: `/api/system/report/remove/${id}` })
}
export function fetchRemoveReports(ids: Array<string | number>) {
  return request.post<void>({ url: '/api/system/report/remove', data: { ids } })
}
export function fetchReportPreview(id: number | string) {
  return request.get<ReportPoint[]>({ url: '/api/system/report/preview', params: { id } })
}
/** 按内置数据集 key 取聚合数据（多图表仪表盘逐图取数） */
export function fetchReportPreviewDataset(key: string) {
  return request.get<ReportPoint[]>({ url: '/api/system/report/preview-dataset', params: { key } })
}

// ===== 登录日志 =====
export function fetchLoginLogPage(
  params: ApiPageQuery & {
    username?: string
    ip?: string
    status?: number
    grantType?: string
    exact?: boolean
  }
) {
  return request.get<ApiPageResult<ApiRow<'SysLoginLog'>>>({
    url: '/api/system/login-log/page',
    params
  })
}

export function fetchLoginLogDetail(id: string | number) {
  return request.get<ApiRow<'SysLoginLog'> & { username: string }>({
    url: '/api/system/login-log/detail',
    params: { id }
  })
}

// ===== 在线会话 =====
/** 在线会话列表（每行 = 一个在线终端，会话落 Redis 重启不失效） */
export function fetchOnlineList() {
  return request.get<OnlineSession[]>({ url: '/api/system/online/list' })
}
/** 强制下线：按 loginId+deviceType(+tokenMask) 踢单端（服务端解析真实 token，前端不持明文） */
export function fetchKickoutOnline(data: {
  loginId: string
  deviceType?: string
  tokenMask?: string
}) {
  return request.post<void>({ url: '/api/system/online/kickout', data })
}
/** 清理失效会话：用户已删/不存在的 Redis 会话整账号踢出，返回清理终端数 */
export function fetchCleanupStaleOnline() {
  return request.post<number>({ url: '/api/system/online/cleanup-stale' })
}

// ===== API 密钥 =====
export function fetchApiKeyPage(params: ApiPageQuery & { name?: string; accessKey?: string }) {
  return request.get<ApiPageResult<ApiRow<'SysApiKey'>>>({
    url: '/api/system/api-key/page',
    params
  })
}
export function fetchGenerateApiKey(data: ApiEntity<'SysApiKey'>) {
  return request.post<ApiEntity<'SysApiKey'>>({ url: '/api/system/api-key/generate', data })
}
export function fetchEnableApiKey(id: number | string) {
  return request.post<void>({ url: `/api/system/api-key/enable/${id}`, showSuccessMessage: true })
}
export function fetchDisableApiKey(id: number | string) {
  return request.post<void>({ url: `/api/system/api-key/disable/${id}`, showSuccessMessage: true })
}
export function fetchRemoveApiKey(id: number | string) {
  return request.post<void>({ url: `/api/system/api-key/remove/${id}`, showSuccessMessage: true })
}
export function fetchRemoveApiKeys(ids: Array<number | string>) {
  return request.post<void>({
    url: '/api/system/api-key/remove',
    data: ids,
    showSuccessMessage: true
  })
}
export function fetchApiKeyLogPage(
  params: ApiPageQuery & { apiKeyId?: ApiId; status?: number; ip?: string; uri?: string }
) {
  return request.get<ApiPageResult<ApiRow<'SysApiKeyLog'>>>({
    url: '/api/system/api-key-log/page',
    params
  })
}
export function fetchApiKeyLogDetail(id: string | number) {
  return request.get<ApiEntity<'SysApiKeyLog'>>({
    url: '/api/system/api-key-log/detail',
    params: { id }
  })
}

export function fetchUsualLogPage(
  params: ApiPageQuery & { level?: string; logId?: string; uri?: string }
) {
  return request.get<ApiPageResult<ApiRow<'SysUsualLog'>>>({
    url: '/api/system/usual-log/page',
    params
  })
}
export function fetchUsualLogDetail(id: string | number) {
  return request.get<ApiRow<'SysUsualLog'>>({ url: '/api/system/usual-log/detail', params: { id } })
}

// ===== 行政区划 =====
export function fetchRegionLazyTree(parentCode: string) {
  return request.get<ApiEntity<'SysRegion'>[]>({
    url: '/api/system/region/lazy-tree',
    params: { parentCode }
  })
}
export function fetchSaveRegion(data: ApiEntity<'SysRegion'>) {
  return request.post<void>({ url: '/api/system/region/submit', data })
}
export function fetchRemoveRegion(id: number | string) {
  return request.post<void>({ url: `/api/system/region/remove/${id}` })
}
export function exportRegion(): Promise<void> {
  return request.download({
    url: '/api/system/region/export',
    filename: tOr('pages.system.region.exportFilename', '行政区划.xlsx')
  })
}
export function exportRegionTemplate(): Promise<void> {
  return request.download({
    url: '/api/system/region/template',
    filename: tOr('pages.system.region.templateFilename', '行政区划模板.xlsx')
  })
}
export function importRegion(file: File) {
  const form = new FormData()
  form.append('file', file)
  return request.post<number>({ url: '/api/system/region/import', data: form })
}

// ===== 个人中心 =====
export function fetchUpdateInfo(data: ApiEntity<'UpdateInfoDTO'>) {
  return request.post<void>({ url: '/api/auth/update-info', data })
}
export function fetchUpdatePassword(data: ApiEntity<'UpdatePasswordDTO'>) {
  return request.post<void>({ url: '/api/auth/update-password', data })
}
/** 头像上传：multipart 字段 file，返回 R<SysAttach>，data.url 形如 /auth/avatar/raw/{id}；成功即后端已更新本人头像 */
export function uploadAvatarFile(file: File) {
  const form = new FormData()
  form.append('file', file)
  return request.post<{ id?: number | string; name?: string; url?: string }>({
    url: '/api/auth/avatar/upload',
    data: form
  })
}

// 获取菜单列表
export function fetchGetMenuList() {
  return request.get<AppRouteRecord[]>({
    url: '/api/v3/system/menus',
    // 与身份请求同属路由初始化，竞争导航不能中断菜单加载。
    skipCancel: true
  })
}
