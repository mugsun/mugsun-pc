import { computed, onBeforeUnmount, onDeactivated, ref, type Ref } from 'vue'
import { cloneFormValue } from '@/utils/form/deepClone'

export type EntityEditSessionStatus = 'idle' | 'loading' | 'ready' | 'error' | 'submitting'

export type EntityLoader<TId, TData> = (targetId: TId, signal: AbortSignal) => Promise<TData>
export type EntitySaver<TId, TData> = (
  draft: TData,
  targetId: TId,
  signal: AbortSignal
) => Promise<unknown>

export interface EntityEditSession<TId, TData> {
  targetId: Ref<TId | null>
  status: Ref<EntityEditSessionStatus>
  baseline: Ref<TData | null>
  draft: Ref<TData | null>
  isDirty: Ref<boolean>
  canSubmit: Ref<boolean>
  error: Ref<unknown>
  open: (targetId: TId, loader: EntityLoader<TId, TData>) => Promise<void>
  submit: (saver: EntitySaver<TId, TData>) => Promise<boolean>
  close: () => void
  retry: () => Promise<void>
}

const equalValue = (
  left: unknown,
  right: unknown,
  seen = new WeakMap<object, WeakSet<object>>()
): boolean => {
  if (Object.is(left, right)) return true
  if (left === null || right === null || typeof left !== 'object' || typeof right !== 'object') {
    return false
  }
  if (left instanceof Date || right instanceof Date) {
    return left instanceof Date && right instanceof Date && left.getTime() === right.getTime()
  }
  const matches = seen.get(left) ?? new WeakSet<object>()
  if (matches.has(right)) return true
  matches.add(right)
  seen.set(left, matches)
  if (Array.isArray(left) || Array.isArray(right)) {
    if (!Array.isArray(left) || !Array.isArray(right) || left.length !== right.length) return false
    return left.every((item, index) => equalValue(item, right[index], seen))
  }
  const leftRecord = left as Record<string, unknown>
  const rightRecord = right as Record<string, unknown>
  const leftKeys = Object.keys(leftRecord)
  const rightKeys = Object.keys(rightRecord)
  return (
    leftKeys.length === rightKeys.length &&
    leftKeys.every(
      (key) =>
        Object.prototype.hasOwnProperty.call(rightRecord, key) &&
        equalValue(leftRecord[key], rightRecord[key], seen)
    )
  )
}

/** Edit dialog state with immutable baseline and generation-safe loading/submitting. */
export function useEntityEditSession<TId extends PropertyKey, TData>(): EntityEditSession<
  TId,
  TData
> {
  const targetId = ref<TId | null>(null) as Ref<TId | null>
  const status = ref<EntityEditSessionStatus>('idle')
  const baseline = ref<TData | null>(null) as Ref<TData | null>
  const draft = ref<TData | null>(null) as Ref<TData | null>
  const error = ref<unknown>(null)
  const isDirty = computed(() => !equalValue(draft.value, baseline.value))
  const canSubmit = computed(
    () => status.value === 'ready' && targetId.value !== null && draft.value !== null
  )

  let generation = 0
  let controller: AbortController | null = null
  let lastLoader: EntityLoader<TId, TData> | null = null

  const abort = () => {
    controller?.abort()
    controller = null
  }

  const open = async (nextTargetId: TId, loader: EntityLoader<TId, TData>): Promise<void> => {
    abort()
    const mine = ++generation
    const nextController = new AbortController()
    controller = nextController
    targetId.value = nextTargetId
    status.value = 'loading'
    error.value = null
    baseline.value = null
    draft.value = null
    lastLoader = loader

    try {
      const loaded = await loader(nextTargetId, nextController.signal)
      if (mine !== generation || nextController.signal.aborted || targetId.value !== nextTargetId) {
        return
      }
      baseline.value = cloneFormValue(loaded)
      draft.value = cloneFormValue(loaded)
      status.value = 'ready'
    } catch (reason) {
      if (mine !== generation || nextController.signal.aborted || targetId.value !== nextTargetId)
        return
      status.value = 'error'
      error.value = reason
    } finally {
      if (controller === nextController) controller = null
    }
  }

  const submit = async (saver: EntitySaver<TId, TData>): Promise<boolean> => {
    const id = targetId.value
    const currentDraft = draft.value
    if (!canSubmit.value || id === null || currentDraft === null) return false

    const mine = generation
    const submitController = new AbortController()
    controller = submitController
    status.value = 'submitting'
    error.value = null
    try {
      const submitted = cloneFormValue(currentDraft)
      await saver(cloneFormValue(submitted), id, submitController.signal)
      if (mine !== generation || targetId.value !== id || submitController.signal.aborted)
        return false
      baseline.value = submitted
      status.value = 'ready'
      return true
    } catch (reason) {
      if (mine !== generation || targetId.value !== id || submitController.signal.aborted)
        return false
      status.value = 'error'
      error.value = reason
      return false
    } finally {
      if (controller === submitController) controller = null
    }
  }

  const close = () => {
    abort()
    generation += 1
    targetId.value = null
    status.value = 'idle'
    error.value = null
    baseline.value = null
    draft.value = null
    lastLoader = null
  }

  const retry = async (): Promise<void> => {
    const id = targetId.value
    const loader = lastLoader
    if (id !== null && loader) await open(id, loader)
  }

  onDeactivated(close)
  onBeforeUnmount(close)

  return {
    targetId,
    status,
    baseline,
    draft,
    isDirty,
    canSubmit,
    error,
    open,
    submit,
    close,
    retry
  }
}
