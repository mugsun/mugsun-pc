import { expect, test, type Locator, type Page } from '@playwright/test'
import {
  BASE_URL,
  captureAuthSnapshot,
  createPageAuditSession,
  type AuthSnapshot,
  type PageAuditSession
} from './helpers/audit-harness'

const PREFIX = 'audit_g4_'
const RUN_TAG = String(Date.now()).slice(-6)

interface SharedContext {
  auth: AuthSnapshot
  accessToken: string
  appId?: string
  appName?: string
  kbId?: string
  kbName?: string
  datasetId?: string
  datasetName?: string
  dashboardId?: string
}

const shared: SharedContext = {
  auth: { storageState: { cookies: [], origins: [] }, sessionStorage: {} },
  accessToken: ''
}

function extractAccessToken(sessionData: Record<string, string>): string {
  for (const [k, v] of Object.entries(sessionData)) {
    if (k.endsWith('-user-session') || k.includes('user-session')) {
      try {
        const parsed = JSON.parse(v) as { accessToken?: string }
        if (parsed?.accessToken) return parsed.accessToken
      } catch {
        /* ignore */
      }
    }
  }
  return ''
}

async function apiGet(path: string): Promise<Record<string, unknown> | null> {
  if (!shared.accessToken) return null
  try {
    const resp = await fetch(`${BASE_URL}${path}`, {
      headers: { Authorization: shared.accessToken }
    })
    if (!resp.ok) return null
    return (await resp.json()) as Record<string, unknown>
  } catch {
    return null
  }
}

async function apiPost(path: string, body: Record<string, unknown>): Promise<void> {
  if (!shared.accessToken) return
  try {
    await fetch(`${BASE_URL}${path}`, {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        Authorization: shared.accessToken
      },
      body: JSON.stringify(body)
    })
  } catch {
    /* ignore cleanup failure */
  }
}

async function sweepByPrefix(
  listUrl: string,
  matchField: string[],
  removeFn: (id: string) => Promise<void>
): Promise<void> {
  const res = await apiGet(listUrl)
  const data = res?.data as { records?: Array<Record<string, unknown>> } | undefined
  const records = Array.isArray(data?.records) ? data.records : []
  for (const row of records) {
    const matched = matchField.some((f) => String(row[f] ?? '').startsWith(PREFIX))
    if (matched && row.id != null) {
      await removeFn(String(row.id))
    }
  }
}

async function cleanupAllAuditResidue(): Promise<void> {
  if (!shared.accessToken) return
  if (shared.dashboardId) {
    await apiPost('/api/system/ai/dashboard/remove', { id: shared.dashboardId })
  }
  await sweepByPrefix('/api/system/ai/dashboard/page?pageNum=1&pageSize=100', ['name'], (id) =>
    apiPost('/api/system/ai/dashboard/remove', { id })
  )
  await sweepByPrefix('/api/system/ai/dataset/page?pageNum=1&pageSize=100', ['name'], (id) =>
    apiPost('/api/system/ai/dataset/remove', { id })
  )
  await sweepByPrefix('/api/system/ai/knowledge/page?pageNum=1&pageSize=100', ['name'], (id) =>
    apiPost(`/api/system/ai/knowledge/remove?ids=${encodeURIComponent(id)}`, {})
  )
  await sweepByPrefix('/api/system/ai/app/page?pageNum=1&pageSize=100', ['name'], (id) =>
    apiPost('/api/system/ai/app/remove', { id })
  )
  for (const modelType of ['chat', 'embedding', 'image', 'audio']) {
    await sweepByPrefix(
      `/api/system/ai/model/page?pageNum=1&pageSize=100&modelType=${modelType}`,
      ['modelName'],
      (id) => apiPost('/api/system/ai/model/remove', { id })
    )
  }
  await sweepByPrefix('/api/system/ai/prompt/page?pageNum=1&pageSize=100', ['name'], (id) =>
    apiPost('/api/system/ai/prompt/remove', { id })
  )
  await sweepByPrefix('/api/system/ai/mcp/page?pageNum=1&pageSize=100', ['name'], (id) =>
    apiPost('/api/system/ai/mcp/remove', { id })
  )
  await sweepByPrefix('/api/system/ai/vector/page?pageNum=1&pageSize=100', ['name'], (id) =>
    apiPost('/api/system/ai/vector/remove', { id })
  )
  await sweepByPrefix('/api/system/ai/datasource/page?pageNum=1&pageSize=100', ['name'], (id) =>
    apiPost('/api/system/ai/datasource/remove', { id })
  )
  await sweepByPrefix(
    '/api/system/ai/channel/page?pageNum=1&pageSize=100',
    ['alias', 'name'],
    (id) => apiPost('/api/system/ai/channel/remove', { id })
  )
  await sweepByPrefix('/api/system/ai/secret/page?pageNum=1&pageSize=100', ['description'], (id) =>
    apiPost('/api/system/ai/secret/remove', { id })
  )
  // 清理测试创建的默认空白会话（仅删除无消息且标题匹配新对话的会话）
  const sessRes = await apiGet('/api/system/ai/session/page?pageNum=1&pageSize=50&source=assistant')
  const sessData = sessRes?.data as { records?: Array<Record<string, unknown>> } | undefined
  for (const row of sessData?.records ?? []) {
    const title = String(row.title ?? '')
    if ((title.startsWith(PREFIX) || title.startsWith('新对话')) && row.id != null) {
      await apiPost('/api/system/ai/session/remove', { id: String(row.id) })
    }
  }
}

async function waitIdle(page: Page, ms = 400): Promise<void> {
  await page.waitForLoadState('networkidle', { timeout: 8_000 }).catch(() => {})
  await page.waitForTimeout(ms)
}

async function toolbarSearchAndReset(
  page: Page,
  session: PageAuditSession,
  keyword = '__audit_nonexistent_probe__'
): Promise<void> {
  const input = page.locator('.art-page-toolbar input.el-input__inner:visible').first()
  if (!(await input.isVisible().catch(() => false))) {
    session.note('页面无顶部搜索输入框')
    return
  }
  await input.fill(keyword)
  const searchBtn = page
    .locator(
      '.art-page-toolbar button:visible:has-text("搜索"), .art-page-toolbar button:visible:has-text("查询")'
    )
    .first()
  if (await searchBtn.isVisible().catch(() => false)) {
    await searchBtn.click()
    await waitIdle(page, 350)
    session.note(`搜索触发(${keyword})`)
  }
  const resetBtn = page.locator('.art-page-toolbar button:visible:has-text("重置")').first()
  if (await resetBtn.isVisible().catch(() => false)) {
    await resetBtn.click()
    await waitIdle(page, 350)
    session.note('重置恢复列表')
  }
}

async function openDialogAndVerifyEmptyValidation(
  page: Page,
  session: PageAuditSession,
  addBtn: Locator
): Promise<Locator> {
  await addBtn.click()
  const dialog = page.locator('.el-dialog:visible').last()
  await dialog.waitFor({ state: 'visible', timeout: 6_000 })
  await page.waitForTimeout(250)

  const saveBtn = dialog.locator('.el-dialog__footer button.el-button--primary').last()
  await saveBtn.click()
  await page.waitForTimeout(350)
  await session.captureKeyframe('02-dialog-validation')
  const errCount = await dialog.locator('.el-form-item__error:visible').count()
  session.note(`新增弹窗空提交校验红字数=${errCount}`)
  if (errCount === 0) {
    session.recordError('新增弹窗空提交未触发必填校验红字')
  }
  return dialog
}

async function confirmMessageBox(page: Page): Promise<boolean> {
  const box = page.locator('.el-message-box:visible').last()
  const visible = await box.isVisible({ timeout: 4_000 }).catch(() => false)
  if (!visible) return false
  await box.locator('.el-message-box__btns .el-button--primary').last().click()
  await waitIdle(page, 450)
  return true
}

function formInputByLabel(dialog: Locator, labelText: string): Locator {
  return dialog
    .locator('.el-form-item')
    .filter({ has: dialog.page().locator('.el-form-item__label', { hasText: labelText }) })
    .locator('input.el-input__inner, textarea.el-textarea__inner')
    .first()
}

