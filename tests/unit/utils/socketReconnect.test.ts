import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { reactive, ref } from 'vue'
import { advanceSessionEpoch } from '@/utils/sessionEpoch'

const logOut = vi.fn()
const refreshUnread = vi.fn()
const notify = vi.fn()

const mockState = reactive({
  accessToken: 'tok-123',
  needChangePassword: false
})

const mockSocket = {
  status: ref<'OPEN' | 'CONNECTING' | 'CLOSED'>('CLOSED'),
  open: vi.fn(),
  close: vi.fn()
}

let capturedOptions: {
  onMessage?: (socket: unknown, event: MessageEvent) => void
  onConnected?: () => void
  onDisconnected?: () => void
} | null = null

const useWebSocketMock = vi.fn((_url: unknown, options: typeof capturedOptions) => {
  capturedOptions = options
  return mockSocket
})

const postMock = vi.fn()

vi.mock('@vueuse/core', () => ({
  useWebSocket: (url: unknown, options: typeof capturedOptions) => useWebSocketMock(url, options)
}))
vi.mock('element-plus', () => ({ ElNotification: (...args: unknown[]) => notify(...args) }))
vi.mock('@/locales', () => ({ $t: (k: string) => k }))
vi.mock('@/router', () => ({ router: { push: vi.fn() } }))
vi.mock('@/store/modules/user', () => ({
  useUserStore: () => ({
    get accessToken() {
      return mockState.accessToken
    },
    get getUserInfo() {
      return { needChangePassword: mockState.needChangePassword }
    },
    logOut
  })
}))
vi.mock('@/store/modules/message', () => ({
  useMessageStore: () => ({ refreshUnread })
}))
vi.mock('@/utils/http', () => ({
  default: { post: (...a: unknown[]) => postMock(...a) }
}))

const { connectMessageSocket, disconnectMessageSocket, wsConnected } =
  await import('@/utils/socket')

const flushMicrotasks = async () => {
  for (let i = 0; i < 6; i++) {
    await Promise.resolve()
  }
}

const setVisibility = (state: DocumentVisibilityState) => {
  Object.defineProperty(document, 'visibilityState', {
    configurable: true,
    value: state
  })
}

beforeEach(() => {
  vi.useFakeTimers()
  vi.spyOn(console, 'warn').mockImplementation(() => {})
  vi.spyOn(console, 'error').mockImplementation(() => {})
  mockState.accessToken = 'tok-123'
  mockState.needChangePassword = false
  mockSocket.status.value = 'CLOSED'
  mockSocket.open.mockReset()
  mockSocket.close.mockReset()
  postMock.mockReset()
  postMock.mockResolvedValue({ ticket: 't-1' })
  setVisibility('visible')
  disconnectMessageSocket()
  mockSocket.open.mockReset()
  mockSocket.close.mockReset()
  postMock.mockReset()
  postMock.mockResolvedValue({ ticket: 't-1' })
})

afterEach(() => {
  disconnectMessageSocket()
  setVisibility('visible')
  vi.useRealTimers()
})

describe('WebSocket online / visibilitychange 自愈重连', () => {
  it('connectMessageSocket 幂等注册监听，disconnectMessageSocket 解绑监听', () => {
    const winAdd = vi.spyOn(window, 'addEventListener')
    const winRemove = vi.spyOn(window, 'removeEventListener')
    const docAdd = vi.spyOn(document, 'addEventListener')
    const docRemove = vi.spyOn(document, 'removeEventListener')

    connectMessageSocket()
    connectMessageSocket()
    expect(winAdd.mock.calls.filter(([t]) => t === 'online')).toHaveLength(1)
    expect(docAdd.mock.calls.filter(([t]) => t === 'visibilitychange')).toHaveLength(1)

    disconnectMessageSocket()
    expect(winRemove.mock.calls.filter(([t]) => t === 'online')).toHaveLength(1)
    expect(docRemove.mock.calls.filter(([t]) => t === 'visibilitychange')).toHaveLength(1)
  })

  it('耗尽 MAX_RECONNECT_RETRIES 后触发 online 会重置重试计数并立即重连', async () => {
    connectMessageSocket()
    await flushMicrotasks()
    expect(mockSocket.open).toHaveBeenCalledTimes(1)

    // 连续触发 11 次断开，耗尽 10 次重试上限
    for (let i = 0; i < 11; i++) {
      capturedOptions?.onDisconnected?.()
      await vi.advanceTimersByTimeAsync(35_000)
      await flushMicrotasks()
    }
    const callsAfterExhausted = mockSocket.open.mock.calls.length
    expect(callsAfterExhausted).toBe(11)

    // 再等 60 秒不会继续自动重连
    await vi.advanceTimersByTimeAsync(60_000)
    await flushMicrotasks()
    expect(mockSocket.open).toHaveBeenCalledTimes(callsAfterExhausted)

    // 网络恢复：立即重连
    window.dispatchEvent(new Event('online'))
    await flushMicrotasks()
    expect(mockSocket.open).toHaveBeenCalledTimes(callsAfterExhausted + 1)
  })

  it('页面 hidden 时暂停无效重试定时器，切回 visible 时立即恢复重连', async () => {
    connectMessageSocket()
    await flushMicrotasks()
    expect(mockSocket.open).toHaveBeenCalledTimes(1)

    // 先在 visible 状态下触发断开，产生待执行的重试定时器
    capturedOptions?.onDisconnected?.()
    // 立即切到后台：应清除定时器
    setVisibility('hidden')
    document.dispatchEvent(new Event('visibilitychange'))

    await vi.advanceTimersByTimeAsync(60_000)
    await flushMicrotasks()
    expect(mockSocket.open).toHaveBeenCalledTimes(1)

    // 后台状态下再次断开也不会调度重试
    capturedOptions?.onDisconnected?.()
    await vi.advanceTimersByTimeAsync(60_000)
    await flushMicrotasks()
    expect(mockSocket.open).toHaveBeenCalledTimes(1)

    // 切回前台：立即重连
    setVisibility('visible')
    document.dispatchEvent(new Event('visibilitychange'))
    await flushMicrotasks()
    expect(mockSocket.open).toHaveBeenCalledTimes(2)
  })

  it('已 OPEN / CONNECTING 或已显式 disconnect 时，online 与 visible 不触发重复建连', async () => {
    connectMessageSocket()
    await flushMicrotasks()
    expect(mockSocket.open).toHaveBeenCalledTimes(1)

    mockSocket.status.value = 'OPEN'
    window.dispatchEvent(new Event('online'))
    document.dispatchEvent(new Event('visibilitychange'))
    await flushMicrotasks()
    expect(mockSocket.open).toHaveBeenCalledTimes(1)

    mockSocket.status.value = 'CONNECTING'
    window.dispatchEvent(new Event('online'))
    await flushMicrotasks()
    expect(mockSocket.open).toHaveBeenCalledTimes(1)

    mockSocket.status.value = 'CLOSED'
    disconnectMessageSocket()
    window.dispatchEvent(new Event('online'))
    document.dispatchEvent(new Event('visibilitychange'))
    await flushMicrotasks()
    expect(mockSocket.open).toHaveBeenCalledTimes(1)
  })
})

