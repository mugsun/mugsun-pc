import { beforeEach, describe, expect, it, vi } from 'vitest'
import type { AxiosAdapter, InternalAxiosRequestConfig } from 'axios'
import { AxiosError } from 'axios'

vi.mock('@/locales', () => ({ $t: (k: string) => k }))
vi.mock('@/store/modules/user', () => ({
  useUserStore: () => ({ accessToken: '', logOut: vi.fn() })
}))
const elError = vi.fn()
const elWarning = vi.fn()
const elSuccess = vi.fn()
// ElMessage 由 unplugin-auto-import 注入为全局
vi.stubGlobal('ElMessage', {
  error: (...a: unknown[]) => elError(...a),
  warning: (...a: unknown[]) => elWarning(...a),
  success: (...a: unknown[]) => elSuccess(...a)
})
vi.mock('element-plus', () => ({
  ElLoading: { service: () => ({ close: vi.fn() }) }
}))

import api from '@/utils/http'
import {
  HttpError,
  handleError,
  isDuplicateSubmitError,
  isHttpError,
  isNetworkError,
  isNoAnswerYet,
  showError,
  showNoAnswerYet,
  showSuccess
} from '@/utils/http/error'
import { toAcceptLanguage } from '@/utils/http/lang'
import { ApiStatus } from '@/utils/http/status'
import { setApiErrorReporter } from '@/utils/http/api-error-report'

const ok =
  (data: unknown, status = 200): AxiosAdapter =>
  async (config: InternalAxiosRequestConfig) => ({
    data,
    status,
    statusText: 'OK',
    headers: { 'content-type': 'application/json' },
    config
  })

beforeEach(() => {
  elError.mockReset()
  elWarning.mockReset()
  elSuccess.mockReset()
  setApiErrorReporter(null)
  vi.spyOn(console, 'error').mockImplementation(() => {})
  vi.spyOn(console, 'warn').mockImplementation(() => {})
})

describe('网络异常分类', () => {
  it('无响应时 code 为 0、errorKind 为 network，不再是 400', () => {
    const axiosErr = new AxiosError('Network Error', 'ERR_NETWORK', {
      url: '/api/system/x',
      method: 'get'
    } as InternalAxiosRequestConfig)
    let caught: unknown
    try {
      handleError(axiosErr)
    } catch (e) {
      caught = e
    }
    expect(caught).toBeInstanceOf(HttpError)
    const err = caught as HttpError
    expect(err.code).toBe(ApiStatus.network)
    expect(err.code).toBe(0)
    expect(err.errorKind).toBe('network')
    expect(isNetworkError(err)).toBe(true)
    expect(err.toLogData().error_kind).toBe('network')
  })
})

describe('handled 标记', () => {
  it('toast 之后打上 handled=true；静默请求不打', () => {
    const shown = new HttpError('x', 400)
    showError(shown, true)
    expect(elError).toHaveBeenCalledWith('x')
    expect(shown.handled).toBe(true)

    const silent = new HttpError('y', 400)
    showError(silent, false)
    expect(silent.handled).toBe(false)
  })

  it('request 失败后抛出的 HttpError 已带 handled', async () => {
    await expect(
      api.get({ url: '/biz-fail-1', adapter: ok({ code: 40001, msg: '请填写应用名称' }) })
    ).rejects.toMatchObject({ handled: true, bizCode: 40001, errorKind: 'business' })
  })
})

describe('业务失败带 biz_code 并上报（HTTP 200 + R.code 失败）', () => {
  it('注册了上报函数时调用一次，带 status=200 与 bizCode', async () => {
    const report = vi.fn()
    setApiErrorReporter(report)
    await expect(
      api.post({ url: '/biz-fail-2', data: { a: 1 }, adapter: ok({ code: 40012, msg: '太频繁' }) })
    ).rejects.toBeInstanceOf(HttpError)
    expect(report).toHaveBeenCalledWith({
      url: '/biz-fail-2',
      method: 'POST',
      status: 200,
      bizCode: 40012,
      message: '太频繁'
    })
  })

  it('未注册上报函数时不报错', async () => {
    await expect(
      api.get({ url: '/biz-fail-3', adapter: ok({ code: 500, msg: 'x' }) })
    ).rejects.toMatchObject({ bizCode: 500 })
  })

  it('成功响应不上报', async () => {
    const report = vi.fn()
    setApiErrorReporter(report)
    await expect(
      api.get({ url: '/ok', adapter: ok({ code: 200, msg: 'ok', data: 1 }) })
    ).resolves.toBe(1)
    expect(report).not.toHaveBeenCalled()
  })
})

