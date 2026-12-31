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
      if (box) box.scrollTop = cache.get(id)?.top ?? box.scrollHeight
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
        if (task === owner) fn?.(...args)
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
  return { history, historyLoading, historyError, clear, current, generate, streaming, stopStream }
}
