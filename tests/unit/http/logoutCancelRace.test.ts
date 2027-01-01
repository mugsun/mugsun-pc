import { beforeEach, describe, expect, it, vi } from 'vitest'
import { createPinia, setActivePinia } from 'pinia'
import type { AxiosAdapter, InternalAxiosRequestConfig } from 'axios'
import { AxiosError } from 'axios'

/**
 * 登出撤销竞态测试：
 *
 * 直接加载真实 `useUserStore` 与真实 `@/utils/http`（不 mock 二者），验证：
 * - `logOut()` 触发的 `POST /api/auth/logout` 在同步、微任务及在途阶段被 `cancelPendingRequests()`
 *   调用时绝不被中止，携带捕获的旧 `Authorization` 与 `refreshToken` 完整送达；
 * - 普通业务请求（含查询串带 `/auth/logout` 的日志查询）仍正常受 `cancelPendingRequests()` 中断；
 * - `/api/auth/logout`、`/api/app/auth/logout` 及显式 `skipCancel: true` 请求不进 `pendingMap`；
 * - 同步发包后即使同 tick 写入新用户令牌，登出包仍只携带旧令牌，绝不误销新会话。
 */

interface RecordedRequest {
  url: string
  method: string
  authorization?: string
  data?: unknown
  signalAbortedAtDispatch: boolean
}

const hoisted = vi.hoisted(() => ({
  routerPush: vi.fn(),
  dispatch: null as unknown as AxiosAdapter
}))

vi.mock('@/locales', () => ({ $t: (k: string) => k }))
vi.stubGlobal('ElMessage', { error: vi.fn(), warning: vi.fn(), success: vi.fn() })
vi.mock('element-plus', () => ({
  ElLoading: { service: () => ({ close: vi.fn() }) }
}))
vi.mock('@/router', () => ({
  router: {
    currentRoute: { value: { path: '/dashboard/console', fullPath: '/dashboard/console' } },
    replace: (...args: any[]) => hoisted.routerPush(...args)
  }
}))
vi.mock('@/utils/router', () => ({ setPageTitle: vi.fn() }))
vi.mock('@/router/guards/beforeEach', () => ({ resetRouterState: vi.fn() }))
vi.mock('@/store/modules/setting', () => ({ useSettingStore: () => ({ $state: {} }) }))
vi.mock('@/store/modules/worktab', () => ({
  useWorktabStore: () => ({ $state: {}, clearAll: vi.fn() })
}))
vi.mock('@/store/modules/menu', () => ({ useMenuStore: () => ({ setHomePath: vi.fn() }) }))
vi.mock('@/store/modules/topMenu', () => ({ useTopMenuStore: () => ({ reset: vi.fn() }) }))
vi.mock('@/store/modules/dict', () => ({ useDictStore: () => ({ clear: vi.fn() }) }))
vi.mock('@/store/modules/message', () => ({ useMessageStore: () => ({ reset: vi.fn() }) }))
vi.mock('@/plugins/track', () => ({ trackReset: vi.fn() }))
vi.mock('@/utils/lock/lockSecret', () => ({ clearLockSecret: vi.fn() }))
vi.mock('@/utils/crypto/transportKey', () => ({ clearTransportKey: vi.fn() }))
vi.mock('@/utils/storage/storage-config', () => ({
  StorageConfig: { LAST_USER_ID_KEY: 'last_user_id' }
}))

// 劫持真实 axios 实例的默认 adapter，模拟真实浏览器 XHR/fetch 的 AbortSignal 行为
vi.mock('axios', async (importOriginal) => {
  const actual = (await importOriginal()) as any
  const origCreate = actual.default.create.bind(actual.default)
  actual.default.create = (cfg: unknown) => {
    const inst = origCreate(cfg)
    inst.defaults.adapter = (config: InternalAxiosRequestConfig) => hoisted.dispatch(config)
    return inst
  }
  return actual
})

import api, { cancelPendingRequests } from '@/utils/http'
import { HttpError } from '@/utils/http/error'
import { useUserStore } from '@/store/modules/user'

function readAuthHeader(config: InternalAxiosRequestConfig): string | undefined {
  const val = config.headers?.get?.('Authorization') ?? (config.headers as any)?.Authorization
  return typeof val === 'string' ? val : undefined
}