describe('防重复提交拦截带显式标记', () => {
  it('相同变更请求在途时第二次被拦下：isDuplicateSubmit=true，请求不发出；正常错误不带该标记', async () => {
    let release!: () => void
    const calls: string[] = []
    const slow: AxiosAdapter = (config) => {
      calls.push(String(config.url))
      return new Promise((resolve) => {
        release = () =>
          resolve({
            data: { code: 200, msg: 'ok', data: null },
            status: 200,
            statusText: 'OK',
            headers: { 'content-type': 'application/json' },
            config
          })
      })
    }
    const req = { url: '/api/system/dup', data: { a: 1 }, adapter: slow, showErrorMessage: false }
    const first = api.post(req)
    const second = api.post(req)
    const err = (await second.catch((e: unknown) => e)) as HttpError
    expect(err).toBeInstanceOf(HttpError)
    expect(err.isDuplicateSubmit).toBe(true)
    expect(isDuplicateSubmitError(err)).toBe(true)
    expect(isNetworkError(err)).toBe(false)
    expect(calls).toHaveLength(1)
    release()
    await first

    expect(new HttpError('x', ApiStatus.error).isDuplicateSubmit).toBe(false)
    expect(isDuplicateSubmitError(new Error('x'))).toBe(false)
  })
})

