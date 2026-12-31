/**
 * HTTP 请求封装模块
 * 基于 Axios 封装的 HTTP 请求工具，提供统一的请求/响应处理
 *
 * ## 主要功能
 *
 * - 请求/响应拦截器（自动注入 Token、统一错误处理）
 * - 401 未授权自动登出（带防抖机制）
 * - 请求去重 / 防重复提交（在途请求登记：GET 复用在途、变更类拦重复提交）
 * - 路由切换中断在途请求（避免离开页后陈旧响应回填）
 * - 授权流式下载（request.download：文件名解析 + loading + blob 内 JSON 错误回读）
 * - 统一的成功/错误消息提示
 * - 支持 GET/POST/PUT/DELETE 等常用方法
 *
 * @module utils/http
 */

import axios, {
  AxiosError,
  AxiosRequestConfig,
  AxiosResponse,
  InternalAxiosRequestConfig
} from 'axios'
import { ElLoading } from 'element-plus'
import { onSessionChange, sessionEpoch } from '@/utils/sessionEpoch'
import { useUserStore } from '@/store/modules/user'
import { ApiStatus } from './status'
import {
  HttpError,
  type ErrorResponse,
  handleError,
  showError,
  showNoAnswerYet,
  showSuccess
} from './error'
import { reportApiError } from './api-error-report'
import { mergeAbortSignals, prepareRetryConfig } from './retry'
import { TRACE_HEADER, extractTraceId, newTraceId } from './traceId'
import i18n, { $t } from '@/locales'
import { unref } from 'vue'
import { toAcceptLanguage } from './lang'
import { BaseResponse } from '@/types'
import { parseJsonSafe } from '@/utils/json'

/** 请求配置常量 */
const REQUEST_TIMEOUT = 15000
const LOGOUT_DELAY = 500
const UNAUTHORIZED_DEBOUNCE_TIME = 3000

/**
 * 令牌注入方案（Bearer 适配位）：
 * Sa-Token 默认使用裸 token（token-name=Authorization，无前缀）；
 * 若后端切换为标准 OAuth2 Bearer，仅需将此常量改为 'Bearer '，无需改动业务。
 */
export const TOKEN_SCHEME = ''

/** 401防抖状态 */
let isUnauthorizedErrorShown = false
let unauthorizedTimer: ReturnType<typeof setTimeout> | null = null
let logoutTimer: ReturnType<typeof setTimeout> | null = null

onSessionChange(() => {
  if (logoutTimer !== null) clearTimeout(logoutTimer)
  logoutTimer = null
  resetUnauthorizedError()
  refreshNoticeUntil = 0
  closeDownloadLoading()
})

/** 扩展 AxiosRequestConfig */
interface ExtendedAxiosRequestConfig extends AxiosRequestConfig {
  showErrorMessage?: boolean
  showSuccessMessage?: boolean
  /** R 信封校验旁路：true 时响应拦截器跳过 code 校验、request 原样返回响应体（actuator 等裸 JSON 端点用） */
  skipEnvelope?: boolean
  /** 跳过 401 自动刷新重试（登出/刷新本身等端点用，防递归与登出复活） */
  skipAuthRefresh?: boolean
  /** 跳过在途登记与路由切换中断（登出撤销等跨路由必须送达的请求用，防止 cancelPendingRequests 中止） */
  skipCancel?: boolean
  /** 本次 GET 独立取数，仍纳入路由中断。 */
  dedupe?: boolean
  /** 仅允许只读的待办批量动作查询复用相同的在途 POST。 */
  sharePending?: boolean
  /** 内部标记：本请求已因 401 刷新重试过一次（防循环重试） */
  _retried?: boolean
  /** 在调用入口捕获，重试与重放沿用原版本 */
  _sessionEpoch?: number
  /** 是否允许瞬态故障自动重试（仅对 GET / HEAD 生效；传 false 关闭） */
  retry?: boolean
  /** 内部重试计数 */
  _retryCount?: number
  /**
   * 请求发出后还没有等到答复（等到超时，或网关先返回 504）时，改用这句话按警告提示，不弹「网络异常」：
   * 服务端多半还在处理，说成失败会让人再提交一次。调用方用 isNoAnswerYet(error) 判断后自己收尾（关窗口、刷新列表）。
   */
  noAnswerYetMessage?: string
}

