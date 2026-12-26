import { beforeEach, describe, expect, it, vi } from 'vitest'
import { createPinia, setActivePinia } from 'pinia'

vi.mock('@/locales', () => ({ $t: (k: string) => k }))
vi.mock('@/store/modules/setting', () => ({ useSettingStore: () => ({ $state: {} }) }))
vi.mock('@/store/modules/menu', () => ({ useMenuStore: () => ({ setHomePath: vi.fn() }) }))
vi.mock('@/store/modules/topMenu', () => ({ useTopMenuStore: () => ({ reset: vi.fn() }) }))
vi.mock('@/utils/http', () => ({
  TOKEN_SCHEME: '',
  default: {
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
