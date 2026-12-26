import { describe, expect, it, vi } from 'vitest'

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

describe('useTable 乱序响应与废请求竞态防护', () => {
  it('被新请求取代的旧请求后续报错或取消，严禁提前关闭 loading、清空数据或覆写 error', async () => {
    const req1 = deferred<{ records: Array<{ id: number; name: string }>; total: number }>()
    const req2 = deferred<{ records: Array<{ id: number; name: string }>; total: number }>()
    let call = 0

    const apiFn = vi.fn(() => {
      call += 1
      return call === 1 ? req1.promise : req2.promise
    })

    const table = useTable({
      core: {
        apiFn,
        immediate: false
      }
    })

    // 发起请求 1（慢请求），随后立刻发起请求 2（新搜索）
    const p1 = table.getData({ keyword: 'A' } as any)
    const p2 = table.getData({ keyword: 'AB' } as any)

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
  })

  it('旧请求在请求 2 成功后才 resolve，绝不能覆盖新结果或把 loadingState 改为 idle', async () => {
    const req1 = deferred<{ records: Array<{ id: number; name: string }>; total: number }>()
    const req2 = deferred<{ records: Array<{ id: number; name: string }>; total: number }>()
    let call = 0

    const apiFn = vi.fn(() => {
      call += 1
      return call === 1 ? req1.promise : req2.promise
    })

    const table = useTable({
      core: {
        apiFn,
        immediate: false
      }
    })

    const p1 = table.getData({ keyword: 'A' } as any)
    const p2 = table.getData({ keyword: 'AB' } as any)

    req2.resolve({ records: [{ id: 2, name: 'fresh-AB' }], total: 1 })
    await p2

    // 废请求 1 迟到返回旧数据
    req1.resolve({ records: [{ id: 1, name: 'stale-A' }], total: 1 })
    await p1.catch(() => {})

    expect(table.data.value).toEqual([{ id: 2, name: 'fresh-AB' }])
    expect(table.loading.value).toBe(false)
    expect(table.error.value).toBeNull()
  })

  it('显式调用 cancelRequest() 取消当前活跃请求时，loading 必须恢复 false 不得永久卡死', async () => {
    const req = deferred<{ records: Array<{ id: number; name: string }>; total: number }>()
    const table = useTable({
      core: {
        apiFn: vi.fn(() => req.promise),
        immediate: false
      }
    })

    const p = table.getData({ keyword: 'cancel-me' } as any)
    expect(table.loading.value).toBe(true)

    table.cancelRequest()
    req.resolve({ records: [{ id: 9, name: 'late' }], total: 1 })
    await p

    expect(table.loading.value).toBe(false)
    expect(table.data.value).toEqual([])
  })
})