/** 下载配置：filename 为解析不到 Content-Disposition 时的兜底文件名 */
interface DownloadConfig extends ExtendedAxiosRequestConfig {
  filename?: string
}

const { VITE_API_URL, VITE_WITH_CREDENTIALS } = import.meta.env

/** Axios实例 */
const axiosInstance = axios.create({
  timeout: REQUEST_TIMEOUT,
  baseURL: VITE_API_URL,
  withCredentials: VITE_WITH_CREDENTIALS === 'true',
  validateStatus: (status) => status >= 200 && status < 300,
  transformResponse: [
    (data, headers) => {
      const contentType = String(headers['content-type'] ?? '')
      if (contentType.includes('application/json')) {
        try {
          return typeof data === 'string' ? parseJsonSafe(data) : data
        } catch {
          return data
        }
      }
      return data
    }
  ]
})

// ==================== 请求去重 / 路由中断 ====================

/** 在途请求登记项 */
interface PendingEntry {
  controller: AbortController
  promise: Promise<unknown>
}

/** 在途请求表：key -> 控制器 + 承诺 */
const pendingMap = new Map<string, PendingEntry>()
/** 上传和显式独立的 GET 不复用在途请求，但仍可中断。 */
let requestSeq = 0

/** 计算请求指纹：method + url + params + body（FormData 走唯一序号，不去重） */
function requestKey(config: ExtendedAxiosRequestConfig): string {
  const method = (config.method || 'GET').toUpperCase()
  if (config.data instanceof FormData || (method === 'GET' && config.dedupe === false)) {
    return `independent|${++requestSeq}`
  }
  const params = config.params ? JSON.stringify(config.params) : ''
  const data = config.data ? JSON.stringify(config.data) : ''
  return [method, config.url, params, data].join('|')
}

/** 取消全部在途请求（路由切换调用，避免离开页后陈旧响应回填） */
export function cancelPendingRequests(): void {
  pendingMap.forEach((entry) => entry.controller.abort())
  pendingMap.clear()
}

/** 路由切换时不得被 cancelPendingRequests() 中断的端点（登出撤销须跨越跳转登录页送达后端） */
const ROUTE_CANCEL_EXCLUDED_URLS = ['/auth/logout', '/app/auth/logout']

