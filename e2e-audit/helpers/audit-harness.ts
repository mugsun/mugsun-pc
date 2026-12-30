import { execFileSync } from 'node:child_process'
import fs from 'node:fs'
import path from 'node:path'
import type { Browser, BrowserContext, Locator, Page } from '@playwright/test'
import { expect } from '@playwright/test'

export const BASE_URL = process.env.SMOKE_BASE_URL || 'http://localhost:3006'
const TENANT = process.env.SMOKE_TENANT || '000000'
const USERNAME = process.env.SMOKE_USER || 'admin'
const PASSWORD = process.env.SMOKE_PASS || '123456'

export const ARTIFACT_DIR = process.env.AUDIT_ARTIFACT_DIR || ''
export const COLLECT_MODE = process.env.AUDIT_COLLECT === '1'

const EXCEPTION_TEXT_RE =
  /抱歉，[您你]访问的页面不存在|无权访问该页面|服务器出错了|page you are trying to access does not exist|do not have permission to access this page|error on the server/i

const RAW_I18N_KEY_RE = /\b(?:pages|menus|topBar|table|common)\.[a-zA-Z0-9_]+\.[a-zA-Z0-9_.]+\b/g

export interface AuthSnapshot {
  storageState: Awaited<ReturnType<BrowserContext['storageState']>>
  sessionStorage: Record<string, string>
}

export interface ViewportCheckResult {
  label: string
  width: number
  height: number
  isDark: boolean
  scrollWidth: number
  innerWidth: number
  overflowOffenders: string[]
  headerClips: string[]
  emptyWhileLoading: boolean
  errorToasts: string[]
  brokenImages: string[]
  rawI18nKeys: string[]
  textLength: number
  hasVisualCanvas: boolean
  blankContent: boolean
}

export interface PageAuditSummary {
  id: number
  module: string
  slug: string
  route: string
  version: string
  startedAt: string
  finishedAt: string
  durationMs: number
  steps: string[]
  consoleErrors: string[]
  consoleWarnings: string[]
  pageErrors: string[]
  httpErrors: string[]
  bizErrors: string[]
  requestFailures: string[]
  exceptionPage?: string
  routeMismatch?: string
  viewportChecks: ViewportCheckResult[]
  interactionNotes: string[]
  interactionErrors: string[]
  keyframes: string[]
  videoPath?: string
  hardFailures: string[]
}

export interface PageAuditOptions {
  id: number
  module: string
  slug: string
  route: string
  version?: string
  /** 仅用于确知外部服务离线等场景，默认空，不静默放行异常 */
  allowedHttpPatterns?: RegExp[]
  allowedBizPatterns?: RegExp[]
}

/**
 * 在独立上下文中真实登录一次，抓取 localStorage + sessionStorage + cookies 快照。
 * 供同组内所有页面复用同一个 Sa-Token 会话，避免重复登录耗时与触发并发终端上限。
 */
