import { onBeforeUnmount, onDeactivated, ref, type Ref } from 'vue'

export type AsyncSessionStatus = 'idle' | 'loading' | 'ready' | 'error'

export interface AsyncSessionContext<TKey> {
  readonly targetKey: TKey
  readonly seq: number
  readonly signal: AbortSignal
}

export interface AsyncSessionRunOptions<TData> {
  /** Keep the current data while a new target is loading. Defaults to false. */
  keepData?: boolean
  /** Optional success callback. It runs only for the current session. */
  onSuccess?: (data: TData) => void
}

export interface AsyncSession<TData, TKey> {
  status: Ref<AsyncSessionStatus>
  error: Ref<unknown>
  targetKey: Ref<TKey | null>
  seq: Ref<number>
  data: Ref<TData | null>
  stale: Ref<boolean>
  begin: (targetKey: TKey) => AsyncSessionContext<TKey>
  run: <TResult extends TData = TData>(
    targetKey: TKey,
    fn: (signal: AbortSignal) => Promise<TResult>,
    options?: AsyncSessionRunOptions<TResult>
  ) => Promise<TResult | undefined>
  invalidate: () => void
  reset: () => void
}

/**
 * A single-writer async state machine. Every new generation aborts and invalidates
 * the previous one, so late callbacks can never mutate the active session.
 */
export function useAsyncSession<TData = unknown, TKey extends PropertyKey = string>(): AsyncSession<
  TData,
  TKey
> {
  const status = ref<AsyncSessionStatus>('idle')
  const error = ref<unknown>(null)
  const targetKey = ref<TKey | null>(null) as Ref<TKey | null>
  const seq = ref(0)
  const data = ref<TData | null>(null) as Ref<TData | null>
  const stale = ref(false)
  let controller: AbortController | null = null

  const abortCurrent = () => {
    controller?.abort()
    controller = null
  }

  const begin = (nextTargetKey: TKey): AsyncSessionContext<TKey> => {
    abortCurrent()
    const nextSeq = seq.value + 1
    seq.value = nextSeq
    targetKey.value = nextTargetKey
    status.value = 'loading'
    error.value = null
    stale.value = true
    const nextController = new AbortController()
    controller = nextController
    return { targetKey: nextTargetKey, seq: nextSeq, signal: nextController.signal }
  }

  const run = async <TResult extends TData = TData>(
    nextTargetKey: TKey,
    fn: (signal: AbortSignal) => Promise<TResult>,
    options: AsyncSessionRunOptions<TResult> = {}
  ): Promise<TResult | undefined> => {
    const context = begin(nextTargetKey)
    if (!options.keepData) data.value = null

    try {
      const result = await fn(context.signal)
      if (seq.value !== context.seq || targetKey.value !== context.targetKey) return undefined
      data.value = result
      status.value = 'ready'
      stale.value = false
      options.onSuccess?.(result)
      return result
    } catch (reason) {
      if (seq.value !== context.seq || targetKey.value !== context.targetKey) return undefined
      if (context.signal.aborted) {
        status.value = 'idle'
        stale.value = true
        return undefined
      }
      status.value = 'error'
      error.value = reason
      stale.value = false
      return undefined
    } finally {
      if (seq.value === context.seq) controller = null
    }
  }

  const invalidate = () => {
    abortCurrent()
    seq.value += 1
    status.value = 'idle'
    error.value = null
    stale.value = true
  }

  const reset = () => {
    abortCurrent()
    seq.value += 1
    status.value = 'idle'
    error.value = null
    targetKey.value = null
    data.value = null
    stale.value = false
  }

  onDeactivated(invalidate)
  onBeforeUnmount(reset)

  return { status, error, targetKey, seq, data, stale, begin, run, invalidate, reset }
}
