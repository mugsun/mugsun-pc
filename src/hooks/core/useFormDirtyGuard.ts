/**
 * 全局表单未保存离开拦截（P0-11）
 *
 * - 模块级维护全局活跃脏表单集合，导出 `hasGlobalDirtyForm()` 并同步 `window.__MUGSUN_HAS_DIRTY_FORM__`
 *   （供 `version-check.ts` 发版提示与会话续期协同判断）
 * - 基于稳定序列化快照比对当前模型值与基准态，避免键序差异导致的误判
 * - 提供 `markClean()`、`isDirty`、`confirmDiscard()`、`beforeClose(done)`
 * - 可选监听 `beforeunload` 与 `onBeforeRouteLeave`，作用域销毁时自动注销并减计数
 *
 * @module hooks/core/useFormDirtyGuard
 */
import {
  computed,
  getCurrentInstance,
  onScopeDispose,
  ref,
  toValue,
  watch,
  type ComputedRef,
  type MaybeRefOrGetter,
  type WatchSource
} from 'vue'
import { ElMessageBox } from 'element-plus'
import { onBeforeRouteLeave } from 'vue-router'
import i18n from '@/locales'

declare global {
  interface Window {
    __MUGSUN_HAS_DIRTY_FORM__?: boolean
  }
}

const dirtyFormIds = new Set<symbol>()

function syncGlobalDirtyFlag(): void {
  if (typeof window !== 'undefined') {
    window.__MUGSUN_HAS_DIRTY_FORM__ = dirtyFormIds.size > 0
  }
}

/** 当前是否存在任意处于未保存修改态的受守卫表单 */
export function hasGlobalDirtyForm(): boolean {
  return dirtyFormIds.size > 0
}

/** 内部/单测辅助：获取当前脏表单数量 */
export function getGlobalDirtyFormCount(): number {
  return dirtyFormIds.size
}

function translateWithFallback(
  key: string,
  fallback: string,
  named?: Record<string, unknown>
): string {
  const globalI18n = i18n?.global as
    | {
        te?: (k: string) => boolean
        t?: (k: string, params?: Record<string, unknown>) => string
      }
    | undefined
  if (globalI18n?.te?.(key) && globalI18n.t) {
    return named ? globalI18n.t(key, named) : globalI18n.t(key)
  }
  return fallback
}

function normalizeForSerialize(value: unknown, seen: WeakSet<object>): unknown {
  // 保留响应式代理读取，确保 Vue computed() 能完整追踪嵌套属性/数组/集合变更
  const raw = value

  if (raw === null || raw === undefined) return raw
  if (typeof raw === 'number') {
    if (Number.isNaN(raw)) return '__NaN__'
    if (!Number.isFinite(raw)) return raw > 0 ? '__Infinity__' : '__-Infinity__'
    return Object.is(raw, -0) ? 0 : raw
  }
  if (typeof raw === 'bigint') return `__BigInt__:${raw.toString()}`
  if (typeof raw === 'symbol' || typeof raw === 'function') return undefined
  if (typeof raw !== 'object') return raw

  if (raw instanceof Date) {
    return Number.isNaN(raw.getTime()) ? '__InvalidDate__' : `__Date__:${raw.toISOString()}`
  }
  if (raw instanceof RegExp) {
    return `__RegExp__:${raw.toString()}`
  }

  if (seen.has(raw)) {
    return '__Circular__'
  }
  seen.add(raw)

  if (Array.isArray(raw)) {
    const arr = raw.map((item) => normalizeForSerialize(item, seen))
    seen.delete(raw)
    return arr
  }

  if (raw instanceof Set) {
    const items = Array.from(raw, (item) => normalizeForSerialize(item, seen))
    seen.delete(raw)
    return { __Set__: items }
  }

  if (raw instanceof Map) {
    const entries = Array.from(raw.entries())
      .map(([k, v]) => [normalizeForSerialize(k, seen), normalizeForSerialize(v, seen)] as const)
      .sort(([ak], [bk]) => String(ak).localeCompare(String(bk)))
    seen.delete(raw)
    return { __Map__: entries }
  }

  const record = raw as Record<string, unknown>
  const sorted: Record<string, unknown> = Object.create(null)
  const keys = Object.keys(record).sort()
  for (const key of keys) {
    const normalized = normalizeForSerialize(record[key], seen)
    if (normalized !== undefined) {
      sorted[key] = normalized
    }
  }
  seen.delete(raw)
  return sorted
}

/** 稳定序列化：忽略对象键顺序与 undefined 属性，安全处理 Date/RegExp/Map/Set/响应式代理/循环引用 */
export function stableSerialize(value: unknown): string {
  try {
    return JSON.stringify(normalizeForSerialize(value, new WeakSet<object>())) ?? 'undefined'
  } catch {
    return String(value)
  }
}

export interface UseFormDirtyGuardOptions<T> {
  /** 是否启用守卫（弹窗场景可传 `() => props.visible`，默认 true） */
  enabled?: MaybeRefOrGetter<boolean>
  /** 是否自动注册路由离开守卫 `onBeforeRouteLeave`（默认 false） */
  watchRouteLeave?: boolean
  /** 是否自动注册浏览器刷新/关闭 `beforeunload` 守卫（默认 true） */
  watchBeforeUnload?: boolean
  /** 确认弹窗标题 */
  title?: string
  /** 确认弹窗正文 */
  message?: string
  /** 放弃修改按钮文案 */
  confirmButtonText?: string
  /** 继续编辑按钮文案 */
  cancelButtonText?: string
  /** 自定义序列化方法 */
  serialize?: (value: T) => string
}