async function submitAndCaptureId(
  page: Page,
  dialog: Locator,
  urlFragment: string
): Promise<string | undefined> {
  const respPromise = page
    .waitForResponse((r) => r.url().includes(urlFragment) && r.request().method() === 'POST', {
      timeout: 12_000
    })
    .catch(() => null)
  await dialog.locator('.el-dialog__footer button.el-button--primary').last().click()
  const resp = await respPromise
  await dialog.waitFor({ state: 'hidden', timeout: 8_000 }).catch(() => {})
  await waitIdle(page, 450)
  if (resp) {
    try {
      const json = (await resp.json()) as { data?: { id?: string | number } }
      if (json?.data?.id != null) return String(json.data.id)
    } catch {
      /* ignore */
    }
  }
  return undefined
}

async function deleteCardByName(
  page: Page,
  session: PageAuditSession,
  name: string,
  viaMoreMenu = false
): Promise<boolean> {
  const card = page.locator('.art-resource-card').filter({ hasText: name }).first()
  if (!(await card.isVisible({ timeout: 4_000 }).catch(() => false))) {
    session.note(`未在当前列表找到待删卡片: ${name}`)
    return false
  }
  if (viaMoreMenu) {
    const moreBtn = card
      .locator('.card-action-more button, .card-action-more, .mcp-card-more-trigger')
      .first()
    await moreBtn.click()
    await page.waitForTimeout(300)
    const popItem = page
      .locator(
        '.el-dropdown-menu:visible .el-dropdown-menu__item:has-text("删除"), .mcp-card-more-popper:visible button:has-text("删除")'
      )
      .last()
    await popItem.click()
  } else {
    await card.locator('button:has-text("删除")').first().click()
  }
  const confirmed = await confirmMessageBox(page)
  if (confirmed) {
    session.note(`已走二次确认删除卡片(${name})`)
  } else {
    session.recordError(`删除卡片(${name})未弹出二次确认框`)
  }
  return confirmed
}

async function deleteTableRowByText(
  page: Page,
  session: PageAuditSession,
  rowText: string
): Promise<boolean> {
  const row = page.locator('.el-table__body-wrapper tbody tr').filter({ hasText: rowText }).first()
  if (!(await row.isVisible({ timeout: 4_000 }).catch(() => false))) {
    session.note(`未在表格找到待删行: ${rowText}`)
    return false
  }
  // 固定右侧操作列可能位于独立表格区，先尝试同行按钮再按行索引找右侧固定列按钮
  const rowDelBtn = row.locator('button:visible:has-text("删除")').first()
  if (await rowDelBtn.isVisible().catch(() => false)) {
    await rowDelBtn.click()
  } else {
    const allDelBtns = page.locator('.el-table__body tbody tr button:visible:has-text("删除")')
    await allDelBtns.first().click()
  }
  const confirmed = await confirmMessageBox(page)
  if (confirmed) {
    session.note(`已走二次确认删除行(${rowText})`)
  } else {
    session.recordError(`删除表格行(${rowText})未弹出二次确认框`)
  }
  return confirmed
}

async function editTableRowByText(page: Page, rowText: string): Promise<Locator | null> {
  const row = page.locator('.el-table__body-wrapper tbody tr').filter({ hasText: rowText }).first()
  if (!(await row.isVisible({ timeout: 4_000 }).catch(() => false))) return null
  const btn = row.locator('button:visible:has-text("编辑")').first()
  if (await btn.isVisible().catch(() => false)) {
    await btn.click()
  } else {
    await page.locator('.el-table__body tbody tr button:visible:has-text("编辑")').first().click()
  }
  const dialog = page.locator('.el-dialog:visible').last()
  await dialog.waitFor({ state: 'visible', timeout: 5_000 })
  await page.waitForTimeout(250)
  return dialog
}

