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
  shouldRetryRequest,
  sleepWithSignal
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

    // 非 AxiosError / 无 config / 默认 GET / 无 code / 超时 ETIMEDOUT / 已 aborted 信号
    expect(shouldRetryRequest(new Error('plain'))).toBe(false)
    expect(shouldRetryRequest(new AxiosError('no cfg', AxiosError.ERR_NETWORK))).toBe(false)
    const noMethodErr = new AxiosError('net', '', { url: '/x' } as InternalAxiosRequestConfig)
    expect(shouldRetryRequest(noMethodErr)).toBe(true)
    const timedOutErr = new AxiosError('slow', AxiosError.ETIMEDOUT, {
      url: '/x',
      method: 'GET'
    } as InternalAxiosRequestConfig)
    expect(shouldRetryRequest(timedOutErr)).toBe(false)
    const nonTimeoutAbort = new AxiosError('aborted', AxiosError.ECONNABORTED, {
      url: '/x',
      method: 'GET'
    } as InternalAxiosRequestConfig)
    expect(shouldRetryRequest(nonTimeoutAbort)).toBe(false)
    const preAborted = new AbortController()
    preAborted.abort()
    expect(
      shouldRetryRequest(
        makeError('GET', undefined, AxiosError.ERR_NETWORK, { signal: preAborted.signal })
      )
    ).toBe(false)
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

  it('computeRetryDelay 负数 attempt 钳位为 0 且支持默认选项', () => {
    expect(computeRetryDelay(-3, { baseDelayMs: 100, jitterMs: 50, random: () => 0 })).toBe(100)
    const d = computeRetryDelay(0)
    expect(d).toBeGreaterThanOrEqual(300)
    expect(d).toBeLessThanOrEqual(450)
  })

  it('sleepWithSignal 支持正常延时与 AbortSignal 提前/中途取消', async () => {
    await sleepWithSignal(1)
    const already = new AbortController()
    already.abort()
    await expect(sleepWithSignal(50, already.signal)).rejects.toMatchObject({
      code: AxiosError.ERR_CANCELED
    })

    const mid = new AbortController()
    const p = sleepWithSignal(500, mid.signal)
    mid.abort()
    await expect(p).rejects.toMatchObject({ code: AxiosError.ERR_CANCELED })
  })

  it('prepareRetryConfig 在等待期间信号被取消时返回 null', async () => {
    const ac = new AbortController()
    const res = await prepareRetryConfig(makeError('GET', 502, undefined, { signal: ac.signal }), {
      sleep: async () => {
        ac.abort()
      }
    })
    expect(res).toBeNull()
  })

  it('mergeAbortSignals 覆盖无 external、AbortSignal.any 分支与手动转发回退分支', () => {
    const onlyInternal = new AbortController()
    const m0 = mergeAbortSignals(undefined, onlyInternal.signal)
    expect(m0.signal).toBe(onlyInternal.signal)
    m0.cleanup()

    // 原生分支
    const ext = new AbortController()
    const internal = new AbortController()
    const merged = mergeAbortSignals(ext.signal, internal.signal)
    expect(merged.signal.aborted).toBe(false)
    ext.abort('caller-cancel')
    expect(merged.signal.aborted).toBe(true)
    expect(merged.signal.reason).toBe('caller-cancel')
    merged.cleanup()

    // 强制走无 AbortSignal.any 的手动转发与预取消分支
    const origAny = AbortSignal.any
    Object.defineProperty(AbortSignal, 'any', { value: undefined, configurable: true })
    try {
      const e1 = new AbortController()
      const i1 = new AbortController()
      const m1 = mergeAbortSignals(e1.signal, i1.signal)
      expect(m1.signal.aborted).toBe(false)
      e1.abort('ext-manual')
      expect(m1.signal.aborted).toBe(true)
      expect(m1.signal.reason).toBe('ext-manual')
      m1.cleanup()

      const e2 = new AbortController()
      const i2 = new AbortController()
      const m2 = mergeAbortSignals(e2.signal, i2.signal)
      i2.abort('int-manual')
      expect(m2.signal.aborted).toBe(true)
      expect(m2.signal.reason).toBe('int-manual')
      m2.cleanup()

      const ePre = new AbortController()
      ePre.abort('pre-ext')
      const mPreExt = mergeAbortSignals(ePre.signal, new AbortController().signal)
      expect(mPreExt.signal.aborted).toBe(true)
      expect(mPreExt.signal.reason).toBe('pre-ext')
      mPreExt.cleanup()

      const iPre = new AbortController()
      iPre.abort('pre-int')
      const mPreInt = mergeAbortSignals(new AbortController().signal, iPre.signal)
      expect(mPreInt.signal.aborted).toBe(true)
      expect(mPreInt.signal.reason).toBe('pre-int')
      mPreInt.cleanup()

      // cleanup 移除监听后不再触发
      const e3 = new AbortController()
      const i3 = new AbortController()
      const m3 = mergeAbortSignals(e3.signal, i3.signal)
      m3.cleanup()
      e3.abort('after-cleanup')
      i3.abort('after-cleanup')
      expect(m3.signal.aborted).toBe(false)
    } finally {
      Object.defineProperty(AbortSignal, 'any', { value: origAny, configurable: true })
    }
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
