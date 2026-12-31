import {
  getCurrentInstance,
  getCurrentScope,
  onActivated,
  onDeactivated,
  onScopeDispose
} from 'vue'

/** 仅淘汰失效的校验或确认。已发送的操作必须等到请求结束，避免重新激活后重复写入。 */
export function createFlowActionLock() {
  const pending = new Map<string, { current?: () => boolean }>()
  let active = true
  if (getCurrentInstance()) {
    onDeactivated(() => {
      active = false
      for (const [key, owner] of pending) {
        if (owner.current) pending.delete(key)
      }
    })
    onActivated(() => {
      active = true
    })
  }
  if (getCurrentScope()) {
    onScopeDispose(() => {
      active = false
      pending.clear()
    })
  }

  function prepare(id: string | number, current?: () => boolean) {
    if (!active) return
    const key = String(id)
    const previous = pending.get(key)
    if (previous && (!previous.current || previous.current())) return
    const owner = { current }
    pending.set(key, owner)
    return {
      begin() {
        if (pending.get(key) !== owner || !owner.current?.()) return false
        owner.current = undefined
        return true
      },
      release() {
        if (pending.get(key) === owner) pending.delete(key)
      }
    }
  }

  const acquire = (id: string | number) => prepare(id)?.release
  return Object.assign(acquire, { prepare })
}
