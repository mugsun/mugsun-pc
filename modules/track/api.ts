import request from '@/utils/http'
import type { ErrorIssueDetail, ErrorIssueRecord, ErrorIssueStatus } from './error-issue'
import type { TrackAskResult } from './ask-shape'
import type { TrackJourneyQuery, TrackJourneyResult } from './journey-shape'
import type { TrackSpatialQuery, TrackSpatialResult } from './spatial-shape'

export type TrackSourcemap = {
  id: ApiId
  appKey: string
  appRelease: string
  filename: string
  sizeBytes: number
  createTime: string
}
export type TrackVisualDraft = {
  draftId: ApiId
  ts?: number
  urlPath?: string
  selector: string
  routePath?: string
  matchText?: string
  eventName?: string
}
export type TrackHealthReason = {
  code: string
  description: string
  severity: string
  suggestion: string
  lastAt?: string
  lastMessage?: string
  today: number
  last7d: number
}
export type TrackAppHealthSummary = {
  appKey: string
  appName: string
  enabled: number | boolean
  fail7d: number
  warn7d: number
  lastReceivedAt?: number
  lastReceivedSource?: string
  staleAfterMs: number
}
export type TrackAppHealth = {
  appKey: string
  reasons: TrackHealthReason[]
}

export type TrackId = ApiId
export interface TrackPage<T> {
  records: T[]
  totalRow: number
  pageNumber: number
  pageSize: number
  totalPage?: number
}

type TrackRange = { appKey?: string; days?: number }
type TrackPageQuery = { pageNum?: number; pageSize?: number }
type TrackDistribution = { name: string; value: number }[]

export interface TrackOverviewData {
  cards: {
    pv: number
    uv: number
    sessionCount: number
    eventCount: number
    avgSessionDurationMs: number
    bounceRate: number
    settledSessionCount: number
  }
  referrerDist: TrackDistribution
  deviceDist: TrackDistribution
  browserTop: TrackDistribution
}

export type TrackTrendPoint = {
  pv: number
  eventCount: number
  sessionCount: number
} & (
  | { time: number; date?: never; uv?: never; bounceCount?: never }
  | { date: string; uv: number; bounceCount: number; time?: never }
)

export type TrackPageRank = { pagePath: string } & (
  | { pv: number; uv: number; avgDurationMs: number }
  | { sessions: number; bounces: number; bounceRate: number }
  | { sessions: number; pv: number; exitRate: number }
)

export interface TrackEventRow {
  eventName: string
  eventCount: number
  sessionCount: number
  uv: number
  lastTime: number
}

export interface TrackRealtimeEvent {
  id: TrackId
  eventId: TrackId
  eventName: string
  sessionId: string
  distinctId: string
  userId: TrackId | null
  ts: number | null
  urlPath: string | null
}

export interface TrackVital {
  metric: string
  count: number
  avg: number
  p50: number
  p75: number
  p95: number
}

export interface TrackErrorGroupRow {
  fingerprint: string
  message: string | null
  eventCount: number
  sessionCount: number
  firstTime: number
  lastTime: number
}

export interface TrackErrorDetailRow {
  appKey?: string
  eventId: TrackId
  sessionId: string
  distinctId: string
  urlPath: string | null
  routePath: string | null
  time: number
  message: string | null
  release: string | null
  stack: string | null
  props: string | null
}

export interface TrackReplayRow {
  id: TrackId
  appKey: string
  tenantId: TrackId
  distinctId: string
  userId: TrackId | null
  sessionId: string
  startTime: number | null
  durationMs: number
  pageCount: number
  rrwebEvents: number
  sizeBytes: number
  hasError: 0 | 1
  entryPath: string | null
  lastSeq: number
  firstEventTs: number | null
  lastEventTs: number | null
}

export interface TrackReplayDetail {
  replay: TrackReplayRow
  blocks: { segmentId?: string; seq: number; key: string }[]
}

