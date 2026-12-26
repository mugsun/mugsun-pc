import { defineStore } from 'pinia'
import { ref } from 'vue'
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
    try {
      unreadCount.value = (await fetchMsgUnreadCount()) || 0
    } catch {
      unreadCount.value = 0
    }
  }

  const reset = () => {
    unreadCount.value = 0
  }

  return { unreadCount, refreshUnread, reset }
})