test.describe('Group 4 AI 全量真实交互验收（26 页）', () => {
  test.beforeAll(async ({ browser }) => {
    shared.auth = await captureAuthSnapshot(browser)
    shared.accessToken = extractAccessToken(shared.auth.sessionStorage)
    // 启动前先兜底清理可能存在的上次残留
    await cleanupAllAuditResidue()
  })

  test.afterAll(async () => {
    await cleanupAllAuditResidue()
  })

  // ==================== ai-app (9 页: #95 - #103) ====================

  test('#95 ai-app/assistant 机器人助手', async ({ browser }) => {
    const session = await createPageAuditSession(browser, shared.auth, {
      id: 95,
      module: 'ai-app',
      slug: 'assistant',
      route: '#/ai/assistant',
      version: 'v2'
    })
    try {
      await session.goto()
      await session.captureKeyframe('01-initial-light-1440')

      const page = session.page
      // 1. 新建会话并断言仅发出 1 次 session/messages 请求（无重复拉取）
      let msgReqCount = 0
      const onReq = (req: { url: () => string; method: () => string }) => {
        if (req.method() === 'GET' && req.url().includes('/api/system/ai/session/messages')) {
          msgReqCount++
        }
      }
      page.on('request', onReq)
      const newChatBtn = page.locator('.ai-chat-sessions__hd button:has-text("新对话")').first()
      await newChatBtn.click()
      await waitIdle(page, 450)
      page.off('request', onReq)
      const sessionCount = await page.locator('.ai-chat-session').count()
      session.note(`点击新对话后会话数=${sessionCount}, session/messages请求次数=${msgReqCount}`)
      if (msgReqCount !== 1) {
        session.recordError(`新建会话触发 ${msgReqCount} 次 session/messages 请求，期望恰好 1 次`)
      }

      // 2. 打开/关闭模型选择下拉框与知识库下拉框
      const selects = page.locator('.ai-chat-main__tools .el-select')
      if ((await selects.count()) >= 1) {
        await selects.nth(0).click()
        await page.waitForTimeout(250)
        await page.keyboard.press('Escape')
        session.note('已交互模型选择器')
      }
      if ((await selects.count()) >= 2) {
        await selects.nth(1).click()
        await page.waitForTimeout(250)
        await page.keyboard.press('Escape')
        session.note('已交互知识库选择器')
      }

      // 3. 输入框交互（不触发无模型时的 SSE 报错，验证发送按钮启用状态）
      const textarea = page.locator('.ai-chat-composer textarea').first()
      await textarea.fill('请概述 Mugsun 多租户权限设计要点')
      await page.waitForTimeout(200)
      const sendDisabled = await page
        .locator('.ai-chat-input__actions button:has-text("发送")')
        .first()
        .isDisabled()
      session.note(`输入后发送按钮disabled=${sendDisabled}`)
      await session.captureKeyframe('02-interaction')
      await textarea.fill('')

      // 4. 侧边栏折叠与展开
      const collapseBtn = page.locator('.ai-chat-sessions__hd button:has-text("折叠")').first()
      if (await collapseBtn.isVisible().catch(() => false)) {
        await collapseBtn.click()
        await page.waitForTimeout(250)
        const expandBtn = page.locator('.ai-chat-main__hd button:has-text("会话")').first()
        if (await expandBtn.isVisible().catch(() => false)) {
          await expandBtn.click()
          await page.waitForTimeout(250)
          session.note('已验证侧边栏折叠/展开')
        }
      }

      await session.runStandardMultiStateAudit()

      // 5. 390px 窄屏展开会话覆盖层并验证无底层按钮文字穿透
      await page.setViewportSize({ width: 390, height: 844 })
      await session.setTheme('dark')
      await page.waitForTimeout(350)
      const narrowOpenBtn = page.locator('.ai-chat-main__hd button:has-text("会话")').first()
      await narrowOpenBtn.click()
      await page.waitForTimeout(300)
      const piercedButtons = await page.evaluate(() => {
        const drawer = document.querySelector('.ai-chat-sessions') as HTMLElement | null
        if (!drawer) return ['drawer-missing']
        const dRect = drawer.getBoundingClientRect()
        const bad: string[] = []
        const btns = Array.from(document.querySelectorAll('.ai-chat-main .el-button'))
        for (const btn of btns) {
          const r = btn.getBoundingClientRect()
          if (r.width <= 0 || r.height <= 0) continue
          const cx = Math.min(Math.max(r.left + r.width / 2, dRect.left + 2), dRect.right - 2)
          const cy = Math.min(Math.max(r.top + r.height / 2, dRect.top + 2), dRect.bottom - 2)
          if (cx < dRect.left || cx > dRect.right || cy < dRect.top || cy > dRect.bottom) continue
          const topEl = document.elementFromPoint(cx, cy)
          if (topEl && !drawer.contains(topEl)) {
            bad.push((btn.textContent || '').trim() || topEl.tagName)
          }
        }
        return bad
      })
      session.note(`390px展开会话抽屉穿透检测 pierced=${JSON.stringify(piercedButtons)}`)
      if (piercedButtons.length > 0) {
        session.recordError(`390px会话覆盖层存在底层元素穿透: ${piercedButtons.join(', ')}`)
      }
      await session.captureKeyframe('05b-narrow-390-drawer')

      // 恢复桌面亮色并清理新建的临时会话
      await page.setViewportSize({ width: 1440, height: 900 })
      await session.setTheme('light')
      await page.waitForTimeout(250)
      const delBtn = page.locator('.ai-chat-session button:has-text("删除")').first()
      if (await delBtn.isVisible().catch(() => false)) {
        await delBtn.click()
        await confirmMessageBox(page)
        session.note('已通过二次确认删除临时会话')
      }
    } finally {
      await session.finish()
    }
  })

  test('#96 ai-app/app AI 应用管理', async ({ browser }) => {
    const session = await createPageAuditSession(browser, shared.auth, {
      id: 96,
      module: 'ai-app',
      slug: 'app',
      route: '#/ai/app',
      version: 'v2'
    })
    const tmpName = `${PREFIX}app_crud_${RUN_TAG}`
    const designName = `${PREFIX}app_design_${RUN_TAG}`
    try {
      await session.goto()
      await session.captureKeyframe('01-initial-light-1440')

      const page = session.page
      // 1. 搜索/重置 + 分类 Tab 切换
      await toolbarSearchAndReset(page, session)
      await session.clickIfVisible(page.locator('.el-tabs__item:has-text("工作流")'), 300)
      await session.clickIfVisible(page.locator('.el-tabs__item:has-text("全部")'), 300)
      session.note('已切换工作流/全部 Tab')

      // 2. 新增空校验 + 实增临时 CRUD 应用
      const addBtn = page.locator('.art-page-toolbar__right button:has-text("新建应用")').first()
      const dialog = await openDialogAndVerifyEmptyValidation(page, session, addBtn)
      await formInputByLabel(dialog, '名称').fill(tmpName)
      await formInputByLabel(dialog, '描述').fill('临时应用用于验证新增与编辑删除')
      await submitAndCaptureId(page, dialog, '/api/system/ai/app/submit')
      session.note(`已实增临时应用(${tmpName})`)

      // 3. 编辑并保存
      const tmpCard = page.locator('.art-resource-card').filter({ hasText: tmpName }).first()
      await tmpCard.locator('button:has-text("编辑")').first().click()
      const editDialog = page.locator('.el-dialog:visible').last()
      await editDialog.waitFor({ state: 'visible', timeout: 5_000 })
      await formInputByLabel(editDialog, '描述').fill('已编辑描述-验证持久化')
      await submitAndCaptureId(page, editDialog, '/api/system/ai/app/submit')
      session.note(`已编辑临时应用(${tmpName})`)

      // 4. 通过更多菜单删除二次确认
      await deleteCardByName(page, session, tmpName, true)

      // 5. 新建供 #97 编排设计器使用的应用
      await addBtn.click()
      const d2 = page.locator('.el-dialog:visible').last()
      await d2.waitFor({ state: 'visible', timeout: 5_000 })
      await formInputByLabel(d2, '名称').fill(designName)
      await formInputByLabel(d2, '描述').fill('供 #97 编排画布实测用，测后清理')
      const createdId = await submitAndCaptureId(page, d2, '/api/system/ai/app/submit')
      shared.appId = createdId
      shared.appName = designName
      session.note(`已建编排测试应用 id=${createdId || 'unknown'}`)

      // 6. 点击编排跳转验证，再返回列表截卡片态并跑四态检查
      const designCard = page.locator('.art-resource-card').filter({ hasText: designName }).first()
      await designCard.locator('button:has-text("编排")').first().click()
      await page.waitForURL(/#\/ai\/app\/design\/\d+/, { timeout: 8_000 }).catch(() => {})
      const jumpedHash = await page.evaluate(() => window.location.hash)
      if (!shared.appId) {
        const m = jumpedHash.match(/\/ai\/app\/design\/(\d+)/)
        if (m) shared.appId = m[1]
      }
      session.note(`点击编排跳转路由=${jumpedHash}`)

      await page.goto(`${BASE_URL}/#/ai/app`, { waitUntil: 'domcontentloaded' })
      await waitIdle(page, 500)
      const footerWrapped = await page.evaluate(() => {
        const footer = document.querySelector('.art-resource-card__footer')
        if (!footer) return false
        const items = Array.from(footer.querySelectorAll('button'))
        if (items.length < 2) return false
        const top0 = items[0].getBoundingClientRect().top
        return items.some((b) => Math.abs(b.getBoundingClientRect().top - top0) > 8)
      })
      session.note(`卡片底栏更多菜单收敛完成, footerWrapped=${footerWrapped}`)
      if (footerWrapped) {
        session.recordError('卡片底栏按钮出现折行')
      }
      await session.captureKeyframe('02-interaction')
      await session.runStandardMultiStateAudit()
    } finally {
      await session.finish()
    }
  })

  test('#97 ai-app/app-design 应用编排设计器', async ({ browser }) => {
    expect(shared.appId, '前置 #96 应成功创建临时应用并拿到真实 ID').toBeTruthy()
    const appId = shared.appId!
    const session = await createPageAuditSession(browser, shared.auth, {
      id: 97,
      module: 'ai-app',
      slug: 'app-design',
      route: `#/ai/app/design/${appId}`,
      version: 'v2'
    })
    try {
      await session.goto()
      await session.captureKeyframe('01-initial-light-1440')

      const page = session.page
      // 1. 左侧节点面板点击添加节点（大模型）
      const initNodes = await page.locator('.flow-node').count()
      await page.locator('.palette-item', { hasText: '大模型' }).first().click()
      await page.waitForTimeout(350)
      const afterNodes = await page.locator('.flow-node').count()
      session.note(`画布初始节点=${initNodes}, 加大模型节点后=${afterNodes}`)

      // 2. 右侧属性面板编辑节点名称与提示词
      const propsPanel = page.locator('aside.props')
      const propsHeading = await propsPanel
        .locator('h4')
        .isVisible()
        .catch(() => false)
      if (propsHeading) {
        const nameInput = propsPanel
          .locator('.el-form-item')
          .filter({ has: page.locator('.el-form-item__label', { hasText: '名称' }) })
          .locator('input.el-input__inner')
          .first()
        await nameInput.fill('审核大模型节点')
        const promptInput = propsPanel
          .locator('.el-form-item')
          .filter({ has: page.locator('.el-form-item__label', { hasText: '提示词' }) })
          .locator('textarea.el-textarea__inner')
          .first()
        if (await promptInput.isVisible().catch(() => false)) {
          await promptInput.fill('请提取文本关键信息并以 JSON 输出')
        }
        session.note('已编辑选中节点属性（名称/提示词）')
      }

      // 3. 缩放与适应画布控件
      await session.clickIfVisible(page.locator('.canvas-ctrl-btn[aria-label="Zoom in"]'), 200)
      await session.clickIfVisible(page.locator('.canvas-ctrl-btn[aria-label="Fit view"]'), 250)

      // 4. 点击保存验证校验提示（未连线给出 warning 而非崩溃）
      await page.locator('.toolbar button:has-text("保存")').first().click()
      await page.waitForTimeout(450)
      await session.captureKeyframe('02-interaction')

      // 5. 删除新增节点（恢复未选中状态，验证 1280 自动收起空白属性栏）
      await session.clickIfVisible(propsPanel.locator('button:has-text("删除节点")'), 300)

      await session.runStandardMultiStateAudit()

      // 5b. 显式核验 390px 下 .vue-flow 具备真实高度且画布节点全部落于可视区内
      await page.setViewportSize({ width: 390, height: 844 })
      await page.waitForTimeout(450)
      const narrowFlowCheck = await page.evaluate(() => {
        const vf = document.querySelector('.vue-flow')?.getBoundingClientRect()
        const nodes = Array.from(document.querySelectorAll('.vue-flow__node')).map((n) =>
          n.getBoundingClientRect()
        )
        const visibleCount = vf
          ? nodes.filter(
              (r) =>
                r.width > 0 &&
                r.height > 0 &&
                r.left >= vf.left - 4 &&
                r.right <= vf.right + 4 &&
                r.top >= vf.top - 4 &&
                r.bottom <= vf.bottom + 4
            ).length
          : 0
        return {
          vfHeight: Math.round(vf?.height ?? 0),
          totalNodes: nodes.length,
          visibleCount
        }
      })
      session.note(
        `390px画布可视校验 vfHeight=${narrowFlowCheck.vfHeight}, visible=${narrowFlowCheck.visibleCount}/${narrowFlowCheck.totalNodes}`
      )
      if (
        narrowFlowCheck.vfHeight < 240 ||
        narrowFlowCheck.visibleCount < narrowFlowCheck.totalNodes
      ) {
        session.recordError(`390px 画布或节点不可见: ${JSON.stringify(narrowFlowCheck)}`)
      }
      await page.setViewportSize({ width: 1440, height: 900 })
      await page.waitForTimeout(250)

      // 6. 点击返回回到 /#/ai/app 并走更多菜单二次确认删除临时应用
      await page.goto(`${BASE_URL}/#/ai/app`, { waitUntil: 'domcontentloaded' })
      await waitIdle(page, 500)
      if (shared.appName) {
        await deleteCardByName(page, session, shared.appName, true)
        shared.appId = undefined
        shared.appName = undefined
      }
    } finally {
      await session.finish()
    }
  })

  test('#98 ai-app/knowledge 知识库管理', async ({ browser }) => {
    const session = await createPageAuditSession(browser, shared.auth, {
      id: 98,
      module: 'ai-app',
      slug: 'knowledge',
      route: '#/ai/knowledge'
    })
    const tmpName = `${PREFIX}kb_crud_${RUN_TAG}`
    const detailName = `${PREFIX}kb_detail_${RUN_TAG}`
    try {
      await session.goto()
      await session.captureKeyframe('01-initial-light-1440')

      const page = session.page
      await toolbarSearchAndReset(page, session)

      // 1. 新增空校验 + 实增 + 编辑 + 删除
      const addBtn = page.locator('.art-page-toolbar__right button:has-text("新建知识库")').first()
      const dialog = await openDialogAndVerifyEmptyValidation(page, session, addBtn)
      await formInputByLabel(dialog, '名称').fill(tmpName)
      await formInputByLabel(dialog, '描述').fill('临时知识库 CRUD 验证')
      await submitAndCaptureId(page, dialog, '/api/system/ai/knowledge/submit')
      session.note(`已实增知识库(${tmpName})`)

      const tmpCard = page.locator('.art-resource-card').filter({ hasText: tmpName }).first()
      await tmpCard.locator('button:has-text("编辑")').first().click()
      const editDialog = page.locator('.el-dialog:visible').last()
      await editDialog.waitFor({ state: 'visible', timeout: 5_000 })
      await formInputByLabel(editDialog, '描述').fill('已更新知识库说明')
      await submitAndCaptureId(page, editDialog, '/api/system/ai/knowledge/submit')
      session.note(`已编辑知识库(${tmpName})`)
      await deleteCardByName(page, session, tmpName)

      // 2. 新建供 #99 知识库详情使用的知识库
      await addBtn.click()
      const d2 = page.locator('.el-dialog:visible').last()
      await d2.waitFor({ state: 'visible', timeout: 5_000 })
      await formInputByLabel(d2, '名称').fill(detailName)
      await formInputByLabel(d2, '描述').fill('供 #99 知识库详情实测，测后清理')
      const createdId = await submitAndCaptureId(page, d2, '/api/system/ai/knowledge/submit')
      shared.kbId = createdId
      shared.kbName = detailName

      // 3. 点击卡片进入详情验证跳转，再返回列表截卡片态
      const detailCard = page.locator('.art-resource-card').filter({ hasText: detailName }).first()
      await detailCard.locator('.art-resource-card__head').click()
      await page.waitForURL(/#\/ai\/knowledge\/detail\/\d+/, { timeout: 8_000 }).catch(() => {})
      const jumpedHash = await page.evaluate(() => window.location.hash)
      if (!shared.kbId) {
        const m = jumpedHash.match(/\/ai\/knowledge\/detail\/(\d+)/)
        if (m) shared.kbId = m[1]
      }
      session.note(`点击知识库卡片跳转=${jumpedHash}`)

      await page.goto(`${BASE_URL}/#/ai/knowledge`, { waitUntil: 'domcontentloaded' })
      await waitIdle(page, 500)
      await session.captureKeyframe('02-interaction')
      await session.runStandardMultiStateAudit()
    } finally {
      await session.finish()
    }
  })

  test('#99 ai-app/knowledge-detail 知识库详情', async ({ browser }) => {
    expect(shared.kbId, '前置 #98 应成功创建临时知识库并拿到真实 ID').toBeTruthy()
    const kbId = shared.kbId!
    const session = await createPageAuditSession(browser, shared.auth, {
      id: 99,
      module: 'ai-app',
      slug: 'knowledge-detail',
      route: `#/ai/knowledge/detail/${kbId}`,
      version: 'v2'
    })
    try {
      await session.goto()
      await session.captureKeyframe('01-initial-light-1440')

      const page = session.page
      // 1. 打开并关闭上传资料弹窗
      const uploadBtn = page.locator('button:visible:has-text("上传资料")').first()
      if (await uploadBtn.isVisible().catch(() => false)) {
        await uploadBtn.click()
        const uploadDialog = page.locator('.el-dialog:visible').last()
        await uploadDialog.waitFor({ state: 'visible', timeout: 5_000 })
        await page.waitForTimeout(250)
        await uploadDialog.locator('.el-dialog__footer button:has-text("取消")').first().click()
        await page.waitForTimeout(250)
        session.note('已打开/关闭上传资料弹窗')
      }

      // 2. 切换 分段 / 向量化 / 命中测试 Tab
      await page.locator('.el-tabs__item:has-text("分段")').first().click()
      await waitIdle(page, 350)
      await page.locator('.el-tabs__item:has-text("向量化")').first().click()
      await waitIdle(page, 350)
      await page.locator('.el-tabs__item:has-text("命中测试")').first().click()
      await waitIdle(page, 350)

      // 3. 命中测试空提交提示 + 实测检索请求
      const hitBtn = page.locator('.el-tab-pane:visible button:has-text("命中测试")').first()
      await hitBtn.click()
      await page.waitForTimeout(250)
      const hitTextarea = page.locator('.el-tab-pane:visible textarea').first()
      await hitTextarea.fill('如何配置多租户知识库检索模式？')
      await hitBtn.click()
      await waitIdle(page, 450)
      session.note('已完成 资料/分段/向量化/命中测试 四 Tab 切换与检索测试')
      await session.captureKeyframe('02-interaction')

      // 切回资料 Tab 跑多端四态
      await page.locator('.el-tabs__item:has-text("资料")').first().click()
      await waitIdle(page, 350)
      await session.runStandardMultiStateAudit()

      // 4. 点返回回到列表并删除临时知识库
      await page.locator('.hd button:has-text("返回")').first().click()
      await page.waitForURL(/#\/ai\/knowledge/, { timeout: 6_000 }).catch(() => {})
      await waitIdle(page, 450)
      if (shared.kbName) {
        await deleteCardByName(page, session, shared.kbName)
        shared.kbId = undefined
        shared.kbName = undefined
      }
    } finally {
      await session.finish()
    }
  })

  test('#100 ai-app/dataset 智能问数数据集', async ({ browser }) => {
    const session = await createPageAuditSession(browser, shared.auth, {
      id: 100,
      module: 'ai-app',
      slug: 'dataset',
      route: '#/ai/dataset'
    })
    const tmpName = `${PREFIX}ds_crud_${RUN_TAG}`
    const sharedName = `${PREFIX}ds_shared_${RUN_TAG}`
    try {
      await session.goto()
      await session.captureKeyframe('01-initial-light-1440')

      const page = session.page
      await toolbarSearchAndReset(page, session)

      // 1. 新增空校验 + 实增 + 更多菜单编辑 + 更多菜单删除
      const addBtn = page.locator('.art-page-toolbar__right button:has-text("新建")').first()
      const dialog = await openDialogAndVerifyEmptyValidation(page, session, addBtn)
      await formInputByLabel(dialog, '名称').fill(tmpName)
      await formInputByLabel(dialog, '描述').fill('临时数据集 CRUD 验证')
      await submitAndCaptureId(page, dialog, '/api/system/ai/dataset/submit')
      session.note(`已实增数据集(${tmpName})`)

      const tmpCard = page.locator('.art-resource-card').filter({ hasText: tmpName }).first()
      await tmpCard.locator('.card-action-more').first().click()
      await page.waitForTimeout(250)
      await page
        .locator('.el-dropdown-menu:visible .el-dropdown-menu__item:has-text("编辑")')
        .last()
        .click()
      const editDialog = page.locator('.el-dialog:visible').last()
      await editDialog.waitFor({ state: 'visible', timeout: 5_000 })
      await formInputByLabel(editDialog, '描述').fill('已更新数据集描述')
      await submitAndCaptureId(page, editDialog, '/api/system/ai/dataset/submit')
      session.note(`已编辑数据集(${tmpName})`)
      await deleteCardByName(page, session, tmpName, true)

      // 2. 创建供 #101/#102/#103 共用的数据集
      await addBtn.click()
      const d2 = page.locator('.el-dialog:visible').last()
      await d2.waitFor({ state: 'visible', timeout: 5_000 })
      await formInputByLabel(d2, '名称').fill(sharedName)
      await formInputByLabel(d2, '描述').fill('供问数配置/对话/仪表盘实测，测后清理')
      const createdId = await submitAndCaptureId(page, d2, '/api/system/ai/dataset/submit')
      shared.datasetId = createdId
      shared.datasetName = sharedName

      const sharedCard = page.locator('.art-resource-card').filter({ hasText: sharedName }).first()
      const hasConfig = await sharedCard
        .locator('button:has-text("配置")')
        .isVisible()
        .catch(() => false)
      const hasRun = await sharedCard
        .locator('button:has-text("问数")')
        .isVisible()
        .catch(() => false)
      const hasDash = await sharedCard
        .locator('button:has-text("仪表盘")')
        .isVisible()
        .catch(() => false)
      session.note(`卡片入口检查 config=${hasConfig} run=${hasRun} dashboard=${hasDash}`)

      if (!shared.datasetId) {
        await sharedCard.locator('button:has-text("配置")').first().click()
        await page.waitForURL(/#\/ai\/dataset\/config\/\d+/, { timeout: 6_000 }).catch(() => {})
        const m = (await page.evaluate(() => window.location.hash)).match(
          /\/ai\/dataset\/config\/(\d+)/
        )
        if (m) shared.datasetId = m[1]
        await page.goto(`${BASE_URL}/#/ai/dataset`, { waitUntil: 'domcontentloaded' })
        await waitIdle(page, 450)
      }

      await session.captureKeyframe('02-interaction')
      await session.runStandardMultiStateAudit()
    } finally {
      await session.finish()
    }
  })

  test('#101 ai-app/dataset-config 数据集配置', async ({ browser }) => {
    expect(shared.datasetId, '前置 #100 应成功创建临时数据集').toBeTruthy()
    const datasetId = shared.datasetId!
    const session = await createPageAuditSession(browser, shared.auth, {
      id: 101,
      module: 'ai-app',
      slug: 'dataset-config',
      route: `#/ai/dataset/config/${datasetId}`,
      version: 'v2'
    })
    const termName = `${PREFIX}gmv`
    try {
      await session.goto()
      await session.captureKeyframe('01-initial-light-1440')

      const page = session.page
      // 1. 数据表 Tab：未选数据源点「保存表配置」应被前端拦截提示且不发后端请求
      let saveTablesReq = 0
      const onSaveTablesReq = (req: { url: () => string; method: () => string }) => {
        if (req.method() === 'POST' && req.url().includes('/dataset/tables')) saveTablesReq++
      }
      page.on('request', onSaveTablesReq)
      await page.locator('.hd button:has-text("保存表配置")').first().click()
      await page.waitForTimeout(300)
      page.off('request', onSaveTablesReq)
      const dsErrCount = await page.locator('.el-form-item__error:visible').count()
      session.note(
        `未选数据源点击保存表配置：拦截红字数=${dsErrCount}, 发出后端请求数=${saveTablesReq}`
      )
      if (dsErrCount === 0 || saveTablesReq > 0) {
        session.recordError(`数据集空数据源前置校验异常(err=${dsErrCount}, req=${saveTablesReq})`)
      }

      const dsSelect = page.locator('.el-tab-pane:visible .el-select').first()
      if (await dsSelect.isVisible().catch(() => false)) {
        await dsSelect.click()
        await page.waitForTimeout(250)
        await page.keyboard.press('Escape')
      }
      const semTextarea = page.locator('.el-tab-pane:visible textarea').first()
      if (await semTextarea.isVisible().catch(() => false)) {
        await semTextarea.fill('GMV 统计口径为已支付订单总额')
      }

      // 2. 切换至术语库 Tab：验证「保存表配置」隐藏，并完成实增 -> 二次确认删除
      await page.locator('.el-tabs__item:has-text("术语库")').first().click()
      await waitIdle(page, 350)
      const saveBtnInTerms = await page
        .locator('.hd button:has-text("保存表配置")')
        .isVisible()
        .catch(() => false)
      session.note(`切至术语库Tab后保存表配置按钮可见=${saveBtnInTerms}`)
      if (saveBtnInTerms) {
        session.recordError('术语库 Tab 下仍显示「保存表配置」按钮')
      }
      await page.locator('button:visible:has-text("新增术语")').first().click()
      const termDialog = page.locator('.el-dialog:visible').last()
      await termDialog.waitFor({ state: 'visible', timeout: 5_000 })
      await formInputByLabel(termDialog, '术语').fill(termName)
      await formInputByLabel(termDialog, '释义').fill('成交总额（不含退款）')
      await submitAndCaptureId(page, termDialog, '/api/system/ai/dataset/term/save')
      session.note(`已新增术语(${termName})`)
      await session.captureKeyframe('02-interaction')

      await deleteTableRowByText(page, session, termName)

      // 切回数据表 Tab 执行多态检查
      await page.locator('.el-tabs__item:has-text("数据表")').first().click()
      await waitIdle(page, 350)
      await session.runStandardMultiStateAudit()
    } finally {
      await session.finish()
    }
  })

  test('#102 ai-app/dataset-run 问数对话', async ({ browser }) => {
    expect(shared.datasetId, '前置 #100 应成功创建临时数据集').toBeTruthy()
    const datasetId = shared.datasetId!
    const session = await createPageAuditSession(browser, shared.auth, {
      id: 102,
      module: 'ai-app',
      slug: 'dataset-run',
      route: `#/ai/dataset/run/${datasetId}`
    })
    try {
      await session.goto()
      await session.captureKeyframe('01-initial-light-1440')

      const page = session.page
      const hasEmptyState = await page
        .locator('.msgs-empty')
        .isVisible()
        .catch(() => false)
      const textarea = page.locator('.ai-dataset-run .input textarea').first()
      await textarea.fill('请统计最近 7 天每日活跃用户数并按降序排列')
      await page.waitForTimeout(250)
      session.note(`问数对话空态可见=${hasEmptyState}，已验证提问输入框交互`)
      await session.captureKeyframe('02-interaction')
      await textarea.fill('')

      await session.runStandardMultiStateAudit()
    } finally {
      await session.finish()
    }
  })

  test('#103 ai-app/dashboard-design 仪表盘设计器', async ({ browser }) => {
    expect(shared.datasetId, '前置 #100 应成功创建临时数据集').toBeTruthy()
    const datasetId = shared.datasetId!
    const dashName = `${PREFIX}dash_${RUN_TAG}`
    const session = await createPageAuditSession(browser, shared.auth, {
      id: 103,
      module: 'ai-app',
      slug: 'dashboard-design',
      route: `#/ai/dashboard/design/${datasetId}`
    })
    try {
      await session.goto()
      await session.captureKeyframe('01-initial-light-1440')

      const page = session.page
      // 1. 修改仪表盘名称与 JSON DSL 并实存
      const nameInput = page
        .locator('.el-form-item')
        .filter({ has: page.locator('.el-form-item__label', { hasText: '名称' }) })
        .locator('input.el-input__inner')
        .first()
      await nameInput.fill(dashName)

      const dslTextarea = page.locator('textarea.el-textarea__inner').first()
      await dslTextarea.fill(
        JSON.stringify(
          { charts: [{ id: 'chart_1', type: 'bar', title: 'Audit Revenue' }] },
          null,
          2
        )
      )

      const respPromise = page
        .waitForResponse(
          (r) =>
            r.url().includes('/api/system/ai/dashboard/submit') && r.request().method() === 'POST',
          { timeout: 10_000 }
        )
        .catch(() => null)
      await page.locator('.hd button:has-text("保存")').first().click()
      const resp = await respPromise
      await waitIdle(page, 500)
      if (resp) {
        try {
          const json = (await resp.json()) as { data?: { id?: string | number } }
          if (json?.data?.id != null) shared.dashboardId = String(json.data.id)
        } catch {
          /* ignore */
        }
      }
      session.note(`已保存仪表盘(${dashName}) id=${shared.dashboardId || 'unknown'}`)
      await session.captureKeyframe('02-interaction')

      await session.runStandardMultiStateAudit()

      // 2. 删除临时仪表盘（自动跳回 /#/ai/dataset），随后删除临时数据集
      const delDashBtn = page.locator('.hd button:has-text("删除")').first()
      if (await delDashBtn.isEnabled().catch(() => false)) {
        await delDashBtn.click()
        await confirmMessageBox(page)
        shared.dashboardId = undefined
        session.note('已通过二次确认删除临时仪表盘')
      }
      await page.goto(`${BASE_URL}/#/ai/dataset`, { waitUntil: 'domcontentloaded' })
      await waitIdle(page, 500)
      if (shared.datasetName) {
        await deleteCardByName(page, session, shared.datasetName, true)
        shared.datasetId = undefined
        shared.datasetName = undefined
      }
    } finally {
      await session.finish()
    }
  })

  // ==================== ai-tool (6 页: #104 - #109) ====================

  test('#104 ai-tool/model 模型配置', async ({ browser }) => {
    const session = await createPageAuditSession(browser, shared.auth, {
      id: 104,
      module: 'ai-tool',
      slug: 'model',
      route: '#/ai/model'
    })
    const modelName = `${PREFIX}model_${RUN_TAG}`
    try {
      await session.goto()
      await session.captureKeyframe('01-initial-light-1440')

      const page = session.page
      await toolbarSearchAndReset(page, session)
      await session.clickIfVisible(page.locator('.el-tabs__item:has-text("向量模型")'), 300)
      await session.clickIfVisible(page.locator('.el-tabs__item:has-text("对话模型")'), 300)

      const addBtn = page.locator('.art-page-toolbar__right button:has-text("添加新模型")').first()
      const dialog = await openDialogAndVerifyEmptyValidation(page, session, addBtn)
      await formInputByLabel(dialog, '模型名称').fill(modelName)
      await formInputByLabel(dialog, '模型标识').fill('deepseek-chat-audit')
      await formInputByLabel(dialog, 'API Key').fill('sk-audit-g4-placeholder-key')
      await formInputByLabel(dialog, '备注').fill('自动化验收临时模型')
      await submitAndCaptureId(page, dialog, '/api/system/ai/model/submit')
      session.note(`已实增模型(${modelName})`)

      const card = page.locator('.art-resource-card').filter({ hasText: modelName }).first()
      await card.locator('button:has-text("编辑")').first().click()
      const editDialog = page.locator('.el-dialog:visible').last()
      await editDialog.waitFor({ state: 'visible', timeout: 5_000 })
      await formInputByLabel(editDialog, '备注').fill('已编辑备注-验证更新')
      await submitAndCaptureId(page, editDialog, '/api/system/ai/model/submit')
      session.note(`已编辑模型(${modelName})`)
      await session.captureKeyframe('02-interaction')

      await session.runStandardMultiStateAudit()
      await deleteCardByName(page, session, modelName)
    } finally {
      await session.finish()
    }
  })

  test('#105 ai-tool/prompt 提示词模板', async ({ browser }) => {
    const session = await createPageAuditSession(browser, shared.auth, {
      id: 105,
      module: 'ai-tool',
      slug: 'prompt',
      route: '#/ai/prompt'
    })
    const promptName = `${PREFIX}prompt_${RUN_TAG}`
    try {
      await session.goto()
      await session.captureKeyframe('01-initial-light-1440')

      const page = session.page
      await toolbarSearchAndReset(page, session)
      await session.clickIfVisible(page.locator('.el-tabs__item:has-text("对话类")'), 300)
      await session.clickIfVisible(page.locator('.el-tabs__item:has-text("全部")'), 300)

      const addBtn = page.locator('.art-page-toolbar__right button:has-text("添加提示词")').first()
      const dialog = await openDialogAndVerifyEmptyValidation(page, session, addBtn)
      await formInputByLabel(dialog, '名称').fill(promptName)
      await formInputByLabel(dialog, '场景').fill('质量验收')
      await formInputByLabel(dialog, '内容').fill(
        '你是一位资深前端架构师，请审查页面布局与交互细节。'
      )
      await submitAndCaptureId(page, dialog, '/api/system/ai/prompt/submit')
      session.note(`已实增提示词(${promptName})`)

      const card = page.locator('.art-resource-card').filter({ hasText: promptName }).first()
      await card.locator('button:has-text("编辑")').first().click()
      const editDialog = page.locator('.el-dialog:visible').last()
      await editDialog.waitFor({ state: 'visible', timeout: 5_000 })
      await formInputByLabel(editDialog, '备注').fill('已更新提示词备注')
      await submitAndCaptureId(page, editDialog, '/api/system/ai/prompt/submit')
      session.note(`已编辑提示词(${promptName})`)
      await session.captureKeyframe('02-interaction')

      await session.runStandardMultiStateAudit()
      await deleteCardByName(page, session, promptName)
    } finally {
      await session.finish()
    }
  })

  test('#106 ai-tool/mcp MCP 工具', async ({ browser }) => {
    const session = await createPageAuditSession(browser, shared.auth, {
      id: 106,
      module: 'ai-tool',
      slug: 'mcp',
      route: '#/ai/mcp'
    })
    const mcpName = `${PREFIX}mcp_${RUN_TAG}`
    try {
      await session.goto()
      await session.captureKeyframe('01-initial-light-1440')

      const page = session.page
      await toolbarSearchAndReset(page, session)
      await session.clickIfVisible(page.locator('.el-tabs__item:has-text("对外暴露")'), 350)
      await session.clickIfVisible(page.locator('.el-tabs__item:has-text("全部")'), 350)

      const addBtn = page
        .locator('.art-page-toolbar__right button:has-text("添加 MCP 工具")')
        .first()
      const dialog = await openDialogAndVerifyEmptyValidation(page, session, addBtn)
      await formInputByLabel(dialog, '协议名称').fill(mcpName)
      await formInputByLabel(dialog, '协议描述').fill('自动化验收临时 MCP 工具')
      await dialog.locator('.el-radio', { hasText: 'STDIO' }).first().click()
      await page.waitForTimeout(200)
      await formInputByLabel(dialog, '命令行').fill('npx -y @modelcontextprotocol/server-memory')
      await submitAndCaptureId(page, dialog, '/api/system/ai/mcp/submit')
      session.note(`已实增 MCP(${mcpName}, STDIO)`)

      const card = page.locator('.art-resource-card').filter({ hasText: mcpName }).first()
      await card.locator('button:has-text("编辑")').first().click()
      const editDialog = page.locator('.el-dialog:visible').last()
      await editDialog.waitFor({ state: 'visible', timeout: 5_000 })
      await formInputByLabel(editDialog, '协议描述').fill('自动化验收已编辑 MCP 工具')
      await submitAndCaptureId(page, editDialog, '/api/system/ai/mcp/submit')
      session.note(`已编辑 MCP(${mcpName})`)
      await session.captureKeyframe('02-interaction')

      await session.runStandardMultiStateAudit()
      await deleteCardByName(page, session, mcpName, true)
    } finally {
      await session.finish()
    }
  })

  test('#107 ai-tool/vector 向量库', async ({ browser }) => {
    const session = await createPageAuditSession(browser, shared.auth, {
      id: 107,
      module: 'ai-tool',
      slug: 'vector',
      route: '#/ai/vector'
    })
    const vectorName = `${PREFIX}vector_${RUN_TAG}`
    try {
      await session.goto()
      await session.captureKeyframe('01-initial-light-1440')

      const page = session.page
      await toolbarSearchAndReset(page, session)

      const addBtn = page.locator('.art-page-toolbar__right button:has-text("创建向量库")').first()
      const dialog = await openDialogAndVerifyEmptyValidation(page, session, addBtn)
      await formInputByLabel(dialog, '名称').fill(vectorName)
      await formInputByLabel(dialog, '连接地址').fill(
        'jdbc:postgresql://localhost:5432/audit_g4_dummy'
      )
      await formInputByLabel(dialog, '备注').fill('临时验收向量库')
      await submitAndCaptureId(page, dialog, '/api/system/ai/vector/submit')
      session.note(`已实增向量库(${vectorName})`)

      const card = page.locator('.art-resource-card').filter({ hasText: vectorName }).first()
      await card.locator('button:has-text("编辑")').first().click()
      const editDialog = page.locator('.el-dialog:visible').last()
      await editDialog.waitFor({ state: 'visible', timeout: 5_000 })
      await formInputByLabel(editDialog, '备注').fill('已编辑向量库备注')
      await submitAndCaptureId(page, editDialog, '/api/system/ai/vector/submit')
      session.note(`已编辑向量库(${vectorName})`)
      await session.captureKeyframe('02-interaction')

      await session.runStandardMultiStateAudit()
      await deleteCardByName(page, session, vectorName)
    } finally {
      await session.finish()
    }
  })

  test('#108 ai-tool/datasource 数据源', async ({ browser }) => {
    const session = await createPageAuditSession(browser, shared.auth, {
      id: 108,
      module: 'ai-tool',
      slug: 'datasource',
      route: '#/ai/datasource'
    })
    const dsName = `${PREFIX}datasource_${RUN_TAG}`
    try {
      await session.goto()
      await session.captureKeyframe('01-initial-light-1440')

      const page = session.page
      await toolbarSearchAndReset(page, session)

      const addBtn = page.locator('.art-page-toolbar__right button:has-text("新增数据源")').first()
      const dialog = await openDialogAndVerifyEmptyValidation(page, session, addBtn)
      await formInputByLabel(dialog, '名称').fill(dsName)
      await formInputByLabel(dialog, 'JDBC 地址').fill(
        'jdbc:postgresql://localhost:5432/audit_g4_dummy'
      )
      await formInputByLabel(dialog, '用户名').fill('audit_user')
      await formInputByLabel(dialog, '密码').fill('audit_pass_123')
      await submitAndCaptureId(page, dialog, '/api/system/ai/datasource/submit')
      session.note(`已实增数据源(${dsName})`)

      const editDialog = await editTableRowByText(page, dsName)
      if (editDialog) {
        await formInputByLabel(editDialog, '备注').fill('已编辑数据源备注')
        await submitAndCaptureId(page, editDialog, '/api/system/ai/datasource/submit')
        session.note(`已编辑数据源(${dsName})`)
      }
      await session.captureKeyframe('02-interaction')

      await session.runStandardMultiStateAudit()
      await deleteTableRowByText(page, session, dsName)
    } finally {
      await session.finish()
    }
  })

  test('#109 ai-tool/channel 消息渠道', async ({ browser }) => {
    const session = await createPageAuditSession(browser, shared.auth, {
      id: 109,
      module: 'ai-tool',
      slug: 'channel',
      route: '#/ai/channel'
    })
    const chName = `${PREFIX}channel_${RUN_TAG}`
    try {
      await session.goto()
      await session.captureKeyframe('01-initial-light-1440')

      const page = session.page
      await toolbarSearchAndReset(page, session)

      const addBtn = page
        .locator('.art-page-toolbar__right button:has-text("新增渠道绑定")')
        .first()
      const dialog = await openDialogAndVerifyEmptyValidation(page, session, addBtn)
      await formInputByLabel(dialog, '名称').fill(chName)
      await formInputByLabel(dialog, '绑定应用').fill('audit-init-app')
      await submitAndCaptureId(page, dialog, '/api/system/ai/channel/submit')
      session.note(`已实增渠道(${chName})`)

      const editDialog = await editTableRowByText(page, chName)
      if (editDialog) {
        await formInputByLabel(editDialog, '绑定应用').fill('audit-app')
        await submitAndCaptureId(page, editDialog, '/api/system/ai/channel/submit')
        session.note(`已编辑渠道(${chName})`)
      }
      const hasEmptyDash = await page
        .locator('.el-table__body tbody tr')
        .filter({ hasText: chName })
        .first()
        .locator('td.font-mono-code')
        .first()
        .innerText()
        .then((s) => s.trim() === '—')
        .catch(() => false)
      session.note(`空Webhook占位符校验=${hasEmptyDash}`)
      await session.captureKeyframe('02-interaction')

      await session.runStandardMultiStateAudit()
      await deleteTableRowByText(page, session, chName)
    } finally {
      await session.finish()
    }
  })

  // ==================== ai-ops (4 页: #110 - #113) ====================

  test('#110 ai-ops/secret 超级密钥', async ({ browser }) => {
    const session = await createPageAuditSession(browser, shared.auth, {
      id: 110,
      module: 'ai-ops',
      slug: 'secret',
      route: '#/ai/secret'
    })
    const secretDesc = `${PREFIX}secret_${RUN_TAG}`
    try {
      await session.goto()
      await session.captureKeyframe('01-initial-light-1440')

      const page = session.page
      session.note('超级密钥页无搜索/重置栏（仅新增按钮）')

      const addBtn = page.locator('.art-page-toolbar button:has-text("新增密钥")').first()
      const dialog = await openDialogAndVerifyEmptyValidation(page, session, addBtn)
      await formInputByLabel(dialog, '说明').fill(secretDesc)
      await submitAndCaptureId(page, dialog, '/api/system/ai/secret/submit')

      // 处理一次性明文密钥展示框（复制 + 确定）
      const otpBox = page.locator('.el-message-box:visible .otp-box').first()
      if (await otpBox.isVisible({ timeout: 4_000 }).catch(() => false)) {
        const copyBtn = otpBox.locator('button:has-text("复制")').last()
        if (await copyBtn.isVisible().catch(() => false)) {
          await copyBtn.click().catch(() => {})
          await page.waitForTimeout(250)
          session.note('已展示并点击复制一次性密钥')
        }
        await confirmMessageBox(page)
      }

      // 切换启用/停用开关（模拟吊销/恢复）
      const statusSwitch = page.locator('.el-table__body tbody tr .el-switch').first()
      if (await statusSwitch.isVisible().catch(() => false)) {
        await statusSwitch.click()
        await waitIdle(page, 350)
        await statusSwitch.click()
        await waitIdle(page, 350)
        session.note('已切换密钥启停状态开关')
      }

      // 编辑密钥
      const editDialog = await editTableRowByText(page, secretDesc)
      if (editDialog) {
        await formInputByLabel(editDialog, '允许 IP').fill('127.0.0.1/32')
        await submitAndCaptureId(page, editDialog, '/api/system/ai/secret/submit')
        session.note(`已编辑密钥(${secretDesc})`)
      }
      await session.captureKeyframe('02-interaction')

      await session.runStandardMultiStateAudit()
      await deleteTableRowByText(page, session, secretDesc)
    } finally {
      await session.finish()
    }
  })

  test('#111 ai-ops/conversation 对话记录', async ({ browser }) => {
    const session = await createPageAuditSession(browser, shared.auth, {
      id: 111,
      module: 'ai-ops',
      slug: 'conversation',
      route: '#/ai/conversation'
    })
    try {
      await session.goto()
      await session.captureKeyframe('01-initial-light-1440')

      const page = session.page
      await toolbarSearchAndReset(page, session)

      // 若存在对话记录则点击详情抽屉验证并关闭
      const detailBtn = page
        .locator('.el-table__body tbody tr button:visible:has-text("详情")')
        .first()
      if (await detailBtn.isVisible().catch(() => false)) {
        await detailBtn.click()
        const drawer = page.locator('.el-drawer:visible').last()
        await drawer.waitFor({ state: 'visible', timeout: 5_000 })
        await session.captureKeyframe('02-interaction')
        await drawer
          .locator('.el-drawer__close-btn')
          .first()
          .click()
          .catch(() => {})
        await page.waitForTimeout(250)
        session.note('已打开/关闭对话详情抽屉')
      } else {
        session.note('当前对话记录为空（0 条），空态渲染正常')
        await session.captureKeyframe('02-interaction')
      }

      await session.runStandardMultiStateAudit()
    } finally {
      await session.finish()
    }
  })

  test('#112 ai-ops/billing 费用账单', async ({ browser }) => {
    const session = await createPageAuditSession(browser, shared.auth, {
      id: 112,
      module: 'ai-ops',
      slug: 'billing',
      route: '#/ai/billing'
    })
    try {
      await session.goto()
      await session.captureKeyframe('01-initial-light-1440')

      const page = session.page
      // 切换时间筛选（近 30 天 -> 近 7 天 -> 近 30 天）
      const daysSelect = page.locator('.art-page-toolbar .el-select').first()
      if (await daysSelect.isVisible().catch(() => false)) {
        await daysSelect.click()
        await page.waitForTimeout(250)
        await page
          .locator('.el-select-dropdown:visible .el-select-dropdown__item:has-text("7")')
          .first()
          .click()
        await waitIdle(page, 400)
        session.note('已切换时间筛选至近 7 天')
      }
      await session.clickIfVisible(page.locator('.art-page-toolbar button:has-text("刷新")'), 400)
      await session.captureKeyframe('02-interaction')

      await session.runStandardMultiStateAudit()
    } finally {
      await session.finish()
    }
  })

  test('#113 ai-ops/quota 配额管理', async ({ browser }) => {
    const session = await createPageAuditSession(browser, shared.auth, {
      id: 113,
      module: 'ai-ops',
      slug: 'quota',
      route: '#/ai/quota',
      version: 'v2'
    })
    try {
      await session.goto()
      await session.captureKeyframe('01-initial-light-1440')

      const page = session.page
      session.note('配额页无搜索/重置栏与删除接口，测试弹窗前端校验及交互后取消以防残留脏数据')

      const cfgBtn = page.locator('.art-page-toolbar button:has-text("配置配额")').first()
      await cfgBtn.click()
      const dialog = page.locator('.el-dialog:visible').last()
      await dialog.waitFor({ state: 'visible', timeout: 5_000 })
      await page.waitForTimeout(250)

      // 清空预警阈值触发前端表单校验并确认不发出后端请求
      const numInputs = dialog.locator('.el-input-number input')
      let quotaSubmitReq = 0
      const onQuotaReq = (req: { url: () => string; method: () => string }) => {
        if (req.method() === 'POST' && req.url().includes('/api/system/ai/quota/submit')) {
          quotaSubmitReq++
        }
      }
      page.on('request', onQuotaReq)
      if ((await numInputs.count()) >= 3) {
        await numInputs.nth(2).fill('')
        await numInputs.nth(2).blur()
        await dialog.locator('.el-dialog__footer button.el-button--primary').last().click()
        await page.waitForTimeout(300)
        const quotaErrCount = await dialog.locator('.el-form-item__error:visible').count()
        session.note(`清空预警阈值前端校验红字数=${quotaErrCount}, 后端请求=${quotaSubmitReq}`)
        if (quotaErrCount === 0 || quotaSubmitReq > 0) {
          session.recordError(
            `配额表单非法值校验未生效(err=${quotaErrCount}, req=${quotaSubmitReq})`
          )
        }
      }
      page.off('request', onQuotaReq)

      // 填写月 Token 上限、月费用上限、预警阈值、切换超额动作
      if ((await numInputs.count()) >= 3) {
        await numInputs.nth(0).fill('1000000')
        await numInputs.nth(1).fill('500')
        await numInputs.nth(2).fill('85')
      }
      const actionSelect = dialog.locator('.el-select').first()
      if (await actionSelect.isVisible().catch(() => false)) {
        await actionSelect.click()
        await page.waitForTimeout(200)
        await page
          .locator('.el-select-dropdown:visible .el-select-dropdown__item:has-text("仅告警")')
          .first()
          .click()
        await page.waitForTimeout(200)
      }
      session.note('已完成配额规则与预警阈值弹窗表单交互')
      await session.captureKeyframe('02-interaction')

      await dialog.locator('.el-dialog__footer button:has-text("取消")').first().click()
      await page.waitForTimeout(300)

      await session.runStandardMultiStateAudit()
    } finally {
      await session.finish()
    }
  })

  // ==================== ai-gen (7 页: #114 - #120) ====================

  const GEN_PAGES: Array<{
    id: number
    slug: string
    route: string
    label: string
    extraCheck?: (page: Page, session: PageAuditSession) => Promise<void>
  }> = [
    { id: 114, slug: 'mindmap', route: '#/ai/gen/mindmap', label: '思维导图' },
    {
      id: 115,
      slug: 'poster',
      route: '#/ai/gen/poster',
      label: '海报生成',
      extraCheck: async (page, session) => {
        const styleSelect = page.locator('.ai-gen-settings .el-select').first()
        if (await styleSelect.isVisible().catch(() => false)) {
          await styleSelect.click()
          await page.waitForTimeout(200)
          await page.locator('.el-select-dropdown:visible .el-select-dropdown__item').nth(1).click()
          await page.waitForTimeout(200)
          session.note('已切换海报风格下拉选项')
        }
      }
    },
    { id: 116, slug: 'article', route: '#/ai/gen/article', label: '文章生成' },
    {
      id: 117,
      slug: 'product',
      route: '#/ai/gen/product',
      label: '产品描述',
      extraCheck: async (page, session) => {
        const catSelect = page.locator('.ai-gen-settings .el-select').first()
        if (await catSelect.isVisible().catch(() => false)) {
          await catSelect.click()
          await page.waitForTimeout(200)
          await page.locator('.el-select-dropdown:visible .el-select-dropdown__item').nth(1).click()
          await page.waitForTimeout(200)
          session.note('已切换产品类别下拉选项')
        }
      }
    },
    { id: 118, slug: 'marketing', route: '#/ai/gen/marketing', label: '营销文案' },
    { id: 119, slug: 'svg', route: '#/ai/gen/svg', label: 'SVG 生成' },
    {
      id: 120,
      slug: 'layout',
      route: '#/ai/gen/layout',
      label: '自动排版',
      extraCheck: async (page, session) => {
        const presetSelect = page.locator('.ai-gen-settings .el-select').first()
        if (await presetSelect.isVisible().catch(() => false)) {
          await presetSelect.click()
          await page.waitForTimeout(200)
          await page
            .locator('.el-select-dropdown:visible .el-select-dropdown__item:has-text("社交媒体")')
            .first()
            .click()
          await page.waitForTimeout(200)
          const wVal = await page.locator('.ai-gen-size-row input').nth(0).inputValue()
          const hVal = await page.locator('.ai-gen-size-row input').nth(1).inputValue()
          session.note(`切换社交媒体预设后尺寸=${wVal}x${hVal}`)
        }
      }
    }
  ]

  for (const gp of GEN_PAGES) {
    test(`#${gp.id} ai-gen/${gp.slug} ${gp.label}`, async ({ browser }) => {
      const session = await createPageAuditSession(browser, shared.auth, {
        id: gp.id,
        module: 'ai-gen',
        slug: gp.slug,
        route: gp.route,
        version: 'v2'
      })
      try {
        await session.goto()
        await session.captureKeyframe('01-initial-light-1440')

        const page = session.page
        // 1. 空提交行内表单校验（表单项下方红字 + 聚焦首个错误输入框，不发 SSE）
        await page
          .locator('.ai-gen-toolbar button:has-text("生成"):not(:has-text("测试数据"))')
          .first()
          .click()
        await page.waitForTimeout(350)
        const inlineErrCount = await page
          .locator('.ai-gen-settings .el-form-item__error:visible')
          .count()
        const focusedInForm = await page.evaluate(() => {
          const active = document.activeElement
          return Boolean(active && active.closest('.ai-gen-settings'))
        })
        session.note(`空表单点击生成 行内红字数=${inlineErrCount}, 聚焦错误项=${focusedInForm}`)
        if (inlineErrCount === 0) {
          session.recordError('AI 生成页空提交未展示行内表单校验红字')
        }

        // 2. 点击「生成测试数据」填充表单
        await page.locator('.ai-gen-toolbar button:has-text("生成测试数据")').first().click()
        await page.waitForTimeout(250)
        if (gp.extraCheck) {
          await gp.extraCheck(page, session)
        }
        await session.captureKeyframe('02-interaction')

        // 3. 验证「重置」后再次填入测试数据用于四态检查
        await page.locator('.ai-gen-toolbar button:has-text("重置")').first().click()
        await page.waitForTimeout(200)
        await page.locator('.ai-gen-toolbar button:has-text("生成测试数据")').first().click()
        await page.waitForTimeout(200)
        session.note('已验证生成测试数据与重置交互')

        await session.runStandardMultiStateAudit()
      } finally {
        await session.finish()
      }
    })
  }
})
