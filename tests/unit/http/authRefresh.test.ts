import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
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
  closeLoading: vi.fn(),
  refreshCalls: 0,
  failRefresh: false,
  dispatch: null as unknown as AxiosAdapter
}))

vi.mock('@/locales', () => ({
  default: { global: { te: () => false, locale: 'zh' } },
  $t: (k: string) => k
}))
vi.mock('@/store/modules/user', () => ({
  useUserStore: () => hoisted.current
}))
vi.stubGlobal('ElMessage', { error: vi.fn(), success: vi.fn() })
vi.mock('element-plus', () => ({
  ElLoading: { service: () => ({ close: hoisted.closeLoading }) }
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
import { exportUser } from '@/api/user'
import { flowAiAppsStore } from '@/views/system/flow-graph/flow-ai-apps'
import { advanceSessionEpoch } from '@/utils/sessionEpoch'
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
  advanceSessionEpoch()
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

describe('换号期间的 401', () => {
  beforeEach(() => {
    vi.useFakeTimers()
  })

  afterEach(() => {
    advanceSessionEpoch()
    vi.useRealTimers()
  })

  function switchAccount() {
    advanceSessionEpoch()
    hoisted.current = makeStore()
    hoisted.current.accessToken = 'second'
    hoisted.current.refreshToken = 'second-refresh'
  }

  it.each(['success', 'http401', 'business401'])(
    '旧刷新晚到 %s 不写回、不重放、不登出',
    async (result) => {
      const started = Promise.withResolvers<void>()
      const release = Promise.withResolvers<void>()
      const old = hoisted.current
      hoisted.dispatch = async (config) => {
        started.resolve()
        await release.promise
        if (result === 'http401') throw http401(config)
        return envelope(config, { token: 'late' }, result === 'success' ? 200 : 401)
      }
      const seen: Seen[] = []
      const pending = api.get({ url: '/slow', adapter: bizEnvelope401ThenOk(seen) })
      await started.promise
      switchAccount()
      release.resolve()
      await expect(pending).rejects.toMatchObject({ code: 401 })
      await vi.advanceTimersByTimeAsync(600)
      expect(seen).toHaveLength(1)
      expect(old.setToken).not.toHaveBeenCalled()
      expect(hoisted.current.setToken).not.toHaveBeenCalled()
      expect(hoisted.current.logOut).not.toHaveBeenCalled()
    }
  )

  it('旧业务请求换号后才返回 401，不借新凭据刷新', async () => {
    const started = Promise.withResolvers<void>()
    const release = Promise.withResolvers<void>()
    const pending = api.get({
      url: '/slow',
      adapter: async (config) => {
        started.resolve()
        await release.promise
        throw http401(config)
      }
    })
    await started.promise
    switchAccount()
    release.resolve()
    await expect(pending).rejects.toMatchObject({ code: 401 })
    await vi.advanceTimersByTimeAsync(600)
    expect(hoisted.refreshCalls).toBe(0)
    expect(hoisted.current.logOut).not.toHaveBeenCalled()
  })

  it('相同 URL 跨账号不合并，旧刷新结束不清除新账号的单飞任务', async () => {
    const first = Promise.withResolvers<void>()
    const second = Promise.withResolvers<void>()
    const starts = [Promise.withResolvers<void>(), Promise.withResolvers<void>()]
    let calls = 0
    hoisted.dispatch = async (config) => {
      const i = calls++
      starts[i]?.resolve()
      await (i === 0 ? first : second).promise
      return envelope(config, { token: i === 0 ? 'late' : 'fresh' })
    }
    const url = '/same'
    const old = api.get({ url, adapter: bizHttp401ThenOk([]) })
    await starts[0].promise
    switchAccount()
    const current = api.get({ url, adapter: bizHttp401ThenOk([]) })
    await starts[1].promise
    first.resolve()
    await expect(old).rejects.toMatchObject({ code: 401 })
    const other = api.get({ url: '/another', adapter: bizEnvelope401ThenOk([]) })
    await vi.advanceTimersByTimeAsync(0)
    second.resolve()
    await expect(Promise.all([current, other])).resolves.toEqual([{ url }, { url: '/another' }])
    expect(calls).toBe(2)
    expect(hoisted.current.accessToken).toBe('fresh')
    expect(hoisted.current.refreshToken).toBe('second-refresh')
  })

  it('刷新写回后、重放前换号，拒绝重放', async () => {
    const seen: Seen[] = []
    hoisted.current.setToken.mockImplementationOnce(switchAccount)
    await expect(api.get({ url: '/race', adapter: bizHttp401ThenOk(seen) })).rejects.toMatchObject({
      code: 401
    })
    await vi.advanceTimersByTimeAsync(600)
    expect(seen).toHaveLength(1)
    expect(hoisted.current.logOut).not.toHaveBeenCalled()
  })
})

describe('会话切换时 HTTP 最终交付', () => {
  it.each(['envelope', 'raw', 'failure'])('过期 %s 返回取消，不交付、不弹消息', async (mode) => {
    const started = Promise.withResolvers<void>()
    const release = Promise.withResolvers<void>()
    const pending = api.get({
      url: '/late',
      skipEnvelope: mode === 'raw',
      showSuccessMessage: true,
      adapter: async (config) => {
        started.resolve()
        await release.promise
        return envelope(config, 'stale', mode === 'failure' ? 500 : 200)
      }
    })
    await started.promise
    advanceSessionEpoch()
    release.resolve()
    await expect(pending).rejects.toMatchObject({ canceled: true })
    expect(ElMessage.success).not.toHaveBeenCalled()
    expect(ElMessage.error).not.toHaveBeenCalled()
  })

  it('真实用户导出晚到不执行下载或关闭新遮罩，新导出仍可下载', async () => {
    const starts = [Promise.withResolvers<void>(), Promise.withResolvers<void>()]
    const releases = [Promise.withResolvers<void>(), Promise.withResolvers<void>()]
    let calls = 0
    hoisted.dispatch = async (config) => {
      const i = calls++
      starts[i].resolve()
      await releases[i].promise
      return { ...envelope(config, null), data: new Blob(['demo']), headers: {} }
    }
    const click = vi.spyOn(HTMLAnchorElement.prototype, 'click').mockImplementation(() => {})
    const create = vi.fn(() => 'blob:test')
    const original = URL.createObjectURL
    const revoke = URL.revokeObjectURL
    URL.createObjectURL = create
    URL.revokeObjectURL = vi.fn()
    try {
      const first = exportUser()
      await starts[0].promise
      advanceSessionEpoch()
      expect(hoisted.closeLoading).toHaveBeenCalledOnce()
      const second = exportUser()
      await starts[1].promise
      releases[0].resolve()
      await first
      expect(create).not.toHaveBeenCalled()
      expect(click).not.toHaveBeenCalled()
      expect(hoisted.closeLoading).toHaveBeenCalledOnce()
      releases[1].resolve()
      await second
      expect(click).toHaveBeenCalledOnce()
      expect(hoisted.closeLoading).toHaveBeenCalledTimes(2)
    } finally {
      URL.createObjectURL = original
      URL.revokeObjectURL = revoke
    }
  })

  it('下载的错误信封异步解析期间换号，旧错误不再弹窗', async () => {
    const reading = Promise.withResolvers<void>()
    const body = Promise.withResolvers<string>()
    hoisted.dispatch = async (config) => ({
      ...envelope(config, null),
      data: {
        type: 'application/json',
        text: () => {
          reading.resolve()
          return body.promise
        }
      }
    })
    const task = exportUser()
    await reading.promise
    advanceSessionEpoch()
    body.resolve('{"msg":"late"}')
    await task
    expect(ElMessage.error).not.toHaveBeenCalled()
  })
})

describe('流程候选经过真实 HTTP 去重层', () => {
  it.each(['success', 'failure'])('关窗立即重开，前轮 %s 不影响后轮', async (mode) => {
    const requests: InternalAxiosRequestConfig[] = []
    const old = Promise.withResolvers<void>()
    const fresh = Promise.withResolvers<void>()
    hoisted.dispatch = async (config) => {
      const initial = requests.length < 2
      requests.push(config)
      await (initial ? old : fresh).promise
      if (initial && mode === 'failure') throw new Error('closed')
      return envelope(config, {
        records: [{ id: initial ? 1 : 2, appType: config.params.appType, status: 1 }]
      })
    }
    const first = flowAiAppsStore.reload()
    await vi.waitFor(() => expect(requests).toHaveLength(2))
    flowAiAppsStore.clear()
    const second = flowAiAppsStore.reload()
    await vi.waitFor(() => expect(requests).toHaveLength(4))
    expect(requests.map((r) => r.signal?.aborted)).toEqual([true, true, false, false])
    expect(requests.map((r) => r.params.appType)).toEqual([
      'workflow',
      'chatflow',
      'workflow',
      'chatflow'
    ])
    old.resolve()
    await first
    expect(flowAiAppsStore.list).toEqual([])
    expect(flowAiAppsStore.loading).toBe(true)
    fresh.resolve()
    await second
    expect(flowAiAppsStore.list.map((row) => row.id)).toEqual([2])
    expect(flowAiAppsStore.loading).toBe(false)
  })

  it('普通 GET 仍然复用在途请求', async () => {
    const dispatch = vi.fn(async (config: InternalAxiosRequestConfig) => envelope(config, 1))
    hoisted.dispatch = dispatch
    const get = () => api.get({ url: '/ordinary' })
    expect(await Promise.all([get(), get()])).toEqual([1, 1])
    expect(dispatch).toHaveBeenCalledOnce()
  })
})