describe('WebSocket 与会话归属', () => {
  it('正常刷新保持连接，换号废弃旧实例，旧消息和强制下线无效', async () => {
    connectMessageSocket()
    await flushMicrotasks()
    const previous = capturedOptions
    previous?.onConnected?.()
    mockSocket.status.value = 'OPEN'
    mockState.accessToken = 'rotated'
    await flushMicrotasks()
    connectMessageSocket()
    expect(mockSocket.close).not.toHaveBeenCalled()
    expect(postMock).toHaveBeenCalledOnce()

    mockState.accessToken = 'next'
    advanceSessionEpoch()
    expect(mockSocket.close).toHaveBeenCalledOnce()
    expect(wsConnected.value).toBe(false)
    mockSocket.status.value = 'CLOSED'
    connectMessageSocket()
    await flushMicrotasks()
    capturedOptions?.onConnected?.()
    expect(useWebSocketMock).toHaveBeenCalledTimes(2)
    expect(mockSocket.open).toHaveBeenCalledTimes(2)
    const push = (type: string) => new MessageEvent('message', { data: JSON.stringify({ type }) })
    previous?.onMessage?.(null, push('message.new'))
    previous?.onMessage?.(null, push('force.offline'))
    previous?.onDisconnected?.()
    await vi.advanceTimersByTimeAsync(40000)
    expect(postMock).toHaveBeenCalledTimes(2)
    expect(wsConnected.value).toBe(true)
    expect(logOut).not.toHaveBeenCalled()
    expect(refreshUnread).not.toHaveBeenCalled()
    expect(notify).not.toHaveBeenCalled()
    capturedOptions?.onMessage?.(null, push('message.new'))
    expect(refreshUnread).toHaveBeenCalledOnce()
    capturedOptions?.onMessage?.(null, push('force.offline'))
    expect(logOut).toHaveBeenCalledOnce()
  })

  it.each(['success', 'failure'])('旧换票 %s 不建连、不解锁新换票、不触发重试', async (result) => {
    const first = Promise.withResolvers<unknown>()
    const second = Promise.withResolvers<unknown>()
    postMock.mockReturnValueOnce(first.promise).mockReturnValueOnce(second.promise)
    connectMessageSocket()
    const previous = capturedOptions
    advanceSessionEpoch()
    connectMessageSocket()
    previous?.onConnected?.()
    expect(wsConnected.value).toBe(false)
    if (result === 'success') first.resolve({ ticket: 'previous' })
    else first.reject(new Error('closed'))
    await flushMicrotasks()
    expect(mockSocket.open).not.toHaveBeenCalled()
    connectMessageSocket()
    expect(postMock).toHaveBeenCalledTimes(2)
    second.resolve({ ticket: 'current' })
    await flushMicrotasks()
    await vi.advanceTimersByTimeAsync(40000)
    expect(postMock).toHaveBeenCalledTimes(2)
    expect(mockSocket.open).toHaveBeenCalledOnce()
    const url = useWebSocketMock.mock.calls.at(-1)?.[0] as () => string
    expect(url()).toMatch(/ticket=current$/)
  })
})
