import { beforeEach, describe, expect, it, vi } from 'vitest'
import { createPinia, setActivePinia } from 'pinia'

const hoisted = vi.hoisted(() => ({
  postCalls: [] as Array<Record<string, any>>,
  routerPush: vi.fn()
}))

vi.mock('@/utils/http', () => ({
  TOKEN_SCHEME: '',
  default: {
    post: vi.fn((cfg: Record<string, any>) => {
      hoisted.postCalls.push(cfg)
      return Promise.resolve({ ticket: 'ws-one-time-ticket' })
    })
  }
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
vi.mock('@/store/modules/worktab', () => ({ useWorktabStore: () => ({ $state: {} }) }))
vi.mock('@/store/modules/menu', () => ({ useMenuStore: () => ({ setHomePath: vi.fn() }) }))
vi.mock('@/store/modules/topMenu', () => ({ useTopMenuStore: () => ({ reset: vi.fn() }) }))
vi.mock('@/plugins/track', () => ({ trackReset: vi.fn() }))
vi.mock('@/utils/lock/lockSecret', () => ({ clearLockSecret: vi.fn() }))
vi.mock('@/utils/crypto/transportKey', () => ({ clearTransportKey: vi.fn() }))
vi.mock('@/utils/storage/storage-config', () => ({
  StorageConfig: { LAST_USER_ID_KEY: 'last_user_id' }
}))

import { useUserStore } from '@/store/modules/user'

beforeEach(() => {
  setActivePinia(createPinia())
  hoisted.postCalls.length = 0
  hoisted.routerPush.mockReset()
})

describe('登出撤销与 /api 前缀契约', () => {
  it('logOut 在清空本地令牌前捕获 Authorization 与 refreshToken，并精确发往 /api/auth/logout', async () => {
    const store = useUserStore()
    store.setToken('access-live-1', 'refresh-live-1')
    store.setLoginStatus(true)

    store.logOut()

    // 本地同步清空，但异步登出请求仍须携带捕获的 Authorization 与 refreshToken
    expect(store.accessToken).toBe('')
    expect(store.refreshToken).toBe('')

    await vi.waitFor(() => {
      expect(hoisted.postCalls).toHaveLength(1)
    })
    expect(hoisted.postCalls[0]).toMatchObject({
      url: '/api/auth/logout',
      data: { refreshToken: 'refresh-live-1' },
      headers: { Authorization: 'access-live-1' },
      skipAuthRefresh: true,
      showErrorMessage: false
    })
  })

  it('仅有 accessToken（无 refreshToken）时登出同样发往 /api/auth/logout 以注销服务端会话与 WS', async () => {
    const store = useUserStore()
    store.setToken('access-only-2')
    store.setLoginStatus(true)

    store.logOut()

    await vi.waitFor(() => {
      expect(hoisted.postCalls).toHaveLength(1)
    })
    expect(hoisted.postCalls[0]).toMatchObject({
      url: '/api/auth/logout',
      data: {},
      headers: { Authorization: 'access-only-2' }
    })
  })
})
