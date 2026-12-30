import { test, type Browser, type Page } from '@playwright/test'
import {
  BASE_URL,
  captureAuthSnapshot,
  createPageAuditSession,
  type AuthSnapshot
} from './helpers/audit-harness'

let auth: AuthSnapshot

/** 从 sessionStorage 快照中提取当前 Sa-Token，用于跨组并发跑测时的 401 踢出预检 */
function extractAccessToken(snapshot: AuthSnapshot): string {
  for (const val of Object.values(snapshot.sessionStorage)) {
    if (!val.includes('accessToken')) continue
    try {
      const parsed = JSON.parse(val)
      if (typeof parsed?.accessToken === 'string' && parsed.accessToken) {
        return parsed.accessToken
      }
    } catch {
      /* ignore non-JSON entries */
    }
  }
  return ''
}

/** 复用登录态；仅当并发终端挤掉当前 token（/api/auth/info 返回 401）时自动重登刷新 */
async function ensureFreshAuth(browser: Browser): Promise<AuthSnapshot> {
  const token = extractAccessToken(auth)
  if (token) {
    try {
      const res = await fetch(`${BASE_URL}/api/auth/info`, {
        headers: { Authorization: token }
      })
      if (res.status === 200) {
        return auth
      }
    } catch {
      /* fall through to re-capture */
    }
  }
  auth = await captureAuthSnapshot(browser)
  return auth
}

/** 等待页面请求稳定（短超时兜底，不阻塞长轮询页面） */
async function settle(page: Page, ms = 450): Promise<void> {
  await page.waitForLoadState('networkidle', { timeout: 6_000 }).catch(() => {})
  await page.waitForTimeout(ms)
}

/** 关闭当前可见的弹窗/抽屉，防止残留遮罩影响后续多视口检查 */
async function closeVisibleOverlays(page: Page): Promise<void> {
  for (let i = 0; i < 3; i++) {
    const closeBtn = page
      .locator(
        '.el-message-box__headerbtn:visible, .el-dialog__headerbtn:visible, .el-drawer__close-btn:visible'
      )
      .last()
    if (await closeBtn.isVisible().catch(() => false)) {
      await closeBtn.click().catch(() => {})
      await page.waitForTimeout(250)
    } else {
      break
    }
  }
}

