import { computed, shallowRef } from 'vue'

/** 一个标签页内的一次会话快照。轮换令牌不会结束会话。 */
export interface SessionScope {
  readonly epoch: number
  readonly tenantId: string | null
  readonly sessionEstablishedAt: number
  readonly signal: AbortSignal
  readonly key: string
  readonly isCurrent: () => boolean
  readonly registerDisposer: (fn: () => void) => () => void
}

export interface SessionTransitionOptions {
  reason: string
  /** 省略与 null 均清空租户，禁止新登录沿用上一次身份。 */
  tenantId?: string | null
  establishedAt?: number
}

// 数字的 ES 模块实时绑定供旧调用方直接比较。仅在发布新快照时递增。
export let sessionEpoch = 0
let transitioning = false
const listeners = new Set<() => void>()

export function isSessionTransitioning(): boolean {
  return transitioning
}

function makeKey(epoch: number, tenantId: string | null) {
  return `s:${epoch}:t:${tenantId ?? ''}`
}

function runCleanup(fn: () => void): void {
  try {
    fn()
  } catch {
    // 单项清理失败不得阻断其他模块或登出导航。
  }
}

function createScope(epoch: number, tenantId: string | null, sessionEstablishedAt: number) {
  const controller = new AbortController()
  const disposers = new Set<{ active: boolean; fn: () => void }>()
  const isCurrent = () => epoch === sessionEpoch
  const scope: SessionScope = Object.freeze({
    epoch,
    tenantId,
    sessionEstablishedAt,
    signal: controller.signal,
    key: makeKey(epoch, tenantId),
    isCurrent,
    registerDisposer(fn: () => void) {
      // 异步获取资源时会话可能已经结束。立即释放，避免挂到下一代。
      if (!isCurrent()) {
        runCleanup(fn)
        return () => {}
      }
      const entry = { active: true, fn }
      disposers.add(entry)
      return () => {
        entry.active = false
        disposers.delete(entry)
      }
    }
  })
  return { scope, controller, disposers }
}

const active = shallowRef(createScope(sessionEpoch, null, Date.now()))

export function getCurrentSessionScope(): SessionScope {
  return active.value.scope
}

export const getSessionScope = getCurrentSessionScope
export const sessionScope = computed(getCurrentSessionScope)
export const sessionScopeKey = computed(() => sessionScope.value.key)
export const scopeKey = sessionScopeKey

/** 首次确认租户只替换快照。同代的请求、计时器和清理订阅继续有效。 */
export function bindSessionTenant(
  expectedEpoch: number,
  tenantId: string | null
): 'ok' | 'stale' | 'conflict' {
  const current = active.value
  const { scope } = current
  if (transitioning || expectedEpoch !== sessionEpoch || !scope.isCurrent()) return 'stale'
  const nextTenant = tenantId?.trim() || null
  if (scope.tenantId === nextTenant) return 'ok'
  if (scope.tenantId !== null) return 'conflict'
  active.value = {
    ...current,
    scope: Object.freeze({
      ...scope,
      tenantId: nextTenant,
      key: makeKey(expectedEpoch, nextTenant)
    })
  }
  // 同步观察者可能在发布新键时结束会话。
  return scope.isCurrent() ? 'ok' : 'stale'
}

/** 常驻模块的跨会话监听。临时资源优先使用快照上的 registerDisposer。 */
export function onSessionChange(listener: () => void): () => void {
  listeners.add(listener)
  return () => {
    listeners.delete(listener)
  }
}

export function transitionSessionScope({
  reason,
  tenantId,
  establishedAt = Date.now()
}: SessionTransitionOptions): SessionScope {
  if (transitioning) return getCurrentSessionScope()
  transitioning = true
  try {
    const previous = active.value
    const next = createScope(sessionEpoch + 1, tenantId?.trim() || null, establishedAt)
    const notify = [...listeners]
    // 同步 Vue 观察者、abort 监听器及清理函数均须看到新会话。
    sessionEpoch = next.scope.epoch
    active.value = next
    previous.controller.abort(reason)
    for (const entry of previous.disposers) {
      if (!entry.active) continue
      entry.active = false
      runCleanup(entry.fn)
    }
    previous.disposers.clear()
    for (const listener of notify) {
      if (listeners.has(listener)) runCleanup(listener)
    }
    return getCurrentSessionScope()
  } finally {
    transitioning = false
  }
}

/** 旧调用只要求失效，不代表切换租户。 */
export function advanceSessionEpoch(): void {
  transitionSessionScope({ reason: 'advance', tenantId: getCurrentSessionScope().tenantId })
}