export type TrackUserTimelineQuery = {
  appKey: string
  startTs: number
  endTs: number
  pageSize?: number
  cursor?: string
} & ({ userId: TrackId; distinctId?: never } | { distinctId: string; userId?: never })

export interface TrackUserTimelineResult {
  records: {
    eventId: TrackId
    eventName: string
    ts: number
    clientTs: number | null
    sessionId: string
    urlPath: string | null
    routePath: string | null
    durationMs: number | null
    props: string | null
    hasReplay: 0 | 1
    hasApiBody: boolean
  }[]
  nextCursor: string | null
  deviceCount?: number
  devicesTruncated?: boolean
}

export type TrackFunnelQuery = {
  appKey: string
  steps: string
  days?: number
  windowHours?: number
}
export interface TrackFunnelResult {
  steps: { eventName: string; count: number }[]
  days: number
  windowHours: number
  actor: string
}

export interface TrackRetentionResult {
  rows: { cohortDate: string; cohortSize: number; retained: Record<string, number> }[]
  days: number
  today: string
  zone: string
  clamped?: boolean
}

interface TrackSampleUser {
  distinctId: string
  userId: TrackId | null
  lastSessionId: string
}

interface TrackUsersResult<T> {
  totalMatched: number
  limit: number
  truncated: boolean
  items: T[]
}

export interface TrackFunnelUsersResult extends TrackUsersResult<
  TrackSampleUser & {
    lastEventTime: number
    reachedStep: number
  }
> {
  stepIndex: number
  stepEvent: string
  outcome: 'converted' | 'dropped'
}

export interface TrackRetentionUsersResult extends TrackUsersResult<
  TrackSampleUser & {
    firstTime: number
    returnTime: number | null
    retained: boolean
  }
> {
  cohortDate: string
  dayOffset: number
  outcome: 'retained' | 'churned'
  cohortSize: number
}

export type TrackFunnelUsersQuery = TrackFunnelQuery & {
  stepIndex?: number
  outcome?: TrackFunnelUsersResult['outcome']
  limit?: number
}

export interface TrackRetentionUsersQuery {
  appKey: string
  days?: number
  cohortDate: string
  dayOffset?: number
  outcome?: TrackRetentionUsersResult['outcome']
  limit?: number
}

// ===== 埋点分析 =====
/** 概览卡片 + 来源/设备/浏览器分布（days 缺省 7，范围 1..90） */
export function fetchTrackOverview(params: TrackRange) {
  return request.get<TrackOverviewData>({ url: '/api/system/track/overview', params })
}
/** 趋势：days≤2 按小时（time=epochMs），days>2 按天（date）；dimType=overview/event/page/referrer/device */
export function fetchTrackTrend(
  params: TrackRange & {
    dimType?: 'overview' | 'event' | 'page' | 'referrer' | 'device'
    dimKey?: string
  }
) {
  return request.get<TrackTrendPoint[]>({ url: '/api/system/track/trend', params })
}
/**
 * 页面排行。type 不传是访问最多的页面（pagePath/pv/uv/avgDurationMs）；
 * entry 入口页（pagePath/sessions/bounces/bounceRate）；exit 退出页（pagePath/sessions/pv/exitRate）。
 * 入口页、退出页的 days 只支持 1 到 30，两个比率是 0 到 1 的小数
 */
