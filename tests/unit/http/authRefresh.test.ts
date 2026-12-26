import { beforeEach, describe, expect, it, vi } from 'vitest'
import type { AxiosAdapter, InternalAxiosRequestConfig } from 'axios'
import { AxiosError } from 'axios'

/**
 * 401 单飞刷新：并发 401 只发一次 /auth/refresh，成功后各自带新令牌重放；
 * 刷新失败走原登出；登录等排除端点不触发刷新；重放后仍 401 只重试一次（防循环）。
 */

interface FakeStore {
  accessToken: string
  refreshToken: string
  setToken: ReturnType<typeof vi.fn>
  logOut: ReturnType<typeof vi.fn>
}

const hoisted = vi.hoisted(() => ({
  current: null as unknown as FakeStore,
  refreshCalls: 0,
  failRefresh: false,
  dispatch: null as unknown as AxiosAdapter
}))

vi.mock('@/locales', () => ({ $t: (k: string) => k }))
vi.mock('@/store/modules/user', () => ({
  useUserStore: () => hoisted.current
}))
vi.stubGlobal('ElMessage', { error: vi.fn(), success: vi.fn() })
vi.mock('element-plus', () => ({
  ElLoading: { service: () => ({ close: vi.fn() }) }
}))
// 实例级默认 adapter 劫持：刷新请求（模块内自发、无 per-request adapter）落到 dispatch 按 url 分发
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

import api from '@/utils/http'
import { setApiErrorReporter } from '@/utils/http/api-error-report'

function makeStore(): FakeStore {
  const store: FakeStore = {
    accessToken: 'old-access',
    refreshToken: 'old-refresh',
    setToken: vi.fn((access: string, refresh?: string) => {
      store.accessToken = access
      if (refresh) store.refreshToken = refresh
    }),
    logOut: vi.fn()
  }
  return store
}

function http401(config: InternalAxiosRequestConfig): AxiosError {
  return new AxiosError('401', 'ERR_BAD_REQUEST', config, undefined, {
    data: { code: 401, msg: '未登录或登录已过期' },
    status: 401,
    statusText: 'Unauthorized',
    headers: {},
    config
  })
}

function envelope(
  config: InternalAxiosRequestConfig,
  data: unknown,
  code = 200,
  msg = 'ok'
): {
  data: unknown
  status: number
  statusText: string
  headers: Record<string, string>
  config: InternalAxiosRequestConfig
} {
  return {
    data: { code, msg, data },
    status: 200,
    statusText: 'OK',
    headers: { 'content-type': 'application/json' },
    config
  }
}

interface Seen {
  url?: string
  authorization?: string
  hits: number
}

/** 业务请求 adapter：首次 401（HTTP 状态形态），重放成功并记录每次 Authorization */
function bizHttp401ThenOk(seen: Seen[]): AxiosAdapter {
  let hits = 0
  return (async (config) => {
    hits += 1
    seen.push({
      url: config.url,
      authorization:
        config.headers?.get?.('Authorization') ?? (config.headers as any)?.Authorization,
      hits
    })
    if (hits === 1) throw http401(config)
    return envelope(config, { url: config.url })
  }) as AxiosAdapter
}

/** 业务请求 adapter：首次信封 code=401（HTTP 200 形态），重放成功 */
function bizEnvelope401ThenOk(seen: Seen[]): AxiosAdapter {
  let hits = 0
  return (async (config) => {
    hits += 1
    seen.push({
      url: config.url,
      authorization:
        config.headers?.get?.('Authorization') ?? (config.headers as any)?.Authorization,
      hits
    })
    if (hits === 1) return envelope(config, null, 401, '未登录')
    return envelope(config, { url: config.url })
  }) as AxiosAdapter
}

beforeEach(() => {
  hoisted.current = makeStore()
  hoisted.refreshCalls = 0
  hoisted.failRefresh = false
  setApiErrorReporter(null)
  vi.spyOn(console, 'error').mockImplementation(() => {})
  vi.spyOn(console, 'warn').mockImplementation(() => {})
  hoisted.dispatch = (async (config: InternalAxiosRequestConfig) => {
    // 严格精确匹配 /api/auth/refresh（Vite 代理与生产 Nginx 仅转发 /api/*，禁止用 includes 掩盖漏前缀）
    if (config.url === '/api/auth/refresh') {
      hoisted.refreshCalls += 1
      if (hoisted.failRefresh) throw http401(config)
      return envelope(config, { token: 'new-access', refreshToken: 'new-refresh', expiresIn: 7200 })
    }
    throw new Error(`unexpected url ${config.url}`)
  }) as AxiosAdapter
})

