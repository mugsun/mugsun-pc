import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { createPinia, setActivePinia } from 'pinia'

const hoisted = vi.hoisted(() => ({
  postCalls: [] as Array<Record<string, unknown>>,
  cancelCalls: 0,
  routerPush: vi.fn()
}))

vi.mock('@/utils/http', () => ({
  TOKEN_SCHEME: '',
  cancelPendingRequests: () => {
    hoisted.cancelCalls += 1
  },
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
    push: (...args: unknown[]) => hoisted.routerPush(...args)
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

import {
  TAB_SYNC_CHANNEL_NAME,
  createTabSyncClient,
  disposeTabSync,
  type TabSyncMessage
} from '@/utils/sys/tab-sync'
import { useUserStore } from '@/store/modules/user'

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
  hoisted.cancelCalls = 0
  hoisted.routerPush.mockReset()
})

afterEach(() => {
  disposeTabSync()
  vi.unstubAllGlobals()
})

describe('tab-sync 多标签页同步', () => {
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

    expect(seenA).toHaveLength(1)
    expect(seenA[0]).toMatchObject({
      type: 'LANGUAGE_CHANGED',
      payload: { language: 'en' },
      senderId: 'tab-b'
    })
    expect(seenB).toHaveLength(1)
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

    const peer = new FakeBroadcastChannel(TAB_SYNC_CHANNEL_NAME)
    const peerReceived: TabSyncMessage[] = []
    peer.addEventListener('message', (ev) => peerReceived.push(ev.data as TabSyncMessage))

    peer.postMessage({
      type: 'LOGOUT',
      senderId: 'other-tab-1',
      timestamp: Date.now()
    })

    expect(hoisted.cancelCalls).toBe(1)
    expect(store.isLogin).toBe(false)
    expect(store.accessToken).toBe('')
    expect(hoisted.routerPush).toHaveBeenCalledWith(expect.objectContaining({ name: 'Login' }))
    // 不二次广播，也不重复发起远程撤销
    expect(peerReceived).toHaveLength(0)
    expect(hoisted.postCalls).toHaveLength(0)

    // TENANT_CHANGED 同样触发取消请求与本地清理
    store.setToken('tok-2', 'ref-2')
    store.setLoginStatus(true)
    peer.postMessage({
      type: 'TENANT_CHANGED',
      payload: { tenantId: '200001' },
      senderId: 'other-tab-1',
      timestamp: Date.now()
    })
    expect(hoisted.cancelCalls).toBe(2)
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