export function fetchTrackPages(
  params: TrackRange & { limit?: number; type?: 'top' | 'entry' | 'exit' }
) {
  return request.get<TrackPageRank[]>({ url: '/api/system/track/pages', params })
}
/** 事件分析分页（eventName 可筛，按次数降序） */
export function fetchTrackEventPage(params: TrackRange & TrackPageQuery & { eventName?: string }) {
  return request.get<TrackPage<TrackEventRow>>({ url: '/api/system/track/events/page', params })
}
/** 实时事件流（最近 limit 条） */
export function fetchTrackEventRealtime(params: { appKey?: string; limit?: number }) {
  return request.get<TrackRealtimeEvent[]>({ url: '/api/system/track/events/realtime', params })
}
/** 当前在线人数（近 windowSeconds 秒活跃会话） */
export function fetchTrackOnline(params: { appKey?: string }) {
  return request.get<{ online: number; windowSeconds: number }>({
    url: '/api/system/track/online',
    params
  })
}
/** Web Vitals 分位（CLS 千分制，其余毫秒） */
export function fetchTrackVitals(params: TrackRange & { routePath?: string }) {
  return request.get<TrackVital[]>({ url: '/api/system/track/vitals', params })
}
/** 错误指纹分组分页（按最近发生降序） */
export function fetchTrackErrorPage(params: TrackRange & TrackPageQuery) {
  return request.get<TrackPage<TrackErrorGroupRow>>({
    url: '/api/system/track/errors/page',
    params
  })
}
/** 指纹组内错误事件分页（props 为 JSON 字符串，含 breadcrumbs） */
export function fetchTrackErrorDetail(
  params: TrackRange & TrackPageQuery & { fingerprint?: string }
) {
  return request.get<TrackPage<TrackErrorDetailRow>>({
    url: '/api/system/track/errors/detail',
    params
  })
}

// ===== 错误问题单（error-issues；与 /errors* 指纹列表分开） =====
// 读权限复用 sys:track-error:list；写（指派/解决/重开）sys:track-error-issue:edit。
// 后端未合前 404 正常——页面侧友好空态，勿编造其它路径。
/** 问题单分页：appKey/release/status/assigneeId/regressedOnly + pageNum/pageSize */
export function fetchTrackErrorIssuePage(
  params: TrackPageQuery & {
    appKey?: string
    release?: string
    status?: ErrorIssueStatus
    assigneeId?: TrackId
    regressedOnly?: boolean
  }
) {
  return request.get<TrackPage<ErrorIssueRecord>>({
    url: '/api/system/track/error-issues/page',
    params,
    showErrorMessage: false
  })
}
/** 问题单详情：须带 appKey（与 page 一致；可用 Record 传 id+appKey 或 fingerprint+appKey）；组内事件仍用 fetchTrackErrorDetail */
export function fetchTrackErrorIssueDetail(
  params: { appKey: string } & ({ id: TrackId } | { fingerprint: string })
) {
  return request.get<ErrorIssueDetail>({
    url: '/api/system/track/error-issues/detail',
    params,
    showErrorMessage: false
  })
}
/** 指派：body { id, appKey, assigneeId }；assigneeId 空=取消；RESOLVED 再指派=重开为 ASSIGNED */
export function fetchAssignTrackErrorIssue(data: {
  id: TrackId
  appKey: string
  assigneeId?: TrackId | null
}) {
  return request.post<void>({
    url: '/api/system/track/error-issues/assign',
    data,
    showSuccessMessage: true
  })
}
/** 标为已解决：body { id, appKey } */
export function fetchResolveTrackErrorIssue(data: { id: TrackId; appKey: string }) {
  return request.post<void>({
    url: '/api/system/track/error-issues/resolve',
    data,
    showSuccessMessage: true
  })
}
/** 重开：body { id, appKey } → OPEN */
export function fetchReopenTrackErrorIssue(data: { id: TrackId; appKey: string }) {
  return request.post<void>({
    url: '/api/system/track/error-issues/reopen',
    data,
    showSuccessMessage: true
  })
}

// ===== 会话回放 =====
/** 回放会话分页（appKey/hasError 可筛，startTime 倒序） */
export function fetchTrackReplayPage(
  params: TrackPageQuery & { appKey?: string; hasError?: 0 | 1 }
) {
  return request.get<TrackPage<TrackReplayRow>>({ url: '/api/system/track/replay/page', params })
}
/** 回放详情：{replay: 会话元数据, blocks: [{segmentId?, seq, key}]}（探测场景调用方自处理失败，不弹错误提示） */
export function fetchTrackReplayDetail(params: { sessionId: string }) {
  return request.get<TrackReplayDetail>({
    url: '/api/system/track/replay/detail',
    params,
    showErrorMessage: false
  })
}
/**
 * 回放块内容：rrweb 事件数组 JSON 明文（服务端已解压，R 信封外的裸 JSON 端点 → skipEnvelope）。
 * 支持按 segmentId 区分同会话多段录制（刷新/多标签）；旧块不传 segmentId。
 * 块缺失/过期时后端走 R 错误信封，此处原样抛出由调用方容错跳过。
 */
