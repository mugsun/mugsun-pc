import { describe, expect, it, vi } from 'vitest'
import { createApp, h, KeepAlive, nextTick, ref } from 'vue'
import { cloneFormValue } from '@/utils/form/deepClone'
import { createSmartDebounce } from '@/utils/table/tableUtils'
import { useAsyncSession } from '@/hooks/core/useAsyncSession'
import { useDangerousActionPlan } from '@/hooks/core/useDangerousActionPlan'
import { useEntityEditSession } from '@/hooks/core/useEntityEditSession'
import {
  createAnimationGeneration,
  hasChartData,
  hasSeriesData
} from '@/components/core/charts/chartData'
import { withSetup } from '../helpers/withSetup'

interface Deferred<T> {
  promise: Promise<T>
  resolve: (value: T) => void
  reject: (reason: unknown) => void
}

const deferred = <T>(): Deferred<T> => {
  let resolve!: (value: T) => void
  let reject!: (reason: unknown) => void
  const promise = new Promise<T>((res, rej) => {
    resolve = res
    reject = rej
  })
  return { promise, resolve, reject }
}

describe('session primitives', () => {
  it('treats all-zero chart series as real data and rejects old animation generations', () => {
    expect(hasChartData([0, 0])).toBe(true)
    expect(hasSeriesData([{ data: [0, 0] }])).toBe(true)
    const generation = createAnimationGeneration()
    const old = generation.next()
    const fresh = generation.next()
    expect(generation.isCurrent(old)).toBe(false)
    expect(generation.isCurrent(fresh)).toBe(true)
  })

  it('keeps Date values and nested arrays independent', () => {
    const source = { when: new Date('2026-01-02T00:00:00.000Z'), values: [{ count: 0 }] }
    const copy = cloneFormValue(source)
    expect(copy.when).toBeInstanceOf(Date)
    expect(copy.when).not.toBe(source.when)
    copy.values[0].count = 4
    expect(source.values[0].count).toBe(0)
  })

  it('drops stale async success and aborts the previous controller', async () => {
    const first = deferred<string>()
    const second = deferred<string>()
    let call = 0
    const { result, app } = withSetup(() => useAsyncSession<string, string>())
    const run = (key: string) => {
      call += 1
      return result.run(key, () => (call === 1 ? first.promise : second.promise))
    }
    const oldRun = run('old')
    const freshRun = run('fresh')
    expect(result.seq.value).toBe(2)
    first.resolve('old-value')
    await oldRun
    expect(result.status.value).toBe('loading')
    second.resolve('fresh-value')
    await freshRun
    expect(result.data.value).toBe('fresh-value')
    expect(result.status.value).toBe('ready')
    app.unmount()
  })

  it('makes a failed edit load non-submittable and preserves a failed draft', async () => {
    const loader = vi.fn().mockRejectedValue(new Error('load failed'))
    const saver = vi.fn().mockRejectedValue(new Error('save failed'))
    const { result, app } = withSetup(() =>
      useEntityEditSession<string, { when: Date; count: number }>()
    )
    await result.open('s1', loader)
    expect(result.status.value).toBe('error')
    expect(result.canSubmit.value).toBe(false)

    loader.mockResolvedValue({ when: new Date('2026-02-03T00:00:00.000Z'), count: 0 })
    await result.retry()
    expect(result.canSubmit.value).toBe(true)
    result.draft.value!.count = 7
    const submitResult = await result.submit(saver)
    expect(submitResult).toBe(false)
    expect(result.status.value).toBe('error')
    expect(result.draft.value?.count).toBe(7)
    app.unmount()
  })

  it('does not let an old edit load close or overwrite a newer session', async () => {
    const first = deferred<{ name: string }>()
    const second = deferred<{ name: string }>()
    const { result, app } = withSetup(() => useEntityEditSession<string, { name: string }>())
    const oldOpen = result.open('s1', () => first.promise)
    const newOpen = result.open('s2', () => second.promise)
    first.resolve({ name: 'old' })
    await oldOpen
    second.resolve({ name: 'fresh' })
    await newOpen
    expect(result.targetId.value).toBe('s2')
    expect(result.draft.value).toEqual({ name: 'fresh' })
    app.unmount()
  })

  it('opens and submits B even if A ignores abort, without letting A release B', async () => {
    const { result, app } = withSetup(() => useEntityEditSession<string, { count: number }>())
    const a = deferred<void>()
    const b = deferred<void>()
    await result.open('A', async () => ({ count: 1 }))
    const old = result.submit(() => a.promise)
    await result.open('B', async () => ({ count: 2 }))
    expect(result.canSubmit.value).toBe(true)
    result.draft.value!.count = 3
    const save = vi.fn(() => b.promise)
    const fresh = result.submit(save)
    expect(save).toHaveBeenCalledTimes(1)
    expect(save.mock.calls[0].slice(0, 2)).toEqual([{ count: 3 }, 'B'])
    a.resolve()
    expect(await old).toBe(false)
    expect(result.status.value).toBe('submitting')
    expect(result.baseline.value).toEqual({ count: 2 })
    expect(await result.submit(save)).toBe(false)
    expect(save).toHaveBeenCalledTimes(1)
    b.resolve()
    expect(await fresh).toBe(true)
    expect(result.baseline.value).toEqual({ count: 3 })
    expect(result.isDirty.value).toBe(false)
    app.unmount()
  })

  it.each(['mutate', 'replace'])('preserves unsent changes on save (%s)', async (change) => {
    const { result, app } = withSetup(() => useEntityEditSession<string, { count: number }>())
    const saved = deferred<void>()
    await result.open('A', async () => ({ count: 1 }))
    result.draft.value!.count = 7
    const pending = result.submit((sent) => {
      expect(sent.count).toBe(7)
      sent.count = 99
      return saved.promise
    })
    if (change === 'replace') result.draft.value = { count: 8 }
    else result.draft.value!.count = 8
    const edited = result.draft.value
    saved.resolve()
    expect(await pending).toBe(true)
    expect(result.baseline.value).toEqual({ count: 7 })
    expect(result.draft.value).toBe(edited)
    expect(result.draft.value).toEqual({ count: 8 })
    expect(result.isDirty.value).toBe(true)
    app.unmount()
  })

  it('tracks every compared pair when one node matches multiple nodes in a cycle', async () => {
    interface Node {
      next?: Node
      count: number
    }
    const a: Node = { count: 1 }
    a.next = { count: 1, next: a }
    const { result, app } = withSetup(() => useEntityEditSession<string, Node>())
    await result.open('cycle', async () => a)
    const draft = result.draft.value!
    draft.next = draft
    expect(result.isDirty.value).toBe(false)
    draft.count = 2
    expect(result.isDirty.value).toBe(true)
    app.unmount()
  })

  it('consumes each plan only after context validation, including failed items', async () => {
    const { result, app } = withSetup(() => useDangerousActionPlan<number>())
    const plan = result.prepare({ targetLabel: 'A', items: [1, 2] })
    const run = vi.fn().mockRejectedValueOnce(new Error('failed'))
    await result.execute(run, { context: { seq: plan.seq + 1 } })
    expect(run).not.toHaveBeenCalled()
    await result.execute(run)
    await result.execute(run)
    expect(run.mock.calls.map(([item]) => item)).toEqual([1, 2])
    result.prepare({ targetLabel: 'A', items: [1] })
    await result.execute(run)
    expect(run.mock.calls.map(([item]) => item)).toEqual([1, 2, 1])
    app.unmount()
  })

  it('keeps the new execution locked after an older generation finishes', async () => {
    const { result, app } = withSetup(() => useDangerousActionPlan<number>())
    const a = deferred<void>()
    const b = deferred<void>()
    const run = vi.fn().mockReturnValueOnce(a.promise).mockReturnValueOnce(b.promise)
    result.prepare({ planId: 'same', targetLabel: 'A', items: [1, 2] })
    const old = result.execute(run)
    result.prepare({ planId: 'same', targetLabel: 'B', items: [3, 4] })
    const fresh = result.execute(run)
    a.resolve()
    expect((await old).skipped).toEqual([2])
    expect(result.executing.value).toBe(true)
    await result.execute(run)
    expect(run).toHaveBeenCalledTimes(2)
    b.resolve()
    expect((await fresh).succeeded).toEqual([3, 4])
    expect(result.executing.value).toBe(false)
    expect(run.mock.calls.map(([item]) => item)).toEqual([1, 3, 4])
    app.unmount()
  })

  it('stops the current and subsequent batches on KeepAlive deactivation', async () => {
    const active = ref(true)
    let plan!: ReturnType<typeof useDangerousActionPlan<number>>
    const view = {
      setup() {
        plan = useDangerousActionPlan<number>()
        return () => null
      }
    }
    const app = createApp(() => h(KeepAlive, () => (active.value ? h(view) : null)))
    app.mount(document.createElement('div'))
    const first = deferred<void>()
    const run = vi.fn(() => first.promise)
    plan.prepare({ targetLabel: 'A', items: [1, 2, 3, 4] })
    const pending = plan.execute(run, { batchSize: 2 })
    active.value = false
    await nextTick()
    first.resolve()
    expect((await pending).skipped).toEqual([2, 3, 4])
    expect(run).toHaveBeenCalledTimes(1)
    expect(plan.snapshot.value).toBeNull()
    app.unmount()
  })

  it('freezes a dangerous plan and reports success, failure and skipped items', async () => {
    const { result, app } = withSetup(() => useDangerousActionPlan<number>())
    const plan = result.prepare({ planId: 'p1', targetLabel: 'records', items: [1, 2, 3] })
    expect(Object.isFrozen(plan)).toBe(true)
    const output = await result.execute(
      async (item) => {
        if (item === 2) throw new Error('failed')
      },
      { skip: (item) => item === 3 }
    )
    expect(output.succeeded).toEqual([1])
    expect(output.failed.map(({ item }) => item)).toEqual([2])
    expect(output.skipped).toEqual([3])
    app.unmount()
  })

  it('flushes B exactly once when the running A finishes before B’s timer fires', async () => {
    vi.useFakeTimers()
    try {
      const a = deferred<string>()
      const run = vi.fn((key: string) => (key === 'A' ? a.promise : Promise.resolve(key)))
      const debounced = createSmartDebounce(run, 100)
      const old = debounced('A')
      await vi.advanceTimersByTimeAsync(100)
      const fresh = debounced('B')
      await expect(old).rejects.toThrow('请求已取消')
      a.resolve('A')
      await a.promise
      expect(run).toHaveBeenCalledTimes(1)
      expect(await debounced.flush()).toBe('B')
      expect(await fresh).toBe('B')
      await vi.advanceTimersByTimeAsync(100)
      expect(run.mock.calls).toEqual([['A'], ['B']])
    } finally {
      vi.useRealTimers()
    }
  })

  it('rejects superseded debounce promises and cancels the active request result', async () => {
    const calls = vi.fn().mockResolvedValue('ok')
    const debounced = createSmartDebounce(calls, 10)
    const old = debounced('old')
    const fresh = debounced('fresh')
    await expect(old).rejects.toThrow('请求已取消')
    debounced.cancel()
    await expect(fresh).rejects.toThrow('请求已取消')
    await vi.waitFor(() => expect(calls).not.toHaveBeenCalled())
  })
})
