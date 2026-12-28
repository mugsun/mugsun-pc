/**
 * 浏览器网络在线/离线状态监听 Hook
 *
 * 监听 window online / offline 事件：离线时持续展示柔和琥珀色警示条，
 * 恢复在线后切换为绿色提示并在 2.5s 后自动收起。
 *
 * @module hooks/core/useNetworkStatus
 */
import { computed, onScopeDispose, ref } from 'vue'

export type NetworkBannerState = 'hidden' | 'offline' | 'recovered'

export const DEFAULT_RECOVERED_HIDE_MS = 2500

export function useNetworkStatus(recoveredHideMs: number = DEFAULT_RECOVERED_HIDE_MS) {
  const initialOnline = typeof navigator === 'undefined' ? true : navigator.onLine
  const isOnline = ref(initialOnline)
  const bannerState = ref<NetworkBannerState>(initialOnline ? 'hidden' : 'offline')
  const isOffline = computed(() => !isOnline.value)

  let hideTimer: ReturnType<typeof setTimeout> | null = null

  const clearHideTimer = (): void => {
    if (hideTimer !== null) {
      clearTimeout(hideTimer)
      hideTimer = null
    }
  }

  const onOffline = (): void => {
    clearHideTimer()
    isOnline.value = false
    bannerState.value = 'offline'
  }

  const onOnline = (): void => {
    const wasOffline = !isOnline.value || bannerState.value === 'offline'
    isOnline.value = true
    if (!wasOffline) return
    bannerState.value = 'recovered'
    clearHideTimer()
    hideTimer = setTimeout(() => {
      bannerState.value = 'hidden'
      hideTimer = null
    }, recoveredHideMs)
  }

  if (typeof window !== 'undefined') {
    window.addEventListener('offline', onOffline)
    window.addEventListener('online', onOnline)
  }

  onScopeDispose(() => {
    clearHideTimer()
    if (typeof window !== 'undefined') {
      window.removeEventListener('offline', onOffline)
      window.removeEventListener('online', onOnline)
    }
  })

  return {
    isOnline,
    isOffline,
    bannerState
  }
}
