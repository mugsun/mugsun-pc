import { beforeEach, describe, expect, it, vi } from 'vitest'
import { createPinia, setActivePinia } from 'pinia'

vi.mock('@/locales', () => ({ $t: (k: string) => k }))
vi.mock('@/store/modules/setting', () => ({ useSettingStore: () => ({ $state: {} }) }))
vi.mock('@/store/modules/menu', () => ({ useMenuStore: () => ({ setHomePath: vi.fn() }) }))
vi.mock('@/store/modules/topMenu', () => ({ useTopMenuStore: () => ({ reset: vi.fn() }) }))
vi.mock('@/utils/http', () => ({
  TOKEN_SCHEME: '',
  default: {
    get: vi.fn(),
    post: vi.fn(() => Promise.resolve({}))
  }
}))
vi.mock('@/router', () => ({
  router: {
    currentRoute: { value: { path: '/system/user', fullPath: '/system/user' } },
    push: vi.fn()
  }
}))
vi.mock('@/utils/storage/storage-config', () => ({
  StorageConfig: { LAST_USER_ID_KEY: 'last_user_id' }
}))
vi.mock('@/utils/router', () => ({ setPageTitle: vi.fn() }))
vi.mock('@/router/guards/beforeEach', () => ({ resetRouterState: vi.fn() }))
vi.mock('@/plugins/track', () => ({ trackReset: vi.fn() }))
vi.mock('@/utils/lock/lockSecret', () => ({ clearLockSecret: vi.fn() }))
vi.mock('@/utils/crypto/transportKey', () => ({ clearTransportKey: vi.fn() }))
vi.mock('@/api/dict', () => ({ fetchDictBatch: vi.fn(() => Promise.resolve({})) }))
vi.mock('@/api/message', () => ({ fetchMsgUnreadCount: vi.fn(() => Promise.resolve(0)) }))

import { fetchMsgUnreadCount } from '@/api/message'
import request from '@/utils/http'
import { flowAiAppsStore } from '@/views/system/flow-graph/flow-ai-apps'
import { useUserStore } from '@/store/modules/user'
import { useDictStore } from '@/store/modules/dict'
import { useMessageStore } from '@/store/modules/message'
import { useWorktabStore } from '@/store/modules/worktab'

beforeEach(() => {
  setActivePinia(createPinia())
  localStorage.clear()
  sessionStorage.clear()
})

describe('登出与切租户客户端状态彻底隔离', () => {
  it('logOut 必须同步清空 dictStore、messageStore、searchHistory 与 worktabStore，防止租户 A 状态串入租户 B', () => {
    const userStore = useUserStore()
    const dictStore = useDictStore()
    const messageStore = useMessageStore()
    const worktabStore = useWorktabStore()

    userStore.setToken('tenant-a-access', 'tenant-a-refresh')
    userStore.setLoginStatus(true)
    userStore.setUserInfo({ userId: 1001, userName: 'tenantA_admin' } as any)
    userStore.setSearchHistory([{ path: '/system/secret-a', name: 'SecretA' } as any])
    dictStore.dictData['sys_status'] = [{ dictKey: '1', dictValue: '租户A专属标签' } as any]
    messageStore.unreadCount = 7
    worktabStore.current = { path: '/system/secret-a', title: '租户A敏感页' } as any
    worktabStore.opened = [{ path: '/system/secret-a', title: '租户A敏感页' } as any]

    userStore.logOut()

    expect(userStore.searchHistory).toEqual([])
    expect(Object.keys(dictStore.dictData)).toEqual([])
    expect(messageStore.unreadCount).toBe(0)
    expect(worktabStore.current).toEqual({})
    expect(worktabStore.opened).toEqual([])
  })
})

it.each(['success', 'failure'])(
  '直接换号同步清理缓存，旧未读数 %s 不得覆盖新角标',
  async (result) => {
    const user = useUserStore()
    const message = useMessageStore()
    const dict = useDictStore()
    const tabs = useWorktabStore()
    user.startSession('first', 'old')
    user.setUserInfo({ userId: 1 } as Api.Auth.UserInfo)
    user.setLockStatus(true)
    dict.dictData.previous = []
    tabs.opened = [{ path: '/previous' } as any]
    sessionStorage.setItem('iframeRoutes', 'previous')
    const old = Promise.withResolvers<number>()
    vi.mocked(fetchMsgUnreadCount).mockReturnValueOnce(old.promise)
    const unread = message.refreshUnread()
    user.startSession('next')
    expect(user.info).toEqual({})
    expect(user.isLock).toBe(false)
    expect(dict.dictData).toEqual({})
    expect(tabs.opened).toEqual([])
    expect(sessionStorage.getItem('iframeRoutes')).toBeNull()
    message.unreadCount = 9
    if (result === 'success') old.resolve(1)
    else old.reject(new Error('cancelled'))
    await unread
    expect(message.unreadCount).toBe(9)
  }
)

describe('流程设计器候选隔离', () => {
  const page = (id: number) => ({ records: [{ id, appType: 'workflow', status: 1 }] })

  it.each(['login', 'logout', 'close'])(
    '%s 清空候选，旧响应不能覆盖重新打开的列表',
    async (action) => {
      const user = useUserStore()
      user.setLoginStatus(true)
      const get = vi.mocked(request.get)
      get.mockResolvedValue(page(1))
      await flowAiAppsStore.reload()
      expect(flowAiAppsStore.list.map((item) => item.id)).toEqual([1])

      const old = Promise.withResolvers<unknown>()
      get.mockReturnValue(old.promise)
      const firstLoad = flowAiAppsStore.reload()
      if (action === 'close') flowAiAppsStore.clear()
      else if (action === 'logout') user.logOut({ broadcast: false, revokeRemote: false })
      else user.setLoginStatus(true)
      expect(flowAiAppsStore.list).toEqual([])
      expect(flowAiAppsStore.loading).toBe(false)

      get.mockResolvedValue(page(2))
      await flowAiAppsStore.reload()
      old.resolve(page(1))
      await firstLoad
      expect(flowAiAppsStore.list.map((item) => item.id)).toEqual([2])
      expect(flowAiAppsStore.loading).toBe(false)
    }
  )

  it('关闭前的失败回调不会提前解除新请求的加载状态', async () => {
    const first = Promise.withResolvers<unknown>()
    const second = Promise.withResolvers<unknown>()
    vi.mocked(request.get).mockReturnValue(first.promise)
    const previous = flowAiAppsStore.reload()
    flowAiAppsStore.clear()
    vi.mocked(request.get).mockReturnValue(second.promise)
    const active = flowAiAppsStore.reload()
    first.reject(new Error('closed'))
    await previous
    expect(flowAiAppsStore.loading).toBe(true)
    second.resolve(page(2))
    await active
    expect(flowAiAppsStore.list.map((item) => item.id)).toEqual([2])
    flowAiAppsStore.clear()
  })
})
