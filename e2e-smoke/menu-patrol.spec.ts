import fs from 'node:fs'
import path from 'node:path'
import type { Request } from '@playwright/test'
import { expect, test } from '@playwright/test'

const BASE_URL = process.env.SMOKE_BASE_URL || 'http://localhost:3006'
const TENANT = process.env.SMOKE_TENANT || '000000'
const USERNAME = process.env.SMOKE_USER || 'admin'
const PASSWORD = process.env.SMOKE_PASS || '123456'
const REPORT_ONLY = process.env.PATROL_REPORT_ONLY === '1'
const PATROL_LIMIT = Number(process.env.PATROL_LIMIT || '0')
// 默认写到 e2e-smoke/.patrol-report.json（不放 test-results/，避免被下次 Playwright 运行清空）
const REPORT_FILE = path.resolve(
  process.cwd(),
  process.env.PATROL_REPORT_FILE || 'e2e-smoke/.patrol-report.json'
)

const EXCEPTION_TEXT_RE =
  /抱歉，[您你]访问的页面不存在|无权访问该页面|服务器出错了|page you are trying to access does not exist|do not have permission to access this page|error on the server/i

interface RawMenuNode {
  path?: string
  name?: string
  meta?: {
    title?: string
    isHide?: boolean
    isIframe?: boolean
    link?: string
  }
  children?: RawMenuNode[]
}

interface PatrolRoute {
  path: string
  title: string
}

interface RouteIssue {
  route: string
  title: string
  httpErrors: string[]
  bizErrors: string[]
  requestFailures: string[]
  consoleErrors: string[]
  pageErrors: string[]
  errorToasts: string[]
  unexpectedRedirect?: string
  exceptionPage?: string
  blankContent?: string
}

function joinRoutePath(parent: string, child: string): string {
  if (!child) return parent
  if (child.startsWith('/')) return child.replace(/\/+/g, '/')
  return `${parent}/${child}`.replace(/\/+/g, '/')
}

function hashMatchesRoute(actualHash: string, expectedHash: string): boolean {
  return (
    actualHash === expectedHash ||
    actualHash.startsWith(`${expectedHash}?`) ||
    actualHash.startsWith(`${expectedHash}/`)
  )
}

function collectLeafRoutes(
  nodes: RawMenuNode[],
  parentPath = '',
  out: PatrolRoute[] = []
): PatrolRoute[] {
  for (const node of nodes) {
    const meta = node.meta || {}
    const rawPath = (node.path || '').trim()
    if (meta.isHide || meta.isIframe || meta.link || /^https?:\/\//i.test(rawPath)) {
      continue
    }
    const fullPath = joinRoutePath(parentPath, rawPath)
    const allChildren = node.children || []
    // 有子节点的目录项绝不降级成可访问叶子页（即使子节点全部隐藏）
    if (allChildren.length > 0) {
      const visibleChildren = allChildren.filter((c) => !c.meta?.isHide)
      if (visibleChildren.length > 0) {
        collectLeafRoutes(visibleChildren, fullPath, out)
      }
      continue
    }
    if (
      !fullPath ||
      fullPath === '/' ||
      fullPath.includes(':') ||
      fullPath.startsWith('/outside')
    ) {
      continue
    }
    out.push({
      path: fullPath,
      title: meta.title || node.name || fullPath
    })
  }
  return out
}

