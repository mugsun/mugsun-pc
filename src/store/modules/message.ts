import { defineStore } from 'pinia'
import { onScopeDispose, ref } from 'vue'
import { sessionEpoch } from '@/utils/sessionEpoch'
import { fetchMsgRecent, fetchMsgUnreadCount } from '@/api/message'
import http from '@/utils/http'
import { useUserStore } from './user'

/** 角标、推送、已读操作和轮询共用同一刷新入口。 */
export const useMessageStore = defineStore('messageStore', () => {
  const unreadCount = ref(0)
  const unreadLoading = ref(false)
  const unreadError = ref(false)
  const unreadStale = ref(true)
  const lastUpdatedAt = ref<number | null>(null)
  interface RecentMessage {
    id?: string | number
    messageId: string | number
    isRead: number
    title?: string
  }
  const recentMessages = ref<RecentMessage[]>([])
  const recentError = ref(false)
  let recentRequested = false
  let recentSeq = 0
  let unreadSeq = 0

  // 下拉层直接调用最近八条 API。首次打开后始终返回同一个响应式数组，
  // 让仍打开的弹层同步收到推送和已读后的刷新，不为从未打开的列表轮询。
  const unbindRecent = http.bindGet?.('/api/system/message/recent', async (load, params) => {
    if ((params as { limit?: number })?.limit !== 8) return load()
    recentRequested = true
    const seq = ++recentSeq
    const epoch = sessionEpoch
    const list = recentMessages.value
    const sameSession = () => epoch === sessionEpoch && list === recentMessages.value
    try {
      const rows = await load()
      if (sameSession() && seq === recentSeq) {
        recentError.value = !Array.isArray(rows)
        if (Array.isArray(rows)) list.splice(0, list.length, ...rows)
      }
    } catch {
      if (sameSession() && seq === recentSeq) recentError.value = true
    }
    // 同会话的并发请求共享列表。reset 后只能交还已清空的旧引用。
    if (list !== recentMessages.value) return list
    return epoch === sessionEpoch ? list : []
  })
  // 已读或推送可能在上一条查询途中到达，不能复用事件发生之前的 GET。
  const unbindCount = http.bindGet?.('/api/system/message/unread-count', (load) => load())

  const reset = () => {
    unreadSeq++
    recentSeq++
    unreadCount.value = 0
    unreadLoading.value = false
    unreadError.value = false
    unreadStale.value = true
    lastUpdatedAt.value = null
    recentRequested = false
    recentMessages.value.length = 0
    recentMessages.value = []
    recentError.value = false
  }

  onScopeDispose(() => {
    unbindRecent?.()
    unbindCount?.()
    reset()
  })

  const refreshUnread = async () => {
    const userStore = useUserStore()
    if (!userStore.accessToken || userStore.getUserInfo?.needChangePassword) {
      reset()
      return
    }
    const epoch = sessionEpoch
    const seq = ++unreadSeq
    const isCurrent = () => epoch === sessionEpoch && seq === unreadSeq
    unreadLoading.value = true
    unreadStale.value = true
    // 打开弹层时调用方也会立即读取列表，合并同一轮事件内的重复读取。
    const previous = recentSeq
    const recent =
      recentRequested &&
      Promise.resolve().then(() => {
        if (isCurrent() && previous === recentSeq) return fetchMsgRecent(8)
      })
    try {
      const count = await fetchMsgUnreadCount()
      if (!isCurrent()) return
      if (!Number.isSafeInteger(count) || count < 0) {
        unreadError.value = true
        return
      }
      unreadCount.value = count
      lastUpdatedAt.value = Date.now()
      unreadStale.value = false
      unreadError.value = false
    } catch {
      if (isCurrent()) unreadError.value = true
    } finally {
      if (isCurrent()) unreadLoading.value = false
      await recent
    }
  }

  return {
    unreadCount,
    unreadLoading,
    unreadError,
    unreadStale,
    lastUpdatedAt,
    recentMessages,
    recentError,
    refreshUnread,
    reset
  }
})
