import fs from 'node:fs'
import path from 'node:path'
import { describe, expect, it, vi } from 'vitest'

vi.mock('@/locales', () => ({ $t: (key: string) => key }))
vi.mock('@/api/table-column', () => ({
  fetchGetTableColumn: vi.fn(),
  fetchSaveTableColumn: vi.fn(),
  fetchResetTableColumn: vi.fn()
}))

const { getColumnKey } = await import('@/hooks/core/useTableColumns')
const { mergePersistedColumns } = await import('@/hooks/core/useTableColumnPersist')
const { filterMenusByScheme } = await import('@/utils/topMenuFilter')

/**
 * 全仓 UI 一致性静态门禁：
 * 1. 所有表格操作列（<ElTableColumn ...operation/操作...>）内的 link/text ElButton 必须配语义图标，
 *    杜绝「有的页面有图标+文字、有的页面只有纯文字」的割裂感。
 * 2. 所有表格工具栏主新增按钮（data-gate-action="create" 且非 link/text）必须配前置图标。
 * 3. 核心表格与顶栏框架基线守卫：防标签/按钮省略号 CSS、羽化固定列阴影、零右缘悬浮遮挡、
 *    globalIndex 走 cleanColumnProps 且持久化列宽保底与固定列连续性。
 */
const root = path.resolve(__dirname, '../../..')

function collectVueFiles(dir: string, out: string[] = []): string[] {
  if (!fs.existsSync(dir)) return out
  for (const ent of fs.readdirSync(dir, { withFileTypes: true })) {
    if (ent.name === 'node_modules' || ent.name.startsWith('.')) continue
    const p = path.join(dir, ent.name)
    if (ent.isDirectory()) collectVueFiles(p, out)
    else if (ent.name.endsWith('.vue')) out.push(p)
  }
  return out
}

