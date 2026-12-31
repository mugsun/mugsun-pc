import { onBeforeUnmount, onDeactivated, ref, type Ref } from 'vue'
import { cloneFormValue } from '@/utils/form/deepClone'

export interface DangerousActionPlanInput<TItem> {
  planId?: string
  targetLabel: string
  items: readonly TItem[]
}

export interface DangerousActionPlanSnapshot<TItem> {
  readonly planId: string
  readonly seq: number
  readonly targetLabel: string
  readonly frozenItems: readonly TItem[]
}

export interface DangerousActionContext {
  readonly planId: string
  readonly seq: number
  readonly targetLabel: string
}

export interface DangerousActionExecuteOptions<TItem> {
  batchSize?: number
  skip?: (item: TItem, index: number) => boolean
  context?: Partial<DangerousActionContext>
}

export interface DangerousActionResult<TItem> {
  succeeded: TItem[]
  failed: Array<{ item: TItem; error: unknown }>
  skipped: TItem[]
}

export type DangerousActionRunner<TItem> = (
  item: TItem,
  context: DangerousActionContext
) => Promise<void> | void

export interface DangerousActionPlan<TItem> {
  snapshot: Ref<DangerousActionPlanSnapshot<TItem> | null>
  executing: Ref<boolean>
  prepare: (plan: DangerousActionPlanInput<TItem>) => DangerousActionPlanSnapshot<TItem>
  execute: (
    runner: DangerousActionRunner<TItem>,
    options?: DangerousActionExecuteOptions<TItem>
  ) => Promise<DangerousActionResult<TItem>>
  invalidate: () => void
}

const freezeDeep = <T>(value: T, seen = new WeakSet<object>()): T => {
  if (value && typeof value === 'object') {
    const objectValue = value as object
    if (!seen.has(objectValue)) {
      seen.add(objectValue)
      Reflect.ownKeys(objectValue).forEach((key) => {
        const child = Reflect.get(objectValue, key)
        freezeDeep(child, seen)
      })
      Object.freeze(objectValue)
    }
  }
  return value
}

/** Freeze and execute a high-risk action plan exactly once per generation. */
export function useDangerousActionPlan<TItem>(): DangerousActionPlan<TItem> {
  const snapshot = ref<DangerousActionPlanSnapshot<TItem> | null>(
    null
  ) as Ref<DangerousActionPlanSnapshot<TItem> | null>
  const executing = ref(false)
  let seq = 0
  let consumedSeq = 0

  const prepare = (plan: DangerousActionPlanInput<TItem>): DangerousActionPlanSnapshot<TItem> => {
    seq += 1
    const frozenItems = cloneFormValue([...plan.items]) as TItem[]
    const next = freezeDeep({
      planId: plan.planId || `plan-${seq}`,
      seq,
      targetLabel: plan.targetLabel,
      frozenItems: freezeDeep(frozenItems)
    }) as DangerousActionPlanSnapshot<TItem>
    snapshot.value = next
    executing.value = false
    return next
  }

  const invalidate = () => {
    seq += 1
    snapshot.value = null
    executing.value = false
  }

  const execute = async (
    runner: DangerousActionRunner<TItem>,
    options: DangerousActionExecuteOptions<TItem> = {}
  ): Promise<DangerousActionResult<TItem>> => {
    const current = snapshot.value
    const empty: DangerousActionResult<TItem> = { succeeded: [], failed: [], skipped: [] }
    if (!current || current.seq === consumedSeq || executing.value) return empty

    const contextMatches =
      (!options.context?.planId || options.context.planId === current.planId) &&
      (options.context?.seq === undefined || options.context.seq === current.seq) &&
      (!options.context?.targetLabel || options.context.targetLabel === current.targetLabel)
    if (!contextMatches || current.seq !== seq) {
      return { succeeded: [], failed: [], skipped: [...current.frozenItems] }
    }

    consumedSeq = current.seq
    executing.value = true
    const result: DangerousActionResult<TItem> = { succeeded: [], failed: [], skipped: [] }
    const batchSize =
      Number.isInteger(options.batchSize) && (options.batchSize ?? 0) > 0 ? options.batchSize! : 1
    const items = current.frozenItems
    const context: DangerousActionContext = {
      planId: current.planId,
      seq: current.seq,
      targetLabel: current.targetLabel
    }

    try {
      for (let start = 0; start < items.length; start += batchSize) {
        const batch = items.slice(start, start + batchSize)
        for (let offset = 0; offset < batch.length; offset += 1) {
          const index = start + offset
          const item = batch[offset]
          if (options.skip?.(item, index)) {
            result.skipped.push(item)
            continue
          }
          if (seq !== current.seq || snapshot.value?.planId !== current.planId) {
            result.skipped.push(...items.slice(index))
            return result
          }
          try {
            await runner(item, context)
            result.succeeded.push(item)
          } catch (reason) {
            result.failed.push({ item, error: reason })
          }
        }
      }
      return result
    } finally {
      if (seq === current.seq) executing.value = false
    }
  }

  onDeactivated(invalidate)
  onBeforeUnmount(invalidate)

  return { snapshot, executing, prepare, execute, invalidate }
}
