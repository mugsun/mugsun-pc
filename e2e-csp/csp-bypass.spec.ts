import { execSync } from 'node:child_process'
import crypto from 'node:crypto'
import fs from 'node:fs'
import http from 'node:http'
import https from 'node:https'
import path from 'node:path'
import type { Page } from '@playwright/test'
import { test, expect } from '@playwright/test'
import { login, readAccessToken } from '../e2e/fixtures/auth'
import { PG_CONTAINER } from '../e2e/helpers/docker'

/**
 * #65 CSP 绕过补测（对 nginx enforce 镜像，经 csp-e2e / run-csp-e2e.sh）：
 * 6 sendBeacon → /api/track/collect（2xx|403，无 connect-src enforce）— 已覆盖
 * 7 回放 iframe：录制真实落库；播放 detail/data 用最小 rrweb fixture（CI local-plus
 *   读块失败）；验 .rr-player / iframe / 进度>0、无 enforce — 已覆盖（播放≠真块）
 * 8 WebSocket 伪造 Origin / boot F7 — csp-e2e 开 prod,demo，同源 101、伪造非 101
 * 11 report-uri /api/csp-report — demo 收集端 204、日志脱敏无 query、打满限流 429
 *
 * 做法说明（7）：登录后刷新使 SDK 读到 replayEnabled → 浏览落库（psql）→ 列表点播放；
 * 播放阶段 route mock detail/data（issue 允许 mock 可播记录）。
 * 栈：compose.csp-e2e 开 demo（owner 账号 + track-collect），先 boot-migrate 再 boot。
 */

interface Violation {
  directive: string
  blocked: string
  disposition: string
  sample: string
}

const SHOTS = process.env.CSP_SHOTS_DIR || 'test-results/csp'
const SEED_APP_KEY = 'ak_000000000000000000000001'
const bypassResult: Record<string, unknown> = {}

test.describe.configure({ mode: 'serial' })

let page: Page
let origin = ''
let testStart = 0

async function drain(p: Page): Promise<Violation[]> {
  return p.evaluate(() => {
    const w = window as unknown as { __csp?: Violation[] }
    const v = w.__csp || []
    w.__csp = []
    return v
  })
}

function requireAdminPassword(): string {
  const pw = process.env.E2E_ADMIN_PASSWORD
  if (!pw) {
    throw new Error(
      'E2E_ADMIN_PASSWORD 未设置（csp-e2e 须由 run-csp-e2e.sh 导出，禁止回落默认口令）'
    )
  }
  return pw
}

function psqlTrack(sql: string): string {
  const pw = process.env.E2E_DB_PASSWORD || ''
  // -e PGPASSWORD 无等号：从本进程环境传入容器（compose 项目名下的 postgres）
  return execSync(
    `docker exec -e PGPASSWORD ${PG_CONTAINER} psql -U mugsun -d mugsun_track -t -c ${JSON.stringify(sql)}`,
    { encoding: 'utf-8', env: { ...process.env, PGPASSWORD: pw } }
  ).trim()
}

/**
 * 登录态换票（同 src/utils/socket/index.ts 的 fetchWsTicket）：长效 access token 直连
 * (?token=) 已下线，握手只认 POST /auth/ws-ticket 签发的一次性短时 ticket（TTL 300s、
 * 用后即焚）。ticket 不落日志/结果文件。
 */
async function fetchWsTicket(page: Page, baseURL: string, token: string): Promise<string> {
  const resp = await page.request.post(`${baseURL}/api/auth/ws-ticket`, {
    headers: { Authorization: token, 'Content-Type': 'application/json' },
    data: {}
  })
  expect(resp.status(), '换票端点须 200').toBe(200)
  const body = (await resp.json()) as { code?: number; data?: { ticket?: string } }
  expect(body.code, '换票信封 code 须 200').toBe(200)
  expect(body.data?.ticket, '换票响应须含 ticket').toBeTruthy()
  return body.data!.ticket!
}

/** 独立 HTTP Upgrade 探测（可设伪造 Origin；浏览器 WebSocket 无法改 Origin；入参须为刚换取的一次性 ticket） */
function wsUpgradeStatus(baseURL: string, ticket: string, originHeader: string): Promise<number> {
  const u = new URL(baseURL)
  const reqPath = `/api/ws/message?ticket=${encodeURIComponent(ticket)}`
  const key = crypto.randomBytes(16).toString('base64')
  const lib = u.protocol === 'https:' ? https : http
  return new Promise((resolve, reject) => {
    const req = lib.request(
      {
        hostname: u.hostname,
        port: u.port || (u.protocol === 'https:' ? 443 : 80),
        path: reqPath,
        method: 'GET',
        headers: {
          Connection: 'Upgrade',
          Upgrade: 'websocket',
          'Sec-WebSocket-Version': '13',
          'Sec-WebSocket-Key': key,
          Origin: originHeader,
          Host: u.host
        }
      },
      (res) => {
        res.resume()
        resolve(res.statusCode || 0)
      }
    )
    req.setTimeout(10_000, () => {
      req.destroy()
      reject(new Error('ws upgrade timeout'))
    })
    req.on('upgrade', (_res, socket) => {
      socket.destroy()
      resolve(101)
    })
    req.on('error', reject)
    req.end()
  })
}

