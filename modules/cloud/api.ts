import request from '@/utils/http'

/** 审计链核验结果（对应 OperLogChainVerifyPort.verifyChain 返回及降级形态） */
export interface CloudAuditChain {
  available: boolean
  valid: boolean | null
  verified?: number
  verifiedBefore?: number
  tamperedId?: number | string
  message?: string
  reason?: string
  [key: string]: unknown
}

/** 零信任安全摘要（总览内嵌） */
export interface CloudSecuritySummary {
  innerConfigured: boolean
  strictAllowlist: boolean
  protectedPathCount: number
  extraAllowedRuleCount: number
  mtlsEnabled: boolean
  auditChain: CloudAuditChain
}

/** 灰度泳道摘要（总览内嵌） */
export interface CloudLanesSummary {
  laneInstanceCounts: Record<string, number>
  activeLaneNames: string[]
}

/** 单个服务实例探测结果 */
export interface CloudServiceInstance {
  serviceId: string
  instanceId: string
  host: string
  port: number
  lane: string
  managementContextPath: string
  metadata: Record<string, string>
  reachable: boolean
  healthStatus: string
  components?: Record<string, string>
  error?: string
  metrics: Record<string, number>
}

/** 聚合后的服务视图 */
export interface CloudServiceView {
  serviceId: string
  instanceCount: number
  reachableCount: number
  healthyCount: number
  lanes: Record<string, number>
  instances: CloudServiceInstance[]
}

/** GET /system/cloud/overview 响应 */
export interface CloudOverview {
  generatedAt: string
  discoveryAvailable: boolean
  monitorTokenConfigured: boolean
  serviceCount: number
  instanceCount: number
  reachableCount: number
  healthyCount: number
  degradedCount: number
  lanes: CloudLanesSummary
  security: CloudSecuritySummary
  services: CloudServiceView[]
}

/** 日志器配置项 */
export interface CloudLoggerItem {
  name: string
  configuredLevel: string | null
  effectiveLevel: string | null
}

/** GET /system/cloud/instances/{serviceId}/{instanceId}/loggers 响应 */
export interface CloudLoggersResponse {
  serviceId: string
  instanceId: string
  filter: string
  availableLevels: string[]
  loggers: CloudLoggerItem[]
}

/** 日志级别请求体 */
export interface UpdateCloudLoggerPayload {
  loggerName: string
  configuredLevel: string | null
}

/** POST /system/cloud/instances/{serviceId}/{instanceId}/loggers 响应 */
export interface CloudUpdateLoggerResponse {
  serviceId: string
  instanceId: string
  loggerName: string
  configuredLevel: string | null
  applied: boolean
}

/** 内置精确路径白名单项 */
export interface CloudExactPathRule {
  path: string
  callers: string[]
}

/** 内置前缀路径白名单项 */
export interface CloudPrefixPathRule {
  prefix: string
  callers: string[]
}

/** GET /system/cloud/security 响应 */
export interface CloudSecurityOverview {
  innerConfigured: boolean
  strictAllowlist: boolean
  keyIdConfigured: boolean
  mtlsEnabled: boolean
  callerSecretCount: number
  hasCustomAllowedCallers: boolean
  protectedPathCount: number
  protectedExactPaths: CloudExactPathRule[]
  protectedPrefixPaths: CloudPrefixPathRule[]
  extraAllowedRuleCount: number
  extraAllowedCallers: Record<string, string[]>
  auditChain: CloudAuditChain
}

/** GET /system/cloud/lanes 响应 */
export interface CloudLanesOverview {
  readOnly: boolean
  source: string
  dataId: string
  nacosConfigSourceAvailable: boolean
  configured: boolean
  updatedAt: string | null
  parseError: string | null
  rules: unknown[]
  headerFrom: unknown[]
  instanceCountsByLane: Record<string, number>
  serviceLaneMatrix: Record<string, Record<string, number>>
}

/** 动态路由条目 */
export interface CloudRouteEntry {
  id: unknown
  uri: unknown
  order: unknown
  predicates: unknown[]
  filters: unknown[]
}

/** GET /system/cloud/routes 响应 */
export interface CloudRoutesOverview {
  readOnly: boolean
  source: string
  dataId: string
  nacosConfigSourceAvailable: boolean
  configured: boolean
  updatedAt: string | null
  parseError: string | null
  routeCount: number
  routes: CloudRouteEntry[]
}

/** 可观测与工具直达链接项 */
export interface CloudObservabilityLink {
  id: string
  name: string
  category: string
  url: string
  configured: boolean
  embeddable: boolean
}

