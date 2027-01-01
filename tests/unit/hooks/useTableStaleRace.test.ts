import { describe, expect, it, vi } from 'vitest'
import { effectScope } from 'vue'
import { withSetup } from '../helpers/withSetup'

vi.mock('@/locales', () => ({ $t: (k: string) => k }))
const { useTable } = await import('@/hooks/core/useTable')

interface Deferred<T> {
  promise: Promise<T>
  resolve: (value: T) => void
  reject: (err: unknown) => void
}

function deferred<T>(): Deferred<T> {
  let resolve!: (value: T) => void
  let reject!: (err: unknown) => void
  const promise = new Promise<T>((res, rej) => {
    resolve = res
    reject = rej
  })
  return { promise, resolve, reject }
}

type SearchParams = { keyword?: string }

describe('useTable 乱序响应与废请求竞态防护', () => {
  it('没有作用域时不启动缓存定时器，有作用域时随其销毁', () => {
    vi.useFakeTimers()
    const scope = effectScope()
    const config = {
      core: { apiFn: async () => ({ records: [], total: 0 }), immediate: false },
      performance: { enableCache: true }
    }
    try {
      const baseline = vi.getTimerCount()
      useTable(config)
      expect(vi.getTimerCount()).toBe(baseline)
      scope.run(() => useTable(config))
      expect(vi.getTimerCount()).toBe(baseline + 1)
      scope.stop()
      expect(vi.getTimerCount()).toBe(baseline)
    } finally {
      scope.stop()
      vi.useRealTimers()
    }
  })

  it('被新请求取代的旧请求后续报错或取消，严禁提前关闭 loading、清空数据或覆写 error', async () => {
    const req1 = deferred<{ records: Array<{ id: number; name: string }>; total: number }>()
    const req2 = deferred<{ records: Array<{ id: number; name: string }>; total: number }>()
    let call = 0

    const apiFn = vi.fn<(params: SearchParams) => typeof req1.promise>(() => {
      call += 1
      return call === 1 ? req1.promise : req2.promise
    })

    const scope = effectScope()
    const table = scope.run(() =>
      useTable({
        core: {
          apiFn,
          immediate: false
        }
      })
    )!

    // 发起请求 1（慢请求），随后立刻发起请求 2（新搜索）
    const p1 = table.getData({ keyword: 'A' })
    const p2 = table.getData({ keyword: 'AB' })

    expect(table.loading.value).toBe(true)

    // 废掉的请求 1 先以网络异常 reject：绝不能把正在进行的请求 2 的 loading 关掉或置成 error 态！
    req1.reject(new Error('stale network timeout'))
    await p1.catch(() => {})

    expect(table.loading.value).toBe(true)
    expect(table.error.value).toBeNull()

    // 请求 2 正常返回
    req2.resolve({ records: [{ id: 2, name: 'fresh-AB' }], total: 1 })
    await p2

    expect(table.loading.value).toBe(false)
    expect(table.error.value).toBeNull()
    expect(table.data.value).toEqual([{ id: 2, name: 'fresh-AB' }])
    scope.stop()
  })

  it('旧请求在请求 2 成功后才 resolve，绝不能覆盖新结果或把 loadingState 改为 idle', async () => {
    const req1 = deferred<{ records: Array<{ id: number; name: string }>; total: number }>()
    const req2 = deferred<{ records: Array<{ id: number; name: string }>; total: number }>()
    let call = 0

    const apiFn = vi.fn<(params: SearchParams) => typeof req1.promise>(() => {
      call += 1
      return call === 1 ? req1.promise : req2.promise
    })

    const scope = effectScope()
    const table = scope.run(() =>
      useTable({
        core: {
          apiFn,
          immediate: false
        }
      })
    )!

    const p1 = table.getData({ keyword: 'A' })
    const p2 = table.getData({ keyword: 'AB' })

    req2.resolve({ records: [{ id: 2, name: 'fresh-AB' }], total: 1 })
    await p2

    // 废请求 1 迟到返回旧数据
    req1.resolve({ records: [{ id: 1, name: 'stale-A' }], total: 1 })
    await p1.catch(() => {})

    expect(table.data.value).toEqual([{ id: 2, name: 'fresh-AB' }])
    expect(table.loading.value).toBe(false)
    expect(table.error.value).toBeNull()
    scope.stop()
  })

  it('显式调用 cancelRequest() 取消当前活跃请求时，loading 必须恢复 false 不得永久卡死', async () => {
    const req = deferred<{ records: Array<{ id: number; name: string }>; total: number }>()
    const scope = effectScope()
    const table = scope.run(() =>
      useTable({
        core: {
          apiFn: vi.fn<(params: SearchParams) => typeof req.promise>(() => req.promise),
          immediate: false
        }
      })
    )!

    const p = table.getData({ keyword: 'cancel-me' })
    expect(table.loading.value).toBe(true)

    table.cancelRequest()
    req.resolve({ records: [{ id: 9, name: 'late' }], total: 1 })
    await p

    expect(table.loading.value).toBe(false)
    expect(table.data.value).toEqual([])
    scope.stop()
  })

  it('第 3 页删除刷新迟到时，保留第 1 页的新空查询且不再请求', async () => {
    const old = deferred<unknown>()
    const apiFn = vi
      .fn()
      .mockReturnValueOnce(old.promise)
      .mockResolvedValue({ records: [], total: 0, current: 1, size: 20 })
    const { result: table, app } = withSetup(() =>
      useTable({ core: { apiFn, apiParams: { current: 3, size: 20 }, immediate: false } })
    )
    const pending = table.refreshRemove()
    expect(apiFn.mock.calls[0][0]).toMatchObject({ current: 3 })
    await table.getData({ keyword: 'new' })
    expect(apiFn.mock.calls[1][0]).toMatchObject({ current: 1, keyword: 'new' })
    old.resolve({ records: [], total: 40, current: 3, size: 20 })
    await pending
    expect(table.pagination.current).toBe(1)
    expect(table.searchParams).toMatchObject({ current: 1 })
    expect(table.data.value).toEqual([])
    expect(apiFn).toHaveBeenCalledTimes(2)
    app.unmount()
  })

  it.each(['cancel', 'filters'])('已取消或筛选条件变化的删除刷新不回退（%s）', async (change) => {
    const old = deferred<unknown>()
    const apiFn = vi.fn().mockReturnValueOnce(old.promise)
    const filter = { group: 'A' }
    const { result: table, app } = withSetup(() =>
      useTable({ core: { apiFn, apiParams: { current: 3, filter }, immediate: false } })
    )
    const pending = table.refreshRemove()
    if (change === 'cancel') table.cancelRequest()
    else filter.group = 'B'
    old.resolve({ records: [], total: 30, current: 3 })
    await pending
    expect(apiFn).toHaveBeenCalledTimes(1)
    expect(table.pagination.current).toBe(3)
    app.unmount()
  })

  it.each([false, true])('回退请求失败只恢复自己的页码（新查询接管：%s）', async (superseded) => {
    const started = deferred<void>()
    const fallback = deferred<unknown>()
    const next = deferred<unknown>()
    const apiFn = vi
      .fn()
      .mockResolvedValueOnce({ records: [], total: 40, current: 3, size: 20 })
      .mockImplementationOnce(() => {
        started.resolve()
        return fallback.promise
      })
      .mockReturnValueOnce(next.promise)
    const { result: table, app } = withSetup(() =>
      useTable({ core: { apiFn, apiParams: { current: 3, size: 20 }, immediate: false } })
    )
    const pending = table.refreshRemove()
    await started.promise
    expect(apiFn.mock.calls[1][0]).toMatchObject({ current: 2 })
    fallback.reject(new Error('fallback failed'))
    // 让请求层先抛出错误，再在外层 catch 恢复页码之前切换查询。
    if (superseded) {
      await Promise.resolve()
      const fresh = table.getData()
      await expect(pending).rejects.toThrow('fallback failed')
      expect(table.pagination.current).toBe(1)
      expect(table.searchParams).toMatchObject({ current: 1 })
      next.resolve({ records: [{ id: 9 }], total: 1, current: 1, size: 20 })
      await fresh
      expect(table.data.value).toEqual([{ id: 9 }])
    } else {
      await expect(pending).rejects.toThrow('fallback failed')
    }
    expect(table.pagination.current).toBe(superseded ? 1 : 3)
    expect(table.searchParams).toMatchObject({ current: superseded ? 1 : 3 })
    app.unmount()
  })

  it('删除后的刷新失败时不回退页码，也保留原始错误', async () => {
    let call = 0
    const apiFn = vi.fn(() => {
      call += 1
      return call === 1
        ? Promise.resolve({ records: [{ id: 1 }], total: 100, current: 3, size: 20 })
        : Promise.reject(new Error('refresh failed'))
    })
    const scope = effectScope()
    const table = scope.run(() => useTable({ core: { apiFn, immediate: false } }))!
    await table.getData()
    expect(table.pagination.current).toBe(3)

    await expect(table.refreshRemove()).rejects.toThrow('refresh failed')
    expect(table.pagination.current).toBe(3)
    expect(apiFn).toHaveBeenCalledTimes(2)
    scope.stop()
  })
})