export function fetchTrackReplayData(params: {
  sessionId: string
  seq: number
  segmentId?: string
}) {
  return request.get<
    { type: number; timestamp: number; data: unknown }[] | { code: number; msg: string }
  >({ url: '/api/system/track/replay/data', params, skipEnvelope: true })
}

// ===== 埋点应用 =====
export function fetchTrackAppPage(params: ApiPageQuery & { appName?: string }) {
  return request.get<TrackPage<ApiRow<'TrackApp'>>>({
    url: '/api/system/track/app/page',
    params
  })
}
/** 新增（服务端生成 appKey 并返回完整实体）/ 编辑（带 id） */
export function fetchSaveTrackApp(data: ApiEntity<'TrackApp'>) {
  return request.post<ApiEntity<'TrackApp'>>({
    url: '/api/system/track/app/submit',
    data,
    showSuccessMessage: true
  })
}
export function fetchRemoveTrackApp(id: TrackId) {
  return request.post<void>({
    url: '/api/system/track/app/remove',
    data: { id },
    showSuccessMessage: true
  })
}

// ===== 用户细查 =====
/**
 * 行为时间线游标分页：{records: [{eventId,eventName,ts,clientTs,urlPath,routePath,durationMs,
 * sessionId,props(JSON 字符串),hasReplay,hasApiBody}], nextCursor}——received_at+id 倒序；
 * userId/distinctId 二选一（userId 经 track_identity 归并匿名期行为）；范围硬限 ≤7 天（超界 400）。
 */
export function fetchTrackUserTimeline(params: TrackUserTimelineQuery) {
  return request.get<TrackUserTimelineResult>({ url: '/api/system/track/user/timeline', params })
}
/**
 * 接口响应体明文 JSON（application/json 直发，非 R 信封 → skipEnvelope）；
 * 未采集/已过保留期 400——调用方按「未采集」占位展示，不弹错误提示。
 */
export function fetchTrackUserApiBody(params: { eventId: TrackId }) {
  return request.get<unknown>({
    url: '/api/system/track/user/api-body',
    params,
    skipEnvelope: true,
    showErrorMessage: false
  })
}

// ===== 符号表（sourcemap） =====
/** 分页（appKey 必填，release 可选精确筛）；records 为行投影（不含存储坐标） */
export function fetchTrackSourcemapPage(
  params: ApiPageQuery & { appKey?: string; appRelease?: string }
) {
  return request.get<TrackPage<TrackSourcemap>>({ url: '/api/system/track/sourcemap/page', params })
}
/** 上传（multipart：file/appKey/release；.map ≤20MB 须含 mappings；同 appKey+release+filename 重传覆盖） */
export function fetchUploadTrackSourcemap(data: FormData) {
  return request.post<TrackSourcemap>({
    url: '/api/system/track/sourcemap/upload',
    data,
    showSuccessMessage: true
  })
}
export function fetchRemoveTrackSourcemap(id: TrackId) {
  return request.post<void>({
    url: '/api/system/track/sourcemap/remove',
    data: { id },
    showSuccessMessage: true
  })
}
/** .map 原文（application/json 直发，非 R 信封 → skipEnvelope；axios 已解析为对象，可直接喂 source-map-js） */
export function fetchTrackSourcemapRaw(params: { id: TrackId }) {
  return request.get<
    | string
    | (import('source-map-js').RawSourceMap & { success?: true })
    | { success: false; msg: string }
  >({ url: '/api/system/track/sourcemap/raw', params, skipEnvelope: true })
}