export interface FormDirtyGuardResult<T> {
  /** 当前模型相对最近一次 `markClean` 快照是否存在未保存修改 */
  isDirty: ComputedRef<boolean>
  /** 记录当前值（或指定值）为干净基线快照 */
  markClean: (snapshotValue?: T) => void
  /** 若有未保存修改则弹窗确认；返回 true 表示允许离开/关闭 */
  confirmDiscard: () => Promise<boolean>
  /** 可直接绑定到 ElDialog / ElDrawer 的 `:before-close` */
  beforeClose: (done: () => void) => Promise<void>
  /** 主动清除脏态登记（例如弹窗已完成关闭） */
  resetGuard: () => void
}

function resolveSourceValue<T>(source: WatchSource<T> | MaybeRefOrGetter<T>): T {
  return toValue(source as MaybeRefOrGetter<T>)
}

export function useFormDirtyGuard<T>(
  modelSource: WatchSource<T> | MaybeRefOrGetter<T>,
  options: UseFormDirtyGuardOptions<T> = {}
): FormDirtyGuardResult<T> {
  const {
    enabled = true,
    watchRouteLeave = false,
    watchBeforeUnload = true,
    serialize = stableSerialize
  } = options

  const instanceId = Symbol('formDirtyGuard')
  let disposed = false
  let generation = 0
  const isEnabled = computed(() => Boolean(toValue(enabled)))
  const cleanSnapshot = ref<string>(serialize(resolveSourceValue(modelSource)))
  const isConfirming = ref(false)

  const currentSnapshot = computed(() => serialize(resolveSourceValue(modelSource)))
  const isDirty = computed(() => isEnabled.value && currentSnapshot.value !== cleanSnapshot.value)

  let unloadAttached = false

  const handleBeforeUnload = (event: BeforeUnloadEvent): void => {
    if (!isDirty.value) return
    event.preventDefault()
    event.returnValue = ''
  }

  const detachBeforeUnload = (): void => {
    if (unloadAttached && typeof window !== 'undefined') {
      window.removeEventListener('beforeunload', handleBeforeUnload)
      unloadAttached = false
    }
  }

  const attachBeforeUnload = (): void => {
    if (!watchBeforeUnload || unloadAttached || typeof window === 'undefined') return
    window.addEventListener('beforeunload', handleBeforeUnload)
    unloadAttached = true
  }

  const syncRegistration = (dirty: boolean): void => {
    if (disposed) return
    if (dirty) {
      dirtyFormIds.add(instanceId)
      attachBeforeUnload()
    } else {
      dirtyFormIds.delete(instanceId)
      detachBeforeUnload()
    }
    syncGlobalDirtyFlag()
  }

  const stopDirtyWatch = watch(
    isDirty,
    (dirty) => {
      // 停用、回滚或保存后即使重开相同内容，也不能复用原确认。
      if (!dirty) generation++
      syncRegistration(dirty)
    },
    { immediate: true, flush: 'sync' }
  )

  const markClean = (snapshotValue?: T): void => {
    generation++
    const nextValue = snapshotValue !== undefined ? snapshotValue : resolveSourceValue(modelSource)
    cleanSnapshot.value = serialize(nextValue)
    syncRegistration(isDirty.value)
  }

  const resetGuard = (): void => {
    generation++
    syncRegistration(false)
    cleanSnapshot.value = serialize(resolveSourceValue(modelSource))
  }

  const confirmDiscard = async (): Promise<boolean> => {
    if (disposed) return false
    if (!isDirty.value) return true
    if (isConfirming.value) return false
    const requestedGeneration = generation
    const snapshot = currentSnapshot.value

    isConfirming.value = true
    const title = options.title ?? translateWithFallback('common.dirtyGuard.title', '未保存的修改')
    const message =
      options.message ??
      translateWithFallback('common.dirtyGuard.message', '当前有未保存的修改，确定要放弃吗？')
    const confirmButtonText =
      options.confirmButtonText ?? translateWithFallback('common.dirtyGuard.discard', '放弃修改')
    const cancelButtonText =
      options.cancelButtonText ?? translateWithFallback('common.dirtyGuard.keepEditing', '继续编辑')

    try {
      await ElMessageBox.confirm(message, title, {
        confirmButtonText,
        cancelButtonText,
        type: 'warning',
        closeOnClickModal: false,
        distinguishCancelAndClose: true
      })
      // 等待用户确认时可能已切换记录、保存或卸载，旧确认不能丢弃新内容。
      return !disposed && requestedGeneration === generation && snapshot === currentSnapshot.value
    } catch {
      return false
    } finally {
      isConfirming.value = false
    }
  }

  const beforeClose = async (done: () => void): Promise<void> => {
    const before = generation
    const snapshot = currentSnapshot.value
    const allowed = await confirmDiscard()
    if (allowed && !disposed && before === generation && snapshot === currentSnapshot.value) {
      resetGuard()
      done()
    }
  }

  if (watchRouteLeave && getCurrentInstance()) {
    try {
      onBeforeRouteLeave(async () => {
        if (!isDirty.value) return true
        const allowed = await confirmDiscard()
        if (allowed) resetGuard()
        return allowed
      })
    } catch {
      // 非路由上下文（如孤立单测）下安全忽略
    }
  }

  onScopeDispose(() => {
    disposed = true
    stopDirtyWatch()
    dirtyFormIds.delete(instanceId)
    detachBeforeUnload()
    syncGlobalDirtyFlag()
  })

  return {
    isDirty,
    markClean,
    confirmDiscard,
    beforeClose,
    resetGuard
  }
}