/** 提取不含查询串、锚点与尾斜杠的请求路径（避免查询参数含 /auth/logout 误命中豁免） */
function extractUrlPath(url?: string): string {
  if (!url) return ''
  return url.split(/[?#]/)[0].replace(/\/+$/, '')
}

/** 是否跳过在途去重与路由切换中断（显式 skipCancel 或命中登出撤销端点） */
function isCancelExcluded(config: ExtendedAxiosRequestConfig): boolean {
  if (config.skipCancel) return true
  return isLogoutRequest(config.url)
}

function isLogoutRequest(url?: string): boolean {
  const path = extractUrlPath(url)
  return ROUTE_CANCEL_EXCLUDED_URLS.some((suffix) => path.endsWith(suffix))
}

/** 是否为取消类错误（路由中断 / 重复提交去重），静默不弹提示 */
function isCancelError(error: unknown): boolean {
  return (error instanceof HttpError && error.canceled) || axios.isCancel(error)
}

/** 当前界面语言对应的 Accept-Language；i18n 未就绪时回退 zh-CN */
function currentAcceptLanguage(): string {
  try {
    return toAcceptLanguage(unref(i18n.global.locale))
  } catch {
    return 'zh-CN'
  }
}

/** 请求拦截器 */
axiosInstance.interceptors.request.use(
  (request: InternalAxiosRequestConfig) => {
    const { accessToken } = useUserStore()
    const ext = request as ExtendedAxiosRequestConfig
    // Axios 拦截器在微任务中执行，发包前再核对一次。旧撤销包只保留显式凭据。
    const stale = ext._sessionEpoch !== sessionEpoch
    if (stale && !isLogoutRequest(request.url)) {
      throw new AxiosError('Session changed', AxiosError.ERR_CANCELED, request)
    }
    // 调用方已显式传入 Authorization（如登出时捕获的旧令牌）时保留，401 刷新重放除外
    if (!stale && accessToken && (ext._retried || !request.headers.has('Authorization'))) {
      request.headers.set('Authorization', `${TOKEN_SCHEME}${accessToken}`)
    }
    // 当前界面语言（验证码 promptNames / 题型可用性等按此本地化）；调用方显式传入时不覆盖
    if (!request.headers.has('Accept-Language')) {
      request.headers.set('Accept-Language', currentAcceptLanguage())
    }
    // 全链路追踪编号：调用方未显式传入 X-Trace-Id 时自动注入
    if (!request.headers.has(TRACE_HEADER)) {
      request.headers.set(TRACE_HEADER, newTraceId())
    }

    if (request.data && !(request.data instanceof FormData) && !request.headers['Content-Type']) {
      request.headers.set('Content-Type', 'application/json')
      request.data = JSON.stringify(request.data)
    }

    return request
  },
  (error) => {
    showError(createHttpError($t('httpMsg.requestConfigError'), ApiStatus.error))
    return Promise.reject(error)
  }
)

// 取消在途请求只是优化。未响应 abort 的适配器、下载和重试也必须通过版本检查。
function checkSession(config: ExtendedAxiosRequestConfig, code = ApiStatus.error): void {
  if (config._sessionEpoch !== sessionEpoch) {
    throw new HttpError($t('httpMsg.requestCancelled'), code, { canceled: true })
  }
}

/** 响应拦截器 */
axiosInstance.interceptors.response.use(
  (response: AxiosResponse<BaseResponse>) => {
    checkSession(
      response.config,
      response.data?.code === ApiStatus.unauthorized ? ApiStatus.unauthorized : ApiStatus.error
    )
    // 二进制下载响应跳过业务码校验，交由 download() 处理（blob 内可能是 JSON 错误）
    if (response.config.responseType === 'blob') return response
    // 信封旁路：裸 JSON 端点（actuator/metrics 等无 R 信封）原样放行
    if ((response.config as ExtendedAxiosRequestConfig).skipEnvelope) return response
    const { code, msg, data } = response.data
    if (code === ApiStatus.success) return response
    const traceId = extractTraceId(response.headers, response.config.headers)
    if (code === ApiStatus.unauthorized) {
      return retryAfterRefresh(response.config, msg, traceId)
    }
    const message = msg || $t('httpMsg.requestFailed')
    const url = response.config.url
    const method = response.config.method?.toUpperCase()
    // HTTP 200 业务失败：axios 视为成功，接口监控记不到，单独上报一次（带 biz_code）
    reportApiError({ url, method, status: response.status, bizCode: code, message })
    // data 为 R.data（如验证码限流 retryAfter），供调用方按 code 分支
    throw new HttpError(message, code, {
      data,
      url,
      method,
      errorKind: 'business',
      bizCode: typeof code === 'number' ? code : undefined,
      traceId
    })
  },
  async (error) => {
    if (error.config) checkSession(error.config, error.response?.status)
    try {
      const retryConfig = await prepareRetryConfig(error)
      if (retryConfig) {
        return axiosInstance.request(retryConfig)
      }
    } catch (retryError) {
      return Promise.reject(handleError(retryError as AxiosError<ErrorResponse>))
    }
    // 续期自身的 HTTP 401 交给共享任务判定（包括令牌已轮换的旧响应）。
    if (
      error.response?.status === ApiStatus.unauthorized &&
      error.config?.url !== '/api/auth/refresh'
    ) {
      const config = error.config as ExtendedAxiosRequestConfig | undefined
      const traceId = extractTraceId(error.response?.headers, error.config?.headers)
      return retryAfterRefresh(config, undefined, traceId)
    }
    return Promise.reject(handleError(error))
  }
)

/** 统一创建HttpError */
function createHttpError(message: string, code: number, data?: unknown, traceId?: string) {
  return new HttpError(
    message,
    code,
    data === undefined && traceId === undefined ? undefined : { data, traceId }
  )
}

/** 不参与 401 自动刷新重试的端点（登录/刷新/登出本身，防递归与登出复活；/auth/ws-ticket 为正常鉴权换票端点，允许走自动刷新） */
const AUTH_REFRESH_EXCLUDED_URLS = [
  '/auth/refresh',
  '/app/auth/refresh',
  '/auth/login',
  '/auth/two-factor',
  '/auth/logout',
  '/auth/sms-login',
  '/auth/social/login',
  '/app/auth/login',
  '/app/auth/two-factor'
]

/** 是否为排除端点（子串匹配，兼容 VITE_API_URL 带不带 /api 前缀两种形态） */
function isAuthExcludedUrl(url?: string): boolean {
  if (!url) return false
  return AUTH_REFRESH_EXCLUDED_URLS.some((p) => url.includes(p))
}

/** 本次请求是否可走刷新重试（有 refresh、未重试过、非排除端点、未显式跳过） */
function canRefresh(config?: ExtendedAxiosRequestConfig): boolean {
  if (!config || config.skipAuthRefresh || config._retried) return false
  if (isAuthExcludedUrl(config.url)) return false
  return !!useUserStore().refreshToken
}

type RefreshResult =
  { status: 'renewed' | 'expired' | 'stale' } | { status: 'unavailable'; error: HttpError }

let refreshNoticeUntil = 0

function refreshFailure(code?: number, cause?: HttpError): RefreshResult {
  if (code === ApiStatus.unauthorized || code === ApiStatus.forbidden) return { status: 'expired' }
  // 未收到有效的新凭据并不能证明登录已失效。保留会话，由下次操作重新尝试。
  const network = cause?.isNetworkError
  const error = new HttpError(
    $t(network ? 'httpMsg.refreshOffline' : 'httpMsg.refreshUnavailable'),
    cause?.code ?? (code && code >= 500 ? code : ApiStatus.serviceUnavailable),
    { errorKind: network ? 'network' : 'http', timedOut: cause?.timedOut, traceId: cause?.traceId }
  )
  return { status: 'unavailable', error }
}

// 每个会话独立合并并发刷新；旧请求的 finally 不能清除新会话的任务。
let refreshTask: { epoch: number; promise: Promise<RefreshResult> } | null = null

function refreshAccessToken(epoch: number): Promise<RefreshResult> {
  if (refreshTask?.epoch === epoch) return refreshTask.promise
  const store = useUserStore()
  const presented = store.refreshToken
  const stale = () => epoch !== sessionEpoch || presented !== store.refreshToken
  const promise = axiosInstance
    .post<BaseResponse<{ token?: string; refreshToken?: string }>>(
      '/api/auth/refresh',
      { refreshToken: presented },
      {
        skipAuthRefresh: true,
        skipEnvelope: true,
        _sessionEpoch: epoch
      } as ExtendedAxiosRequestConfig
    )
    .then(({ data: body }): RefreshResult => {
      if (stale()) return { status: 'stale' }
      if (body?.code !== ApiStatus.success || !body.data?.token) return refreshFailure(body?.code)
      store.setToken(body.data.token, body.data.refreshToken || presented)
      refreshNoticeUntil = 0
      return { status: 'renewed' }
    })
    .catch((cause: unknown): RefreshResult => {
      if (stale()) return { status: 'stale' }
      const error = cause instanceof HttpError ? cause : undefined
      return refreshFailure(error?.code, error)
    })
    .finally(() => {
      if (refreshTask?.epoch === epoch) refreshTask = null
    })
  refreshTask = { epoch, promise }
  return promise
}

/** HTTP 401 和业务 401 共用版本校验。旧请求只向调用方返回失败，不影响当前会话。 */
async function retryAfterRefresh(
  config: ExtendedAxiosRequestConfig | undefined,
  message?: string,
  traceId?: string
): Promise<AxiosResponse> {
  const epoch = config?._sessionEpoch
  if (config && epoch === sessionEpoch && canRefresh(config)) {
    const result = await refreshAccessToken(epoch)
    if (result.status === 'stale' || epoch !== sessionEpoch) {
      throw new HttpError($t('httpMsg.requestCancelled'), ApiStatus.unauthorized, {
        canceled: true
      })
    }
    if (result.status === 'unavailable') {
      // 同一波请求只提示一次，不重放写入，也不触发跨窗口退出。
      const { error } = result
      if (!error.handled && Date.now() >= refreshNoticeUntil) {
        refreshNoticeUntil = Date.now() + UNAUTHORIZED_DEBOUNCE_TIME
        showError(error)
      }
      error.handled = true
      throw error
    }
    if (result.status === 'renewed') {
      return axiosInstance.request({ ...config, _retried: true } as ExtendedAxiosRequestConfig)
    }
  }

  const error = createHttpError(
    message || $t('httpMsg.unauthorized'),
    ApiStatus.unauthorized,
    undefined,
    traceId
  )
  if (epoch === sessionEpoch && !isUnauthorizedErrorShown) {
    isUnauthorizedErrorShown = true
    logoutTimer = setTimeout(() => {
      if (epoch !== sessionEpoch) return
      logoutTimer = null
      useUserStore().logOut()
    }, LOGOUT_DELAY)
    unauthorizedTimer = setTimeout(resetUnauthorizedError, UNAUTHORIZED_DEBOUNCE_TIME)
    showError(error, true)
  }
  throw error
}

/** 重置401防抖状态 */
function resetUnauthorizedError() {
  isUnauthorizedErrorShown = false
  if (unauthorizedTimer) clearTimeout(unauthorizedTimer)
  unauthorizedTimer = null
}

/** 请求函数（含在途去重 + 中断登记） */
async function request<T = unknown>(config: ExtendedAxiosRequestConfig): Promise<T> {
  // POST | PUT 参数自动填充
  if (
    ['POST', 'PUT'].includes(config.method?.toUpperCase() || '') &&
    config.params &&
    !config.data
  ) {
    config.data = config.params
    config.params = undefined
  }

  const method = (config.method || 'GET').toUpperCase()
  const cancelExcluded = isCancelExcluded(config)
  config = { ...config, _sessionEpoch: sessionEpoch }
  const key = cancelExcluded ? '' : `${sessionEpoch}|${requestKey(config)}`

  if (!cancelExcluded) {
    // 在途去重 / 防重复提交
    const existing = pendingMap.get(key)
    if (existing) {
      if (
        method === 'GET' ||
        (method === 'POST' &&
          config.sharePending === true &&
          config.url === '/api/system/flow/task/batch-actions')
      ) {
        return existing.promise as Promise<T>
      }
      // 变更类：拦截重复提交（在途窗口内的相同请求）
      const dupError = new HttpError($t('utils.http.repeatSubmit'), ApiStatus.error, {
        duplicateSubmit: true
      })
      if (config.showErrorMessage !== false) showError(dupError, true)
      return Promise.reject(dupError)
    }
  }

  const controller = cancelExcluded ? null : new AbortController()
  const mergedSignal = controller
    ? mergeAbortSignals(config.signal as AbortSignal | undefined, controller.signal)
    : null
  const exec = (async (): Promise<T> => {
    try {
      const res = await axiosInstance.request<BaseResponse<T>>(
        mergedSignal ? { ...config, signal: mergedSignal.signal } : config
      )
      checkSession(config)
      if (config.showSuccessMessage && res.data.msg) {
        showSuccess(res.data.msg)
      }
      // 信封旁路时响应体即数据（无 R 信封可拆）
      return (config.skipEnvelope ? res.data : res.data.data) as T
    } catch (error) {
      checkSession(config, error instanceof HttpError ? error.code : ApiStatus.error)
      // 取消（路由中断 / 去重）静默：不弹提示、不脏回填
      if (isCancelError(error)) {
        return Promise.reject(error)
      }
      if (error instanceof HttpError && !error.handled && error.code !== ApiStatus.unauthorized) {
        if (config.noAnswerYetMessage && error.noAnswerYet) {
          showNoAnswerYet(error, config.noAnswerYetMessage)
        } else {
          showError(error, config.showErrorMessage !== false)
        }
      }
      return Promise.reject(error)
    } finally {
      mergedSignal?.cleanup()
      // 仅当登记仍是本次请求时清理，避免误删路由中断后同 key 的新条目
      if (controller && pendingMap.get(key)?.controller === controller) pendingMap.delete(key)
    }
  })()

  if (controller) {
    pendingMap.set(key, { controller, promise: exec })
  }
  return exec
}

// ==================== 授权流式下载 ====================

/** 解析 Content-Disposition 文件名（优先 RFC5987 filename*=UTF-8''，回退 filename=） */
function parseContentDispositionFilename(disposition?: string): string {
  if (!disposition) return ''
  const utf8 = /filename\*=UTF-8''([^;]+)/i.exec(disposition)
  if (utf8?.[1]) {
    try {
      return decodeURIComponent(utf8[1].trim())
    } catch {
      return utf8[1].trim()
    }
  }
  const plain = /filename="?([^";]+)"?/i.exec(disposition)
  if (plain?.[1]) {
    try {
      return decodeURIComponent(plain[1].trim())
    } catch {
      return plain[1].trim()
    }
  }
  return ''
}

