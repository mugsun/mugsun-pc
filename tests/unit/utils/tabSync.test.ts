import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { createPinia, setActivePinia } from 'pinia'

const hoisted = vi.hoisted(() => ({
  postCalls: [] as Array<Record<string, unknown>>,
  routerReplace: vi.fn()
}))

vi.mock('@/utils/http', () => ({
  TOKEN_SCHEME: '',
  default: {
    post: vi.fn((cfg: Record<string, unknown>) => {
      hoisted.postCalls.push(cfg)
      return Promise.resolve(null)
    })
  }
}))

vi.mock('@/router', () => ({
  router: {
    currentRoute: { value: { path: '/dashboard/console', fullPath: '/dashboard/console' } },
    replace: (...args: unknown[]) => hoisted.routerReplace(...args)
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

import {
  TAB_SYNC_CHANNEL_NAME,
  createTabSyncClient,
  disposeTabSync,
  type TabSyncMessage
} from '@/utils/sys/tab-sync'
import { useUserStore } from '@/store/modules/user'
import { getCurrentSessionScope } from '@/utils/sessionScope'

class FakeBroadcastChannel {
  static registry = new Map<string, Set<FakeBroadcastChannel>>()
  private listeners = new Set<(event: MessageEvent<unknown>) => void>()
  closed = false

  constructor(public readonly name: string) {
    let group = FakeBroadcastChannel.registry.get(name)
    if (!group) {
      group = new Set()
      FakeBroadcastChannel.registry.set(name, group)
    }
    group.add(this)
  }

  postMessage(data: unknown): void {
    const group = FakeBroadcastChannel.registry.get(this.name)
    if (!group) return
    group.forEach((peer) => {
      if (peer.closed || peer === this) return
      const event = { data } as MessageEvent<unknown>
      peer.listeners.forEach((fn) => fn(event))
    })
  }

  addEventListener(_type: 'message', listener: (event: MessageEvent<unknown>) => void): void {
    this.listeners.add(listener)
  }

  removeEventListener(_type: 'message', listener: (event: MessageEvent<unknown>) => void): void {
    this.listeners.delete(listener)
  }

  close(): void {
    this.closed = true
    FakeBroadcastChannel.registry.get(this.name)?.delete(this)
  }
}

beforeEach(() => {
  FakeBroadcastChannel.registry.clear()
  vi.stubGlobal('BroadcastChannel', FakeBroadcastChannel)
  setActivePinia(createPinia())
  localStorage.clear()
  sessionStorage.clear()
  hoisted.postCalls.length = 0
  hoisted.routerReplace.mockReset()
})

afterEach(() => {
  disposeTabSync()
  vi.unstubAllGlobals()
})

describe('tab-sync 多标签页同步', () => {
  it('旧协议和不完整的事件不能结束已确认会话，也不能推进新协议的水位', () => {
    const user = useUserStore()
    const stop = user.initTabSync()
    const peer = new FakeBroadcastChannel(TAB_SYNC_CHANNEL_NAME)
    try {
      user.startSession('tok-a')
      user.setUserInfo({
        userId: 1,
        tenantId: 't-1',
        userName: 'u-a',
        email: '',
        roles: [],
        buttons: []
      })
      const event = { type: 'LOGOUT', senderId: 'u-b', timestamp: Date.now(), messageId: 'v1' }
      const sessionFamilyId = user.sessionFamilyId
      peer.postMessage(event)
      peer.postMessage({ ...event, sessionFamilyId })
      peer.postMessage({ ...event, seq: 2 })
      expect(user.isLogin).toBe(true)
      peer.postMessage({ ...event, sessionFamilyId, seq: 1 })
      expect(user.isLogin).toBe(false)
      expect(hoisted.routerReplace).toHaveBeenCalledOnce()
    } finally {
      stop()
      peer.close()
    }
  })

  it('首次资料纠正预选租户后，只发布当前代次的已验证登录', async () => {
    const peer = new FakeBroadcastChannel(TAB_SYNC_CHANNEL_NAME)
    const events: TabSyncMessage[] = []
    peer.addEventListener('message', ({ data }) => events.push(data as TabSyncMessage))
    const user = useUserStore()
    const profile = { tenantId: 't2', userId: 1, userName: 'u1', email: '', roles: [], buttons: [] }
    try {
      user.startSession('tok-a', 'v1', 't1')
      const initial = getCurrentSessionScope()
      user.setUserInfo(profile)
      user.setUserInfo({ ...profile })
      expect(initial.isCurrent()).toBe(false)
      expect(user.authState).toBe('authenticated')
      expect(events.map(({ type }) => type)).toEqual(['LOGIN', 'LOGIN'])
      expect(events[0].payload).toEqual({ tenantId: 't1', provisional: true })
      expect(events[1]).toMatchObject({
        sessionFamilyId: JSON.stringify(['t2', '1']),
        epoch: getCurrentSessionScope().epoch,
        payload: { tenantId: 't2' }
      })
      await user.logOut()
      expect(events[2]).toMatchObject({
        type: 'LOGOUT',
        sessionFamilyId: events[1].sessionFamilyId
      })
    } finally {
      peer.close()
    }
  })

  it('临时登录即使携带相同会话族，也不推进正式身份事件的水位', () => {
    const peer = new FakeBroadcastChannel(TAB_SYNC_CHANNEL_NAME)
    const client = createTabSyncClient({ senderId: 's1' })
    const receive = vi.fn()
    client.subscribe(receive)
    const base = { senderId: 's2', sessionFamilyId: 'v1', timestamp: 1 }
    try {
      peer.postMessage({ ...base, type: 'LOGIN', seq: 2, payload: { provisional: true } })
      peer.postMessage({ ...base, type: 'LOGOUT', seq: 1 })
      expect(receive).toHaveBeenCalledTimes(2)
      expect(receive.mock.lastCall?.[0].type).toBe('LOGOUT')
    } finally {
      client.dispose()
      peer.close()
    }
  })

  it.each([
    { userId: 1, otherSender: false, active: true },
    { userId: 1, otherSender: true, active: false },
    { userId: 2, otherSender: true, active: true }
  ])('真实登录和退出乱序，接收页 $userId，跨发送方 $otherSender', async (scenario) => {
    vi.useFakeTimers()
    const peer = new FakeBroadcastChannel(TAB_SYNC_CHANNEL_NAME)
    const events: TabSyncMessage[] = []
    peer.addEventListener('message', ({ data }) => events.push(data as TabSyncMessage))
    const profile = { tenantId: 't1', userId: 1, userName: 'u1', email: '', roles: [], buttons: [] }
    try {
      vi.setSystemTime(2000)
      const sender = useUserStore()
      sender.startSession('tok-a')
      sender.setUserInfo(profile)
      sender.setUserInfo({ ...profile })
      await sender.logOut()
      if (scenario.otherSender) disposeTabSync()
      sender.startSession('tok-b')
      sender.setUserInfo(profile)
      sender.setUserInfo({ ...profile, userName: 'u2' })
      const [provisional, first, logout, next, login] = events
      expect(events.map((event) => event.type)).toEqual([
        'LOGIN',
        'LOGIN',
        'LOGOUT',
        'LOGIN',
        'LOGIN'
      ])
      expect(provisional.sessionFamilyId).not.toBe(first.sessionFamilyId)
      expect(next.sessionFamilyId).not.toBe(login.sessionFamilyId)
      expect(next.payload).toMatchObject({ provisional: true })
      expect(login.payload).toEqual({ tenantId: 't1' })
      expect(first.sessionFamilyId).toBe(logout.sessionFamilyId)
      expect(login.sessionFamilyId).toBe(logout.sessionFamilyId)
      expect(login.epoch).toBe(getCurrentSessionScope().epoch)
      expect(login.senderId !== logout.senderId).toBe(scenario.otherSender)

      // 独立的接收端和更早建立的会话，按网络实际到达顺序投递原始消息。
      disposeTabSync()
      setActivePinia(createPinia())
      vi.setSystemTime(1000)
      const receiver = useUserStore()
      receiver.startSession('tok-a')
      receiver.setUserInfo({ ...profile, userId: scenario.userId })
      const stop = receiver.initTabSync()
      peer.postMessage(login)
      peer.postMessage(logout)
      expect(receiver.isLogin).toBe(scenario.active)
      if (scenario.active) expect(receiver.authState).toBe('authenticated')
      stop()
    } finally {
      peer.close()
      vi.useRealTimers()
    }
  })

  it('三页乱序：后到的同族退出不被另一个发送方较新的登录覆盖', () => {
    const user = useUserStore()
    const stop = user.initTabSync()
    const b = new FakeBroadcastChannel(TAB_SYNC_CHANNEL_NAME)
    const c = new FakeBroadcastChannel(TAB_SYNC_CHANNEL_NAME)
    try {
      user.startSession('tok-a')
      user.setUserInfo({
        userId: 1,
        tenantId: 't-1',
        userName: 'u-a',
        email: '',
        roles: [],
        buttons: []
      })
      const sessionFamilyId = user.sessionFamilyId
      const timestamp = Date.now()
      const logout = { type: 'LOGOUT', senderId: 'u-b', sessionFamilyId, seq: 1, timestamp }
      b.postMessage({ ...logout, sessionFamilyId: 's1', seq: 2 })
      c.postMessage({ ...logout, senderId: 'u-a', type: 'LOGIN', timestamp: timestamp + 1 })
      expect(user.isLogin).toBe(true)
      b.postMessage(logout)
      expect(user.isLogin).toBe(false)
      expect(hoisted.routerReplace).toHaveBeenCalledOnce()
    } finally {
      stop()
      b.close()
      c.close()
    }
  })

  it('同毫秒乱序只比较同一发送方的代次，其他标签页登录不替换本地身份', () => {
    const user = useUserStore()
    const stop = user.initTabSync()
    const peer = new FakeBroadcastChannel(TAB_SYNC_CHANNEL_NAME)
    const received: TabSyncMessage[] = []
    peer.addEventListener('message', (event) => received.push(event.data as TabSyncMessage))
    try {
      user.startSession('tok-a', 'ref-a', 't-1')
      const scope = getCurrentSessionScope()
      expect(received).toHaveLength(1)
      expect(received[0]).toMatchObject({
        type: 'LOGIN',
        epoch: scope.epoch,
        payload: { tenantId: 't-1' }
      })
      expect(JSON.stringify(received)).not.toMatch(/tok-a|ref-a/)
      const sessionFamilyId = user.sessionFamilyId
      const timestamp = scope.sessionEstablishedAt
      peer.postMessage({
        senderId: 's-1',
        type: 'LOGIN',
        sessionFamilyId,
        seq: 1,
        epoch: 5,
        timestamp
      })
      peer.postMessage({
        senderId: 's-1',
        type: 'LOGOUT',
        sessionFamilyId,
        seq: 2,
        epoch: 4,
        timestamp
      })
      peer.postMessage({
        senderId: 's-1',
        type: 'TENANT_CHANGED',
        sessionFamilyId,
        seq: 3,
        epoch: 3,
        timestamp
      })
      expect(scope.isCurrent()).toBe(true)
      expect(user.accessToken).toBe('tok-a')
      peer.postMessage({
        senderId: 's-2',
        type: 'LOGOUT',
        sessionFamilyId,
        seq: 4,
        epoch: 1,
        timestamp
      })
      expect(scope.signal.aborted).toBe(true)
      expect(user.isLogin).toBe(false)
      expect(received).toHaveLength(1)
    } finally {
      stop()
      peer.close()
    }
  })

  it('BroadcastChannel 跨实例收发并过滤自身 senderId 消息', () => {
    const tabA = createTabSyncClient({
      senderId: 'tab-a',
      broadcastChannelCtor: FakeBroadcastChannel
    })
    const tabB = createTabSyncClient({
      senderId: 'tab-b',
      broadcastChannelCtor: FakeBroadcastChannel
    })

    const seenA: TabSyncMessage[] = []
    const seenB: TabSyncMessage[] = []
    const unsubA = tabA.subscribe((msg) => seenA.push(msg))
    const unsubB = tabB.subscribe((msg) => seenB.push(msg))

    expect(tabA.transport).toBe('broadcast')
    tabA.broadcast('LOGOUT', { reason: 'manual' })
    tabB.broadcast('LANGUAGE_CHANGED', { language: 'en' })
    tabA.broadcast('ACTIVITY', { lastActivityAt: Date.now() }, 's1')

    expect(seenA).toHaveLength(1)
    expect(seenA[0]).toMatchObject({
      type: 'LANGUAGE_CHANGED',
      payload: { language: 'en' },
      senderId: 'tab-b'
    })
    expect(seenB).toHaveLength(2)
    expect(seenB.map((message) => message.seq)).toEqual([1, 2])
    expect(seenB[1]).toMatchObject({ type: 'ACTIVITY', sessionFamilyId: 's1' })
    expect(seenB[0]).toMatchObject({
      type: 'LOGOUT',
      payload: { reason: 'manual' },
      senderId: 'tab-a'
    })

    unsubA()
    unsubB()
    tabB.broadcast('TENANT_CHANGED', { tenantId: '100001' })
    expect(seenA).toHaveLength(1)
    tabA.dispose()
    tabB.dispose()
  })

  it('不支持 BroadcastChannel 时降级到 localStorage storage 事件并过滤自身', () => {
    const listeners = new Set<(event: StorageEvent) => void>()
    const fakeWindow = {
      addEventListener: (_type: string, fn: EventListenerOrEventListenerObject) => {
        listeners.add(fn as (event: StorageEvent) => void)
      },
      removeEventListener: (_type: string, fn: EventListenerOrEventListenerObject) => {
        listeners.delete(fn as (event: StorageEvent) => void)
      }
    }
    const store = new Map<string, string>()
    const fakeStorage = {
      get length() {
        return store.size
      },
      clear: () => store.clear(),
      getItem: (k: string) => store.get(k) ?? null,
      key: (i: number) => Array.from(store.keys())[i] ?? null,
      removeItem: (k: string) => {
        store.delete(k)
      },
      setItem: (k: string, v: string) => {
        store.set(k, v)
        const ev = { key: k, newValue: v } as StorageEvent
        listeners.forEach((fn) => fn(ev))
      }
    } as Storage

    const tabA = createTabSyncClient({
      senderId: 'tab-a',
      broadcastChannelCtor: null,
      storage: fakeStorage,
      eventTarget: fakeWindow
    })
    const tabB = createTabSyncClient({
      senderId: 'tab-b',
      broadcastChannelCtor: null,
      storage: fakeStorage,
      eventTarget: fakeWindow
    })

    expect(tabA.transport).toBe('storage')
    const seenA: TabSyncMessage[] = []
    const seenB: TabSyncMessage[] = []
    tabA.subscribe((m) => seenA.push(m))
    tabB.subscribe((m) => seenB.push(m))

    tabA.broadcast('TENANT_CHANGED', { tenantId: '000000', tenantName: '平台租户' })
    expect(seenA).toHaveLength(0)
    expect(seenB).toHaveLength(1)
    expect(seenB[0]).toMatchObject({
      type: 'TENANT_CHANGED',
      payload: { tenantId: '000000', tenantName: '平台租户' },
      senderId: 'tab-a'
    })
    // 广播后清理 storage 键，避免污染并保证重复事件可触发
    expect(store.size).toBe(0)

    tabA.dispose()
    tabB.dispose()
  })

  it('userStore.initTabSync 幂等注册：收到他页 LOGOUT/TENANT_CHANGED 时中止在途请求且不二次广播', () => {
    const store = useUserStore()
    store.setToken('tok-1', 'ref-1')
    store.setLoginStatus(true)

    const unsub1 = store.initTabSync()
    const unsub2 = store.initTabSync()
    expect(unsub1).toBe(unsub2)
    const first = getCurrentSessionScope()

    const peer = new FakeBroadcastChannel(TAB_SYNC_CHANNEL_NAME)
    const peerReceived: TabSyncMessage[] = []
    peer.addEventListener('message', (ev) => peerReceived.push(ev.data as TabSyncMessage))

    peer.postMessage({
      type: 'LOGOUT',
      senderId: 'other-tab-1',
      sessionFamilyId: store.sessionFamilyId,
      seq: 1,
      timestamp: Date.now()
    })

    expect(first.signal.aborted).toBe(true)
    expect(getCurrentSessionScope().epoch).toBe(first.epoch + 1)
    expect(store.isLogin).toBe(false)
    expect(store.accessToken).toBe('')
    expect(hoisted.routerReplace).toHaveBeenCalledWith(expect.objectContaining({ name: 'Login' }))
    // 不二次广播，也不重复发起远程撤销
    expect(peerReceived).toHaveLength(0)
    expect(hoisted.postCalls).toHaveLength(0)

    // TENANT_CHANGED 同样触发取消请求与本地清理
    store.setToken('tok-2', 'ref-2')
    store.setLoginStatus(true)
    const second = getCurrentSessionScope()
    peer.postMessage({
      type: 'TENANT_CHANGED',
      payload: { tenantId: '200001' },
      senderId: 'other-tab-1',
      sessionFamilyId: store.sessionFamilyId,
      seq: 2,
      timestamp: Date.now()
    })
    expect(second.signal.aborted).toBe(true)
    expect(getCurrentSessionScope().epoch).toBe(second.epoch + 1)
    expect(store.isLogin).toBe(false)
    expect(peerReceived).toHaveLength(0)

    unsub1()
    peer.close()
  })

  it('userStore.logOut 在有会话时广播 LOGOUT 给其他标签页', () => {
    const peer = new FakeBroadcastChannel(TAB_SYNC_CHANNEL_NAME)
    const received: TabSyncMessage[] = []
    peer.addEventListener('message', (ev) => received.push(ev.data as TabSyncMessage))

    const store = useUserStore()
    store.setToken('tok-live', 'ref-live')
    store.setLoginStatus(true)
    store.logOut()

    expect(received).toHaveLength(1)
    expect(received[0].type).toBe('LOGOUT')
    peer.close()
  })
})
