/**
 * 消息推送 WebSocket 模块
 *
 * 提供全局单例的消息推送连接管理
 *
 * ## 主要功能
 *
 * - 登录后建立长连接，接收服务端实时推送
 * - 新站内信：刷新未读角标并弹出通知，点击跳转我的消息页
 * - 新公告：弹出通知，点击跳转我的通知页
 * - 强制下线：提示原因后退出登录
 * - 心跳保活（ping/pong）与指数退避自动重连
 * - 登出清空令牌后自动断开连接
 *
 * ## 连接地址
 *
 * - VITE_API_URL 为完整地址时，替换协议头 http(s) 为 ws(s) 后拼接
 * - VITE_API_URL 为相对路径（如 /）时，使用当前站点地址（开发环境经代理转发）
 * - 最终地址：{base}/api/ws/message?ticket={一次性短时票据}（长效 access token 不再进 URL，
 *   每次建连/重连前经登录态换票端点获取，TTL 5 分钟、用后即焚）
 *
 * ## 依赖方向
 *
 * - 本模块单向依赖 user/message store，store 不反向依赖本模块，避免循环引用
 * - 通过监听 accessToken 实现登出自动断开，无需在登出入口显式调用本模块
 *
 * @module utils/socket
 */
import { computed, readonly, ref, watch } from 'vue'
import { useIntervalFn, useWebSocket } from '@vueuse/core'
import { ElNotification } from 'element-plus'
import { router } from '@/router'
import { useUserStore } from '@/store/modules/user'
import { useMessageStore } from '@/store/modules/message'
import api from '@/utils/http'
import { $t } from '@/locales'
import { getCurrentSessionScope, type SessionScope } from '@/utils/sessionScope'

/** 服务端推送消息体（文本帧 JSON） */
interface PushContent {
  title?: string
  reason?: string
}

interface PushMessage {
  // 推送类型：message.new / notice.new / force.offline
  type: string
  // 推送内容
  content?: PushContent
}

type MessageSocket = ReturnType<typeof useWebSocket>
type ConnectionState =
  'idle' | 'connecting' | 'connected' | 'backoff' | 'exhausted' | 'offline' | 'disposed'

// 心跳间隔（毫秒）
const HEARTBEAT_INTERVAL = 30 * 1000
// 心跳响应超时（毫秒）
const HEARTBEAT_PONG_TIMEOUT = 10 * 1000
// 最大重连次数
const MAX_RECONNECT_RETRIES = 10
// 重连基础延迟（毫秒），按指数退避递增：2s、4s、8s……
const RECONNECT_BASE_DELAY = 2 * 1000
// 重连最大延迟（毫秒）
const RECONNECT_MAX_DELAY = 30 * 1000

// 连接实例（懒创建，确保 Pinia 已激活）
let socket: MessageSocket | null = null
let owner: SessionScope | undefined
let releaseOwner: (() => void) | undefined
// 当前重连次数
let retriedCount = 0
// 重连定时器
let retryTimer: ReturnType<typeof setTimeout> | null = null
let retryAt = 0
let offlineEvent = false
let ticketRequest: AbortController | undefined
// 网络/可见性生命周期监听注册标记
let lifecycleListenersRegistered = false

// 连接状态（内部可写）
const state = ref<ConnectionState>('idle')

/** 消息推送连接状态（只读，供排查） */
export const wsConnectionState = readonly(state)
export const wsConnected = computed(() => state.value === 'connected')

/** 当前一次性 WS 票据（建连握手瞬间服务端消费，失败/重连时重新换取，不长期持有） */
const pendingTicket = ref('')

const isOffline = () =>
  offlineEvent || (typeof navigator !== 'undefined' && navigator.onLine === false)

function suspendOffline(): void {
  clearRetryTimer()
  state.value = 'offline'
  ticketRequest?.abort()
  ticketRequest = undefined
  pendingTicket.value = ''
  const previous = socket
  socket = null
  previous?.close()
}

