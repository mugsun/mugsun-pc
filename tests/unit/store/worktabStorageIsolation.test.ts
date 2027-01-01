import { afterEach, beforeEach, expect, it, vi } from 'vitest'
import { createMemoryHistory, createRouter } from 'vue-router'
import { createApp, nextTick } from 'vue'
import { StorageConfig } from '@/utils/storage/storage-config'

vi.mock('@/router', () => ({
  router: {
    currentRoute: { value: { path: '/v1', fullPath: '/v1' } },
    replace: vi.fn()
  }
}))
vi.mock('@/router/guards/beforeEach', () => ({ resetRouterState: vi.fn() }))
vi.mock('@/utils/router', () => ({ formatMenuTitle: vi.fn() }))
vi.mock('@/utils/http', () => ({ cancelPendingRequests: vi.fn() }))
vi.mock('@/utils/sys/tab-sync', () => ({ broadcastTabEvent: vi.fn() }))
vi.mock('@/utils/lock/lockSecret', () => ({ clearLockSecret: vi.fn() }))
vi.mock('@/utils/crypto/transportKey', () => ({ clearTransportKey: vi.fn() }))
vi.mock('@/plugins/track', () => ({ trackReset: vi.fn() }))
vi.mock('@/hooks/core/useCommon', () => ({ useCommon: vi.fn() }))
vi.mock('@/hooks/core/useFormDirtyGuard', () => ({ hasGlobalDirtyForm: vi.fn() }))
vi.mock('@/locales', () => ({ $t: (key: string) => key }))
vi.mock('@/store/modules/setting', () => ({ useSettingStore: vi.fn() }))
vi.mock('@/store/modules/menu', () => ({ useMenuStore: () => ({ setHomePath: vi.fn() }) }))
vi.mock('@/store/modules/topMenu', () => ({ useTopMenuStore: () => ({ reset: vi.fn() }) }))
vi.mock('@/store/modules/dict', () => ({ useDictStore: () => ({ clear: vi.fn() }) }))
vi.mock('@/store/modules/message', () => ({ useMessageStore: () => ({ reset: vi.fn() }) }))

function storage(): Storage {
  const data = new Map<string, string>()
  return {
    get length() {
      return data.size
    },
    clear: () => data.clear(),
    getItem: (key) => data.get(key) ?? null,
    key: (index) => [...data.keys()][index] ?? null,
    setItem: (key, value) => data.set(key, value),
    removeItem: (key) => data.delete(key)
  }
}

// 每次重新导入应用，让持久化插件、会话版本和 Pinia 与浏览器标签页一样各自独立。
async function openTab(session: Storage) {
  vi.stubGlobal('sessionStorage', session)
  vi.resetModules()
  const { store } = await import('@/store')
  const { useUserStore } = await import('@/store/modules/user')
  const { useWorktabStore } = await import('@/store/modules/worktab')
  createApp({}).use(store)
  const user = useUserStore(store)
  const tabs = useWorktabStore(store)
  return { user, tabs }
}

const key = (name: string) => StorageConfig.generateStorageKey(name)
const profile = (userId: number, tenantId = 't-1'): Api.Auth.UserInfo => ({
  userId,
  tenantId,
  userName: userId === 1 ? 'u-a' : 'u-b',
  roles: [],
  buttons: [],
  email: ''
})
const tab = (name: string) => ({ name, path: '/' + name, title: 'v1', keepAlive: true })
const history = (name: string) => [{ name, path: '/' + name, meta: { title: 'v1' } }]

beforeEach(() => localStorage.clear())
afterEach(() => {
  vi.unstubAllGlobals()
  localStorage.clear()
})

it('语言初始化早于 Pinia 时也不能迁移旧账户数据', async () => {
  const { StorageKeyManager } = await import('@/utils/storage/storage-key-manager')
  const previous = StorageConfig.generateStorageKey('user', 'v1')
  const oldTabs = StorageConfig.generateStorageKey('worktab', 'v1')
  localStorage.setItem(
    previous,
    JSON.stringify({
      language: 'en',
      info: profile(2),
      searchHistory: history('u-b')
    })
  )
  localStorage.setItem(oldTabs, JSON.stringify({ opened: [tab('u-b')] }))
  const write = vi.spyOn(Storage.prototype, 'setItem')
  const manager = new StorageKeyManager()
  const current = manager.getStorageKey('user')
  expect(JSON.parse(localStorage.getItem(current)!)).toEqual({ language: 'en' })
  expect(JSON.parse(localStorage.getItem(previous)!)).toEqual({ language: 'en' })
  expect(localStorage.getItem(oldTabs)).toBeNull()
  expect(write.mock.calls.every(([, value]) => !value.includes('u-b'))).toBe(true)
})

