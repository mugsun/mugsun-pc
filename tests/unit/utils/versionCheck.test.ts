import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'

const notificationSpy = vi.fn(() => ({ close: vi.fn() }))

vi.mock('element-plus', () => ({
  ElNotification: (...args: unknown[]) => notificationSpy(...args),
  ElButton: { name: 'ElButton' }
}))

vi.mock('@/locales', () => ({
  default: {
    global: {
      te: () => false,
      t: (k: string) => k
    }
  }
}))

import {
  buildVersionUrl,
  checkAppVersion,
  computeVersionFingerprint,
  startVersionCheck,
  stopVersionCheck
} from '@/utils/sys/version-check'

function mockJsonResponse(body: unknown, ok = true): Response {
  return {
    ok,
    json: async () => body
  } as Response
}

beforeEach(() => {
  vi.useFakeTimers()
  notificationSpy.mockClear()
  stopVersionCheck()
  delete (window as Window & { __MUGSUN_HAS_DIRTY_FORM__?: boolean }).__MUGSUN_HAS_DIRTY_FORM__
})

afterEach(() => {
  stopVersionCheck()
  vi.useRealTimers()
  delete (window as Window & { __MUGSUN_HAS_DIRTY_FORM__?: boolean }).__MUGSUN_HAS_DIRTY_FORM__
})

describe('version-check 发版无痛检测', () => {
  it('规范化 baseUrl 并附带防缓存时间戳，按 hash -> buildTime -> version 提取指纹', () => {
    expect(buildVersionUrl('/admin', 123)).toBe('/admin/version.json?t=123')
    expect(buildVersionUrl('/admin/', 456)).toBe('/admin/version.json?t=456')
    expect(computeVersionFingerprint({ hash: 'abc', buildTime: 1, version: '1.0' })).toBe('abc')
    expect(computeVersionFingerprint({ buildTime: 1700000000, version: '1.0' })).toBe('1700000000')
    expect(computeVersionFingerprint({ version: '2.1.0' })).toBe('2.1.0')
    expect(computeVersionFingerprint({})).toBeNull()
  })

  it('首次记录基线不弹窗，版本变化弹一次持久化通知（同版本去重）', async () => {
    const fetchFn = vi
      .fn<typeof fetch>()
      .mockResolvedValueOnce(mockJsonResponse({ hash: 'v1' }))
      .mockResolvedValueOnce(mockJsonResponse({ hash: 'v1' }))
      .mockResolvedValueOnce(mockJsonResponse({ hash: 'v2' }))
      .mockResolvedValueOnce(mockJsonResponse({ hash: 'v2' }))

    const first = await checkAppVersion({ baseUrl: '/', fetchFn, now: () => 1000 })
    expect(first).toEqual({ status: 'baseline', baseline: 'v1', current: 'v1' })
    expect(fetchFn).toHaveBeenCalledWith('/version.json?t=1000', { cache: 'no-store' })
    expect(notificationSpy).not.toHaveBeenCalled()

    const second = await checkAppVersion({ baseUrl: '/', fetchFn, now: () => 2000 })
    expect(second.status).toBe('unchanged')
    expect(notificationSpy).not.toHaveBeenCalled()

    const third = await checkAppVersion({ baseUrl: '/', fetchFn, now: () => 3000 })
    expect(third).toEqual({ status: 'updated', baseline: 'v1', current: 'v2', dirtyForm: false })
    expect(notificationSpy).toHaveBeenCalledTimes(1)
    expect(notificationSpy).toHaveBeenCalledWith(
      expect.objectContaining({ duration: 0, type: 'info' })
    )

    // 同一新版本再次探测不重复弹窗
    await checkAppVersion({ baseUrl: '/', fetchFn, now: () => 4000 })
    expect(notificationSpy).toHaveBeenCalledTimes(1)
  })

  it('存在未保存表单时（window.__MUGSUN_HAS_DIRTY_FORM__）升级为 warning 提示', async () => {
    const onUpdate = vi.fn()
    const fetchFn = vi
      .fn<typeof fetch>()
      .mockResolvedValueOnce(mockJsonResponse({ buildTime: '100' }))
      .mockResolvedValueOnce(mockJsonResponse({ buildTime: '200' }))

    await checkAppVersion({ fetchFn, onUpdate })
    ;(window as Window & { __MUGSUN_HAS_DIRTY_FORM__?: boolean }).__MUGSUN_HAS_DIRTY_FORM__ = true

    const result = await checkAppVersion({ fetchFn, onUpdate })
    expect(result.dirtyForm).toBe(true)
    expect(onUpdate).toHaveBeenCalledWith({ baseline: '100', current: '200', dirtyForm: true })
  })

  it('startVersionCheck 支持定时轮询、visibilitychange 节流与 stopVersionCheck 清理', async () => {
    let clock = 10_000
    const fetchFn = vi.fn<typeof fetch>().mockResolvedValue(mockJsonResponse({ hash: 'base-hash' }))

    Object.defineProperty(document, 'visibilityState', {
      configurable: true,
      get: () => 'visible'
    })

    const stop = startVersionCheck({
      fetchFn,
      intervalMs: 600_000,
      visibilityThrottleMs: 60_000,
      now: () => clock
    })
    await Promise.resolve()
    expect(fetchFn).toHaveBeenCalledTimes(1)

    // 节流窗口内切回可见不重复请求
    clock += 10_000
    document.dispatchEvent(new Event('visibilitychange'))
    await Promise.resolve()
    expect(fetchFn).toHaveBeenCalledTimes(1)

    // 超过节流窗口后切回可见触发请求
    clock += 60_000
    document.dispatchEvent(new Event('visibilitychange'))
    await Promise.resolve()
    expect(fetchFn).toHaveBeenCalledTimes(2)

    // 定时 10 分钟触发请求
    await vi.advanceTimersByTimeAsync(600_000)
    expect(fetchFn).toHaveBeenCalledTimes(3)

    // 停止后不再触发
    stop()
    await vi.advanceTimersByTimeAsync(600_000)
    document.dispatchEvent(new Event('visibilitychange'))
    expect(fetchFn).toHaveBeenCalledTimes(3)
  })

  it('fetch 失败或返回非 200 时静默返回 error，不抛异常', async () => {
    const fetchNetFail = vi.fn<typeof fetch>().mockRejectedValueOnce(new Error('offline'))
    expect(await checkAppVersion({ fetchFn: fetchNetFail })).toEqual({
      status: 'error',
      baseline: null,
      current: null
    })

    const fetch404 = vi.fn<typeof fetch>().mockResolvedValueOnce(mockJsonResponse({}, false))
    expect(await checkAppVersion({ fetchFn: fetch404 })).toEqual({
      status: 'error',
      baseline: null,
      current: null
    })
  })
})
