import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { createApp, ref } from 'vue'
import type { AxiosAdapter } from 'axios'
import api, { getAuthTransportContext, notifyCredentialRenewal } from '@/utils/http'
import { transitionSessionScope } from '@/utils/sessionScope'
import {
  consumeAiSse,
  fetchAiChatRegenerate,
  fetchAiChatReplay,
  fetchAiChatStream,
  fetchAiGenStream,
  fetchRunAiAppStream,
  type AiSseHandlers
} from '../../../modules/ai/api'
import { useAiSession } from '../../../modules/ai/views/assistant/useAiSession'
import { replayDeltas, type ChatMsg } from '../../../modules/ai/views/assistant/shared/chatMessages'

const { store, adapter } = vi.hoisted(() => ({
  store: {
    accessToken: 'tok-a',
    refreshToken: 'v1',
    setToken(token: string) {
      this.accessToken = token
    },
    logOut: vi.fn()
  },
  adapter: vi.fn<AxiosAdapter>()
}))
vi.mock('@/store/modules/user', () => ({ useUserStore: () => store }))
vi.mock('@/locales', () => ({
  default: { global: { locale: 'zh', te: () => false } },
  $t: (key: string) => key
}))
vi.mock('element-plus', () => ({ ElLoading: { service: vi.fn() } }))
vi.mock('axios', async (importOriginal) => {
  const actual = await importOriginal<typeof import('axios')>()
  const create = actual.default.create.bind(actual.default)
  actual.default.create = (config) => create({ ...config, adapter })
  return actual
})

const open = vi.fn<typeof fetch>()
const endpoint = '/api/system/ai/chat/stream'
const headers = { 'Content-Type': 'text/event-stream; charset=utf-8' }
const resetSessionScope = () => transitionSessionScope({ reason: 's1' })

function stream(text: string, cancel?: () => void) {
  const body = new ReadableStream<Uint8Array>({
    start(controller) {
      for (const byte of new TextEncoder().encode(text)) controller.enqueue(Uint8Array.of(byte))
      if (!cancel) controller.close()
    },
    cancel
  })
  return new Response(body, { headers })
}

beforeEach(() => {
  resetSessionScope()
  store.accessToken = 'tok-a'
  open.mockReset()
  adapter.mockReset()
  vi.stubGlobal('fetch', open)
  vi.stubEnv('VITE_API_URL', 'https://api.example.test')
})

afterEach(() => {
  resetSessionScope()
  vi.useRealTimers()
  vi.unstubAllEnvs()
  vi.unstubAllGlobals()
})

