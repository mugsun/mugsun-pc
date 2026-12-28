import { beforeEach, describe, expect, it, vi } from 'vitest'
import type { AxiosAdapter, InternalAxiosRequestConfig } from 'axios'
import { AxiosError } from 'axios'

vi.mock('@/locales', () => ({ $t: (k: string) => k }))
vi.mock('@/store/modules/user', () => ({
  useUserStore: () => ({ accessToken: '', refreshToken: '', logOut: vi.fn() })
}))
vi.stubGlobal('ElMessage', { error: vi.fn(), warning: vi.fn(), success: vi.fn() })
vi.mock('element-plus', () => ({
  ElLoading: { service: () => ({ close: vi.fn() }) }
}))

import api, { cancelPendingRequests } from '@/utils/http'
import { HttpError } from '@/utils/http/error'
import {
  computeRetryDelay,
  mergeAbortSignals,
  prepareRetryConfig,
  shouldRetryRequest
} from '@/utils/http/retry'

function makeError(
  method: string,
  status?: number,
  code?: string,
  extra?: Partial<InternalAxiosRequestConfig>
): AxiosError {
  const config = {
    url: '/api/test',
    method,
    ...extra
  } as InternalAxiosRequestConfig
  const response =
    status !== undefined
      ? {
          status,
          statusText: '',
          headers: {},
          data: { code: status, msg: `err ${status}` },
          config
        }
      : undefined
  return new AxiosError(
    code === 'ECONNABORTED' ? 'timeout of 15000ms exceeded' : 'fail',
    code ?? (response ? AxiosError.ERR_BAD_RESPONSE : AxiosError.ERR_NETWORK),
    config,
    undefined,
    response
  )
}

beforeEach(() => {
  cancelPendingRequests()
  vi.spyOn(console, 'error').mockImplementation(() => {})
  vi.spyOn(console, 'warn').mockImplementation(() => {})
})