test.describe('Group 3 Audit: Track (13) + GIS (6)', () => {
  test.beforeAll(async ({ browser }) => {
    auth = await captureAuthSnapshot(browser)
    test.info().annotations.push({ type: 'baseURL', description: BASE_URL })
  })

  // ============================================================================
  // TRACK (13 pages: #76 - #88)
  // ============================================================================

  test('#76 track/overview — 数据概览', async ({ browser }) => {
    const session = await createPageAuditSession(browser, await ensureFreshAuth(browser), {
      id: 76,
      module: 'track',
      slug: 'overview',
      route: '#/track/overview',
      version: 'v2'
    })
    const { page } = session
    try {
      await session.goto()
      await session.checkViewport('1440-initial-light')
      await session.captureKeyframe('01-initial-light-1440')

      // 检查指标卡 tabular-nums 与趋势图画布渲染
      const metricsInfo = await page.evaluate(() => {
        const counts = Array.from(document.querySelectorAll('.track-stat-count'))
        const tabularOk = counts.every((el) =>
          getComputedStyle(el).fontVariantNumeric.includes('tabular-nums')
        )
        const canvasCount = document.querySelectorAll('canvas').length
        const trendCanvas = Boolean(
          document.querySelector('[data-testid="track-trend-chart"] canvas')
        )
        return { cardCount: counts.length, tabularOk, canvasCount, trendCanvas }
      })
      session.note(
        `KPI卡片=${metricsInfo.cardCount}, tabular-nums=${metricsInfo.tabularOk}, canvas=${metricsInfo.canvasCount}, trendCanvas=${metricsInfo.trendCanvas}`
      )
      if (metricsInfo.cardCount > 0 && !metricsInfo.tabularOk) {
        session.recordError('track/overview 指标卡未启用 tabular-nums 等宽数字')
      }
      if (!metricsInfo.trendCanvas) {
        session.recordError('track/overview 趋势图画布未就绪')
      }

      // 切换时间范围：今天 -> 近 30 天 -> 近 7 天
      for (const label of ['今天', '近 30 天', '近 7 天']) {
        const btn = page.locator(`.track-toolbar .el-radio-button:has-text("${label}")`).first()
        if (await btn.isVisible().catch(() => false)) {
          await btn.click()
          await settle(page, 400)
          session.note(`切换时间范围=${label}`)
        }
      }

      // 切换页面排行维度：入口页 -> 退出页 -> 访问最多
      for (const label of ['入口页', '退出页', '访问最多']) {
        const btn = page
          .locator(`[data-testid="track-page-rank-type"] .el-radio-button:has-text("${label}")`)
          .first()
        if (await btn.isVisible().catch(() => false)) {
          await btn.click()
          await settle(page, 350)
          session.note(`页面排行切换=${label}`)
        }
      }

      // 点击刷新
      await session.clickIfVisible(page.locator('.track-toolbar button:has-text("刷新")'), 450)
      await session.captureKeyframe('02-interaction')

      await session.runStandardMultiStateAudit()
    } finally {
      await session.finish()
    }
  })

  test('#77 track/ask — 问数据', async ({ browser }) => {
    const session = await createPageAuditSession(browser, await ensureFreshAuth(browser), {
      id: 77,
      module: 'track',
      slug: 'ask',
      route: '#/track/ask'
    })
    const { page } = session
    try {
      await session.goto()
      await session.checkViewport('1440-initial-light')
      await session.captureKeyframe('01-initial-light-1440')

      // 点击首个快捷提问按钮
      const sampleBtn = page.locator('.track-ask-samples button:visible').first()
      if (await sampleBtn.isVisible().catch(() => false)) {
        const sampleText = ((await sampleBtn.textContent()) || '').trim()
        await sampleBtn.click()
        await settle(page, 800)
        const hasResult = await page
          .locator('.track-ask-result:visible')
          .isVisible()
          .catch(() => false)
        const hasErrAlert = await page
          .locator('.track-ask-body .el-alert--error:visible')
          .isVisible()
          .catch(() => false)
        session.note(`点击快捷提问「${sampleText}」-> result=${hasResult}, errAlert=${hasErrAlert}`)
      }

      // 手动输入提问并点击「提问」
      const textarea = page.locator('.track-ask-input textarea:visible').first()
      if (await textarea.isVisible().catch(() => false)) {
        await textarea.fill('访问量怎么样')
        const askBtn = page.locator('.track-ask-input button:has-text("提问")').first()
        if (await askBtn.isVisible().catch(() => false)) {
          await askBtn.click()
          await settle(page, 800)
          const hasResult = await page
            .locator('.track-ask-result:visible')
            .isVisible()
            .catch(() => false)
          session.note(`输入自定义提问「访问量怎么样」-> result=${hasResult}`)
        }
      }

      await session.captureKeyframe('02-interaction')
      await session.runStandardMultiStateAudit()
    } finally {
      await session.finish()
    }
  })

  test('#78 track/event — 事件分析', async ({ browser }) => {
    const session = await createPageAuditSession(browser, await ensureFreshAuth(browser), {
      id: 78,
      module: 'track',
      slug: 'event',
      route: '#/track/event',
      version: 'v2'
    })
    const { page } = session
    try {
      await session.goto()
      await session.checkViewport('1440-initial-light')
      await session.captureKeyframe('01-initial-light-1440')

      // 切换天数
      await session.clickIfVisible(
        page.locator('.track-toolbar .el-radio-button:has-text("近 30 天")'),
        400
      )

      // 事件名筛选 + 查询 + 重置
      const eventInput = page.locator('.track-event-input input:visible').first()
      if (await eventInput.isVisible().catch(() => false)) {
        await eventInput.fill('$pageview')
        await session.clickIfVisible(page.locator('.track-toolbar button:has-text("查询")'), 450)
        session.note('事件名筛选=$pageview')
        await session.clickIfVisible(page.locator('.track-toolbar button:has-text("重置")'), 450)
        session.note('已重置事件筛选')
      }

      // 实时事件流 暂停 / 继续
      const pauseBtn = page.locator('.track-realtime-ops button:visible').first()
      if (await pauseBtn.isVisible().catch(() => false)) {
        await pauseBtn.click()
        await page.waitForTimeout(250)
        await pauseBtn.click()
        await page.waitForTimeout(250)
        session.note('实时事件流已测试暂停与继续')
      }

      // 若表格有数据，打开事件趋势抽屉检查图表
      const viewBtn = page.locator('.art-table-card .el-table__body button:visible').first()
      if (await viewBtn.isVisible().catch(() => false)) {
        await viewBtn.click()
        await settle(page, 600)
        const drawerVisible = await page
          .locator('.el-drawer:visible')
          .isVisible()
          .catch(() => false)
        const drawerCanvas = await page.locator('.el-drawer:visible canvas').count()
        session.note(`事件趋势抽屉 visible=${drawerVisible}, canvas=${drawerCanvas}`)
        await session.captureKeyframe('02-interaction')
        await closeVisibleOverlays(page)
      } else {
        session.note('事件表格当前无数据行，跳过趋势抽屉')
        await session.captureKeyframe('02-interaction')
      }

      await session.runStandardMultiStateAudit()
    } finally {
      await session.finish()
    }
  })

  test('#79 track/perf — 性能分析', async ({ browser }) => {
    const session = await createPageAuditSession(browser, await ensureFreshAuth(browser), {
      id: 79,
      module: 'track',
      slug: 'perf',
      route: '#/track/perf'
    })
    const { page } = session
    try {
      await session.goto()
      await session.checkViewport('1440-initial-light')
      await session.captureKeyframe('01-initial-light-1440')

      const cardCount = await page.locator('.track-metric-card:visible').count()
      const rowCount = await page.locator('.track-detail-card .el-table__body tr').count()
      session.note(`Web Vitals卡片=${cardCount}, 分位明细行=${rowCount}`)

      // 切换天数与路由筛选
      await session.clickIfVisible(
        page.locator('.track-toolbar .el-radio-button:has-text("近 30 天")'),
        400
      )
      const routeInput = page.locator('.track-route-input input:visible').first()
      if (await routeInput.isVisible().catch(() => false)) {
        await routeInput.fill('/dashboard')
        await session.clickIfVisible(page.locator('.track-toolbar button:has-text("查询")'), 450)
        session.note('路由筛选=/dashboard')
        await session.captureKeyframe('02-interaction')
        await session.clickIfVisible(page.locator('.track-toolbar button:has-text("重置")'), 450)
      } else {
        await session.captureKeyframe('02-interaction')
      }

      await session.runStandardMultiStateAudit()
    } finally {
      await session.finish()
    }
  })

  test('#80 track/error — 错误监控', async ({ browser }) => {
    const session = await createPageAuditSession(browser, await ensureFreshAuth(browser), {
      id: 80,
      module: 'track',
      slug: 'error',
      route: '#/track/error',
      version: 'v2'
    })
    const { page } = session
    try {
      await session.goto()
      await session.checkViewport('1440-initial-light')
      await session.captureKeyframe('01-initial-light-1440')

      // 切换统计天数：近 30 天 -> 今天 -> 近 30 天（扩大命中错误数据概率）
      for (const label of ['今天', '近 30 天']) {
        await session.clickIfVisible(
          page.locator(`.track-toolbar .el-radio-button:has-text("${label}")`),
          450
        )
        session.note(`错误列表天数切换=${label}`)
      }

      // 若有错误行，打开错误详情抽屉并展开首行检查堆栈与还原区块
      const viewBtn = page.locator('.art-table-card .el-table__body button:visible').first()
      if (await viewBtn.isVisible().catch(() => false)) {
        await viewBtn.click()
        await settle(page, 600)
        const drawer = page.locator('.el-drawer:visible').last()
        if (await drawer.isVisible().catch(() => false)) {
          const detailRow = drawer.locator('.el-table__body tr').first()
          if (await detailRow.isVisible().catch(() => false)) {
            await detailRow.click().catch(() => {})
            await page.waitForTimeout(450)
          }
          const expandVisible = await drawer
            .locator('.track-error-expand:visible')
            .isVisible()
            .catch(() => false)
          const replayPlaceholder = await drawer
            .locator('.track-replay-empty:visible')
            .first()
            .textContent()
            .catch(() => '')
          session.note(
            `错误详情抽屉已打开, 堆栈展开=${expandVisible}, 回放占位=${(replayPlaceholder || '').trim() || '有按钮'}`
          )
          await session.captureKeyframe('02-interaction')
          await closeVisibleOverlays(page)
        }
      } else {
        session.note('近30天错误列表为空，未触发详情抽屉')
        await session.captureKeyframe('02-interaction')
      }

      await session.runStandardMultiStateAudit()
    } finally {
      await session.finish()
    }
  })

  test('#81 track/error-issue — 错误问题单', async ({ browser }) => {
    const session = await createPageAuditSession(browser, await ensureFreshAuth(browser), {
      id: 81,
      module: 'track',
      slug: 'error-issue',
      route: '#/track/error-issue',
      version: 'v2'
    })
    const { page } = session
    try {
      await session.goto()
      await session.checkViewport('1440-initial-light')
      await session.captureKeyframe('01-initial-light-1440')

      const pageMounted = await page
        .locator('.track-error-issue-page:visible')
        .isVisible()
        .catch(() => false)
      const backendMissing = await page
        .locator('.track-backend-missing:visible')
        .isVisible()
        .catch(() => false)
      const initialRows = await page.locator('.track-error-issue-page .el-table__body tr').count()
      session.note(
        `mounted=${pageMounted}, backendMissing=${backendMissing}, initialRows=${initialRows}`
      )
      if (!pageMounted || backendMissing) {
        session.recordError(`track/error-issue 未正常挂载或后端缺失(mounted=${pageMounted})`)
      }

      // 1. 状态下拉筛选切换：待处理 -> 清空恢复
      const statusSelect = page.locator('.track-status-select:visible').first()
      if (await statusSelect.isVisible().catch(() => false)) {
        await statusSelect.click()
        await page.waitForTimeout(250)
        const openOpt = page
          .locator('.el-select-dropdown:visible .el-select-dropdown__item:has-text("待处理")')
          .first()
        if (await openOpt.isVisible().catch(() => false)) {
          await openOpt.click()
          await settle(page, 450)
          const openRows = await page.locator('.track-error-issue-page .el-table__body tr').count()
          session.note(`状态筛选=待处理 -> rows=${openRows}`)
        }
        // 清空状态筛选
        await statusSelect.hover().catch(() => {})
        const clearIcon = statusSelect.locator('.el-select__clear, .el-input__clear').first()
        if (await clearIcon.isVisible().catch(() => false)) {
          await clearIcon.click()
          await settle(page, 400)
        } else {
          await page.keyboard.press('Escape').catch(() => {})
        }
      }

      // 2. release + 仅看复发筛选 + 查询
      const releaseInput = page.locator('.track-release-input input:visible').first()
      if (await releaseInput.isVisible().catch(() => false)) {
        await releaseInput.fill('1.0.0')
      }
      const regressedCb = page.locator('.track-toolbar .el-checkbox:visible').first()
      if (await regressedCb.isVisible().catch(() => false)) {
        await regressedCb.click()
        await settle(page, 350)
      }
      await session.clickIfVisible(page.locator('.track-toolbar button:has-text("查询")'), 450)
      const filteredRows = await page.locator('.track-error-issue-page .el-table__body tr').count()
      session.note(`release=1.0.0 + 仅看复发筛选 -> rows=${filteredRows}`)

      // 3. 恢复无过滤查询
      if (await releaseInput.isVisible().catch(() => false)) {
        await releaseInput.fill('')
      }
      if (await regressedCb.isVisible().catch(() => false)) {
        await regressedCb.click()
        await settle(page, 350)
      }
      await session.clickIfVisible(page.locator('.track-toolbar button:has-text("查询")'), 450)

      // 4. 若列表有数据行，打开详情抽屉并试开指派对话框（不提交，取消关闭）
      const viewBtn = page.locator('.art-table-card .el-table__body button:visible').first()
      if (await viewBtn.isVisible().catch(() => false)) {
        await viewBtn.click()
        await settle(page, 600)
        const drawer = page.locator('.el-drawer:visible').last()
        if (await drawer.isVisible().catch(() => false)) {
          const assignBtn = drawer.locator('button:visible:has-text("指派")').first()
          if (await assignBtn.isVisible().catch(() => false)) {
            await assignBtn.click()
            await page.waitForTimeout(350)
            const dlgShown = await page
              .locator('.el-dialog:visible')
              .isVisible()
              .catch(() => false)
            session.note(`问题单详情+指派弹窗=${dlgShown}`)
            await session.captureKeyframe('02-interaction')
            await closeVisibleOverlays(page)
          } else {
            session.note('问题单详情抽屉已打开')
            await session.captureKeyframe('02-interaction')
            await closeVisibleOverlays(page)
          }
        }
      } else {
        session.note('问题单列表为空，跳过详情抽屉')
        await session.captureKeyframe('02-interaction')
      }

      await session.runStandardMultiStateAudit()
    } finally {
      await session.finish()
    }
  })

  test('#82 track/replay — 会话回放', async ({ browser }) => {
    const session = await createPageAuditSession(browser, await ensureFreshAuth(browser), {
      id: 82,
      module: 'track',
      slug: 'replay',
      route: '#/track/replay',
      version: 'v2'
    })
    const { page } = session
    try {
      await session.goto()
      await session.checkViewport('1440-initial-light')
      await session.captureKeyframe('01-initial-light-1440')

      // 筛选：仅含错误 -> 全部
      await session.clickIfVisible(
        page.locator('.track-toolbar .el-radio-button:has-text("仅含错误")'),
        450
      )
      await session.clickIfVisible(
        page.locator('.track-toolbar .el-radio-button:has-text("全部")'),
        450
      )
      session.note(
        `已切换 仅含错误/全部 筛选, consoleWarnings=${session.summary.consoleWarnings.length}`
      )
      if (session.summary.consoleWarnings.length > 0) {
        session.recordError(
          `track/replay 切换筛选出现 Vue 警告: ${session.summary.consoleWarnings.join('; ')}`
        )
      }

      // 列设置弹层检查（ArtTableHeader 右上按钮）
      const headerBtns = page.locator('.art-table-card .table-header button:visible')
      const hdrCount = await headerBtns.count()
      if (hdrCount > 0) {
        await headerBtns
          .last()
          .click()
          .catch(() => {})
        await page.waitForTimeout(300)
        const popVisible = await page
          .locator('.el-popover:visible')
          .isVisible()
          .catch(() => false)
        session.note(`表格头部列设置按钮数=${hdrCount}, popover=${popVisible}`)
        await page.keyboard.press('Escape').catch(() => {})
        await page.waitForTimeout(200)
      }

      // 若有回放行，点击播放打开 ReplayPlayerDrawer
      const playBtn = page
        .locator('.track-replay-play:visible, .art-table-card .el-table__body button:visible')
        .first()
      if (await playBtn.isVisible().catch(() => false)) {
        await playBtn.click()
        await settle(page, 800)
        const drawerVisible = await page
          .locator('.el-drawer:visible')
          .isVisible()
          .catch(() => false)
        session.note(`回放播放器抽屉 visible=${drawerVisible}`)
        await session.captureKeyframe('02-interaction')
        await closeVisibleOverlays(page)
      } else {
        session.note('会话回放列表为空，跳过播放器抽屉')
        await session.captureKeyframe('02-interaction')
      }

      await session.runStandardMultiStateAudit()
    } finally {
      await session.finish()
    }
  })

  test('#83 track/user — 用户行为细查', async ({ browser }) => {
    const session = await createPageAuditSession(browser, await ensureFreshAuth(browser), {
      id: 83,
      module: 'track',
      slug: 'user',
      route: '#/track/user'
    })
    const { page } = session
    try {
      await session.goto()
      await session.checkViewport('1440-initial-light')
      await session.captureKeyframe('01-initial-light-1440')

      // 系统用户模式：远程搜索 admin 并选中查询
      const userSelect = page.locator('.track-user-select:visible').first()
      if (await userSelect.isVisible().catch(() => false)) {
        await userSelect.click()
        await page.waitForTimeout(250)
        const userInput = userSelect.locator('input').first()
        if (await userInput.isVisible().catch(() => false)) {
          await userInput.fill('admin')
          await settle(page, 600)
        }
        const opt = page.locator('.el-select-dropdown__item:visible').first()
        if (await opt.isVisible().catch(() => false)) {
          const optText = ((await opt.textContent()) || '').trim()
          await opt.click()
          await page.waitForTimeout(200)
          await session.clickIfVisible(page.locator('.track-toolbar button:has-text("查询")'), 700)
          const sessions = await page.locator('.track-session').count()
          session.note(`用户搜索选中「${optText}」查询 -> 会话组数=${sessions}`)
        } else {
          session.note('用户远程搜索无下拉项')
        }
      }

      await session.captureKeyframe('02-interaction')

      // 切换访客 UUID 模式验证表单联动后再切回系统用户
      await session.clickIfVisible(
        page.locator('.track-toolbar .el-radio-button:has-text("访客 UUID")'),
        250
      )
      await session.clickIfVisible(
        page.locator('.track-toolbar .el-radio-button:has-text("系统用户")'),
        250
      )

      await session.runStandardMultiStateAudit()
    } finally {
      await session.finish()
    }
  })

  test('#84 track/funnel — 漏斗分析', async ({ browser }) => {
    const session = await createPageAuditSession(browser, await ensureFreshAuth(browser), {
      id: 84,
      module: 'track',
      slug: 'funnel',
      route: '#/track/funnel'
    })
    const { page } = session
    try {
      await session.goto()
      await session.checkViewport('1440-initial-light')
      await session.captureKeyframe('01-initial-light-1440')

      // 添加步骤（2 -> 3）再删除第 3 步（3 -> 2）
      const initialSteps = await page.locator('.track-funnel-step').count()
      await session.clickIfVisible(page.locator('.track-funnel-add'), 250)
      const afterAdd = await page.locator('.track-funnel-step').count()
      const delLastBtn = page
        .locator('.track-funnel-step')
        .last()
        .locator('button[title="删除"], button.el-button--danger')
        .first()
      if (await delLastBtn.isVisible().catch(() => false)) {
        await delLastBtn.click()
        await page.waitForTimeout(250)
      }
      const afterDel = await page.locator('.track-funnel-step').count()
      session.note(`漏斗步骤增删: ${initialSteps} -> ${afterAdd} -> ${afterDel}`)

      // 尝试为前两步选择不同事件并触发分析查询
      const stepSelects = page.locator('.track-funnel-step-select')
      let picked = 0
      const chosenTexts: string[] = []
      for (let i = 0; i < 2; i++) {
        const sel = stepSelects.nth(i)
        if (!(await sel.isVisible().catch(() => false))) break
        await sel.click()
        await page.waitForTimeout(300)
        const opts = page.locator('.el-select-dropdown:visible .el-select-dropdown__item')
        const optCount = await opts.count()
        if (optCount > i) {
          const targetOpt = opts.nth(i)
          chosenTexts.push(((await targetOpt.textContent()) || '').trim())
          await targetOpt.click()
          await page.waitForTimeout(200)
          picked++
        } else {
          await page.keyboard.press('Escape').catch(() => {})
          break
        }
      }

      if (picked === 2) {
        await session.clickIfVisible(page.locator('.track-toolbar button:has-text("查询")'), 700)
        const chartCanvas = await page.locator('.track-funnel-chart canvas').count()
        session.note(`已选2步(${chosenTexts.join(' -> ')})并查询, chartCanvas=${chartCanvas}`)
      } else {
        session.note(`可选事件不足2个(picked=${picked})，保留空态检查`)
      }

      await session.captureKeyframe('02-interaction')
      await session.runStandardMultiStateAudit()
    } finally {
      await session.finish()
    }
  })

  test('#85 track/spatial — 空间行为', async ({ browser }) => {
    const session = await createPageAuditSession(browser, await ensureFreshAuth(browser), {
      id: 85,
      module: 'track',
      slug: 'spatial',
      route: '#/track/spatial'
    })
    const { page } = session
    try {
      await session.goto()
      await session.checkViewport('1440-initial-light')
      await session.captureKeyframe('01-initial-light-1440')

      // 聚合热力模式下点击查询
      await session.clickIfVisible(page.locator('.track-toolbar button:has-text("查询")'), 700)
      session.note('聚合热力模式已查询')

      // 漏斗筛选 Popover 开关验证
      const funnelTrigger = page.locator('.track-funnel-trigger:visible').first()
      if (await funnelTrigger.isVisible().catch(() => false)) {
        await funnelTrigger.click()
        await page.waitForTimeout(300)
        const popVisible = await page
          .locator('.track-spatial-funnel-popover:visible')
          .isVisible()
          .catch(() => false)
        session.note(`漏斗筛选弹层 visible=${popVisible}`)
        await funnelTrigger.click()
        await page.waitForTimeout(200)
      }

      // 切换到事件点模式并查询
      await session.clickIfVisible(
        page.locator('.track-toolbar .el-radio-button:has-text("事件点")'),
        250
      )
      await session.clickIfVisible(page.locator('.track-toolbar button:has-text("查询")'), 700)
      const mapCanvas = await page.locator('.track-spatial-map-wrap canvas').count()
      session.note(`事件点模式已查询, mapCanvas=${mapCanvas}`)

      await session.captureKeyframe('02-interaction')
      await session.runStandardMultiStateAudit()
    } finally {
      await session.finish()
    }
  })

  test('#86 track/retention — 留存分析', async ({ browser }) => {
    const session = await createPageAuditSession(browser, await ensureFreshAuth(browser), {
      id: 86,
      module: 'track',
      slug: 'retention',
      route: '#/track/retention'
    })
    const { page } = session
    try {
      await session.goto()
      await session.checkViewport('1440-initial-light')
      await session.captureKeyframe('01-initial-light-1440')

      // 周期切换：近 14 天 -> 近 30 天 -> 近 7 天
      for (const label of ['近 14 天', '近 30 天', '近 7 天']) {
        await session.clickIfVisible(
          page.locator(`.track-toolbar .el-radio-button:has-text("${label}")`),
          500
        )
        const rows = await page.locator('.track-retention-grid tbody tr').count()
        session.note(`留存周期=${label}, cohort行=${rows}`)
      }

      await session.clickIfVisible(page.locator('.track-toolbar button:has-text("查询")'), 500)
      await session.captureKeyframe('02-interaction')
      await session.runStandardMultiStateAudit()
    } finally {
      await session.finish()
    }
  })

  test('#87 track/journey — 访问路径', async ({ browser }) => {
    const session = await createPageAuditSession(browser, await ensureFreshAuth(browser), {
      id: 87,
      module: 'track',
      slug: 'journey',
      route: '#/track/journey'
    })
    const { page } = session
    try {
      await session.goto()
      await session.checkViewport('1440-initial-light')
      await session.captureKeyframe('01-initial-light-1440')

      // 切换起点方式：从入口页开始 -> 任意位置
      await session.clickIfVisible(
        page.locator(
          '[data-testid="track-journey-start"] .el-radio-button:has-text("从入口页开始")'
        ),
        450
      )
      await session.clickIfVisible(
        page.locator('[data-testid="track-journey-start"] .el-radio-button:has-text("任意位置")'),
        450
      )
      session.note('已切换起点模式')

      // 若起点列有页面行，选择首行展开下一列
      const firstRow = page
        .locator('[data-testid="track-journey-col-0"] .track-journey-row.is-choosable')
        .first()
      if (await firstRow.isVisible().catch(() => false)) {
        const rowTitle = (await firstRow.getAttribute('title')) || ''
        await firstRow.click()
        await settle(page, 600)
        const colCount = await page.locator('.track-journey-column').count()
        session.note(`选中起点「${rowTitle}」-> 展开列数=${colCount}`)
        await session.captureKeyframe('02-interaction')
        // 验证清空路径
        await session.clickIfVisible(page.locator('[data-testid="track-journey-clear"]'), 300)
      } else {
        session.note('起点列无可选页面数据，展示空态')
        await session.captureKeyframe('02-interaction')
      }

      await session.runStandardMultiStateAudit()
    } finally {
      await session.finish()
    }
  })

  test('#88 track/app — 接入管理（含 CRUD 闭环与 5 个 Tab 检查）', async ({ browser }) => {
    const session = await createPageAuditSession(browser, await ensureFreshAuth(browser), {
      id: 88,
      module: 'track',
      slug: 'app',
      route: '#/track/app',
      version: 'v2'
    })
    const { page } = session
    const testAppName = `audit_g3_app_${Date.now().toString().slice(-6)}`
    let created = false

    const cleanupApp = async (): Promise<void> => {
      try {
        await closeVisibleOverlays(page)
        // 确保回到应用管理 tab
        const appTab = page.locator('.el-tabs__item:has-text("应用管理")').first()
        if (await appTab.isVisible().catch(() => false)) {
          await appTab.click().catch(() => {})
          await page.waitForTimeout(350)
        }
        const row = page.locator(`.el-table__body tr:has-text("${testAppName}")`).first()
        if (await row.isVisible().catch(() => false)) {
          const delBtn = row.locator('button').last()
          await delBtn.click()
          await page.waitForTimeout(350)
          const confirmBtn = page
            .locator('.el-message-box:visible .el-message-box__btns .el-button--primary')
            .first()
          if (await confirmBtn.isVisible().catch(() => false)) {
            await confirmBtn.click()
            await settle(page, 600)
            session.note(`兜底已清理测试应用 ${testAppName}`)
          }
        }
      } catch {
        /* ignore cleanup errors */
      }
    }

    try {
      await session.goto()
      await session.checkViewport('1440-initial-light')
      await session.captureKeyframe('01-initial-light-1440')

      // 1. 新增应用弹窗：空提交校验
      const addBtn = page.locator('button:visible:has-text("新增应用")').first()
      if (await addBtn.isVisible().catch(() => false)) {
        await addBtn.click()
        const dialog = page.locator('.track-app-dialog:visible, .el-dialog:visible').last()
        await dialog.waitFor({ state: 'visible', timeout: 5_000 })
        await page.waitForTimeout(300)

        const submitBtn = dialog.locator('.dialog-footer .el-button--primary').first()
        await submitBtn.click()
        await page.waitForTimeout(350)
        const errCount = await dialog.locator('.el-form-item__error:visible').count()
        session.note(`新增应用空提交校验红字数=${errCount}`)
        await session.captureKeyframe('02-dialog-validation')

        // 2. 实增测试应用（audit_g3_ 前缀）
        const nameInput = dialog.locator('input[placeholder*="应用名称"]').first()
        await nameInput.fill(testAppName)
        await submitBtn.click()
        await settle(page, 700)

        // 检查「应用创建成功」弹窗并关闭
        const createdDlg = page.locator('.el-dialog:visible:has-text("应用创建成功")').last()
        if (await createdDlg.isVisible({ timeout: 5_000 }).catch(() => false)) {
          created = true
          const snippetOverflow = await createdDlg
            .locator('.track-created-snippet')
            .evaluate((el) => el.scrollWidth > el.clientWidth + 2)
            .catch(() => false)
          session.note(
            `新增应用成功(${testAppName})，已展示 AppKey 与接入片段, snippetOverflow=${snippetOverflow}`
          )
          if (snippetOverflow) {
            session.recordError('track/app 新增成功弹窗代码片段横向截断')
          }
          await session.captureKeyframe('02-interaction')
          await createdDlg.locator('button:has-text("知道了")').first().click()
          await page.waitForTimeout(350)
        } else {
          // 即使未弹成功框也检查列表是否出现
          const rowExists = await page
            .locator(`.el-table__body tr:has-text("${testAppName}")`)
            .first()
            .isVisible()
            .catch(() => false)
          created = rowExists
          session.note(`新增应用后列表出现=${rowExists}`)
        }
      }

      // 3. 检查编辑弹窗（对刚新增的测试应用）
      if (created) {
        const targetRow = page.locator(`.el-table__body tr:has-text("${testAppName}")`).first()
        if (await targetRow.isVisible().catch(() => false)) {
          const editBtn = targetRow
            .locator('.el-table-fixed-column--right button, td:last-child button')
            .first()
          if (await editBtn.isVisible().catch(() => false)) {
            await editBtn.click()
            const editDlg = page.locator('.track-app-dialog:visible, .el-dialog:visible').last()
            if (await editDlg.isVisible({ timeout: 4_000 }).catch(() => false)) {
              const remarkArea = editDlg.locator('textarea').first()
              if (await remarkArea.isVisible().catch(() => false)) {
                await remarkArea.fill('audit_g3 edited remark')
              }
              await editDlg.locator('.dialog-footer .el-button--primary').first().click()
              await settle(page, 500)
              session.note(`编辑应用 ${testAppName} 保存成功`)
            }
          }
        }
      }

      // 4. 逐一检查其余 4 个 Tab：事件定义 / 符号表 / 圈选规则 / 接入健康
      // 4a. 事件定义
      await session.clickIfVisible(page.locator('.el-tabs__item:has-text("事件定义")'), 500)
      const defInput = page.locator('.track-def-input input:visible').first()
      if (await defInput.isVisible().catch(() => false)) {
        await defInput.fill('$pageview')
        await session.clickIfVisible(page.locator('#pane-eventDef button:has-text("查询")'), 400)
        await defInput.fill('')
        await session.clickIfVisible(page.locator('#pane-eventDef button:has-text("查询")'), 400)
        const defEditBtn = page.locator('#pane-eventDef .el-table__body button:visible').first()
        if (await defEditBtn.isVisible().catch(() => false)) {
          await defEditBtn.click()
          await page.waitForTimeout(350)
          session.note('事件定义编辑弹窗已检查')
          await closeVisibleOverlays(page)
        } else {
          session.note('事件定义 tab 已加载(无行可编辑)')
        }
      }

      // 4b. 符号表 + 上传符号表弹窗检查
      await session.clickIfVisible(page.locator('.el-tabs__item:has-text("符号表")'), 500)
      if (
        await session.clickIfVisible(page.locator('button:visible:has-text("上传符号表")'), 350)
      ) {
        const upDlg = page
          .locator('.el-dialog:visible:has-text("上传符号表")')
          .isVisible()
          .catch(() => false)
        session.note(`符号表上传弹窗 visible=${await upDlg}`)
        await closeVisibleOverlays(page)
      }

      // 4c. 圈选规则 + 进入圈选提示框检查
      await session.clickIfVisible(page.locator('.el-tabs__item:has-text("圈选规则")'), 500)
      if (await session.clickIfVisible(page.locator('button:visible:has-text("进入圈选")'), 350)) {
        const promptVis = await page
          .locator('.el-message-box:visible')
          .isVisible()
          .catch(() => false)
        session.note(`进入圈选弹窗 visible=${promptVis}`)
        const cancelBtn = page.locator('.el-message-box:visible button:has-text("取消")').first()
        if (await cancelBtn.isVisible().catch(() => false)) {
          await cancelBtn.click()
          await page.waitForTimeout(250)
        } else {
          await closeVisibleOverlays(page)
        }
      }

      // 4d. 接入健康 tab + 刷新 + 拒绝原因抽屉
      await session.clickIfVisible(page.locator('.el-tabs__item:has-text("接入健康")'), 600)
      await session.clickIfVisible(page.locator('[data-testid="track-health-refresh"]'), 450)
      const healthCards = await page.locator('[data-testid="track-health-card"]').count()
      const detailBtn = page.locator('[data-testid="track-health-detail"]:visible').first()
      if (await detailBtn.isVisible().catch(() => false)) {
        await detailBtn.click()
        await settle(page, 500)
        const drawerVis = await page
          .locator('[data-testid="track-health-drawer"]:visible, .el-drawer:visible')
          .first()
          .isVisible()
          .catch(() => false)
        session.note(`接入健康卡片=${healthCards}, 拒绝原因抽屉=${drawerVis}`)
        await closeVisibleOverlays(page)
      } else {
        session.note(`接入健康卡片=${healthCards}`)
      }

      // 5. 切回应用管理并执行删除二次确认（先取消确认保留，再确认删除清理）
      await session.clickIfVisible(page.locator('.el-tabs__item:has-text("应用管理")'), 500)
      if (created) {
        const targetRow = page.locator(`.el-table__body tr:has-text("${testAppName}")`).first()
        if (await targetRow.isVisible().catch(() => false)) {
          const delBtn = targetRow
            .locator('.el-table-fixed-column--right button, td:last-child button')
            .last()
          await delBtn.click()
          await page.waitForTimeout(350)
          const cancelBtn = page.locator('.el-message-box:visible button:has-text("取消")').first()
          if (await cancelBtn.isVisible().catch(() => false)) {
            await cancelBtn.click()
            await page.waitForTimeout(300)
          }
          // 再次删除并确认
          await delBtn.click()
          await page.waitForTimeout(350)
          const confirmBtn = page
            .locator('.el-message-box:visible .el-message-box__btns .el-button--primary')
            .first()
          if (await confirmBtn.isVisible().catch(() => false)) {
            await confirmBtn.click()
            await settle(page, 600)
            const stillThere = await page
              .locator(`.el-table__body tr:has-text("${testAppName}")`)
              .count()
            session.note(`删除测试应用 ${testAppName} 二次确认完成, 残留行=${stillThere}`)
            if (stillThere === 0) created = false
          }
        }
      }

      await session.runStandardMultiStateAudit()
    } finally {
      if (created) {
        await cleanupApp()
      }
      await session.finish()
    }
  })

  // ============================================================================
  // GIS (6 pages: #89 - #94)
  // ============================================================================

  test('#89 gis/workspace — 地图工作台（含 2D/3D Cesium 切换与工具栏）', async ({ browser }) => {
    const session = await createPageAuditSession(browser, await ensureFreshAuth(browser), {
      id: 89,
      module: 'gis',
      slug: 'workspace',
      route: '#/gis/workspace',
      version: 'v2'
    })
    const { page } = session
    try {
      await session.goto()
      // 给底图瓦片留一点加载观测窗口
      await page.waitForTimeout(1200)
      await session.checkViewport('1440-initial-light')
      await session.captureKeyframe('01-initial-light-1440')

      const olCount = await page.locator('.ol-viewport').count()
      const tileErrorHint = await page
        .locator('.gis-tile-error:visible')
        .isVisible()
        .catch(() => false)
      session.note(`olViewport=${olCount}, tileErrorHint=${tileErrorHint}`)

      // 打开左侧图层/标绘/三维/属性面板并切换 Tab，校验 .gis-query 仅归属图层页签
      const layerToggle = page.locator('button.gis-tool[aria-label="图层"]').first()
      if (await layerToggle.isVisible().catch(() => false)) {
        await layerToggle.click()
        await page.waitForTimeout(350)
        for (const tabLabel of ['标绘', '三维', '属性']) {
          await session.clickIfVisible(
            page.locator(`.gis-side-tabs .el-tabs__item:has-text("${tabLabel}")`),
            250
          )
          const queryVisible = await page
            .locator('.gis-query:visible')
            .isVisible()
            .catch(() => false)
          if (queryVisible) {
            session.recordError(`gis/workspace 切换到「${tabLabel}」Tab 时 .gis-query 仍可见`)
          }
        }
        await session.clickIfVisible(
          page.locator('.gis-side-tabs .el-tabs__item:has-text("图层")'),
          250
        )
        // 若目录有图层，点击叠加第一层再开关可见性并移除
        const firstCatalog = page.locator('.gis-hud-panel .gis-feat-row:visible').first()
        if (await firstCatalog.isVisible().catch(() => false)) {
          await firstCatalog.click()
          await settle(page, 500)
          const cb = page.locator('.gis-ov-card .el-checkbox:visible').first()
          if (await cb.isVisible().catch(() => false)) {
            await cb.click()
            await page.waitForTimeout(250)
            await cb.click()
            await page.waitForTimeout(250)
          }
          session.note('已测试叠加图层与显隐切换')
        }
        await session.captureKeyframe('02-interaction')
        await layerToggle.click()
        await page.waitForTimeout(250)
      }

      // 工具栏交互：点工具 -> 漫游工具，测试「跳转坐标」弹窗
      await session.clickIfVisible(page.locator('button.gis-tool[aria-label="点"]'), 200)
      await session.clickIfVisible(page.locator('button.gis-tool[aria-label="漫游"]'), 200)
      if (await session.clickIfVisible(page.locator('button:visible:has-text("跳转坐标")'), 300)) {
        const gotoDlg = page.locator('.el-dialog:visible').last()
        if (await gotoDlg.isVisible().catch(() => false)) {
          await gotoDlg
            .locator('.el-button--primary')
            .first()
            .click()
            .catch(() => {})
          await page.waitForTimeout(350)
          session.note('已测试跳转坐标弹窗')
        }
      }

      // 切换三维并断言 Cesium 3D 画布非纯色渲染（等待 Cesium 模块与高精度瓦片绘出）
      const btn3d = page.locator('.gis-hud-tr .el-radio-button:has-text("三维")').first()
      if (await btn3d.isVisible().catch(() => false)) {
        await btn3d.click()
        const sampleCesium = () =>
          page.evaluate(() => {
            const viewer = (globalThis as unknown as { __cesiumViewer?: any }).__cesiumViewer
            const cesiumCount = document.querySelectorAll('.cesium-viewer').length
            if (!viewer || viewer.isDestroyed?.()) {
              return { cesiumCount, uniqueColors: 0, tilesLoaded: false }
            }
            viewer.scene.requestRender()
            viewer.render()
            const c = viewer.scene.canvas as HTMLCanvasElement
            const gl = c.getContext('webgl2') || c.getContext('webgl')
            const set = new Set<string>()
            if (gl) {
              const px = new Uint8Array(4)
              for (let gx = 1; gx <= 6; gx++) {
                for (let gy = 1; gy <= 6; gy++) {
                  gl.readPixels(
                    Math.floor((c.width * gx) / 7),
                    Math.floor((c.height * gy) / 7),
                    1,
                    1,
                    gl.RGBA,
                    gl.UNSIGNED_BYTE,
                    px
                  )
                  set.add(`${px[0]},${px[1]},${px[2]}`)
                }
              }
            }
            return {
              cesiumCount,
              uniqueColors: set.size,
              tilesLoaded: Boolean(viewer.scene.globe?.tilesLoaded)
            }
          })

        let cesiumDiag = { cesiumCount: 0, uniqueColors: 0, tilesLoaded: false }
        const deadline = Date.now() + 18_000
        while (Date.now() < deadline) {
          await page.waitForTimeout(500)
          cesiumDiag = await sampleCesium()
          if (
            cesiumDiag.cesiumCount >= 1 &&
            cesiumDiag.tilesLoaded &&
            cesiumDiag.uniqueColors >= 8
          ) {
            break
          }
        }
        const activeMode = await page
          .locator('.gis-hud-tr .el-radio-button.is-active')
          .first()
          .textContent()
          .catch(() => '')
        session.note(
          `切换三维结果: cesiumViewer=${cesiumDiag.cesiumCount}, uniqueColors=${cesiumDiag.uniqueColors}, 当前模式=${(activeMode || '').trim()}`
        )
        if (cesiumDiag.cesiumCount < 1 || cesiumDiag.uniqueColors < 6) {
          session.recordError(
            `gis/workspace 3D 画布渲染异常(viewer=${cesiumDiag.cesiumCount}, uniqueColors=${cesiumDiag.uniqueColors})`
          )
        }
        await session.captureKeyframe('02-interaction-3d')
        // 切回二维以便标准多态暗黑/窄屏检测
        await session.clickIfVisible(
          page.locator('.gis-hud-tr .el-radio-button:has-text("二维")'),
          600
        )
      }

      // 1280px HUD 不重叠几何断言（校验顶栏不与左侧工具条/提示条相撞，且「二维」按钮可命中）
      await page.setViewportSize({ width: 1280, height: 800 })
      await page.waitForTimeout(450)
      const hud1280 = await page.evaluate(() => {
        const rect = (sel: string) => {
          const el = document.querySelector(sel)
          if (!el) return null
          const r = el.getBoundingClientRect()
          return r.width > 0 && r.height > 0
            ? { l: r.left, r: r.right, t: r.top, b: r.bottom }
            : null
        }
        const intersects = (
          a: { l: number; r: number; t: number; b: number } | null,
          b: { l: number; r: number; t: number; b: number } | null
        ) => Boolean(a && b && a.l < b.r - 1 && a.r > b.l + 1 && a.t < b.b - 1 && a.b > b.t + 1)
        const hudTop = rect('.gis-hud-top')
        const tl = rect('.gis-hud-tl')
        const tc = rect('.gis-hud-tc')
        const tr = rect('.gis-hud-tr')
        const rail = rect('.gis-hud-rail')
        const coach = rect('.gis-coach')
        const btn2d = document.querySelector('.gis-hud-tr .el-radio-button')
        let btn2dClickable = false
        if (btn2d) {
          const br = btn2d.getBoundingClientRect()
          const hit = document.elementFromPoint(br.left + br.width / 2, br.top + br.height / 2)
          btn2dClickable = Boolean(hit && btn2d.contains(hit))
        }
        return {
          railHitsTop: intersects(rail, hudTop) || intersects(rail, tr),
          coachHitsTop: intersects(coach, hudTop) || intersects(coach, tr),
          topGroupHits: intersects(tl, tc) || intersects(tc, tr) || intersects(tl, tr),
          btn2dClickable
        }
      })
      session.note(
        `1280 HUD几何: railHitsTop=${hud1280.railHitsTop}, coachHitsTop=${hud1280.coachHitsTop}, topGroupHits=${hud1280.topGroupHits}, btn2dClickable=${hud1280.btn2dClickable}`
      )
      if (
        hud1280.railHitsTop ||
        hud1280.coachHitsTop ||
        hud1280.topGroupHits ||
        !hud1280.btn2dClickable
      ) {
        session.recordError(`gis/workspace 1280px HUD 几何碰撞: ${JSON.stringify(hud1280)}`)
      }

      // 390px 窄屏三组顶栏纵向堆叠无叠压且左侧工具栏默认折叠
      await page.setViewportSize({ width: 390, height: 844 })
      await page.waitForTimeout(450)
      const hud390 = await page.evaluate(() => {
        const rect = (sel: string) => {
          const el = document.querySelector(sel)
          if (!el) return null
          const r = el.getBoundingClientRect()
          return r.width > 0 && r.height > 0
            ? { l: r.left, r: r.right, t: r.top, b: r.bottom }
            : null
        }
        const tr = rect('.gis-hud-tr')
        const tl = rect('.gis-hud-tl')
        const tc = rect('.gis-hud-tc')
        const toggle = rect('.gis-mobile-toggle')
        const rail = rect('.gis-hud-rail')
        return {
          stackedOk: Boolean(tr && tl && tc && tl.t >= tr.b - 1 && tc.t >= tl.b - 1),
          toggleVisible: Boolean(toggle),
          railCollapsed: rail === null
        }
      })
      session.note(
        `390 HUD几何: stackedOk=${hud390.stackedOk}, toggleVisible=${hud390.toggleVisible}, railCollapsed=${hud390.railCollapsed}`
      )
      if (!hud390.stackedOk || !hud390.toggleVisible || !hud390.railCollapsed) {
        session.recordError(`gis/workspace 390px 窄屏 HUD 异常: ${JSON.stringify(hud390)}`)
      }

      await page.setViewportSize({ width: 1440, height: 900 })
      await page.waitForTimeout(300)
      await session.runStandardMultiStateAudit()
    } finally {
      await session.finish()
    }
  })

  test('#90 gis/lab — 示例中心（含导航切换、轨迹回放与三维切片）', async ({ browser }) => {
    const session = await createPageAuditSession(browser, await ensureFreshAuth(browser), {
      id: 90,
      module: 'gis',
      slug: 'lab',
      route: '#/gis/lab',
      version: 'v2'
    })
    const { page } = session
    try {
      await session.goto()
      await page.waitForTimeout(1000)
      await session.checkViewport('1440-initial-light')
      await session.captureKeyframe('01-initial-light-1440')

      const navItems = page.locator('.gis-lab-item:visible')
      const itemCount = await navItems.count()
      const itemTitles = await navItems.allTextContents()
      session.note(
        `示例导航数=${itemCount}: ${itemTitles
          .map((s) => s.trim())
          .slice(0, 8)
          .join(', ')}`
      )

      // 优先点击轨迹回放示例（playback）验证播放/暂停/重来
      const playbackBtn = page
        .locator('.gis-lab-item:visible')
        .filter({ hasText: /回放|轨迹/ })
        .first()
      if (await playbackBtn.isVisible().catch(() => false)) {
        await playbackBtn.click()
        await settle(page, 800)
        const playbar = page.locator('.gis-playbar:visible').first()
        if (await playbar.isVisible().catch(() => false)) {
          await session.clickIfVisible(
            playbar.locator('button:has-text("暂停"), button:has-text("播放")'),
            300
          )
          await session.clickIfVisible(playbar.locator('button:has-text("重来")'), 300)
          session.note('轨迹回放示例：已测试播放/暂停与重来')
        }
        await session.captureKeyframe('02-interaction')
      } else if (itemCount > 1) {
        await navItems.nth(1).click()
        await settle(page, 700)
        await session.captureKeyframe('02-interaction')
      }

      // 打开「接入」代码抽屉检查再关闭
      if (
        await session.clickIfVisible(page.locator('.gis-lab-chip button:has-text("接入")'), 400)
      ) {
        const drawerVis = await page
          .locator('.el-drawer:visible')
          .isVisible()
          .catch(() => false)
        session.note(`示例接入代码抽屉 visible=${drawerVis}`)
        await closeVisibleOverlays(page)
      }

      // 点击三维切片示例观察 Cesium 渲染或 WebGL 降级
      const tiles3dBtn = page
        .locator('.gis-lab-item:visible')
        .filter({ hasText: /三维|3D/i })
        .first()
      if (await tiles3dBtn.isVisible().catch(() => false)) {
        await tiles3dBtn.click()
        await page.waitForTimeout(2500)
        const cesiumCount = await page.locator('.cesium-viewer').count()
        const fallbackVis = await page
          .locator('.gis-3d-fallback:visible')
          .isVisible()
          .catch(() => false)
        session.note(`三维切片示例: cesiumViewer=${cesiumCount}, webglFallback=${fallbackVis}`)
        await session.captureKeyframe('02-interaction-3d')
        // 切回首个二维示例以便多视口审片稳定
        if (itemCount > 0) {
          await navItems.first().click()
          await settle(page, 600)
        }
      }

      await session.runStandardMultiStateAudit()
    } finally {
      await session.finish()
    }
  })

  test('#91 gis/layer — 图层库（搜索+入库空校验+实增+删除确认清理）', async ({ browser }) => {
    const session = await createPageAuditSession(browser, await ensureFreshAuth(browser), {
      id: 91,
      module: 'gis',
      slug: 'layer',
      route: '#/gis/layer'
    })
    const { page } = session
    const testLayerName = `audit_g3_layer_${Date.now().toString().slice(-6)}`
    let created = false

    const cleanupLayer = async (): Promise<void> => {
      try {
        await closeVisibleOverlays(page)
        const searchInput = page.locator('.gis-hud-search input:visible').first()
        if (await searchInput.isVisible().catch(() => false)) {
          await searchInput.fill(testLayerName)
          await session.clickIfVisible(page.locator('.gis-hud-head button:has-text("搜索")'), 450)
        }
        const row = page.locator(`.gis-layer-row:has-text("${testLayerName}")`).first()
        if (await row.isVisible().catch(() => false)) {
          await row.locator('button:has-text("删")').first().click()
          await page.waitForTimeout(350)
          const confirmBtn = page
            .locator('.el-message-box:visible .el-message-box__btns .el-button--primary')
            .first()
          if (await confirmBtn.isVisible().catch(() => false)) {
            await confirmBtn.click()
            await settle(page, 500)
            session.note(`兜底已清理测试图层 ${testLayerName}`)
          }
        }
      } catch {
        /* ignore */
      }
    }

    try {
      await session.goto()
      await page.waitForTimeout(800)
      await session.checkViewport('1440-initial-light')
      await session.captureKeyframe('01-initial-light-1440')

      // 1. 打开入库图层弹窗，执行空提交校验
      const addBtn = page.locator('button:visible:has-text("入库图层")').first()
      if (await addBtn.isVisible().catch(() => false)) {
        await addBtn.click()
        const dlg = page.locator('.gis-layer-dialog:visible, .el-dialog:visible').last()
        await dlg.waitFor({ state: 'visible', timeout: 5_000 })
        await page.waitForTimeout(300)

        const saveBtn = dlg.locator('.el-dialog__footer button:has-text("保存")').first()
        await saveBtn.click()
        await page.waitForTimeout(350)
        const warnToast = await page
          .locator('.el-message--warning')
          .first()
          .textContent()
          .catch(() => '')
        session.note(`入库空提交校验提示=${(warnToast || '').trim() || '无'}`)
        await session.captureKeyframe('02-dialog-validation')

        // 2. 填写入库表单（WKT 点）-> 校验格式 -> 保存
        const textInputs = dlg.locator('.el-input__inner')
        await textInputs.nth(0).fill(testLayerName)
        await textInputs.nth(1).fill('audit_g3 test layer')
        await dlg.locator('textarea').first().fill('POINT (116.397428 39.90923)')

        const ingestBtn = dlg.locator('.el-dialog__footer button:has-text("校验格式")').first()
        if (await ingestBtn.isVisible().catch(() => false)) {
          await ingestBtn.click()
          await settle(page, 500)
          const previewText = await dlg
            .locator('.gis-preview')
            .textContent()
            .catch(() => '')
          session.note(`校验格式结果=${(previewText || '').trim()}`)
        }

        await saveBtn.click()
        await settle(page, 700)

        // 3. 搜索验证新建图层 + 重置搜索
        const searchInput = page.locator('.gis-hud-search input:visible').first()
        if (await searchInput.isVisible().catch(() => false)) {
          await searchInput.fill(testLayerName)
          await session.clickIfVisible(page.locator('.gis-hud-head button:has-text("搜索")'), 500)
        }
        const row = page.locator(`.gis-layer-row:has-text("${testLayerName}")`).first()
        created = await row.isVisible().catch(() => false)
        session.note(`实增图层 ${testLayerName} 搜索命中=${created}`)
        await session.captureKeyframe('02-interaction')

        // 4. 删除二次确认：先取消保留，再确认删除清理
        if (created) {
          await row.locator('button:has-text("删")').first().click()
          await page.waitForTimeout(350)
          const cancelBtn = page.locator('.el-message-box:visible button:has-text("取消")').first()
          if (await cancelBtn.isVisible().catch(() => false)) {
            await cancelBtn.click()
            await page.waitForTimeout(250)
          }
          await row.locator('button:has-text("删")').first().click()
          await page.waitForTimeout(350)
          const confirmBtn = page
            .locator('.el-message-box:visible .el-message-box__btns .el-button--primary')
            .first()
          if (await confirmBtn.isVisible().catch(() => false)) {
            await confirmBtn.click()
            await settle(page, 600)
            const remain = await page.locator(`.gis-layer-row:has-text("${testLayerName}")`).count()
            session.note(`删除测试图层完成, 残留=${remain}`)
            if (remain === 0) created = false
          }
        }

        // 清空搜索恢复列表
        if (await searchInput.isVisible().catch(() => false)) {
          await searchInput.fill('')
          await session.clickIfVisible(page.locator('.gis-hud-head button:has-text("搜索")'), 450)
        }
      }

      await session.runStandardMultiStateAudit()
    } finally {
      if (created) {
        await cleanupLayer()
      }
      await session.finish()
    }
  })

  test('#92 gis/provider — 底图配置（卡片切换+实增编辑删除确认清理）', async ({ browser }) => {
    const session = await createPageAuditSession(browser, await ensureFreshAuth(browser), {
      id: 92,
      module: 'gis',
      slug: 'provider',
      route: '#/gis/provider'
    })
    const { page } = session
    let createdCardLabel = ''

    const cleanupProvider = async (): Promise<void> => {
      if (!createdCardLabel) return
      try {
        await closeVisibleOverlays(page)
        const card = page
          .locator('.gis-provider-card')
          .filter({ hasText: createdCardLabel })
          .first()
        if (await card.isVisible().catch(() => false)) {
          await card.click()
          await page.waitForTimeout(250)
          const rmBtn = card.locator('button:has-text("清除配置")').first()
          if (await rmBtn.isVisible().catch(() => false)) {
            await rmBtn.click()
            await page.waitForTimeout(350)
            const confirmBtn = page
              .locator('.el-message-box:visible .el-message-box__btns .el-button--primary')
              .first()
            if (await confirmBtn.isVisible().catch(() => false)) {
              await confirmBtn.click()
              await settle(page, 600)
              session.note(`兜底已清除临时底图配置(${createdCardLabel})`)
            }
          }
        }
      } catch {
        /* ignore */
      }
    }

    try {
      await session.goto()
      await page.waitForTimeout(1000)
      await session.checkViewport('1440-initial-light')
      await session.captureKeyframe('01-initial-light-1440')

      const cards = page.locator('.gis-provider-card')
      const cardCount = await cards.count()
      const cardStates: string[] = []
      for (let i = 0; i < cardCount; i++) {
        const text = ((await cards.nth(i).locator('.gis-provider-head').textContent()) || '')
          .replace(/\s+/g, ' ')
          .trim()
        cardStates.push(text)
      }
      session.note(`底图卡片数=${cardCount}: ${cardStates.join(' | ')}`)

      // 优先选择「自定义瓦片」且处于「默认可用」（无数据库落库行）时进行安全 CRUD 闭环，避免假密钥刷坏瓦片请求
      const xyzCard = page.locator('.gis-provider-card').filter({ hasText: '自定义瓦片' }).first()
      const xyzIsDefault =
        (await xyzCard.isVisible().catch(() => false)) &&
        (await xyzCard
          .locator('.el-tag:has-text("默认可用")')
          .isVisible()
          .catch(() => false))

      if (xyzIsDefault) {
        createdCardLabel = '自定义瓦片'
        await xyzCard.click()
        await page.waitForTimeout(300)

        // 1. 实增：保存当前 OSM 预设配置落库
        await xyzCard.locator('button:has-text("保存")').first().click()
        await settle(page, 600)
        const hasRemove = await xyzCard
          .locator('button:has-text("清除配置")')
          .isVisible()
          .catch(() => false)
        session.note(`自定义瓦片落库保存后 清除配置按钮=${hasRemove}`)

        // 2. 编辑：修改版权归属文本并保存
        const attrInput = xyzCard
          .locator('.el-form-item')
          .filter({ hasText: '版权归属' })
          .locator('input')
          .first()
        if (await attrInput.isVisible().catch(() => false)) {
          await attrInput.fill('© OpenStreetMap audit_g3')
          await xyzCard.locator('button:has-text("保存")').first().click()
          await settle(page, 600)
          session.note('自定义瓦片编辑保存成功')
        }
        await session.captureKeyframe('02-interaction')

        // 3. 删除二次确认：先取消，再确认清除还原为默认可用
        const rmBtn = xyzCard.locator('button:has-text("清除配置")').first()
        if (await rmBtn.isVisible().catch(() => false)) {
          await rmBtn.click()
          await page.waitForTimeout(350)
          const cancelBtn = page.locator('.el-message-box:visible button:has-text("取消")').first()
          if (await cancelBtn.isVisible().catch(() => false)) {
            await cancelBtn.click()
            await page.waitForTimeout(250)
          }
          await rmBtn.click()
          await page.waitForTimeout(350)
          const confirmBtn = page
            .locator('.el-message-box:visible .el-message-box__btns .el-button--primary')
            .first()
          if (await confirmBtn.isVisible().catch(() => false)) {
            await confirmBtn.click()
            await settle(page, 600)
            const restoredDefault = await xyzCard
              .locator('.el-tag:has-text("默认可用")')
              .isVisible()
              .catch(() => false)
            session.note(`清除配置后恢复默认可用=${restoredDefault}`)
            if (restoredDefault) createdCardLabel = ''
          }
        }
      } else {
        // 若自定义瓦片已被持久化，则仅做非破坏性切换各卡片表单检查
        for (let i = 0; i < Math.min(cardCount, 3); i++) {
          await cards.nth(i).click()
          await page.waitForTimeout(250)
        }
        session.note('自定义瓦片已非默认态，已非破坏性遍历检查底图卡片')
        await session.captureKeyframe('02-interaction')
      }

      await session.runStandardMultiStateAudit()
    } finally {
      if (createdCardLabel) {
        await cleanupProvider()
      }
      await session.finish()
    }
  })

  test('#93 gis/scene — 场景管理', async ({ browser }) => {
    const session = await createPageAuditSession(browser, await ensureFreshAuth(browser), {
      id: 93,
      module: 'gis',
      slug: 'scene',
      route: '#/gis/scene'
    })
    const { page } = session
    try {
      await session.goto()
      await page.waitForTimeout(900)
      await session.checkViewport('1440-initial-light')
      await session.captureKeyframe('01-initial-light-1440')

      const initialRows = await page.locator('.gis-scene-row').count()
      const olCount = await page.locator('.ol-viewport').count()
      session.note(`场景数=${initialRows}, olViewport=${olCount}`)

      // 搜索不存在关键字验证空态 -> 清空恢复
      const searchInput = page.locator('.gis-hud-search input:visible').first()
      if (await searchInput.isVisible().catch(() => false)) {
        await searchInput.fill('__audit_g3_no_scene__')
        await session.clickIfVisible(page.locator('.gis-hud-head button:has-text("搜索")'), 450)
        const emptyShown = await page
          .locator('.gis-panel-empty:visible')
          .isVisible()
          .catch(() => false)
        session.note(`场景空搜索态 visible=${emptyShown}`)
        await searchInput.fill('')
        await session.clickIfVisible(page.locator('.gis-hud-head button:has-text("搜索")'), 450)
      }

      // 若有场景行，点击首行预览
      const firstScene = page.locator('.gis-scene-row').first()
      if (await firstScene.isVisible().catch(() => false)) {
        await firstScene.click()
        await settle(page, 450)
        session.note('已点击首条场景预览')
      }

      await session.captureKeyframe('02-interaction')
      await session.runStandardMultiStateAudit()
    } finally {
      await session.finish()
    }
  })

  test('#94 gis/analyze — 空间分析', async ({ browser }) => {
    const session = await createPageAuditSession(browser, await ensureFreshAuth(browser), {
      id: 94,
      module: 'gis',
      slug: 'analyze',
      route: '#/gis/analyze',
      version: 'v2'
    })
    const { page } = session
    try {
      await session.goto()
      await page.waitForTimeout(900)
      await session.checkViewport('1440-initial-light')
      await session.captureKeyframe('01-initial-light-1440')

      // 1. 空表单直接点运算触发校验提示
      const runBtn = page.locator('.gis-analyze-actions button:has-text("运算")').first()
      if (await runBtn.isVisible().catch(() => false)) {
        await runBtn.click()
        await page.waitForTimeout(350)
        const warnText = await page
          .locator('.el-message--warning')
          .first()
          .textContent()
          .catch(() => '')
        session.note(`空提交校验提示=${(warnText || '').trim() || '无'}`)
      }

      // 2. 切换算子下拉（缓冲 -> 质心 -> 缓冲）
      const opSelect = page
        .locator('.gis-analyze-form .el-form-item')
        .filter({ hasText: '运算' })
        .locator('.el-select')
        .first()
      if (await opSelect.isVisible().catch(() => false)) {
        await opSelect.click()
        await page.waitForTimeout(250)
        const centroidOpt = page
          .locator('.el-select-dropdown:visible .el-select-dropdown__item:has-text("质心")')
          .first()
        if (await centroidOpt.isVisible().catch(() => false)) {
          await centroidOpt.click()
          await page.waitForTimeout(250)
          session.note('已切换算子=质心')
        }
        await opSelect.click()
        await page.waitForTimeout(250)
        const bufferOpt = page
          .locator('.el-select-dropdown:visible .el-select-dropdown__item:has-text("缓冲")')
          .first()
        if (await bufferOpt.isVisible().catch(() => false)) {
          await bufferOpt.click()
          await page.waitForTimeout(250)
          session.note('已切回算子=缓冲')
        }
      }

      // 3. 粘贴 GeoJSON Point 执行缓冲运算 -> 验证结果指标卡 -> 重置
      const payloadArea = page.locator('.gis-analyze-form textarea:visible').first()
      if (await payloadArea.isVisible().catch(() => false)) {
        const spellcheckAttr = await payloadArea.getAttribute('spellcheck')
        if (spellcheckAttr !== 'false') {
          session.recordError(
            `gis/analyze GeoJSON 输入框缺少 spellcheck="false" (actual=${spellcheckAttr})`
          )
        }
        const samplePoint = JSON.stringify({
          type: 'FeatureCollection',
          features: [
            {
              type: 'Feature',
              geometry: { type: 'Point', coordinates: [116.397428, 39.90923] },
              properties: { name: 'audit_g3_pt' }
            }
          ]
        })
        await payloadArea.fill(samplePoint)
        await runBtn.click()
        await settle(page, 800)
        const resultText = await page
          .locator('[data-test="gis-analyze-result"]')
          .textContent()
          .catch(() => '')
        session.note(`缓冲分析结果=${(resultText || '').replace(/\s+/g, ' ').trim() || '未显示'}`)
        await session.captureKeyframe('02-interaction')

        // 重置清理地图预览与表单
        await session.clickIfVisible(
          page.locator('.gis-analyze-actions button:has-text("重置")'),
          300
        )
      } else {
        await session.captureKeyframe('02-interaction')
      }

      await session.runStandardMultiStateAudit()
    } finally {
      await session.finish()
    }
  })
})
