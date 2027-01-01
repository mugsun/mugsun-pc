import { describe, expect, it, vi } from 'vitest'
import { watch } from 'vue'
import { advanceSessionEpoch, onSessionChange, sessionEpoch } from '@/utils/sessionEpoch'
import {
  advanceSessionEpoch as advanceScopeEpoch,
  bindSessionTenant,
  getCurrentSessionScope,
  getSessionScope,
  isSessionTransitioning,
  scopeKey,
  sessionScope,
  sessionScopeKey,
  transitionSessionScope
} from '@/utils/sessionScope'

describe('SessionScope', () => {
  it('初始匿名快照只读，同一代保持引用和键稳定', () => {
    const initial = getCurrentSessionScope()
    expect(initial.epoch).toBe(0)
    expect(initial.tenantId).toBeNull()
    expect(initial.sessionEstablishedAt).toBeGreaterThan(0)
    expect(initial.signal.aborted).toBe(false)
    expect(initial.isCurrent()).toBe(true)
    expect(Object.isFrozen(initial)).toBe(true)
    expect(getCurrentSessionScope()).toBe(initial)
    expect(sessionScopeKey.value).toBe(initial.key)
  })

  it('首次绑定只发布新快照，同一代保留信号、清理、建立时间和旧快照的有效性', () => {
    const initial = transitionSessionScope({ reason: 'login', establishedAt: 10 })
    const dispose = vi.fn()
    const listener = vi.fn()
    const off = onSessionChange(listener)
    initial.registerDisposer(dispose)
    try {
      expect(getSessionScope).toBe(getCurrentSessionScope)
      expect(advanceSessionEpoch).toBe(advanceScopeEpoch)
      expect(scopeKey).toBe(sessionScopeKey)
      expect(bindSessionTenant(initial.epoch, '  ')).toBe('ok')
      expect(getSessionScope()).toBe(initial)
      expect(bindSessionTenant(initial.epoch, ' t-1 ')).toBe('ok')
      const bound = sessionScope.value
      expect(bound).toBe(getSessionScope())
      expect(bound).not.toBe(initial)
      expect(Object.isFrozen(bound)).toBe(true)
      expect(initial.tenantId).toBeNull()
      expect(bound.tenantId).toBe('t-1')
      expect(scopeKey.value).toBe(bound.key)
      expect(bound.key).not.toBe(initial.key)
      expect(bound.epoch).toBe(initial.epoch)
      expect(bound.sessionEstablishedAt).toBe(10)
      expect(bound.signal).toBe(initial.signal)
      expect(initial.isCurrent()).toBe(true)
      expect(bindSessionTenant(initial.epoch, 't-1')).toBe('ok')
      expect(bindSessionTenant(initial.epoch, 't-2')).toBe('conflict')
      expect(bindSessionTenant(initial.epoch, null)).toBe('conflict')
      expect(getSessionScope()).toBe(bound)
      expect(dispose).not.toHaveBeenCalled()
      expect(listener).not.toHaveBeenCalled()
      const next = transitionSessionScope({ reason: 'logout' })
      expect(dispose).toHaveBeenCalledOnce()
      expect(listener).toHaveBeenCalledOnce()
      expect(initial.isCurrent()).toBe(false)
      expect(bound.signal.aborted).toBe(true)
      expect(bindSessionTenant(initial.epoch, 't-1')).toBe('stale')
      expect(getSessionScope()).toBe(next)
    } finally {
      off()
    }
  })

  it('同步观察者、abort、清理及监听重入不会再次换代，注销同代后续清理立即生效', () => {
    const old = getSessionScope()
    const attempts: [boolean, number][] = []
    const reenter = () => {
      const nested = transitionSessionScope({ reason: 'nested', tenantId: 't-2' })
      attempts.push([isSessionTransitioning(), nested.epoch])
    }
    const stop = watch(scopeKey, reenter, { flush: 'sync' })
    const off = onSessionChange(reenter)
    const sibling = vi.fn()
    const kept = vi.fn()
    old.signal.addEventListener('abort', reenter, { once: true })
    old.registerDisposer(() => {
      removeSibling()
      reenter()
    })
    const removeSibling = old.registerDisposer(sibling)
    old.registerDisposer(kept)
    try {
      const next = transitionSessionScope({ reason: 'login', tenantId: 't-1' })
      expect(next.epoch).toBe(old.epoch + 1)
      expect(next.tenantId).toBe('t-1')
      expect(attempts).toEqual(Array(4).fill([true, next.epoch]))
      expect(isSessionTransitioning()).toBe(false)
      expect(sibling).not.toHaveBeenCalled()
      expect(kept).toHaveBeenCalledOnce()
    } finally {
      stop()
      off()
    }
    expect(transitionSessionScope({ reason: 'logout' }).epoch).toBe(old.epoch + 2)
  })

  it('切换期间 abort、清理和常驻监听均不能绑定新会话租户', () => {
    const previous = getSessionScope()
    const attempts: Record<string, string> = {}
    const bind = (source: string) => {
      attempts[source] = bindSessionTenant(getSessionScope().epoch, 't-1')
    }
    previous.signal.addEventListener('abort', () => bind('abort'), { once: true })
    previous.registerDisposer(() => bind('dispose'))
    const off = onSessionChange(() => bind('listener'))
    try {
      const next = transitionSessionScope({ reason: 'login' })
      expect(attempts).toEqual({ abort: 'stale', dispose: 'stale', listener: 'stale' })
      expect(next.tenantId).toBeNull()
      expect(getSessionScope()).toBe(next)
      expect(bindSessionTenant(getSessionScope().epoch, 't-2')).toBe('ok')
      expect(getSessionScope().tenantId).toBe('t-2')
    } finally {
      off()
    }
  })

  it('绑定引发同步换号时返回 stale，后续身份仍为空', () => {
    const login = transitionSessionScope({ reason: 'login' })
    const stop = watch(
      scopeKey,
      () => {
        if (getSessionScope().tenantId) transitionSessionScope({ reason: 'logout' })
      },
      { flush: 'sync' }
    )
    try {
      expect(bindSessionTenant(login.epoch, 't-1')).toBe('stale')
      expect(getSessionScope().tenantId).toBeNull()
    } finally {
      stop()
    }
  })

  it('登录、切租户、登出与重登同步发布独立的键和递增代次', () => {
    const before = getCurrentSessionScope()
    const keys: string[] = []
    const stop = watch(sessionScopeKey, (key) => keys.push(key), { flush: 'sync' })
    try {
      const login = transitionSessionScope({
        reason: 'login',
        tenantId: ' t-1 ',
        establishedAt: 100
      })
      expect(login.tenantId).toBe('t-1')
      expect(login.sessionEstablishedAt).toBe(100)
      const next = transitionSessionScope({ reason: 'tenant-switch', tenantId: 't-2' })
      expect(next.key).toContain('t-2')
      expect(login.tenantId).toBe('t-1')
      const logout = transitionSessionScope({ reason: 'logout', tenantId: null })
      expect(logout.tenantId).toBeNull()
      const again = transitionSessionScope({ reason: 'login', tenantId: 't-1' })
      const scopes = [login, next, logout, again]
      expect(keys).toEqual(scopes.map((scope) => scope.key))
      expect(new Set(keys).size).toBe(4)
      scopes.forEach((scope, i) => {
        expect(scope.epoch).toBe(before.epoch + i + 1)
        expect(scope.isCurrent()).toBe(scope === again)
        expect(scope.signal.aborted).toBe(scope !== again)
      })
      expect(getCurrentSessionScope()).toBe(again)
      expect(transitionSessionScope({ reason: 'reset' }).tenantId).toBeNull()
      expect(transitionSessionScope({ reason: 'login', tenantId: ' ' }).tenantId).toBeNull()
    } finally {
      stop()
    }
  })

  it('并发任务在旧清理前同时收到 abort，重入读取只看到新会话', async () => {
    const old = getCurrentSessionScope()
    const events: unknown[] = []
    const observe = () => [
      old.isCurrent(),
      old.signal.reason,
      getCurrentSessionScope().isCurrent(),
      sessionScopeKey.value,
      sessionEpoch
    ]
    const jobs = [1, 2].map(
      (id) =>
        new Promise<number>((resolve) => {
          old.signal.addEventListener('abort', () => {
            events.push(observe())
            resolve(id)
          })
        })
    )
    old.registerDisposer(() => events.push(['dispose', ...observe()]))
    const next = transitionSessionScope({ reason: 'switch', tenantId: 't-2' })
    const expected = [false, 'switch', true, next.key, next.epoch]
    expect(events).toEqual([expected, expected, ['dispose', ...expected]])
    await expect(Promise.all(jobs)).resolves.toEqual([1, 2])
    expect(next.signal).not.toBe(old.signal)
    expect(next.signal.aborted).toBe(false)
  })

  it('旧清理过程中注册的新资源只在下一次切换时释放', () => {
    const nextCleanup = vi.fn()
    getCurrentSessionScope().registerDisposer(() => {
      getCurrentSessionScope().registerDisposer(nextCleanup)
    })
    transitionSessionScope({ reason: 'login' })
    expect(nextCleanup).not.toHaveBeenCalled()
    transitionSessionScope({ reason: 'logout' })
    expect(nextCleanup).toHaveBeenCalledOnce()
  })

  it('异常隔离、重复注销、过期注册与一次性清理互不干扰', () => {
    const old = getCurrentSessionScope()
    const removed = vi.fn()
    const kept = vi.fn()
    const late = vi.fn()
    const fail = () => {
      throw new Error('v1')
    }
    const off = old.registerDisposer(removed)
    off()
    off()
    old.registerDisposer(fail)
    old.registerDisposer(kept)
    transitionSessionScope({ reason: 'logout' })
    expect(removed).not.toHaveBeenCalled()
    expect(kept).toHaveBeenCalledOnce()
    const offLate = old.registerDisposer(late)
    expect(late).toHaveBeenCalledOnce()
    offLate()
    offLate()
    old.registerDisposer(fail)
    transitionSessionScope({ reason: 'login' })
    expect(kept).toHaveBeenCalledOnce()
    expect(late).toHaveBeenCalledOnce()
  })

  it('旧接口与内核共享实时数字绑定，跨代监听异常不影响其他监听', () => {
    const start = sessionEpoch
    const seen: number[] = []
    const offBad = onSessionChange(() => {
      throw new Error('v1')
    })
    const off = onSessionChange(() => seen.push(getCurrentSessionScope().epoch))
    try {
      const first = transitionSessionScope({ reason: 'login', tenantId: 't-1' })
      expect(sessionEpoch).toBe(first.epoch)
      advanceSessionEpoch()
      expect(first.isCurrent()).toBe(false)
      expect(getCurrentSessionScope().tenantId).toBe('t-1')
      expect(sessionEpoch).toBe(start + 2)
    } finally {
      offBad()
      off()
      off()
    }
    advanceSessionEpoch()
    expect(seen).toEqual([start + 1, start + 2])
  })
})