/** 首次连接和重连共用，每次握手先取一张一次性票据。 */
const openSocketWithTicket = async (): Promise<void> => {
  const userStore = useUserStore()
  const scope = owner
  if (!scope?.isCurrent() || state.value === 'connecting' || state.value === 'connected') return
  if (isOffline()) return suspendOffline()
  if (!userStore.accessToken || userStore.getUserInfo?.needChangePassword) {
    return disconnectMessageSocket()
  }

  state.value = 'connecting'
  const request = new AbortController()
  ticketRequest = request
  const isCurrent = () => scope.isCurrent() && ticketRequest === request
  try {
    const current = (socket ??= createSocket(scope))
    const data = await api.post<{ ticket?: string }>({
      url: '/api/auth/ws-ticket',
      data: {},
      showErrorMessage: false,
      // 换票属于会话，导航不应中止它。离线及手动断开仍会同步取消。
      skipCancel: true,
      signal: request.signal
    })
    if (!isCurrent()) return
    if (isOffline()) return suspendOffline()
    if (!userStore.accessToken || userStore.getUserInfo?.needChangePassword) {
      return disconnectMessageSocket()
    }
    if (!data?.ticket) {
      scheduleReconnect()
      return
    }
    pendingTicket.value = data.ticket
    current.open()
  } catch {
    if (isCurrent()) scheduleReconnect()
  } finally {
    if (ticketRequest === request) ticketRequest = undefined
  }
}

/**
 * 构建 WebSocket 连接地址（拼一次性票据，长效 access token 不再进 URL）
 */
const buildSocketUrl = (): string => {
  const apiUrl: string = import.meta.env.VITE_API_URL || '/'
  let base: string
  if (/^https?:\/\//.test(apiUrl)) {
    // 完整地址：http(s) 替换为 ws(s)
    base = apiUrl.replace(/^http/, 'ws').replace(/\/+$/, '')
  } else {
    // 相对路径：使用当前站点地址，由代理或网关转发
    const protocol = window.location.protocol === 'https:' ? 'wss' : 'ws'
    base = `${protocol}://${window.location.host}`
  }
  return `${base}/api/ws/message?ticket=${encodeURIComponent(pendingTicket.value)}`
}

/**
 * 新站内信：刷新未读角标并通知
 */
const handleNewMessage = (content: PushContent): void => {
  useMessageStore().refreshUnread()
  ElNotification({
    title: $t('socket.newMessageTitle'),
    message: content.title || $t('socket.newMessageDefault'),
    type: 'info',
    duration: 4500,
    onClick: () => router.push('/system/message')
  })
}

/**
 * 新公告：通知并支持跳转我的通知页
 */
const handleNewNotice = (content: PushContent): void => {
  ElNotification({
    title: $t('socket.newNoticeTitle'),
    message: content.title || $t('socket.newNoticeDefault'),
    type: 'info',
    duration: 4500,
    onClick: () => router.push('/system/my-notice')
  })
}

/**
 * 强制下线：提示原因后退出登录
 * 登出会清空令牌，触发令牌监听自动断开连接
 */
const handleForceOffline = (content: PushContent): void => {
  ElNotification({
    title: $t('socket.forceOfflineTitle'),
    message: content.reason || $t('socket.forceOfflineDefault'),
    type: 'error',
    duration: 3000
  })
  useUserStore().logOut()
}

/**
 * 分发服务端推送消息
 * 非 JSON 帧（如心跳响应）与未知类型静默忽略
 */
const dispatchMessage = (event: MessageEvent): void => {
  let push: PushMessage
  try {
    push = JSON.parse(String(event.data))
  } catch {
    return
  }
  if (!push || typeof push.type !== 'string') return

  const content = push.content ?? {}
  switch (push.type) {
    case 'message.new':
      handleNewMessage(content)
      break
    case 'notice.new':
      handleNewNotice(content)
      break
    case 'force.offline':
      handleForceOffline(content)
      break
    default:
      break
  }
}