/** Transactional Outbox 死信事件样本 */
export interface CloudOutboxDeadEvent {
  id: string
  topic: string
  tag: string | null
  aggregateType: string | null
  aggregateId: string | null
  tenantId: string | null
  retryCount: number
  lastError: string | null
  createdAt: string | number | null
}

/** GET /system/cloud/outbox/summary 响应 */
export interface CloudOutboxSummary {
  counts: Record<string, number>
  deadEvents: CloudOutboxDeadEvent[]
}

/** POST /system/cloud/outbox/replay 响应 */
export interface CloudOutboxReplayResult {
  replayed: number
}

const CLOUD_BASE = '/api/system/cloud'

/** 1. 集群总览（聚合服务健康、泳道分布与安全/审计摘要） */
export function fetchCloudOverview(): Promise<CloudOverview> {
  return request.get<CloudOverview>({
    url: `${CLOUD_BASE}/overview`,
    showErrorMessage: false
  })
}

/** 2. 枚举全部在线服务与实例健康指标 */
export function fetchCloudServices(): Promise<CloudServiceView[]> {
  return request.get<CloudServiceView[]>({
    url: `${CLOUD_BASE}/services`,
    showErrorMessage: false
  })
}

/** 3. 查询指定服务的全部实例 */
export function fetchCloudServiceInstances(serviceId: string): Promise<CloudServiceInstance[]> {
  const sid = encodeURIComponent(serviceId)
  return request.get<CloudServiceInstance[]>({
    url: `${CLOUD_BASE}/services/${sid}/instances`,
    showErrorMessage: false
  })
}

/** 4. 查询目标实例日志器列表（prefix 可选，空值默认返回 ROOT 与 com.mugsun） */
export function fetchCloudInstanceLoggers(
  serviceId: string,
  instanceId: string,
  prefix?: string
): Promise<CloudLoggersResponse> {
  const sid = encodeURIComponent(serviceId)
  const iid = encodeURIComponent(instanceId)
  const trimmed = prefix?.trim()
  return request.get<CloudLoggersResponse>({
    url: `${CLOUD_BASE}/instances/${sid}/${iid}/loggers`,
    params: trimmed ? { prefix: trimmed } : undefined,
    showErrorMessage: false
  })
}

/** 5. 在线热调整目标实例指定日志器的日志级别 */
export function updateCloudInstanceLogger(
  serviceId: string,
  instanceId: string,
  payload: UpdateCloudLoggerPayload
): Promise<CloudUpdateLoggerResponse> {
  const sid = encodeURIComponent(serviceId)
  const iid = encodeURIComponent(instanceId)
  return request.post<CloudUpdateLoggerResponse>({
    url: `${CLOUD_BASE}/instances/${sid}/${iid}/loggers`,
    data: payload,
    showErrorMessage: false
  })
}

/** 6. 零信任安全态势与操作审计哈希链验真 */
export function fetchCloudSecurity(): Promise<CloudSecurityOverview> {
  return request.get<CloudSecurityOverview>({
    url: `${CLOUD_BASE}/security`,
    showErrorMessage: false
  })
}

/** 7. 只读灰度泳道规则与实例矩阵 */
export function fetchCloudLanes(): Promise<CloudLanesOverview> {
  return request.get<CloudLanesOverview>({
    url: `${CLOUD_BASE}/lanes`,
    showErrorMessage: false
  })
}

/** 8. 只读网关动态路由视图 */
export function fetchCloudRoutes(): Promise<CloudRoutesOverview> {
  return request.get<CloudRoutesOverview>({
    url: `${CLOUD_BASE}/routes`,
    showErrorMessage: false
  })
}

/** 9. 可观测性与控制台工具链接清单 */
export function fetchCloudObservabilityLinks(): Promise<CloudObservabilityLink[]> {
  return request.get<CloudObservabilityLink[]>({
    url: `${CLOUD_BASE}/observability/links`,
    showErrorMessage: false
  })
}

/** 10. Transactional Outbox 状态汇总与死信样本 */
export function fetchCloudOutboxSummary(): Promise<CloudOutboxSummary> {
  return request.get<CloudOutboxSummary>({
    url: `${CLOUD_BASE}/outbox/summary`,
    showErrorMessage: false
  })
}

/** 11. 重放死信 Outbox 事件（ids 为空时批量重放最多 100 条 DEAD 事件） */
export function replayCloudOutboxEvents(ids?: string[]): Promise<CloudOutboxReplayResult> {
  return request.post<CloudOutboxReplayResult>({
    url: `${CLOUD_BASE}/outbox/replay`,
    data: { ids: ids && ids.length > 0 ? ids : [] },
    showErrorMessage: false
  })
}