// ===== 事件定义 =====
export function fetchTrackEventDefPage(
  params: TrackPageQuery & { appKey?: string; eventName?: string; status?: number }
) {
  return request.get<
    TrackPage<{
      id: TrackId
      appKey: string
      eventName: string
      displayName: string
      description: string
      owner: string
      status: number
    }>
  >({ url: '/api/system/track/event-def/page', params })
}
/** 仅 displayName/description/owner/status 可改 */
export function fetchSaveTrackEventDef(data: ApiEntity<'TrackEventDef'>) {
  return request.post<void>({
    url: '/api/system/track/event-def/submit',
    data,
    showSuccessMessage: true
  })
}

// ===== 漏斗分析 =====
/**
 * 有序漏斗：{steps: [{eventName, count}], days, windowHours}——actor 经 identity 归并，
 * 有序非紧邻匹配，首步后 windowHours 内依次触达才算转化；steps 2-5 步、days ≤30（超界 400）。
 */
export function fetchTrackFunnel(params: TrackFunnelQuery) {
  return request.get<TrackFunnelResult>({ url: '/api/system/track/funnel', params })
}

export function fetchTrackFunnelUsers(params: TrackFunnelUsersQuery) {
  return request.get<TrackFunnelUsersResult>({
    url: '/api/system/track/funnel/users',
    params,
    showErrorMessage: false
  })
}

// ===== 留存分析 =====
/**
 * 新客留存网格：{rows: [{cohortDate, cohortSize, retained: {offset: n}}]}——
 * cohort=窗口内新客（首活跃日 > 回看窗首日，截断保守排除），活跃=当天任意事件，按租户时区零点切天（默认 Asia/Shanghai）；days ≤30。
 */
export function fetchTrackRetention(params: { appKey: string; days?: number }) {
  return request.get<TrackRetentionResult>({ url: '/api/system/track/retention', params })
}

export function fetchTrackRetentionUsers(params: TrackRetentionUsersQuery) {
  return request.get<TrackRetentionUsersResult>({
    url: '/api/system/track/retention/users',
    params,
    showErrorMessage: false
  })
}

// ===== 访问路径 =====
/**
 * 访问路径：选一个页面当起点，看这些会话下一步去了哪、有多少没有再往下走。
 * {total, steps: [{page, sessions}], next: [{page, sessions}], ended, others}——按会话算，步骤之间要紧挨着；
 * steps 是 JSON 数组字符串（见 journey-shape.ts），最多 5 步；days ≤30。读权限 sys:track-journey:list。
 * 返回值用 normalizeJourneyResult 规整后再用。
 */
export function fetchTrackJourney(params: TrackJourneyQuery) {
  return request.get<TrackJourneyResult>({ url: '/api/system/track/journey', params })
}

// ===== 回放会话事件 =====
/** 会话事件流（打点用）：[{eventName, ts(epochMs), urlPath}] 按 ts 升序 ≤500；空会话返回空数组 */
export function fetchTrackReplayEvents(params: { appKey: string; sessionId: string }) {
  return request.get<{ eventName: string; ts: number; urlPath?: string }[]>({
    url: '/api/system/track/replay/events',
    params,
    showErrorMessage: false
  })
}

