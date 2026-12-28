/**
 * 会话空闲超时倒计时续期守卫
 *
 * 基于 @vueuse/core useIdle：仅在已登录且非锁屏态生效；达到预警点后弹出
 * 倒计时对话框，用户可「继续工作」续期保住表单或「立即退出」；归零后触发退出/锁定。
 *
 * @module hooks/core/useSessionIdleGuard
 */
import { computed, onScopeDispose, ref, watch } from 'vue'
import { useIdle } from '@vueuse/core'
import { useUserStore } from '@/store/modules/user'

export const DEFAULT_IDLE_THRESHOLD_MS = 30 * 60 * 1000
export const DEFAULT_WARNING_WINDOW_MS = 2 * 60 * 1000

export interface SessionIdleGuardOptions {
  /** 空闲总超时时长（毫秒），默认 30 分钟 */
  idleThresholdMs?: number
  /** 到期前预警倒计时窗口（毫秒），默认 2 分钟 */
  warningWindowMs?: number
  /** 倒计时归零回调，默认执行 userStore.logOut() */
  onTimeout?: () => void
}

/** 格式化秒数为 mm:ss */
export function formatCountdown(seconds: number): string {
  const safe = Math.max(0, Math.floor(seconds))
  const mm = String(Math.floor(safe / 60)).padStart(2, '0')
  const ss = String(safe % 60).padStart(2, '0')
  return `${mm}:${ss}`
}

export function useSessionIdleGuard(options: SessionIdleGuardOptions = {}) {
  const userStore = useUserStore()
  const idleThresholdMs = options.idleThresholdMs ?? DEFAULT_IDLE_THRESHOLD_MS
  const warningWindowMs = Math.min(
    options.warningWindowMs ?? DEFAULT_WARNING_WINDOW_MS,
    idleThresholdMs
  )
  const warningSeconds = Math.max(1, Math.ceil(warningWindowMs / 1000))
  const triggerMs = Math.max(0, idleThresholdMs - warningWindowMs)

  const isActive = computed(() => userStore.isLogin && !userStore.isLock)
  const { idle, reset } = useIdle(triggerMs)

  const isWarningVisible = ref(false)
  const remainingSeconds = ref(warningSeconds)
  const formattedRemaining = computed(() => formatCountdown(remainingSeconds.value))

  let countdownTimer: ReturnType<typeof setInterval> | null = null

  const stopCountdown = (): void => {
    if (countdownTimer !== null) {
      clearInterval(countdownTimer)
      countdownTimer = null
    }
  }

  const hideWarning = (): void => {
    stopCountdown()
    isWarningVisible.value = false
    remainingSeconds.value = warningSeconds
  }

  const handleTimeout = (): void => {
    hideWarning()
    if (options.onTimeout) {
      options.onTimeout()
      return
    }
    userStore.logOut()
  }

  const startWarning = (): void => {
    if (isWarningVisible.value || !isActive.value) return
    isWarningVisible.value = true
    remainingSeconds.value = warningSeconds
    stopCountdown()
    countdownTimer = setInterval(() => {
      if (!isActive.value) {
        hideWarning()
        return
      }
      remainingSeconds.value -= 1
      if (remainingSeconds.value <= 0) {
        handleTimeout()
      }
    }, 1000)
  }

  const continueSession = (): void => {
    hideWarning()
    reset()
  }

  const logoutNow = (): void => {
    hideWarning()
    userStore.logOut()
  }

  watch(isActive, (active) => {
    if (!active) {
      hideWarning()
    } else {
      reset()
    }
  })

  watch(idle, (isIdle) => {
    if (isIdle && isActive.value) {
      startWarning()
    }
  })

  onScopeDispose(() => {
    stopCountdown()
  })

  return {
    isActive,
    isWarningVisible,
    remainingSeconds,
    formattedRemaining,
    continueSession,
    logoutNow
  }
}
