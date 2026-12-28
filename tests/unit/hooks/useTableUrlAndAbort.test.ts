import { describe, expect, it, vi } from 'vitest'
import { createApp } from 'vue'
import { createMemoryHistory, createRouter } from 'vue-router'

vi.mock('@/locales', () => ({ $t: (key: string) => key }))

const { useTable } = await import('@/hooks/core/useTable')

const page = (records: unknown[], totalRow: number, pageNumber = 1, pageSize = 20) => ({
  records,
  totalRow,
  pageNumber,
  pageSize
})

const adapter = (resp: any) => ({
  records: resp?.records ?? [],
  total: resp?.totalRow ?? resp?.total ?? 0,
  current: resp?.pageNumber ?? resp?.current ?? 1,
  size: resp?.pageSize ?? resp?.size ?? 20
})

async function setupWithRouter<T>(initialUrl: string, composable: () => T) {
  const router = createRouter({
    history: createMemoryHistory(),
    routes: [
      { path: '/system/user', component: { render: () => null } },
      { path: '/system/role', component: { render: () => null } }
    ]
  })
  await router.push(initialUrl)
  await router.isReady()

  let result!: T
  const app = createApp({
    setup() {
      result = composable()
      return () => null
    }
  })
  app.use(router)
  app.mount(document.createElement('div'))
  return { result, router, app }
}

