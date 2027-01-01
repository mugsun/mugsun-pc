export interface SseFrame {
  event: string
  data: string
  /** 本帧显式携带的游标。没有 id 的增量不能按上一个事件的 id 去重。 */
  id?: string
  lastEventId: string
}

/** CR、LF 和跨读取边界的 CRLF 都只结束一行。空行才提交，EOF 丢弃半帧。 */
export async function* readSseFrames(
  body: ReadableStream<Uint8Array>,
  signal: AbortSignal
): AsyncGenerator<SseFrame> {
  const reader = body.getReader()
  const decoder = new TextDecoder()
  let line = ''
  let afterCR = false
  let event = ''
  let data: string[] = []
  let id: string | undefined
  let lastEventId = ''
  // 自定义 fetch 的响应体可能没有绑定请求信号，主动唤醒挂起的 read。
  const cancel = () => void reader.cancel().catch(() => {})
  signal.addEventListener('abort', cancel, { once: true })
  try {
    while (!signal.aborted) {
      // 断开的响应体可能拒绝 read()，也可能直接 EOF。两种情况均未收到终止帧。
      let result: ReadableStreamReadResult<Uint8Array>
      try {
        result = await reader.read()
      } catch {
        return
      }
      const { value, done } = result
      const text = done
        ? decoder.decode(undefined, { stream: false })
        : decoder.decode(value, { stream: true })
      for (const char of text) {
        if (signal.aborted) return
        const skipLF = afterCR && char === '\n'
        afterCR = char === '\r'
        if (skipLF) continue
        if (!afterCR && char !== '\n') {
          line += char
          continue
        }
        if (!line) {
          if (id !== undefined) lastEventId = id
          // 仅 event/id 的块不派发消息。显式的空 data: 仍然是有效帧。
          if (data.length) {
            yield { event: event || 'message', data: data.join('\n'), id, lastEventId }
          }
          data = []
          event = ''
          id = undefined
          continue
        }
        const colon = line.indexOf(':')
        const field = colon < 0 ? line : line.slice(0, colon)
        let content = colon < 0 ? '' : line.slice(colon + 1)
        if (content.startsWith(' ')) content = content.slice(1)
        if (field === 'event') event = content
        else if (field === 'data') data.push(content)
        else if (field === 'id' && !content.includes('\0')) id = content
        line = ''
      }
      if (done) return
    }
  } finally {
    signal.removeEventListener('abort', cancel)
    void reader.cancel().catch(() => {})
    reader.releaseLock()
  }
}