describe('AI SSE 帧解析和终止', () => {
  it('逐字节解码 UTF-8 和 CRLF，按帧合并多行，保留缩进、空行和尾空格', async () => {
    const response = stream(
      ': v1\r\nid: 1\r\nevent: chunk\r\ndata: 你好\r\ndata:\r\ndata:   const x = 1  \r\n\r\n' +
        'data:!\n\nevent: think\rid: 2\rdata: {"content":" 想 " }\r\r' +
        'event: done\ndata: {"messageId":"s1"}\n\ndata: v1\n\n'
    )
    open.mockResolvedValue(response)
    const done = vi.fn()
    const chunks: string[] = []
    const think = vi.fn()
    const onEvent = vi.fn()
    const onError = vi.fn()
    await consumeAiSse(
      endpoint,
      {},
      {
        onChunk: (text) => chunks.push(text),
        onThink: think,
        onEvent,
        onDone: done,
        onError
      }
    )
    await vi.waitFor(() => expect(done).toHaveBeenCalledOnce())
    expect(done).toHaveBeenCalledWith({ messageId: 's1' })
    expect(chunks).toEqual(['你好\n\n  const x = 1  ', '!'])
    expect(think).toHaveBeenCalledWith(' 想 ', '2')
    expect(onEvent.mock.calls[0]).toEqual(['chunk', chunks[0], '1'])
    expect(onEvent.mock.calls[1]).toEqual(['message', '!', '1'])
    expect(onEvent).toHaveBeenCalledTimes(4)
    expect(onError).not.toHaveBeenCalled()
    expect(response.body?.locked).toBe(false)
  })

  it.each(['event: done\ndata:', 'event: complete\ndata: v1', 'data: [DONE]'])(
    '%s 主动终止未关闭的流，取消并释放读取器',
    async (terminal) => {
      const cancel = vi.fn()
      const response = stream(terminal + '\n\n', cancel)
      open.mockResolvedValue(response)
      const onDone = vi.fn()
      const onInterrupted = vi.fn()
      await consumeAiSse(endpoint, {}, { onDone, onInterrupted })
      await vi.waitFor(() => expect(cancel).toHaveBeenCalledOnce())
      expect(onDone).toHaveBeenCalledOnce()
      expect(onInterrupted).not.toHaveBeenCalled()
      expect(response.body?.locked).toBe(false)
    }
  )

  it('无 data 的事件不派发，完成回调同步换会话也只报告一次终态', async () => {
    const response = stream('event: done\n\nid: 1\n\ndata: v1\n\nevent: complete\ndata:\n\n')
    open.mockResolvedValue(response)
    const onDone = vi.fn(resetSessionScope)
    const onInterrupted = vi.fn()
    const onError = vi.fn()
    const onEvent = vi.fn()
    await consumeAiSse(endpoint, {}, { onDone, onInterrupted, onError, onEvent })
    await vi.waitFor(() => expect(onDone).toHaveBeenCalledOnce())
    expect(onEvent.mock.calls).toEqual([
      ['message', 'v1', '1'],
      ['complete', '', '1']
    ])
    expect(onInterrupted).not.toHaveBeenCalled()
    expect(onError).not.toHaveBeenCalled()
    expect(response.body?.locked).toBe(false)
  })

  it('提前 EOF 丢弃半帧，消息状态 interrupted，不提交成功或停止远端', async () => {
    const response = stream('event: chunk\ndata: 你\n\nevent: done\ndata: v1\n')
    open.mockResolvedValue(response)
    const messages = ref<ChatMsg[]>([{ uid: 1, role: 'assistant', content: '', requestId: 's1' }])
    const msg = messages.value[0]
    const stop = vi.fn()
    const onDone = vi.fn()
    const onInterrupted = vi.fn()
    const setup = () => useAiSession(ref('s1'), messages, () => null, stop)
    let session!: ReturnType<typeof setup>
    const app = createApp({
      setup() {
        session = setup()
        return () => null
      }
    })
    app.mount(document.createElement('div'))
    try {
      await session.generate(msg, (h) => consumeAiSse(endpoint, {}, h), {
        onChunk: (text) => (msg.content += text),
        onDone,
        onInterrupted
      })
      await vi.waitFor(() => expect(onInterrupted).toHaveBeenCalledOnce())
      expect(msg).toMatchObject({ content: '你', state: 'interrupted', pending: false })
      expect(session.streaming.value).toBe(false)
      expect(onDone).not.toHaveBeenCalled()
      expect(stop).not.toHaveBeenCalled()
      expect(response.body?.locked).toBe(false)
    } finally {
      app.unmount()
    }
  })

  it('没有中断回调时通过 onError 收尾，显式错误不会再成功', async () => {
    for (const text of ['data: v1\n\n', 'event: error\ndata: v1\n\ndata: [DONE]\n\n']) {
      const onError = vi.fn()
      const onDone = vi.fn()
      open.mockResolvedValue(stream(text))
      await consumeAiSse(endpoint, {}, { onError, onDone })
      await vi.waitFor(() => expect(onError).toHaveBeenCalledOnce())
      expect(onDone).not.toHaveBeenCalled()
    }
  })
})

