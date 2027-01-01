import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { effectScope, ref } from 'vue'
import { useIdle } from '@vueuse/core'
import { broadcastTabEvent, subscribeTabEvents } from '@/utils/sys/tab-sync'
import { useSessionIdleGuard } from '@/hooks/core/useSessionIdleGuard'
import { bindSessionTenant, transitionSessionScope } from '@/utils/sessionScope'

vi.mock('@vueuse/core', async (original) => {
  const actual = await original<typeof import('@vueuse/core')>()
  return { ...actual, useIdle: vi.fn(actual.useIdle) }
})
vi.mock('@/utils/sys/tab-sync', () => ({
  broadcastTabEvent: vi.fn(),
  subscribeTabEvents: vi.fn(() => vi.fn())
}))
vi.mock('@/store/modules/user', () => ({
  useUserStore: () => ({ sessionFamilyId: 's1', isLogin: true, isLock: false, logOut: vi.fn() })
}))

describe('useSessionIdleGuard 空闲期限', () => {
  let scope: ReturnType<typeof effectScope>
  const onTimeout = vi.fn()
  const start = () =>
    scope.run(() =>
      useSessionIdleGuard({ idleThresholdMs: 5000, warningWindowMs: 2000, onTimeout })
    )!

  beforeEach(() => {
    vi.useFakeTimers()
    vi.setSystemTime(100_000)
    vi.spyOn(document, 'visibilityState', 'get').mockReturnValue('visible')
    scope = effectScope()
    onTimeout.mockClear()
  })

  afterEach(() => {
    scope.stop()
    vi.mocked(broadcastTabEvent).mockReset()
    vi.restoreAllMocks()
    vi.useRealTimers()
  })

  it('前台活动节流通知后台页，两个标签页都在最后活动之后才超时', async () => {
    const lastActive = ref(Date.now())
    vi.mocked(useIdle).mockReturnValueOnce({
      lastActive,
      idle: ref(false),
      reset: vi.fn()
    })
    const foreground = start()
    const background = start()
    const receive = vi.mocked(subscribeTabEvents).mock.lastCall![0]
    let seq = 0
    vi.mocked(broadcastTabEvent).mockImplementation((type, payload, sessionFamilyId) => {
      receive({
        type,
        payload,
        sessionFamilyId: sessionFamilyId!,
        seq: ++seq,
        senderId: 'u-a',
        timestamp: Date.now()
      })
    })
    await vi.advanceTimersByTimeAsync(1000)
    lastActive.value = Date.now()
    await vi.advanceTimersByTimeAsync(200)
    lastActive.value = Date.now()
    expect(broadcastTabEvent).toHaveBeenCalledTimes(1)
    await vi.advanceTimersByTimeAsync(1300)
    expect(broadcastTabEvent).toHaveBeenLastCalledWith('ACTIVITY', { lastActivityAt: 101200 }, 's1')
    for (let i = 0; i < 4; i++) {
      await vi.advanceTimersByTimeAsync(2000)
      lastActive.value = Date.now()
      expect(background.isWarningVisible.value).toBe(false)
      expect(foreground.isWarningVisible.value).toBe(false)
      expect(onTimeout).not.toHaveBeenCalled()
    }
    await vi.advanceTimersByTimeAsync(3000)
    expect(background.isWarningVisible.value).toBe(true)
    receive({
      type: 'ACTIVITY',
      sessionFamilyId: 'v1',
      senderId: 'u-b',
      seq: 1,
      timestamp: Date.now(),
      payload: { lastActivityAt: Date.now() }
    })
    expect(background.isWarningVisible.value).toBe(true)
    await vi.advanceTimersByTimeAsync(2000)
    expect(onTimeout).toHaveBeenCalledOnce()
    window.dispatchEvent(new Event('focus'))
    expect(onTimeout).toHaveBeenCalledTimes(2)
    scope.stop()
    expect(vi.getTimerCount()).toBe(0)
  })

  it.each([1000, 2_147_483_647 + 5000])(
    '预警前时钟回拨 %i 毫秒后无需前台事件仍会到期',
    async (rollback) => {
      const guard = start()
      vi.setSystemTime(100_000 - rollback)
      await vi.advanceTimersByTimeAsync(3000)
      expect(guard.isWarningVisible.value).toBe(false)
      await vi.advanceTimersByTimeAsync(rollback - 1)
      expect(guard.isWarningVisible.value).toBe(false)
      await vi.advanceTimersByTimeAsync(1)
      expect(guard.isWarningVisible.value).toBe(true)
      expect(guard.remainingSeconds.value).toBe(2)
      await vi.advanceTimersByTimeAsync(1000)
      expect(guard.remainingSeconds.value).toBe(1)
      expect(onTimeout).not.toHaveBeenCalled()
      await vi.advanceTimersByTimeAsync(3000)
      expect(onTimeout).toHaveBeenCalledOnce()
      expect(guard.isWarningVisible.value).toBe(false)
    }
  )

  it('回拨后提前进入预警窗口只保留倒计时，到期不残留定时器', async () => {
    const baseline = vi.getTimerCount()
    const guard = start()
    vi.setSystemTime(95_000)
    await vi.advanceTimersByTimeAsync(3000)
    window.dispatchEvent(new Event('focus'))
    expect(vi.getTimerCount()).toBe(baseline + 1)
    vi.setSystemTime(104_000)
    window.dispatchEvent(new Event('focus'))
    expect(guard.remainingSeconds.value).toBe(1)
    expect(vi.getTimerCount()).toBe(baseline + 1)
    await vi.advanceTimersByTimeAsync(1000)
    expect(onTimeout).toHaveBeenCalledOnce()
    expect(vi.getTimerCount()).toBe(baseline)
  })

  it('回拨后的预警调度在作用域销毁时取消', async () => {
    const baseline = vi.getTimerCount()
    start()
    vi.setSystemTime(95_000)
    await vi.advanceTimersByTimeAsync(3000)
    scope.stop()
    expect(vi.getTimerCount()).toBe(baseline)
    await vi.advanceTimersByTimeAsync(10_000)
    expect(onTimeout).not.toHaveBeenCalled()
  })

  it('首次补全租户不延后已经开始倒计时的期限', async () => {
    const login = transitionSessionScope({ reason: 'login' })
    const guard = start()
    await vi.advanceTimersByTimeAsync(4000)
    expect(guard.remainingSeconds.value).toBe(1)
    expect(bindSessionTenant(login.epoch, 't-1')).toBe('ok')
    expect(guard.isWarningVisible.value).toBe(true)
    await vi.advanceTimersByTimeAsync(1000)
    expect(onTimeout).toHaveBeenCalledOnce()
  })

  it('守卫延迟挂载时沿用会话建立时间，到期不会额外续期', async () => {
    transitionSessionScope({ reason: 'login', establishedAt: 98_000 })
    const guard = start()
    await vi.advanceTimersByTimeAsync(1000)
    expect(guard.isWarningVisible.value).toBe(true)
    await vi.advanceTimersByTimeAsync(2000)
    expect(onTimeout).toHaveBeenCalledOnce()
  })

  it('保持登录状态切换租户，同步关闭旧预警并从新会话重新计时', async () => {
    transitionSessionScope({ reason: 'login', tenantId: 't-1' })
    const guard = start()
    await vi.advanceTimersByTimeAsync(4000)
    expect(guard.isWarningVisible.value).toBe(true)
    transitionSessionScope({ reason: 'tenant-switch', tenantId: 't-2' })
    expect(guard.isWarningVisible.value).toBe(false)
    await vi.advanceTimersByTimeAsync(2999)
    expect(guard.isWarningVisible.value).toBe(false)
    expect(onTimeout).not.toHaveBeenCalled()
    await vi.advanceTimersByTimeAsync(1)
    expect(guard.isWarningVisible.value).toBe(true)
    await vi.advanceTimersByTimeAsync(2000)
    expect(onTimeout).toHaveBeenCalledOnce()
    scope.stop()
    transitionSessionScope({ reason: 'logout' })
    await vi.advanceTimersByTimeAsync(5000)
    expect(onTimeout).toHaveBeenCalledOnce()
  })

  it('正常活动延后期限，预警期间的普通活动不会替代显式续期', async () => {
    const guard = start()
    await vi.advanceTimersByTimeAsync(2000)
    window.dispatchEvent(new MouseEvent('mousemove'))
    await vi.advanceTimersByTimeAsync(2999)
    expect(guard.isWarningVisible.value).toBe(false)
    await vi.advanceTimersByTimeAsync(1)
    expect(guard.isWarningVisible.value).toBe(true)
    expect(guard.remainingSeconds.value).toBe(2)
    window.dispatchEvent(new MouseEvent('mousemove'))
    await vi.advanceTimersByTimeAsync(1000)
    expect(guard.remainingSeconds.value).toBe(1)
    guard.continueSession()
    await vi.advanceTimersByTimeAsync(3000)
    expect(guard.remainingSeconds.value).toBe(2)
    expect(onTimeout).not.toHaveBeenCalled()
    await vi.advanceTimersByTimeAsync(2000)
    expect(onTimeout).toHaveBeenCalledOnce()
  })

  it.each(['visibilitychange', 'pageshow', 'focus'])(
    '%s 恢复被挂起的计时器，只到期一次',
    (event) => {
      const guard = start()
      vi.setSystemTime(106_000)
      const target = event === 'visibilitychange' ? document : window
      target.dispatchEvent(new Event(event))
      expect(onTimeout).toHaveBeenCalledOnce()
      window.dispatchEvent(new Event('focus'))
      expect(onTimeout).toHaveBeenCalledOnce()
      expect(guard.isWarningVisible.value).toBe(false)
    }
  )

  it('预警时前台恢复按墙钟更新剩余秒数，到期后不能继续续期', async () => {
    const guard = start()
    await vi.advanceTimersByTimeAsync(3000)
    expect(guard.isWarningVisible.value).toBe(true)
    vi.setSystemTime(104_500)
    window.dispatchEvent(new Event('focus'))
    expect(guard.remainingSeconds.value).toBe(1)
    vi.setSystemTime(105_000)
    guard.continueSession()
    expect(onTimeout).toHaveBeenCalledOnce()
    expect(guard.isWarningVisible.value).toBe(false)
  })
})
