import { getCurrentScope, onScopeDispose, ref } from 'vue'

/** Independent request streams must have independent generations. */
export function useLatestRequest(loading = ref(false)) {
  let generation = 0
  let disposed = false
  const failed = ref(false)
  const active = () => !disposed

  function invalidate() {
    generation++
    loading.value = false
    failed.value = false
  }

  function begin(busy = false) {
    const ticket = ++generation
    loading.value = busy
    return () => !disposed && ticket === generation
  }

  async function load<T>(request: () => Promise<T>, apply: (data: T) => void) {
    if (disposed) return
    const current = begin(true)
    try {
      const data = await request()
      if (!current()) return
      apply(data)
      if (current()) failed.value = false
    } catch {
      if (current()) failed.value = true
    } finally {
      if (current()) loading.value = false
    }
  }

  if (getCurrentScope())
    onScopeDispose(() => {
      disposed = true
      invalidate()
    })

  return { active, begin, invalidate, load, loading, failed }
}
