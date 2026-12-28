/**
 * 多标签页状态同步工具
 *
 * 优先使用 BroadcastChannel('mugsun-pc-sync')，不支持时自动降级到
 * localStorage 的 storage 事件；每条消息携带随机 senderId 以过滤自身回环。
 *
 * @module utils/sys/tab-sync
 */

import { newTraceId } from '@/utils/http/traceId'

export const TAB_SYNC_CHANNEL_NAME = 'mugsun-pc-sync'
const TAB_SYNC_STORAGE_KEY = 'mugsun-pc-sync-event'

export type TabSyncEventType = 'LOGOUT' | 'TENANT_CHANGED' | 'LANGUAGE_CHANGED'

export interface TabSyncPayloadMap {
  LOGOUT: { reason?: string }
  TENANT_CHANGED: { tenantId?: string | null; tenantName?: string | null }
  LANGUAGE_CHANGED: { language: string }
}

export interface TabSyncMessage<T extends TabSyncEventType = TabSyncEventType> {
  type: T
  payload?: TabSyncPayloadMap[T]
  senderId: string
  timestamp: number
}

export type TabSyncHandler = (message: TabSyncMessage) => void

const VALID_EVENT_TYPES: ReadonlySet<string> = new Set<TabSyncEventType>([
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
    typeof record.timestamp === 'number'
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
  broadcast<T extends TabSyncEventType>(type: T, payload?: TabSyncPayloadMap[T]): void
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
  const storageKey = options.storageKey ?? TAB_SYNC_STORAGE_KEY
  const senderId = options.senderId ?? generateSenderId()

  const resolvedBroadcastCtor =
    options.broadcastChannelCtor !== undefined
      ? options.broadcastChannelCtor
      : typeof globalThis.BroadcastChannel === 'function'
        ? (globalThis.BroadcastChannel as unknown as new (name: string) => BroadcastChannelLike)
        : null

  const resolvedStorage =
    options.storage !== undefined
      ? options.storage
      : typeof globalThis.localStorage !== 'undefined'
        ? globalThis.localStorage
        : null

  const resolvedWindow =
    options.eventTarget !== undefined
      ? options.eventTarget
      : typeof globalThis.window !== 'undefined'
        ? globalThis.window
        : null

  let channel: BroadcastChannelLike | null = null
  const handlers = new Set<TabSyncHandler>()
  let listening = false

  const transport: 'broadcast' | 'storage' | 'none' = resolvedBroadcastCtor
    ? 'broadcast'
    : resolvedStorage && resolvedWindow
      ? 'storage'
      : 'none'

  const ensureChannel = (): BroadcastChannelLike | null => {
    if (!resolvedBroadcastCtor) return null
    if (!channel) {
      try {
        channel = new resolvedBroadcastCtor(channelName)
      } catch {
        channel = null
      }
    }
    return channel
  }

  const dispatch = (raw: unknown): void => {
    if (!isTabSyncMessage(raw)) return
    if (raw.senderId === senderId) return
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
    } else if (transport === 'storage' && resolvedWindow) {
      resolvedWindow.addEventListener('storage', onStorageEvent)
      listening = true
    }
  }

  const detach = (): void => {
    if (!listening) return
    if (transport === 'broadcast' && channel) {
      channel.removeEventListener('message', onBroadcastMessage)
    } else if (transport === 'storage' && resolvedWindow) {
      resolvedWindow.removeEventListener('storage', onStorageEvent)
    }
    listening = false
  }

  const broadcast = <T extends TabSyncEventType>(type: T, payload?: TabSyncPayloadMap[T]): void => {
    const message: TabSyncMessage<T> = {
      type,
      payload,
      senderId,
      timestamp: Date.now()
    }
    if (transport === 'broadcast') {
      const ch = ensureChannel()
      if (ch) {
        try {
          ch.postMessage(message)
          return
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
    transport,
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
  payload?: TabSyncPayloadMap[T]
): void {
  getDefaultClient().broadcast(type, payload)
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
