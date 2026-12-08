import request from '@/utils/http'

export function fetchRateLimitPage(params: Record<string, unknown>) {
  return request.get<any>({ url: '/api/system/rate-limit/page', params })
}

export function fetchSaveRateLimit(data: Record<string, unknown>) {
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

export function fetchRateLimitLogPage(params: Record<string, unknown>) {
  return request.get<any>({ url: '/api/system/rate-limit/log/page', params })
}

export function fetchClearRateLimitLogs() {
  return request.post<void>({
    url: '/api/system/rate-limit/log/clear',
    showSuccessMessage: true
  })
}
