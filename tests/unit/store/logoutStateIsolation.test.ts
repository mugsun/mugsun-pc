import { beforeEach, describe, expect, it, vi } from 'vitest'
import { createPinia, setActivePinia } from 'pinia'
import { ref } from 'vue'
import { withSetup } from '../helpers/withSetup'

vi.mock('@/locales', () => ({ $t: (k: string) => k }))
vi.mock('@/store/modules/setting', () => ({ useSettingStore: () => ({ $state: {} }) }))
vi.mock('@/store/modules/menu', () => ({ useMenuStore: () => ({ setHomePath: vi.fn() }) }))
vi.mock('@/store/modules/topMenu', () => ({ useTopMenuStore: () => ({ reset: vi.fn() }) }))
vi.mock('@/utils/http', () => ({
  cancelPendingRequests: vi.fn(),
  TOKEN_SCHEME: '',
  default: {
    get: vi.fn(),
    post: vi.fn(() => Promise.resolve({}))
  }
}))
vi.mock('@/router', () => ({
  router: {
    currentRoute: { value: { path: '/system/user', fullPath: '/system/user' } },
    replace: vi.fn()
  }
}))
vi.mock('@/utils/router', () => ({ setPageTitle: vi.fn() }))
vi.mock('@/router/guards/beforeEach', () => ({ resetRouterState: vi.fn() }))
vi.mock('@/utils/sys/tab-sync', () => ({
  broadcastTabEvent: vi.fn(),
  subscribeTabEvents: vi.fn(() => vi.fn())
}))
vi.mock('@/plugins/track', () => ({ trackReset: vi.fn() }))
const fetchApps = vi.hoisted(() => vi.fn())
vi.mock('@/api/track', () => ({ fetchTrackAppPage: fetchApps }))
vi.mock('@/utils/lock/lockSecret', () => ({ clearLockSecret: vi.fn() }))
vi.mock('@/utils/crypto/transportKey', () => ({ clearTransportKey: vi.fn() }))
vi.mock('@/api/dict', () => ({ fetchDictBatch: vi.fn(() => Promise.resolve({})) }))
vi.mock('@/api/message', () => ({ fetchMsgUnreadCount: vi.fn(() => Promise.resolve(0)) }))

import { fetchMsgUnreadCount } from '@/api/message'
import request, { cancelPendingRequests } from '@/utils/http'
import { broadcastTabEvent, subscribeTabEvents } from '@/utils/sys/tab-sync'
import { resetRouterState } from '@/router/guards/beforeEach'
import { clearLockSecret } from '@/utils/lock/lockSecret'
import { flowAiAppsStore } from '@/views/system/flow-graph/flow-ai-apps'
import { useUserStore } from '@/store/modules/user'
import { router } from '@/router'
import { useDictStore } from '@/store/modules/dict'
import { useMessageStore } from '@/store/modules/message'
import { useWorktabStore } from '@/store/modules/worktab'
import { onSessionChange, sessionEpoch } from '@/utils/sessionEpoch'
import { getCurrentSessionScope } from '@/utils/sessionScope'
import { captureAccountScope } from '@/store/accountStorage'
import { RoutesAlias } from '@/router/routesAlias'
import { useTrackApp } from '@/views/track/shared/useTrackApp'
import {
  readFormDraft,
  useFormDraftPersistence,
  writeFormDraft
} from '@/views/system/form-designer/composables/useFormDraftPersistence'

const createUserInfo = (): Api.Auth.UserInfo => ({
  userId: 1,
  userName: 'u1',
  email: '',
  buttons: [],
  roles: []
})

beforeEach(() => {
  setActivePinia(createPinia())
  localStorage.clear()
  sessionStorage.clear()
})