function makeAbortAwareAdapter(
  recorded: RecordedRequest[],
  abortedUrls: string[],
  delayMs = 15
): AxiosAdapter {
  return (config: InternalAxiosRequestConfig) => {
    const url = String(config.url || '')
    const signal = config.signal as AbortSignal | undefined
    if (signal?.aborted) {
      abortedUrls.push(url)
      return Promise.reject(new AxiosError('canceled', AxiosError.ERR_CANCELED, config))
    }
    recorded.push({
      url,
      method: (config.method || 'GET').toUpperCase(),
      authorization: readAuthHeader(config),
      data: typeof config.data === 'string' ? JSON.parse(config.data) : config.data,
      signalAbortedAtDispatch: !!signal?.aborted
    })
    return new Promise((resolve, reject) => {
      const onAbort = () => {
        clearTimeout(timer)
        abortedUrls.push(url)
        reject(new AxiosError('canceled', AxiosError.ERR_CANCELED, config))
      }
      signal?.addEventListener?.('abort', onAbort, { once: true })
      const timer = setTimeout(() => {
        signal?.removeEventListener?.('abort', onAbort)
        resolve({
          data: { code: 200, msg: 'ok', data: { ok: true } },
          status: 200,
          statusText: 'OK',
          headers: { 'content-type': 'application/json' },
          config
        })
      }, delayMs)
    })
  }
}

beforeEach(() => {
  setActivePinia(createPinia())
  localStorage.clear()
  sessionStorage.clear()
  hoisted.routerPush.mockReset()
  cancelPendingRequests()
  vi.spyOn(console, 'error').mockImplementation(() => {})
  vi.spyOn(console, 'warn').mockImplementation(() => {})
})

