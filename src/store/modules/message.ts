import { defineStore } from 'pinia'
import { ref } from 'vue'
import { sessionEpoch } from '@/utils/sessionEpoch'
import { fetchMsgUnreadCount } from '@/api/message'
import { useUserStore } from './user'

/**
 * 站内信未读数：顶栏角标数据源。发送/标已读后调 refreshUnread 同步。
 */
export const useMessageStore = defineStore('messageStore', () => {
  const unreadCount = ref(0)

  const refreshUnread = async () => {
    const userStore = useUserStore()
    if (!userStore.accessToken || userStore.getUserInfo?.needChangePassword) {
      unreadCount.value = 0
      return
    }
    const epoch = sessionEpoch
    try {
      const count = await fetchMsgUnreadCount()
      if (epoch === sessionEpoch) unreadCount.value = count || 0
    } catch {
      if (epoch === sessionEpoch) unreadCount.value = 0
    }
  }

  const reset = () => {
    unreadCount.value = 0
  }

  return { unreadCount, refreshUnread, reset }
})
