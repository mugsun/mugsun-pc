/** 仅限当前页面，同一次登录内轮换令牌不改变版本。 */
export let sessionEpoch = 0

// 模块级缓存自行注册，用户 Store 无需反向引入按需加载的页面。
const resets = new Set<() => void>()

export function onSessionChange(reset: () => void): () => void {
  resets.add(reset)
  return () => {
    resets.delete(reset)
  }
}

export function advanceSessionEpoch(): void {
  sessionEpoch++
  resets.forEach((reset) => reset())
}
