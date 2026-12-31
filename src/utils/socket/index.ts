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
import { readonly, ref, watch } from 'vue'
import { useIntervalFn, useWebSocket } from '@vueuse/core'
import { ElNotification } from 'element-plus'
import { router } from '@/router'
import { useUserStore } from '@/store/modules/user'
import { useMessageStore } from '@/store/modules/message'
import api from '@/utils/http'
import { $t } from '@/locales'
import { onSessionChange } from '@/utils/sessionEpoch'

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
// 主动断开标记：主动断开后不再自动重连
let manualClosed = false
// 当前重连次数
let retriedCount = 0
// 重连定时器
let retryTimer: ReturnType<typeof setTimeout> | null = null
// 令牌监听注册标记
let tokenWatchRegistered = false
// 网络/可见性生命周期监听注册标记
let lifecycleListenersRegistered = false

// 连接状态（内部可写）
const connected = ref(false)

/** 消息推送连接状态（只读，供排查） */
export const wsConnected = readonly(connected)

/** 当前一次性 WS 票据（建连握手瞬间服务端消费，失败/重连时重新换取，不长期持有） */
const pendingTicket = ref('')
// 主动断开（含直接换号）即废弃整代连接，旧回调不能读写下一代的票据、锁和重连状态。
let generation = 0
let opening = false

