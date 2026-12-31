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

  function finish(owner: typeof task, state: EndState) {
    if (!owner || task !== owner) return
    task = undefined
    owner.msg.pending = false
    owner.msg.state = state
    streaming.value = false
    if (state === 'cancelled' || state === 'interrupted') {
      owner.controller?.abort()
      if (owner.remote && owner.msg.requestId) void stopRemote(owner.msg.requestId).catch(() => {})
    }
  }
  const stopStream = () => finish(task, 'cancelled')
  const interrupt = () => finish(task, 'interrupted')

  function reset() {
    epoch++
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

  function clear(id: AiId) {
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
    const seq = ++epoch
    const owns = () => active && seq === epoch && id === activeId.value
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
    if (historyLoading.value) historyError.value = true
    epoch++
    historyLoading.value = false
    interrupt()
  }
  onDeactivated(suspend)
  onActivated(() => {
    active = true
  })
  onScopeDispose(suspend)
  return {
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
