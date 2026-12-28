import { expect, test } from '@playwright/test'

const BASE_URL = process.env.SMOKE_BASE_URL || 'http://localhost:3006'
const TENANT = process.env.SMOKE_TENANT || '000000'
const USERNAME = process.env.SMOKE_USER || 'admin'
const PASSWORD = process.env.SMOKE_PASS || '123456'

test.describe('Big-Tech Features Smoke（真实前后端新特性实测）', () => {
  test('TraceId / 租户标 / 地标 / ⌘K / 快捷键 / URL同步 / 批量条 / 高危确认 / 未保存拦截 / 锁屏 / 打印', async ({
    page
  }) => {
    const consoleErrors: string[] = []
    const pageErrors: string[] = []
    const server5xx: string[] = []
    const traceIds: string[] = []

    page.on('console', (msg) => {
      if (msg.type() === 'error') consoleErrors.push(msg.text())
    })
    page.on('pageerror', (err) => pageErrors.push(String(err)))
    page.on('request', (req) => {
      if (req.url().includes('/api/')) {
        const tid = req.headers()['x-trace-id']
        if (tid) traceIds.push(tid)
      }
    })
    page.on('response', (res) => {
      if (res.status() >= 500) {
        server5xx.push(`${res.request().method()} ${res.url()} -> ${res.status()}`)
      }
    })

    // 1. 真实登录
    await page.goto(`${BASE_URL}/#/auth/login`, { waitUntil: 'networkidle' })
    const tenantInput = page
      .locator('input[placeholder*="租户"], input[placeholder*="Tenant"]')
      .first()
    if (await tenantInput.isVisible().catch(() => false)) {
      await tenantInput.fill(TENANT)
    }
    await page
      .locator(
        'input[placeholder*="账号"], input[placeholder*="用户名"], input[placeholder*="Account"]'
      )
      .first()
      .fill(USERNAME)
    await page.locator('input[type="password"]').first().fill(PASSWORD)
    await page.locator('.login-submit-btn:visible, button[type="submit"]:visible').first().click()
    await page.waitForURL(/#\/dashboard/, { timeout: 15_000 })
    await page.waitForLoadState('networkidle', { timeout: 8_000 }).catch(() => {})

    // 2. X-Trace-Id 全链路自动注入
    expect(traceIds.length, '真实 /api/ 请求应自动携带 X-Trace-Id').toBeGreaterThan(0)
    expect(traceIds[0]).toMatch(/^[A-Za-z0-9_-]{8,}$/)

    // 3. 顶栏常驻租户标识 + 地标同级互斥 + Skip Link
    await expect(page.locator('[data-testid="header-tenant-badge"]')).toBeVisible()
    const landmarks = await page.evaluate(() => {
      const header = document.querySelector('#app-header')
      const main = document.querySelector('#app-main')
      const skip = document.querySelector('.skip-to-main')
      return {
        hasHeader: header?.tagName === 'HEADER',
        hasMain: main?.tagName === 'MAIN',
        headerInsideMain: Boolean(header && main && main.contains(header)),
        hasSkip: Boolean(skip)
      }
    })
    expect(landmarks.hasHeader).toBe(true)
    expect(landmarks.hasMain).toBe(true)
    expect(landmarks.headerInsideMain).toBe(false)
    expect(landmarks.hasSkip).toBe(true)

    // 4. 点击搜索框或 Ctrl+K 打开命令面板 + 快捷动作 + 键盘导航零报错
    const topSearchBtn = page.getByRole('button', { name: /搜索/ }).first()
    await expect(topSearchBtn).toBeVisible()
    await page.waitForTimeout(300)
    await page.keyboard.press('Control+k')
    const searchInput = page.locator('.layout-search input, .search-modal input').first()
    if (!(await searchInput.isVisible().catch(() => false))) {
      await topSearchBtn.click()
    }
    await expect(searchInput).toBeVisible({ timeout: 5_000 })
    await expect(page.locator('[role="listbox"]')).toBeVisible()
    await searchInput.fill('用户')
    await page.waitForTimeout(450)
    await page.keyboard.press('ArrowDown')
    await page.keyboard.press('Escape')
    await expect(searchInput).toBeHidden({ timeout: 3_000 })

    // 5. 按 `?` 呼出快捷键速查窗 + Esc 关闭
    await page.locator('#app-main').click({ position: { x: 10, y: 10 } })
    await page.keyboard.press('?')
    const shortcutDialog = page.locator('.art-shortcut-dialog:visible')
    await expect(shortcutDialog).toBeVisible({ timeout: 5_000 })
    await page.keyboard.press('Escape')
    await expect(shortcutDialog).toBeHidden({ timeout: 3_000 })

    // 6. /system/user：URL 同步 + 刷新保留 + 批量条 + 高危输入确认 + 表单未保存拦截
    await page.goto(`${BASE_URL}/#/system/user`, { waitUntil: 'domcontentloaded' })
    await page.waitForSelector('.user-page .el-table__body-wrapper', { timeout: 10_000 })
    await page.waitForLoadState('networkidle', { timeout: 6_000 }).catch(() => {})

    // 筛选同步到 URL + 刷新保留 + 已选筛选 Chip 胶囊展示
    const filterInput = page.locator('.user-page .art-search-bar input[type="text"]').first()
    await filterInput.fill('admin')
    // 输入框聚焦时按 `?` 不应误唤起快捷键弹窗
    await filterInput.press('Shift+/')
    await expect(page.locator('.art-shortcut-dialog:visible')).toHaveCount(0)
    await filterInput.fill('admin')
    await page.locator('.user-page .art-search-bar button:has-text("查询")').first().click()
    await expect.poll(() => page.url(), { timeout: 5_000 }).toContain('admin')
    await page.reload({ waitUntil: 'domcontentloaded' })
    await page.waitForSelector('.user-page .el-table__body-wrapper', { timeout: 10_000 })
    expect(page.url()).toContain('admin')
    await expect(page.locator('.user-page .art-search-bar input[type="text"]').first()).toHaveValue(
      'admin'
    )
    await expect(page.locator('.user-page .art-search-bar').getByText('已选筛选')).toBeVisible()

    // 表单未保存离开拦截
    await page.locator('.user-page button:has-text("新增用户")').first().click()
    const userDialog = page.locator('.el-dialog:visible').first()
    await expect(userDialog).toBeVisible({ timeout: 5_000 })
    await userDialog.locator('input').first().fill('unsaved-check')
    await userDialog.locator('.el-dialog__headerbtn').first().click()
    const dirtyConfirm = page.locator('.el-message-box:visible').first()
    await expect(dirtyConfirm).toBeVisible({ timeout: 5_000 })
    await dirtyConfirm.locator('button:has-text("放弃修改")').first().click()
    await expect(userDialog).toBeHidden({ timeout: 3_000 })

    // 6b. /system/role：勾选非禁用行弹出 ArtBulkActionBar 并可一键取消
    await page.goto(`${BASE_URL}/#/system/role`, { waitUntil: 'domcontentloaded' })
    await expect(page.locator('.role-page:visible, .art-page-view:visible').first()).toBeVisible()
    await page.waitForSelector(
      '.art-page-view:not([style*="display: none"]) .el-table__body-wrapper',
      { timeout: 10_000 }
    )
    await page.waitForLoadState('networkidle', { timeout: 5_000 }).catch(() => {})
    const enabledCb = page.locator('.el-table__body .el-checkbox:not(.is-disabled):visible').first()
    if ((await enabledCb.count()) > 0) {
      await enabledCb.click()
      const bulkBar = page.locator('.art-bulk-action-bar:visible').first()
      await expect(bulkBar).toBeVisible({ timeout: 5_000 })
      await bulkBar.locator('button:has-text("取消选择")').click()
      await expect(bulkBar).toBeHidden({ timeout: 3_000 })
    }

    // 6c. /system/cache：高危 Type-to-Confirm 弹窗验证（不真删数据）
    await page.goto(`${BASE_URL}/#/system/cache`, { waitUntil: 'domcontentloaded' })
    await page
      .waitForSelector('.cache-page .el-table__body-wrapper, .cache-page button:visible', {
        timeout: 10_000
      })
      .catch(() => {})
    await page.waitForLoadState('networkidle', { timeout: 5_000 }).catch(() => {})
    const clearBtn = page
      .locator(
        'button:not([disabled]):has-text("清理"):visible, button:not([disabled]):has-text("清空"):visible'
      )
      .filter({ hasNotText: '清空全部' })
      .first()
    if ((await clearBtn.count()) > 0) {
      await clearBtn.click()
      const dangerDialog = page
        .locator('.art-danger-confirm-dialog:visible, .el-dialog:visible')
        .filter({ hasText: '请输入' })
        .first()
      await expect(dangerDialog).toBeVisible({ timeout: 5_000 })
      const confirmDangerBtn = dangerDialog.locator('button.el-button--danger').first()
      await expect(confirmDangerBtn).toBeDisabled()
      const expectedText = (
        await dangerDialog
          .locator('[data-testid="danger-confirm-target"], code')
          .first()
          .innerText()
      ).trim()
      await dangerDialog.locator('input').first().fill(expectedText)
      await expect(confirmDangerBtn).toBeEnabled()
      await dangerDialog.locator('button:has-text("取消")').first().click()
      await expect(dangerDialog).toBeHidden({ timeout: 3_000 })
    }

    // 7. @media print 打印样式验证
    await page.emulateMedia({ media: 'print' })
    const printState = await page.evaluate(() => {
      const sidebar = document.querySelector('#app-sidebar') as HTMLElement | null
      const header = document.querySelector('#app-header') as HTMLElement | null
      const main = document.querySelector('#app-main') as HTMLElement | null
      return {
        sidebarDisplay: sidebar ? getComputedStyle(sidebar).display : 'none',
        headerDisplay: header ? getComputedStyle(header).display : 'none',
        mainOverflow: main ? getComputedStyle(main).overflow : 'visible'
      }
    })
    expect(printState.sidebarDisplay).toBe('none')
    expect(printState.headerDisplay).toBe('none')
    expect(printState.mainOverflow).toBe('visible')
    await page.emulateMedia({ media: 'screen' })

    // 8. Alt+L 触发锁屏弹窗验证 role="dialog" aria-modal="true"
    await page.locator('#app-main').click({ position: { x: 10, y: 10 } })
    await page.waitForTimeout(300)
    await page.keyboard.press('Alt+l')
    const lockDialog = page.locator('[role="dialog"][aria-modal="true"]:visible').first()
    await expect(lockDialog).toBeVisible({ timeout: 5_000 })
    await page.keyboard.press('Escape')

    // 零报错断言
    expect(server5xx, '不应出现 5xx 响应').toEqual([])
    expect(pageErrors, '不应出现未捕获页面异常').toEqual([])
    expect(consoleErrors, '控制台必须 0 error').toEqual([])
  })
})
