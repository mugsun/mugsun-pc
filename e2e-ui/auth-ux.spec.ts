/**
 * 授权页体验与稳定性守卫（零位移切换 / 动态副标题 / 暗色无缝底色 / 响应式无溢出 / 伴随页零报错）：
 * - mock /api/auth/captcha/config 与 /api/auth/social/sources，不解验证码、不依赖后端
 */
import { readFileSync } from 'node:fs'
import { resolve } from 'node:path'
import { expect, type Page } from '@playwright/test'
import { test } from './support/session'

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

function attachErrorCollector(page: Page) {
  const errors: string[] = []
  page.on('console', (msg) => {
    if (msg.type() === 'error') errors.push(`console.error: ${msg.text()}`)
  })
  page.on('pageerror', (err) => {
    errors.push(`pageerror: ${err.message}`)
  })
  return errors
}

test('登录页：账号/短信切换零位移、零 CLS、动态副标题与键盘漫游', async ({
  page,
  uiLang,
  uiTheme
}) => {
  const errors = attachErrorCollector(page)
  await seedAuthPrefs(page, uiLang, uiTheme)
  await mockAuthApis(page)

  await page.goto('/#/auth/login')
  await expect(page.locator('.auth-shell')).toBeVisible({ timeout: 30_000 })
  await expect(page.locator('.auth-seg')).toBeVisible()

  // 默认大厂左右分屏·大留白 + 零图片主题自适应微立体工作台插画 + 无假监控卡片
  await page.setViewportSize({ width: 1440, height: 900 })
  await expect(page.locator('.auth-shell.auth-shell--split')).toBeVisible()
  await expect(page.locator('.login-left-view.is-layout-split.is-pattern-grid')).toBeVisible()
  await expect(page.locator('.auth-hero-artwork')).toBeVisible()
  await expect(page.locator('.login-left-view img.stage-photo')).toHaveCount(0)
  await expect(page.locator('.showcase-card')).toHaveCount(0)

  // 等待进场动画落定
  await page.waitForTimeout(700)

  // 安装 CLS 观察器，仅统计 tab 切换阶段的 layout-shift
  await page.evaluate(() => {
    ;(window as unknown as { __authCls: number }).__authCls = 0
    const observer = new PerformanceObserver((list) => {
      for (const entry of list.getEntries()) {
        const shift = entry as PerformanceEntry & { value?: number; hadRecentInput?: boolean }
        if (!shift.hadRecentInput) {
          ;(window as unknown as { __authCls: number }).__authCls += shift.value || 0
        }
      }
    })
    observer.observe({ type: 'layout-shift', buffered: false })
  })

  const measure = () =>
    page.evaluate(() => {
      const title = document.querySelector('.title')?.getBoundingClientRect()
      const tabs = document.querySelector('.auth-seg')?.getBoundingClientRect()
      const form = document.querySelector('.form')?.getBoundingClientRect()
      const submitBtn = Array.from(document.querySelectorAll('.login-submit-btn')).find(
        (el) => getComputedStyle(el).display !== 'none'
      )
      const submitRect = submitBtn?.getBoundingClientRect()
      const subTitle = document.querySelector('.sub-title')?.textContent?.trim() || ''
      const surfaceEl = document.querySelector('.auth-shell--center .auth-card')
        ? document.querySelector('.auth-card')!
        : document.querySelector('.auth-right-panel')!
      const isCenter = Boolean(document.querySelector('.auth-shell--center'))
      const surfaceBg = getComputedStyle(surfaceEl).backgroundColor
      return {
        titleY: title?.y ?? 0,
        tabsY: tabs?.y ?? 0,
        tabsLeft: tabs?.left ?? 0,
        submitLeft: submitRect?.left ?? 0,
        formH: form?.height ?? 0,
        subTitle,
        isCenter,
        surfaceBg
      }
    })

  const before = await measure()
  const accountTab = page.locator('#auth-tab-account')
  const smsTab = page.locator('#auth-tab-sms')

  // 60fps 逐帧零抖动监测：切换期间除滑块外，所有元素 X/Y 位移必须 <= 0.5px
  await page.evaluate(() => {
    const sels = [
      '.auth-card',
      '.title',
      '.sub-title',
      '.auth-seg',
      '#auth-panel-account',
      '#auth-panel-sms',
      '.auth-shared-field',
      '.auth-meta-row',
      '.login-submit-wrap',
      '.register-hint'
    ]
    const w = window as unknown as {
      __rafDrift: Record<string, number>
      __rafBase: Record<string, { x: number; y: number }>
      __rafOn: boolean
      __startRaf: () => void
    }
    w.__rafDrift = {}
    w.__rafBase = {}
    for (const s of sels) {
      const r = document.querySelector(s)?.getBoundingClientRect()
      if (r) {
        w.__rafBase[s] = { x: r.x, y: r.y }
        w.__rafDrift[s] = 0
      }
    }
    w.__rafOn = true
    let count = 0
    const tick = () => {
      for (const s of sels) {
        const b = w.__rafBase[s]
        const r = document.querySelector(s)?.getBoundingClientRect()
        if (!b || !r) continue
        const d = Math.max(Math.abs(r.x - b.x), Math.abs(r.y - b.y))
        if (d > w.__rafDrift[s]) w.__rafDrift[s] = d
      }
      if (w.__rafOn && count++ < 40) requestAnimationFrame(tick)
    }
    requestAnimationFrame(tick)
  })

  await smsTab.click()
  await expect(smsTab).toHaveAttribute('aria-selected', 'true')
  await page.waitForTimeout(380)
  const rafDrift = await page.evaluate(() => {
    const w = window as unknown as { __rafOn: boolean; __rafDrift: Record<string, number> }
    w.__rafOn = false
    return w.__rafDrift
  })
  for (const [sel, drift] of Object.entries(rafDrift)) {
    expect(drift, `60fps drift on ${sel}`).toBeLessThanOrEqual(0.5)
  }

  const afterSms = await measure()
  const cls = await page.evaluate(() => (window as unknown as { __authCls: number }).__authCls)

  // 零位移 / 零高度抖动 / 零 CLS / 主按钮左缘严格对齐
  expect(Math.abs(afterSms.titleY - before.titleY)).toBeLessThanOrEqual(1)
  expect(Math.abs(afterSms.tabsY - before.tabsY)).toBeLessThanOrEqual(1)
  expect(Math.abs(afterSms.formH - before.formH)).toBeLessThanOrEqual(1)
  expect(Math.abs(before.submitLeft - before.tabsLeft)).toBeLessThanOrEqual(1)
  expect(Math.abs(afterSms.submitLeft - afterSms.tabsLeft)).toBeLessThanOrEqual(1)
  expect(cls).toBe(0)

  // 副标题随模式切换动态更新
  expect(afterSms.subTitle).not.toBe(before.subTitle)

  // 暗色模式表面不能退化为纯黑 rgb(0, 0, 0)
  if (uiTheme === 'dark') {
    expect(afterSms.surfaceBg).not.toBe('rgb(0, 0, 0)')
    expect(afterSms.surfaceBg).toBe(afterSms.isCenter ? 'rgb(17, 22, 34)' : 'rgb(14, 17, 24)')
  }

  // 键盘漫游：ArrowLeft 回到账号登录并聚焦对应 tab
  await smsTab.focus()
  await page.keyboard.press('ArrowLeft')
  await expect(accountTab).toHaveAttribute('aria-selected', 'true')
  await expect(accountTab).toBeFocused()

  // 右上角调色盘切换主题主色：验证 --el-color-primary 实时联动并恢复默认 #2B5AE0
  const getPrimary = () =>
    page.evaluate(() =>
      getComputedStyle(document.documentElement).getPropertyValue('--el-color-primary').trim()
    )
  const defaultPrimary = await getPrimary()
  await page.locator('.palette-btn').click()
  await page.locator('.color-dot[aria-label="#60C041"]').click()
  await expect.poll(getPrimary).toMatch(/#60c041|rgb\(96,\s*192,\s*65\)/i)
  await page.locator('.palette-btn').click()
  await page.locator('.color-dot[aria-label="#2B5AE0"]').click()
  if (defaultPrimary) {
    await expect.poll(getPrimary).toBe(defaultPrimary)
  }

  // 桌面与 390px 窄屏均无横向溢出
  const toolbar = [page.locator('.language-btn'), page.locator('.theme-btn')]
  for (const vp of [
    { width: 1440, height: 900 },
    { width: 1024, height: 768 },
    { width: 2560, height: 1440 },
    { width: 390, height: 844 }
  ]) {
    await page.setViewportSize(vp)
    await page.waitForTimeout(150)
    const overflow = await page.evaluate(
      () => document.documentElement.scrollWidth - window.innerWidth
    )
    expect(overflow, `viewport ${vp.width}x${vp.height}`).toBeLessThanOrEqual(0)
    if (vp.width === 1440) {
      for (const button of toolbar) {
        await expect(button).toHaveCSS('width', '32px')
        await expect(button).toHaveCSS('height', '32px')
      }
      for (const tab of [accountTab, smsTab]) await expect(tab).toHaveCSS('height', '34px')
    }

    // 只量控件根节点，图标和文字本身不必占满触控区域。
    if (vp.width === 390) {
      for (const control of [...toolbar, accountTab, smsTab]) {
        await expect(control).toBeVisible()
        await expect(control).toHaveCSS('user-select', 'none')
        const rect = await control.boundingBox()
        expect(rect?.width).toBeGreaterThanOrEqual(40)
        expect(rect?.height).toBeGreaterThanOrEqual(40)
      }
    }
  }

  expect(errors).toEqual([])
})

test('伴随页：注册与忘记密码正常渲染且零控制台报错', async ({ page, uiLang, uiTheme }) => {
  const errors = attachErrorCollector(page)
  await seedAuthPrefs(page, uiLang, uiTheme)
  await mockAuthApis(page)

  for (const route of ['/#/auth/register', '/#/auth/forget-password']) {
    await page.goto(route)
    await expect(page.locator('.auth-shell')).toBeVisible({ timeout: 30_000 })
    await expect(page.locator('.title')).toBeVisible()
    const overflow = await page.evaluate(
      () => document.documentElement.scrollWidth - window.innerWidth
    )
    expect(overflow, route).toBeLessThanOrEqual(0)
  }

  expect(errors).toEqual([])
})