describe('useTable URL Query 双向同步 & AbortSignal 透传', () => {
  it('初始化时从 route.query 恢复筛选条件与分页参数（保留字符串编码与雪花 ID 精度）', async () => {
    const apiFn = vi.fn().mockResolvedValue(page([{ id: '1', username: 'alice' }], 120, 2, 50))
    const onUrlSync = vi.fn()

    const { result, app } = await setupWithRouter(
      '/system/user?username=alice&code=000000&deptId=541923348871978946&pageNum=2&pageSize=50',
      () =>
        useTable({
          core: {
            apiFn,
            apiParams: { pageNum: 1, pageSize: 20 },
            paginationKey: { current: 'pageNum', size: 'pageSize' }
          },
          syncUrl: true,
          hooks: { onUrlSync },
          transform: { responseAdapter: adapter }
        } as never)
    )

    await vi.waitFor(() => expect(apiFn).toHaveBeenCalledTimes(1))
    await vi.waitFor(() => expect(result.data.value).toHaveLength(1))
    const sent = apiFn.mock.calls[0][0]
    expect(sent).toMatchObject({
      username: 'alice',
      code: '000000',
      deptId: '541923348871978946',
      pageNum: 2,
      pageSize: 50
    })
    expect(typeof sent.code).toBe('string')
    expect(typeof sent.deptId).toBe('string')
    expect(result.pagination.current).toBe(2)
    expect(result.pagination.size).toBe(50)
    expect(onUrlSync).toHaveBeenCalledWith(
      expect.objectContaining({
        username: 'alice',
        code: '000000',
        pageNum: 2,
        pageSize: 50
      })
    )
    app.unmount()
  })

  it('查询/翻页/重置时使用 router.replace 写回非空参数并过滤默认分页与空串', async () => {
    const apiFn = vi.fn().mockResolvedValue(page([], 60, 1, 20))
    const { result, router, app } = await setupWithRouter('/system/user', () =>
      useTable({
        core: {
          apiFn,
          apiParams: { pageNum: 1, pageSize: 20 },
          paginationKey: { current: 'pageNum', size: 'pageSize' }
        },
        syncUrl: true,
        transform: { responseAdapter: adapter }
      } as never)
    )

    const replaceSpy = vi.spyOn(router, 'replace')
    await vi.waitFor(() => expect(apiFn).toHaveBeenCalledTimes(1))
    // 默认首屏无筛选且为默认页码/页大小，不污染 URL
    expect(replaceSpy).not.toHaveBeenCalled()

    // 查询含空串与有效条件：仅写回非空值，pageNum=1 不写入
    result.replaceSearchParams({
      username: 'bob',
      nickname: '',
      status: 0,
      pageNum: 1,
      pageSize: 20
    } as never)
    await result.fetchData()
    await vi.waitFor(() =>
      expect(router.currentRoute.value.query).toEqual({ username: 'bob', status: '0' })
    )

    // 翻页到第 3 页：写入 pageNum=3
    apiFn.mockResolvedValueOnce(page([], 60, 3, 20))
    await result.handleCurrentChange(3)
    await vi.waitFor(() =>
      expect(router.currentRoute.value.query).toEqual({
        username: 'bob',
        status: '0',
        pageNum: '3'
      })
    )

    // 重置：清空筛选与默认页码
    apiFn.mockResolvedValueOnce(page([], 60, 1, 20))
    await result.resetSearchParams()
    await vi.waitFor(() => expect(router.currentRoute.value.query).toEqual({}))

    app.unmount()
  })

  it('支持 keys 白名单且保留无关 route.query 参数', async () => {
    const apiFn = vi.fn().mockResolvedValue(page([], 10, 1, 20))
    const { result, router, app } = await setupWithRouter('/system/user?tab=security', () =>
      useTable({
        core: {
          apiFn,
          apiParams: { pageNum: 1, pageSize: 20 },
          paginationKey: { current: 'pageNum', size: 'pageSize' }
        },
        syncUrl: { keys: ['username'] },
        transform: { responseAdapter: adapter }
      } as never)
    )

    await vi.waitFor(() => expect(apiFn).toHaveBeenCalledTimes(1))
    result.replaceSearchParams({
      username: 'carol',
      secret: 'skip-me',
      pageNum: 1,
      pageSize: 20
    } as never)
    await result.fetchData()
    await vi.waitFor(() =>
      expect(router.currentRoute.value.query).toEqual({ tab: 'security', username: 'carol' })
    )
    app.unmount()
  })

  it('浏览器前进/后退变更 query 时自动恢复状态并重新拉取，且忽略其他路由路径', async () => {
    const apiFn = vi.fn().mockResolvedValue(page([], 10, 1, 20))
    const onUrlSync = vi.fn()
    const { result, router, app } = await setupWithRouter('/system/user?username=first', () =>
      useTable({
        core: {
          apiFn,
          apiParams: { pageNum: 1, pageSize: 20 },
          paginationKey: { current: 'pageNum', size: 'pageSize' }
        },
        syncUrl: true,
        hooks: { onUrlSync },
        transform: { responseAdapter: adapter }
      } as never)
    )

    await vi.waitFor(() => expect(apiFn).toHaveBeenCalledTimes(1))
    onUrlSync.mockClear()

    // 模拟前进/后退到新的 query
    await router.push('/system/user?username=second&pageNum=2')
    await vi.waitFor(() => expect(apiFn).toHaveBeenCalledTimes(2))
    expect(apiFn.mock.calls[1][0]).toMatchObject({ username: 'second', pageNum: 2 })
    expect(onUrlSync).toHaveBeenCalledWith(
      expect.objectContaining({ username: 'second', pageNum: 2 })
    )

    // 模拟后退回空 query：清理旧条件
    await router.push('/system/user')
    await vi.waitFor(() => expect(apiFn).toHaveBeenCalledTimes(3))
    expect((result.searchParams as Record<string, unknown>).username).toBeUndefined()

    // 切换到其他页面路由（KeepAlive 场景）：不应触发当前表格重拉
    await router.push('/system/role?roleName=admin')
    await new Promise((r) => setTimeout(r, 10))
    expect(apiFn).toHaveBeenCalledTimes(3)

    app.unmount()
  })

  it('passSignal: true 与双参 apiFn 透传 AbortSignal，新请求/cancelRequest 中止旧信号', async () => {
    const signals: AbortSignal[] = []
    const resolvers: Array<(value: any) => void> = []

    const apiFn = vi.fn((_params: Record<string, unknown>, config?: { signal?: AbortSignal }) => {
      if (config?.signal) signals.push(config.signal)
      return new Promise((resolve) => {
        resolvers.push(resolve)
      })
    })

    const { result, app } = await setupWithRouter('/system/user', () =>
      useTable({
        core: {
          apiFn,
          immediate: false,
          passSignal: true,
          paginationKey: { current: 'pageNum', size: 'pageSize' }
        },
        transform: { responseAdapter: adapter }
      } as never)
    )

    const p1 = result.getData({ username: 'a' } as never)
    const p2 = result.getData({ username: 'ab' } as never)

    expect(signals).toHaveLength(2)
    expect(signals[0].aborted).toBe(true)
    expect(signals[1].aborted).toBe(false)

    result.cancelRequest()
    expect(signals[1].aborted).toBe(true)

    resolvers.forEach((r) => r(page([], 0, 1, 20)))
    await Promise.all([p1, p2])
    app.unmount()
  })

  it('默认单参 apiFn 不额外传第二参，保持已有单参 mock 断言兼容', async () => {
    const apiFn = vi.fn().mockResolvedValue(page([], 0, 1, 20))
    const { app } = await setupWithRouter('/system/user', () =>
      useTable({
        core: {
          apiFn,
          apiParams: { pageNum: 1, pageSize: 20 },
          paginationKey: { current: 'pageNum', size: 'pageSize' }
        },
        transform: { responseAdapter: adapter }
      } as never)
    )

    await vi.waitFor(() => expect(apiFn).toHaveBeenCalledTimes(1))
    expect(apiFn.mock.calls[0]).toHaveLength(1)
    app.unmount()
  })

  it('双参签名 apiFn（apiFn.length >= 2）自动透传 { signal }', async () => {
    const receivedSignals: Array<AbortSignal | undefined> = []
    async function twoArgApi(_params: Record<string, unknown>, config?: { signal?: AbortSignal }) {
      receivedSignals.push(config?.signal)
      return page([], 0, 1, 20)
    }

    const { app } = await setupWithRouter('/system/user', () =>
      useTable({
        core: {
          apiFn: twoArgApi,
          apiParams: { pageNum: 1, pageSize: 20 },
          paginationKey: { current: 'pageNum', size: 'pageSize' }
        },
        transform: { responseAdapter: adapter }
      } as never)
    )

    await vi.waitFor(() => expect(receivedSignals).toHaveLength(1))
    expect(receivedSignals[0]).toBeInstanceOf(AbortSignal)
    app.unmount()
  })
})
