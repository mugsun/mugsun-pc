import fs from 'node:fs'
import path from 'node:path'
import { describe, expect, it } from 'vitest'
import offlineIcons from '@/assets/icons/offline-icons.json'
import {
  registerOfflineIconSets,
  resolveMenuIcon,
  shouldUseActiveIconBadge,
  type OfflineIconSet
} from '@/utils/icon'

registerOfflineIconSets(offlineIcons as unknown as OfflineIconSet[])

/**
 * CSP 下运行时不能请求 api.iconify.design：源码里用到的每个图标都必须在离线子集里，
 * 漏了就是空白图标。新增图标后运行 scripts/gen-offline-icons.mjs 重新生成。
 */
const root = path.resolve(__dirname, '../..')
const sets = offlineIcons as unknown as {
  prefix: string
  icons: Record<string, { body?: string }>
  aliases?: Record<string, { parent?: string }>
}[]
const prefixes = new Set(sets.map((s) => s.prefix))
const has = (prefix: string, name: string) => {
  const set = sets.find((s) => s.prefix === prefix)
  return !!set && (name in set.icons || name in (set.aliases || {}))
}
const riBodyOf = (name: string): string | undefined => {
  const set = sets.find((s) => s.prefix === 'ri')
  if (!set) return undefined
  if (set.icons[name]?.body) return set.icons[name].body
  const parent = set.aliases?.[name]?.parent
  return parent ? set.icons[parent]?.body : undefined
}

// 已知会被当成图标集前缀的写法：只有这些前缀才算图标；其余（update:modelValue 等）忽略
// 与 scripts/ci/check-offline-icons-vs-boot.sh 的 ICON_PREFIXES 对齐；改前缀两边一起改
const KNOWN_ICON_PREFIXES = new Set([
  ...prefixes,
  'mdi',
  'ep',
  'carbon',
  'tabler',
  'lucide',
  'material-symbols'
])
const re = /['"`]([a-z][a-z0-9]*(?:-[a-z0-9]+)*):([a-z0-9]+(?:-[a-z0-9]+)*)['"`]/g

function collect(dir: string, out: string[] = []): string[] {
  for (const ent of fs.readdirSync(dir, { withFileTypes: true })) {
    if (ent.name === 'node_modules' || ent.name.startsWith('.')) continue
    const p = path.join(dir, ent.name)
    if (ent.isDirectory()) collect(p, out)
    else if (/\.(vue|ts|tsx)$/.test(ent.name)) out.push(p)
  }
  return out
}

describe('离线图标子集', () => {
  it('源码里引用的图标都已收录（否则 CSP 下显示空白）', () => {
    const missing = new Set<string>()
    const files = [...collect(path.join(root, 'src')), ...collect(path.join(root, 'modules'))]
    for (const f of files) {
      const src = fs.readFileSync(f, 'utf8')
      for (const m of src.matchAll(re)) {
        if (!KNOWN_ICON_PREFIXES.has(m[1]) || m[2] === 'xxx') continue
        if (!has(m[1], m[2])) missing.add(`${m[1]}:${m[2]} (${path.relative(root, f)})`)
      }
    }
    expect([...missing]).toEqual([])
  })

  it('后端菜单种子图标（offline-icons.extra.txt）都已收录', () => {
    const extra = fs.readFileSync(path.join(root, 'scripts/offline-icons.extra.txt'), 'utf8')
    const missing = extra
      .split('\n')
      .map((l) => l.trim())
      .filter((l) => l && !l.startsWith('#'))
      .filter((l) => {
        const [p, n] = l.split(':')
        return !has(p, n)
      })
    expect(missing).toEqual([])
  })

  it('所有菜单与图标选择器的线性图标（ri:*-line）均具备有效激活态实心反馈', () => {
    const menuFiles = [
      ...collect(path.join(root, 'src/router')),
      ...collect(path.join(root, 'modules')).filter((f) => f.endsWith('routes.ts')),
      path.join(root, 'src/views/system/menu/modules/icon-selector.vue')
    ]
    const menuLineIcons = new Set<string>()
    for (const f of menuFiles) {
      if (!fs.existsSync(f)) continue
      const src = fs.readFileSync(f, 'utf8')
      for (const m of src.matchAll(re)) {
        if (m[1] === 'ri' && m[2].endsWith('-line')) {
          menuLineIcons.add(`ri:${m[2]}`)
        }
      }
    }
    const extraRaw = fs.readFileSync(path.join(root, 'scripts/offline-icons.extra.txt'), 'utf8')
    const menuSeedSection = extraRaw.split('# 侧边栏/顶栏激活态实心图标')[0] || ''
    for (const line of menuSeedSection.split('\n')) {
      const t = line.trim()
      if (t.startsWith('ri:') && t.endsWith('-line')) menuLineIcons.add(t)
    }

    const unresolved: string[] = []
    for (const icon of [...menuLineIcons].sort()) {
      const resolved = resolveMenuIcon(icon, true)
      const [prefix, name] = resolved.split(':')
      if (!has(prefix, name)) {
        unresolved.push(`${icon} -> missing ${resolved}`)
        continue
      }
      const lineBody = riBodyOf(icon.slice(3))
      const resolvedBody = riBodyOf(name)
      const hasDistinctFill =
        resolved !== icon && !!lineBody && !!resolvedBody && lineBody !== resolvedBody
      const fillTwin = `${icon.slice(3, -5)}-fill`
      const isByteIdenticalPair =
        has('ri', fillTwin) && !!lineBody && riBodyOf(fillTwin) === lineBody

      if (!hasDistinctFill && !(isByteIdenticalPair && shouldUseActiveIconBadge(icon, true))) {
        unresolved.push(`${icon} -> ${resolved} (missing -fill twin in offline-icons.json)`)
      }
    }
    expect(unresolved).toEqual([])

    // 关键回归点：节假日、AI/系统补齐项及漏斗实心替代
    expect(resolveMenuIcon('ri:calendar-line', true)).toBe('ri:calendar-fill')
    expect(resolveMenuIcon('ri:user-3-line', true)).toBe('ri:user-3-fill')
    expect(resolveMenuIcon('ri:chat-smile-ai-line', true)).toBe('ri:chat-smile-ai-fill')
    expect(resolveMenuIcon('ri:book-open-line', true)).toBe('ri:book-open-fill')
    expect(resolveMenuIcon('ri:file-text-line', true)).toBe('ri:file-text-fill')
    expect(resolveMenuIcon('ri:message-3-line', true)).toBe('ri:message-3-fill')
    expect(resolveMenuIcon('ri:filter-3-line', true)).toBe('ri:filter-2-fill')
    expect(shouldUseActiveIconBadge('ri:calendar-line', true)).toBe(false)
    expect(shouldUseActiveIconBadge('ri:filter-3-line', true)).toBe(false)
  })

  it('单体图标与字节等价图标仅在激活态启用实心徽章胶囊', () => {
    for (const icon of [
      'ri:organization-chart',
      'ri:node-tree',
      'ri:hashtag',
      'ri:mind-map',
      'ri:flow-chart',
      'ri:link',
      'ri:menu-line'
    ]) {
      expect(shouldUseActiveIconBadge(icon, true), `${icon} active`).toBe(true)
      expect(shouldUseActiveIconBadge(icon, false), `${icon} inactive`).toBe(false)
    }
    expect(resolveMenuIcon('ri:menu-line', true)).toBe('ri:menu-line')
    expect(shouldUseActiveIconBadge(undefined, true)).toBe(false)
  })
})
