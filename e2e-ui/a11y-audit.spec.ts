/**
 * 无障碍（WCAG 2.0 / 2.1 / 2.2 AA）自动化审计：
 * - 登录页、工作台与核心系统页（用户管理 / 角色管理 / 操作日志）
 * - 使用 @axe-core/playwright 断言 0 critical / serious 违例
 * - 校验 P0-12 壳层地标、Skip Link、键盘聚焦退出登录、图标按钮语义与页签栏键盘化
 * 运行：pnpm exec playwright test -c playwright.ui.config.ts e2e-ui/a11y-audit.spec.ts --project=zh-light
 */
import { readFileSync } from 'node:fs'
import { resolve } from 'node:path'
import AxeBuilder from '@axe-core/playwright'
import { expect, type Page } from '@playwright/test'
import { mockAll, seedSession, test } from './support/session'

const AXE_TAGS = ['wcag2a', 'wcag2aa', 'wcag21aa', 'wcag22aa']

const VERSION =
  readFileSync(resolve(process.cwd(), '.env'), 'utf-8')
    .match(/^\s*VITE_VERSION\s*=\s*([^\s#]+)/m)?.[1]
    ?.trim() || '1.0.0'

async function seedAuthPrefs(page: Page, uiLang: string, uiTheme: string) {
  await page.addInitScript(
    ([v, lang, theme]) => {
      localStorage.setItem(
        `sys-v${v}-user`,
        JSON.stringify({ language: lang, info: {}, searchHistory: [] })
      )
      const key = `sys-v${v}-setting`
      const cur = JSON.parse(localStorage.getItem(key) || '{}')
      localStorage.setItem(
        key,
        JSON.stringify({ ...cur, systemThemeType: theme, systemThemeMode: theme })
      )
      localStorage.setItem('sys-version', v as string)
    },
    [VERSION, uiLang, uiTheme] as const
  )
}

async function mockAuthApis(page: Page) {
  const ok = (data: unknown) => ({
    status: 200,
    contentType: 'application/json',
    body: JSON.stringify({ code: 200, msg: 'ok', data })
  })
  await page.route(
    (u) => u.pathname.startsWith('/api/'),
    (r) => {
      const u = r.request().url()
      if (u.includes('/auth/captcha/config')) {
        return r.fulfill(ok({ enabled: false, type: 'SLIDER' }))
      }
      if (u.includes('/auth/social/sources')) {
        return r.fulfill(ok({ sources: [], mockEnabled: false }))
      }
      return r.fulfill(ok(null))
    }
  )
  await page.routeWebSocket(/\/api\/ws\//, () => {})
}

async function runAxeAudit(page: Page, label: string) {
  const results = await new AxeBuilder({ page }).withTags(AXE_TAGS).analyze()
  const blocking = results.violations.filter(
    (v) => v.impact === 'critical' || v.impact === 'serious'
  )
  if (results.violations.length > 0) {
    const summary = results.violations.map((v) => ({
      id: v.id,
      impact: v.impact,
      help: v.help,
      count: v.nodes.length,
      samples: v.nodes.slice(0, 3).map((n) => n.target.join(' '))
    }))
    console.log(`[axe:${label}] violations:`, JSON.stringify(summary, null, 2))
  } else {
    console.log(`[axe:${label}] 0 violations`)
  }
  expect(
    blocking,
    `[${label}] axe critical/serious violations:\n${JSON.stringify(
      blocking.map((v) => ({
        id: v.id,
        impact: v.impact,
        help: v.help,
        targets: v.nodes.slice(0, 5).map((n) => n.target.join(' '))
      })),
      null,
      2
    )}`
  ).toEqual([])
}

test('登录页：axe WCAG 2.2 AA 无 critical/serious 违例', async ({ page, uiLang, uiTheme }) => {
  await seedAuthPrefs(page, uiLang, uiTheme)
  await mockAuthApis(page)
  await page.goto('/#/auth/login')
  await expect(page.locator('.auth-shell')).toBeVisible({ timeout: 30_000 })
  await page.waitForTimeout(300)
  await runAxeAudit(page, `login-${uiLang}-${uiTheme}`)
})

test('工作台与壳层：地标、Skip Link、键盘退出登录、页签键盘化及 axe 审计', async ({
  page,
  uiLang,
  uiTheme
}) => {
  await seedSession(page, uiLang, uiTheme)
  await mockAll(page)
  await page.goto('/#/dashboard/console')
  await expect(page.locator('#app-header')).toBeVisible({ timeout: 30_000 })
  await expect(page.locator('#app-main')).toBeVisible({ timeout: 30_000 })
  await page.waitForTimeout(500)

  // 1. 地标同级互斥：<header id="app-header"> 与 <main id="app-main" tabindex="-1">
  const landmarks = await page.evaluate(() => {
    const header = document.getElementById('app-header')
    const main = document.getElementById('app-main')
    const nav = document.querySelector('#app-sidebar nav')
    return {
      headerTag: header?.tagName,
      mainTag: main?.tagName,
      mainTabIndex: main?.getAttribute('tabindex'),
      headerInsideMain: !!main?.contains(header),
      mainInsideHeader: !!header?.contains(main),
      hasSidebarNav: !!nav,
      sidebarNavLabel: nav?.getAttribute('aria-label') || ''
    }
  })
  expect(landmarks.headerTag).toBe('HEADER')
  expect(landmarks.mainTag).toBe('MAIN')
  expect(landmarks.mainTabIndex).toBe('-1')
  expect(landmarks.headerInsideMain).toBe(false)
  expect(landmarks.mainInsideHeader).toBe(false)
  expect(landmarks.hasSidebarNav).toBe(true)
  expect(landmarks.sidebarNavLabel.length).toBeGreaterThan(0)

  // 2. Skip Link 可聚焦且激活后聚焦 #app-main，不破坏 hash 路由
  const skipLink = page.locator('a.skip-to-main')
  const urlBefore = page.url()
  await skipLink.focus()
  await expect(skipLink).toBeVisible()
  await page.keyboard.press('Enter')
  await expect(page.locator('#app-main')).toBeFocused()
  expect(page.url()).toBe(urlBefore)

  // 3. 顶栏图标按钮不应使用技术图标名（如 ri:menu-2-fill）作为 aria-label
  const badLabels = await page.evaluate(() => {
    const btns = Array.from(document.querySelectorAll('#app-header button[aria-label]'))
    return btns
      .map((b) => b.getAttribute('aria-label') || '')
      .filter((l) => /^(ri|ep|mdi|fa|ant-design):/.test(l))
  })
  expect(badLabels).toEqual([])

  // 4. 用户菜单触发器为原生 <button>，Enter 打开弹窗并可聚焦退出登录按钮
  const userTrigger = page.locator('button.user-menu-trigger')
  await expect(userTrigger).toBeVisible()
  await userTrigger.focus()
  await page.keyboard.press('Enter')
  const logoutBtn = page.locator('.user-menu-popover button.log-out')
  await expect(logoutBtn).toBeVisible()
  await logoutBtn.focus()
  await expect(logoutBtn).toBeFocused()
  await page.keyboard.press('Escape')

  // 5. 页签栏 role="tablist"（aria-owns 仅关联 role="tab"，规避关闭按钮破坏 aria-required-children）/ roving tabindex / 关闭按钮 >= 24x24
  await page.goto('/#/system/user')
  const worktabList = page.locator('.worktab-bar [role="tablist"]')
  await expect(worktabList).toBeAttached({ timeout: 30_000 })
  // S06-P1-04：页签在路由异步解析完成后的 afterEach 中提交，等待新页签落盘后再采样
  await expect(page.locator('.worktab-bar [role="tab"]')).toHaveCount(2, { timeout: 30_000 })
  const tabInfo = await page.evaluate(() => {
    const tablist = document.querySelector('.worktab-bar [role="tablist"]')
    const ownedIds = (tablist?.getAttribute('aria-owns') || '').split(/\s+/).filter(Boolean)
    const tabs = Array.from(document.querySelectorAll('.worktab-bar [role="tab"]'))
    const closeBtns = Array.from(document.querySelectorAll('.worktab-bar button.worktab-close'))
    return {
      tabCount: tabs.length,
      allOwnedByTablist: tabs.every((t) => !!t.id && ownedIds.includes(t.id)),
      selectedCount: tabs.filter((t) => t.getAttribute('aria-selected') === 'true').length,
      tabIndex0Count: tabs.filter((t) => t.getAttribute('tabindex') === '0').length,
      closeSizes: closeBtns.map((b) => {
        const r = b.getBoundingClientRect()
        return {
          w: Math.round(r.width),
          h: Math.round(r.height),
          label: b.getAttribute('aria-label')
        }
      })
    }
  })
  expect(tabInfo.tabCount).toBeGreaterThanOrEqual(2)
  expect(tabInfo.allOwnedByTablist).toBe(true)
  expect(tabInfo.selectedCount).toBe(1)
  expect(tabInfo.tabIndex0Count).toBe(1)
  for (const s of tabInfo.closeSizes) {
    expect(s.w).toBeGreaterThanOrEqual(24)
    expect(s.h).toBeGreaterThanOrEqual(24)
    expect((s.label || '').length).toBeGreaterThan(0)
  }

  // 方向键切换页签焦点
  const activeTabBtn = page.locator('.worktab-bar [role="tab"][aria-selected="true"]')
  await activeTabBtn.focus()
  await page.keyboard.press('ArrowLeft')
  const focusedTab = await page.evaluate(() => document.activeElement?.getAttribute('role'))
  expect(focusedTab).toBe('tab')

  // 6. 对工作台与核心系统页跑 axe 扫描（先收集全部页面再断言，便于一次看清所有违例）
  const pageFailures: Record<string, unknown[]> = {}
  for (const route of [
    '/#/dashboard/console',
    '/#/system/user',
    '/#/system/role',
    '/#/system/log'
  ]) {
    await page.goto(route)
    await expect(page.locator('#app-main')).toBeVisible({ timeout: 30_000 })
    await page.waitForTimeout(400)
    const label = `${route.replace(/[^a-z0-9]/gi, '_')}-${uiLang}-${uiTheme}`
    const results = await new AxeBuilder({ page }).withTags(AXE_TAGS).analyze()
    const blocking = results.violations.filter(
      (v) => v.impact === 'critical' || v.impact === 'serious'
    )
    if (results.violations.length > 0) {
      console.log(
        `[axe:${label}] violations:`,
        JSON.stringify(
          results.violations.map((v) => ({
            id: v.id,
            impact: v.impact,
            help: v.help,
            count: v.nodes.length,
            samples: v.nodes.slice(0, 3).map((n) => n.target.join(' '))
          })),
          null,
          2
        )
      )
    } else {
      console.log(`[axe:${label}] 0 violations`)
    }
    if (blocking.length > 0) {
      pageFailures[route] = blocking.map((v) => ({
        id: v.id,
        impact: v.impact,
        help: v.help,
        targets: v.nodes.slice(0, 5).map((n) => n.target.join(' '))
      }))
    }
  }
  expect(
    pageFailures,
    `axe critical/serious violations:\n${JSON.stringify(pageFailures, null, 2)}`
  ).toEqual({})
})