/** 首次连接和重连共用，每次握手先取一张一次性票据。 */
const openSocketWithTicket = async (): Promise<void> => {
  const userStore = useUserStore()
  const current = socket
  if (
    !current ||
    manualClosed ||
    opening ||
    !userStore.accessToken ||
    userStore.getUserInfo?.needChangePassword ||
    current.status.value === 'OPEN' ||
    current.status.value === 'CONNECTING'
  )
    return

  const owner = generation
  opening = true
  try {
    const data = await api.post<{ ticket?: string }>({
      url: '/api/auth/ws-ticket',
      data: {},
      showErrorMessage: false
    })
    if (
      owner !== generation ||
      !userStore.accessToken ||
      userStore.getUserInfo?.needChangePassword
    ) {
      return
    }
    if (!data?.ticket) {
      scheduleReconnect()
      return
    }
    pendingTicket.value = data.ticket
    current.open()
  } catch {
    if (owner === generation) scheduleReconnect()
  } finally {
    if (owner === generation) opening = false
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
  if (retryTimer) {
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

/**
 * 安排重连：指数退避 + 随机抖动，最多重试 MAX_RECONNECT_RETRIES 次
 * 主动断开、已登出（无令牌）或页面处于隐藏态时不再调度无效重试
 */
const scheduleReconnect = (): void => {
  if (manualClosed || !socket) return
  if (!useUserStore().accessToken || useUserStore().getUserInfo?.needChangePassword) return
  if (isDocumentHidden()) {
    clearRetryTimer()
    return
  }
  if (retriedCount >= MAX_RECONNECT_RETRIES) {
    console.warn(`[Socket] 消息推送连接重试 ${MAX_RECONNECT_RETRIES} 次后仍失败，停止重连`)
    return
  }
  retriedCount += 1
  const delay = computeReconnectDelay(retriedCount)
  clearRetryTimer()
  retryTimer = setTimeout(() => {
    retryTimer = null
    if (manualClosed || !useUserStore().accessToken || isDocumentHidden()) return
    // 重连前重新换票（旧票用后即焚不可复用）；取票失败继续退避
    void openSocketWithTicket()
  }, delay)
}

/**
 * 断网恢复或切回前台时自愈重连：
 * 即使此前已耗尽 MAX_RECONNECT_RETRIES，只要仍处于应连状态且未 OPEN/CONNECTING，立即重置重试计数并建连。
 */
const resumeConnectionIfNeeded = (): void => {
  const userStore = useUserStore()
  if (
    manualClosed ||
    !socket ||
    !userStore.accessToken ||
    userStore.getUserInfo?.needChangePassword
  ) {
    return
  }
  if (socket.status.value === 'OPEN' || socket.status.value === 'CONNECTING' || opening) {
    return
  }
  retriedCount = 0
  clearRetryTimer()
  void openSocketWithTicket()
}

const handleOnline = (): void => {
  resumeConnectionIfNeeded()
}

const handleVisibilityChange = (): void => {
  if (isDocumentHidden()) {
    clearRetryTimer()
    return
  }
  resumeConnectionIfNeeded()
}

const registerLifecycleListeners = (): void => {
  if (lifecycleListenersRegistered) return
  if (typeof window === 'undefined' || typeof document === 'undefined') return
  window.addEventListener('online', handleOnline)
  document.addEventListener('visibilitychange', handleVisibilityChange)
  lifecycleListenersRegistered = true
}

const unregisterLifecycleListeners = (): void => {
  if (!lifecycleListenersRegistered) return
  if (typeof window !== 'undefined') {
    window.removeEventListener('online', handleOnline)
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
const createSocket = (): MessageSocket => {
  const owner = generation
  // 兼容使用 interval 的 VueUse 版本和使用 scheduler 的版本。
  const heartbeat = {
    message: 'ping',
    responseMessage: 'pong',
    interval: HEARTBEAT_INTERVAL,
    scheduler: (cb: () => void) => useIntervalFn(cb, HEARTBEAT_INTERVAL, { immediate: false }),
    pongTimeout: HEARTBEAT_PONG_TIMEOUT
  }
  return useWebSocket(() => buildSocketUrl(), {
    // 不立即连接，由 connectMessageSocket 触发
    immediate: false,
    // 令牌变化不自动重连，统一由重连策略与令牌监听管理
    autoConnect: false,
    // 心跳：客户端定时发送 ping，服务端回复 pong，超时未回视为断线
    heartbeat,
    onConnected: () => {
      if (owner !== generation) return
      connected.value = true
      retriedCount = 0
    },
    onDisconnected: () => {
      if (owner !== generation) return
      connected.value = false
      scheduleReconnect()
    },
    onError: (_ws, event) => {
      if (owner !== generation) return
      console.error('[Socket] 消息推送连接异常:', event)
    },
    onMessage: (_ws, event) => {
      if (owner === generation) dispatchMessage(event)
    }
  })
}

/**
 * 注册令牌监听：登出清空令牌后自动断开连接
 * 避免在登出入口显式调用本模块，保持单向依赖
 */
const registerTokenWatch = (): void => {
  if (tokenWatchRegistered) return
  tokenWatchRegistered = true
  const userStore = useUserStore()
  watch(
    () => userStore.accessToken,
    (token) => {
      if (!token) disconnectMessageSocket()
    }
  )
}

/**
 * 建立消息推送连接（幂等）
 * 已连接或连接中时直接返回；无访问令牌时不连接
 */
export const connectMessageSocket = (): void => {
  const userStore = useUserStore()
  if (!userStore.accessToken || userStore.getUserInfo?.needChangePassword) return
  registerTokenWatch()
  registerLifecycleListeners()
  manualClosed = false
  if (!socket) {
    socket = createSocket()
  }
  // 已连接或连接中，幂等返回
  if (socket.status.value === 'OPEN' || socket.status.value === 'CONNECTING' || opening) {
    return
  }
  clearRetryTimer()
  // 先换票再建连；取票失败（会话失效中）交退避重连兜底
  void openSocketWithTicket()
}

/**
 * 断开消息推送连接
 * 主动断开后不再自动重连
 */
export const disconnectMessageSocket = (): void => {
  generation++
  manualClosed = true
  connected.value = false
  opening = false
  pendingTicket.value = ''
  retriedCount = 0
  clearRetryTimer()
  unregisterLifecycleListeners()
  const previous = socket
  socket = null
  previous?.close()
}

// 同一会话的令牌轮换不会触发，旧实例先失效，再由新身份导航完成后重建。
onSessionChange(disconnectMessageSocket)
