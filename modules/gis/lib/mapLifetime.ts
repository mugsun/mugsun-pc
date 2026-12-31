import { onActivated, onBeforeUnmount, onDeactivated, onMounted } from 'vue'

/** KeepAlive calls both mounted and activated on first display. Start only once per visit. */
export function useActiveMap(boot: (current: () => boolean) => Promise<void>, release: () => void) {
  let generation = 0
  let active = false
  function start() {
    if (active) return
    active = true
    const visit = ++generation
    void boot(() => active && generation === visit)
  }
  function stop() {
    if (!active) return
    active = false
    release()
  }
  onMounted(start)
  onActivated(start)
  onDeactivated(stop)
  onBeforeUnmount(stop)
}

/** 资源按创建的逆序回收。初始化期间页面退出时，晚到的资源也立即回收。 */
export function createMapLifetime() {
  let disposed = false
  const releases = new Set<() => void>()
  function own(release: () => void) {
    if (disposed) release()
    else releases.add(release)
  }
  async function acquire<T extends { destroy(): void }>(promise: Promise<T>) {
    const resource = await promise
    own(() => resource.destroy())
    if (!disposed) return resource
  }
  function dispose() {
    if (disposed) return
    disposed = true
    for (const release of [...releases].reverse()) {
      try {
        release()
      } catch {
        /* 单个处理器异常不能阻止后续 Viewer 回收 */
      }
    }
    releases.clear()
  }
  return { own, acquire, dispose, alive: () => !disposed }
}

export function useMapLifetime() {
  const lifetime = createMapLifetime()
  onBeforeUnmount(lifetime.dispose)
  return lifetime
}

/** 每个 Viewer 独立队列。只合并同一代次和同一图层规格的加载。 */
export function createLayerQueue() {
  const pending = new Map<string, Promise<void>>()
  function run(key: string, load: () => Promise<void>) {
    const existing = pending.get(key)
    if (existing) return existing
    const job = load().finally(() => {
      if (pending.get(key) === job) pending.delete(key)
    })
    pending.set(key, job)
    return job
  }
  return { run, size: () => pending.size }
}
