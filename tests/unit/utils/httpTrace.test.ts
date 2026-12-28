import { beforeEach, describe, expect, it, vi } from 'vitest'
import { isVNode, type VNode } from 'vue'
import { AxiosError, AxiosHeaders, type AxiosAdapter, type InternalAxiosRequestConfig } from 'axios'

vi.mock('@/locales', () => ({ $t: (k: string) => k }))
vi.mock('@/store/modules/user', () => ({
  useUserStore: () => ({ accessToken: '', refreshToken: '', logOut: vi.fn() })
}))

const copyTextMock = vi.fn<(text: string) => Promise<boolean>>()
vi.mock('@/utils/clipboard', () => ({
  copyText: (text: string) => copyTextMock(text)
}))

const elError = vi.fn()
const elSuccess = vi.fn()
vi.stubGlobal('ElMessage', {
  error: (...a: unknown[]) => elError(...a),
  warning: vi.fn(),
  success: (...a: unknown[]) => elSuccess(...a)
})

vi.mock('element-plus', () => ({
  ElLoading: { service: () => ({ close: vi.fn() }) }
}))

import api from '@/utils/http'
import { HttpError, handleError, showError } from '@/utils/http/error'
import { ApiStatus } from '@/utils/http/status'
import { TRACE_HEADER, extractTraceId, newTraceId } from '@/utils/http/traceId'

beforeEach(() => {
  elError.mockReset()
  elSuccess.mockReset()
  copyTextMock.mockReset()
  copyTextMock.mockResolvedValue(true)
  vi.spyOn(console, 'error').mockImplementation(() => {})
  vi.spyOn(console, 'warn').mockImplementation(() => {})
})

describe('extractTraceId', () => {
  it('newTraceId 生成 32 位小写十六进制且每次不同', () => {
    const a = newTraceId()
    const b = newTraceId()
    expect(a).toMatch(/^[0-9a-f]{32}$/)
    expect(b).toMatch(/^[0-9a-f]{32}$/)
    expect(a).not.toBe(b)
  })

  it('优先读取响应头 x-trace-id（大小写不敏感），否则回退请求头 X-Trace-Id', () => {
    const resHeaders = new AxiosHeaders({ 'x-trace-id': '  resp-trace-123  ' })
    const reqHeaders = new AxiosHeaders({ 'X-Trace-Id': 'req-trace-456' })
    expect(extractTraceId(resHeaders, reqHeaders)).toBe('resp-trace-123')

    expect(extractTraceId({ 'X-TRACE-ID': 'plain-resp-id' }, reqHeaders)).toBe('plain-resp-id')
    expect(extractTraceId({ 'x-trace-id': '  trimmed-plain  ' }, reqHeaders)).toBe('trimmed-plain')
    expect(extractTraceId({ 'x-trace-id': '   ' }, reqHeaders)).toBe('req-trace-456')
    expect(extractTraceId(undefined, { 'x-trace-id': 'req-only-id' })).toBe('req-only-id')
    expect(extractTraceId(null, undefined)).toBeUndefined()
    expect(extractTraceId('not-an-object', 42)).toBeUndefined()
    expect(extractTraceId({ 'x-trace-id': 123 }, { 'x-other': 'abc' })).toBeUndefined()
    expect(extractTraceId(new AxiosHeaders({ 'x-trace-id': '   ' }), undefined)).toBeUndefined()
    expect(extractTraceId({ get: () => 123 }, undefined)).toBeUndefined()
    const getterHeaders = {
      get: (k: string) => (k === TRACE_HEADER ? '  getter-id  ' : undefined)
    }
    expect(extractTraceId(getterHeaders, undefined)).toBe('getter-id')
    const emptyGetter = { get: () => '' }
    expect(extractTraceId(emptyGetter, reqHeaders)).toBe('req-trace-456')
  })
})

