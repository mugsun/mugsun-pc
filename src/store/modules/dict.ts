import { defineStore } from 'pinia'
import { reactive } from 'vue'
import { fetchDictBatch } from '@/api/dict'
import type { DictItem } from '@/utils/constants/dict'

/**
 * 字典运行时缓存：全局按字典码缓存字典项 + 并发去重（同码同时被多组件请求只发一次 HTTP）。
 *
 * - `dictData`：reactive 缓存，供 useDict/标签组件 computed 响应式取值
 * - `inflight`：在途请求登记，同 tick 内同码只发一次批量请求
 * - `ensure`：确保给定字典码已加载（缓存命中即跳过，未命中批量拉取）
 * - `evict/reload`：字典维护变更后失效/重载缓存，实现改值即时生效
 */
export const useDictStore = defineStore('dictStore', () => {
  /** 字典码 -> 字典项列表 */
  const dictData = reactive<Record<string, DictItem[]>>({})
  /** 字典码 -> 在途请求（不进持久化，纯内存去重） */
  const inflight = new Map<string, Promise<void>>()
  /** 同 tick 内待合并批量拉取的字典码队列（如多列 ArtDictTag 同帧挂载合并为 1 次 HTTP） */
  const pendingCodes = new Set<string>()
  let flushScheduled = false

  function flushPending(): void {
    flushScheduled = false
    const batch = Array.from(pendingCodes).filter((c) => c && !(c in dictData) && !inflight.has(c))
    pendingCodes.clear()
    if (batch.length === 0) return
    const promise = fetchDictBatch(batch)
      .then((map) => {
        // 仅当仍是本次请求的 owner 时写回，避免被 reload 触发的新请求结果覆盖（防陈旧覆盖）
        batch.forEach((c) => {
          if (inflight.get(c) === promise) dictData[c] = map?.[c] ?? []
        })
      })
      .catch(() => {
        // 失败不写占位缓存：保留 key 缺席，允许后续 ensure（重挂载/切换）重取，避免负缓存
      })
      .finally(() => {
        // 仅清理仍属于自己的在途登记，避免误删他人的令牌（防 reload 竞态）
        batch.forEach((c) => {
          if (inflight.get(c) === promise) inflight.delete(c)
        })
      })
    // 同步登记在途，杜绝同 tick 内重复请求
    batch.forEach((c) => inflight.set(c, promise))
  }

  /** 确保字典码已加载：过滤未缓存且未在途的码，同微任务合并为一次批量拉取 */
  function ensure(codes: string[]): void {
    let added = false
    for (const c of codes) {
      if (c && !(c in dictData) && !inflight.has(c) && !pendingCodes.has(c)) {
        pendingCodes.add(c)
        added = true
      }
    }
    if (!added || flushScheduled) return
    flushScheduled = true
    queueMicrotask(flushPending)
  }

  /** 取字典项列表（未加载返回空数组） */
  function getItems(code: string): DictItem[] {
    return dictData[code] ?? []
  }

  /** 按值匹配字典项（dictKey 与业务值按字符串比对） */
  function getItem(code: string, value: unknown): DictItem | undefined {
    const v = value == null ? '' : String(value)
    return getItems(code).find((it) => String(it.dictKey) === v)
  }

  /** 按值取字典标签（未命中原样返回值） */
  function getLabel(code: string, value: unknown): string {
    return getItem(code, value)?.dictValue ?? (value == null ? '' : String(value))
  }

  /** 失效指定字典码缓存 */
  function evict(code: string): void {
    delete dictData[code]
    inflight.delete(code)
    pendingCodes.delete(code)
  }

  /** 重载指定字典码（失效后立即重新拉取，供已挂载组件即时刷新） */
  function reload(code: string): void {
    evict(code)
    ensure([code])
  }

  /** 清空全部字典缓存与在途去重表（登出/切租户时防止跨租户字典标签串态） */
  function clear(): void {
    Object.keys(dictData).forEach((k) => {
      delete dictData[k]
    })
    inflight.clear()
    pendingCodes.clear()
  }

  return { dictData, ensure, getItems, getItem, getLabel, evict, reload, clear }
})