/** 触发浏览器下载 */
function triggerBrowserDownload(blob: Blob, filename: string): void {
  const url = URL.createObjectURL(blob)
  const a = document.createElement('a')
  a.href = url
  a.download = filename
  document.body.appendChild(a)
  a.click()
  a.remove()
  URL.revokeObjectURL(url)
}

// Element Plus 全屏遮罩为单例，按会话和并发数管理，旧下载不能关闭新遮罩。
let downloadLoading: ReturnType<typeof ElLoading.service> | undefined
let downloadCount = 0

function closeDownloadLoading() {
  downloadLoading?.close()
  downloadLoading = undefined
  downloadCount = 0
}

/**
 * 授权流式下载：带 token 取二进制，解析真实文件名触发浏览器下载。
 * 后端出错时返回 JSON 而非文件字节，此处回读 blob 内 JSON 错误并 toast。
 */
async function download(config: DownloadConfig): Promise<void> {
  config = { ...config, _sessionEpoch: sessionEpoch }
  downloadLoading ??= ElLoading.service({
    lock: true,
    text: $t('utils.http.downloading'),
    background: 'rgba(0, 0, 0, 0.35)'
  })
  downloadCount++
  try {
    const res = await axiosInstance.request<Blob>({
      method: 'GET',
      ...config,
      responseType: 'blob',
      transformResponse: [(data) => data]
    })
    checkSession(config)
    const blob = res.data as Blob
    // blob 内 JSON 错误回读（后端 200 但返回 R 错误信封而非文件字节）
    if (blob.type && blob.type.includes('application/json')) {
      const text = await blob.text()
      checkSession(config)
      let msg = $t('utils.http.downloadFailed')
      try {
        msg = JSON.parse(text)?.msg || msg
      } catch {
        /* 非 JSON 忽略 */
      }
      throw new HttpError(msg, ApiStatus.error)
    }
    const filename =
      parseContentDispositionFilename(res.headers['content-disposition']) ||
      config.filename ||
      'download'
    triggerBrowserDownload(blob, filename)
  } catch (error) {
    if (config._sessionEpoch !== sessionEpoch) return
    // 取消 / 401（已由响应拦截器提示并登出）不重复提示；其余失败统一弹一次。
    // 作为终态 UI 助手，失败已 toast，不再上抛（避免调用方未捕获的 unhandledrejection）
    const silent =
      error instanceof HttpError &&
      (error.canceled || error.handled || error.code === ApiStatus.unauthorized)
    if (!silent) {
      const message =
        error instanceof HttpError
          ? error.message
          : error instanceof Error
            ? error.message
            : $t('utils.http.downloadFailed')
      showError(
        error instanceof HttpError
          ? error
          : new HttpError(message || $t('utils.http.downloadFailed'), ApiStatus.error),
        true
      )
    }
  } finally {
    if (config._sessionEpoch === sessionEpoch && --downloadCount === 0) closeDownloadLoading()
  }
}