// ===== 圈选式可视化埋点 =====
/** 签发圈选令牌：{token, url, expireSeconds}；targetUrl 可空=平台 origin，url 已拼 __mst_inspect 参数 */
export function fetchTrackVisualToken(data: { appKey: string; targetUrl: string }) {
  return request.post<{ token: string; url: string; expireSeconds: number }>({
    url: '/api/system/track/visual/token',
    data
  })
}
/** 草稿列表（令牌有效期内；3s 轮询用，失败不弹提示） */
export function fetchTrackVisualDrafts(params: { token: string }) {
  return request.get<TrackVisualDraft[]>({
    url: '/api/system/track/visual/drafts',
    params,
    showErrorMessage: false
  })
}
/** 草稿确认成规则（eventName 可改） */
export function fetchTrackVisualConfirm(data: {
  token: string
  draftId: TrackId
  eventName: string
}) {
  return request.post<ApiEntity<'TrackVisualRule'>>({
    url: '/api/system/track/visual/drafts/confirm',
    data,
    showSuccessMessage: true
  })
}
/** 草稿丢弃 */
export function fetchTrackVisualDiscard(data: { token: string; draftId: TrackId }) {
  return request.post<void>({
    url: '/api/system/track/visual/drafts/discard',
    data,
    showSuccessMessage: true
  })
}
/** 圈选规则分页 */
export function fetchTrackVisualRulePage(
  params: ApiPageQuery & { appKey?: string; status?: number }
) {
  return request.get<TrackPage<ApiRow<'TrackVisualRule'>>>({
    url: '/api/system/track/visual/rule/page',
    params
  })
}
/** 规则编辑（eventName/routePath/matchText/status 可改，selector 只读） */
export function fetchSaveTrackVisualRule(data: ApiEntity<'TrackVisualRule'>) {
  return request.post<void>({
    url: '/api/system/track/visual/rule/submit',
    data,
    showSuccessMessage: true
  })
}
export function fetchRemoveTrackVisualRule(id: TrackId) {
  return request.post<void>({
    url: '/api/system/track/visual/rule/remove',
    data: { id },
    showSuccessMessage: true
  })
}

/** 地域分布 + 精确热力点 */
export function fetchTrackGeo(params: TrackRange) {
  return request.get<{
    regions: { region: string; pv: number; uv: number; eventCount: number }[]
    points: { lon: number; lat: number; eventName?: string; ts?: number; urlPath?: string }[]
    geoCount: number
  }>({ url: '/api/system/track/geo', params, showErrorMessage: false })
}

// ===== 接入健康（自检） =====
/** 本租户全部应用摘要：[{appKey,appName,enabled,lastReceivedAt,lastReceivedSource,staleAfterMs,fail7d,warn7d,topCodes}] */
export function fetchTrackAppHealthSummary() {
  return request.get<TrackAppHealthSummary[]>({ url: '/api/system/track/app/health/summary' })
}
/** 单应用详情：摘要字段 + reasons[{code,severity,description,suggestion,today,last7d,lastAt,lastMessage}] */
export function fetchTrackAppHealth(params: { appKey: string }) {
  return request.get<TrackAppHealth>({ url: '/api/system/track/app/health', params })
}

// ===== 问数据（自然语言 → 埋点分析；与 AI dataset 问数无关） =====
// 读权限 sys:track-ask:list；默认打真 API。DEV 仅当 VITE_TRACK_ASK_MOCK=true 走本地 mock。
/** 问数据：入参 appKey + question(≤500) + days?(1..90) */
export function fetchTrackAsk(data: { appKey: string; question: string; days?: number }) {
  return request.post<TrackAskResult>({
    url: '/api/system/track/ask',
    data,
    // 无权限/业务失败由页面按文案展示；避免与页内空态叠两层 toast
    showErrorMessage: false
  })
}

// ===== 空间行为（精确坐标 agg 热力 / points 点选） =====
// 读权限 sys:track-spatial:list；默认打真 API。DEV 仅当 VITE_TRACK_SPATIAL_MOCK=true 走本地 mock。
// 菜单种子随后端合入；本路由仅本地/超管可测，勿半成品菜单上线。
/** 空间行为：appKey + days(1..30) + mode=agg|points + 可选 bbox/zoom；
 * eventNames/funnelSteps 须为逗号分隔 String（同漏斗 steps），勿传数组 */
export function fetchTrackSpatial(params: TrackSpatialQuery) {
  return request.get<TrackSpatialResult>({
    url: '/api/system/track/spatial',
    params,
    showErrorMessage: false
  })
}
