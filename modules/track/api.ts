import request from '@/utils/http'
import type { TrackJourneyQuery } from './journey-shape'
import type { TrackSpatialQuery, TrackSpatialResult } from './spatial-shape'

// ===== 埋点分析 =====
/** 概览卡片 + 来源/设备/浏览器分布（days 缺省 7，范围 1..90） */
export function fetchTrackOverview(params: Record<string, any>) {
  return request.get<any>({ url: '/api/system/track/overview', params })
}
/** 趋势：days≤2 按小时（time=epochMs），days>2 按天（date）；dimType=overview/event/page/referrer/device */
export function fetchTrackTrend(params: Record<string, any>) {
  return request.get<any[]>({ url: '/api/system/track/trend', params })
}
/**
 * 页面排行。type 不传是访问最多的页面（pagePath/pv/uv/avgDurationMs）；
 * entry 入口页（pagePath/sessions/bounces/bounceRate）；exit 退出页（pagePath/sessions/pv/exitRate）。
 * 入口页、退出页的 days 只支持 1 到 30，两个比率是 0 到 1 的小数
 */
export function fetchTrackPages(params: Record<string, any>) {
  return request.get<any[]>({ url: '/api/system/track/pages', params })
}
/** 事件分析分页（eventName 可筛，按次数降序） */
export function fetchTrackEventPage(params: Record<string, any>) {
  return request.get<any>({ url: '/api/system/track/events/page', params })
}
/** 实时事件流（最近 limit 条） */
export function fetchTrackEventRealtime(params: Record<string, any>) {
  return request.get<any[]>({ url: '/api/system/track/events/realtime', params })
}
/** 当前在线人数（近 windowSeconds 秒活跃会话） */
export function fetchTrackOnline(params: Record<string, any>) {
  return request.get<{ online: number; windowSeconds: number }>({
    url: '/api/system/track/online',
    params
  })
}
/** Web Vitals 分位（CLS 千分制，其余毫秒） */
export function fetchTrackVitals(params: Record<string, any>) {
  return request.get<any[]>({ url: '/api/system/track/vitals', params })
}
/** 错误指纹分组分页（按最近发生降序） */
export function fetchTrackErrorPage(params: Record<string, any>) {
  return request.get<any>({ url: '/api/system/track/errors/page', params })
}
/** 指纹组内错误事件分页（props 为 JSON 字符串，含 breadcrumbs） */
export function fetchTrackErrorDetail(params: Record<string, any>) {
  return request.get<any>({ url: '/api/system/track/errors/detail', params })
}

// ===== 错误问题单（error-issues；与 /errors* 指纹列表分开） =====
// 读权限复用 sys:track-error:list；写（指派/解决/重开）sys:track-error-issue:edit。
// 后端未合前 404 正常——页面侧友好空态，勿编造其它路径。
/** 问题单分页：appKey/release/status/assigneeId/regressedOnly + pageNum/pageSize */
export function fetchTrackErrorIssuePage(params: Record<string, any>) {
  return request.get<any>({
    url: '/api/system/track/error-issues/page',
    params,
    showErrorMessage: false
  })
}
/** 问题单详情：须带 appKey（与 page 一致；可用 Record 传 id+appKey 或 fingerprint+appKey）；组内事件仍用 fetchTrackErrorDetail */
export function fetchTrackErrorIssueDetail(params: Record<string, any>) {
  return request.get<any>({
    url: '/api/system/track/error-issues/detail',
    params,
    showErrorMessage: false
  })
}
/** 指派：body { id, appKey, assigneeId }；assigneeId 空=取消；RESOLVED 再指派=重开为 ASSIGNED */
export function fetchAssignTrackErrorIssue(data: {
  id: number | string
  appKey: string
  assigneeId?: string | number | null
}) {
  return request.post<void>({
    url: '/api/system/track/error-issues/assign',
    data,
    showSuccessMessage: true
  })
}
/** 标为已解决：body { id, appKey } */
export function fetchResolveTrackErrorIssue(data: { id: number | string; appKey: string }) {
  return request.post<void>({
    url: '/api/system/track/error-issues/resolve',
    data,
    showSuccessMessage: true
  })
}
/** 重开：body { id, appKey } → OPEN */
export function fetchReopenTrackErrorIssue(data: { id: number | string; appKey: string }) {
  return request.post<void>({
    url: '/api/system/track/error-issues/reopen',
    data,
    showSuccessMessage: true
  })
}