// 允许 Store 接管特定 GET 的并发与结果共享。实际读取仍经过完整的会话、拦截和取消流程。
type GetHandler = (load: () => Promise<unknown>, params: unknown) => Promise<unknown>
const getHandlers = new Map<string, GetHandler>()

/** API方法集合 */
const api = {
  bindGet(url: string, handler: GetHandler) {
    getHandlers.set(url, handler)
    return () => {
      if (getHandlers.get(url) === handler) getHandlers.delete(url)
    }
  },
  get<T>(config: ExtendedAxiosRequestConfig) {
    const handler = config.url && getHandlers.get(config.url)
    if (handler) {
      return handler(
        () => request<T>({ ...config, method: 'GET', dedupe: false }),
        config.params
      ) as Promise<T>
    }
    return request<T>({ ...config, method: 'GET' })
  },
  post<T>(config: ExtendedAxiosRequestConfig) {
    return request<T>({ ...config, method: 'POST' })
  },
  put<T>(config: ExtendedAxiosRequestConfig) {
    return request<T>({ ...config, method: 'PUT' })
  },
  del<T>(config: ExtendedAxiosRequestConfig) {
    return request<T>({ ...config, method: 'DELETE' })
  },
  request<T>(config: ExtendedAxiosRequestConfig) {
    return request<T>(config)
  },
  /** 授权流式下载 */
  download(config: DownloadConfig) {
    return download(config)
  }
}

export default api
