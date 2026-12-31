import { onActivated, onDeactivated, onScopeDispose, ref, shallowRef, watch } from 'vue'

/** 单个结果槽。参数改变立即作废，旧请求连失败、收尾也不能覆盖新请求。 */
export function useTrackQuery(identity: () => string, clear?: () => void) {
  const loading = ref(false)
  const error = shallowRef<unknown>()
  let generation = 0
  let active = true
  let timer: ReturnType<typeof setTimeout> | undefined
  let refresh: (() => Promise<void>) | undefined
  let interval = 0
  let interrupted = false

  function invalidate() {
    generation++
    clearTimeout(timer)
    loading.value = false
    error.value = undefined
  }

  async function run<T>(
    request: () => Promise<T>,
    commit: (data: T) => void | Promise<void>,
    fail?: (error: unknown) => void
  ) {
    if (!active) return
    const key = identity()
    const seq = ++generation
    const current = () => active && seq === generation && identity() === key
    loading.value = true
    error.value = undefined
    try {
      const value = await request()
      if (current()) await commit(value)
    } catch (cause) {
      if (current()) {
        error.value = cause
        fail?.(cause)
      }
    } finally {
      if (current()) loading.value = false
    }
  }
  async function tick() {
    if (!active || !refresh || !identity()) return
    const pending = refresh()
    const seq = generation
    await pending
    if (active && seq === generation && interval) timer = setTimeout(tick, interval)
  }
  function auto(load: () => Promise<void>, delay = 0) {
    refresh = load
    interval = delay
    void tick()
  }
  watch(
    identity,
    () => {
      invalidate()
      clear?.()
      if (active) void tick()
      else interrupted = true
    },
    { flush: 'sync' }
  )
  onDeactivated(() => {
    interrupted = loading.value || !!interval
    active = false
    invalidate()
  })
  onActivated(() => {
    active = true
    if (interrupted) void tick()
    interrupted = false
  })
  onScopeDispose(() => {
    active = false
    invalidate()
  })
  return { loading, error, run, auto, invalidate }
}