describe('全仓表格操作列与工具栏图标一致性门禁', () => {
  const files = [
    ...collectVueFiles(path.join(root, 'src/views')),
    ...collectVueFiles(path.join(root, 'modules'))
  ]

  it('所有模板表格操作列内的 link/text 按钮必须带统一语义图标', () => {
    const violations: string[] = []
    for (const f of files) {
      const src = fs.readFileSync(f, 'utf8')
      const rel = path.relative(root, f)
      const cols = src.matchAll(
        /<ElTableColumn([^>]*(?:operation|Operation|colOp|colAction|actions|操作)[^>]*)>([\s\S]*?)<\/ElTableColumn>/g
      )
      for (const m of cols) {
        const btns = m[2].matchAll(
          /<ElButton\b((?:[^>"']|"[^"]*"|'[^']*')*)>([\s\S]*?)<\/ElButton\s*>/g
        )
        for (const b of btns) {
          const attrs = b[1]
          const inner = b[2]
          if (!/\blink\b/.test(attrs) && !/\btext\b/.test(attrs)) continue
          const hasIcon =
            inner.includes('ArtSvgIcon') ||
            attrs.includes(':icon=') ||
            attrs.includes('icon=') ||
            inner.includes('<ElIcon') ||
            inner.includes('<el-icon')
          if (!hasIcon) {
            violations.push(`${rel}: ${inner.trim().slice(0, 48)}`)
          }
        }
      }
    }
    expect(violations).toEqual([])
  })

  it('所有独立/标准工具栏主新增按钮（data-gate-action="create"）必须带前置图标', () => {
    const violations: string[] = []
    for (const f of files) {
      const src = fs.readFileSync(f, 'utf8')
      const rel = path.relative(root, f)
      const btns = src.matchAll(
        /<ElButton\b((?:[^>"']|"[^"]*"|'[^']*')*data-gate-action="create"(?:[^>"']|"[^"]*"|'[^']*')*)>([\s\S]*?)<\/ElButton\s*>/g
      )
      for (const b of btns) {
        const attrs = b[1]
        const inner = b[2]
        if (/\blink\b/.test(attrs) || /\btext\b/.test(attrs)) continue
        const hasIcon =
          inner.includes('ArtSvgIcon') ||
          attrs.includes(':icon=') ||
          attrs.includes('icon=') ||
          inner.includes('<ElIcon') ||
          inner.includes('<el-icon')
        if (!hasIcon) {
          violations.push(`${rel}: ${inner.trim().slice(0, 48)}`)
        }
      }
    }
    expect(violations).toEqual([])
  })
})

describe('核心表格与顶栏无遮挡基线守卫', () => {
  it('el-ui.scss 必须具备标签/开关/行操作防省略号守卫与柔和羽化固定列梯度', () => {
    const css = fs.readFileSync(path.join(root, 'src/assets/styles/core/el-ui.scss'), 'utf8')
    expect(css).toContain('overflow: hidden;\n        text-overflow: clip;')
    expect(css).toContain('> .el-tag')
    expect(css).toContain('> .art-dict-tag')
    expect(css).toContain('> .art-status-tag')
    expect(css).toContain('> .art-http-method')
    expect(css).toContain('> .el-switch')
    expect(css).toContain('.art-table-action')
    expect(css).toContain('.el-button.is-link')
    expect(css).toContain('linear-gradient(')
    expect(css).toContain('--art-table-stripe-bg')
    expect(css).not.toContain('rgb(15 23 42 / 18%)')
  })

  it('AI 与帮助入口必须收敛至顶栏，彻底消除右缘悬浮 .help-trigger / 固定底右 .ai-fab', () => {
    const header = fs.readFileSync(
      path.join(root, 'src/components/core/layouts/art-header-bar/index.vue'),
      'utf8'
    )
    const help = fs.readFileSync(
      path.join(root, 'src/components/core/layouts/art-help-drawer/index.vue'),
      'utf8'
    )
    const aiHost = fs.readFileSync(
      path.join(root, 'modules/ai/views/shared/AiDrawerHost.vue'),
      'utf8'
    )
    expect(header).toContain('id="art-header-ai-slot"')
    expect(header).toContain("mittBus.emit('openHelp')")
    expect(help).not.toContain('class="help-trigger"')
    expect(help).toContain("mittBus.on('openHelp'")
    expect(aiHost).toContain('<Teleport')
    expect(aiHost).toContain('art-header-ai-slot')
    expect(aiHost).toContain('@closed="fabRef?.focus()"')
    expect(aiHost).not.toContain('bottom: 84px')
  })

  it('ArtTable globalIndex 走 cleanColumnProps，且 useTableColumns 注册 globalIndex', () => {
    const tableVue = fs.readFileSync(
      path.join(root, 'src/components/core/tables/art-table/index.vue'),
      'utf8'
    )
    expect(tableVue).toContain('v-if="col.type === \'globalIndex\'" v-bind="cleanColumnProps(col)"')
    expect(getColumnKey({ type: 'globalIndex' })).toBe('__globalIndex__')
  })

  it('mergePersistedColumns 对历史窄列宽保底 Math.max(saved, factory) 且保持固定列连续性', () => {
    const factory = [
      { type: 'selection' as const, width: 48, fixed: 'left' as const },
      { type: 'globalIndex' as const, width: 64, fixed: 'left' as const },
      { prop: 'username', label: '用户名', minWidth: 140, fixed: 'left' as const },
      { prop: 'createTime', label: '创建时间', width: 176 },
      { prop: 'email', label: '邮箱', minWidth: 160 },
      { prop: 'operation', label: '操作', width: 200, fixed: 'right' as const }
    ]
    const saved = [
      { key: 'username', visible: true, width: 90 },
      { key: 'email', visible: true, width: 220 },
      { key: 'createTime', visible: true, width: 130 },
      { key: 'operation', visible: true, width: 140 }
    ]
    const merged = mergePersistedColumns(saved, factory)
    expect(merged.map((c) => getColumnKey(c))).toEqual([
      '__selection__',
      '__globalIndex__',
      'username',
      'email',
      'createTime',
      'operation'
    ])
    const byKey = new Map(merged.map((c) => [getColumnKey(c), c]))
    expect(byKey.get('username')?.width).toBe(140)
    expect(byKey.get('email')?.width).toBe(220)
    expect(byKey.get('createTime')?.width).toBe(176)
    expect(byKey.get('operation')?.width).toBe(200)
  })
})

describe('路由容器原地更新、全局空态居中、资源卡片体系与双态菜单守卫', () => {
  it('ArtEmptyState 必须默认跨满 CSS Grid 全列、撑满纵向 Flex 剩余高度且宽度 100%', () => {
    const emptyVue = fs.readFileSync(
      path.join(root, 'src/components/core/others/art-empty-state/index.vue'),
      'utf8'
    )
    expect(emptyVue).toContain('flex: 1 0 auto;')
    expect(emptyVue).toContain('grid-column: 1 / -1;')
    expect(emptyVue).toContain('width: 100%;')
    expect(emptyVue).toContain('box-sizing: border-box;')
  })

  it('el-ui.scss 必须具备卡片/抽屉/独立表格空态的纵向居中全局防线', () => {
    const css = fs.readFileSync(path.join(root, 'src/assets/styles/core/el-ui.scss'), 'utf8')
    expect(css).toContain('.art-card:has(> .art-empty-state)')
    expect(css).toContain('.el-card > .el-card__body:has(> .art-empty-state)')
    expect(css).toContain('.el-drawer__body:has(> .art-empty-state)')
    expect(css).toContain('.el-table__body-wrapper .el-scrollbar__wrap:has(.el-table__empty-block)')
  })

  it('工作台列表卡、图表卡与更新日志卡必须纵向 Flex 等高居中，且全仓禁止 ElTable + 同级 ArtEmptyState 双重空态', () => {
    const consoleVue = fs.readFileSync(
      path.join(root, 'src/views/dashboard/console/index.vue'),
      'utf8'
    )
    const changelogVue = fs.readFileSync(
      path.join(root, 'src/views/dashboard/console/ChangelogCard.vue'),
      'utf8'
    )
    expect(consoleVue).toMatch(
      /\.list-card\s*\{[^}]*display:\s*flex;[^}]*flex-direction:\s*column;[^}]*height:\s*100%;/s
    )
    expect(consoleVue).toMatch(
      /\.chart-card\s*\{[^}]*display:\s*flex;[^}]*flex-direction:\s*column;[^}]*height:\s*100%;/s
    )
    expect(consoleVue).not.toContain('max-width: 1560px;')
    expect(consoleVue).toContain('data-test="hero-tenant-badge"')
    expect(consoleVue).toMatch(
      /\.notice-title-row\s*\{[^}]*display:\s*flex;[^}]*align-items:\s*flex-start;/s
    )
    expect(changelogVue).toMatch(/\.changelog-card\s*\{[^}]*height:\s*100%;/s)
    expect(changelogVue).toMatch(
      /\.changelog-body\s*\{[^}]*display:\s*flex;[^}]*flex-direction:\s*column;/s
    )
    expect(changelogVue).not.toContain('scene="empty-chart"')

    const allVueFiles = [
      ...collectVueFiles(path.join(root, 'src/views')),
      ...collectVueFiles(path.join(root, 'modules'))
    ]
    const doubleEmptyViolations: string[] = []
    for (const f of allVueFiles) {
      const src = fs.readFileSync(f, 'utf8')
      if (/<\/ElTable>\s*<ArtEmptyState(?![^>]*\bv-else\b)/.test(src)) {
        doubleEmptyViolations.push(path.relative(root, f))
      }
    }
    expect(doubleEmptyViolations).toEqual([])
  })

  it('ArtPageContent 必须按 route.path 建键，且路由守卫在同路径 query 切换时跳过进度条与滚顶', () => {
    const pageContent = fs.readFileSync(
      path.join(root, 'src/components/core/layouts/art-page-content/index.vue'),
      'utf8'
    )
    const beforeEach = fs.readFileSync(path.join(root, 'src/router/guards/beforeEach.ts'), 'utf8')
    const afterEach = fs.readFileSync(path.join(root, 'src/router/guards/afterEach.ts'), 'utf8')

    expect(pageContent).not.toContain(':key="route.fullPath"')
    expect((pageContent.match(/:key="route\.path"/g) || []).length).toBe(2)
    expect(beforeEach).toContain('to.path === from.path')
    expect(afterEach).toContain('to.path === from.path')
  })

  it('冻结资源卡片样式表 resource-card.scss 必须被主入口引入、覆盖核心契约且零 :deep()', () => {
    const indexScss = fs.readFileSync(path.join(root, 'src/assets/styles/index.scss'), 'utf8')
    const cardScss = fs.readFileSync(
      path.join(root, 'src/assets/styles/core/resource-card.scss'),
      'utf8'
    )

    expect(indexScss).toContain("@use './core/resource-card.scss';")
    expect(cardScss).not.toContain(':deep(')
    for (const token of [
      '.art-card-page',
      '.art-page-toolbar',
      '.art-page-toolbar__left',
      '.art-page-toolbar__right',
      '.art-card-grid',
      ':has(> .art-empty-state)',
      '.art-resource-card',
      '.art-resource-card__head',
      '.art-resource-card__icon',
      '.art-resource-card__title-wrap',
      '.art-resource-card__title',
      '.art-resource-card__sub',
      '.art-resource-card__tags',
      '.art-resource-card__desc',
      '.art-resource-card__meta',
      '.art-resource-card__meta-item',
      '.art-resource-card__footer',
      '.is-clickable',
      'var(--art-primary-text)'
    ]) {
      expect(cardScss, `resource-card.scss 缺少 ${token}`).toContain(token)
    }
  })

  it('侧边栏与水平菜单均必须接入 resolveMenuIcon 与实心徽章降级', () => {
    const sidebar = fs.readFileSync(
      path.join(
        root,
        'src/components/core/layouts/art-menus/art-sidebar-menu/widget/SidebarSubmenu.vue'
      ),
      'utf8'
    )
    const horizontal = fs.readFileSync(
      path.join(
        root,
        'src/components/core/layouts/art-menus/art-horizontal-menu/widget/HorizontalSubmenu.vue'
      ),
      'utf8'
    )

    expect(sidebar).toContain('resolveMenuIcon(')
    expect(sidebar).toContain('shouldUseActiveIconBadge(')
    expect(sidebar).toContain('menu-icon--solid-badge')
    expect(horizontal).toContain('resolveMenuIcon(')
    expect(horizontal).toContain('shouldUseActiveIconBadge(')
  })
})