/** 最小可播 rrweb 事件（Meta + FullSnapshot + Scroll），供 CI 播放 fixture */
function fixtureRrwebEvents(startMs = Date.now() - 10_000): unknown[] {
  const events: unknown[] = [
    {
      type: 4,
      data: { href: 'http://127.0.0.1/csp-fixture', width: 800, height: 600 },
      timestamp: startMs
    },
    {
      type: 2,
      data: {
        node: {
          type: 0,
          childNodes: [
            { type: 1, name: 'html', publicId: '', systemId: '', id: 2 },
            {
              type: 2,
              tagName: 'html',
              attributes: { lang: 'zh-CN' },
              childNodes: [
                { type: 2, tagName: 'head', attributes: {}, childNodes: [], id: 4 },
                {
                  type: 2,
                  tagName: 'body',
                  attributes: {},
                  childNodes: [
                    {
                      type: 2,
                      tagName: 'div',
                      attributes: { id: 'app' },
                      childNodes: [{ type: 3, textContent: 'csp-replay-fixture', id: 7 }],
                      id: 6
                    }
                  ],
                  id: 5
                }
              ],
              id: 3
            }
          ],
          id: 1
        },
        initialOffset: { top: 0, left: 0 }
      },
      timestamp: startMs + 100
    }
  ]
  // Scroll 增量（source=3）拉长时间轴，避免 MouseMove 格式差异导致中途停播
  for (let i = 1; i <= 40; i++) {
    events.push({
      type: 3,
      data: { source: 3, id: 5, x: 0, y: i * 20 },
      timestamp: startMs + 250 + i * 200
    })
  }
  return events
}