describe('登出撤销与路由切换 cancelPendingRequests 竞态回归', () => {
  it('Rollup 生产包竞态：logOut 须同步发起 /api/auth/logout，且 router.replace 触发 cancelPendingRequests 后绝不被中止', async () => {
    const recorded: RecordedRequest[] = []
    const abortedUrls: string[] = []
    hoisted.dispatch = makeAbortAwareAdapter(recorded, abortedUrls, 25)
    const postSpy = vi.spyOn(api, 'post')

    // 模拟真实 vue-router：在导航守卫微任务及路由切换期间触发 cancelPendingRequests()
    hoisted.routerPush.mockImplementation(() => {
      void Promise.resolve().then(() => cancelPendingRequests())
      setTimeout(() => cancelPendingRequests(), 5)
      return Promise.resolve()
    })

    const store = useUserStore()
    store.setToken('prod-access-1', 'prod-refresh-1')
    store.setLoginStatus(true)

    store.logOut()

    // 1) 不能依赖异步动态 import('@/utils/http') 延迟发包，logOut 返回前就必须同步发起登出请求
    expect(postSpy).toHaveBeenCalledTimes(1)
    expect(postSpy).toHaveBeenCalledWith(
      expect.objectContaining({
        url: '/api/auth/logout',
        skipAuthRefresh: true,
        skipCancel: true
      })
    )

    // 2) 紧接同步、微任务及在途阶段触发 cancelPendingRequests()，登出包必须完整送达而非被中止
    cancelPendingRequests()

    await vi.waitFor(() => {
      expect(recorded).toHaveLength(1)
    })
    // 等待模拟网络响应落地，确认在途阶段也未被 abort
    await new Promise((r) => setTimeout(r, 40))

    expect(abortedUrls).toEqual([])
    expect(recorded[0]).toEqual({
      url: '/api/auth/logout',
      method: 'POST',
      authorization: 'prod-access-1',
      data: { refreshToken: 'prod-refresh-1' },
      signalAbortedAtDispatch: false
    })
    postSpy.mockRestore()
  })

  it('/api/auth/logout 与 /api/app/auth/logout 及 skipCancel 请求不入 pendingMap，普通业务请求仍正常中断', async () => {
    const recorded: RecordedRequest[] = []
    const abortedUrls: string[] = []
    hoisted.dispatch = makeAbortAwareAdapter(recorded, abortedUrls, 25)

    const bizReq = api.get({ url: '/api/system/user/list', showErrorMessage: false })
    const queryDecoyReq = api.get({
      url: '/api/system/log?path=/auth/logout',
      showErrorMessage: false
    })
    const logoutReq = api.post({
      url: '/api/auth/logout',
      data: { refreshToken: 'rt-web' },
      showErrorMessage: false
    })
    const appLogoutReq = api.post({
      url: '/api/app/auth/logout',
      data: { refreshToken: 'rt-app' },
      showErrorMessage: false
    })
    const skipCancelReq = api.post({
      url: '/api/system/audit/beacon',
      data: { event: 'leave' },
      skipCancel: true,
      showErrorMessage: false
    })

    // 路由中断发生在派发前与微任务后
    cancelPendingRequests()
    await Promise.resolve()
    cancelPendingRequests()

    const [bizRes, decoyRes, logoutRes, appLogoutRes, skipCancelRes] = await Promise.allSettled([
      bizReq,
      queryDecoyReq,
      logoutReq,
      appLogoutReq,
      skipCancelReq
    ])

    expect(bizRes.status).toBe('rejected')
    expect((bizRes as PromiseRejectedResult).reason).toBeInstanceOf(HttpError)
    expect(((bizRes as PromiseRejectedResult).reason as HttpError).canceled).toBe(true)

    expect(decoyRes.status).toBe('rejected')
    expect((decoyRes as PromiseRejectedResult).reason).toBeInstanceOf(HttpError)
    expect(((decoyRes as PromiseRejectedResult).reason as HttpError).canceled).toBe(true)

    expect(logoutRes).toEqual({ status: 'fulfilled', value: { ok: true } })
    expect(appLogoutRes).toEqual({ status: 'fulfilled', value: { ok: true } })
    expect(skipCancelRes).toEqual({ status: 'fulfilled', value: { ok: true } })

    expect(recorded.map((r) => r.url)).toEqual([
      '/api/auth/logout',
      '/api/app/auth/logout',
      '/api/system/audit/beacon'
    ])
    expect(abortedUrls).not.toContain('/api/auth/logout')
    expect(abortedUrls).not.toContain('/api/app/auth/logout')
    expect(abortedUrls).not.toContain('/api/system/audit/beacon')
  })

  it('logOut 同步发起撤销请求，即使同 tick 切账号写入新令牌也不覆盖旧 Authorization', async () => {
    const recorded: RecordedRequest[] = []
    const abortedUrls: string[] = []
    hoisted.dispatch = makeAbortAwareAdapter(recorded, abortedUrls, 10)
    hoisted.routerPush.mockImplementation(() =>
      Promise.resolve().then(() => cancelPendingRequests())
    )

    const store = useUserStore()
    store.setToken('old-user-access', 'old-user-refresh')
    store.setLoginStatus(true)

    store.logOut()
    // 同 tick 模拟快速切换账号登录
    store.setToken('new-user-access', 'new-user-refresh')

    await vi.waitFor(() => {
      expect(recorded).toHaveLength(1)
    })
    expect(abortedUrls).toEqual([])
    expect(recorded[0]).toMatchObject({
      url: '/api/auth/logout',
      authorization: 'old-user-access',
      data: { refreshToken: 'old-user-refresh' }
    })
  })
})

describe('真实 Store 会话边界', () => {
  it.each(['login', 'logout', 'renewal'])(
    '%s 取消上次 401 的延时登出和提示防抖',
    async (boundary) => {
      vi.useFakeTimers()
      try {
        const store = useUserStore()
        store.setToken('tok-a')
        store.setLoginStatus(true)
        const unauthorized = () =>
          api.get({
            url: '/private',
            adapter: async (config) => ({
              data: { code: 401 },
              status: 200,
              statusText: 'OK',
              config,
              headers: {}
            })
          })
        await expect(unauthorized()).rejects.toMatchObject({ code: 401 })
        expect(vi.getTimerCount()).toBeGreaterThan(0)
        if (boundary === 'logout') store.logOut({ revokeRemote: false, broadcast: false })
        else if (boundary === 'renewal') store.setToken('tok-b')
        else store.setLoginStatus(true)
        expect(vi.getTimerCount()).toBe(0)

        if (boundary !== 'renewal') store.startSession('tok-b')
        await vi.advanceTimersByTimeAsync(501)
        expect(store.accessToken).toBe('tok-b')
        expect(store.isLogin).toBe(true)
        const logout = vi.spyOn(store, 'logOut').mockImplementation(() => undefined)
        await expect(unauthorized()).rejects.toMatchObject({ code: 401 })
        await vi.advanceTimersByTimeAsync(501)
        expect(logout).toHaveBeenCalledTimes(1)
        store.setLoginStatus(false)
      } finally {
        vi.useRealTimers()
      }
    }
  )
})