describe('CSS3 兼容、Anti-AI-Slop 色板与菜单方案空值守卫', () => {
  it('vite.config.ts 必须启用 cssMinify: lightningcss 与 cssTarget，且保留 postcss 转换器', () => {
    const viteCfg = fs.readFileSync(path.join(root, 'vite.config.ts'), 'utf8')
    expect(viteCfg).toMatch(/cssMinify:\s*'lightningcss'/)
    expect(viteCfg).toMatch(/cssTarget:\s*\[[^\]]*'chrome100'[^\]]*'safari15\.4'[^\]]*\]/)
    expect(viteCfg).not.toMatch(/transformer:\s*'lightningcss'/)
  })

  it('compat-fallback.scss 必须存在、被 app.scss 引入且包含 color-mix() 降级声明', () => {
    const fallbackPath = path.join(root, 'src/assets/styles/core/compat-fallback.scss')
    expect(fs.existsSync(fallbackPath)).toBe(true)
    const fallback = fs.readFileSync(fallbackPath, 'utf8')
    expect(fallback).toContain('@supports not (color: color-mix(')
    const appScss = fs.readFileSync(path.join(root, 'src/assets/styles/core/app.scss'), 'utf8')
    expect(appScss).toContain("@use './compat-fallback.scss';")
  })

  it('业务与核心样式目录禁止残留 AI-Slop 紫/靛/品红/玫红硬编码色值', () => {
    const banned = /#(?:7c3aed|6366f1|4f46e5|db2777|a855f7|ec4899|ff3860)\b/gi
    const exts = new Set(['.vue', '.ts', '.tsx', '.js', '.jsx', '.css', '.scss'])
    const collectCodeFiles = (target: string, out: string[] = []): string[] => {
      if (!fs.existsSync(target)) return out
      const st = fs.statSync(target)
      if (st.isFile()) {
        if (exts.has(path.extname(target))) out.push(target)
        return out
      }
      for (const ent of fs.readdirSync(target, { withFileTypes: true })) {
        if (ent.name === 'node_modules' || ent.name.startsWith('.')) continue
        collectCodeFiles(path.join(target, ent.name), out)
      }
      return out
    }
    const scanTargets = [
      'src/config',
      'src/views',
      'src/components',
      'src/hooks',
      'src/assets/styles/core/app.scss',
      'modules'
    ].flatMap((rel) => collectCodeFiles(path.join(root, rel)))

    const violations: string[] = []
    for (const f of scanTargets) {
      const content = fs.readFileSync(f, 'utf8')
      const matches = content.match(banned)
      if (matches?.length) {
        violations.push(`${path.relative(root, f)}: ${[...new Set(matches)].join(', ')}`)
      }
    }
    expect(violations).toEqual([])
  })

  it('filterMenusByScheme 在 menuIds 缺失或为 null 时不崩溃且保留配置页入口', () => {
    const menus = [
      { id: '1', path: '/system', children: [{ id: '11', path: '/system/user' }] },
      { id: '2', path: '/system/top-menu' }
    ] as any[]
    expect(filterMenusByScheme(menus, undefined).map((m) => m.path)).toEqual(['/system/top-menu'])
    expect(filterMenusByScheme(menus, null).map((m) => m.path)).toEqual(['/system/top-menu'])
    expect(filterMenusByScheme(menus, ['11']).map((m) => m.path)).toEqual([
      '/system',
      '/system/top-menu'
    ])
  })

  it('新手关键路径防回退守卫：登录 submit 语义、注册协议链接外置、个人中心按权查角色、全局搜索序号防竞态', () => {
    const login = fs.readFileSync(path.join(root, 'src/views/auth/login/index.vue'), 'utf8')
    const register = fs.readFileSync(path.join(root, 'src/views/auth/register/index.vue'), 'utf8')
    const uc = fs.readFileSync(path.join(root, 'src/views/system/user-center/index.vue'), 'utf8')
    const gs = fs.readFileSync(
      path.join(root, 'src/components/core/layouts/art-global-search/index.vue'),
      'utf8'
    )
    expect((login.match(/native-type="submit"/g) || []).length).toBeGreaterThanOrEqual(2)
    expect(login).toContain('offset: 56')
    expect(register).not.toMatch(/<ElCheckbox\b[\s\S]*?<RouterLink\b[\s\S]*?<\/ElCheckbox>/)
    expect(uc).toContain('ROLE_LIST_ROLES')
    expect(gs).toContain('suggestSeq')
  })
})