describe('登出与切租户客户端状态彻底隔离', () => {
  it.each(['login', 'logout', 'remote'])('同步取消和清理期间 %s 不允许生命周期重入', (action) => {
    const user = useUserStore()
    const stop = user.initTabSync()
    try {
      user.startSession('tok-a', 'ref-a')
      const current = getCurrentSessionScope()
      const receive = vi.mocked(subscribeTabEvents).mock.lastCall![0]
      const reenter = vi.fn(() => {
        user.startSession('tok-c')
        user.setLoginStatus(false)
        user.setToken('tok-d')
        user.logOut()
        receive({
          type: 'LOGOUT',
          senderId: 's-1',
          sessionFamilyId: user.sessionFamilyId,
          seq: 1,
          timestamp: Date.now()
        })
      })
      vi.mocked(cancelPendingRequests).mockClear().mockImplementationOnce(reenter)
      vi.mocked(broadcastTabEvent).mockClear()
      current.registerDisposer(reenter)
      if (action === 'login') user.startSession('tok-b')
      else if (action === 'logout') user.logOut({ reason: 'auth-expired', revokeRemote: false })
      else
        receive({
          type: 'TENANT_CHANGED',
          senderId: 's-2',
          sessionFamilyId: user.sessionFamilyId,
          seq: 1,
          timestamp: Date.now()
        })
      expect(reenter).toHaveBeenCalledTimes(2)
      expect(cancelPendingRequests).toHaveBeenCalledOnce()
      expect(sessionEpoch).toBe(current.epoch + 1)
      expect(user.accessToken).toBe(action === 'login' ? 'tok-b' : '')
      expect(user.isLogin).toBe(action === 'login')
      expect(router.replace).toHaveBeenCalledTimes(action === 'login' ? 0 : 1)
      expect(broadcastTabEvent).toHaveBeenCalledTimes(action === 'remote' ? 0 : 1)
      expect(request.post).not.toHaveBeenCalled()
      user.startSession('tok-a')
      expect(user.accessToken).toBe('tok-a')
    } finally {
      stop()
    }
  })

  it('轻量失效不执行登出清理，登录验证抛错后仍可重试', () => {
    const user = useUserStore()
    expect(() => user.startSession('')).toThrow()
    user.startSession('tok-a')
    const previous = getCurrentSessionScope()
    const profile = createUserInfo()
    user.setUserInfo(profile)
    vi.mocked(resetRouterState).mockClear()
    vi.mocked(clearLockSecret).mockClear()
    vi.mocked(broadcastTabEvent).mockClear()
    user.setLoginStatus(false)
    expect(previous.signal.aborted).toBe(true)
    expect(sessionEpoch).toBe(previous.epoch + 1)
    expect(user.isLogin).toBe(false)
    expect(user.info).toEqual(profile)
    expect(resetRouterState).not.toHaveBeenCalled()
    expect(clearLockSecret).not.toHaveBeenCalled()
    expect(broadcastTabEvent).not.toHaveBeenCalled()
    expect(request.post).not.toHaveBeenCalled()
    expect(router.replace).not.toHaveBeenCalled()
  })

  it('刷新恢复已有资料后确认租户不误报切换，后续同租户换号仍须失效', () => {
    const user = useUserStore()
    const profile = { ...createUserInfo(), tenantId: 't-1' }
    user.info = profile
    user.isLogin = true
    user.setUserInfo({ ...profile })
    expect(getCurrentSessionScope().tenantId).toBe('t-1')
    expect(broadcastTabEvent).not.toHaveBeenCalled()
    expect(resetRouterState).not.toHaveBeenCalled()
    const restored = getCurrentSessionScope()
    user.setUserInfo({ ...profile, userId: 2 })
    expect(restored.signal.aborted).toBe(true)
    expect(sessionEpoch).toBe(restored.epoch + 1)
    expect(resetRouterState).toHaveBeenCalledWith(0)
    expect(broadcastTabEvent).toHaveBeenCalledWith('LOGIN', { tenantId: 't-1' }, expect.any(String))
  })

  it('首次身份补全租户，续期和资料编辑不换代，切租户和换号清理缓存', () => {
    const user = useUserStore()
    const profile = { ...createUserInfo(), tenantId: 't-1' }
    user.startSession('tok-a')
    user.setUserInfo(profile)
    const first = getCurrentSessionScope()
    expect(first.tenantId).toBe('t-1')
    user.setToken('tok-b', 'ref-b')
    user.setUserInfo({ ...profile, nickName: 'u-1' })
    expect(getCurrentSessionScope()).toBe(first)
    useMessageStore().unreadCount = 2
    user.info.tenantId = 't-2'
    const second = getCurrentSessionScope()
    expect(first.signal.aborted).toBe(true)
    expect(second.epoch).toBe(first.epoch + 1)
    expect(second.tenantId).toBe('t-2')
    expect(broadcastTabEvent).toHaveBeenCalledWith(
      'TENANT_CHANGED',
      { tenantId: 't-2' },
      expect.any(String)
    )
    expect(useMessageStore().unreadCount).toBe(0)
    user.setUserInfo({ ...profile, userId: 2, tenantId: 't-2' })
    expect(second.isCurrent()).toBe(false)
    expect(user.info.userId).toBe(2)
    user.setToken('')
    expect(user.isLogin).toBe(false)
    expect(getCurrentSessionScope().tenantId).toBeNull()
  })

  it('跨标签页的旧登出与租户消息不能中断新会话，时间相等的消息仍生效', () => {
    const user = useUserStore()
    const now = vi.spyOn(Date, 'now').mockReturnValue(1000)
    const stop = user.initTabSync()
    try {
      const receive = vi.mocked(subscribeTabEvents).mock.lastCall![0]
      user.startSession('tok-a')
      user.setUserInfo({ ...createUserInfo(), userName: 'u-a', tenantId: 't-1' })
      vi.mocked(cancelPendingRequests).mockClear()
      receive({
        type: 'LOGOUT',
        senderId: 's1',
        sessionFamilyId: user.sessionFamilyId,
        seq: 1,
        timestamp: 999
      })
      receive({
        type: 'TENANT_CHANGED',
        senderId: 's1',
        sessionFamilyId: user.sessionFamilyId,
        seq: 2,
        timestamp: 999
      })
      expect(user.isLogin).toBe(true)
      expect(user.accessToken).toBe('tok-a')
      expect(cancelPendingRequests).not.toHaveBeenCalled()

      receive({
        type: 'TENANT_CHANGED',
        senderId: 's1',
        sessionFamilyId: user.sessionFamilyId,
        seq: 3,
        timestamp: 1002
      })
      expect(user.isLogin).toBe(false)
      expect(user.accessToken).toBe('')
      now.mockReturnValue(1001)
      user.startSession('tok-b')
      user.setUserInfo({ ...createUserInfo(), userName: 'u-a', tenantId: 't-1' })
      receive({
        type: 'LOGOUT',
        senderId: 's1',
        sessionFamilyId: user.sessionFamilyId,
        seq: 4,
        timestamp: 1001
      })
      expect(user.accessToken).toBe('tok-b')
      receive({
        type: 'LOGOUT',
        senderId: 's1',
        sessionFamilyId: user.sessionFamilyId,
        seq: 5,
        timestamp: 1002
      })
      expect(user.isLogin).toBe(false)
      expect(user.accessToken).toBe('')
    } finally {
      stop()
      now.mockRestore()
    }
  })

  it('导航失败也结束退出流程，旧登录页导航不能结束新会话', async () => {
    const user = useUserStore()
    const logout = () => user.logOut({ broadcast: false, revokeRemote: false })
    user.startSession('tok-a')
    vi.mocked(router.replace).mockRejectedValueOnce(new Error('v1'))
    await logout()
    expect(user.authState).toBe('anonymous')
    expect(user.isLogin).toBe(false)

    const navigation = Promise.withResolvers<void>()
    vi.mocked(router.replace).mockReturnValueOnce(navigation.promise)
    user.startSession('tok-a')
    const old = logout()
    expect(user.authState).toBe('terminating')
    user.startSession('tok-b')
    user.setUserInfo({ ...createUserInfo(), userName: 'u-b', userId: 2 })
    navigation.resolve()
    await old
    expect(user.authState).toBe('authenticated')
    expect(user.accessToken).toBe('tok-b')
  })

  it('重复登出只清理和跳转一次，保留首个地址，新登录后可以再次登出', async () => {
    const user = useUserStore()
    const original = router.currentRoute.value
    const navigation = Promise.withResolvers<void>()
    const replace = vi.mocked(router.replace).mockClear().mockReturnValueOnce(navigation.promise)
    const logout = () => user.logOut({ broadcast: false, revokeRemote: false })
    try {
      user.startSession('tok-a')
      vi.mocked(resetRouterState).mockClear()
      vi.mocked(clearLockSecret).mockClear()
      const epoch = sessionEpoch
      const fullPath = '/orders?status=open'
      router.currentRoute.value = { ...original, path: '/orders', fullPath }
      logout()
      router.currentRoute.value = {
        ...original,
        path: RoutesAlias.Login,
        fullPath: RoutesAlias.Login
      }
      logout()
      expect(sessionEpoch).toBe(epoch + 1)
      expect(resetRouterState).toHaveBeenCalledOnce()
      expect(clearLockSecret).toHaveBeenCalledOnce()
      expect(resetRouterState).toHaveBeenCalledWith(500)
      expect(replace).toHaveBeenCalledOnce()
      expect(replace).toHaveBeenCalledWith({ name: 'Login', query: { redirect: fullPath } })

      user.startSession('tok-b')
      router.currentRoute.value = original
      logout()
      navigation.resolve()
      await navigation.promise
      logout()
      expect(replace).toHaveBeenCalledTimes(2)
      expect(replace).toHaveBeenLastCalledWith({
        name: 'Login',
        query: { redirect: original.fullPath }
      })
    } finally {
      router.currentRoute.value = original
    }
  })

  it('在登录页退出时不把登录页自身写入 redirect', () => {
    const user = useUserStore()
    const original = router.currentRoute.value
    try {
      user.startSession('tok-a')
      router.currentRoute.value = {
        ...original,
        path: RoutesAlias.Login,
        fullPath: RoutesAlias.Login
      }
      user.logOut({ broadcast: false, revokeRemote: false })
      expect(router.replace).toHaveBeenLastCalledWith({ name: 'Login', query: undefined })
    } finally {
      router.currentRoute.value = original
    }
  })

  it('存储和会话监听器抛错时仍先清凭据、继续通知并完成导航', () => {
    const userStore = useUserStore()
    userStore.startSession('tok-a', 'ref-a')
    userStore.setUserInfo(createUserInfo())
    const kept = vi.fn()
    const offBad = onSessionChange(() => {
      throw new Error('listener failed')
    })
    const offKept = onSessionChange(kept)
    vi.spyOn(localStorage, 'setItem').mockImplementation(() => {
      throw new Error('storage failed')
    })
    vi.spyOn(sessionStorage, 'removeItem').mockImplementation(() => {
      throw new Error('session storage failed')
    })
    try {
      userStore.logOut()
      expect(userStore.isLogin).toBe(false)
      expect(userStore.accessToken).toBe('')
      expect(userStore.refreshToken).toBe('')
      expect(kept).toHaveBeenCalledOnce()
      expect(router.replace).toHaveBeenCalled()
    } finally {
      offBad()
      offKept()
    }
  })

  it('logOut 必须同步清空 dictStore、messageStore、searchHistory 与 worktabStore，防止租户 A 状态串入租户 B', () => {
    const userStore = useUserStore()
    const dictStore = useDictStore()
    const messageStore = useMessageStore()
    const worktabStore = useWorktabStore()

    userStore.setToken('tok-a', 'ref-a')
    userStore.setLoginStatus(true)
    userStore.setUserInfo(createUserInfo())
    const tab = { path: '/orders', name: 'Orders', title: 'v1', keepAlive: true }
    userStore.setSearchHistory([{ path: tab.path, name: tab.name, meta: { title: tab.title } }])
    dictStore.dictData['sys_status'] = [{ dictKey: '1', dictValue: 'v1' }]
    messageStore.unreadCount = 7
    worktabStore.current = tab
    worktabStore.opened = [tab]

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
    user.startSession('tok-a', 'ref-a')
    user.setUserInfo(createUserInfo())
    user.setLockStatus(true)
    dict.dictData.previous = []
    tabs.opened = [{ path: '/previous', name: 'Previous', title: 'v1', keepAlive: true }]
    sessionStorage.setItem('iframeRoutes', 'previous')
    const old = Promise.withResolvers<number>()
    vi.mocked(fetchMsgUnreadCount).mockReturnValueOnce(old.promise)
    const unread = message.refreshUnread()
    user.startSession('tok-b')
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

describe('已验证账户的表单和埋点数据隔离', () => {
  function login(userId: number, tenantId = 't1') {
    const user = useUserStore()
    user.startSession(userId === 1 ? 'tok-a' : 'tok-b')
    user.setUserInfo({ ...createUserInfo(), tenantId, userId })
    return user
  }

  const form = { formId: 'f1', formKey: 'k1' }
  const baseline = { schema: '[]', option: '{}' }
  const edit = { ...baseline, schema: '[{"field":"v1"}]' }
  const draft = { ...edit, ...form, savedAt: 1 }

  it('退出即清空待恢复状态，同一张表单只有原租户原用户能找回草稿', async () => {
    const user = login(1)
    let snapshot = baseline
    const { app, result } = withSetup(() => useFormDraftPersistence(ref(true), () => snapshot))
    try {
      result.begin(form, baseline)
      snapshot = edit
      result.sync()
      expect(result.state.value).toBe('saved')
      snapshot = baseline
      result.begin(form, baseline)
      expect(result.pending.value?.schema).toBe(edit.schema)
      await user.logOut()
      expect(result.pending.value).toBeNull()
      expect(result.baseline.value).toBeUndefined()
      expect(result.state.value).toBe('clean')
      login(2)
      result.begin(form, baseline)
      expect(result.pending.value).toBeNull()
      expect(result.state.value).toBe('clean')
      login(1, 't2')
      expect(readFormDraft(form)).toBeNull()
      login(1)
      result.begin(form, baseline)
      expect(result.pending.value).toMatchObject(edit)
      expect(result.state.value).toBe('pending')
    } finally {
      app.unmount()
    }
  })

  it('过期加载调用 begin 时清空原有的待恢复草稿和比较基线', () => {
    const previous = captureAccountScope(login(1))
    login(2)
    expect(writeFormDraft(draft, baseline)).toBe(true)
    const { app, result } = withSetup(() => useFormDraftPersistence(ref(true), () => baseline))
    try {
      result.begin(form, baseline)
      expect(result.state.value).toBe('pending')
      result.begin(form, baseline, previous)
      expect(result.state.value).toBe('clean')
      expect(result.baseline.value).toBeUndefined()
      expect(result.pending.value).toBeNull()
      expect(result.recoveryDiff.value).toBeNull()
      expect(readFormDraft(form)).toEqual(draft)
    } finally {
      app.unmount()
    }
  })

  it('未确认身份时拒绝写入，丢弃无主旧记录和归属不符的草稿', () => {
    const user = useUserStore()
    user.startSession('tok-a')
    expect(writeFormDraft(draft, baseline)).toBe(false)
    user.setUserInfo({ ...createUserInfo(), tenantId: 't1' })
    const legacy = 'mugsun:form-designer:draft:v1:f1'
    localStorage.setItem(legacy, JSON.stringify(draft))
    expect(readFormDraft(form)).toBeNull()
    expect(localStorage.getItem(legacy)).toBeNull()
    const key = 'mugsun:form-designer:draft:v2:["t1","1","f1","k1"]'
    localStorage.setItem(key, JSON.stringify({ owner: { tenantId: 't1', userId: '2' }, draft }))
    expect(readFormDraft(form)).toBeNull()
    expect(localStorage.getItem(key)).toBeNull()
  })

  it('切号后丢弃未到期的自动保存和关闭时的强制写入', () => {
    vi.useFakeTimers()
    login(1)
    let snapshot = baseline
    const { app, result } = withSetup(() => useFormDraftPersistence(ref(true), () => snapshot))
    try {
      result.begin(form, baseline)
      snapshot = edit
      vi.advanceTimersByTime(1900)
      login(2)
      vi.advanceTimersByTime(2100)
      result.sync(true)
      expect(readFormDraft(form)).toBeNull()
      snapshot = baseline
      result.begin(form, baseline)
      snapshot = edit
      vi.advanceTimersByTime(2100)
      expect(readFormDraft(form)).toMatchObject(edit)
      login(1)
      expect(readFormDraft(form)).toBeNull()
    } finally {
      app.unmount()
      vi.useRealTimers()
    }
  })

  const apps = (...keys: string[]) => ({ records: keys.map((appKey) => ({ appKey })) })

  it('四秒内重新登录也重取应用，只从新列表恢复当前账户有效的选择', async () => {
    vi.useFakeTimers()
    const user = login(1)
    localStorage.setItem('track:appKey', 'a2')
    fetchApps.mockResolvedValueOnce(apps('a1', 'a2'))
    const { app, result } = withSetup(useTrackApp)
    try {
      await result.loadApps()
      expect(localStorage.getItem('track:appKey')).toBeNull()
      expect(result.appKey.value).toBe('a1')
      result.appKey.value = 'a2'
      vi.advanceTimersByTime(4000)
      await result.loadApps()
      expect(fetchApps).toHaveBeenCalledOnce()
      await user.logOut()
      expect(result.appOptions.value).toEqual([])
      expect(result.appRecords.value).toEqual([])
      expect(result.selectedApp.value).toBeNull()
      expect(result.appKey.value).toBe('')
      login(2)
      fetchApps.mockResolvedValueOnce(apps('b1', 'b2'))
      await result.loadApps()
      expect(fetchApps).toHaveBeenCalledTimes(2)
      expect(result.appRecords.value).toEqual(apps('b1', 'b2').records)
      expect(result.appKey.value).toBe('b1')
      login(1)
      expect(result.appKey.value).toBe('')
      fetchApps.mockResolvedValueOnce(apps('a1', 'a2'))
      await result.loadApps()
      expect(result.appKey.value).toBe('a2')
      login(1)
      fetchApps.mockResolvedValueOnce(apps('a1'))
      await result.loadApps()
      expect(result.appKey.value).toBe('a1')
    } finally {
      app.unmount()
      vi.useRealTimers()
    }
  })

  it.each([true, false])('换号后丢弃旧应用请求，旧请求先完成 %s', async (oldFirst) => {
    login(1)
    const old = Promise.withResolvers<unknown>()
    const fresh = Promise.withResolvers<unknown>()
    fetchApps.mockReturnValueOnce(old.promise).mockReturnValueOnce(fresh.promise)
    const { app, result } = withSetup(useTrackApp)
    try {
      const previous = result.loadApps()
      login(2)
      expect(result.appsLoading.value).toBe(false)
      const active = result.loadApps()
      expect(fetchApps).toHaveBeenCalledTimes(2)
      if (oldFirst) {
        old.resolve(apps('a1'))
        await previous
        expect(result.appOptions.value).toEqual([])
        expect(result.appsLoading.value).toBe(true)
      }
      fresh.resolve(apps('b1'))
      await active
      if (!oldFirst) {
        old.resolve(apps('a1'))
        await previous
      }
      expect(result.appKey.value).toBe('b1')
      expect(result.appOptions.value).toEqual([{ label: 'b1', value: 'b1' }])
      expect(result.appsLoading.value).toBe(false)
      expect(result.appsError.value).toBeNull()
    } finally {
      app.unmount()
    }
  })
})