test.beforeAll(async ({ browser, baseURL }) => {
  fs.mkdirSync(SHOTS, { recursive: true })
  testStart = Date.now()
  origin = new URL(baseURL!).origin
  const ctx = await browser.newContext()
  await ctx.addInitScript(() => {
    const w = window as unknown as { __csp: Violation[] }
    w.__csp = []
    document.addEventListener('securitypolicyviolation', (e) => {
      w.__csp.push({
        directive: e.effectiveDirective,
        blocked: e.blockedURI,
        disposition: e.disposition,
        sample: (e.sample || '').slice(0, 60)
      })
    })
  })
  page = await ctx.newPage()
  await login(page, { password: requireAdminPassword() })
  // 回放开关「下次启动生效」：刷新后 SDK 读到 replayEnabled
  await page.reload()
  await expect(page).not.toHaveURL(/#\/auth\/login/, { timeout: 15_000 })
})

test.afterAll(async () => {
  const out = path.join(SHOTS, 'bypass-result.json')
  fs.writeFileSync(out, JSON.stringify(bypassResult, null, 2))
  await page?.context().close()
})

test('6. sendBeacon 到 /api/track/collect：2xx 或 403，无 connect-src enforce', async () => {
  await page.goto('/#/dashboard/console')
  await page.waitForTimeout(1500)
  await drain(page)

  const statuses: number[] = []
  const onResp = (r: { url(): string; status(): number }) => {
    if (r.url().includes('/api/track/collect')) statuses.push(r.status())
  }
  page.on('response', onResp)

  // 直接 sendBeacon：即便体不完整，403 也证明未被 CSP 拦；true=浏览器接受发送
  const beaconOk = await page.evaluate((appKey) => {
    const body = JSON.stringify({
      app_key: appKey,
      schema_version: 1,
      sdk: { platform: 'web', version: 'csp-bypass' },
      sent_at: Date.now(),
      events: []
    })
    return navigator.sendBeacon(
      '/api/track/collect',
      new Blob([body], { type: 'application/json' })
    )
  }, SEED_APP_KEY)

  // 再触发 pagehide，覆盖「卸载时」路径（SDK 队列可能再发一帧）
  await page.evaluate(() => {
    window.dispatchEvent(new Event('pagehide'))
  })
  await page.waitForTimeout(2500)
  page.off('response', onResp)

  const v = await drain(page)
  const connectEnf = v.filter(
    (x) => x.disposition === 'enforce' && /connect-src/i.test(x.directive)
  )
  bypassResult.sendBeacon = { beaconOk, statuses, connectEnf, violations: v }

  expect(beaconOk, 'sendBeacon 返回 false 通常表示被 CSP/配额拒绝').toBe(true)
  expect(connectEnf, JSON.stringify(connectEnf)).toEqual([])
  for (const s of statuses) {
    const ok = (s >= 200 && s < 300) || s === 403
    expect(ok, `collect 状态须 2xx 或 403，实际 ${s}`).toBe(true)
  }
})

test('7. 回放 iframe：录制→播放，DOM/进度前进，无 enforce', async () => {
  test.setTimeout(180_000)

  // 真实录制：证明 enforce 下 SDK 能 POST /track/replay（种子 app replay_enabled=1）
  // demo 只读：用户/角色列表多为 POST，会被 DemoReadOnlyFilter 403；改走 GET 可浏览页。
  for (const [hash, marker] of [
    ['/#/dashboard/console', '#app'],
    ['/#/track/overview', '#app'],
    ['/#/dashboard/console', '#app']
  ] as const) {
    await page.goto(hash)
    await expect(page.locator(marker).first()).toBeVisible({ timeout: 15_000 })
    await page.waitForTimeout(3_000)
  }

  await expect
    .poll(
      () =>
        Number(
          psqlTrack(
            `SELECT count(*) FROM track_replay WHERE app_key = '${SEED_APP_KEY}'` +
              ` AND start_time >= to_timestamp(${testStart} / 1000.0) AND last_seq >= 0`
          )
        ) || 0,
      { timeout: 60_000, message: 'track_replay 应有 last_seq>=0 的本会话行' }
    )
    .toBeGreaterThan(0)

  // 播放：CI compose 下 local-plus 读块会「文件下载失败」（boot 日志已证 seq≥1），
  // issue 允许 mock 可播记录——对 detail/data 注入最小 fixture，专验播放器 CSP。
  const startMs = Date.now() - 10_000
  const fixtureEvents = fixtureRrwebEvents(startMs)
  await page.route('**/api/system/track/replay/detail**', async (route) => {
    const u = new URL(route.request().url())
    const sessionId = u.searchParams.get('sessionId') || 'csp-fixture'
    await route.fulfill({
      status: 200,
      contentType: 'application/json',
      body: JSON.stringify({
        code: 200,
        success: true,
        data: {
          replay: {
            sessionId,
            appKey: SEED_APP_KEY,
            lastSeq: 0,
            startTime: startMs,
            durationMs: 10_000,
            rrwebEvents: fixtureEvents.length,
            hasError: 0,
            entryPath: '/dashboard/console',
            distinctId: 'csp-e2e',
            firstEventTs: startMs,
            lastEventTs: startMs + 10_000,
            sizeBytes: 1024
          },
          blocks: [{ seq: 0, key: 'fixture/0.gz' }]
        }
      })
    })
  })
  await page.route('**/api/system/track/replay/data**', async (route) => {
    await route.fulfill({
      status: 200,
      contentType: 'application/json',
      body: JSON.stringify(fixtureEvents)
    })
  })
  await page.route('**/api/system/track/replay/events**', async (route) => {
    await route.fulfill({
      status: 200,
      contentType: 'application/json',
      body: JSON.stringify({ code: 200, success: true, data: [] })
    })
  })

  await page.goto('/#/track/replay')
  await expect(page.locator('.track-replay-page')).toBeVisible({ timeout: 15_000 })
  await page.locator('.track-app-select').click()
  await page.getByRole('option', { name: 'mugsun-pc 自监控' }).click()
  const firstRow = page.locator('.track-replay-page .el-table tbody tr').first()
  await expect(firstRow).toBeVisible({ timeout: 15_000 })
  await drain(page)
  await firstRow.locator('.track-replay-play').click()

  const drawer = page.locator('.el-drawer', { hasText: '会话回放' })
  await expect(drawer).toBeVisible({ timeout: 10_000 })
  await expect(page.locator('.rr-player')).toBeVisible({ timeout: 45_000 })
  await expect(page.locator('.replayer-wrapper iframe, .rr-player iframe').first()).toBeAttached({
    timeout: 20_000
  })

  const progress = page.locator('.rr-progress__step').first()
  await expect(progress).toBeVisible({ timeout: 10_000 })
  // autoPlay：进度离开 0% 即证明时间轴在走（CSP 下播放器可运行）
  await expect
    .poll(async () => progress.evaluate((el) => parseFloat((el as HTMLElement).style.width) || 0), {
      timeout: 20_000,
      message: 'autoPlay 后进度应 > 0'
    })
    .toBeGreaterThan(0)
  // 尽力 seek；点进度条不改 width 时不挡（以 >0 为准）
  const widthBefore = await progress.evaluate((el) => (el as HTMLElement).style.width || '')
  const bar = page.locator('.rr-progress').first()
  const box = await bar.boundingBox()
  if (box) {
    await page.mouse.click(box.x + box.width * 0.72, box.y + box.height / 2)
    await page.waitForTimeout(800)
  }
  const widthAfter = await progress.evaluate((el) => (el as HTMLElement).style.width || '')
  bypassResult.replayProgress = { widthBefore, widthAfter }

  const v = await drain(page)
  const enf = v.filter((x) => x.disposition === 'enforce')
  await page.screenshot({ path: path.join(SHOTS, '07-replay-player.png') })
  bypassResult.replay = {
    enforce: enf,
    progressMoved: true,
    note: '录制真实落库；播放块用 fixture（CI local-plus 读块失败）'
  }
  expect(enf, JSON.stringify(enf)).toEqual([])
  await page.unroute('**/api/system/track/replay/detail**')
  await page.unroute('**/api/system/track/replay/data**')
  await page.unroute('**/api/system/track/replay/events**')
})

test('8. WebSocket 伪造 Origin 应被拒（boot F7）', async () => {
  const token = await readAccessToken(page)
  expect(token, '须已登录拿到 accessToken').toBeTruthy()

  // 每探一次换一张新票：ticket 一次性，同源握手已消费第一张，复用会让伪造用例
  // 因票据无效（而非 Origin 闸门）被拒，削弱断言语义。两处断言本身不变。
  const sameOrigin = await wsUpgradeStatus(origin, await fetchWsTicket(page, origin, token), origin)
  bypassResult.wsSameOrigin = sameOrigin
  expect(sameOrigin, '同源（或 front-url）握手应 101').toBe(101)

  const forged = await wsUpgradeStatus(
    origin,
    await fetchWsTicket(page, origin, token),
    'https://evil.example'
  )
  bypassResult.wsForgedOrigin = forged
  // csp-e2e 开 prod,demo：allowedOrigin=front-url，伪造不得升级成功
  expect(forged, `伪造 Origin 不得 101，实际 ${forged}`).not.toBe(101)
  expect(forged, `伪造 Origin 应被拒（4xx），实际 ${forged}`).toBeGreaterThanOrEqual(400)
})

test('11. report-uri /api/csp-report：收集、脱敏、限流 429', async () => {
  test.setTimeout(120_000)
  const secret = 'CSP-E2E-SECRET-QUERY'
  const reportJson = JSON.stringify({
    'csp-report': {
      'document-uri': `https://demo.example.com/system/user?token=${secret}`,
      'blocked-uri': `wss://demo.example.com/api/ws/message?token=${secret}`,
      'effective-directive': 'connect-src'
    }
  })

  const postReport = () =>
    page.request.post('/api/csp-report', {
      headers: { 'content-type': 'application/csp-report' },
      data: reportJson
    })

  const first = await postReport()
  bypassResult.cspReportFirstStatus = first.status()
  expect(first.status(), '收集端应接受报告').toBe(204)

  // demo 下 CSP 报告只进 *-csp-report.log（additivity=false），不进 docker stdout
  const bootName = process.env.E2E_BOOT_CONTAINER
  expect(bootName, 'E2E_BOOT_CONTAINER 须由 run-csp-e2e.sh 导出').toBeTruthy()
  const logFile = '/app/logs/mugsun-boot-csp-report.log'
  const logs = execSync(
    'docker exec ' +
      JSON.stringify(bootName) +
      ' sh -c ' +
      JSON.stringify('tail -n 200 ' + logFile),
    { encoding: 'utf-8', maxBuffer: 2 * 1024 * 1024 }
  )
  expect(logs, 'csp-report 日志应有 csp-violation').toMatch(/csp-violation/)
  expect(logs, '日志不得含报告 URL 的 query secret').not.toContain(secret)
  // blocked 只留 origin，不应残留带 query 的完整 WS 路径
  expect(logs, 'blocked 应脱敏为 origin').toMatch(/wss:\/\/demo\.example\.com/)
  expect(logs).not.toContain('/api/ws/message')
  bypassResult.cspReportSanitized = true

  // 限流：对标 boot 连发至 429（默认 30/IP/分；可用 MUGSUN_DEMO_CSP_PER_IP_PER_MINUTE 调小）
  let got429 = false
  let last = 0
  const burst = 80
  for (let i = 0; i < burst; i++) {
    last = (await postReport()).status()
    if (last === 429) {
      got429 = true
      break
    }
    expect([204, 429], `CSP 报告状态异常 ${last}`).toContain(last)
  }
  bypassResult.cspReportRateLimit = { got429, last, burst }
  expect(got429, `连发 ${burst} 次内应出现 429，最后状态 ${last}`).toBe(true)
})