describe('HttpError 全分支状态码、日志、提示与类型守卫（变异强测）', () => {
  it('handleError 覆盖 ERR_CANCELED、全部标准 HTTP 状态码、业务文案优先、空白回退与缺失状态码', () => {
    const cancelErr = new AxiosError('user aborted', 'ERR_CANCELED')
    expect(() => handleError(cancelErr)).toThrowError(HttpError)
    try {
      handleError(cancelErr)
    } catch (e) {
      const he = e as HttpError
      expect(he.canceled).toBe(true)
      expect(he.code).toBe(ApiStatus.error)
      expect(he.message).toBe('httpMsg.requestCancelled')
      expect(console.warn).toHaveBeenCalledWith('Request cancelled:', 'user aborted')
    }

    const statusExpectations: Array<[number, string]> = [
      [ApiStatus.unauthorized, 'httpMsg.unauthorized'],
      [ApiStatus.forbidden, 'httpMsg.forbidden'],
      [ApiStatus.notFound, 'httpMsg.notFound'],
      [ApiStatus.methodNotAllowed, 'httpMsg.methodNotAllowed'],
      [ApiStatus.requestTimeout, 'httpMsg.requestTimeout'],
      [ApiStatus.internalServerError, 'httpMsg.internalServerError'],
      [ApiStatus.badGateway, 'httpMsg.badGateway'],
      [ApiStatus.serviceUnavailable, 'httpMsg.serviceUnavailable'],
      [ApiStatus.gatewayTimeout, 'httpMsg.gatewayTimeout'],
      [418, 'httpMsg.internalServerError']
    ]
    for (const [status, expectedKey] of statusExpectations) {
      const ax = new AxiosError(
        'raw',
        'ERR_BAD_RESPONSE',
        { url: `/api/s/${status}`, method: 'post' } as InternalAxiosRequestConfig,
        null,
        {
          status,
          statusText: '',
          headers: {},
          config: {} as InternalAxiosRequestConfig,
          data: { code: status, msg: '   ' }
        }
      )
      try {
        handleError(ax)
      } catch (e) {
        const he = e as HttpError
        expect(he.message).toBe(expectedKey)
        expect(he.code).toBe(status)
        expect(he.bizCode).toBe(status)
        expect(he.method).toBe('POST')
        expect(he.url).toBe(`/api/s/${status}`)
        expect(he.data).toEqual({ code: status, msg: '   ' })
      }
    }

    // 业务文案优先，非数字 bizCode 忽略
    const bizAx = new AxiosError(
      'raw',
      'ERR_BAD_RESPONSE',
      { url: '/api/biz', method: 'delete' } as InternalAxiosRequestConfig,
      null,
      {
        status: 403,
        statusText: '',
        headers: {},
        config: {} as InternalAxiosRequestConfig,
        data: { code: 'STR_CODE' as unknown as number, msg: '无权访问该资源' }
      }
    )
    try {
      handleError(bizAx)
    } catch (e) {
      const he = e as HttpError
      expect(he.message).toBe('无权访问该资源')
      expect(he.bizCode).toBeUndefined()
      expect(he.method).toBe('DELETE')
    }

    // status=0 时回退 error.message 或 httpMsg.requestFailed，code 回退 ApiStatus.error
    const zeroStatusWithMsg = new AxiosError('custom fallback', 'ERR', undefined, null, {
      status: 0,
      statusText: '',
      headers: {},
      config: {} as InternalAxiosRequestConfig,
      data: { code: 0, msg: '' }
    })
    try {
      handleError(zeroStatusWithMsg)
    } catch (e) {
      const he = e as HttpError
      expect(he.message).toBe('custom fallback')
      expect(he.code).toBe(ApiStatus.error)
    }

    const zeroStatusEmptyMsg = new AxiosError('', 'ERR', undefined, null, {
      status: 0,
      statusText: '',
      headers: {},
      config: {} as InternalAxiosRequestConfig,
      data: { code: 0, msg: '' }
    })
    try {
      handleError(zeroStatusEmptyMsg)
    } catch (e) {
      const he = e as HttpError
      expect(he.message).toBe('httpMsg.requestFailed')
      expect(he.code).toBe(ApiStatus.error)
    }
  })

  it('超时判定、toLogData、showError/showNoAnswerYet/showSuccess 与全部类型守卫', () => {
    const nonTimeoutAbort = new AxiosError('connection reset', 'ECONNABORTED', {
      url: '/api/a',
      method: 'get'
    } as InternalAxiosRequestConfig)
    try {
      handleError(nonTimeoutAbort)
    } catch (e) {
      const he = e as HttpError
      expect(he.timedOut).toBe(false)
      expect(he.noAnswerYet).toBe(false)
      expect(he.method).toBe('GET')
    }

    const timeoutAbort = new AxiosError('TIMEOUT exceeded', 'ECONNABORTED')
    try {
      handleError(timeoutAbort)
    } catch (e) {
      const he = e as HttpError
      expect(he.timedOut).toBe(true)
      expect(he.noAnswerYet).toBe(true)
    }

    const gwTimeout = new HttpError('gw', ApiStatus.gatewayTimeout, {
      errorKind: 'http',
      data: { k: 1 },
      url: '/api/gw',
      method: 'PUT',
      bizCode: 504
    })
    expect(gwTimeout.name).toBe('HttpError')
    expect(gwTimeout.canceled).toBe(false)
    expect(gwTimeout.noAnswerYet).toBe(true)
    expect(isNoAnswerYet(gwTimeout)).toBe(true)
    expect(
      isNoAnswerYet(new HttpError('biz504', ApiStatus.gatewayTimeout, { errorKind: 'business' }))
    ).toBe(false)
    expect(isNoAnswerYet(new Error('plain'))).toBe(false)
    expect(isHttpError(gwTimeout)).toBe(true)
    expect(isHttpError(new Error('plain'))).toBe(false)
    expect(isNetworkError(new Error('plain'))).toBe(false)

    const logData = gwTimeout.toLogData()
    expect(logData.code).toBe(504)
    expect(logData.error_kind).toBe('http')
    expect(logData.biz_code).toBe(504)
    expect(logData.message).toBe('gw')
    expect(logData.data).toEqual({ k: 1 })
    expect(logData.url).toBe('/api/gw')
    expect(logData.method).toBe('PUT')
    expect(logData.timestamp).toMatch(/^\d{4}-\d{2}-\d{2}T/)
    expect(logData.stack).toBeTruthy()

    // showError 默认参数与 console.error
    const defaultErr = new HttpError('boom', 500)
    showError(defaultErr)
    expect(elError).toHaveBeenCalledWith('boom')
    expect(defaultErr.handled).toBe(true)
    expect(console.error).toHaveBeenCalledWith(
      '[HTTP Error]',
      expect.objectContaining({ message: 'boom' })
    )

    // showNoAnswerYet
    const pendingErr = new HttpError('wait', 0, { errorKind: 'network', timedOut: true })
    showNoAnswerYet(pendingErr, '请稍后确认')
    expect(elWarning).toHaveBeenCalledWith('请稍后确认')
    expect(pendingErr.handled).toBe(true)
    expect(console.warn).toHaveBeenCalledWith(
      '[HTTP No Answer Yet]',
      expect.objectContaining({ message: 'wait' })
    )

    // showSuccess 默认 true 与显式 false
    showSuccess('保存成功')
    expect(elSuccess).toHaveBeenCalledWith('保存成功')
    elSuccess.mockReset()
    showSuccess('静默成功', false)
    expect(elSuccess).not.toHaveBeenCalled()
  })

  it('toAcceptLanguage 覆盖大小写、空格、null/undefined 与透传语言', () => {
    expect(toAcceptLanguage('zh')).toBe('zh-CN')
    expect(toAcceptLanguage('ZH-CN')).toBe('zh-CN')
    expect(toAcceptLanguage('zh-cn')).toBe('zh-CN')
    expect(toAcceptLanguage(' en ')).toBe('en')
    expect(toAcceptLanguage('EN-US')).toBe('en')
    expect(toAcceptLanguage('   ')).toBe('zh-CN')
    expect(toAcceptLanguage(null)).toBe('zh-CN')
    expect(toAcceptLanguage(undefined)).toBe('zh-CN')
    expect(toAcceptLanguage(' fr ')).toBe('fr')
  })
})