describe('HTTP X-Trace-Id 全局注入与回传', () => {
  it('请求拦截器自动为未带 X-Trace-Id 的请求注入 32 位 hex traceId，且不覆盖显式传入的值', async () => {
    const seen: string[] = []
    const adapter: AxiosAdapter = async (config: InternalAxiosRequestConfig) => {
      seen.push(String(config.headers.get(TRACE_HEADER) || ''))
      return {
        data: { code: 200, msg: 'ok', data: 'done' },
        status: 200,
        statusText: 'OK',
        headers: { 'content-type': 'application/json' },
        config
      }
    }

    await api.get({ url: '/trace-auto', adapter })
    expect(seen[0]).toMatch(/^[0-9a-f]{32}$/)

    await api.get({
      url: '/trace-explicit',
      headers: { [TRACE_HEADER]: 'custom-trace-id-0001' },
      adapter
    })
    expect(seen[1]).toBe('custom-trace-id-0001')
  })

  it('业务失败与 HTTP 5xx/网络错误均写入 HttpError.traceId（响应头优先，缺失回退请求头）', async () => {
    const bizAdapter: AxiosAdapter = async (config) => ({
      data: { code: 500, msg: '服务繁忙' },
      status: 200,
      statusText: 'OK',
      headers: { 'content-type': 'application/json', 'x-trace-id': 'server-biz-trace-0001' },
      config
    })
    const bizErr = (await api
      .get({ url: '/trace-biz', adapter: bizAdapter, showErrorMessage: false })
      .catch((e) => e)) as HttpError
    expect(bizErr).toBeInstanceOf(HttpError)
    expect(bizErr.traceId).toBe('server-biz-trace-0001')
    expect(bizErr.toLogData().trace_id).toBe('server-biz-trace-0001')

    const err500Adapter: AxiosAdapter = async (config) => {
      throw new AxiosError('boom', 'ERR_BAD_RESPONSE', config, null, {
        status: 500,
        statusText: 'Internal Server Error',
        headers: { 'x-trace-id': 'server-500-trace-9999' },
        config,
        data: { msg: '内部错误' }
      })
    }
    const err500 = (await api
      .get({
        url: '/trace-500',
        headers: { [TRACE_HEADER]: 'client-fallback-1111' },
        adapter: err500Adapter,
        showErrorMessage: false
      })
      .catch((e) => e)) as HttpError
    expect(err500.traceId).toBe('server-500-trace-9999')

    const networkAxiosErr = new AxiosError('Network Error', 'ERR_NETWORK', {
      url: '/trace-net',
      method: 'get',
      headers: new AxiosHeaders({ [TRACE_HEADER]: 'client-net-trace-abcd1234' })
    } as InternalAxiosRequestConfig)
    let netErr!: HttpError
    try {
      handleError(networkAxiosErr)
    } catch (e) {
      netErr = e as HttpError
    }
    expect(netErr.traceId).toBe('client-net-trace-abcd1234')
  })
})

describe('showError 可点击 traceId 标签', () => {
  it('5xx / 网络错误 / 超时或 504 带 traceId 时渲染 VNode 并支持一键复制', async () => {
    const fullTrace = '0123456789abcdef01234567deadbeef'
    const cases = [
      new HttpError('服务器错误', ApiStatus.internalServerError, { traceId: fullTrace }),
      new HttpError('网络异常', ApiStatus.network, { errorKind: 'network', traceId: fullTrace }),
      new HttpError('请求超时', ApiStatus.requestTimeout, { timedOut: true, traceId: fullTrace }),
      new HttpError('网关超时', ApiStatus.gatewayTimeout, { traceId: fullTrace })
    ]

    for (const err of cases) {
      elError.mockReset()
      elSuccess.mockReset()
      copyTextMock.mockReset()
      copyTextMock.mockResolvedValue(true)

      showError(err, true)
      expect(err.handled).toBe(true)
      expect(elError).toHaveBeenCalledTimes(1)
      const payload = elError.mock.calls[0][0] as { message: VNode }
      expect(isVNode(payload.message)).toBe(true)

      const children = payload.message.children as VNode[]
      expect(children[0].children).toBe(err.message)
      const button = children[1]
      expect(button.type).toBe('button')
      expect(button.props?.title).toBe(fullTrace)
      expect(button.props?.['data-trace-id']).toBe(fullTrace)
      expect(button.children).toBe('#deadbeef')

      const stopPropagation = vi.fn()
      ;(button.props?.onClick as (e: { stopPropagation: () => void }) => void)({ stopPropagation })
      await Promise.resolve()
      await Promise.resolve()
      expect(stopPropagation).toHaveBeenCalled()
      expect(copyTextMock).toHaveBeenCalledWith(fullTrace)
      expect(elSuccess).toHaveBeenCalledWith('httpMsg.traceIdCopied')
    }
  })

  it('短 traceId（<=8 位）显示完整值；copyText 失败时不弹成功提示', async () => {
    copyTextMock.mockResolvedValue(false)
    const err = new HttpError('错误', 502, { traceId: 'abc12345' })
    showError(err, true)
    const payload = elError.mock.calls[0][0] as { message: VNode }
    const button = (payload.message.children as VNode[])[1]
    expect(button.children).toBe('#abc12345')
    ;(button.props?.onClick as (e: { stopPropagation: () => void }) => void)({
      stopPropagation: vi.fn()
    })
    await Promise.resolve()
    await Promise.resolve()
    expect(elSuccess).not.toHaveBeenCalled()
  })

  it('无 traceId 或普通 4xx（非网络/非超时）保持纯文本提示', () => {
    showError(new HttpError('服务器错误', 500), true)
    expect(elError).toHaveBeenLastCalledWith('服务器错误')

    showError(new HttpError('参数错误', 400, { traceId: 'trace-400' }), true)
    expect(elError).toHaveBeenLastCalledWith('参数错误')

    showError(new HttpError('无权限', 403, { traceId: 'trace-403' }), true)
    expect(elError).toHaveBeenLastCalledWith('无权限')

    showError(new HttpError('未找到', 404, { traceId: 'trace-404' }), true)
    expect(elError).toHaveBeenLastCalledWith('未找到')
  })
})
