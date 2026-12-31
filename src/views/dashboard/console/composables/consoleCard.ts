import { reactive, type InjectionKey, type ShallowRef } from 'vue'

// The changelog owns its request and can also run outside the workbench.
export type ChangelogRetry = (() => Promise<void>) | null
export const changelogRetryKey: InjectionKey<ShallowRef<ChangelogRetry>> = Symbol('changelogRetry')

// 每张卡片按上次成功时间独立过期。后台刷新不切回首屏骨架，不清除旧数据。
export const FRESH_MS = 30_000
export const cardState = () =>
  reactive({
    seq: 0,
    pending: false,
    failed: false,
    lastSuccess: null as number | null
  })
export type CardState = ReturnType<typeof cardState>

export const loadCard = async <T>(
  state: CardState,
  read: () => Promise<T>,
  apply: (data: T) => void
) => {
  const seq = ++state.seq
  state.pending = true
  try {
    const data = await read()
    if (seq !== state.seq) return
    apply(data)
    state.failed = false
    state.lastSuccess = Date.now()
  } catch {
    if (seq === state.seq) state.failed = true
  } finally {
    if (seq === state.seq) state.pending = false
  }
}