/**
 * 清除重连定时器
 */
const clearRetryTimer = (): void => {
  if (retryTimer !== null) {
    clearTimeout(retryTimer)
    retryTimer = null
  }
}

/**
 * 计算带随机抖动的指数退避延迟（0.75x ~ 1.25x，上限 RECONNECT_MAX_DELAY），防止后端滚动重启时客户端惊群重连
 */
export const computeReconnectDelay = (attempt: number, rand: number = Math.random()): number => {
  const safeAttempt = Math.max(1, attempt)
  const base = Math.min(RECONNECT_BASE_DELAY * Math.pow(2, safeAttempt - 1), RECONNECT_MAX_DELAY)
  const clampedRand = Math.min(1, Math.max(0, rand))
  const jitterFactor = 0.75 + clampedRand * 0.5
  return Math.min(Math.round(base * jitterFactor), RECONNECT_MAX_DELAY)
}

/**
 * 页面是否处于隐藏状态（后台标签页 / 系统休眠）
 */
const isDocumentHidden = (): boolean =>
  typeof document !== 'undefined' && document.visibilityState === 'hidden'

/** 隐藏标签页只暂停计时器，保留原截止时间与预算。 */
const armRetry = (): void => {
  const scope = owner
  if (!scope?.isCurrent() || state.value !== 'backoff' || retryTimer !== null) return
  if (isOffline()) return suspendOffline()
  if (isDocumentHidden()) return
  const remaining = retryAt - Date.now()
  if (remaining <= 0) {
    void openSocketWithTicket()
    return
  }
  retryTimer = setTimeout(() => {
    if (!scope.isCurrent() || state.value !== 'backoff') return
    retryTimer = null
    if (!isDocumentHidden()) void openSocketWithTicket()
  }, remaining)
}

const scheduleReconnect = (): void => {
  if (!owner?.isCurrent() || (state.value !== 'connecting' && state.value !== 'connected')) return
  if (isOffline()) return suspendOffline()
  if (!useUserStore().accessToken || useUserStore().getUserInfo?.needChangePassword) {
    return disconnectMessageSocket()
  }
  if (retriedCount >= MAX_RECONNECT_RETRIES) {
    state.value = 'exhausted'
    console.warn(`[Socket] 消息推送连接重试 ${MAX_RECONNECT_RETRIES} 次后仍失败，停止重连`)
    return
  }
  retriedCount += 1
  state.value = 'backoff'
  retryAt = Date.now() + computeReconnectDelay(retriedCount)
  armRetry()
}

const handleOffline = (): void => {
  offlineEvent = true
  suspendOffline()
}

const handleOnline = (): void => {
  offlineEvent = false
  if (owner?.isCurrent()) connectMessageSocket()
}

const handleVisibilityChange = (): void => {
  if (isDocumentHidden()) {
    clearRetryTimer()
    return
  }
  armRetry()
}

const registerLifecycleListeners = (): void => {
  if (lifecycleListenersRegistered) return
  if (typeof window === 'undefined' || typeof document === 'undefined') return
  window.addEventListener('online', handleOnline)
  window.addEventListener('offline', handleOffline)
  document.addEventListener('visibilitychange', handleVisibilityChange)
  lifecycleListenersRegistered = true
}

const unregisterLifecycleListeners = (): void => {
  if (!lifecycleListenersRegistered) return
  if (typeof window !== 'undefined') {
    window.removeEventListener('online', handleOnline)
    window.removeEventListener('offline', handleOffline)
  }
  if (typeof document !== 'undefined') {
    document.removeEventListener('visibilitychange', handleVisibilityChange)
  }
  lifecycleListenersRegistered = false
}

/**
 * 创建连接实例
 * 每个实例只处理所属连接的事件，换号后迟到的 close 和强制下线均无效。
 */