it('已验证的空租户切换时立即中止旧会话并清空快照', async () => {
  const session = storage()
  const { user, tabs } = await openTab(session)
  user.startSession('tok-a')
  user.setUserInfo({ ...profile(1), tenantId: null })
  tabs.openTab(tab('u-a'))
  user.setSearchHistory(history('u-a'))
  await nextTick()
  expect(session.getItem(key('account'))).not.toBeNull()
  const { getCurrentSessionScope } = await import('@/utils/sessionScope')
  const old = getCurrentSessionScope()
  user.info.tenantId = 't-1'
  expect(old.signal.aborted).toBe(true)
  expect(user.authState).toBe('restoring')
  expect(user.searchHistory).toEqual([])
  expect(tabs.opened).toEqual([])
  expect(session.getItem(key('account'))).toBeNull()
  user.setUserInfo(profile(1))
  expect(user.authState).toBe('authenticated')
})

it('共享设备偏好，交错写入和重新加载时仅恢复本标签已确认的账户', async () => {
  const first = storage()
  const second = storage()
  localStorage.setItem(
    key('user'),
    JSON.stringify({
      language: 'en',
      info: profile(2),
      searchHistory: history('u-b')
    })
  )
  localStorage.setItem(key('worktab'), JSON.stringify({ opened: [tab('u-b')] }))
  localStorage.setItem(StorageConfig.LAST_USER_ID_KEY, 'u-b')
  const a = await openTab(first)
  expect(a.user.language).toBe('en')
  expect(a.user.info).toEqual({})
  expect(a.tabs.opened).toEqual([])
  a.user.startSession('tok-a')
  a.user.setUserInfo(profile(1))
  a.tabs.openTab(tab('u-a'))
  const b = await openTab(second)
  expect(b.user.isLogin).toBe(false)
  expect(b.user.info).toEqual({})
  expect(b.tabs.opened).toEqual([])
  b.user.startSession('tok-b')
  b.user.setUserInfo(profile(2))
  a.user.setSearchHistory(history('u-a'))
  b.tabs.openTab(tab('u-b'))
  a.user.setUserInfo({ ...profile(1), nickName: 'v1' })
  b.user.setSearchHistory(history('u-b'))
  await nextTick()
  expect(JSON.parse(localStorage.getItem(key('user'))!)).toEqual({ language: 'en' })
  expect(localStorage.getItem(key('worktab'))).toBeNull()
  expect(localStorage.getItem(StorageConfig.LAST_USER_ID_KEY)).toBeNull()
  expect(JSON.parse(first.getItem(key('account'))!)).toMatchObject({
    owner: { userId: '1', tenantId: 't-1' },
    info: { nickName: 'v1', userName: 'u-a' }
  })
  for (const [session, id] of [
    [second, 2],
    [first, 1]
  ] as const) {
    const { user, tabs } = await openTab(session)
    expect(user.authState).toBe('restoring')
    expect(user.info).toEqual({})
    expect(user.searchHistory).toEqual([])
    expect(tabs.opened).toEqual([])
    const fresh = profile(id)
    user.setUserInfo(fresh)
    expect(user.authState).toBe('authenticated')
    expect(user.info).toEqual(fresh)
    expect(user.searchHistory).toEqual(history(fresh.userName))
    expect(tabs.opened.map((item) => item.name)).toEqual([fresh.userName])
    expect(tabs.current.name).toBe(fresh.userName)
    await user.logOut({ broadcast: false, revokeRemote: false })
    expect(session.getItem(key('account'))).toBeNull()
  }
})

it.each([profile(2), profile(1, 's1')])('账户或租户不一致时销毁旧快照 %#', async (fresh) => {
  const session = storage()
  const previous = await openTab(session)
  previous.user.startSession('tok-a')
  previous.user.setUserInfo(profile(1))
  previous.tabs.openTab(tab('u-a'))
  previous.user.setSearchHistory(history('u-a'))
  await nextTick()
  const { user, tabs } = await openTab(session)
  user.setUserInfo(fresh)
  expect(user.info).toEqual(fresh)
  expect(user.searchHistory).toEqual([])
  expect(tabs.opened).toEqual([])
  expect(session.getItem(key('account'))).toBeNull()
})

it.each(['Exception404', 's1', ''])('校验恢复的标签时拒绝 404、通配和零匹配 %#', async (name) => {
  const session = storage()
  const initial = await openTab(session)
  initial.user.startSession('tok-a')
  initial.user.setUserInfo(profile(1))
  initial.tabs.opened = [tab('v1'), { ...tab('u-a'), name: 'v1' }, tab('Exception404')]
  initial.tabs.current = initial.tabs.opened[1]
  await nextTick()
  const { user, tabs } = await openTab(session)
  user.setUserInfo(profile(1))
  const router = createRouter({
    history: createMemoryHistory(),
    routes: [
      { path: '/v1', name: 'v1', component: {} },
      ...(name ? [{ path: name === 's1' ? '/:pathMatch(.*)*' : '/u-a', name, component: {} }] : [])
    ]
  })
  vi.spyOn(console, 'warn').mockImplementation(() => {})
  tabs.validateWorktabs(router)
  expect(tabs.opened.map((item) => item.path)).toEqual(['/v1'])
  expect(tabs.current.path).toBe('/v1')
  await nextTick()
  expect(JSON.parse(session.getItem(key('account'))!).worktab.opened).toHaveLength(1)
})
