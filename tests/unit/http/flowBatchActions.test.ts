import { beforeEach, describe, expect, it, vi } from 'vitest'
import type { AxiosAdapter } from 'axios'
import { fetchFlowTaskBatchActions } from '@/api/system-manage'
import request, { cancelPendingRequests } from '@/utils/http'
import { advanceSessionEpoch } from '@/utils/sessionEpoch'

const dispatch = vi.hoisted(() => vi.fn<AxiosAdapter>())
vi.mock('@/locales', () => ({ default: { global: { locale: 'en' } }, $t: (key: string) => key }))
vi.mock('@/store/modules/user', () => ({ useUserStore: () => ({}) }))
// 只替换传输适配器，保留真实的请求指纹、拦截器、取消与响应解包。
vi.mock('axios', async (original) => {
  const actual = await original<typeof import('axios')>()
  const axios = actual.default
  return {
    ...actual,
    default: {
      ...axios,
      create: (config: Parameters<typeof axios.create>[0]) =>
        axios.create({ ...config, adapter: dispatch })
    }
  }
})

const batch = '/api/system/flow/task/batch-actions'
const actions = { t1: ['pass'] }
function holdNextPost() {
  const sent = Promise.withResolvers<void>()
  const release = Promise.withResolvers<void>()
  const adapter = dispatch.getMockImplementation()!
  dispatch.mockImplementationOnce(async (config) => {
    sent.resolve()
    await release.promise
    return adapter(config)
  })
  return { sent: sent.promise, release: release.resolve }
}
beforeEach(() => {
  dispatch.mockReset().mockImplementation(async (config) => ({
    config,
    status: 200,
    statusText: 'OK',
    headers: {},
    data: { code: 200, data: actions }
  }))
})

describe('待办批量动作查询的在途复用', () => {
  it('相同参数只发送一次 POST，两个调用均获得动作', async () => {
    const both = await Promise.all([
      fetchFlowTaskBatchActions(['t1']),
      fetchFlowTaskBatchActions(['t1'])
    ])
    expect(both).toEqual([actions, actions])
    expect(dispatch).toHaveBeenCalledTimes(1)
    const [config] = dispatch.mock.calls[0]
    expect(config).toMatchObject({ method: 'post', url: batch })
    expect(JSON.parse(config.data)).toEqual({ taskIds: ['t1'] })
  })

  it('不同 taskIds 各自发出 POST', async () => {
    await Promise.all([fetchFlowTaskBatchActions(['t1']), fetchFlowTaskBatchActions(['t2'])])
    expect(dispatch.mock.calls.map(([c]) => [c.method, JSON.parse(c.data).taskIds])).toEqual([
      ['post', ['t1']],
      ['post', ['t2']]
    ])
  })

  it('并发失败后释放登记，同参可重试', async () => {
    dispatch.mockRejectedValueOnce(new Error('offline'))
    const both = await Promise.allSettled([
      fetchFlowTaskBatchActions(['t1']),
      fetchFlowTaskBatchActions(['t1'])
    ])
    expect(both.map((result) => result.status)).toEqual(['rejected', 'rejected'])
    expect(dispatch).toHaveBeenCalledTimes(1)
    await expect(fetchFlowTaskBatchActions(['t1'])).resolves.toEqual(actions)
    expect(dispatch).toHaveBeenCalledTimes(2)
  })

  it.each([
    ['/api/system/flow/task/submit', false],
    ['/api/system/flow/task/submit', true],
    [batch, false]
  ] as const)('未同时命中白名单和开关时拒绝重复提交 %s %s', async (url, sharePending) => {
    const post = () =>
      request.post({ url, sharePending, data: { taskIds: ['t1'] }, showErrorMessage: false })
    const first = post()
    await expect(post()).rejects.toMatchObject({ isDuplicateSubmit: true })
    await first
    expect(dispatch).toHaveBeenCalledTimes(1)
  })

  it('路由中断对两个调用同时生效，新请求可重发', async () => {
    const held = holdNextPost()
    const both = Promise.allSettled([
      fetchFlowTaskBatchActions(['t1']),
      fetchFlowTaskBatchActions(['t1'])
    ])
    await held.sent
    cancelPendingRequests()
    held.release()
    expect((await both).map((result) => result.status)).toEqual(['rejected', 'rejected'])
    await expect(fetchFlowTaskBatchActions(['t1'])).resolves.toEqual(actions)
    expect(dispatch).toHaveBeenCalledTimes(2)
  })

  it('会话切换后不复用旧请求，旧结果不能回填', async () => {
    const held = holdNextPost()
    const first = fetchFlowTaskBatchActions(['t1'])
    await held.sent
    advanceSessionEpoch()
    const next = fetchFlowTaskBatchActions(['t1'])
    held.release()
    await expect(first).rejects.toMatchObject({ canceled: true })
    await expect(next).resolves.toEqual(actions)
    expect(dispatch).toHaveBeenCalledTimes(2)
  })
})
