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
import { getCurrentSessionScope, type SessionScope } from '@/utils/sessionScope'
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
  /** 实际发送时使用的凭据版本，重放时重新标记。 */
  _credentialRevision?: number
  _refreshAttempt?: RefreshAttempt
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

const apiBaseURL = (): string => import.meta.env.VITE_API_URL || '/'
const withCredentials = import.meta.env.VITE_WITH_CREDENTIALS === 'true'

/** Axios实例 */
const axiosInstance = axios.create({
  timeout: REQUEST_TIMEOUT,
  baseURL: apiBaseURL(),
  withCredentials,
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

/** 同一批发包共享结果。最后一个请求释放后，失败记录也随之释放。 */
interface RefreshAttempt {
  readonly id: number
  failure?: RefreshResult
}

/** 请求复用、刷新锁、提示和下载遮罩均归发起请求的会话所有。 */
interface HttpSession {
  scope: SessionScope
  credentialRevision: number
  refreshAttempt: RefreshAttempt
  pendingMap: Map<string, PendingEntry>
  refreshTask?: Promise<RefreshResult>
  refreshNoticeUntil: number
  logoutTimer?: ReturnType<typeof setTimeout>
  unauthorizedTimer?: ReturnType<typeof setTimeout>
  downloadLoading?: ReturnType<typeof ElLoading.service>
  downloadCount: number
}

let currentHttpSession: HttpSession | undefined

/** 同代换票也会使先前凭据的失败通知、退出定时器和刷新任务失效。 */
export function notifyCredentialRenewal(): void {
  const state = currentHttpSession
  if (!state?.scope.isCurrent()) return
  state.credentialRevision++
  state.refreshAttempt = { id: state.refreshAttempt.id + 1 }
  state.refreshTask = undefined
  state.refreshNoticeUntil = 0
  clearTimeout(state.logoutTimer)
  clearTimeout(state.unauthorizedTimer)
  state.logoutTimer = undefined
  state.unauthorizedTimer = undefined
}

function getHttpSession(): HttpSession {
  if (currentHttpSession?.scope.isCurrent()) return currentHttpSession
  const scope = getCurrentSessionScope()
  const state: HttpSession = {
    scope,
    credentialRevision: 1,
    refreshAttempt: { id: 1 },
    pendingMap: new Map(),
    refreshNoticeUntil: 0,
    downloadCount: 0
  }
  currentHttpSession = state
  scope.registerDisposer(() => {
    // signal 已中止传输。旧清理不能清空 abort 回调中创建的新请求。
    if (currentHttpSession === state) currentHttpSession = undefined
    state.pendingMap.clear()
    state.refreshTask = undefined
    clearTimeout(state.logoutTimer)
    clearTimeout(state.unauthorizedTimer)
    closeDownloadLoading(state)
  })
  return state
}

/** 上传和显式独立的 GET 不复用在途请求，但仍可中断。 */
let requestSeq = 0

/** 外部可取消的 GET 独占请求，其余 GET 仅在响应处理方式一致时共享。 */
function requestKey(config: ExtendedAxiosRequestConfig): string {
  const method = (config.method || 'GET').toUpperCase()
  if (
    config.data instanceof FormData ||
    (method === 'GET' && (config.dedupe === false || config.signal))
  ) {
    return `independent|${++requestSeq}`
  }
  const params = config.params ? JSON.stringify(config.params) : ''
  const data = config.data ? JSON.stringify(config.data) : ''
  const parts = [method, config.url, params, data]
  if (method === 'GET') parts.push(String(!!config.skipEnvelope), config.responseType)
  return parts.join('|')
}

/** 取消全部在途请求（路由切换调用，避免离开页后陈旧响应回填） */
export function cancelPendingRequests(): void {
  const { pendingMap } = getHttpSession()
  const entries = [...pendingMap.values()]
  pendingMap.clear()
  entries.forEach((entry) => entry.controller.abort())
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

/** 每次发包取一次快照。401 只可用失败请求所属会话与凭据版本续期。 */
export interface AuthTransportContext {
  readonly baseURL: string
  readonly credentials: RequestCredentials
  readonly signal: AbortSignal
  readonly credentialRevision: number
  readonly refreshAttemptId: number
  readonly headers: Readonly<Record<string, string>>
  readonly ensureFreshToken: () => Promise<void>
}

export function getAuthTransportContext(): AuthTransportContext {
  return captureAuthTransport(getHttpSession())
}

function captureAuthTransport(state: HttpSession): AuthTransportContext {
  const { credentialRevision, refreshAttempt, scope } = state
  const { accessToken } = useUserStore()
  const headers: Record<string, string> = {}
  if (accessToken) headers.Authorization = `${TOKEN_SCHEME}${accessToken}`
  return {
    baseURL: apiBaseURL(),
    credentials: withCredentials ? 'include' : 'same-origin',
    signal: scope.signal,
    credentialRevision,
    refreshAttemptId: refreshAttempt.id,
    headers,
    ensureFreshToken: () => ensureFreshToken(state, credentialRevision, refreshAttempt, true)
  }
}

/** 请求拦截器 */
axiosInstance.interceptors.request.use(
  (request: InternalAxiosRequestConfig) => {
    const ext = request as ExtendedAxiosRequestConfig
    // Axios 拦截器在微任务中执行，发包前再核对一次。旧撤销包只保留显式凭据。
    const stale = ext._sessionEpoch !== getCurrentSessionScope().epoch
    if (stale && !isLogoutRequest(request.url)) {
      throw new AxiosError('Session changed', AxiosError.ERR_CANCELED, request)
    }
    // 调用方已显式传入 Authorization（如登出时捕获的旧令牌）时保留，401 刷新重放除外
    if (!stale) {
      const state = getHttpSession()
      const auth = captureAuthTransport(state)
      ext._credentialRevision = auth.credentialRevision
      ext._refreshAttempt = state.refreshAttempt
      if (auth.headers.Authorization && (ext._retried || !request.headers.has('Authorization'))) {
        request.headers.set('Authorization', auth.headers.Authorization)
      }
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
  if (config._sessionEpoch !== getCurrentSessionScope().epoch) {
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

/** 仅匹配端点路径，忽略 API 前缀和查询参数中的回跳地址。 */
function isAuthExcludedUrl(url?: string): boolean {
  if (!url) return false
  const path = url.split(/[?#]/, 1)[0].replace(/\/+$/, '')
  return AUTH_REFRESH_EXCLUDED_URLS.some((endpoint) => path.endsWith(endpoint))
}

/** 区分凭据过期、请求所属会话变化和临时不可用。 */
type RefreshResult =
  { status: 'renewed' | 'expired' | 'stale' } | { status: 'unavailable'; error: HttpError }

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

function refreshAccessToken(state: HttpSession): Promise<RefreshResult> {
  if (state.refreshTask) return state.refreshTask
  const { scope, credentialRevision, refreshAttempt } = state
  const store = useUserStore()
  const presented = store.refreshToken
  const stale = () =>
    !scope.isCurrent() ||
    credentialRevision !== state.credentialRevision ||
    presented !== store.refreshToken
  const promise: Promise<RefreshResult> = axiosInstance
    .post<BaseResponse<{ token?: string; refreshToken?: string }>>(
      '/api/auth/refresh',
      { refreshToken: presented },
      {
        skipAuthRefresh: true,
        skipEnvelope: true,
        signal: scope.signal,
        _sessionEpoch: scope.epoch
      } as ExtendedAxiosRequestConfig
    )
    .then(({ data: body }): RefreshResult => {
      if (stale()) return { status: 'stale' }
      if (body?.code !== ApiStatus.success || !body.data?.token) return refreshFailure(body?.code)
      store.setToken(body.data.token, body.data.refreshToken || presented)
      // 兼容只写入凭据、不通知 HTTP 层的 Store 实现。
      if (scope.isCurrent() && state.credentialRevision === credentialRevision) {
        notifyCredentialRenewal()
      }
      return { status: 'renewed' }
    })
    .catch((cause: unknown): RefreshResult => {
      if (stale()) return { status: 'stale' }
      const error = cause instanceof HttpError ? cause : undefined
      return refreshFailure(error?.code, error)
    })
    .then((result) => {
      if (state.refreshTask === promise) {
        state.refreshTask = undefined
        // 只让失败后新发出的请求重试。旧请求仍持有原批次，即使后来又失败了多次。
        if (result.status === 'expired' || result.status === 'unavailable') {
          refreshAttempt.failure = result
          state.refreshAttempt = { id: refreshAttempt.id + 1 }
        }
      }
      return result
    })
  state.refreshTask = promise
  return promise
}

/** HTTP 401 和业务 401 共用版本校验。旧请求只向调用方返回失败，不影响当前会话。 */
async function retryAfterRefresh(
  config: ExtendedAxiosRequestConfig | undefined,
  message?: string,
  traceId?: string
): Promise<AxiosResponse> {
  const state = getHttpSession()
  if (config) checkSession(config, ApiStatus.unauthorized)
  // 登录、二次验证等鉴权尝试失败只交还给调用方，不能启动全局登出计时器。
  // 登录页已经有自己的错误展示，避免再弹一份全局未授权提示。
  if (!config || isAuthExcludedUrl(config.url)) {
    throw createHttpError(
      message || $t('httpMsg.unauthorized'),
      ApiStatus.unauthorized,
      undefined,
      traceId
    )
  }
  await ensureFreshToken(
    state,
    config._credentialRevision,
    config._refreshAttempt,
    !config._retried && !config.skipAuthRefresh,
    message,
    traceId
  )
  checkSession(config, ApiStatus.unauthorized)
  return axiosInstance.request({ ...config, _retried: true } as ExtendedAxiosRequestConfig)
}

/** Axios 和 SSE 共用的单飞入口。迟到的 401 直接使用已经轮换的凭据。 */
async function ensureFreshToken(
  state: HttpSession,
  failedCredentialRevision: number | undefined,
  attempt: RefreshAttempt | undefined,
  canReplay: boolean,
  message?: string,
  traceId?: string
): Promise<void> {
  const { scope } = state
  if (!scope.isCurrent()) {
    throw new HttpError($t('httpMsg.requestCancelled'), ApiStatus.unauthorized, { canceled: true })
  }
  const renewed = () =>
    failedCredentialRevision !== undefined && failedCredentialRevision < state.credentialRevision
  if (canReplay && renewed() && useUserStore().accessToken) return
  const previousFailure = attempt?.failure
  if (
    canReplay &&
    failedCredentialRevision === state.credentialRevision &&
    useUserStore().refreshToken
  ) {
    const result = previousFailure ?? (await refreshAccessToken(state))
    if (scope.isCurrent() && renewed() && useUserStore().accessToken) return
    if (result.status === 'stale' || !scope.isCurrent()) {
      throw new HttpError($t('httpMsg.requestCancelled'), ApiStatus.unauthorized, {
        canceled: true
      })
    }
    if (result.status === 'unavailable') {
      // 同一波请求只提示一次，不重放写入，也不触发跨窗口退出。
      const { error } = result
      if (!error.handled && Date.now() >= state.refreshNoticeUntil) {
        state.refreshNoticeUntil = Date.now() + UNAUTHORIZED_DEBOUNCE_TIME
        showError(error)
      }
      error.handled = true
      throw error
    }
  }

  const error = createHttpError(
    message || $t('httpMsg.unauthorized'),
    ApiStatus.unauthorized,
    undefined,
    traceId
  )
  if (
    !previousFailure &&
    scope.isCurrent() &&
    failedCredentialRevision === state.credentialRevision &&
    state.unauthorizedTimer === undefined
  ) {
    state.logoutTimer = setTimeout(() => {
      if (scope.isCurrent() && failedCredentialRevision === state.credentialRevision) {
        useUserStore().logOut()
      }
    }, LOGOUT_DELAY)
    state.unauthorizedTimer = setTimeout(() => {
      state.unauthorizedTimer = undefined
    }, UNAUTHORIZED_DEBOUNCE_TIME)
    showError(error, true)
  }
  throw error
}

/** skipCancel 只豁免路由切换。只有登出撤销允许跨会话送达。 */
function requestSignal(
  scope: SessionScope,
  config: ExtendedAxiosRequestConfig,
  route?: AbortController
) {
  if (isLogoutRequest(config.url)) return
  const session = mergeAbortSignals(config.signal as AbortSignal | undefined, scope.signal)
  if (!route) return session
  const merged = mergeAbortSignals(session.signal, route.signal)
  return {
    signal: merged.signal,
    cleanup() {
      merged.cleanup()
      session.cleanup()
    }
  }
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
  const { scope, pendingMap, credentialRevision } = getHttpSession()
  config = { ...config, _sessionEpoch: scope.epoch, _credentialRevision: credentialRevision }
  const key = cancelExcluded ? '' : requestKey(config)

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

  // 适配器选择可能同步抛错，须在分配取消资源和登记在途请求前完成。
  const adapter = axios.getAdapter(config.adapter ?? axiosInstance.defaults.adapter)
  const controller = cancelExcluded ? undefined : new AbortController()
  const mergedSignal = requestSignal(scope, config, controller)
  const exec = (async (): Promise<T> => {
    let staleStatus: number | undefined
    try {
      const res = await axiosInstance.request<BaseResponse<T>>({
        ...config,
        signal: mergedSignal?.signal ?? config.signal,
        // Axios 会用取消异常覆盖未响应 abort 的适配器返回的错误。仅保留实际收到的
        // 状态码交还原调用方，不允许迟到的 401 进入当前会话的刷新流程。
        adapter: async (request) => {
          try {
            const response = await adapter(request)
            if (!scope.isCurrent() && response.data?.code === ApiStatus.unauthorized) {
              staleStatus = ApiStatus.unauthorized
            }
            return response
          } catch (error) {
            if (!scope.isCurrent() && axios.isAxiosError(error))
              staleStatus = error.response?.status
            throw error
          }
        }
      })
      checkSession(config)
      if (config.showSuccessMessage && res.data.msg) {
        showSuccess(res.data.msg)
      }
      // 信封旁路时响应体即数据（无 R 信封可拆）
      return (config.skipEnvelope ? res.data : res.data.data) as T
    } catch (error) {
      checkSession(
        config,
        staleStatus ?? (error instanceof HttpError ? error.code : ApiStatus.error)
      )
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

function closeDownloadLoading(state: HttpSession) {
  state.downloadLoading?.close()
  state.downloadLoading = undefined
  state.downloadCount = 0
}

/**
 * 授权流式下载：带 token 取二进制，解析真实文件名触发浏览器下载。
 * 后端出错时返回 JSON 而非文件字节，此处回读 blob 内 JSON 错误并 toast。
 */
async function download(config: DownloadConfig): Promise<void> {
  const state = getHttpSession()
  const { scope } = state
  config = { ...config, _sessionEpoch: scope.epoch }
  state.downloadLoading ??= ElLoading.service({
    lock: true,
    text: $t('utils.http.downloading'),
    background: 'rgba(0, 0, 0, 0.35)'
  })
  state.downloadCount++
  const merged = requestSignal(scope, config)
  try {
    const res = await axiosInstance.request<Blob>({
      method: 'GET',
      ...config,
      signal: merged?.signal ?? config.signal,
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
    if (!scope.isCurrent()) return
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
    merged?.cleanup()
    if (scope.isCurrent() && --state.downloadCount === 0) closeDownloadLoading(state)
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
      const scope = getCurrentSessionScope()
      // Store 可以推迟调用 load，不能借下一代的凭据发起旧查询。
      return handler(async () => {
        if (!scope.isCurrent()) {
          throw new HttpError($t('httpMsg.requestCancelled'), ApiStatus.error, { canceled: true })
        }
        return request<T>({ ...config, method: 'GET', dedupe: false })
      }, config.params) as Promise<T>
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