// ===== 会话回放 =====
/** 回放会话分页（appKey/hasError 可筛，startTime 倒序） */
export function fetchTrackReplayPage(params: Record<string, any>) {
  return request.get<any>({ url: '/api/system/track/replay/page', params })
}
/** 回放详情：{replay: 会话元数据, blocks: [{segmentId?, seq, key}]}（探测场景调用方自处理失败，不弹错误提示） */
export function fetchTrackReplayDetail(params: Record<string, any>) {
  return request.get<any>({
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
  return request.get<any[]>({ url: '/api/system/track/replay/data', params, skipEnvelope: true })
}

// ===== 埋点应用 =====
export function fetchTrackAppPage(params: Record<string, any>) {
  return request.get<any>({ url: '/api/system/track/app/page', params })
}
/** 新增（服务端生成 appKey 并返回完整实体）/ 编辑（带 id） */
export function fetchSaveTrackApp(data: Record<string, any>) {
  return request.post<any>({
    url: '/api/system/track/app/submit',
    data,
    showSuccessMessage: true
  })
}
export function fetchRemoveTrackApp(id: number | string) {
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
export function fetchTrackUserTimeline(params: Record<string, any>) {
  return request.get<any>({ url: '/api/system/track/user/timeline', params })
}
/**
 * 接口响应体明文 JSON（application/json 直发，非 R 信封 → skipEnvelope）；
 * 未采集/已过保留期 400——调用方按「未采集」占位展示，不弹错误提示。
 */
export function fetchTrackUserApiBody(params: Record<string, any>) {
  return request.get<any>({
    url: '/api/system/track/user/api-body',
    params,
    skipEnvelope: true,
    showErrorMessage: false
  })
}

// ===== 符号表（sourcemap） =====
/** 分页（appKey 必填，release 可选精确筛）；records 为行投影（不含存储坐标） */
export function fetchTrackSourcemapPage(params: Record<string, any>) {
  return request.get<any>({ url: '/api/system/track/sourcemap/page', params })
}
/** 上传（multipart：file/appKey/release；.map ≤20MB 须含 mappings；同 appKey+release+filename 重传覆盖） */
export function fetchUploadTrackSourcemap(data: FormData) {
  return request.post<any>({
    url: '/api/system/track/sourcemap/upload',
    data,
    showSuccessMessage: true
  })
}
export function fetchRemoveTrackSourcemap(id: number | string) {
  return request.post<void>({
    url: '/api/system/track/sourcemap/remove',
    data: { id },
    showSuccessMessage: true
  })
}
/** .map 原文（application/json 直发，非 R 信封 → skipEnvelope；axios 已解析为对象，可直接喂 source-map-js） */
export function fetchTrackSourcemapRaw(params: Record<string, any>) {
  return request.get<any>({ url: '/api/system/track/sourcemap/raw', params, skipEnvelope: true })
}

// ===== 事件定义 =====
export function fetchTrackEventDefPage(params: Record<string, any>) {
  return request.get<any>({ url: '/api/system/track/event-def/page', params })
}
/** 仅 displayName/description/owner/status 可改 */
export function fetchSaveTrackEventDef(data: Record<string, any>) {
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
export function fetchTrackFunnel(params: Record<string, any>) {
  return request.get<any>({ url: '/api/system/track/funnel', params })
}

// ===== 留存分析 =====
/**
 * 新客留存网格：{rows: [{cohortDate, cohortSize, retained: {offset: n}}]}——
 * cohort=窗口内新客（首活跃日 > 回看窗首日，截断保守排除），活跃=当天任意事件，按租户时区零点切天（默认 Asia/Shanghai）；days ≤30。
 */
export function fetchTrackRetention(params: Record<string, any>) {
  return request.get<any>({ url: '/api/system/track/retention', params })
}

// ===== 访问路径 =====
/**
 * 访问路径：选一个页面当起点，看这些会话下一步去了哪、有多少没有再往下走。
 * {total, steps: [{page, sessions}], next: [{page, sessions}], ended, others}——按会话算，步骤之间要紧挨着；
 * steps 是 JSON 数组字符串（见 journey-shape.ts），最多 5 步；days ≤30。读权限 sys:track-journey:list。
 * 返回值用 normalizeJourneyResult 规整后再用。
 */
export function fetchTrackJourney(params: TrackJourneyQuery) {
  return request.get<unknown>({ url: '/api/system/track/journey', params })
}

// ===== 回放会话事件 =====
/** 会话事件流（打点用）：[{eventName, ts(epochMs), urlPath}] 按 ts 升序 ≤500；空会话返回空数组 */
export function fetchTrackReplayEvents(params: Record<string, any>) {
  return request.get<any[]>({
    url: '/api/system/track/replay/events',
    params,
    showErrorMessage: false
  })
}

// ===== 圈选式可视化埋点 =====
/** 签发圈选令牌：{token, url, expireSeconds}；targetUrl 可空=平台 origin，url 已拼 __mst_inspect 参数 */
export function fetchTrackVisualToken(data: Record<string, any>) {
  return request.post<any>({ url: '/api/system/track/visual/token', data })
}
/** 草稿列表（令牌有效期内；3s 轮询用，失败不弹提示） */
export function fetchTrackVisualDrafts(params: Record<string, any>) {
  return request.get<any[]>({
    url: '/api/system/track/visual/drafts',
    params,
    showErrorMessage: false
  })
}
/** 草稿确认成规则（eventName 可改） */
export function fetchTrackVisualConfirm(data: Record<string, any>) {
  return request.post<any>({
    url: '/api/system/track/visual/drafts/confirm',
    data,
    showSuccessMessage: true
  })
}
/** 草稿丢弃 */
export function fetchTrackVisualDiscard(data: Record<string, any>) {
  return request.post<void>({
    url: '/api/system/track/visual/drafts/discard',
    data,
    showSuccessMessage: true
  })
}
/** 圈选规则分页 */
export function fetchTrackVisualRulePage(params: Record<string, any>) {
  return request.get<any>({ url: '/api/system/track/visual/rule/page', params })
}
/** 规则编辑（eventName/routePath/matchText/status 可改，selector 只读） */
export function fetchSaveTrackVisualRule(data: Record<string, any>) {
  return request.post<void>({
    url: '/api/system/track/visual/rule/submit',
    data,
    showSuccessMessage: true
  })
}
export function fetchRemoveTrackVisualRule(id: number | string) {
  return request.post<void>({
    url: '/api/system/track/visual/rule/remove',
    data: { id },
    showSuccessMessage: true
  })
}

/** 地域分布 + 精确热力点 */
export function fetchTrackGeo(params: Record<string, any>) {
  return request.get<{
    regions: { region: string; pv: number; uv: number; eventCount: number }[]
    points: { lon: number; lat: number; eventName?: string; ts?: number; urlPath?: string }[]
    geoCount: number
  }>({ url: '/api/system/track/geo', params, showErrorMessage: false })
}

// ===== 接入健康（自检） =====
/** 本租户全部应用摘要：[{appKey,appName,enabled,lastReceivedAt,lastReceivedSource,staleAfterMs,fail7d,warn7d,topCodes}] */
export function fetchTrackAppHealthSummary() {
  return request.get<any[]>({ url: '/api/system/track/app/health/summary' })
}
/** 单应用详情：摘要字段 + reasons[{code,severity,description,suggestion,today,last7d,lastAt,lastMessage}] */
export function fetchTrackAppHealth(params: { appKey: string }) {
  return request.get<any>({ url: '/api/system/track/app/health', params })
}

// ===== 问数据（自然语言 → 埋点分析；与 AI dataset 问数无关） =====
// 读权限 sys:track-ask:list；默认打真 API。DEV 仅当 VITE_TRACK_ASK_MOCK=true 走本地 mock。
/** 问数据：入参 appKey + question(≤500) + days?(1..90) */
export function fetchTrackAsk(data: { appKey: string; question: string; days?: number }) {
  return request.post<any>({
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
