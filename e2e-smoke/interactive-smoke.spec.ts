import { expect, test, type Page } from '@playwright/test'

const BASE_URL = process.env.SMOKE_BASE_URL || 'http://localhost:3006'
const TENANT = process.env.SMOKE_TENANT || '000000'
const USERNAME = process.env.SMOKE_USER || 'admin'
const PASSWORD = process.env.SMOKE_PASS || '123456'

async function loginReal(page: Page) {
  await page.goto(`${BASE_URL}/#/auth/login`, { waitUntil: 'domcontentloaded' })
  const tenantInput = page
    .locator('input[placeholder*="租户"], input[placeholder*="Tenant"]')
    .first()
  if ((await tenantInput.count()) > 0 && (await tenantInput.isVisible().catch(() => false))) {
    await tenantInput.fill(TENANT)
  }
  await page
    .locator(
      'input[placeholder*="账号"], input[placeholder*="用户名"], input[placeholder*="Account"], input[placeholder*="username" i]'
    )
    .first()
    .fill(USERNAME)
  await page.locator('input[type="password"]').first().fill(PASSWORD)
  await page
    .locator('button[type="submit"], button:has-text("登录"), button:has-text("Login")')
    .first()
    .click()
  await expect(page).not.toHaveURL(/#\/auth\/login/, { timeout: 15_000 })
  await page.waitForLoadState('networkidle', { timeout: 8_000 }).catch(() => {})
}

test.describe('Interactive & Responsive Smoke（真链路交互 + 暗色模式 + 390px 窄屏）', () => {
  test('核心页真实检索、表单校验、/system/job 离线提示与多页零异常', async ({ page }) => {
    const consoleErrors: string[] = []
    const pageErrors: string[] = []
    page.on('console', (m) => {
      if (m.type() === 'error') consoleErrors.push(m.text())
    })
    page.on('pageerror', (e) => pageErrors.push(String(e)))

    await loginReal(page)

    // 1. 用户管理：搜索 admin → 校验行 → 打开新建弹窗空提交触发校验
    await page.goto(`${BASE_URL}/#/system/user`, { waitUntil: 'domcontentloaded' })
    await expect(page.locator('.user-page .el-table__row').first()).toBeVisible({ timeout: 15_000 })

    const usernameSearch = page
      .locator('.user-page input[placeholder*="账号"], .user-page input[placeholder*="用户名"]')
      .first()
    await expect(usernameSearch).toBeVisible({ timeout: 10_000 })
    await usernameSearch.fill('admin')
    await page
      .locator('.user-page button:has-text("查询"), .user-page button:has-text("搜索")')
      .first()
      .click()
    await page.waitForLoadState('networkidle', { timeout: 5_000 }).catch(() => {})
    await expect(page.locator('.user-page .el-table__body')).toContainText('admin')
    const resetBtn = page.locator('.user-page button:has-text("重置")').first()
    await expect(resetBtn).toBeVisible()
    await resetBtn.click()
    await page.waitForLoadState('networkidle', { timeout: 5_000 }).catch(() => {})

    // 打开新增用户弹窗 → 空提交 → 校验红字可见 → 关闭
    const addBtn = page.locator('.user-page button:has-text("新增")').first()
    await expect(addBtn).toBeVisible()
    await addBtn.click()
    const dialog = page.locator('.el-dialog:visible').last()
    await expect(dialog).toBeVisible({ timeout: 5_000 })
    await dialog.locator('.el-dialog__footer .el-button--primary').last().click()
    await expect(dialog.locator('.el-form-item__error').first()).toBeVisible({ timeout: 5_000 })
    await dialog.locator('.el-dialog__footer button').first().click()
    await expect(dialog).toBeHidden({ timeout: 5_000 })

    // 2. 定时任务页：PowerJob 离线时展示常驻 warning Alert 且不弹一闪而过的全局红框 toast
    await page.evaluate(() => {
      document
        .querySelectorAll('.el-message--error')
        .forEach((el) => el.setAttribute('data-seen', '1'))
    })
    await page.goto(`${BASE_URL}/#/system/job`, { waitUntil: 'domcontentloaded' })
    await page.waitForLoadState('networkidle', { timeout: 6_000 }).catch(() => {})
    await page.waitForTimeout(400)
    const jobPage = page.locator('.job-page')
    await expect(jobPage).toBeVisible({ timeout: 10_000 })
    const newErrorToasts = await page.locator('.el-message--error:not([data-seen="1"])').count()
    expect(newErrorToasts, '/system/job 不应弹瞬逝全局红框 toast').toBe(0)

    // 3. 多核心管理页抽检（角色、菜单、字典、部门）
    for (const path of ['/system/role', '/system/menu', '/system/dict', '/system/dept']) {
      await page.goto(`${BASE_URL}/#${path}`, { waitUntil: 'domcontentloaded' })
      await page.waitForLoadState('networkidle', { timeout: 6_000 }).catch(() => {})
      await expect(page.locator('.art-page-view').last()).toBeVisible({ timeout: 10_000 })
    }

    expect(pageErrors, `pageerror: ${pageErrors.join('\n')}`).toEqual([])
    expect(consoleErrors, `console.error: ${consoleErrors.join('\n')}`).toEqual([])
  })

  test('390px 窄屏视口与暗色模式零横向溢出、零脚本报错', async ({ browser }) => {
    const context = await browser.newContext({
      viewport: { width: 390, height: 844 },
      colorScheme: 'dark'
    })
    const page = await context.newPage()
    const consoleErrors: string[] = []
    const pageErrors: string[] = []
    page.on('console', (m) => {
      if (m.type() === 'error') consoleErrors.push(m.text())
    })
    page.on('pageerror', (e) => pageErrors.push(String(e)))

    // 检查登录页 390px 无横向溢出
    await page.goto(`${BASE_URL}/#/auth/login`, { waitUntil: 'domcontentloaded' })
    await page.waitForTimeout(400)
    const loginOverflow = await page.evaluate(() => ({
      scrollW: document.documentElement.scrollWidth,
      innerW: window.innerWidth
    }))
    expect(
      loginOverflow.scrollW,
      `登录页 390px 横向溢出：scrollWidth=${loginOverflow.scrollW} > innerWidth=${loginOverflow.innerW}`
    ).toBeLessThanOrEqual(loginOverflow.innerW + 2)

    await loginReal(page)

    const mobileRoutes = [
      '/dashboard/console',
      '/system/user',
      '/system/role',
      '/system/notice',
      '/system/log',
      '/system/message'
    ]
    const overflows: string[] = []
    for (const route of mobileRoutes) {
      await page.goto(`${BASE_URL}/#${route}`, { waitUntil: 'domcontentloaded' })
      await page.waitForLoadState('networkidle', { timeout: 6_000 }).catch(() => {})
      await page.waitForTimeout(400)
      const info = await page.evaluate(() => {
        const innerW = window.innerWidth
        const scrollW = document.documentElement.scrollWidth
        const offenders: string[] = []
        if (scrollW > innerW + 2) {
          for (const el of document.querySelectorAll('*')) {
            const r = el.getBoundingClientRect()
            if (r.width > 0 && r.right > innerW + 4) {
              const cls = typeof el.className === 'string' ? el.className.slice(0, 60) : ''
              offenders.push(`${el.tagName}.${cls}(right=${Math.round(r.right)})`)
              if (offenders.length >= 5) break
            }
          }
        }
        return { scrollW, innerW, offenders }
      })
      if (info.scrollW > info.innerW + 2) {
        overflows.push(
          `${route}: scrollWidth=${info.scrollW} > ${info.innerW} [${info.offenders.join(', ')}]`
        )
      }
    }

    await context.close()
    expect(pageErrors, `390px pageerror: ${pageErrors.join('\n')}`).toEqual([])
    expect(consoleErrors, `390px console.error: ${consoleErrors.join('\n')}`).toEqual([])
    expect(overflows, `390px 横向溢出页面：\n${overflows.join('\n')}`).toEqual([])
  })
})