test.describe('Menu Patrol（全菜单无头体检雷达）', () => {
  test('真实登录后遍历全部已授权菜单，检测主内容区白屏、403/404/500、隐性跳转、HTTP 200 业务错与资源失败', async ({
    page
  }) => {
    test.setTimeout(360_000)

    let rawMenus: RawMenuNode[] = []
    let menusFetched = false
    let currentKey = '__BOOT_LOGIN__'
    const requestRouteMap = new WeakMap<Request, string>()
    const pendingReads: Promise<void>[] = []

    const bucketMap = new Map<string, RouteIssue>()
    const ensureBucket = (routeKey: string, title = routeKey): RouteIssue => {
      if (!bucketMap.has(routeKey)) {
        bucketMap.set(routeKey, {
          route: routeKey,
          title,
          httpErrors: [],
          bizErrors: [],
          requestFailures: [],
          consoleErrors: [],
          pageErrors: [],
          errorToasts: []
        })
      }
      return bucketMap.get(routeKey)!
    }

    // 在请求发起时刻绑定所属路由，彻底避免上一页慢请求延后返回串页归因
    page.on('request', (req) => {
      requestRouteMap.set(req, currentKey)
    })
    page.on('console', (msg) => {
      if (msg.type() === 'error') {
        ensureBucket(currentKey).consoleErrors.push(msg.text().slice(0, 500))
      }
    })
    page.on('pageerror', (err) => {
      ensureBucket(currentKey).pageErrors.push(String(err).slice(0, 500))
    })
    page.on('requestfailed', (req) => {
      const errText = req.failure()?.errorText || ''
      if (!/ERR_ABORTED/i.test(errText)) {
        const ownerKey = requestRouteMap.get(req) || currentKey
        ensureBucket(ownerKey).requestFailures.push(`${req.method()} ${req.url()} (${errText})`)
      }
    })
    page.on('websocket', (ws) => {
      const snapKey = currentKey
      ws.on('socketerror', (err) => {
        ensureBucket(snapKey).consoleErrors.push(`WS error (${ws.url()}): ${String(err)}`)
      })
    })
    page.on('response', (res) => {
      const ownerKey = requestRouteMap.get(res.request()) || currentKey
      const url = res.url()
      const status = res.status()
      const ct = res.headers()['content-type'] || ''
      const pathname = (() => {
        try {
          return new URL(url).pathname
        } catch {
          return url
        }
      })()

      // 拦截全部 4xx/5xx（含静态资源与懒加载 chunk）
      if (status >= 400) {
        if (ct.includes('application/json')) {
          const p = res
            .json()
            .then((body) => {
              const msg = body?.msg ? ` (${String(body.msg).slice(0, 120)})` : ''
              ensureBucket(ownerKey).httpErrors.push(
                `${res.request().method()} ${pathname} -> HTTP ${status}${msg}`
              )
            })
            .catch(() => {
              ensureBucket(ownerKey).httpErrors.push(
                `${res.request().method()} ${pathname} -> HTTP ${status}`
              )
            })
          pendingReads.push(p)
        } else {
          ensureBucket(ownerKey).httpErrors.push(
            `${res.request().method()} ${pathname} -> HTTP ${status}`
          )
        }
        return
      }

      // 拦截 HTTP 200 的业务异常信封（R.fail / code != 200 / success === false）
      if (url.includes('/api/') && ct.includes('application/json')) {
        const p = res
          .json()
          .then((json) => {
            if (
              url.includes('/api/v3/system/menus') &&
              status === 200 &&
              Array.isArray(json?.data)
            ) {
              rawMenus = json.data
              menusFetched = true
            }
            if (
              status === 200 &&
              json &&
              (json.success === false ||
                (typeof json.code === 'number' && json.code !== 200 && json.code !== 0))
            ) {
              ensureBucket(ownerKey).bizErrors.push(
                `${res.request().method()} ${pathname} -> HTTP 200 biz code=${json.code} msg=${String(json.msg || '').slice(0, 120)}`
              )
            }
          })
          .catch(() => {})
        pendingReads.push(p)
      }
    })

    // 1. 真实登录并等待菜单树加载完成（菜单失败必须显式报红，禁止静默降级）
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
    await expect(page).not.toHaveURL(/#\/auth\/login/, { timeout: 15_000 })
    await expect
      .poll(() => menusFetched, {
        timeout: 15_000,
        message: '登录后 /api/v3/system/menus 必须成功返回菜单树'
      })
      .toBe(true)
    await page.waitForTimeout(800)
    await Promise.allSettled(pendingReads.splice(0))

    // 2. 展开去重叶子路由
    const dedup = new Map<string, PatrolRoute>()
    for (const r of collectLeafRoutes(rawMenus)) {
      if (!dedup.has(r.path)) dedup.set(r.path, r)
    }
    expect(dedup.size, '后端菜单树解析出的可巡检页面数应大于 0').toBeGreaterThan(0)
    let routes = Array.from(dedup.values())
    if (PATROL_LIMIT > 0) {
      routes = routes.slice(0, PATROL_LIMIT)
    }

    // 3. 逐页巡检
    for (const route of routes) {
      const expectedHash = `#${route.path}`
      const alreadyOnSameRoute = await page.evaluate(
        (exp) =>
          window.location.hash === exp ||
          window.location.hash.startsWith(`${exp}?`) ||
          window.location.hash.startsWith(`${exp}/`),
        expectedHash
      )

      // 切页前给旧视图与旧 toast 打标，防止读到上一页残余 DOM 或跨页 toast 污染
      await page.evaluate((sameRoute) => {
        document.querySelectorAll('.el-message--error').forEach((el) => {
          el.setAttribute('data-patrol-seen', '1')
        })
        if (!sameRoute) {
          document.querySelectorAll('.art-page-view').forEach((el) => {
            el.setAttribute('data-patrol-prev', '1')
          })
        }
      }, alreadyOnSameRoute)

      currentKey = route.path
      ensureBucket(route.path, route.title)

      if (!alreadyOnSameRoute) {
        await page.goto(`${BASE_URL}/${expectedHash}`, {
          waitUntil: 'domcontentloaded',
          timeout: 15_000
        })
      }
      await page.waitForLoadState('networkidle', { timeout: 4_000 }).catch(() => {})

      // 等待新视图挂载并稳定（排除 data-patrol-prev 旧页残余，兼容重型懒加载与 query 重定向二次过渡）
      const waitForMountedView = async (timeoutMs: number) => {
        await page
          .waitForFunction(
            (sameRoute) => {
              const bodyText = (document.body.innerText || '').trim()
              if (
                /抱歉，[您你]访问的页面不存在|无权访问该页面|服务器出错了|page you are trying to access does not exist|do not have permission to access this page|error on the server/i.test(
                  bodyText
                )
              ) {
                return true
              }
              const selector = sameRoute
                ? '.art-page-view'
                : '.art-page-view:not([data-patrol-prev="1"])'
              const view = document.querySelector(selector)
              if (!view) return false
              const len = (view.textContent || '').trim().length
              const hasVisual = !!view.querySelector('canvas, svg, iframe, img, table, input')
              return len >= 10 || hasVisual
            },
            alreadyOnSameRoute,
            { timeout: timeoutMs }
          )
          .catch(() => {})
      }

      await waitForMountedView(5_000)
      await page.waitForTimeout(350)
      // 若恰好落在页面内 router.replace 触发的二次 out-in 过渡空窗，再等一次新视图稳定（真白屏仍会超时失败）
      await waitForMountedView(3_000)
      await Promise.allSettled(pendingReads.splice(0))

      const diag = await page.evaluate((sameRoute) => {
        const hash = window.location.hash
        const bodyText = (document.body.innerText || '').trim()
        const selector = sameRoute ? '.art-page-view' : '.art-page-view:not([data-patrol-prev="1"])'
        const view = document.querySelector(selector)
        const viewText = (view?.textContent || '').trim()
        const hasVisual = !!(view && view.querySelector('canvas, svg, iframe, img, table, input'))
        const newToasts = Array.from(
          document.querySelectorAll('.el-message--error:not([data-patrol-seen="1"])')
        )
          .map((el) => (el.textContent || '').trim())
          .filter(Boolean)
        return {
          hash,
          bodyText,
          viewFound: !!view,
          viewTextLen: viewText.length,
          hasVisual,
          newToasts
        }
      }, alreadyOnSameRoute)

      const bucket = ensureBucket(route.path, route.title)
      const excMatch = diag.bodyText.match(EXCEPTION_TEXT_RE)
      if (excMatch) {
        bucket.exceptionPage = excMatch[0]
      }
      if (
        diag.hash.includes('/auth/login') ||
        diag.hash === '#/403' ||
        diag.hash === '#/500' ||
        !hashMatchesRoute(diag.hash, expectedHash)
      ) {
        bucket.unexpectedRedirect = `期望 ${expectedHash}，实际停在 ${diag.hash}`
      }
      if (
        !bucket.exceptionPage &&
        (!diag.viewFound || (diag.viewTextLen < 10 && !diag.hasVisual))
      ) {
        bucket.blankContent = `主内容区异常（viewFound=${diag.viewFound}, textLen=${diag.viewTextLen}）`
      }
      if (diag.newToasts.length > 0) {
        bucket.errorToasts.push(...diag.newToasts)
      }
    }

    // 4. 汇总并去重所有存在异常的桶（含登录阶段桶 __BOOT_LOGIN__）
    const issues: RouteIssue[] = []
    for (const item of bucketMap.values()) {
      item.httpErrors = Array.from(new Set(item.httpErrors))
      item.bizErrors = Array.from(new Set(item.bizErrors))
      item.requestFailures = Array.from(new Set(item.requestFailures))
      item.consoleErrors = Array.from(new Set(item.consoleErrors))
      item.pageErrors = Array.from(new Set(item.pageErrors))
      item.errorToasts = Array.from(new Set(item.errorToasts))
      const hasAny =
        item.httpErrors.length > 0 ||
        item.bizErrors.length > 0 ||
        item.requestFailures.length > 0 ||
        item.consoleErrors.length > 0 ||
        item.pageErrors.length > 0 ||
        item.errorToasts.length > 0 ||
        Boolean(item.unexpectedRedirect) ||
        Boolean(item.exceptionPage) ||
        Boolean(item.blankContent)
      if (hasAny) issues.push(item)
    }

    fs.mkdirSync(path.dirname(REPORT_FILE), { recursive: true })
    const summary = {
      generatedAt: new Date().toISOString(),
      baseUrl: BASE_URL,
      totalRoutes: routes.length,
      failedRoutes: issues.length,
      passedRoutes: Math.max(
        0,
        routes.length - issues.filter((i) => i.route !== '__BOOT_LOGIN__').length
      ),
      issues
    }
    fs.writeFileSync(REPORT_FILE, JSON.stringify(summary, null, 2), 'utf8')
    console.log(
      `[menu-patrol] 巡检完成：共 ${summary.totalRoutes} 页，通过 ${summary.passedRoutes} 页，异常项 ${summary.failedRoutes} 条 → ${REPORT_FILE}`
    )
    for (const item of issues) {
      console.log(`  - ${item.route} (${item.title}):`, JSON.stringify(item))
    }

    if (!REPORT_ONLY) {
      expect(issues, `发现 ${issues.length} 项巡检异常，详见 ${REPORT_FILE}`).toEqual([])
    }
  })
})