describe('401 单飞刷新与重放', () => {
  it('并发两个 401 只刷新一次，两条都用新令牌重放成功', async () => {
    const seenA: Seen[] = []
    const seenB: Seen[] = []
    const [a, b] = await Promise.all([
      api.get({
        url: '/api/system/role/list',
        adapter: bizHttp401ThenOk(seenA),
        showErrorMessage: false
      }),
      api.get({
        url: '/api/system/user/list',
        adapter: bizHttp401ThenOk(seenB),
        showErrorMessage: false
      })
    ])

    expect(a).toMatchObject({ url: '/api/system/role/list' })
    expect(b).toMatchObject({ url: '/api/system/user/list' })
    expect(hoisted.refreshCalls).toBe(1)
    expect(seenA).toHaveLength(2)
    expect(seenB).toHaveLength(2)
    // 重放请求带新令牌（请求拦截器从 store 重新注入）
    expect(seenA[1]?.authorization).toBe('new-access')
    expect(seenB[1]?.authorization).toBe('new-access')
    expect(hoisted.current.setToken).toHaveBeenCalledWith('new-access', 'new-refresh')
  })

  it('HTTP 200 信封 code=401 同样刷新并重放', async () => {
    const seen: Seen[] = []
    const data = await api.get({
      url: '/api/system/dict/list',
      adapter: bizEnvelope401ThenOk(seen)
    })

    expect(data).toMatchObject({ url: '/api/system/dict/list' })
    expect(hoisted.refreshCalls).toBe(1)
    expect(seen[1]?.authorization).toBe('new-access')
  })

  it('/api/auth/ws-ticket 遇到 401 时应走自动刷新重放，绝不能把持有有效 refreshToken 的闲置用户直接踢登出', async () => {
    const seen: Seen[] = []
    const data = await api.post({
      url: '/api/auth/ws-ticket',
      data: {},
      adapter: bizHttp401ThenOk(seen),
      showErrorMessage: false
    })

    expect(data).toMatchObject({ url: '/api/auth/ws-ticket' })
    expect(hoisted.refreshCalls).toBe(1)
    expect(seen).toHaveLength(2)
    expect(seen[1]?.authorization).toBe('new-access')
    expect(hoisted.current.logOut).not.toHaveBeenCalled()
  })
})

describe('刷新失败与防循环', () => {
  it('refresh 被拒后请求以 401 失败并触发登出', async () => {
    hoisted.failRefresh = true
    const seen: Seen[] = []
    const logOutBefore = hoisted.current.logOut.mock.calls.length

    await expect(
      api.get({
        url: '/api/system/post/list',
        adapter: bizHttp401ThenOk(seen),
        showErrorMessage: false
      })
    ).rejects.toMatchObject({ code: 401 })
    expect(hoisted.refreshCalls).toBe(1)
    await vi.waitFor(() => {
      expect(hoisted.current.logOut.mock.calls.length).toBeGreaterThan(logOutBefore)
    })
  })

  it('登录端点 401 不触发刷新（排除名单）', async () => {
    const adapter: AxiosAdapter = (async (config) => {
      throw http401(config)
    }) as AxiosAdapter

    await expect(
      api.post({ url: '/api/auth/login', data: { u: 'x' }, adapter })
    ).rejects.toMatchObject({
      code: 401
    })
    expect(hoisted.refreshCalls).toBe(0)
  })

  it('无 refreshToken 时不刷新', async () => {
    hoisted.current.refreshToken = ''
    const seen: Seen[] = []

    await expect(
      api.get({
        url: '/system/role/list',
        adapter: bizHttp401ThenOk(seen),
        showErrorMessage: false
      })
    ).rejects.toMatchObject({ code: 401 })
    expect(hoisted.refreshCalls).toBe(0)
    expect(seen).toHaveLength(1)
  })

  it('重放后仍 401 只重试一次并最终失败（防无限循环）', async () => {
    let hits = 0
    const always401: AxiosAdapter = (async (config) => {
      hits += 1
      throw http401(config)
    }) as AxiosAdapter

    await expect(
      api.get({ url: '/system/job/list', adapter: always401, showErrorMessage: false })
    ).rejects.toMatchObject({
      code: 401
    })
    expect(hits).toBe(2)
    expect(hoisted.refreshCalls).toBe(1)
  })
})