describe('AI SSE 会话传输', () => {
  const streams: Array<[string, (handlers: AiSseHandlers) => Promise<AbortController>]> = [
    ['chat/stream', (h) => fetchAiChatStream({ sessionId: 's1' }, h)],
    ['chat/regenerate', (h) => fetchAiChatRegenerate({ messageId: 's1' }, h)],
    ['chat/replay?requestId=s1', (h) => fetchAiChatReplay('s1', h)],
    ['app/run/stream', (h) => fetchRunAiAppStream({ id: 's1' }, h)],
    ['gen/v1/stream', (h) => fetchAiGenStream('v1', { prompt: 'v1' }, h)]
  ]

  it.each(streams)('%s 共享认证和分帧，提前断开不能报告成功', async (path, start) => {
    open.mockResolvedValue(stream('event: chunk\r\ndata:  你 \r\ndata: 好\r\n\r\n'))
    const onDone = vi.fn()
    const onInterrupted = vi.fn()
    const chunks: string[] = []
    await start({ onChunk: (text) => chunks.push(text), onInterrupted, onDone })
    await vi.waitFor(() => expect(onInterrupted).toHaveBeenCalledOnce())
    const [url, init] = open.mock.calls[0]
    expect(url).toBe('https://api.example.test/api/system/ai/' + path)
    expect(init?.headers).toMatchObject({ Authorization: 'tok-a', Accept: 'text/event-stream' })
    expect(chunks).toEqual([' 你 \n好'])
    expect(onDone).not.toHaveBeenCalled()
  })

  it('读流被拒绝也标为中断，不重放已提交的内容', async () => {
    let source!: ReadableStreamDefaultController<Uint8Array>
    const response = new Response(
      new ReadableStream<Uint8Array>({
        start(controller) {
          source = controller
          source.enqueue(new TextEncoder().encode('data: v1\n\n'))
        }
      }),
      { headers }
    )
    open.mockResolvedValue(response)
    const onDone = vi.fn()
    const onInterrupted = vi.fn()
    await consumeAiSse(
      endpoint,
      {},
      {
        onChunk: () => source.error(new TypeError('v1')),
        onDone,
        onInterrupted
      }
    )
    await vi.waitFor(() => expect(onInterrupted).toHaveBeenCalledOnce())
    expect(open).toHaveBeenCalledOnce()
    expect(response.body?.locked).toBe(false)
    expect(onDone).not.toHaveBeenCalled()
  })

  it('错误状态的 SSE 响应不等待流关闭，也不派发其中的帧', async () => {
    const cancel = vi.fn()
    const response = new Response(stream('data: [DONE]\n\n', cancel).body, { status: 503, headers })
    open.mockResolvedValue(response)
    const onError = vi.fn()
    const onDone = vi.fn()
    await consumeAiSse(endpoint, {}, { onError, onDone })
    await vi.waitFor(() => expect(onError).toHaveBeenCalledOnce())
    expect(cancel).toHaveBeenCalledOnce()
    expect(onDone).not.toHaveBeenCalled()
  })

  it('分离部署时使用 API 基址，回放保留路径前缀及 Last-Event-ID', async () => {
    vi.stubEnv('VITE_API_URL', 'https://api.example.test/v1/')
    open.mockResolvedValue(stream('data: [DONE]\n\n'))
    const onDone = vi.fn()
    await fetchAiChatReplay('s1', { onDone }, '1')
    await vi.waitFor(() => expect(onDone).toHaveBeenCalledOnce())
    const [url, init] = open.mock.calls[0]
    expect(url).toBe('https://api.example.test/v1/api/system/ai/chat/replay?requestId=s1')
    expect(init?.method).toBe('GET')
    expect(init?.headers).toMatchObject({ 'Last-Event-ID': '1', Authorization: 'tok-a' })
    expect(init?.body).toBeUndefined()
  })

  it('回放按递增 id 或 offset 只提交未见增量，未编号帧不会继承上一帧的去重键', async () => {
    const msg: ChatMsg = { uid: 1, role: 'assistant', content: 'a', lastEventId: '1' }
    open.mockResolvedValue(
      stream(
        'id: 1\nevent: chunk\ndata: a\n\n' +
          'id: 2\nevent: chunk\ndata: a\n\n' +
          'event: chunk\ndata: {"content":"a","offset":2}\n\n' +
          'event: chunk\ndata: !\n\n' +
          'event: think\ndata: {"content":"a","offset":3}\n\n' +
          'data: [DONE]\n\n'
      )
    )
    const onDone = vi.fn()
    await fetchAiChatReplay('s1', { ...replayDeltas(msg), onDone }, msg.lastEventId)
    await vi.waitFor(() => expect(onDone).toHaveBeenCalledOnce())
    expect(msg).toMatchObject({ content: 'aa!', thinkContent: 'a', lastEventId: '3' })
  })

  it('两个 SSE 与 Axios 并发 401 只刷新一次，丢弃首个响应并原样重放', async () => {
    const refreshed = Promise.withResolvers<void>()
    let refreshes = 0
    adapter.mockImplementation(async (config) => {
      const refresh = config.url === '/api/auth/refresh'
      if (refresh) {
        refreshes++
        await refreshed.promise
      }
      const code = refresh || config.headers.get('Authorization') === 'tok-b' ? 200 : 401
      return {
        config,
        status: 200,
        statusText: 'OK',
        headers: {},
        data: { code, data: refresh ? { token: 'tok-b' } : 'v1' }
      }
    })
    const axiosRequest = api.get({ url: '/api/v1' })
    await vi.waitFor(() => expect(refreshes).toBe(1))
    open.mockImplementation(async (_, init) =>
      new Headers(init?.headers).get('Authorization') === 'tok-a'
        ? new Response('data: s1\n\n', { status: 401, headers })
        : stream('event: chunk\ndata: v1\n\ndata: [DONE]\n\n')
    )
    const chunks: string[] = []
    const onDone = vi.fn()
    const onError = vi.fn()
    const revision = getAuthTransportContext().credentialRevision
    for (let i = 0; i < 2; i++) {
      await consumeAiSse(
        endpoint,
        { sessionId: 's1' },
        {
          onChunk: (text) => chunks.push(text),
          onDone,
          onError
        }
      )
    }
    expect(open).toHaveBeenCalledTimes(2)
    refreshed.resolve()
    await expect(axiosRequest).resolves.toBe('v1')
    await vi.waitFor(() => expect(onDone).toHaveBeenCalledTimes(2))
    expect(refreshes).toBe(1)
    expect(getAuthTransportContext().credentialRevision).toBe(revision + 1)
    expect(chunks).toEqual(['v1', 'v1'])
    expect(onError).not.toHaveBeenCalled()
    expect(open).toHaveBeenCalledTimes(4)
    for (const [url, init] of open.mock.calls) {
      expect(url).toBe('https://api.example.test' + endpoint)
      expect(init?.body).toBe(JSON.stringify({ sessionId: 's1' }))
    }
  })

  it.each([401, 503])('Axios 刷新失败 %i 后，迟到的 SSE 和认证快照复用该结果', async (code) => {
    vi.useFakeTimers()
    const error = vi.fn()
    vi.stubGlobal('ElMessage', { error })
    const first = getAuthTransportContext()
    const gates = Array.from({ length: 2 }, () => Promise.withResolvers<Response>())
    const onError = vi.fn()
    for (const gate of gates) {
      open.mockReturnValueOnce(gate.promise)
      await consumeAiSse(endpoint, {}, { onError })
    }
    adapter.mockImplementation(async (config) => ({
      config,
      status: 200,
      statusText: 'OK',
      headers: {},
      data: { code: config.url === '/api/auth/refresh' ? code : 401 }
    }))
    await expect(api.get({ url: '/v1' })).rejects.toMatchObject({ code })
    for (const [i, gate] of gates.entries()) {
      gate.resolve(new Response(null, { status: 401 }))
      await vi.advanceTimersByTimeAsync(0)
      expect(onError).toHaveBeenCalledTimes(i + 1)
    }
    await expect(first.ensureFreshToken()).rejects.toMatchObject({ code })
    expect(open).toHaveBeenCalledTimes(2)
    expect(adapter.mock.calls.map(([config]) => config.url)).toEqual(['/v1', '/api/auth/refresh'])
    expect(error).toHaveBeenCalledOnce()

    // 新发出的回放可再续期，重放时保留断点并重新获取凭据。
    expect(getAuthTransportContext().refreshAttemptId).toBe(first.refreshAttemptId + 1)
    adapter.mockImplementationOnce(async (config) => ({
      config,
      status: 200,
      statusText: 'OK',
      headers: {},
      data: { code: 200, data: { token: 'tok-b' } }
    }))
    open
      .mockResolvedValueOnce(new Response(null, { status: 401 }))
      .mockResolvedValueOnce(stream('data: [DONE]\n\n'))
    const onDone = vi.fn()
    await fetchAiChatReplay('s1', { onDone, onError }, '1')
    await vi.advanceTimersByTimeAsync(0)
    expect(onDone).toHaveBeenCalledOnce()
    expect(onError).toHaveBeenCalledTimes(2)
    expect(open).toHaveBeenCalledTimes(4)
    expect(open.mock.calls[2][1]?.headers).toMatchObject({ Authorization: 'tok-a' })
    expect(open.mock.calls[3][1]?.headers).toMatchObject({
      Authorization: 'tok-b',
      'Last-Event-ID': '1'
    })
    expect(adapter).toHaveBeenCalledTimes(3)
    expect(adapter.mock.calls[2][0].url).toBe('/api/auth/refresh')
    expect(getAuthTransportContext().credentialRevision).toBe(first.credentialRevision + 1)
    await vi.advanceTimersByTimeAsync(3001)
    expect(store.logOut).not.toHaveBeenCalled()
    expect(error).toHaveBeenCalledOnce()
  })

  it('迟到的 401 使用已轮换的令牌，第二次 401 不再重放', async () => {
    const first = Promise.withResolvers<Response>()
    open
      .mockReturnValueOnce(first.promise)
      .mockResolvedValueOnce(new Response(null, { status: 401 }))
    const onError = vi.fn()
    await consumeAiSse(endpoint, {}, { onError })
    store.setToken('tok-b')
    notifyCredentialRenewal()
    first.resolve(new Response(null, { status: 401 }))
    await vi.waitFor(() => expect(onError).toHaveBeenCalledOnce())
    expect(open).toHaveBeenCalledTimes(2)
    expect(open.mock.calls[1][1]?.headers).toMatchObject({ Authorization: 'tok-b' })
    expect(adapter).not.toHaveBeenCalled()
  })

  it.each(['session', 'manual'])('%s 中止立即取消挂起的流并释放锁', async (source) => {
    const cancel = vi.fn()
    const response = stream('data: v1\n\n', cancel)
    open.mockResolvedValue(response)
    const onChunk = vi.fn()
    const onDone = vi.fn()
    const onError = vi.fn()
    const onInterrupted = vi.fn()
    const controller = await consumeAiSse(endpoint, {}, { onChunk, onDone, onError, onInterrupted })
    await vi.waitFor(() => expect(onChunk).toHaveBeenCalledOnce())
    const signal = open.mock.calls[0][1]?.signal
    expect(signal?.aborted).toBe(false)
    if (source === 'session') resetSessionScope()
    else controller.abort()
    expect(signal?.aborted).toBe(true)
    expect(controller.signal.aborted).toBe(true)
    expect(onInterrupted).toHaveBeenCalledTimes(source === 'session' ? 1 : 0)
    expect(cancel).toHaveBeenCalledOnce()
    await vi.waitFor(() => expect(response.body?.locked).toBe(false))
    expect(onDone).not.toHaveBeenCalled()
    expect(onError).not.toHaveBeenCalled()
  })

  it('等待共享刷新时切换会话，不能用新会话凭据重放旧流', async () => {
    const pending = Promise.withResolvers<void>()
    const settled = Promise.withResolvers<void>()
    adapter.mockImplementation(async (config) => {
      await pending.promise
      settled.resolve()
      return {
        config,
        status: 200,
        statusText: 'OK',
        headers: {},
        data: { code: 200, data: { token: 'tok-b' } }
      }
    })
    open.mockResolvedValue(new Response(null, { status: 401 }))
    const onDone = vi.fn()
    const onError = vi.fn()
    const controller = await consumeAiSse(endpoint, {}, { onDone, onError })
    await vi.waitFor(() => expect(adapter).toHaveBeenCalledOnce())
    resetSessionScope()
    expect(controller.signal.aborted).toBe(true)
    pending.resolve()
    await settled.promise
    await new Promise((resolve) => setTimeout(resolve, 0))
    expect(open).toHaveBeenCalledOnce()
    expect(store.accessToken).toBe('tok-a')
    expect(onError).not.toHaveBeenCalled()
    expect(onDone).not.toHaveBeenCalled()
  })
})
