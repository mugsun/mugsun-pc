/**
 * 多标签页状态同步工具
 *
 * BroadcastChannel 和 storage 同时收发，兼容仅支持其中一种的标签页。
 * 通过 senderId 过滤自身回环，按会话族和发送方的序号去重。
 *
 * @module utils/sys/tab-sync
 */

import { newTraceId } from '@/utils/http/traceId'
import { getCurrentSessionScope } from '@/utils/sessionScope'

export const TAB_SYNC_CHANNEL_NAME = 'mugsun-pc-sync'
const TAB_SYNC_STORAGE_KEY = 'mugsun-pc-sync-event'

export type TabSyncEventType =
  'LOGIN' | 'LOGOUT' | 'TENANT_CHANGED' | 'LANGUAGE_CHANGED' | 'ACTIVITY'

export interface TabSyncPayloadMap {
  ACTIVITY: { lastActivityAt: number }
  LOGIN: { tenantId: string | null; provisional?: true }
  LOGOUT: { reason?: string; tenantId?: string | null }
  TENANT_CHANGED: { tenantId?: string | null; tenantName?: string | null }
  LANGUAGE_CHANGED: { language: string }
}

export interface TabSyncMessage<T extends TabSyncEventType = TabSyncEventType> {
  type: T
  payload?: TabSyncPayloadMap[T]
  senderId: string
  /** 旧版传输事件没有这两个字段，不能用于会话操作。 */
  sessionFamilyId?: string
  seq?: number
  timestamp: number
  /** 仅在同一 senderId 内可比较。旧版消息可能没有代次。 */
  epoch?: number
  messageId?: string
}

export type TabSyncHandler = (message: TabSyncMessage) => void

const VALID_EVENT_TYPES: ReadonlySet<string> = new Set<TabSyncEventType>([
  'ACTIVITY',
  'LOGIN',
  'LOGOUT',
  'TENANT_CHANGED',
  'LANGUAGE_CHANGED'
])

function generateSenderId(): string {
  return `tab-${newTraceId()}`
}

function isTabSyncMessage(value: unknown): value is TabSyncMessage {
  if (!value || typeof value !== 'object') return false
  const record = value as Record<string, unknown>
  return (
    typeof record.type === 'string' &&
    VALID_EVENT_TYPES.has(record.type) &&
    typeof record.senderId === 'string' &&
    record.senderId.length > 0 &&
    ((record.sessionFamilyId === undefined &&
      record.seq === undefined &&
      record.type !== 'ACTIVITY') ||
      (typeof record.sessionFamilyId === 'string' &&
        record.sessionFamilyId.length > 0 &&
        typeof record.seq === 'number' &&
        Number.isSafeInteger(record.seq) &&
        record.seq > 0)) &&
    Number.isFinite(record.timestamp) &&
    (record.epoch === undefined ||
      (typeof record.epoch === 'number' && Number.isSafeInteger(record.epoch) && record.epoch >= 0))
  )
}

interface BroadcastChannelLike {
  postMessage(message: unknown): void
  addEventListener(type: 'message', listener: (event: MessageEvent<unknown>) => void): void
  removeEventListener(type: 'message', listener: (event: MessageEvent<unknown>) => void): void
  close(): void
}

export interface TabSyncClient {
  readonly senderId: string
  readonly transport: 'broadcast' | 'storage' | 'none'
  broadcast<T extends TabSyncEventType>(
    type: T,
    payload?: TabSyncPayloadMap[T],
    sessionFamilyId?: string
  ): void
  subscribe(handler: TabSyncHandler): () => void
  dispose(): void
}

export interface TabSyncClientOptions {
  channelName?: string
  storageKey?: string
  senderId?: string
  broadcastChannelCtor?: (new (name: string) => BroadcastChannelLike) | null
  storage?: Storage | null
  eventTarget?: Pick<Window, 'addEventListener' | 'removeEventListener'> | null
}

