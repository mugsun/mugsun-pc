/**
 * HTTP 瞬态故障重试与 AbortSignal 合并工具
 *
 * 仅对幂等方法（GET / HEAD）的瞬态错误（网络错误、502/503/504）执行有限次
 * 指数退避 + 抖动重试；跳过取消（ERR_CANCELED）、超时（防叠加长等待）、
 * 4xx/500 及显式 `retry: false` 的请求。
 *
 * @module utils/http/retry
 */

import axios, { AxiosError, AxiosRequestConfig } from 'axios'

export const DEFAULT_MAX_RETRIES = 2
export const DEFAULT_RETRY_BASE_DELAY_MS = 300
export const DEFAULT_RETRY_JITTER_MS = 150

const IDEMPOTENT_METHODS: ReadonlySet<string> = new Set(['GET', 'HEAD'])
const RETRYABLE_STATUSES: ReadonlySet<number> = new Set([502, 503, 504])

export interface RetryableRequestConfig extends AxiosRequestConfig {
  /** 是否允许瞬态故障自动重试（仅对 GET / HEAD 生效；传 false 关闭） */
  retry?: boolean
  /** 内部重试计数 */
  _retryCount?: number
}

export interface RetryOptions {
  /** 最大重试次数，默认 2 */
  maxRetries?: number
  /** 基础退避时长（毫秒），默认 300 */
  baseDelayMs?: number
  /** 随机抖动上限（毫秒），默认 150 */
  jitterMs?: number
  /** 随机数函数（便于单测注入） */
  random?: () => number
  /** 异步等待函数（便于单测注入） */
  sleep?: (ms: number, signal?: AbortSignal) => Promise<void>
}

function isTimeoutError(error: AxiosError): boolean {
  return (
    error.code === 'ETIMEDOUT' ||
    (error.code === 'ECONNABORTED' && /timeout/i.test(error.message || ''))
  )
}

function isAbortSignal(signal: unknown): signal is AbortSignal {
  return typeof AbortSignal !== 'undefined' && signal instanceof AbortSignal
}

/** 计算指数退避 + 随机抖动等待时长（attempt 从 0 开始） */
export function computeRetryDelay(
  attempt: number,
  options: Pick<RetryOptions, 'baseDelayMs' | 'jitterMs' | 'random'> = {}
): number {
  const baseDelayMs = options.baseDelayMs ?? DEFAULT_RETRY_BASE_DELAY_MS
  const jitterMs = options.jitterMs ?? DEFAULT_RETRY_JITTER_MS
  const random = options.random ?? Math.random
  const exp = Math.max(0, attempt)
  return Math.round(baseDelayMs * Math.pow(2, exp) + jitterMs * random())
}

/** 可响应 AbortSignal 的默认等待函数（取消时立即拒绝并清理定时器） */
export function sleepWithSignal(ms: number, signal?: AbortSignal): Promise<void> {
  if (signal?.aborted) {
    return Promise.reject(new AxiosError('canceled', AxiosError.ERR_CANCELED))
  }
  return new Promise<void>((resolve, reject) => {
    const onAbort = (): void => {
      clearTimeout(timer)
      reject(new AxiosError('canceled', AxiosError.ERR_CANCELED))
    }
    const timer = setTimeout(() => {
      signal?.removeEventListener('abort', onAbort)
      resolve()
    }, ms)
    signal?.addEventListener('abort', onAbort, { once: true })
  })
}

/** 判断某次 Axios 错误是否满足瞬态幂等重试条件 */
export function shouldRetryRequest(
  error: unknown,
  options: Pick<RetryOptions, 'maxRetries'> = {}
): boolean {
  if (!axios.isAxiosError(error)) return false
  const config = error.config as RetryableRequestConfig | undefined
  if (!config || config.retry === false) return false

  const method = (config.method || 'GET').toUpperCase()
  if (!IDEMPOTENT_METHODS.has(method)) return false

  const maxRetries = options.maxRetries ?? DEFAULT_MAX_RETRIES
  const retryCount = config._retryCount ?? 0
  if (retryCount >= maxRetries) return false

  if (axios.isCancel(error) || error.code === AxiosError.ERR_CANCELED) return false
  if (config.signal?.aborted) return false

  if (error.response) {
    return RETRYABLE_STATUSES.has(error.response.status)
  }

  // 无响应：跳过显式超时，避免 GET 叠加长等待或干扰 noAnswerYet 语义
  if (isTimeoutError(error)) return false
  return error.code === AxiosError.ERR_NETWORK || !error.code
}

/**
 * 若错误可重试，则执行退避等待并返回带递增 `_retryCount` 的新请求配置；
 * 否则返回 null（交由上层错误处理）。
 */
export async function prepareRetryConfig(
  error: unknown,
  options: RetryOptions = {}
): Promise<RetryableRequestConfig | null> {
  if (!shouldRetryRequest(error, options)) return null
  const axiosError = error as AxiosError
  const config = axiosError.config as RetryableRequestConfig
  const attempt = config._retryCount ?? 0
  const delayMs = computeRetryDelay(attempt, options)
  const sleep = options.sleep ?? sleepWithSignal
  const signal = isAbortSignal(config.signal) ? config.signal : undefined

  await sleep(delayMs, signal)

  if (config.signal?.aborted) {
    return null
  }
  return {
    ...config,
    _retryCount: attempt + 1
  }
}

export interface MergedAbortSignal {
  signal: AbortSignal
  cleanup: () => void
}

/**
 * 合并外部调用方 AbortSignal 与内部路由级 AbortSignal。
 * 优先使用原生 AbortSignal.any；运行环境不支持或存在非原生信号时手动转发 abort。
 */
export function mergeAbortSignals(
  external: AbortSignal | undefined,
  internal: AbortSignal
): MergedAbortSignal {
  if (!external) {
    return { signal: internal, cleanup: () => {} }
  }
  if (
    typeof AbortSignal !== 'undefined' &&
    typeof AbortSignal.any === 'function' &&
    isAbortSignal(external) &&
    isAbortSignal(internal)
  ) {
    return { signal: AbortSignal.any([external, internal]), cleanup: () => {} }
  }

  const merged = new AbortController()
  const onExternalAbort = (): void => {
    merged.abort(external.reason)
  }
  const onInternalAbort = (): void => {
    merged.abort(internal.reason)
  }

  if (external.aborted) {
    merged.abort(external.reason)
    return { signal: merged.signal, cleanup: () => {} }
  }
  if (internal.aborted) {
    merged.abort(internal.reason)
    return { signal: merged.signal, cleanup: () => {} }
  }

  external.addEventListener('abort', onExternalAbort, { once: true })
  internal.addEventListener('abort', onInternalAbort, { once: true })

  return {
    signal: merged.signal,
    cleanup: () => {
      external.removeEventListener('abort', onExternalAbort)
      internal.removeEventListener('abort', onInternalAbort)
    }
  }
}
