import { StorageConfig } from '@/utils/storage/storage-config'
import { getCurrentSessionScope, isSessionTransitioning } from '@/utils/sessionScope'
import type { AppRouteRecord } from '@/types/router'
import type { WorktabState } from './modules/worktab'

export interface AccountOwner {
  tenantId: string | null
  userId: string
}

interface AccountSnapshot {
  owner: AccountOwner
  info: Partial<Api.Auth.UserInfo>
  searchHistory: AppRouteRecord[]
  worktab: WorktabState
}

export function accountOwner(info: Partial<Api.Auth.UserInfo>): AccountOwner | undefined {
  const userId = String(info.userId ?? '').trim()
  if (!userId) return
  return { tenantId: String(info.tenantId ?? '').trim() || null, userId }
}

export function sameOwner(a?: AccountOwner, b?: AccountOwner): boolean {
  return !!a && !!b && a.userId === b.userId && a.tenantId === b.tenantId
}

/** 持久键跟随已验证账户，异步操作还必须属于发起时的会话。 */
export function captureAccountScope(user: { readonly verifiedOwner?: AccountOwner }) {
  const scope = getCurrentSessionScope()
  const owner = user.verifiedOwner
  if (!owner || owner.tenantId !== scope.tenantId || isSessionTransitioning()) return null
  return {
    owner,
    isCurrent: () => scope.isCurrent() && sameOwner(owner, user.verifiedOwner),
    storageKey: (prefix: string, ...parts: string[]) =>
      `${prefix}:${JSON.stringify([owner.tenantId, owner.userId, ...parts])}`
  }
}

/** 账户快照整体读写。校验身份之前不读取，恢复时资料始终使用服务端的新值。 */
export function createAccountStorage() {
  const storage = sessionStorage
  const key = () => StorageConfig.generateStorageKey('account')
  function clear() {
    try {
      storage.removeItem(key())
    } catch {
      // 存储被禁用时只保留内存状态。
    }
  }

  function read(owner: AccountOwner): AccountSnapshot | undefined {
    try {
      const raw = storage.getItem(key())
      if (!raw) return
      const data: AccountSnapshot = JSON.parse(raw)
      if (
        sameOwner(owner, data.owner) &&
        sameOwner(owner, accountOwner(data.info)) &&
        Array.isArray(data.searchHistory) &&
        data.searchHistory.every((item) => item && typeof item.path === 'string' && item.meta) &&
        Array.isArray(data.worktab?.opened) &&
        data.worktab.opened.every((tab) => tab && typeof tab.path === 'string') &&
        Array.isArray(data.worktab.keepAliveExclude) &&
        data.worktab.keepAliveExclude.every((name) => typeof name === 'string') &&
        data.worktab.current &&
        typeof data.worktab.current === 'object' &&
        !Array.isArray(data.worktab.current)
      ) {
        return data
      }
    } catch {
      // 过期或损坏的快照不参与恢复。
    }
    clear()
  }

  function write(data: AccountSnapshot) {
    try {
      storage.setItem(key(), JSON.stringify(data))
    } catch {
      clear()
    }
  }

  return { clear, read, write }
}
