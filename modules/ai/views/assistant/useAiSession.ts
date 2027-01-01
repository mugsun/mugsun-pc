import { nextTick, onActivated, onDeactivated, onScopeDispose, ref, watch, type Ref } from 'vue'
import type { AiId, AiSseHandlers } from '../../api'

export type GenerationState = 'generating' | 'success' | 'cancelled' | 'interrupted' | 'failed'
interface Message {
  pending?: boolean
  state?: GenerationState
  requestId?: string
}
type EndState = Exclude<GenerationState, 'generating'>

export function useAiSession<T extends Message>(
  activeId: Ref<AiId | null>,
  messages: Ref<T[]>,
  scrollBox: () => HTMLElement | null | undefined,
  stopRemote: (id: string) => Promise<unknown>,
  input?: Ref<string>
) {
  const historyLoading = ref(false)
  const historyError = ref(false)
  const streaming = ref(false)
  const cache = new Map<AiId | null, { rows: T[]; draft?: string; top?: number; error: boolean }>()
  let epoch = 0
  let active = true
  const preparing = ref(false)

  // 列表请求只受组件生命周期和后继请求约束，切换会话只影响自动选中。
  let listSeq = 0
  const sessionLoading = ref(false)
  const sessionListError = ref(false)
  async function refreshSessionList<R>(load: () => Promise<R>, apply: (page: R) => Promise<void>) {
    if (!active) return false
    const seq = ++listSeq
    const latest = () => active && seq === listSeq
    sessionLoading.value = true
    sessionListError.value = false
    let page: R
    try {
      page = await load()
    } catch {
      if (latest()) sessionListError.value = true
      return false
    } finally {
      if (latest()) sessionLoading.value = false
    }
    if (!latest()) return false
    await apply(page)
    return true
  }

  function invalidate() {
    epoch++
    preparing.value = false
  }

  // 旧会话的创建/重试请求结束时，不能解除新会话的发送锁。
  function beginPreparation() {
    const owns = current()
    preparing.value = true
    return () => {
      if (owns()) preparing.value = false
    }
  }
  const scrollLocked = ref(false)
  let lastTop = 0
  function onMessageScroll() {
    const box = scrollBox()
    if (!box) return
    const gap = box.scrollHeight - box.clientHeight - box.scrollTop
    if (gap <= 80) scrollLocked.value = false
    else if (box.scrollTop < lastTop) scrollLocked.value = true
    lastTop = box.scrollTop
  }

  // 流式回调与 DOM 更新之间仍可能发生滚动、切换会话或失活。
  function followStream() {
    if (scrollLocked.value) return
    const owns = current()
    void nextTick(() => {
      if (!owns() || scrollLocked.value) return
      const box = scrollBox()
      if (!box) return
      box.scrollTop = box.scrollHeight
      lastTop = box.scrollTop
    })
  }

  function resumeFollow() {
    scrollLocked.value = false
    followStream()
  }

  type Task = { msg: T; controller?: AbortController; remote: boolean }
  let task: Task | undefined

  function finish(owner: typeof task, state: EndState, stopServer = true) {
    if (!owner || task !== owner) return
    task = undefined
    owner.msg.pending = false
    owner.msg.state = state
    streaming.value = false
    if (state !== 'success') owner.controller?.abort()
    if (stopServer && (state === 'cancelled' || state === 'interrupted')) {
      if (owner.remote && owner.msg.requestId) void stopRemote(owner.msg.requestId).catch(() => {})
    }
  }
  const stopStream = () => finish(task, 'cancelled')
  const interrupt = () => finish(task, 'interrupted')

  function reset() {
    invalidate()
    lastTop = 0
    scrollLocked.value = false
    interrupt()
    historyLoading.value = false
    historyError.value = false
  }
  watch(
    activeId,
    (id, previous) => {
      cache.set(previous, {
        rows: messages.value,
        draft: input?.value,
        top: scrollBox()?.scrollTop,
        error: historyError.value
      })
      reset()
      const saved = cache.get(id)
      messages.value = saved?.rows || []
      historyError.value = saved?.error || false
      if (input) input.value = saved?.draft || ''
    },
    { flush: 'sync' }
  )

  function clear(id: AiId | null) {
    cache.delete(id)
    if (activeId.value === id) {
      reset()
      messages.value = []
    }
  }
  const current = () => {
    const id = activeId.value
    const seq = epoch
    return () => active && seq === epoch && activeId.value === id
  }

  async function history(id: AiId, load: () => Promise<T[]>) {
    if (!active || activeId.value !== id || streaming.value) return
    invalidate()
    const owns = current()
    historyLoading.value = true
    historyError.value = false
    try {
      const rows = await load()
      if (!owns()) return
      messages.value = rows
      await nextTick()
      if (!owns()) return
      const box = scrollBox()
      if (box) {
        box.scrollTop = cache.get(id)?.top ?? box.scrollHeight
        lastTop = box.scrollTop
        scrollLocked.value = box.scrollHeight - box.clientHeight - lastTop > 80
      }
    } catch {
      if (owns()) historyError.value = true
    } finally {
      if (owns()) historyLoading.value = false
    }
  }

  async function generate(
    msg: T,
    start: (handlers: AiSseHandlers) => Promise<AbortController>,
    handlers: AiSseHandlers,
    remote = true
  ) {
    if (!active || task || historyLoading.value || !messages.value.includes(msg)) return
    const owner: Task = { msg, remote }
    task = owner
    streaming.value = true
    msg.pending = true
    msg.state = 'generating'
    const guard =
      <Args extends unknown[]>(fn?: (...args: Args) => void) =>
      (...args: Args) => {
        if (task !== owner) return
        fn?.(...args)
        followStream()
      }
    const fail = guard((message: string) => {
      finish(owner, 'failed')
      handlers.onError?.(message)
    })
    try {
      const controller = await start({
        onChunk: guard(handlers.onChunk),
        onThink: guard(handlers.onThink),
        onRefs: guard(handlers.onRefs),
        onUsage: guard(handlers.onUsage),
        onEvent: guard(handlers.onEvent),
        onError: fail,
        onInterrupted: guard(() => {
          // 非主动断流不能当作完成，也不要停止服务端可能仍在生成的回答。
          finish(owner, 'interrupted', false)
          handlers.onInterrupted?.()
        }),
        onDone: guard((payload?: unknown) => {
          finish(owner, 'success')
          handlers.onDone?.(payload)
        })
      })
      if (task === owner) owner.controller = controller
      else controller.abort()
    } catch (error) {
      fail(error instanceof Error ? error.message : '')
    }
  }
  function suspend() {
    active = false
    listSeq++
    if (historyLoading.value) historyError.value = true
    invalidate()
    historyLoading.value = false
    interrupt()
  }
  onDeactivated(suspend)
  onActivated(() => {
    active = true
  })
  onScopeDispose(suspend)
  return {
    sessionLoading,
    sessionListError,
    refreshSessionList,
    preparing,
    beginPreparation,
    scrollLocked,
    onMessageScroll,
    resumeFollow,
    history,
    historyLoading,
    historyError,
    clear,
    current,
    generate,
    streaming,
    stopStream
  }
}
