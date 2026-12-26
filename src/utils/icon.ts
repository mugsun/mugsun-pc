import offlineIcons from '@/assets/icons/offline-icons.json'

const riIcons = new Set<string>()
for (const set of offlineIcons as unknown as Array<{
  prefix: string
  icons?: Record<string, unknown>
  aliases?: Record<string, unknown>
}>) {
  if (set.prefix !== 'ri') continue
  for (const key of Object.keys(set.icons || {})) riIcons.add(key)
  for (const key of Object.keys(set.aliases || {})) riIcons.add(key)
}

/**
 * 导航双态图标解析：激活态自动将 Remix 线性图标（ri:*-line）切换为同系实心图标（ri:*-fill）。
 * 仅在离线图标子集存在对应实心字形时才切换，确保 CSP 零外链且永不出现空白图标。
 */
export function resolveMenuIcon(icon: string | undefined, active: boolean): string {
  if (!icon) return ''
  if (!active || !icon.startsWith('ri:') || !icon.endsWith('-line')) return icon
  const fillName = `${icon.slice(3, -5)}-fill`
  return riIcons.has(fillName) ? `ri:${fillName}` : icon
}
