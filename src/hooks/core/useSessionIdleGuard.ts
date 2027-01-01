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
import { getCurrentSessionScope, sessionScope } from '@/utils/sessionScope'
import { broadcastTabEvent, subscribeTabEvents } from '@/utils/sys/tab-sync'

export const DEFAULT_IDLE_THRESHOLD_MS = 30 * 60 * 1000
export const DEFAULT_WARNING_WINDOW_MS = 2 * 60 * 1000
const MAX_TIMEOUT_MS = 2_147_483_647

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
  // 恢复前台时先按真实空闲时间结算，不能让 visibilitychange 自动续期。
  const { idle, lastActive, reset } = useIdle(triggerMs, { listenForVisibilityChange: false })

  const isWarningVisible = ref(false)
  const remainingSeconds = ref(warningSeconds)
  const formattedRemaining = computed(() => formatCountdown(remainingSeconds.value))

  let countdownTimer: ReturnType<typeof setInterval> | null = null
  let warningTimer: ReturnType<typeof setTimeout> | null = null
  let owner = getCurrentSessionScope()
  const establishedAt = () => Math.min(owner.sessionEstablishedAt, Date.now())
  let idleDeadlineAt = (owner.epoch ? establishedAt() : Date.now()) + idleThresholdMs
  let timeoutHandled = false
  const heartbeatMs = Math.max(1, Math.min(15_000, Math.floor(triggerMs / 2)))
  let lastSentAt = -Infinity
  let heartbeatTimer: ReturnType<typeof setTimeout> | undefined
  let pendingActivityAt = 0

  const clearHeartbeat = () => {
    clearTimeout(heartbeatTimer)
    heartbeatTimer = undefined
    lastSentAt = -Infinity
  }

  // 节流时仍补发最后一次操作的原始时间，不用发送时刻延长空闲期限。
  const publishActivity = (at: number) => {
    const family = userStore.sessionFamilyId
    if (!family) return
    pendingActivityAt = at
    const send = () => {
      heartbeatTimer = undefined
      if (!owner.isCurrent() || !isActive.value || userStore.sessionFamilyId !== family) return
      lastSentAt = Date.now()
      broadcastTabEvent('ACTIVITY', { lastActivityAt: pendingActivityAt }, family)
    }
    const delay = lastSentAt + heartbeatMs - Date.now()
    if (delay <= 0) {
      clearTimeout(heartbeatTimer)
      send()
    } else if (!heartbeatTimer) {
      heartbeatTimer = setTimeout(send, delay)
    }
  }

  const clearWarningTimer = (): void => {
    if (warningTimer === null) return
    clearTimeout(warningTimer)
    warningTimer = null
  }

  const stopCountdown = (): void => {
    clearWarningTimer()
    if (countdownTimer !== null) {
      clearInterval(countdownTimer)
      countdownTimer = null
    }
  }

  const resetDeadline = (base = Date.now()): void => {
    stopCountdown()
    idleDeadlineAt = base + idleThresholdMs
    timeoutHandled = false
    reset()
  }

  const hideWarning = (): void => {
    stopCountdown()
    isWarningVisible.value = false
    remainingSeconds.value = warningSeconds
  }

  const handleTimeout = (): void => {
    if (!owner.isCurrent() || !isActive.value || timeoutHandled) return
    timeoutHandled = true
    clearHeartbeat()
    hideWarning()
    if (options.onTimeout) {
      options.onTimeout()
      return
    }
    userStore.logOut()
  }

  const reconcile = (): void => {
    clearWarningTimer()
    if (!owner.isCurrent() || !isActive.value || timeoutHandled) return
    const scope = owner
    const tick = () => {
      if (scope.isCurrent()) reconcile()
    }
    const remaining = idleDeadlineAt - Date.now()
    if (remaining <= 0) {
      handleTimeout()
      return
    }
    if (remaining > warningWindowMs && !isWarningVisible.value) {
      // 时钟回拨或守卫晚于登录挂载时，useIdle 的时间点与实际预警点会不同。
      if (idle.value || remaining < idleThresholdMs) {
        warningTimer = setTimeout(tick, Math.min(remaining - warningWindowMs, MAX_TIMEOUT_MS))
      }
      return
    }
    remainingSeconds.value = Math.ceil(remaining / 1000)
    if (!isWarningVisible.value) {
      isWarningVisible.value = true
      countdownTimer = setInterval(tick, 1000)
    }
  }

  // 首次确认身份可能只更换会话族，不应让旧节流回调吞掉首次有效活动。
  watch(() => userStore.sessionFamilyId, clearHeartbeat, { flush: 'sync' })

  const unsubscribe = subscribeTabEvents((message) => {
    if (
      message.type !== 'ACTIVITY' ||
      message.sessionFamilyId !== userStore.sessionFamilyId ||
      !owner.isCurrent() ||
      !isActive.value ||
      timeoutHandled
    )
      return
    const payload = message.payload
    if (!payload || typeof payload !== 'object' || !('lastActivityAt' in payload)) return
    const at = payload.lastActivityAt
    if (!Number.isFinite(at) || at > Date.now() || at + idleThresholdMs <= idleDeadlineAt) return
    idleDeadlineAt = at + idleThresholdMs
    hideWarning()
    reconcile()
  })

  const continueSession = (): void => {
    if (Date.now() >= idleDeadlineAt) return handleTimeout()
    hideWarning()
    resetDeadline()
    publishActivity(Date.now())
  }

  const logoutNow = (): void => {
    hideWarning()
    userStore.logOut()
  }

  // 直接换号或切租户时 isLogin 可能始终为 true，旧预警必须同步失效。
  watch(
    [() => sessionScope.value.epoch, isActive],
    ([, active]) => {
      const changed = !owner.isCurrent()
      clearHeartbeat()
      owner = getCurrentSessionScope()
      hideWarning()
      if (!active) return
      resetDeadline(changed ? establishedAt() : Date.now())
      reconcile()
    },
    { flush: 'sync' }
  )

  // 正常操作与 useIdle 一起延后期限，预警开始后只能显式续期。
  watch(
    lastActive,
    (at) => {
      if (!owner.isCurrent() || !isActive.value || timeoutHandled || isWarningVisible.value) return
      if (at >= idleDeadlineAt) return handleTimeout()
      if (at + idleThresholdMs <= idleDeadlineAt) return
      idleDeadlineAt = at + idleThresholdMs
      publishActivity(at)
    },
    { flush: 'sync' }
  )

  watch(
    idle,
    (isIdle) => {
      if (isIdle) reconcile()
      else clearWarningTimer()
    },
    { flush: 'sync' }
  )

  const onVisible = (): void => {
    if (document.visibilityState === 'visible') reconcile()
  }

  if (typeof window !== 'undefined') {
    document.addEventListener('visibilitychange', onVisible)
    window.addEventListener('pageshow', onVisible)
    window.addEventListener('focus', onVisible)
  }

  onScopeDispose(() => {
    unsubscribe()
    clearHeartbeat()
    stopCountdown()
    if (typeof window !== 'undefined') {
      document.removeEventListener('visibilitychange', onVisible)
      window.removeEventListener('pageshow', onVisible)
      window.removeEventListener('focus', onVisible)
    }
  })

  if (owner.epoch && isActive.value) reconcile()

  return {
    isActive,
    isWarningVisible,
    remainingSeconds,
    formattedRemaining,
    continueSession,
    logoutNow
  }
}
