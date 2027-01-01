import { describe, expect, it, vi } from 'vitest'
import { fetchAiChatReplay } from '../../../modules/ai/api'
import {
  createReplayChunkMerger,
  messageHandlers,
  replayDeltas,
  type ChatMsg
} from '../../../modules/ai/views/assistant/shared/chatMessages'

vi.mock('@/utils/http', () => ({
  default: {},
  getAuthTransportContext: () => ({
    baseURL: 'https://api.example.test',
    signal: new AbortController().signal,
    headers: {}
  })
}))
vi.mock('@/locales', () => ({ $t: (key: string) => key }))

describe('AI 回放 chunk 合并', () => {
  it('保留重复词、空白、标点和推理 token', () => {
    const merge = createReplayChunkMerger('')
    expect(['ha', 'ha', '!', ' ', 'ha'].map(merge).at(-1)).toBe('haha! ha')

    const think = createReplayChunkMerger('')
    expect(['if', 'if', ' ', 'code'].map(think).at(-1)).toBe('ifif code')
  })

  it('只消解已渲染前缀，不重复回放重叠部分', () => {
    const merge = createReplayChunkMerger('hello')
    expect(merge('he')).toBe('hello')
    expect(merge('llo')).toBe('hello')
    expect(merge('!')).toBe('hello!')
  })

  it('从重叠后缀恢复时，后续相同增量逐个保留', () => {
    const merge = createReplayChunkMerger('hello')
    expect(merge('lo')).toBe('hello')
    expect(merge('lo')).toBe('hellolo')
    expect(merge('lo')).toBe('hellololo')
  })

  it.each(['hello', 'aaa', 'ababa', '1. 1. 1.', '你好，世界。你好。', '哈哈哈', 'aabaaba'])(
    '%s 的任意回放起点和中断位置均没有中间重复字符',
    (initial) => {
      for (let start = 0; start <= initial.length; start++) {
        const overlap = initial.slice(start)
        const replay = overlap + '! !'
        const merge = createReplayChunkMerger(initial)
        for (let end = 1; end <= replay.length; end++) {
          const expected = initial + replay.slice(overlap.length, end)
          expect(merge(replay[end - 1])).toBe(expected)
          // 每个可能的停止点，连同该位置之前的所有两段切分。
          for (let split = 0; split <= end; split++) {
            const stopped = createReplayChunkMerger(initial)
            expect(stopped(replay.slice(0, split))).toBe(
              initial + replay.slice(overlap.length, split)
            )
            expect(stopped(replay.slice(split, end))).toBe(expected)
          }
        }
      }
    }
  )

  it('候选重叠被排除后完整释放新文本，并保留已确定的较短重叠', () => {
    const merge = createReplayChunkMerger('hello')
    expect(merge('l')).toBe('hello')
    expect(merge('!')).toBe('hellol!')
    const shorter = createReplayChunkMerger('aaba')
    expect(shorter('a')).toBe('aaba')
    expect(shorter('!')).toBe('aaba!')
  })

  it('普通流立即渲染，空增量不清掉断点，跳号后迟到的事件不能重复提交', () => {
    const msg: ChatMsg = { uid: 1, role: 'assistant', content: 'ababa' }
    const live = messageHandlers(msg, () => undefined)
    live.onChunk?.('a', '1')
    expect(msg.content).toBe('ababaa')
    live.onThink?.(' ')
    expect(msg.thinkContent).toBe(' ')
    live.onChunk?.('b', '2')
    live.onChunk?.('')
    expect(msg.lastEventId).toBe('2')
    const replay = replayDeltas(msg)
    replay.onChunk?.('b', '10')
    replay.onChunk?.('a', '3')
    replay.onThink?.('')
    expect(msg).toMatchObject({ content: 'ababaabb', lastEventId: '10' })
  })

  it('已有游标优先于文本匹配，跳过重复或倒序事件，保留相同的新 token', () => {
    const msg: ChatMsg = { uid: 1, role: 'assistant', content: '' }
    const live = messageHandlers(msg, () => undefined)
    live.onChunk?.('a', '1')
    live.onThink?.('a', '2')
    live.onChunk?.('a', '1')
    expect(msg).toMatchObject({ content: 'a', thinkContent: 'a', lastEventId: '2' })
    const replay = replayDeltas(msg)
    replay.onChunk?.('a', '1')
    replay.onThink?.('a', '2')
    expect(msg).toMatchObject({ content: 'a', thinkContent: 'a' })
    replay.onChunk?.('a', '3')
    replay.onChunk?.('a', '3')
    replay.onThink?.('a', '10')
    replay.onChunk?.('a', '9')
    expect(msg).toMatchObject({ content: 'aa', thinkContent: 'aa', lastEventId: '10' })
  })

  it('遇到部分重叠就中断时不保存未提交游标，下一次回放仍能补齐', () => {
    const msg: ChatMsg = { uid: 1, role: 'assistant', content: 'hello' }
    replayDeltas(msg).onChunk?.('l', '1')
    expect(msg.lastEventId).toBeUndefined()
    const replay = replayDeltas(msg)
    replay.onChunk?.('l', '1')
    replay.onChunk?.('o', '2')
    replay.onChunk?.('!', '3')
    expect(msg).toMatchObject({ content: 'hello!', lastEventId: '3' })
  })

  it.each([
    ['id: 2\nevent: chunk\ndata: o', 'hellolo', '2'],
    ['event: chunk\ndata: {"content":"o","offset":2}', 'hellolo', '2'],
    ['event: chunk\ndata: o', 'hello', undefined],
    ['id: 2\nevent: chunk\ndata: !', 'hellol!', '2']
  ])('ChatPanel 回放无编号 l 后收到 %s', async (frame, content, lastEventId) => {
    const msg: ChatMsg = { uid: 1, role: 'assistant', content: 'hello', lastEventId: '1' }
    const replay = replayDeltas(msg)
    const done = vi.fn(replay.onDone)
    const open = vi.fn().mockResolvedValue(
      new Response(`event: chunk\ndata: l\n\n${frame}\n\ndata: [DONE]\n\n`, {
        headers: { 'Content-Type': 'text/event-stream' }
      })
    )
    vi.stubGlobal('fetch', open)
    try {
      await fetchAiChatReplay('s1', { ...replay, onDone: done }, msg.lastEventId)
      await vi.waitFor(() => expect(done).toHaveBeenCalledOnce())
      expect(open.mock.calls[0][1].headers['Last-Event-ID']).toBe('1')
      expect(msg).toMatchObject({ content, lastEventId })
    } finally {
      vi.unstubAllGlobals()
    }
  })

  it('跳过重复游标，新游标立即提交同字增量和另一字段的待定文字', () => {
    const msg: ChatMsg = {
      uid: 1,
      role: 'assistant',
      content: 'hello',
      thinkContent: 'hello',
      lastEventId: '1'
    }
    const replay = replayDeltas(msg)
    replay.onChunk?.('l', '1')
    replay.onThink?.('l')
    replay.onChunk?.('o', '2')
    expect(msg).toMatchObject({ content: 'helloo', thinkContent: 'hellol', lastEventId: '2' })
  })

  it.each(['content', 'thinkContent'] as const)(
    '新游标结束两段重叠匹配，后续 %s 直接追加',
    (field) => {
      const msg: ChatMsg = {
        uid: 1,
        role: 'assistant',
        content: 'hello',
        thinkContent: 'hello',
        lastEventId: '1'
      }
      const replay = replayDeltas(msg)
      const numbered = field === 'content' ? replay.onThink : replay.onChunk
      const unnumbered = field === 'content' ? replay.onChunk : replay.onThink
      numbered?.('!', '2')
      unnumbered?.('lo')
      replay.onDone?.()
      expect(msg[field]).toBe('hellolo')
      expect(msg.lastEventId).toBeUndefined()
    }
  )

  it('空 id 清除续传位置，但本次回放不能再接受旧序号或重复序号', () => {
    const msg: ChatMsg = { uid: 1, role: 'assistant', content: 'hello', lastEventId: '2' }
    const replay = replayDeltas(msg)
    replay.onChunk?.('l', '')
    replay.onChunk?.('!', '1')
    replay.onChunk?.('!', '2')
    expect(msg.lastEventId).toBeUndefined()
    replay.onChunk?.('o', '3')
    expect(msg).toMatchObject({ content: 'hellolo', lastEventId: '3' })
    replay.onChunk?.('', '')
    replay.onChunk?.('o', '3')
    replay.onChunk?.('!', '4')
    expect(msg).toMatchObject({ content: 'hellolo!', lastEventId: '4' })
  })

  it('游标缺失时按文本回退，重新出现的游标不会丢弃待定文本', () => {
    const msg: ChatMsg = { uid: 1, role: 'assistant', content: 'hello', lastEventId: '1' }
    const replay = replayDeltas(msg)
    replay.onChunk?.('l')
    expect(msg.content).toBe('hello')
    replay.onChunk?.('!', '2')
    expect(msg).toMatchObject({ content: 'hellol!', lastEventId: '2' })
    replay.onChunk?.('!', '2')
    expect(msg.content).toBe('hellol!')
  })

  it('只在明确完成时释放未重叠的短文本，消去重复后缀并提交游标', () => {
    const msg: ChatMsg = { uid: 1, role: 'assistant', content: 'hello', thinkContent: 'aaa' }
    const replay = replayDeltas(msg)
    replay.onChunk?.('e', '1')
    replay.onThink?.('aa', '2')
    expect(msg).toMatchObject({ content: 'hello', thinkContent: 'aaa' })
    expect(msg.lastEventId).toBeUndefined()
    replay.onDone?.()
    expect(msg).toMatchObject({ content: 'helloe', thinkContent: 'aaa', lastEventId: '2' })
  })
})
