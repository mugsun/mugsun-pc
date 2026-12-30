import { describe, expect, it, vi } from 'vitest'
import { advanceSessionEpoch, onSessionChange, sessionEpoch } from '@/utils/sessionEpoch'

describe('sessionEpoch 会话代际与取消订阅', () => {
  it('advanceSessionEpoch 单调递增并触发所有已注册回调', () => {
    const before = sessionEpoch
    const a = vi.fn()
    const b = vi.fn()
    const offA = onSessionChange(a)
    const offB = onSessionChange(b)
    try {
      advanceSessionEpoch()
      expect(sessionEpoch).toBe(before + 1)
      expect(a).toHaveBeenCalledTimes(1)
      expect(b).toHaveBeenCalledTimes(1)
    } finally {
      offA()
      offB()
    }
  })

  it('onSessionChange 返回的卸载函数可移除回调且幂等，不影响其他监听者', () => {
    const removed = vi.fn()
    const kept = vi.fn()
    const offRemoved = onSessionChange(removed)
    const offKept = onSessionChange(kept)
    try {
      offRemoved()
      offRemoved()
      advanceSessionEpoch()
      expect(removed).not.toHaveBeenCalled()
      expect(kept).toHaveBeenCalledTimes(1)
    } finally {
      offKept()
    }
  })
})