export async function captureAuthSnapshot(browser: Browser): Promise<AuthSnapshot> {
  const context = await browser.newContext({
    viewport: { width: 1440, height: 900 },
    locale: 'zh-CN'
  })
  const page = await context.newPage()

  await page.goto(`${BASE_URL}/#/auth/login`, { waitUntil: 'domcontentloaded' })
  await page.waitForLoadState('networkidle', { timeout: 10_000 }).catch(() => {})

  const tenantInput = page
    .locator('input[placeholder*="租户"], input[placeholder*="Tenant"]')
    .first()
  if ((await tenantInput.count()) > 0 && (await tenantInput.isVisible().catch(() => false))) {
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

  await page.waitForURL(/#\/dashboard/, { timeout: 20_000 })
  await page.waitForLoadState('networkidle', { timeout: 10_000 }).catch(() => {})
  await page.waitForTimeout(800)

  const sessionStorageData = await page.evaluate(() => {
    const out: Record<string, string> = {}
    for (let i = 0; i < window.sessionStorage.length; i++) {
      const key = window.sessionStorage.key(i)
      if (key) out[key] = window.sessionStorage.getItem(key) || ''
    }
    return out
  })

  const storageState = await context.storageState()
  await context.close()

  return {
    storageState,
    sessionStorage: sessionStorageData
  }
}

export class PageAuditSession {
  readonly context: BrowserContext
  readonly page: Page
  readonly opts: Required<Pick<PageAuditOptions, 'id' | 'module' | 'slug' | 'route' | 'version'>> &
    PageAuditOptions
  readonly summary: PageAuditSummary

  private readonly pendingReads: Promise<void>[] = []
  private readonly rawVideoDir?: string
  private readonly startedMs: number
  private readonly framesDir?: string

  constructor(
    context: BrowserContext,
    page: Page,
    opts: PageAuditOptions,
    rawVideoDir?: string,
    framesDir?: string
  ) {
    this.context = context
    this.page = page
    this.opts = { ...opts, version: opts.version || 'v1' }
    this.rawVideoDir = rawVideoDir
    this.framesDir = framesDir
    this.startedMs = Date.now()
    this.summary = {
      id: opts.id,
      module: opts.module,
      slug: opts.slug,
      route: opts.route,
      version: this.opts.version,
      startedAt: new Date().toISOString(),
      finishedAt: '',
      durationMs: 0,
      steps: [],
      consoleErrors: [],
      consoleWarnings: [],
      pageErrors: [],
      httpErrors: [],
      bizErrors: [],
      requestFailures: [],
      viewportChecks: [],
      interactionNotes: [],
      interactionErrors: [],
      keyframes: [],
      hardFailures: []
    }
    this.attachListeners()
  }

  private attachListeners() {
    const allowedHttp = this.opts.allowedHttpPatterns || []
    const allowedBiz = this.opts.allowedBizPatterns || []

    this.page.on('console', (msg) => {
      const txt = msg.text().slice(0, 600)
      if (msg.type() === 'error') {
        this.summary.consoleErrors.push(txt)
      } else if (
        msg.type() === 'warning' &&
        /\[intlify\]|\[Vue warn\]|ECharts|Can't get DOM width|invalid/i.test(txt)
      ) {
        this.summary.consoleWarnings.push(txt)
      }
    })

    this.page.on('pageerror', (err) => {
      this.summary.pageErrors.push(String(err).slice(0, 600))
    })

    this.page.on('requestfailed', (req) => {
      const errText = req.failure()?.errorText || ''
      if (!/ERR_ABORTED/i.test(errText)) {
        this.summary.requestFailures.push(`${req.method()} ${req.url()} (${errText})`)
      }
    })

    this.page.on('response', (res) => {
      const url = res.url()
      const status = res.status()
      const ct = res.headers()['content-type'] || ''
      let pathname = url
      try {
        pathname = new URL(url).pathname
      } catch {
        /* ignore */
      }

      if (status >= 400) {
        const entryBase = `${res.request().method()} ${pathname} -> HTTP ${status}`
        if (allowedHttp.some((re) => re.test(entryBase) || re.test(url))) return
        if (ct.includes('application/json')) {
          const p = res
            .json()
            .then((body) => {
              const msg = body?.msg ? ` (${String(body.msg).slice(0, 120)})` : ''
              this.summary.httpErrors.push(`${entryBase}${msg}`)
            })
            .catch(() => {
              this.summary.httpErrors.push(entryBase)
            })
          this.pendingReads.push(p)
        } else {
          this.summary.httpErrors.push(entryBase)
        }
        return
      }

      if (url.includes('/api/') && ct.includes('application/json')) {
        const p = res
          .json()
          .then((body) => {
            if (
              status === 200 &&
              body &&
              (body.success === false ||
                (typeof body.code === 'number' && body.code !== 200 && body.code !== 0))
            ) {
              const entry = `${res.request().method()} ${pathname} -> biz code=${body.code} msg=${String(body.msg || '').slice(0, 120)}`
              if (!allowedBiz.some((re) => re.test(entry) || re.test(url))) {
                this.summary.bizErrors.push(entry)
              }
            }
          })
          .catch(() => {})
        this.pendingReads.push(p)
      }
    })
  }

  note(text: string) {
    this.summary.interactionNotes.push(text)
  }

  recordError(text: string) {
    this.summary.interactionErrors.push(text)
  }

  async goto(hashRoute = this.opts.route): Promise<void> {
    const cleanHash = hashRoute.startsWith('#') ? hashRoute : `#${hashRoute}`
    this.summary.steps.push(`goto ${cleanHash}`)
    await this.page.goto(`${BASE_URL}/${cleanHash}`, { waitUntil: 'domcontentloaded' })

    // 首帧微观测：页面挂载后立即抓一次是否「加载遮罩透出空态」
    await this.page.waitForTimeout(120)
    const earlyEmptyFlash = await this.page
      .evaluate(() => {
        const masks = Array.from(document.querySelectorAll('.el-loading-mask'))
        const anyMaskVisible = masks.some((m) => {
          const s = getComputedStyle(m)
          const r = m.getBoundingClientRect()
          return s.display !== 'none' && s.visibility !== 'hidden' && r.width > 0 && r.height > 0
        })
        if (!anyMaskVisible) return false
        const empties = Array.from(document.querySelectorAll('.el-table__empty-block, .el-empty'))
        return empties.some((e) => {
          const s = getComputedStyle(e)
          const r = e.getBoundingClientRect()
          return (
            s.display !== 'none' &&
            s.visibility !== 'hidden' &&
            Number(s.opacity) > 0.05 &&
            r.width > 0 &&
            r.height > 0
          )
        })
      })
      .catch(() => false)
    if (earlyEmptyFlash) {
      this.summary.interactionErrors.push('首帧加载遮罩期间透出空态文案/插画（伪空态闪现）')
    }

    await this.page.waitForLoadState('networkidle', { timeout: 10_000 }).catch(() => {})
    await this.page.waitForTimeout(600)

    const navState = await this.page.evaluate(() => ({
      hash: window.location.hash,
      bodyText: document.body.innerText || ''
    }))
    if (EXCEPTION_TEXT_RE.test(navState.bodyText)) {
      this.summary.exceptionPage = `页面呈现异常页文案（当前 hash=${navState.hash}）`
    }
    const expectedBase = cleanHash.split('?')[0]
    if (
      navState.hash !== expectedBase &&
      !navState.hash.startsWith(`${expectedBase}?`) &&
      !navState.hash.startsWith(`${expectedBase}/`)
    ) {
      this.summary.routeMismatch = `期望路由 ${expectedBase}，实际停留 ${navState.hash}`
    }
  }

  async captureKeyframe(name: string): Promise<string | undefined> {
    if (!this.framesDir) return undefined
    fs.mkdirSync(this.framesDir, { recursive: true })
    const safeName = name.replace(/[^a-zA-Z0-9_-]+/g, '-')
    const filePath = path.join(this.framesDir, `${safeName}.png`)
    await this.page.screenshot({ path: filePath, fullPage: false }).catch(() => {})
    if (fs.existsSync(filePath)) {
      this.summary.keyframes.push(filePath)
      return filePath
    }
    return undefined
  }

  async setTheme(target: 'light' | 'dark'): Promise<void> {
    this.summary.steps.push(`theme:${target}`)
    const currentDark = await this.page.evaluate(() =>
      document.documentElement.classList.contains('dark')
    )
    if ((target === 'dark') === currentDark) return

    const toggleBtn = this.page.locator('[data-testid="theme-toggle"]:visible').first()
    if ((await toggleBtn.count()) > 0) {
      await toggleBtn.click().catch(() => {})
      await this.page.waitForTimeout(450)
    }

    const afterClick = await this.page.evaluate(() =>
      document.documentElement.classList.contains('dark')
    )
    if ((target === 'dark') !== afterClick) {
      // 窄屏或隐藏顶栏时，通过 localStorage + html.dark 同步切换并等待重绘
      await this.page.evaluate((wantDark) => {
        document.documentElement.classList.toggle('dark', wantDark)
        document.documentElement.setAttribute('data-theme', wantDark ? 'dark' : 'light')
      }, target === 'dark')
      await this.page.waitForTimeout(350)
    }
  }

  async checkViewport(
    label: string,
    width?: number,
    height?: number
  ): Promise<ViewportCheckResult> {
    if (width && height) {
      await this.page.setViewportSize({ width, height })
      await this.page.waitForTimeout(450)
    }
    const raw = await this.page.evaluate((i18nSource) => {
      const innerW = window.innerWidth
      const innerH = window.innerHeight
      const scrollW = document.documentElement.scrollWidth
      const isDark = document.documentElement.classList.contains('dark')
      const overflowOffenders: string[] = []
      if (scrollW > innerW + 2) {
        for (const el of document.querySelectorAll('*')) {
          const r = el.getBoundingClientRect()
          if (r.width > 0 && r.height > 0 && r.right > innerW + 4) {
            const cls = typeof el.className === 'string' ? el.className.slice(0, 60) : ''
            overflowOffenders.push(`${el.tagName}.${cls}(right=${Math.round(r.right)})`)
            if (overflowOffenders.length >= 6) break
          }
        }
      }

      // 检查表头文字截断或被右侧固定列遮挡
      const headerClips: string[] = []
      const tables = document.querySelectorAll('.el-table')
      for (const tbl of tables) {
        const rightFixed = tbl.querySelector('.el-table-fixed-column--right')
        const rightFixedRect = rightFixed ? rightFixed.getBoundingClientRect() : null
        for (const th of tbl.querySelectorAll('thead th')) {
          const cell = th.querySelector('.cell') as HTMLElement | null
          if (!cell) continue
          const txt = (cell.innerText || '').trim()
          if (!txt) continue
          const r = cell.getBoundingClientRect()
          if (r.width <= 0 || r.height <= 0) continue
          if (cell.scrollWidth > cell.clientWidth + 4) {
            headerClips.push(`表头「${txt}」省略截断(${cell.scrollWidth}>${cell.clientWidth})`)
          } else if (
            rightFixedRect &&
            !th.classList.contains('el-table-fixed-column--right') &&
            r.right > rightFixedRect.left + 2 &&
            r.left < rightFixedRect.left
          ) {
            headerClips.push(`表头「${txt}」被右侧固定列遮挡`)
          }
          if (headerClips.length >= 6) break
        }
      }

      const emptyWhileLoading = (() => {
        const hasMask = Array.from(document.querySelectorAll('.el-loading-mask')).some((m) => {
          const s = getComputedStyle(m)
          return s.display !== 'none' && s.visibility !== 'hidden'
        })
        if (!hasMask) return false
        return Array.from(document.querySelectorAll('.el-table__empty-block')).some((e) => {
          const s = getComputedStyle(e)
          return s.display !== 'none' && s.visibility !== 'hidden' && Number(s.opacity) > 0.05
        })
      })()

      const errorToasts = Array.from(document.querySelectorAll('.el-message--error'))
        .map((el) => (el.textContent || '').trim())
        .filter(Boolean)

      const brokenImages = Array.from(document.querySelectorAll('img'))
        .filter((img) => {
          const r = img.getBoundingClientRect()
          return r.width > 0 && r.height > 0 && img.complete && img.naturalWidth === 0
        })
        .map((img) => img.getAttribute('src') || 'img')
        .slice(0, 5)

      const view =
        document.querySelector('.art-page-view:last-of-type') ||
        document.querySelector('#app') ||
        document.body
      const viewText = (view?.textContent || '').trim()
      const re = new RegExp(i18nSource, 'g')
      const rawI18nKeys = Array.from(new Set(viewText.match(re) || [])).slice(0, 8)
      const hasVisualCanvas = Boolean(
        view?.querySelector('canvas, svg.vue-flow__edges, .ol-viewport, .cesium-viewer')
      )

      return {
        width: innerW,
        height: innerH,
        isDark,
        scrollWidth: scrollW,
        innerWidth: innerW,
        overflowOffenders,
        headerClips,
        emptyWhileLoading,
        errorToasts,
        brokenImages,
        rawI18nKeys,
        textLength: viewText.length,
        hasVisualCanvas,
        blankContent: viewText.length < 15 && !hasVisualCanvas
      }
    }, RAW_I18N_KEY_RE.source)

    const result: ViewportCheckResult = { label, ...raw }
    this.summary.viewportChecks.push(result)
    return result
  }

  /**
   * 常规标准四态闭环检查：
   * 1) 1440 Light（已进入并完成业务交互后）
   * 2) 1280×800 Light（核查表格横溢与固定列裁切）
   * 3) 1440 Dark（真实点击切换暗色 + 关键帧）
   * 4) 390×844 Dark（移动端窄屏零水平溢出 + 关键帧）
   * 5) 切回 1440 Light + 刷新持久态验证（关键帧）
   */
  async runStandardMultiStateAudit(): Promise<void> {
    // 1. 1280x800 Light 检查
    await this.checkViewport('1280-light', 1280, 800)
    await this.captureKeyframe('03-light-1280')

    // 2. 1440x900 Dark 检查
    await this.page.setViewportSize({ width: 1440, height: 900 })
    await this.page.waitForTimeout(300)
    await this.setTheme('dark')
    await this.checkViewport('1440-dark')
    await this.captureKeyframe('04-dark-1440')

    // 3. 390x844 Narrow 检查
    await this.checkViewport('390-dark', 390, 844)
    await this.captureKeyframe('05-narrow-390')

    // 4. 恢复 1440 Light 并刷新验证持久无报错
    await this.page.setViewportSize({ width: 1440, height: 900 })
    await this.page.waitForTimeout(250)
    await this.setTheme('light')
    this.summary.steps.push('reload')
    await this.page.reload({ waitUntil: 'domcontentloaded' })
    await this.page.waitForLoadState('networkidle', { timeout: 10_000 }).catch(() => {})
    await this.page.waitForTimeout(500)
    await this.checkViewport('1440-after-reload')
    await this.captureKeyframe('06-after-reload')
  }

  /** 安全点击首个可见匹配按钮 */
  async clickIfVisible(locator: Locator, waitMs = 350): Promise<boolean> {
    try {
      const target = locator.first()
      if ((await target.count()) > 0 && (await target.isVisible())) {
        await target.click()
        if (waitMs > 0) await this.page.waitForTimeout(waitMs)
        return true
      }
    } catch {
      /* ignore */
    }
    return false
  }

  /**
   * 尝试打开「新增」弹窗，执行空提交触发校验并截屏，然后关闭弹窗（供业务脚本在实增前或只读检查时复用）。
   */
  async verifyAddDialogEmptyValidation(): Promise<boolean> {
    const addBtn = this.page
      .locator(
        'button:visible:has-text("新增"), button:visible:has-text("新建"), button:visible:has-text("添加")'
      )
      .first()
    if (!(await addBtn.isVisible().catch(() => false))) return false

    await addBtn.click()
    const dialog = this.page.locator('.el-dialog:visible, .el-drawer:visible').last()
    const shown = await dialog.isVisible({ timeout: 4_000 }).catch(() => false)
    if (!shown) return false
    await this.page.waitForTimeout(350)

    const submitBtn = dialog
      .locator(
        '.el-dialog__footer .el-button--primary, .el-drawer__footer .el-button--primary, button.el-button--primary:has-text("确定"), button.el-button--primary:has-text("保存"), button.el-button--primary:has-text("提交")'
      )
      .last()
    if (await submitBtn.isVisible().catch(() => false)) {
      await submitBtn.click()
      await this.page.waitForTimeout(350)
      await this.captureKeyframe('02-dialog-validation')
      const errCount = await dialog.locator('.el-form-item__error:visible').count()
      this.note(`新增弹窗空提交校验红字数=${errCount}`)
    }

    // 关闭弹窗
    const cancelBtn = dialog
      .locator(
        '.el-dialog__footer button:has-text("取消"), .el-drawer__footer button:has-text("取消"), .el-dialog__headerbtn, .el-drawer__close-btn'
      )
      .first()
    if (await cancelBtn.isVisible().catch(() => false)) {
      await cancelBtn.click().catch(() => {})
    } else {
      await this.page.keyboard.press('Escape').catch(() => {})
    }
    await this.page.waitForTimeout(350)
    return true
  }

  /**
   * 尝试执行查询与重置交互（非破坏性，适配通用查询栏）。
   */
  async verifySearchAndReset(keyword = '__audit_nonexistent_probe__'): Promise<void> {
    const input = this.page
      .locator(
        '.art-search-bar input:visible:not([readonly]), .search-bar input:visible:not([readonly]), .toolbar-filters input:visible:not([readonly]), .el-form--inline input.el-input__inner:visible:not([readonly])'
      )
      .first()
    if (await input.isVisible().catch(() => false)) {
      await input.fill(keyword).catch(() => {})
      const searchBtn = this.page
        .locator('button:visible:has-text("查询"), button:visible:has-text("搜索")')
        .first()
      if (await searchBtn.isVisible().catch(() => false)) {
        await searchBtn.click()
        await this.page.waitForLoadState('networkidle', { timeout: 6_000 }).catch(() => {})
        await this.page.waitForTimeout(350)
        this.note(`已触发查询(${keyword})`)
      }
      const resetBtn = this.page.locator('button:visible:has-text("重置")').first()
      if (await resetBtn.isVisible().catch(() => false)) {
        await resetBtn.click()
        await this.page.waitForLoadState('networkidle', { timeout: 6_000 }).catch(() => {})
        await this.page.waitForTimeout(350)
        this.note('已触发重置恢复列表')
      }
    }
  }

  async finish(): Promise<PageAuditSummary> {
    await Promise.allSettled(this.pendingReads.splice(0))
    const video = this.page.video()
    let rawVideoPath: string | undefined
    if (video) {
      rawVideoPath = await video.path().catch(() => undefined)
    }

    await this.context.close()

    if (ARTIFACT_DIR && rawVideoPath && fs.existsSync(rawVideoPath)) {
      const mp4Dir = path.join(ARTIFACT_DIR, 'videos', this.opts.module)
      fs.mkdirSync(mp4Dir, { recursive: true })
      const mp4Path = path.join(mp4Dir, `${this.opts.slug}-${this.opts.version}.mp4`)
      try {
        execFileSync(
          'ffmpeg',
          [
            '-y',
            '-i',
            rawVideoPath,
            '-c:v',
            'libx264',
            '-preset',
            'veryfast',
            '-crf',
            '26',
            '-pix_fmt',
            'yuv420p',
            '-movflags',
            '+faststart',
            mp4Path
          ],
          { stdio: 'ignore', timeout: 60_000 }
        )
        this.summary.videoPath = mp4Path
      } catch (err) {
        this.summary.interactionErrors.push(`ffmpeg 转码失败: ${String(err).slice(0, 120)}`)
      }
      fs.rmSync(rawVideoPath, { force: true })
      if (this.rawVideoDir) {
        fs.rmSync(this.rawVideoDir, { recursive: true, force: true })
      }
    }

    this.summary.finishedAt = new Date().toISOString()
    this.summary.durationMs = Date.now() - this.startedMs
    this.summary.hardFailures = this.computeHardFailures()

    if (ARTIFACT_DIR) {
      const telemetryDir = path.join(ARTIFACT_DIR, 'telemetry', this.opts.module)
      fs.mkdirSync(telemetryDir, { recursive: true })
      const telemetryPath = path.join(telemetryDir, `${this.opts.slug}.json`)
      fs.writeFileSync(telemetryPath, JSON.stringify(this.summary, null, 2), 'utf-8')
    }

    if (!COLLECT_MODE) {
      expect(
        this.summary.hardFailures,
        `#${this.opts.id} ${this.opts.route} 硬断言失败:\n${this.summary.hardFailures.join('\n')}`
      ).toEqual([])
    }

    return this.summary
  }

  private computeHardFailures(): string[] {
    const out: string[] = []
    if (this.summary.exceptionPage) out.push(`EXCEPTION: ${this.summary.exceptionPage}`)
    if (this.summary.routeMismatch) out.push(`REDIRECT: ${this.summary.routeMismatch}`)
    for (const e of this.summary.consoleErrors) out.push(`CONSOLE_ERROR: ${e}`)
    for (const e of this.summary.pageErrors) out.push(`PAGE_ERROR: ${e}`)
    for (const e of this.summary.httpErrors) out.push(`HTTP_ERROR: ${e}`)
    for (const e of this.summary.bizErrors) out.push(`BIZ_ERROR: ${e}`)
    for (const e of this.summary.requestFailures) out.push(`REQ_FAILED: ${e}`)
    for (const e of this.summary.interactionErrors) out.push(`INTERACTION: ${e}`)

    for (const vc of this.summary.viewportChecks) {
      if (vc.blankContent) out.push(`BLANK[${vc.label}]: 主内容区空白`)
      if (vc.scrollWidth > vc.innerWidth + 2) {
        out.push(
          `OVERFLOW[${vc.label}]: scrollWidth=${vc.scrollWidth} > innerWidth=${vc.innerWidth} (${vc.overflowOffenders.join(', ')})`
        )
      }
      if (vc.headerClips.length > 0 && vc.width >= 1280) {
        out.push(`HEADER_CLIP[${vc.label}]: ${vc.headerClips.join('; ')}`)
      }
      if (vc.emptyWhileLoading) out.push(`EMPTY_FLASH[${vc.label}]: 加载遮罩透出空态`)
      if (vc.errorToasts.length > 0) {
        out.push(`ERROR_TOAST[${vc.label}]: ${vc.errorToasts.join('; ')}`)
      }
      if (vc.brokenImages.length > 0) {
        out.push(`BROKEN_IMG[${vc.label}]: ${vc.brokenImages.join(', ')}`)
      }
      if (vc.rawI18nKeys.length > 0) {
        out.push(`I18N_LEAK[${vc.label}]: ${vc.rawI18nKeys.join(', ')}`)
      }
    }
    return out
  }
}

export async function createPageAuditSession(
  browser: Browser,
  auth: AuthSnapshot,
  opts: PageAuditOptions
): Promise<PageAuditSession> {
  const version = opts.version || 'v1'
  let rawVideoDir: string | undefined
  let framesDir: string | undefined

  if (ARTIFACT_DIR) {
    rawVideoDir = path.join(ARTIFACT_DIR, 'tmp-webm', `${opts.module}-${opts.slug}-${Date.now()}`)
    fs.mkdirSync(rawVideoDir, { recursive: true })
    framesDir = path.join(ARTIFACT_DIR, 'frames', opts.module, opts.slug)
    fs.rmSync(framesDir, { recursive: true, force: true })
    fs.mkdirSync(framesDir, { recursive: true })
  }

  const context = await browser.newContext({
    viewport: { width: 1440, height: 900 },
    locale: 'zh-CN',
    colorScheme: 'light',
    storageState: auth.storageState,
    ...(rawVideoDir
      ? {
          recordVideo: {
            dir: rawVideoDir,
            size: { width: 1280, height: 800 }
          }
        }
      : {})
  })

  // 注入 sessionStorage 登录态（仅当当前会话为空时写入，不覆盖刷新后的实时变更）
  await context.addInitScript((sessionData: Record<string, string>) => {
    if (window.sessionStorage.length === 0) {
      for (const [k, v] of Object.entries(sessionData)) {
        window.sessionStorage.setItem(k, v)
      }
    }
  }, auth.sessionStorage)

  const page = await context.newPage()
  return new PageAuditSession(context, page, { ...opts, version }, rawVideoDir, framesDir)
}
