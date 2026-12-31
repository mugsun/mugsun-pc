import { onActivated, onBeforeUnmount, onDeactivated, onMounted, ref } from 'vue'
import { useIntervalFn } from '@vueuse/core'

/** Expiry badges need a fresh timestamp as soon as a cached page becomes visible. */
export function useApiKeyClock() {
  const clock = ref(Date.now())
  const tick = () => {
    clock.value = Date.now()
  }
  const { pause, resume, isActive } = useIntervalFn(tick, 30_000, { immediate: false })
  let disposed = false
  function start() {
    if (disposed || isActive.value) return
    tick()
    resume()
  }
  onMounted(start)
  onActivated(start)
  onDeactivated(pause)
  onBeforeUnmount(() => {
    disposed = true
    pause()
  })
  return clock
}
