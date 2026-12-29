interface OfflineIconEntry {
  body?: string
}

interface OfflineIconAlias {
  parent?: string
}

export interface OfflineIconSet {
  prefix: string
  icons?: Record<string, OfflineIconEntry>
  aliases?: Record<string, OfflineIconAlias>
}

const riIcons = new Set<string>()
const riBodies = new Map<string, string>()

/** 注册离线图标集合到双态导航解析索引（在首屏挂载前由 iconify-loader 异步调用） */
export function registerOfflineIconSets(sets: readonly OfflineIconSet[]): void {
  for (const set of sets) {
    if (set.prefix !== 'ri') continue
    const icons = set.icons || {}
    const aliases = set.aliases || {}
    for (const [key, entry] of Object.entries(icons)) {
      riIcons.add(key)
      if (entry?.body) riBodies.set(key, entry.body)
    }
    for (const [key, alias] of Object.entries(aliases)) {
      riIcons.add(key)
      const parentBody = alias?.parent ? icons[alias.parent]?.body : undefined
      if (parentBody) riBodies.set(key, parentBody)
    }
  }
}

/**
 * 少数 Remix Icon 的 `-fill` 字形与 `-line` 完全字节等价（如 filter-3-line === filter-3-fill），
 * 激活态显式映射到视觉真正实心的同语义图标，确保选中态有清晰实心反馈。
 */
const ACTIVE_ICON_OVERRIDES: Record<string, string> = {
  'ri:filter-3-line': 'ri:filter-2-fill'
}

/** 获取离线 ri 图标的 SVG body，用于判定激活态是否具备真正可区分的实心字形 */
function getRiBody(icon: string): string | undefined {
  if (!icon.startsWith('ri:')) return undefined
  return riBodies.get(icon.slice(3))
}

/**
 * 导航双态图标解析：激活态自动将 Remix 线性图标（ri:*-line）切换为同系实心图标（ri:*-fill），
 * 并处理字形字节等价的特例（如 ri:filter-3-line -> ri:filter-2-fill）。
 * 仅在离线图标子集存在且与静息字形不同时才切换，确保 CSP 零外链且永不出现空白图标。
 */
export function resolveMenuIcon(icon: string | undefined, active: boolean): string {
  if (!icon) return ''
  if (!active || !icon.startsWith('ri:')) return icon

  const override = ACTIVE_ICON_OVERRIDES[icon]
  if (override && override.startsWith('ri:') && riIcons.has(override.slice(3))) {
    return override
  }

  if (!icon.endsWith('-line')) return icon
  const fillName = `${icon.slice(3, -5)}-fill`
  if (!riIcons.has(fillName)) return icon

  const lineBody = getRiBody(icon)
  const fillBody = riBodies.get(fillName)
  if (lineBody && fillBody && lineBody === fillBody) {
    return icon
  }

  return `ri:${fillName}`
}

/**
 * 判断激活态菜单图标是否需要启用实心徽章胶囊（.menu-icon--solid-badge）：
 * 适用于无 -fill 变体的单体架构图标（如 organization-chart / node-tree / hashtag / mind-map / flow-chart）
 * 以及 -line 与 -fill 字节等价且无独立实心替代的线性图标（如 ri:menu-line）。
 */
export function shouldUseActiveIconBadge(icon: string | undefined, active: boolean): boolean {
  if (!active || !icon) return false
  const resolved = resolveMenuIcon(icon, true)
  if (resolved === icon) return true
  const baseBody = getRiBody(icon)
  const resolvedBody = getRiBody(resolved)
  return !!(baseBody && resolvedBody && baseBody === resolvedBody)
}