/** 创建独立的多标签页同步实例（便于单元测试注入 transport 与 senderId） */
export function createTabSyncClient(options: TabSyncClientOptions = {}): TabSyncClient {
  const channelName = options.channelName ?? TAB_SYNC_CHANNEL_NAME
  const storageKey =
    options.storageKey ?? (options.channelName ? `${channelName}-event` : TAB_SYNC_STORAGE_KEY)
  const senderId = options.senderId ?? generateSenderId()
  let sequence = 0

  const resolvedBroadcastCtor =
    options.broadcastChannelCtor !== undefined
      ? options.broadcastChannelCtor
      : typeof globalThis.BroadcastChannel === 'function'
        ? (globalThis.BroadcastChannel as unknown as new (name: string) => BroadcastChannelLike)
        : null

  const resolvedStorage = (() => {
    if (options.storage !== undefined) return options.storage
    try {
      return globalThis.localStorage ?? null
    } catch {
      return null
    }
  })()

  const resolvedWindow =
    options.eventTarget !== undefined
      ? options.eventTarget
      : typeof globalThis.window !== 'undefined'
        ? globalThis.window
        : null

  let channel: BroadcastChannelLike | null = null
  const handlers = new Set<TabSyncHandler>()
  const watermarks = new Map<string, { seq: number; epoch: number }>()
  const legacyIds = new Set<string>()
  let listening = false

  const fallback = resolvedStorage && resolvedWindow ? 'storage' : 'none'
  let transport: TabSyncClient['transport'] = resolvedBroadcastCtor ? 'broadcast' : fallback

  const ensureChannel = (): BroadcastChannelLike | null => {
    if (!resolvedBroadcastCtor) return null
    if (!channel) {
      try {
        channel = new resolvedBroadcastCtor(channelName)
      } catch {
        transport = fallback
      }
    }
    return channel
  }

  const dispatch = (raw: unknown): void => {
    if (!isTabSyncMessage(raw)) return
    if (raw.senderId === senderId) return
    if (raw.seq !== undefined) {
      // 临时登录只做双通道去重，确认身份后的 LOGIN 才能覆盖同发送方的旧退出。
      const provisional =
        raw.type === 'LOGIN' && (raw.payload as TabSyncPayloadMap['LOGIN'])?.provisional
      const stream =
        raw.type === 'ACTIVITY' || raw.type === 'LANGUAGE_CHANGED'
          ? raw.type
          : provisional
            ? 'provisional'
            : 'auth'
      const key = JSON.stringify([raw.sessionFamilyId, raw.senderId, stream])
      const previous = watermarks.get(key)
      const epoch = raw.epoch ?? 0
      if (previous && (raw.seq <= previous.seq || epoch < previous.epoch)) return
      watermarks.set(key, { seq: raw.seq, epoch })
      if (watermarks.size > 256) watermarks.delete(watermarks.keys().next().value!)
    } else if (typeof raw.messageId === 'string') {
      // 兼容旧客户端的双通道去重，不写入当前会话的序号水位。
      const key = JSON.stringify([raw.senderId, raw.messageId])
      if (legacyIds.has(key)) return
      legacyIds.add(key)
      if (legacyIds.size > 256) legacyIds.delete(legacyIds.values().next().value!)
    }
    handlers.forEach((handler) => {
      try {
        handler(raw)
      } catch {
        /* 单个订阅方异常不影响其他订阅方 */
      }
    })
  }

  const onBroadcastMessage = (event: MessageEvent<unknown>): void => {
    dispatch(event.data)
  }

  const onStorageEvent = (event: StorageEvent): void => {
    if (event.key !== storageKey || !event.newValue) return
    try {
      dispatch(JSON.parse(event.newValue))
    } catch {
      /* 忽略非法 JSON */
    }
  }

  const attach = (): void => {
    if (listening) return
    if (transport === 'broadcast') {
      const ch = ensureChannel()
      if (ch) {
        ch.addEventListener('message', onBroadcastMessage)
        listening = true
      }
    }
    if (resolvedStorage && resolvedWindow) {
      resolvedWindow.addEventListener('storage', onStorageEvent)
      listening = true
    }
  }

  const detach = (): void => {
    if (!listening) return
    if (transport === 'broadcast' && channel) {
      channel.removeEventListener('message', onBroadcastMessage)
    }
    if (resolvedStorage && resolvedWindow) {
      resolvedWindow.removeEventListener('storage', onStorageEvent)
    }
    listening = false
  }

  const broadcast = <T extends TabSyncEventType>(
    type: T,
    payload?: TabSyncPayloadMap[T],
    sessionFamilyId = senderId
  ): void => {
    const message: TabSyncMessage<T> = {
      type,
      payload,
      senderId,
      sessionFamilyId,
      seq: ++sequence,
      epoch: getCurrentSessionScope().epoch,
      timestamp: Date.now(),
      messageId: newTraceId()
    }
    if (transport === 'broadcast') {
      const ch = ensureChannel()
      if (ch) {
        try {
          ch.postMessage(message)
        } catch {
          /* 广播通道异常时降级尝试 storage */
        }
      }
    }
    if (resolvedStorage) {
      try {
        resolvedStorage.setItem(storageKey, JSON.stringify(message))
        resolvedStorage.removeItem(storageKey)
      } catch {
        /* 隐私模式配额受限时静默忽略 */
      }
    }
  }

  const subscribe = (handler: TabSyncHandler): (() => void) => {
    handlers.add(handler)
    attach()
    return () => {
      handlers.delete(handler)
      if (handlers.size === 0) {
        detach()
      }
    }
  }

  const dispose = (): void => {
    handlers.clear()
    watermarks.clear()
    legacyIds.clear()
    detach()
    if (channel) {
      try {
        channel.close()
      } catch {
        /* 忽略重复关闭异常 */
      }
      channel = null
    }
  }

  return {
    senderId,
    get transport() {
      return transport
    },
    broadcast,
    subscribe,
    dispose
  }
}

let defaultClient: TabSyncClient | null = null

function getDefaultClient(): TabSyncClient {
  if (!defaultClient) {
    defaultClient = createTabSyncClient()
  }
  return defaultClient
}

/** 获取当前标签页随机 senderId */
export function getTabSyncSenderId(): string {
  return getDefaultClient().senderId
}

/** 向其他标签页广播同步事件 */
export function broadcastTabEvent<T extends TabSyncEventType>(
  type: T,
  payload?: TabSyncPayloadMap[T],
  sessionFamilyId?: string
): void {
  getDefaultClient().broadcast(type, payload, sessionFamilyId)
}

/** 订阅来自其他标签页的同步事件，返回取消订阅函数 */
export function subscribeTabEvents(handler: TabSyncHandler): () => void {
  return getDefaultClient().subscribe(handler)
}

/** 释放默认同步通道资源（供测试清理或应用卸载使用） */
export function disposeTabSync(): void {
  if (defaultClient) {
    defaultClient.dispose()
    defaultClient = null
  }
}
