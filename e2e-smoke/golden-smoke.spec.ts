import { expect, test } from '@playwright/test'

const BASE_URL = process.env.SMOKE_BASE_URL || 'http://localhost:3006'
const TENANT = process.env.SMOKE_TENANT || '000000'
const USERNAME = process.env.SMOKE_USER || 'admin'
const PASSWORD = process.env.SMOKE_PASS || '123456'

const EXCEPTION_TEXT_RE =
  /抱歉，[您你]访问的页面不存在|无权访问该页面|服务器出错了|page you are trying to access does not exist|do not have permission to access this page|error on the server/i

function hashMatchesRoute(actualHash: string, expectedHash: string): boolean {
  return (
    actualHash === expectedHash ||
    actualHash.startsWith(`${expectedHash}?`) ||
    actualHash.startsWith(`${expectedHash}/`)
  )
}

test.describe('Golden Smoke（真实前后端全链路冒烟）', () => {
  test('登录 → WS 换票与真实 OPEN 建连 → 核心页内容与零业务报错 → 登出与双令牌验证', async ({
    page,
    request
  }) => {
    const consoleErrors: string[] = []
    const pageErrors: string[] = []
    const badResponses: string[] = []
    const bizErrors: string[] = []
    const abortedAuthUrls: string[] = []
    const wsTicketCalls: number[] = []
    const wsOpenedUrls: string[] = []
    const wsSocketErrors: string[] = []
    const pendingReads: Promise<void>[] = []
    let logoutSeen: { status: number; authHeader?: string; hasRefreshBody: boolean } | null = null
    let loginTokens: { token?: string; refreshToken?: string } = {}

    // 仅观测业务消息推送通道 /api/ws/message 的真实 open 事件，排除 Vite HMR WebSocket 干扰
    await page.addInitScript(() => {
      const OrigWS = window.WebSocket
      ;(window as any).__msgWsOpenUrls = []
      ;(window as any).__msgWsClosedBeforeOpen = []
      const WrappedWS = function (
        this: WebSocket,
        url: string | URL,
        protocols?: string | string[]
      ) {
        const ws = protocols !== undefined ? new OrigWS(url, protocols) : new OrigWS(url)
        const urlStr = String(url)
        if (urlStr.includes('/api/ws/message')) {
          let opened = false
          ws.addEventListener('open', () => {
            opened = true
            ;(window as any).__msgWsOpenUrls.push(urlStr)
          })
          ws.addEventListener('close', () => {
            if (!opened) (window as any).__msgWsClosedBeforeOpen.push(urlStr)
          })
        }
        return ws
      } as unknown as typeof WebSocket
      WrappedWS.prototype = OrigWS.prototype
      Object.assign(WrappedWS, {
        CONNECTING: OrigWS.CONNECTING,
        OPEN: OrigWS.OPEN,
        CLOSING: OrigWS.CLOSING,
        CLOSED: OrigWS.CLOSED
      })
      window.WebSocket = WrappedWS
    })

    page.on('console', (msg) => {
      if (msg.type() === 'error') {
        consoleErrors.push(msg.text())
      }
      if (
        msg.type() === 'warning' &&
        msg.text().includes('closed before the connection is established')
      ) {
        wsSocketErrors.push(msg.text())
      }
    })
    page.on('pageerror', (err) => pageErrors.push(String(err)))
    page.on('requestfailed', (req) => {
      const url = req.url()
      const errText = req.failure()?.errorText || ''
      if (url.includes('/api/auth/')) {
        abortedAuthUrls.push(`${req.method()} ${url} (${errText})`)
      } else if (!/ERR_ABORTED/i.test(errText)) {
        badResponses.push(`FAILED ${req.method()} ${url} (${errText})`)
      }
    })
    page.on('websocket', (ws) => {
      if (ws.url().includes('/api/ws/message')) {
        wsOpenedUrls.push(ws.url())
        ws.on('socketerror', (err) => wsSocketErrors.push(String(err)))
      }
    })
    page.on('response', (res) => {
      const url = res.url()
      const status = res.status()
      const ct = res.headers()['content-type'] || ''
      if (status >= 400) {
        badResponses.push(`${res.request().method()} ${url} -> HTTP ${status}`)
      }
      if (url.includes('/api/auth/ws-ticket') && res.request().method() === 'POST') {
        wsTicketCalls.push(status)
      }
      if (url.includes('/api/auth/logout') && res.request().method() === 'POST') {
        const headers = res.request().headers()
        const postData = res.request().postData() || ''
        logoutSeen = {
          status,
          authHeader: headers['authorization'],
          hasRefreshBody: postData.includes('refreshToken')
        }
      }
      if (url.includes('/api/') && ct.includes('application/json')) {
        const p = res
          .json()
          .then((body) => {
            if (url.includes('/api/auth/login') && res.request().method() === 'POST') {
              loginTokens = { token: body?.data?.token, refreshToken: body?.data?.refreshToken }
            }
            if (
              status === 200 &&
              body &&
              (body.success === false ||
                (typeof body.code === 'number' && body.code !== 200 && body.code !== 0))
            ) {
              bizErrors.push(
                `${res.request().method()} ${new URL(url).pathname} -> biz code=${body.code} msg=${String(body.msg || '')}`
              )
            }
          })
          .catch(() => {})
        pendingReads.push(p)
      }
    })

    // 1. 打开登录页并真实登录（走 SM2 加密链路）
    await page.goto(`${BASE_URL}/#/auth/login`, { waitUntil: 'networkidle' })
    const tenantInput = page
      .locator('input[placeholder*="租户"], input[placeholder*="Tenant"]')
      .first()
    if (await tenantInput.isVisible().catch(() => false)) {
      await tenantInput.fill(TENANT)
    }
    const userInput = page
      .locator(
        'input[placeholder*="账号"], input[placeholder*="用户名"], input[placeholder*="Account"]'
      )
      .first()
    const pwdInput = page.locator('input[type="password"]').first()
    await userInput.fill(USERNAME)
    await pwdInput.fill(PASSWORD)
    await page.locator('.login-submit-btn:visible, button[type="submit"]:visible').first().click()

    // 2. 等待工作台就绪 & 验证 /api/auth/ws-ticket 与 /api/ws/message 真实进入 OPEN 态
    await page.waitForURL(/#\/dashboard/, { timeout: 15_000 })
    await expect.poll(() => wsTicketCalls.length, { timeout: 10_000 }).toBeGreaterThanOrEqual(1)
    await expect.poll(() => wsOpenedUrls.length, { timeout: 10_000 }).toBeGreaterThanOrEqual(1)
    await expect
      .poll(
        async () =>
          page.evaluate(
            () => ((window as any).__msgWsOpenUrls as string[] | undefined)?.length || 0
          ),
        { timeout: 10_000, message: '/api/ws/message 必须真实完成 101 握手并触发 open 事件' }
      )
      .toBeGreaterThanOrEqual(1)
    await page.waitForTimeout(1000)
    await Promise.allSettled(pendingReads.splice(0))

    const closedBeforeOpen = await page.evaluate(
      () => ((window as any).__msgWsClosedBeforeOpen as string[]) || []
    )
    expect(closedBeforeOpen, '/api/ws/message 不应未完成握手即关闭').toEqual([])
    expect(loginTokens.token, '登录须返回 access token').toBeTruthy()
    expect(loginTokens.refreshToken, '登录须返回 refreshToken').toBeTruthy()
    expect(wsTicketCalls, '/api/auth/ws-ticket 应精确只调用 1 次且返回 200').toEqual([200])
    expect(abortedAuthUrls, '登录链路不应取消任何 /api/auth/* 请求').toEqual([])
    expect(wsOpenedUrls[0], 'WebSocket 地址须携带一次性 ticket').toContain(
      '/api/ws/message?ticket='
    )

    // 3. 访问 3 个核心业务页：给旧视图打标，确保等到新视图挂载后再校验内容、精确落点与无异常页
    for (const hash of ['#/system/user', '#/system/gen', '#/system/online-form']) {
      await page.evaluate(() => {
        document.querySelectorAll('.art-page-view').forEach((el) => {
          el.setAttribute('data-smoke-prev', '1')
        })
      })
      await page.goto(`${BASE_URL}/${hash}`, { waitUntil: 'domcontentloaded' })
      await page.waitForLoadState('networkidle', { timeout: 5_000 }).catch(() => {})
      await expect
        .poll(
          async () =>
            page.evaluate(() => {
              const view = document.querySelector('.art-page-view:not([data-smoke-prev="1"])')
              return (view?.textContent || '').trim().length
            }),
          { timeout: 10_000, message: `${hash} 新挂载主内容区不应白屏` }
        )
        .toBeGreaterThan(20)
      const state = await page.evaluate(() => ({
        hash: window.location.hash,
        bodyText: document.body.innerText || ''
      }))
      expect(hashMatchesRoute(state.hash, hash), `应精确停留在 ${hash}，实际 ${state.hash}`).toBe(
        true
      )
      expect(EXCEPTION_TEXT_RE.test(state.bodyText), `${hash} 不应渲染 403/404/500 异常页`).toBe(
        false
      )
    }
    await Promise.allSettled(pendingReads.splice(0))

    // 4. 触发真实退出登录，验证 /api/auth/logout 带 Authorization 且 WS 平滑关闭
    const avatarTrigger = page.locator('[data-testid="user-avatar"], img[alt="avatar"]').first()
    await avatarTrigger.hover()
    await page.getByText('退出登录', { exact: false }).first().click()
    const confirmBtn = page.locator('.el-message-box__btns button.el-button--primary')
    await confirmBtn.waitFor({ state: 'visible', timeout: 5_000 })
    await confirmBtn.click()
    await page.waitForURL(/#\/auth\/login/, { timeout: 10_000 })
    await expect.poll(() => logoutSeen, { timeout: 5_000 }).not.toBeNull()
    await Promise.allSettled(pendingReads.splice(0))

    expect(logoutSeen!.status, '登出接口须返回 200').toBe(200)
    expect(logoutSeen!.authHeader, '登出请求须携带捕获的 Authorization 头').toBeTruthy()
    expect(logoutSeen!.hasRefreshBody, '登出请求须携带 refreshToken').toBe(true)

    // 5. 额外验证 /api/auth/refresh 代理路由可达（用已撤销 refreshToken 应由后端返回 JSON 业务拒绝而非 SPA HTML）
    const refreshProbe = await request.post(`${BASE_URL}/api/auth/refresh`, {
      data: { refreshToken: loginTokens.refreshToken }
    })
    expect(refreshProbe.headers()['content-type'] || '').toContain('application/json')
    const refreshJson = await refreshProbe.json()
    expect(refreshJson.success, '登出后的旧 refreshToken 必须被后端拒绝').toBe(false)

    // 6. 零报错总断言（含 HTTP 200 业务异常）
    expect(badResponses, '不应出现 4xx/5xx 响应或失败请求').toEqual([])
    expect(bizErrors, '不应出现 HTTP 200 业务失败响应 (success=false / code!=200)').toEqual([])
    expect(wsSocketErrors, 'WebSocket 不应出现握手失败或未就绪即关闭').toEqual([])
    expect(pageErrors, '不应出现未捕获页面异常').toEqual([])
    expect(consoleErrors, '控制台必须 0 error').toEqual([])
  })
})
