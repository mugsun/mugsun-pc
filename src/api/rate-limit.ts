import request from '@/utils/http'

export type RateLimitRule = {
  id: ApiId
  ruleCode: string
  ruleName: string
  httpMethod: string
  pathPattern: string
  limitType: string
  limitCount: number
  windowSeconds: number
  status: number
  remark?: string
}
export type RateLimitLog = {
  id: ApiId
  ruleCode: string
  ruleName: string
  clientIp: string
  requestPath: string
  httpMethod: string
  limitKey: string
  createTime: string
}

export function fetchRateLimitPage(
  params: ApiPageQuery & { name?: string; pathPattern?: string; status?: number }
) {
  return request.get<ApiPageResult<RateLimitRule>>({ url: '/api/system/rate-limit/page', params })
}

export function fetchSaveRateLimit(data: Partial<RateLimitRule>) {
  return request.post<void>({
    url: '/api/system/rate-limit/submit',
    data,
    showSuccessMessage: true
  })
}

export function fetchEnableRateLimit(id: string | number) {
  return request.post<void>({
    url: `/api/system/rate-limit/enable/${id}`,
    showSuccessMessage: true
  })
}

export function fetchDisableRateLimit(id: string | number) {
  return request.post<void>({
    url: `/api/system/rate-limit/disable/${id}`,
    showSuccessMessage: true
  })
}

export function fetchRemoveRateLimit(ids: Array<string | number>) {
  return request.post<void>({
    url: '/api/system/rate-limit/remove',
    data: ids,
    showSuccessMessage: true
  })
}

export function fetchRateLimitLogPage(
  params: ApiPageQuery & { ruleCode?: string; requestPath?: string; clientIp?: string }
) {
  return request.get<ApiPageResult<RateLimitLog>>({
    url: '/api/system/rate-limit/log/page',
    params
  })
}

export function fetchClearRateLimitLogs() {
  return request.post<void>({
    url: '/api/system/rate-limit/log/clear',
    showSuccessMessage: true
  })
}
