import { beforeEach, describe, expect, it, vi } from 'vitest'
import { createPinia, setActivePinia } from 'pinia'
import { fetchMyTopMenus, type TopMenuScheme } from '@/api/top-menu'
import { useTopMenuStore } from '@/store/modules/topMenu'
import { bindSessionTenant, transitionSessionScope } from '@/utils/sessionScope'

vi.mock('@/api/top-menu', () => ({ fetchMyTopMenus: vi.fn() }))
vi.mock('@/utils/http', () => ({ default: { get: vi.fn() } }))
vi.mock('@/store/modules/user', () => ({
  useUserStore: () => ({ accessToken: 'tok-a', getUserInfo: {} })
}))

const item = (id: string): TopMenuScheme => ({ id, name: id, code: id, home: true, menuIds: [] })
const key = 'mugsun-top-menu-active'

describe('顶部菜单会话归属', () => {
  beforeEach(() => {
    setActivePinia(createPinia())
    sessionStorage.removeItem(key)
  })

  it.each(['resolve', 'reject'])('上一会话迟到的 %s 不污染新菜单和持久化选项', async (outcome) => {
    const store = useTopMenuStore()
    const late = Promise.withResolvers<TopMenuScheme[]>()
    vi.mocked(fetchMyTopMenus)
      .mockReturnValueOnce(late.promise)
      .mockResolvedValueOnce([item('m-2')])
    const old = store.load()
    transitionSessionScope({ reason: 'login', tenantId: 't-2' })
    await store.load()
    if (outcome === 'resolve') late.resolve([item('m-1')])
    else late.reject(new Error('v1'))
    await old
    expect(store.schemes).toEqual([item('m-2')])
    expect(store.activeId).toBe('m-2')
    expect(sessionStorage.getItem(key)).toBe('m-2')
  })

  it('仅成功的空数组可清除方案，取消和失败保留选择', async () => {
    const scope = transitionSessionScope({ reason: 'login' })
    const store = useTopMenuStore()
    vi.mocked(fetchMyTopMenus)
      .mockResolvedValueOnce([item('u-a'), item('u-b')])
      .mockRejectedValueOnce({ canceled: true })
      .mockRejectedValueOnce(new Error('v1'))
      .mockResolvedValueOnce([])
    expect(store.status).toBe('idle')
    const pending = store.load()
    expect(store.status).toBe('loading')
    bindSessionTenant(scope.epoch, 't-1')
    await pending
    expect(store.status).toBe('ready')
    store.select('u-b')
    for (const status of ['canceled', 'failed']) {
      await store.load()
      expect(store.status).toBe(status)
      expect(store.schemes).toEqual([item('u-a'), item('u-b')])
      expect(store.active?.id).toBe('u-b')
      expect(sessionStorage.getItem(key)).toBe('u-b')
    }
    await store.load()
    expect(store.status).toBe('empty')
    expect(store.schemes).toEqual([])
    expect(store.activeId).toBe('')
    expect(sessionStorage.getItem(key)).toBeNull()
  })

  it('同一会话的旧响应不能覆盖较新的选择或重置', async () => {
    const store = useTopMenuStore()
    const late = Promise.withResolvers<TopMenuScheme[]>()
    vi.mocked(fetchMyTopMenus)
      .mockReturnValueOnce(late.promise)
      .mockResolvedValueOnce([item('u-b')])
    const first = store.load()
    await store.load()
    late.resolve([])
    await first
    expect(store.status).toBe('ready')
    expect(store.activeId).toBe('u-b')
    vi.mocked(fetchMyTopMenus).mockResolvedValueOnce([item('u-a')])
    const last = store.load()
    store.reset()
    await last
    expect(store.status).toBe('idle')
    expect(store.schemes).toEqual([])
  })

  it('结构异常的响应不能覆盖已有方案或清除选项', async () => {
    const store = useTopMenuStore()
    vi.mocked(fetchMyTopMenus)
      .mockResolvedValueOnce([item('u-a')])
      .mockResolvedValueOnce([null] as unknown as TopMenuScheme[])
    await store.load()
    await store.load()
    expect(store.status).toBe('failed')
    expect(store.schemes).toEqual([item('u-a')])
    expect(store.activeId).toBe('u-a')
    expect(sessionStorage.getItem(key)).toBe('u-a')
  })

  it('我的顶部菜单请求独立于路由切换', async () => {
    const api = await vi.importActual<typeof import('@/api/top-menu')>('@/api/top-menu')
    const http = await import('@/utils/http')
    await api.fetchMyTopMenus()
    expect(http.default.get).toHaveBeenCalledWith({
      url: '/api/system/top-menu/mine',
      skipCancel: true
    })
  })
})