const createSocket = (scope: SessionScope): MessageSocket => {
  // 同一会话也可手动断开再连接，因此还需核对连接实例。
  const isCurrent = () => scope.isCurrent() && socket === instance
  // 兼容使用 interval 的 VueUse 版本和使用 scheduler 的版本。
  const heartbeat = {
    message: 'ping',
    responseMessage: 'pong',
    interval: HEARTBEAT_INTERVAL,
    scheduler: (cb: () => void) => useIntervalFn(cb, HEARTBEAT_INTERVAL, { immediate: false }),
    pongTimeout: HEARTBEAT_PONG_TIMEOUT
  }
  const instance: MessageSocket = useWebSocket(() => buildSocketUrl(), {
    // 不立即连接，由 connectMessageSocket 触发
    immediate: false,
    // 令牌变化不自动重连，统一由重连策略与令牌监听管理
    autoConnect: false,
    // 心跳：客户端定时发送 ping，服务端回复 pong，超时未回视为断线
    heartbeat,
    onConnected: () => {
      if (!isCurrent() || state.value !== 'connecting') return
      if (isOffline()) return suspendOffline()
      state.value = 'connected'
      retriedCount = 0
    },
    onDisconnected: () => {
      if (!isCurrent()) return
      scheduleReconnect()
    },
    onError: (_ws, event) => {
      if (!isCurrent()) return
      console.error('[Socket] 消息推送连接异常:', event)
    },
    onMessage: (_ws, event) => {
      if (isCurrent() && state.value === 'connected') dispatchMessage(event)
    }
  })
  return instance
}

/** 路由仅可初始化连接，不能解除离线、退避或重试耗尽状态。 */
export const ensureMessageSocket = (): void => {
  if (state.value === 'idle' || state.value === 'disposed') connectMessageSocket()
}

/** 显式连接、网络恢复或刷新凭据可以重新开始一轮重试。 */
export const connectMessageSocket = (): void => {
  if (state.value === 'connected' || state.value === 'connecting') return
  const userStore = useUserStore()
  if (!userStore.accessToken || userStore.getUserInfo?.needChangePassword) {
    // 离线期间可能已登出或进入强制改密，不能让 offline 阻塞下次合法导航。
    if (owner) disconnectMessageSocket()
    return
  }
  const scope = getCurrentSessionScope()
  if (owner && !owner.isCurrent()) disconnectMessageSocket()
  if (!owner) {
    owner = scope
    registerLifecycleListeners()
    const stop = watch(
      () => userStore.accessToken,
      (token) => {
        if (!scope.isCurrent()) return
        if (!token) return disconnectMessageSocket()
        // 401 刷新也可能发生在换票途中，保留在途请求并重置后续失败的预算。
        retriedCount = 0
        if (state.value === 'backoff' || state.value === 'exhausted') connectMessageSocket()
      }
    )
    const unregister = scope.registerDisposer(() => {
      if (owner === scope) disconnectMessageSocket()
    })
    releaseOwner = () => {
      unregister()
      stop()
    }
  }
  if (isOffline()) return suspendOffline()
  retriedCount = 0
  clearRetryTimer()
  void openSocketWithTicket()
}

/**
 * 断开消息推送连接
 * 主动断开后不再自动重连
 */
export const disconnectMessageSocket = (): void => {
  releaseOwner?.()
  releaseOwner = undefined
  owner = undefined
  state.value = 'disposed'
  offlineEvent = false
  ticketRequest?.abort()
  ticketRequest = undefined
  pendingTicket.value = ''
  retriedCount = 0
  clearRetryTimer()
  unregisterLifecycleListeners()
  const previous = socket
  socket = null
  previous?.close()
}

// HMR 也要停止令牌监听、注销会话清理并撤销在线事件和退避计时器。
if (import.meta.hot) import.meta.hot.dispose(disconnectMessageSocket)