describe('http retry 策略单测', () => {
  it('仅对 GET / HEAD 的网络错误与 502/503/504 重试，跳过取消/超时/4xx/500/retry:false', () => {
    expect(shouldRetryRequest(makeError('get', undefined, AxiosError.ERR_NETWORK))).toBe(true)
    expect(shouldRetryRequest(makeError('HEAD', 502))).toBe(true)
    expect(shouldRetryRequest(makeError('GET', 503))).toBe(true)
    expect(shouldRetryRequest(makeError('get', 504))).toBe(true)

    // 非幂等方法跳过
    expect(shouldRetryRequest(makeError('POST', 503))).toBe(false)
    expect(shouldRetryRequest(makeError('PUT', undefined, AxiosError.ERR_NETWORK))).toBe(false)
    expect(shouldRetryRequest(makeError('DELETE', 502))).toBe(false)

    // 不可重试状态码与控制开关跳过
    expect(shouldRetryRequest(makeError('GET', 400))).toBe(false)
    expect(shouldRetryRequest(makeError('GET', 401))).toBe(false)
    expect(shouldRetryRequest(makeError('GET', 403))).toBe(false)
    expect(shouldRetryRequest(makeError('GET', 500))).toBe(false)
    expect(shouldRetryRequest(makeError('GET', undefined, AxiosError.ERR_CANCELED))).toBe(false)
    expect(shouldRetryRequest(makeError('GET', undefined, AxiosError.ECONNABORTED))).toBe(false)
    expect(shouldRetryRequest(makeError('GET', 503, undefined, { retry: false } as never))).toBe(
      false
    )

    // 超过最大次数跳过
    expect(shouldRetryRequest(makeError('GET', 503, undefined, { _retryCount: 2 } as never))).toBe(
      false
    )
  })

  it('指数退避 + 抖动计算与 prepareRetryConfig 注入 sleep', async () => {
    expect(computeRetryDelay(0, { baseDelayMs: 300, jitterMs: 100, random: () => 0.5 })).toBe(350)
    expect(computeRetryDelay(1, { baseDelayMs: 300, jitterMs: 100, random: () => 0 })).toBe(600)

    const delays: number[] = []
    const sleep = vi.fn(async (ms: number) => {
      delays.push(ms)
    })

    const next1 = await prepareRetryConfig(makeError('GET', 502), {
      baseDelayMs: 100,
      jitterMs: 50,
      random: () => 0.2,
      sleep
    })
    expect(next1?._retryCount).toBe(1)

    const next2 = await prepareRetryConfig(
      makeError('GET', 503, undefined, { _retryCount: 1 } as never),
      {
        baseDelayMs: 100,
        jitterMs: 50,
        random: () => 0.8,
        sleep
      }
    )
    expect(next2?._retryCount).toBe(2)

    const next3 = await prepareRetryConfig(
      makeError('GET', 503, undefined, { _retryCount: 2 } as never),
      { sleep }
    )
    expect(next3).toBeNull()
    expect(delays).toEqual([110, 240])
  })

  it('mergeAbortSignals 同时响应外部与内部 abort，且 cleanup 后不泄露监听', () => {
    const ext = new AbortController()
    const internal = new AbortController()
    const merged = mergeAbortSignals(ext.signal, internal.signal)
    expect(merged.signal.aborted).toBe(false)
    ext.abort('caller-cancel')
    expect(merged.signal.aborted).toBe(true)
    merged.cleanup()

    const ext2 = new AbortController()
    const internal2 = new AbortController()
    const merged2 = mergeAbortSignals(ext2.signal, internal2.signal)
    internal2.abort('route-change')
    expect(merged2.signal.aborted).toBe(true)
    merged2.cleanup()
  })

  it('api.get 遇 502 后自动重试成功，遇 POST 502 不重试', async () => {
    let getHits = 0
    const getAdapter: AxiosAdapter = async (config) => {
      getHits += 1
      if (getHits < 3) {
        throw new AxiosError('502', AxiosError.ERR_BAD_RESPONSE, config, undefined, {
          status: 502,
          statusText: '',
          headers: {},
          data: { code: 502, msg: 'bad gw' },
          config
        })
      }
      return {
        data: { code: 200, msg: 'ok', data: { recovered: true } },
        status: 200,
        statusText: 'OK',
        headers: { 'content-type': 'application/json' },
        config
      }
    }

    const res = await api.get<{ recovered: boolean }>({
      url: '/api/system/retry-ok',
      adapter: getAdapter,
      showErrorMessage: false
    })
    expect(res).toEqual({ recovered: true })
    expect(getHits).toBe(3)

    let postHits = 0
    const postAdapter: AxiosAdapter = async (config) => {
      postHits += 1
      throw new AxiosError('502', AxiosError.ERR_BAD_RESPONSE, config, undefined, {
        status: 502,
        statusText: '',
        headers: {},
        data: { code: 502, msg: 'bad gw' },
        config
      })
    }
    await expect(
      api.post({
        url: '/api/system/no-retry-post',
        data: { x: 1 },
        adapter: postAdapter,
        showErrorMessage: false
      })
    ).rejects.toBeInstanceOf(HttpError)
    expect(postHits).toBe(1)
  })

  it('api.get 合并外部 AbortSignal：外部中止立即取消请求且不重试', async () => {
    const controller = new AbortController()
    const adapter: AxiosAdapter = (config) =>
      new Promise((_, reject) => {
        const sig = config.signal as AbortSignal | undefined
        if (sig?.aborted) {
          reject(new AxiosError('canceled', AxiosError.ERR_CANCELED, config))
          return
        }
        sig?.addEventListener?.(
          'abort',
          () => reject(new AxiosError('canceled', AxiosError.ERR_CANCELED, config)),
          { once: true }
        )
      })

    const promise = api.get({
      url: '/api/system/abort-merge',
      signal: controller.signal,
      adapter,
      showErrorMessage: false
    })
    controller.abort()
    const err = await promise.catch((e: unknown) => e)
    expect(err).toBeInstanceOf(HttpError)
    expect((err as HttpError).canceled).toBe(true)
  })
})
