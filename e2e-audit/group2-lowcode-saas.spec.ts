import { test } from '@playwright/test'
import type { APIRequestContext, Browser, Locator, Page } from '@playwright/test'
import {
  BASE_URL,
  captureAuthSnapshot,
  createPageAuditSession,
  type AuthSnapshot,
  type PageAuditSession
} from './helpers/audit-harness'

const RUN_TAG = String(Date.now()).slice(-6)

function extractAccessToken(auth: AuthSnapshot): string {
  for (const [key, value] of Object.entries(auth.sessionStorage)) {
    if (!key.endsWith('-user-session')) continue
    try {
      const parsed = JSON.parse(value) as { accessToken?: string }
      if (parsed.accessToken) return parsed.accessToken
    } catch {
      /* ignore malformed entry */
    }
  }
  return ''
}

async function waitVisible(locator: Locator, timeout = 5_000): Promise<boolean> {
  return locator
    .waitFor({ state: 'visible', timeout })
    .then(() => true)
    .catch(() => false)
}

async function waitHidden(locator: Locator, timeout = 5_000): Promise<void> {
  await locator.waitFor({ state: 'hidden', timeout }).catch(() => {})
}

async function waitIdle(page: Page, ms = 450): Promise<void> {
  await page.waitForLoadState('networkidle', { timeout: 8_000 }).catch(() => {})
  if (ms > 0) await page.waitForTimeout(ms)
}

async function waitForPageReady(page: Page): Promise<void> {
  await page
    .locator('.art-table-card, .art-page-view')
    .first()
    .waitFor({ state: 'visible', timeout: 6_000 })
    .catch(() => {})
  await waitIdle(page, 350)
}

async function confirmElMessageBox(page: Page, session: PageAuditSession, label: string) {
  const box = page.locator('.el-message-box:visible').last()
  const visible = await waitVisible(box, 5_000)
  if (!visible) {
    session.recordError(`${label}: 未弹出二次确认框`)
    return false
  }
  await box.locator('.el-message-box__btns .el-button--primary').last().click()
  await waitHidden(box, 5_000)
  await waitIdle(page, 450)
  return true
}

async function confirmDangerDialog(page: Page, session: PageAuditSession, label: string) {
  const dialog = page.locator('.art-danger-confirm-dialog:visible').last()
  const visible = await waitVisible(dialog, 5_000)
  if (!visible) {
    session.recordError(`${label}: 未弹出高危 Type-to-Confirm 二次确认弹窗`)
    return false
  }
  const expectedText = (
    await dialog.locator('[data-testid="danger-expected-text"]').innerText()
  ).trim()
  const confirmBtn = dialog.locator('[data-testid="danger-confirm-btn"]')
  const initiallyDisabled = await confirmBtn.isDisabled().catch(() => false)
  if (!initiallyDisabled) {
    session.recordError(`${label}: 高危确认框未输入确认文本前确认按钮未禁用`)
  }
  const input = dialog
    .locator(
      '[data-testid="danger-confirm-input"] input, input[data-testid="danger-confirm-input"]'
    )
    .first()
  await input.fill(expectedText)
  await page.waitForTimeout(200)
  await confirmBtn.click()
  await waitHidden(dialog, 5_000)
  await waitIdle(page, 450)
  return true
}

async function submitAndCheckValidation(
  dialog: Locator,
  page: Page,
  session: PageAuditSession,
  btnSelector: string,
  frameName = '02-dialog-validation'
): Promise<number> {
  await dialog.locator(btnSelector).last().click()
  await page.waitForTimeout(350)
  await session.captureKeyframe(frameName)
  const errCount = await dialog.locator('.el-form-item__error:visible').count()
  session.note(`空提交表单校验错误项数=${errCount}`)
  if (errCount === 0) {
    session.recordError('新增弹窗空提交未出现表单字段红字校验提示')
  }
  return errCount
}

function formItemInput(dialog: Locator, labelText: string): Locator {
  return dialog
    .locator('.el-form-item')
    .filter({ has: dialog.page().locator('.el-form-item__label', { hasText: labelText }) })
    .locator('input, textarea')
    .first()
}

async function removeFlowDefinitionsByCode(
  req: APIRequestContext,
  auth: AuthSnapshot,
  flowCode: string
): Promise<void> {
  const token = extractAccessToken(auth)
  if (!token) return
  const headers = { Authorization: token }
  const resp = await req.get(`${BASE_URL}/api/system/flow/definitions`, { headers })
  if (!resp.ok()) return
  const body = (await resp.json().catch(() => null)) as {
    data?: Array<{ id?: string | number; flowCode?: string }>
  } | null
  const ids = (body?.data || [])
    .filter((item) => item.flowCode === flowCode && item.id != null)
    .map((item) => String(item.id))
  if (ids.length > 0) {
    await req.post(`${BASE_URL}/api/system/flow/definition/remove`, {
      headers,
      data: ids
    })
  }
}

async function removeFormByKey(
  req: APIRequestContext,
  auth: AuthSnapshot,
  formKey: string
): Promise<void> {
  const token = extractAccessToken(auth)
  if (!token) return
  const headers = { Authorization: token }
  const resp = await req.get(`${BASE_URL}/api/system/form/page`, {
    headers,
    params: { pageNum: 1, pageSize: 50 }
  })
  if (!resp.ok()) return
  const body = (await resp.json().catch(() => null)) as {
    data?: { records?: Array<{ id?: string | number; formKey?: string }> }
  } | null
  const hit = (body?.data?.records || []).find((item) => item.formKey === formKey)
  if (hit?.id != null) {
    await req.post(`${BASE_URL}/api/system/form/remove`, {
      headers,
      data: [String(hit.id)]
    })
  }
}

async function removeGenTableByName(
  req: APIRequestContext,
  auth: AuthSnapshot,
  tableName: string
): Promise<void> {
  const token = extractAccessToken(auth)
  if (!token || !tableName) return
  const headers = { Authorization: token }
  const resp = await req.get(`${BASE_URL}/api/system/gen/list`, { headers })
  if (!resp.ok()) return
  const body = (await resp.json().catch(() => null)) as {
    data?: Array<{ id?: string | number; tableName?: string }>
  } | null
  const hit = (body?.data || []).find((item) => item.tableName === tableName)
  if (hit?.id != null) {
    await req.post(`${BASE_URL}/api/system/gen/remove`, {
      headers,
      params: { tableId: String(hit.id) },
      data: {}
    })
  }
}

async function removeApiKeysByPrefix(
  req: APIRequestContext,
  auth: AuthSnapshot,
  namePrefix: string
): Promise<void> {
  const token = extractAccessToken(auth)
  if (!token || !namePrefix) return
  const headers = { Authorization: token }
  const resp = await req.get(`${BASE_URL}/api/system/api-key/page`, {
    headers,
    params: { pageNum: 1, pageSize: 50, name: namePrefix }
  })
  if (!resp.ok()) return
  const body = (await resp.json().catch(() => null)) as {
    data?: { records?: Array<{ id?: string | number; name?: string }> }
  } | null
  const ids = (body?.data?.records || [])
    .filter((item) => item.name?.startsWith(namePrefix) && item.id != null)
    .map((item) => String(item.id))
  if (ids.length > 0) {
    await req.post(`${BASE_URL}/api/system/api-key/remove`, {
      headers,
      data: ids
    })
  }
}

async function createTempTenantForDatasource(
  req: APIRequestContext,
  auth: AuthSnapshot,
  tenantName: string
): Promise<{ id: string; tenantCode: string } | null> {
  const token = extractAccessToken(auth)
  if (!token) return null
  const headers = { Authorization: token }
  const resp = await req.post(`${BASE_URL}/api/system/tenant/create`, {
    headers,
    data: { tenantName, status: 1, accountCount: -1 }
  })
  if (!resp.ok()) return null
  const body = (await resp.json().catch(() => null)) as {
    data?: { id?: string | number; tenantCode?: string }
  } | null
  const tenantCode = body?.data?.tenantCode
  if (!tenantCode) return null
  let id = body?.data?.id != null ? String(body.data.id) : ''
  if (!id) {
    const listResp = await req.get(`${BASE_URL}/api/system/tenant/list`, {
      headers,
      params: { tenantCode }
    })
    if (listResp.ok()) {
      const listBody = (await listResp.json().catch(() => null)) as {
        data?: Array<{ id?: string | number; tenantCode?: string }>
      } | null
      const hit = (listBody?.data || []).find((item) => item.tenantCode === tenantCode)
      if (hit?.id != null) id = String(hit.id)
    }
  }
  return id ? { id, tenantCode } : null
}

async function removeTempTenant(
  req: APIRequestContext,
  browser: Browser,
  auth: AuthSnapshot,
  tenantId: string
): Promise<void> {
  if (!tenantId) return
  const token = extractAccessToken(auth)
  if (token) {
    const resp = await req.post(`${BASE_URL}/api/system/tenant/remove`, {
      headers: { Authorization: token },
      data: [tenantId]
    })
    if (resp.ok()) return
  }
  // 并发登录导致原令牌失效时，刷新会话兜底清理临时租户
  const freshAuth = await captureAuthSnapshot(browser)
  const freshToken = extractAccessToken(freshAuth)
  if (freshToken) {
    await req.post(`${BASE_URL}/api/system/tenant/remove`, {
      headers: { Authorization: freshToken },
      data: [tenantId]
    })
  }
}

test.describe('Group 2: Lowcode + Flow + SaaS + OpenPlatform (19 pages)', () => {
  let auth: AuthSnapshot

  test.beforeAll(async ({ browser }) => {
    auth = await captureAuthSnapshot(browser)
  })

  // ==================== system-lowcode (6 pages) ====================

  test('#57 system-lowcode/gen', async ({ browser, request }) => {
    const session = await createPageAuditSession(browser, auth, {
      id: 57,
      module: 'system-lowcode',
      slug: 'gen',
      route: '#/system/gen'
    })
    const { page } = session
    let importedTempTable = ''
    try {
      await session.goto()
      await waitForPageReady(page)
      await session.captureKeyframe('01-initial-light-1440')

      // 检查数据源信息卡与方案横幅
      const dsDescCount = await page.locator('.gen-ds').count()
      session.note(`数据源/方案信息区数量=${dsDescCount}`)

      // 打开「数据表」下拉检查库表元数据是否成功拉取
      const tableSelect = page.locator('.gen-form .el-select').nth(1)
      await tableSelect.click()
      await page.waitForTimeout(350)
      const tableOpts = page.locator('.el-select-dropdown:visible .el-select-dropdown__item')
      const optCount = await tableOpts.count()
      session.note(`可导入库表下拉项数=${optCount}`)

      const existingRows = await page.locator('.gen-list-wrap .el-table__body tr').count()
      session.note(`初始已导入表行数=${existingRows}`)

      if (existingRows === 0 && optCount > 0) {
        const firstOptText = (await tableOpts.first().innerText()).trim()
        importedTempTable = firstOptText.split('（')[0].trim()
        await tableOpts.first().click()
        await page.waitForTimeout(250)
        await page.locator('.gen-import-btn').click()
        await waitIdle(page, 600)
        session.note(`无初始表，已临时导入 ${importedTempTable}`)
      } else {
        await page.keyboard.press('Escape')
        await page.waitForTimeout(200)
      }

      const rowCount = await page.locator('.gen-list-wrap .el-table__body tr').count()
      if (rowCount > 0) {
        const firstRow = page.locator('.gen-list-wrap .el-table__body tr').first()
        // 1) 字段配置弹窗
        await firstRow.locator('button:has-text("配置")').click()
        const cfgDialog = page.locator('.el-dialog:visible').last()
        if (await waitVisible(cfgDialog, 5_000)) {
          await page.waitForTimeout(350)
          await session.captureKeyframe('02-config-dialog')
          session.note('字段配置弹窗打开正常')
          await cfgDialog.locator('.el-dialog__footer button:has-text("取消")').first().click()
          await waitHidden(cfgDialog, 5_000)
          await page.waitForTimeout(250)
        } else {
          session.recordError('点击配置后未弹出字段配置弹窗')
        }

        // 2) 代码预览弹窗（亮暗态对比）
        await firstRow.locator('button:has-text("预览")').click()
        const previewDialog = page.locator('.el-dialog:visible').last()
        if (await waitVisible(previewDialog, 6_000)) {
          await page.waitForTimeout(450)
          const tabs = previewDialog.locator('.el-tabs__item')
          const tabCount = await tabs.count()
          if (tabCount > 1) {
            await tabs.nth(1).click()
            await page.waitForTimeout(250)
          }
          await session.captureKeyframe('02-interaction')
          await session.setTheme('dark')
          await page.waitForTimeout(300)
          await session.captureKeyframe('02-preview-dark')
          await session.setTheme('light')
          await page.waitForTimeout(250)
          session.note(`代码预览弹窗打开正常，Tab数=${tabCount}`)
          await previewDialog.locator('.el-dialog__footer button:has-text("关闭")').first().click()
          await waitHidden(previewDialog, 5_000)
          await page.waitForTimeout(250)
        } else {
          session.recordError('点击代码预览后未弹出预览弹窗')
        }
      }

      // 若本次临时导入了表，删除清理
      if (importedTempTable) {
        const targetRow = page
          .locator('.gen-list-wrap .el-table__body tr', { hasText: importedTempTable })
          .first()
        if (await targetRow.isVisible().catch(() => false)) {
          await targetRow.locator('button:has-text("更多")').click()
          await page.waitForTimeout(250)
          await page
            .locator('.el-popper:visible .el-dropdown-menu__item:has-text("删除")')
            .first()
            .click()
          await confirmElMessageBox(page, session, '删除临时导入生成配置')
          session.note(`已清理临时导入表 ${importedTempTable}`)
        }
      }

      await session.runStandardMultiStateAudit()
    } finally {
      if (importedTempTable) {
        await removeGenTableByName(request, auth, importedTempTable).catch(() => {})
      }
      await session.finish()
    }
  })

  test('#58 system-lowcode/gen-datasource', async ({ browser }) => {
    const session = await createPageAuditSession(browser, auth, {
      id: 58,
      module: 'system-lowcode',
      slug: 'gen-datasource',
      route: '#/system/gen-datasource',
      version: 'v2'
    })
    const { page } = session
    const dsName = `audit_g2_ds_${RUN_TAG}`
    try {
      await session.goto()
      await waitForPageReady(page)
      await session.captureKeyframe('01-initial-light-1440')

      // 搜索/重置
      const searchInput = page.locator('.art-page-toolbar input.el-input__inner').first()
      await searchInput.fill('__audit_g2_probe__')
      await page.locator('.art-page-toolbar button:has-text("查询")').click()
      await waitIdle(page, 350)
      await page.locator('.art-page-toolbar button:has-text("重置")').click()
      await waitIdle(page, 350)
      session.note('搜索与重置完成')

      // 新增空校验 + 实增
      await page.locator('.art-page-toolbar button:has-text("新增")').click()
      const dialog = page.locator('.el-dialog:visible').last()
      await dialog.waitFor({ state: 'visible', timeout: 5_000 })
      await submitAndCheckValidation(
        dialog,
        page,
        session,
        '.el-dialog__footer .el-button--primary'
      )

      await formItemInput(dialog, '名称').fill(dsName)
      await formItemInput(dialog, '连接地址').fill(
        'jdbc:postgresql://db.example.invalid:5432/audit_g2'
      )
      await formItemInput(dialog, '用户名').fill('audit_user')
      await formItemInput(dialog, '口令').fill('AuditPass123!')
      await formItemInput(dialog, '备注').fill('audit_g2_create')
      await dialog.locator('.el-dialog__footer .el-button--primary').click()
      await waitHidden(dialog, 8_000)
      await waitIdle(page, 700)

      const createdRow = page.locator('.el-table__body tr', { hasText: dsName }).first()
      if (!(await waitVisible(createdRow, 6_000))) {
        session.recordError(`新增数据源 ${dsName} 后列表未见该行`)
      } else {
        await session.captureKeyframe('02-interaction')
        session.note(`已实增数据源 ${dsName}`)

        // 编辑
        await createdRow.locator('button:has-text("编辑")').click()
        const editDlg = page.locator('.el-dialog:visible').last()
        await editDlg.waitFor({ state: 'visible', timeout: 5_000 })
        await formItemInput(editDlg, '备注').fill('audit_g2_edited')
        await editDlg.locator('.el-dialog__footer .el-button--primary').click()
        await waitHidden(editDlg, 8_000)
        await waitIdle(page, 600)
        session.note('已编辑数据源备注')

        // 删除（高危 Type-to-Confirm）
        const rowToDel = page.locator('.el-table__body tr', { hasText: dsName }).first()
        await rowToDel.locator('button:has-text("删除")').click()
        await confirmDangerDialog(page, session, '删除代码生成数据源')
        const stillThere = await page.locator('.el-table__body tr', { hasText: dsName }).count()
        if (stillThere > 0) {
          session.recordError(`删除数据源 ${dsName} 后仍残留列表`)
        } else {
          session.note(`已删除清理数据源 ${dsName}`)
        }
      }

      await session.runStandardMultiStateAudit()
    } finally {
      await session.finish()
    }
  })

  test('#59 system-lowcode/gen-scheme', async ({ browser }) => {
    const session = await createPageAuditSession(browser, auth, {
      id: 59,
      module: 'system-lowcode',
      slug: 'gen-scheme',
      route: '#/system/gen-scheme',
      version: 'v2'
    })
    const { page } = session
    const schemeName = `audit_g2_scheme_${RUN_TAG}`
    const schemeCode = `audit_g2_sc_${RUN_TAG}`
    try {
      await session.goto()
      await waitForPageReady(page)
      await session.captureKeyframe('01-initial-light-1440')

      // 搜索/重置
      await page.locator('.toolbar input.el-input__inner').first().fill('__audit_g2_probe__')
      await page.locator('.toolbar button:has-text("查询")').click()
      await waitIdle(page, 350)
      await page.locator('.toolbar button:has-text("重置")').click()
      await waitIdle(page, 350)

      // 新增空校验 + 实增
      await page.locator('.toolbar button:has-text("新增")').click()
      const dialog = page.locator('.el-dialog:visible').last()
      await dialog.waitFor({ state: 'visible', timeout: 5_000 })
      await submitAndCheckValidation(
        dialog,
        page,
        session,
        '.el-dialog__footer .el-button--primary'
      )

      await formItemInput(dialog, '名称').fill(schemeName)
      await formItemInput(dialog, '编码').fill(schemeCode)
      await formItemInput(dialog, '作者').fill('audit_g2')
      await formItemInput(dialog, '备注').fill('audit_g2_create')
      await dialog.locator('.el-dialog__footer .el-button--primary').click()
      await waitHidden(dialog, 5_000)
      await waitIdle(page, 600)

      const row = page.locator('.el-table__body tr', { hasText: schemeName }).first()
      if (!(await waitVisible(row, 5_000))) {
        session.recordError(`新增生成方案 ${schemeName} 后列表未见该行`)
      } else {
        await session.captureKeyframe('02-interaction')
        session.note(`已实增生成方案 ${schemeName}`)

        // 编辑
        await row.locator('button:has-text("编辑")').click()
        const editDlg = page.locator('.el-dialog:visible').last()
        await editDlg.waitFor({ state: 'visible', timeout: 5_000 })
        await formItemInput(editDlg, '备注').fill('audit_g2_edited')
        await editDlg.locator('.el-dialog__footer .el-button--primary').click()
        await waitHidden(editDlg, 5_000)
        await waitIdle(page, 500)
        session.note('已编辑生成方案')

        // 删除
        const delRow = page.locator('.el-table__body tr', { hasText: schemeName }).first()
        await delRow.locator('button:has-text("删除")').click()
        await confirmElMessageBox(page, session, '删除生成方案')
        const left = await page.locator('.el-table__body tr', { hasText: schemeName }).count()
        if (left > 0) {
          session.recordError(`删除生成方案 ${schemeName} 后仍残留列表`)
        } else {
          session.note(`已删除清理生成方案 ${schemeName}`)
        }
      }

      await session.runStandardMultiStateAudit()
    } finally {
      await session.finish()
    }
  })

  test('#60 system-lowcode/gen-modeling', async ({ browser }) => {
    const session = await createPageAuditSession(browser, auth, {
      id: 60,
      module: 'system-lowcode',
      slug: 'gen-modeling',
      route: '#/system/gen-modeling'
    })
    const { page } = session
    try {
      await session.goto()
      await waitForPageReady(page)
      await session.captureKeyframe('01-initial-light-1440')

      // Tab 1: 手工新建 -> 空校验 -> 加字段与字段行编辑交互
      await page.locator('.modeling-actions button:has-text("手工新建")').click()
      const candidateBox = page.locator('.candidate-box')
      await candidateBox.waitFor({ state: 'visible', timeout: 5_000 })

      // 空表名提交校验
      await candidateBox.locator('button:has-text("仅保存配置")').click()
      await page.waitForTimeout(350)
      const valErrors = await candidateBox.locator('.el-form-item__error:visible').count()
      await session.captureKeyframe('02-dialog-validation')
      session.note(`建模表单空提交校验红字数=${valErrors}`)

      // 填写表名、表说明，添加字段并编辑字段名/说明/类型
      const headInputs = candidateBox.locator('.candidate-head input.el-input__inner')
      await headInputs.nth(0).fill(`audit_g2_model_${RUN_TAG}`)
      await headInputs.nth(1).fill('审计建模表')
      await candidateBox.locator('button:has-text("加字段")').click()
      await page.waitForTimeout(250)

      const colRows = candidateBox.locator('.el-table__body tr')
      const colCount = await colRows.count()
      if (colCount >= 2) {
        const addedRow = colRows.nth(1)
        const cellInputs = addedRow.locator('input.el-input__inner')
        await cellInputs.nth(0).fill('demo_title')
        await cellInputs.nth(1).fill('演示标题')
        await session.captureKeyframe('02-interaction')
        session.note(`字段行编辑完成，当前字段行数=${colCount}`)
        await addedRow.locator('button:has-text("删")').click()
        await page.waitForTimeout(200)
      } else {
        session.recordError('点击加字段后未增加字段行')
      }

      // Tab 2: 切到「动态表管理」检查刷新、DDL预览与字段配置弹窗
      await page.locator('.el-tabs__item:has-text("动态表管理")').click()
      await waitIdle(page, 400)
      await page.locator('.manage-pane button:has-text("刷新")').click()
      await waitIdle(page, 400)
      await session.captureKeyframe('02-manage-tab')

      const managedRows = await page.locator('.manage-table-wrap .el-table__body tr').count()
      session.note(`动态表管理列表行数=${managedRows}`)
      if (managedRows > 0) {
        const firstRow = page.locator('.manage-table-wrap .el-table__body tr').first()
        await firstRow.locator('button:has-text("预览DDL")').click()
        const ddlDlg = page.locator('.el-dialog:visible').last()
        if (await waitVisible(ddlDlg, 5_000)) {
          await page.waitForTimeout(300)
          await ddlDlg.locator('.el-dialog__headerbtn').click()
          await waitHidden(ddlDlg, 5_000)
          session.note('DDL预览弹窗打开关闭正常')
        }
        await firstRow.locator('button:has-text("字段配置")').click()
        const colDlg = page.locator('.el-dialog:visible').last()
        if (await waitVisible(colDlg, 5_000)) {
          await page.waitForTimeout(300)
          await colDlg.locator('.el-dialog__headerbtn').click()
          await waitHidden(colDlg, 5_000)
          session.note('字段配置弹窗打开关闭正常')
        }
      }

      await session.runStandardMultiStateAudit()
    } finally {
      await session.finish()
    }
  })

  test('#61 system-lowcode/online-form', async ({ browser }) => {
    const session = await createPageAuditSession(browser, auth, {
      id: 61,
      module: 'system-lowcode',
      slug: 'online-form',
      route: '#/system/online-form'
    })
    const { page } = session
    try {
      await session.goto()
      await waitForPageReady(page)
      await session.captureKeyframe('01-initial-light-1440')

      // 打开表单选择下拉
      const formSelect = page.locator('.online-toolbar .el-select').first()
      await formSelect.click()
      await page.waitForTimeout(350)
      const options = page.locator('.el-select-dropdown:visible .el-select-dropdown__item')
      const optCount = await options.count()
      session.note(`可选在线表单数=${optCount}`)

      if (optCount > 0) {
        const label = (await options.first().innerText()).trim()
        await options.first().click()
        await waitIdle(page, 600)
        session.note(`已选择在线表单: ${label}`)

        const queryInput = page
          .locator('.online-toolbar input.el-input__inner:not([readonly])')
          .nth(1)
        if (await queryInput.isVisible().catch(() => false)) {
          await queryInput.fill('__audit_g2_probe__').catch(() => {})
        }
        await session.clickIfVisible(page.locator('.online-toolbar button:has-text("查询")'), 400)
        await session.clickIfVisible(page.locator('.online-toolbar button:has-text("重置")'), 400)
        await session.captureKeyframe('02-interaction')

        const addBtn = page.locator('.online-toolbar button:has-text("新增")').first()
        if (await addBtn.isVisible().catch(() => false)) {
          await addBtn.click()
          const dlg = page.locator('.el-dialog:visible').last()
          if (await waitVisible(dlg, 5_000)) {
            await page.waitForTimeout(300)
            await dlg.locator('.el-dialog__footer .el-button--primary').click()
            await page.waitForTimeout(350)
            await session.captureKeyframe('02-dialog-validation')
            const errs = await dlg.locator('.el-form-item__error:visible').count()
            session.note(`在线表单新增弹窗空提交校验红字数=${errs}`)
            await dlg.locator('.el-dialog__footer button:has-text("取消")').first().click()
            await waitHidden(dlg, 5_000)
          }
        }
      } else {
        await page.keyboard.press('Escape')
        await session.captureKeyframe('02-interaction')
        session.note('当前无可用在线表单，已检查空态提示')
      }

      await session.runStandardMultiStateAudit()
    } finally {
      await session.finish()
    }
  })

  test('#62 system-lowcode/form-designer', async ({ browser, request }) => {
    const session = await createPageAuditSession(browser, auth, {
      id: 62,
      module: 'system-lowcode',
      slug: 'form-designer',
      route: '#/system/form-designer',
      version: 'v2'
    })
    const { page } = session
    const formName = `audit_g2_form_${RUN_TAG}`
    const formKey = `audit_g2_fk_${RUN_TAG}`
    try {
      await session.goto()
      await waitForPageReady(page)
      await session.captureKeyframe('01-initial-light-1440')

      // 搜索/重置
      await page.locator('.form-toolbar input.el-input__inner').first().fill('__audit_g2_probe__')
      await page.locator('.form-toolbar button:has-text("查询")').click()
      await waitIdle(page, 350)
      await page.locator('.form-toolbar button:has-text("重置")').click()
      await waitIdle(page, 350)

      // 新建表单空校验 + 实增
      await page.locator('.form-toolbar button:has-text("新建表单")').click()
      const createDlg = page.locator('.el-dialog:visible').last()
      await createDlg.waitFor({ state: 'visible', timeout: 5_000 })
      await submitAndCheckValidation(
        createDlg,
        page,
        session,
        '.el-dialog__footer .el-button--primary'
      )

      await createDlg.locator('input.el-input__inner').nth(0).fill(formName)
      await createDlg.locator('input.el-input__inner').nth(1).fill(formKey)
      await createDlg.locator('textarea.el-textarea__inner').first().fill('audit_g2_form')
      await createDlg.locator('.el-dialog__footer .el-button--primary').click()
      await waitIdle(page, 900)

      // 应自动进入全屏 FcDesigner 设计器弹窗
      const designerDlg = page.locator('.fd-designer-dialog:visible').last()
      if (await waitVisible(designerDlg, 6_000)) {
        await page.waitForTimeout(600)
        const paletteItems = designerDlg.locator('._fc-l-item:visible')
        const paletteCount = await paletteItems.count()
        session.note(`设计器左侧可用组件项数=${paletteCount}`)
        if (paletteCount > 0) {
          await paletteItems.first().click()
          await page.waitForTimeout(400)
        }
        const rightTabs = designerDlg.locator('._fc-r ._fc-r-tab:visible')
        if ((await rightTabs.count()) > 1) {
          await rightTabs.nth(1).click()
          await page.waitForTimeout(250)
          await rightTabs.nth(0).click()
          await page.waitForTimeout(250)
        }
        await session.captureKeyframe('02-interaction')
        await session.setTheme('dark')
        await page.waitForTimeout(350)
        await session.captureKeyframe('02-designer-dark')

        // 验证第三方 AI 入口已隐藏（showAi: false）
        const aiMenuCount = await designerDlg.locator('._fc-l-menu-item .icon-ai').count()
        session.note(`暗黑态设计器第三方 AI 菜单项数=${aiMenuCount}`)
        if (aiMenuCount > 0) {
          session.recordError('form-designer 第三方云端 AI 入口未关闭')
        }

        // 暗黑态打开左侧 JSON 规则面板并截帧验证 CodeMirror 深色语法
        const jsonMenuBtn = designerDlg.locator('._fc-l-menu-item:has(.icon-script)').first()
        if (await jsonMenuBtn.isVisible().catch(() => false)) {
          await jsonMenuBtn.click()
          await page.waitForTimeout(450)
          await session.captureKeyframe('02-designer-json-dark')
          session.note('已验证暗黑态 JSON 规则编辑器面板')
          // 切回组件面板
          await designerDlg.locator('._fc-l-menu-item').first().click()
          await page.waitForTimeout(250)
        } else {
          session.recordError('form-designer 左侧未找到 JSON 规则面板入口')
        }

        // 暗黑态打开「预览」弹窗并切至代码 Tab 截帧验证 hljs 暗黑高亮
        const previewBtn = designerDlg.locator('._fc-m-tools button:has-text("预览")').first()
        if (await previewBtn.isVisible().catch(() => false)) {
          await previewBtn.click()
          const previewDlg = page.locator('.el-dialog._fd-preview-dialog:visible').last()
          if (await waitVisible(previewDlg, 5_000)) {
            await page.waitForTimeout(350)
            const previewTabs = previewDlg.locator('._fd-preview-tabs .el-tabs__item')
            if ((await previewTabs.count()) > 1) {
              await previewTabs.nth(1).click()
              await page.waitForTimeout(350)
            }
            await session.captureKeyframe('02-designer-preview-code-dark')
            session.note('已验证暗黑态预览弹窗代码 Tab 高亮')
            await previewDlg.locator('.el-dialog__headerbtn').click()
            await waitHidden(previewDlg, 5_000)
            await page.waitForTimeout(250)
          } else {
            session.recordError('点击设计器预览按钮后未弹出预览弹窗')
          }
        } else {
          session.recordError('form-designer 工具栏未找到预览按钮')
        }

        await session.setTheme('light')
        await page.waitForTimeout(300)

        await designerDlg.locator('.el-dialog__footer button:has-text("保存设计")').click()
        await waitHidden(designerDlg, 6_000)
        await waitIdle(page, 700)
        session.note('已保存设计器 Schema')
      } else {
        session.recordError('新建表单后未自动打开表单设计器弹窗')
      }

      // 打开填报（运行时预览弹窗）并关闭，然后删除测试表单
      const targetRow = page.locator('.el-table__body tr', { hasText: formName }).first()
      if (await waitVisible(targetRow, 5_000)) {
        await targetRow.locator('button:has-text("填报")').click()
        const fillDlg = page.locator('.form-fill-dialog:visible').last()
        if (await waitVisible(fillDlg, 5_000)) {
          await page.waitForTimeout(400)
          await session.captureKeyframe('02-fill-preview')
          await fillDlg.locator('.el-dialog__headerbtn').click()
          await waitHidden(fillDlg, 5_000)
          await page.waitForTimeout(250)
          session.note('运行时填报预览弹窗打开正常')
        } else {
          session.recordError('点击填报后未弹出填报预览弹窗')
        }

        // 更多 -> 删除清理
        await targetRow.locator('button:has-text("更多")').click()
        await page.waitForTimeout(250)
        await page
          .locator('.el-popper:visible .el-dropdown-menu__item:has-text("删除")')
          .first()
          .click()
        await confirmElMessageBox(page, session, '删除测试表单')
        const left = await page.locator('.el-table__body tr', { hasText: formName }).count()
        if (left > 0) {
          session.recordError(`删除表单 ${formName} 后仍残留列表`)
        } else {
          session.note(`已删除清理测试表单 ${formName}`)
        }
      } else {
        session.recordError(`表单列表未见新建表单 ${formName}`)
      }

      await session.runStandardMultiStateAudit()
    } finally {
      await removeFormByKey(request, auth, formKey).catch(() => {})
      await session.finish()
    }
  })

  // ==================== system-flow (5 pages) ====================

  test('#63 system-flow/flow-def', async ({ browser, request }) => {
    const session = await createPageAuditSession(browser, auth, {
      id: 63,
      module: 'system-flow',
      slug: 'flow-def',
      route: '#/system/flow-def',
      version: 'v2'
    })
    const { page } = session
    const flowCode = `audit_g2_flow_${RUN_TAG}`
    const flowName = `audit_g2_审批流_${RUN_TAG}`
    try {
      await session.goto()
      await waitForPageReady(page)
      await session.captureKeyframe('01-initial-light-1440')

      await page.locator('.flow-toolbar button:has-text("刷新")').click()
      await waitIdle(page, 350)

      // 打开流程设计器 -> 空校验 -> 加节点 -> 实增发布
      await page.locator('.flow-toolbar button:has-text("设计流程")').click()
      const dlg = page.locator('.flow-designer-dialog:visible').last()
      await dlg.waitFor({ state: 'visible', timeout: 5_000 })
      await submitAndCheckValidation(dlg, page, session, '.el-dialog__footer .el-button--primary')

      await dlg.locator('button:has-text("添加审批节点")').click()
      await page.waitForTimeout(250)
      const taskNodesCount = await dlg.locator('.flow-node--task').count()
      session.note(`添加审批节点后节点数=${taskNodesCount}`)
      if (taskNodesCount >= 2) {
        await dlg.locator('.flow-node--task').last().locator('button:has-text("删除")').click()
        await page.waitForTimeout(200)
      }

      const formInputs = dlg.locator('.el-form input.el-input__inner')
      await formInputs.nth(0).fill(flowCode)
      await formInputs.nth(1).fill(flowName)
      await dlg.locator('.el-dialog__footer .el-button--primary').click()
      await waitHidden(dlg, 6_000)
      await waitIdle(page, 700)

      const row = page.locator('.el-table__body tr', { hasText: flowCode }).first()
      if (await waitVisible(row, 5_000)) {
        await session.captureKeyframe('02-interaction')
        session.note(`已发布流程定义 ${flowCode}`)

        // 检查「发起」弹窗可正常打开并取消（不产生孤儿流程实例）
        await row.locator('button:has-text("发起")').click()
        const startDlg = page.locator('.el-dialog:visible').last()
        if (await waitVisible(startDlg, 5_000)) {
          await page.waitForTimeout(300)
          await startDlg.locator('.el-dialog__footer button:has-text("取消")').first().click()
          await waitHidden(startDlg, 5_000)
          await page.waitForTimeout(250)
          session.note('发起审批弹窗打开关闭正常')
        } else {
          session.recordError('点击发起后未弹出发起审批弹窗')
        }
      } else {
        session.recordError(`发布流程定义 ${flowCode} 后列表未见该行`)
      }

      // flow-def 页无删除按钮，通过 API 清理测试流程定义并刷新核验
      await removeFlowDefinitionsByCode(request, auth, flowCode)
      await page.locator('.flow-toolbar button:has-text("刷新")').click()
      await waitIdle(page, 400)
      const left = await page.locator('.el-table__body tr', { hasText: flowCode }).count()
      if (left > 0) {
        session.recordError(`清理测试流程定义 ${flowCode} 后仍存在`)
      } else {
        session.note(`已清理测试流程定义 ${flowCode}`)
      }

      await session.runStandardMultiStateAudit()
    } finally {
      await removeFlowDefinitionsByCode(request, auth, flowCode).catch(() => {})
      await session.finish()
    }
  })

  test('#64 system-flow/flow-graph', async ({ browser, request }) => {
    const session = await createPageAuditSession(browser, auth, {
      id: 64,
      module: 'system-flow',
      slug: 'flow-graph',
      route: '#/system/flow-graph',
      version: 'v2'
    })
    const { page } = session
    const flowCode = `audit_g2_graph_${RUN_TAG}`
    const flowName = `audit_g2_图形流_${RUN_TAG}`
    try {
      await session.goto()
      await waitForPageReady(page)
      await session.captureKeyframe('01-initial-light-1440')

      await page.locator('.fg-toolbar button:has-text("刷新")').click()
      await waitIdle(page, 350)

      await page.locator('.fg-toolbar button:has-text("图形设计流程")').click()
      const dlg = page.locator('.fg-designer-dialog:visible').last()
      await dlg.waitFor({ state: 'visible', timeout: 5_000 })

      await submitAndCheckValidation(dlg, page, session, '.el-dialog__footer .el-button--primary')

      const validationTexts = (await dlg.locator('.el-form-item__error:visible').allInnerTexts())
        .map((s) => s.trim())
        .filter(Boolean)
      session.note(`图形设计器空提交校验文案=${validationTexts.join(' / ')}`)
      if (validationTexts.some((txt) => txt === '英文标识' || txt.includes('采购分支审批'))) {
        session.recordError(`图形设计器空提交仍错用 placeholder 作为校验文案: ${validationTexts}`)
      }
      const warningToasts = await page.locator('.el-message--warning:visible').count()
      if (warningToasts > 0) {
        session.recordError('图形设计器空提交校验失败仍弹出冗余 warning Toast')
      }

      await dlg.locator('.g-add-btn').last().click()
      await page.waitForTimeout(250)
      await page.locator('.el-popper:visible .el-dropdown-menu__item').nth(1).click()
      await page.waitForTimeout(350)
      const nodeCount = await dlg.locator('.g-node').count()
      session.note(`画布新增条件分支后节点数=${nodeCount}`)

      // 验证画布右下角缩放条（60%–140% + 重置）
      const zoomVal = dlg.locator('[data-testid="fg-zoom-value"]')
      if (await waitVisible(zoomVal, 3_000)) {
        await dlg.locator('[data-testid="fg-zoom-out"]').click()
        await page.waitForTimeout(150)
        const afterOut = (await zoomVal.innerText()).trim()
        await dlg.locator('[data-testid="fg-zoom-in"]').click()
        await dlg.locator('[data-testid="fg-zoom-in"]').click()
        await page.waitForTimeout(150)
        const afterIn = (await zoomVal.innerText()).trim()
        await dlg.locator('[data-testid="fg-zoom-reset"]').click()
        await page.waitForTimeout(150)
        const afterReset = (await zoomVal.innerText()).trim()
        session.note(`画布缩放条实测: out=${afterOut}, in=${afterIn}, reset=${afterReset}`)
        if (afterOut !== '90%' || afterIn !== '110%' || afterReset !== '100%') {
          session.recordError(`画布缩放条数值异常: ${afterOut}/${afterIn}/${afterReset}`)
        }
      } else {
        session.recordError('图形设计器画布右下角未见缩放条')
      }

      await session.captureKeyframe('02-interaction')
      await session.setTheme('dark')
      await page.waitForTimeout(350)
      await session.captureKeyframe('02-graph-dark')
      await session.setTheme('light')
      await page.waitForTimeout(250)

      const condNode = dlg.locator('.g-node--condition').first()
      if (await condNode.isVisible().catch(() => false)) {
        await condNode.locator('> .g-node-hd button:has-text("删除")').click()
        await page.waitForTimeout(250)
      }

      const headerInputs = dlg.locator('.fg-form input.el-input__inner')
      await headerInputs.nth(0).fill(flowCode)
      await headerInputs.nth(1).fill(flowName)
      await headerInputs.nth(2).fill('audit')
      await dlg.locator('.el-dialog__footer .el-button--primary').click()
      await waitHidden(dlg, 6_000)
      await waitIdle(page, 700)

      const row = page.locator('.el-table__body tr', { hasText: flowCode }).first()
      if (await waitVisible(row, 5_000)) {
        await session.captureKeyframe('02-list-row')
        session.note(`已通过图形设计器部署 ${flowCode}`)
        const suspendBtn = row.locator('button:has-text("停用")')
        if (await suspendBtn.isVisible().catch(() => false)) {
          await suspendBtn.click()
          await confirmElMessageBox(page, session, '停用图形流程')
          const activeRow = page.locator('.el-table__body tr', { hasText: flowCode }).first()
          await activeRow.locator('button:has-text("启用")').click()
          await waitIdle(page, 400)
          session.note('已验证停用与恢复启用')
        }

        const delRow = page.locator('.el-table__body tr', { hasText: flowCode }).first()
        await delRow.locator('button:has-text("更多")').click()
        await page.waitForTimeout(250)
        await page
          .locator('.el-popper:visible .el-dropdown-menu__item:has-text("删除")')
          .first()
          .click()
        await confirmElMessageBox(page, session, '删除图形流程')
        const left = await page.locator('.el-table__body tr', { hasText: flowCode }).count()
        if (left > 0) {
          session.recordError(`删除图形流程 ${flowCode} 后仍残留列表`)
        } else {
          session.note(`已通过 UI 删除清理图形流程 ${flowCode}`)
        }
      } else {
        session.recordError(`图形设计器部署 ${flowCode} 后列表未见该行`)
      }

      await session.runStandardMultiStateAudit()
    } finally {
      await removeFlowDefinitionsByCode(request, auth, flowCode).catch(() => {})
      await session.finish()
    }
  })

  test('#65 system-flow/flow-todo', async ({ browser }) => {
    const session = await createPageAuditSession(browser, auth, {
      id: 65,
      module: 'system-flow',
      slug: 'flow-todo',
      route: '#/system/flow-todo'
    })
    const { page } = session
    try {
      await session.goto()
      await waitForPageReady(page)
      await session.captureKeyframe('01-initial-light-1440')

      await page.locator('.el-tab-pane:visible .flow-toolbar button:has-text("刷新")').click()
      await waitIdle(page, 400)
      const todoCount = await page.locator('.el-tab-pane:visible .el-table__body tr').count()
      session.note(`我的待办行数=${todoCount}`)

      if (todoCount > 0) {
        const progressBtn = page
          .locator('.el-tab-pane:visible .el-table__body tr')
          .first()
          .locator('button:has-text("进度")')
        if (await progressBtn.isVisible().catch(() => false)) {
          await progressBtn.click()
          const histDlg = page.locator('.flow-history-dialog:visible').last()
          if (await waitVisible(histDlg, 5_000)) {
            await page.waitForTimeout(300)
            await session.captureKeyframe('02-interaction')
            await histDlg.locator('.el-dialog__headerbtn').click()
            await waitHidden(histDlg, 5_000)
            session.note('审批进度弹窗打开关闭正常')
          }
        }
      }

      const copyTab = page.locator('.el-tabs__item').nth(1)
      await copyTab.click()
      await waitIdle(page, 400)
      await page.locator('.el-tab-pane:visible .flow-toolbar button:has-text("刷新")').click()
      await waitIdle(page, 350)
      const copyCount = await page.locator('.el-tab-pane:visible .el-table__body tr').count()
      session.note(`我的抄送行数=${copyCount}`)
      if (todoCount === 0) {
        await session.captureKeyframe('02-interaction')
      }

      await page.locator('.el-tabs__item').nth(0).click()
      await waitIdle(page, 300)

      await session.runStandardMultiStateAudit()
    } finally {
      await session.finish()
    }
  })

  test('#66 system-flow/flow-center', async ({ browser }) => {
    const session = await createPageAuditSession(browser, auth, {
      id: 66,
      module: 'system-flow',
      slug: 'flow-center',
      route: '#/system/flow-center'
    })
    const { page } = session
    try {
      await session.goto()
      await waitForPageReady(page)
      await session.captureKeyframe('01-initial-light-1440')

      const tabs = page.locator('.el-tabs__item')
      const tabCount = await tabs.count()
      let openedDrawer = false

      for (let i = 0; i < tabCount; i++) {
        const tabLabel = (await tabs.nth(i).innerText()).trim()
        await tabs.nth(i).click()
        await waitIdle(page, 400)
        const rows = page.locator('.el-tab-pane:visible .el-table__body tr')
        const cnt = await rows.count()
        session.note(`Tab[${tabLabel}]行数=${cnt}`)

        if (!openedDrawer && cnt > 0) {
          const actionBtn = rows
            .first()
            .locator('button:has-text("详情"), button:has-text("办理")')
            .first()
          if (await actionBtn.isVisible().catch(() => false)) {
            await actionBtn.click()
            const drawer = page.locator('.el-drawer:visible').last()
            if (await waitVisible(drawer, 5_000)) {
              await waitIdle(page, 450)
              await session.captureKeyframe('02-interaction')
              openedDrawer = true
              session.note(`已打开审批抽屉(${tabLabel})`)
              await drawer.locator('.el-drawer__close-btn').click()
              await waitHidden(drawer, 5_000)
            }
          }
        }
      }

      if (!openedDrawer) {
        await session.captureKeyframe('02-interaction')
        session.note('5 个 Tab 均无业务记录，已验证全部 Tab 切换与空态')
      }

      await tabs.first().click()
      await waitIdle(page, 300)

      await session.runStandardMultiStateAudit()
    } finally {
      await session.finish()
    }
  })

  test('#67 system-flow/flow-running', async ({ browser }) => {
    const session = await createPageAuditSession(browser, auth, {
      id: 67,
      module: 'system-flow',
      slug: 'flow-running',
      route: '#/system/flow-running'
    })
    const { page } = session
    try {
      await session.goto()
      await waitForPageReady(page)
      await session.captureKeyframe('01-initial-light-1440')

      const initialCount = await page.locator('.running-table-wrap .el-table__body tr').count()
      session.note(`运行中流程初始行数=${initialCount}`)

      await page.locator('.toolbar .id-input input.el-input__inner').fill('999999999')
      await page.locator('.toolbar .code-input input.el-input__inner').fill('__audit_g2_probe__')
      await page.locator('.toolbar button:has-text("查询")').click()
      await waitIdle(page, 400)
      await session.captureKeyframe('02-interaction')

      await page.locator('.toolbar button:has-text("重置")').click()
      await waitIdle(page, 400)
      session.note('运行中流程筛选与重置完成')

      await session.runStandardMultiStateAudit()
    } finally {
      await session.finish()
    }
  })

  // ==================== saas (4 pages) ====================

  test('#68 saas/tenant', async ({ browser }) => {
    const session = await createPageAuditSession(browser, auth, {
      id: 68,
      module: 'saas',
      slug: 'tenant',
      route: '#/saas/tenant',
      version: 'v2'
    })
    const { page } = session
    const tenantName = `audit_g2_tenant_${RUN_TAG}`
    try {
      await session.goto()
      await waitForPageReady(page)
      await session.captureKeyframe('01-initial-light-1440')

      await session.verifySearchAndReset('__audit_g2_probe__')

      // 新增空校验 + 实增（严禁触碰平台租户 000000）
      await page.locator('.tenant-page [data-gate-action="create"]').first().click()
      const dialog = page.locator('.el-dialog:visible').last()
      await dialog.waitFor({ state: 'visible', timeout: 5_000 })
      await submitAndCheckValidation(
        dialog,
        page,
        session,
        '.el-dialog__footer .el-button--primary'
      )

      await formItemInput(dialog, '租户名称').fill(tenantName)
      await formItemInput(dialog, '联系人').fill('审计联系人')
      await formItemInput(dialog, '联系电话').fill('13800138000')
      await dialog.locator('.el-dialog__footer .el-button--primary').click()
      await waitHidden(dialog, 6_000)
      await waitIdle(page, 600)

      // 处理一次性管理员初始口令弹窗
      const otpBox = page.locator('.el-message-box:visible').last()
      if (await waitVisible(otpBox, 5_000)) {
        await session.captureKeyframe('02-otp-dialog')
        await otpBox.locator('.el-message-box__btns .el-button--primary').click()
        await waitHidden(otpBox, 5_000)
        await waitIdle(page, 400)
        session.note('已展示并确认一次性管理员凭据弹窗')
      }

      const targetRow = page.locator('.el-table__body tr', { hasText: tenantName }).first()
      if (!(await waitVisible(targetRow, 5_000))) {
        session.recordError(`新建租户 ${tenantName} 后列表未见该行`)
      } else {
        await session.captureKeyframe('02-interaction')
        await page.setViewportSize({ width: 1280, height: 800 })
        await page.waitForTimeout(350)
        await session.captureKeyframe('02-interaction-1280')
        await page.setViewportSize({ width: 1440, height: 900 })
        await page.waitForTimeout(300)
        session.note(`已实增测试租户 ${tenantName}`)

        // 编辑测试租户
        await targetRow.locator('button:has-text("编辑")').click()
        const editDlg = page.locator('.el-dialog:visible').last()
        await editDlg.waitFor({ state: 'visible', timeout: 5_000 })
        await formItemInput(editDlg, '联系人').fill('审计联系人已改')
        await editDlg.locator('.el-dialog__footer .el-button--primary').click()
        await waitHidden(editDlg, 5_000)
        await waitIdle(page, 500)
        session.note('已编辑测试租户')

        // 验证码配置弹窗（仅在测试租户上打开，不碰 000000）
        const capRow = page.locator('.el-table__body tr', { hasText: tenantName }).first()
        await capRow.locator('[data-testid="tenant-captcha"]').click()
        const capDlg = page.locator('.el-dialog:visible').last()
        if (await waitVisible(capDlg, 5_000)) {
          await page.waitForTimeout(350)
          await session.captureKeyframe('02-captcha-dialog')
          await capDlg.locator('.el-dialog__footer button:has-text("取消")').first().click()
          await waitHidden(capDlg, 5_000)
          session.note('验证码配置弹窗打开关闭正常')
        }

        // 删除测试租户（Type-to-Confirm）
        const delRow = page.locator('.el-table__body tr', { hasText: tenantName }).first()
        await delRow.locator('button:has-text("删除")').click()
        await confirmDangerDialog(page, session, '删除测试租户')
        const left = await page.locator('.el-table__body tr', { hasText: tenantName }).count()
        if (left > 0) {
          session.recordError(`删除测试租户 ${tenantName} 后仍残留列表`)
        } else {
          session.note(`已删除清理测试租户 ${tenantName}`)
        }
      }

      await session.runStandardMultiStateAudit()
    } finally {
      await session.finish()
    }
  })

  test('#69 saas/tenant-package', async ({ browser }) => {
    const session = await createPageAuditSession(browser, auth, {
      id: 69,
      module: 'saas',
      slug: 'tenant-package',
      route: '#/saas/tenant-package'
    })
    const { page } = session
    const pkgName = `audit_g2_pkg_${RUN_TAG}`
    try {
      await session.goto()
      await waitForPageReady(page)
      await session.captureKeyframe('01-initial-light-1440')

      await session.verifySearchAndReset('__audit_g2_probe__')

      await page.locator('.tpkg-page [data-gate-action="create"]').first().click()
      const dialog = page.locator('.tpkg-dialog:visible').last()
      await dialog.waitFor({ state: 'visible', timeout: 5_000 })
      await submitAndCheckValidation(
        dialog,
        page,
        session,
        '.el-dialog__footer .el-button--primary'
      )

      await formItemInput(dialog, '套餐名称').fill(pkgName)
      const treeFilterInput = dialog.locator('.tpkg-tree-filter input.el-input__inner')
      await treeFilterInput.fill('系统')
      await page.waitForTimeout(250)
      await treeFilterInput.fill('')
      await page.waitForTimeout(250)
      await dialog.locator('.tpkg-tree-actions button').nth(0).click()
      await page.waitForTimeout(200)
      await dialog.locator('.tpkg-tree-actions button').nth(1).click()
      await page.waitForTimeout(200)
      const firstCheckbox = dialog.locator('.tpkg-tree-body .el-checkbox').first()
      if (await firstCheckbox.isVisible().catch(() => false)) {
        await firstCheckbox.click()
        await page.waitForTimeout(200)
      }
      await formItemInput(dialog, '备注').fill('audit_g2_pkg')
      await session.captureKeyframe('02-interaction')

      await dialog.locator('.el-dialog__footer .el-button--primary').click()
      await waitHidden(dialog, 5_000)
      await waitIdle(page, 600)

      const row = page.locator('.el-table__body tr', { hasText: pkgName }).first()
      if (!(await waitVisible(row, 5_000))) {
        session.recordError(`新建租户套餐 ${pkgName} 后列表未见该行`)
      } else {
        session.note(`已实增租户套餐 ${pkgName}`)

        await row.locator('button:has-text("编辑")').click()
        const editDlg = page.locator('.tpkg-dialog:visible').last()
        await editDlg.waitFor({ state: 'visible', timeout: 5_000 })
        await formItemInput(editDlg, '备注').fill('audit_g2_pkg_edited')
        await editDlg.locator('.el-dialog__footer .el-button--primary').click()
        await waitHidden(editDlg, 5_000)
        await waitIdle(page, 500)
        session.note('已编辑租户套餐')

        const delRow = page.locator('.el-table__body tr', { hasText: pkgName }).first()
        await delRow.locator('button:has-text("删除")').click()
        await confirmElMessageBox(page, session, '删除租户套餐')
        const left = await page.locator('.el-table__body tr', { hasText: pkgName }).count()
        if (left > 0) {
          session.recordError(`删除租户套餐 ${pkgName} 后仍残留列表`)
        } else {
          session.note(`已删除清理租户套餐 ${pkgName}`)
        }
      }

      await session.runStandardMultiStateAudit()
    } finally {
      await session.finish()
    }
  })

  test('#70 saas/tenant-datasource', async ({ browser, request }) => {
    const tempTenant = await createTempTenantForDatasource(
      request,
      auth,
      `audit_g2_tds_host_${RUN_TAG}`
    )
    const session = await createPageAuditSession(browser, auth, {
      id: 70,
      module: 'saas',
      slug: 'tenant-datasource',
      route: '#/saas/tenant-datasource',
      version: 'v2'
    })
    const { page } = session
    try {
      await session.goto()
      await waitForPageReady(page)
      await session.captureKeyframe('01-initial-light-1440')

      await session.verifySearchAndReset('__audit_g2_probe__')

      await page.locator('.tds-page .art-table-card [data-gate-action="create"]').first().click()
      const dialog = page.locator('.tds-dialog:visible').last()
      await dialog.waitFor({ state: 'visible', timeout: 5_000 })
      await submitAndCheckValidation(
        dialog,
        page,
        session,
        '.el-dialog__footer .el-button--primary'
      )

      if (tempTenant) {
        const tenantSelect = dialog.locator('.el-select').first()
        await tenantSelect.click()
        await page.waitForTimeout(300)
        const opt = page
          .locator('.el-select-dropdown:visible .el-select-dropdown__item', {
            hasText: tempTenant.tenantCode
          })
          .first()
        if (await opt.isVisible().catch(() => false)) {
          await opt.click()
        } else {
          const inner = tenantSelect.locator('input').first()
          await inner.fill(tempTenant.tenantCode)
          await page.keyboard.press('Enter')
        }
        await page.waitForTimeout(200)

        await formItemInput(dialog, '数据源 URL').fill(
          'jdbc:postgresql://db.example.invalid:5432/audit_g2'
        )
        await formItemInput(dialog, '用户名').fill('audit_user')
        await formItemInput(dialog, '密码').fill('AuditPass123!')
        // 关闭启用开关（status=0），使后端在不连外网库的情况下真实落库验证 CRUD 闭环
        const statusSwitch = dialog.locator('.el-switch').first()
        if (await statusSwitch.isVisible().catch(() => false)) {
          await statusSwitch.click()
          await page.waitForTimeout(200)
        }
        await formItemInput(dialog, '备注').fill('audit_g2_tds')
        await session.captureKeyframe('02-interaction')

        await dialog.locator('.el-dialog__footer .el-button--primary').click()
        await confirmElMessageBox(page, session, '确认分配租户独立数据源')
        await waitHidden(dialog, 6_000)
        await waitIdle(page, 600)

        const row = page.locator('.el-table__body tr', { hasText: tempTenant.tenantCode }).first()
        if (!(await waitVisible(row, 5_000))) {
          session.recordError(`新增租户数据源(${tempTenant.tenantCode})后列表未见该行`)
        } else {
          session.note(`已实增租户数据源 ${tempTenant.tenantCode}`)

          await row.locator('button:has-text("编辑")').click()
          const editDlg = page.locator('.tds-dialog:visible').last()
          await editDlg.waitFor({ state: 'visible', timeout: 5_000 })
          await formItemInput(editDlg, '备注').fill('audit_g2_tds_edited')
          await editDlg.locator('.el-dialog__footer .el-button--primary').click()
          await confirmElMessageBox(page, session, '确认变更租户独立数据源')
          await waitHidden(editDlg, 6_000)
          await waitIdle(page, 500)
          session.note('已编辑租户数据源')

          const delRow = page
            .locator('.el-table__body tr', { hasText: tempTenant.tenantCode })
            .first()
          await delRow.locator('button:has-text("删除")').click()
          await confirmElMessageBox(page, session, '复核删除租户独立数据源')
          await confirmDangerDialog(page, session, '删除租户独立数据源')
          const left = await page
            .locator('.el-table__body tr', { hasText: tempTenant.tenantCode })
            .count()
          if (left > 0) {
            session.recordError(`删除租户数据源 ${tempTenant.tenantCode} 后仍残留列表`)
          } else {
            session.note(`已删除清理租户数据源 ${tempTenant.tenantCode}`)
          }
        }
      } else {
        session.recordError('未能创建临时租户用于独立数据源实增测试')
        await dialog.locator('.el-dialog__footer button:has-text("取消")').first().click()
        await waitHidden(dialog, 5_000)
      }

      await session.runStandardMultiStateAudit()
    } finally {
      if (tempTenant) {
        await removeTempTenant(request, browser, auth, tempTenant.id).catch(() => {})
      }
      await session.finish()
    }
  })

  test('#71 saas/customer', async ({ browser }) => {
    const session = await createPageAuditSession(browser, auth, {
      id: 71,
      module: 'saas',
      slug: 'customer',
      route: '#/saas/customer'
    })
    const { page } = session
    const custName = `audit_g2_cust_${RUN_TAG}`
    try {
      await session.goto()
      await waitForPageReady(page)
      await session.captureKeyframe('01-initial-light-1440')

      await page
        .locator('.customer-filters input.el-input__inner')
        .first()
        .fill('__audit_g2_probe__')
      await page.locator('.customer-filters button:has-text("查询")').click()
      await waitIdle(page, 350)
      await page.locator('.customer-filters button:has-text("重置")').click()
      await waitIdle(page, 350)

      await page.locator('.customer-actions button:has-text("新增客户")').click()
      const dialog = page.locator('.el-dialog:visible').last()
      await dialog.waitFor({ state: 'visible', timeout: 5_000 })
      await submitAndCheckValidation(
        dialog,
        page,
        session,
        '.el-dialog__footer .el-button--primary'
      )

      await formItemInput(dialog, '客户名称').fill(custName)
      await formItemInput(dialog, '电话').fill('13900139000')
      await formItemInput(dialog, '备注').fill('audit_g2_cust')
      await dialog.locator('.el-dialog__footer .el-button--primary').click()
      await waitHidden(dialog, 5_000)
      await waitIdle(page, 600)

      const row = page.locator('.el-table__body tr', { hasText: custName }).first()
      if (!(await waitVisible(row, 5_000))) {
        session.recordError(`新增客户 ${custName} 后列表未见该行`)
      } else {
        await session.captureKeyframe('02-interaction')
        session.note(`已实增客户 ${custName}`)

        await row.locator('button:has-text("编辑")').click()
        const editDlg = page.locator('.el-dialog:visible').last()
        await editDlg.waitFor({ state: 'visible', timeout: 5_000 })
        await formItemInput(editDlg, '备注').fill('audit_g2_cust_edited')
        await editDlg.locator('.el-dialog__footer .el-button--primary').click()
        await waitHidden(editDlg, 5_000)
        await waitIdle(page, 500)
        session.note('已编辑客户')

        const delRow = page.locator('.el-table__body tr', { hasText: custName }).first()
        await delRow.locator('button:has-text("删除")').click()
        await confirmElMessageBox(page, session, '删除客户')
        const left = await page.locator('.el-table__body tr', { hasText: custName }).count()
        if (left > 0) {
          session.recordError(`删除客户 ${custName} 后仍残留列表`)
        } else {
          session.note(`已删除清理客户 ${custName}`)
        }
      }

      await session.runStandardMultiStateAudit()
    } finally {
      await session.finish()
    }
  })

  // ==================== open-platform (4 pages) ====================

  test('#72 open-platform/api-key', async ({ browser, request }) => {
    const session = await createPageAuditSession(browser, auth, {
      id: 72,
      module: 'open-platform',
      slug: 'api-key',
      route: '#/open-platform/api-key',
      version: 'v2'
    })
    const { page } = session
    const keyName = `audit_g2_key_${RUN_TAG}`
    try {
      await session.goto()
      await waitForPageReady(page)
      await session.captureKeyframe('01-initial-light-1440')

      await page.locator('.apikey-filters input.el-input__inner').first().fill('__audit_g2_probe__')
      await page.locator('.apikey-filters button:has-text("查询")').click()
      await waitIdle(page, 350)
      await page.locator('.apikey-filters button:has-text("重置")').click()
      await waitIdle(page, 350)

      await page.locator('.apikey-actions button:has-text("生成密钥")').click()
      const dialog = page.locator('.el-dialog:visible').last()
      await dialog.waitFor({ state: 'visible', timeout: 5_000 })
      await submitAndCheckValidation(
        dialog,
        page,
        session,
        '.el-dialog__footer .el-button--primary'
      )

      await dialog.locator('input.el-input__inner').nth(0).fill(keyName)
      await dialog.locator('input.el-input__inner').nth(1).fill('user:read')
      await dialog.locator('input.el-input__inner').nth(2).fill('/open/ping')
      await dialog.locator('textarea.el-textarea__inner').first().fill('audit_g2_key')
      await dialog.locator('.el-dialog__footer .el-button--primary').click()
      await waitHidden(dialog, 5_000)
      await waitIdle(page, 600)

      const resDlg = page.locator('.el-message-box:visible, .el-dialog:visible').last()
      if (await waitVisible(resDlg, 5_000)) {
        await session.captureKeyframe('02-key-result')
        const copyBtn = resDlg.locator('button:has-text("复制")').first()
        if (await copyBtn.isVisible().catch(() => false)) {
          await copyBtn.click().catch(() => {})
        }
        await resDlg
          .locator(
            '.el-message-box__btns .el-button--primary, .el-dialog__footer .el-button--primary'
          )
          .first()
          .click()
        await waitHidden(resDlg, 5_000)
        await waitIdle(page, 500)
        session.note('一次性 API 密钥生成结果弹窗确认完成')
      }

      const row = page.locator('.el-table__body tr', { hasText: keyName }).first()
      if (!(await waitVisible(row, 5_000))) {
        session.recordError(`生成 API 密钥 ${keyName} 后列表未见该行`)
      } else {
        await session.captureKeyframe('02-interaction')
        session.note(`已实增 API 密钥 ${keyName}`)

        await row.locator('button:has-text("停用")').click()
        await confirmElMessageBox(page, session, '停用 API 密钥')
        const rowDisabled = page.locator('.el-table__body tr', { hasText: keyName }).first()
        await rowDisabled.locator('button:has-text("启用")').click()
        await waitIdle(page, 400)
        session.note('已验证停用与启用切换')

        const rowLogs = page.locator('.el-table__body tr', { hasText: keyName }).first()
        await rowLogs.locator('button:has-text("更多")').click()
        await page.waitForTimeout(250)
        await page
          .locator('.el-popper:visible .el-dropdown-menu__item:has-text("调用记录")')
          .first()
          .click()
        const drawer = page.locator('.el-drawer:visible').last()
        if (await waitVisible(drawer, 5_000)) {
          await waitIdle(page, 350)
          await drawer.locator('.el-drawer__close-btn').click()
          await waitHidden(drawer, 5_000)
          session.note('调用记录抽屉打开关闭正常')
        }

        const delRow = page.locator('.el-table__body tr', { hasText: keyName }).first()
        await delRow.locator('button:has-text("更多")').click()
        await page.waitForTimeout(250)
        await page
          .locator('.el-popper:visible .el-dropdown-menu__item:has-text("删除")')
          .first()
          .click()
        await confirmDangerDialog(page, session, '删除 API 密钥')
        const left = await page.locator('.el-table__body tr', { hasText: keyName }).count()
        if (left > 0) {
          session.recordError(`删除 API 密钥 ${keyName} 后仍残留列表`)
        } else {
          session.note(`已删除清理 API 密钥 ${keyName}`)
        }
      }

      await session.runStandardMultiStateAudit()
    } finally {
      await removeApiKeysByPrefix(request, auth, 'audit_g2_key_').catch(() => {})
      await session.finish()
    }
  })

  test('#73 open-platform/oauth-client', async ({ browser }) => {
    const session = await createPageAuditSession(browser, auth, {
      id: 73,
      module: 'open-platform',
      slug: 'oauth-client',
      route: '#/open-platform/oauth-client',
      version: 'v2'
    })
    const { page } = session
    const clientName = `audit_g2_oauth_${RUN_TAG}`
    try {
      await session.goto()
      await waitForPageReady(page)
      await session.captureKeyframe('01-initial-light-1440')

      await session.verifySearchAndReset('__audit_g2_probe__')

      await page.locator('.oauth-toolbar button:has-text("新建客户端")').click()
      const dialog = page.locator('.el-dialog:visible').last()
      await dialog.waitFor({ state: 'visible', timeout: 5_000 })
      await submitAndCheckValidation(
        dialog,
        page,
        session,
        '.el-dialog__footer .el-button--primary'
      )

      await dialog.locator('input.el-input__inner').first().fill(clientName)
      await formItemInput(dialog, '回调地址').fill('https://example.invalid/callback')
      await dialog.locator('textarea.el-textarea__inner').first().fill('audit_g2_oauth')
      await dialog.locator('.el-dialog__footer .el-button--primary').click()
      await waitHidden(dialog, 5_000)
      await waitIdle(page, 600)

      const resDlg = page.locator('.el-dialog:visible').last()
      if (await waitVisible(resDlg, 5_000)) {
        await session.captureKeyframe('02-secret-result')
        await resDlg.locator('.el-dialog__footer .el-button--primary').click()
        await waitHidden(resDlg, 5_000)
        await waitIdle(page, 400)
        session.note('一次性 OAuth 密钥弹窗确认完成')
      }

      const row = page.locator('.el-table__body tr', { hasText: clientName }).first()
      if (!(await waitVisible(row, 5_000))) {
        session.recordError(`新建 OAuth 客户端 ${clientName} 后列表未见该行`)
      } else {
        await session.captureKeyframe('02-interaction')
        session.note(`已实增 OAuth 客户端 ${clientName}`)

        await row.locator('button:has-text("编辑")').click()
        const editDlg = page.locator('.el-dialog:visible').last()
        await editDlg.waitFor({ state: 'visible', timeout: 5_000 })
        await editDlg.locator('textarea.el-textarea__inner').first().fill('audit_g2_oauth_edited')
        await editDlg.locator('.el-dialog__footer .el-button--primary').click()
        await waitHidden(editDlg, 5_000)
        await waitIdle(page, 500)
        session.note('已编辑 OAuth 客户端')

        const rowMore = page.locator('.el-table__body tr', { hasText: clientName }).first()
        await rowMore.locator('button:has-text("更多")').click()
        await page.waitForTimeout(250)
        await page
          .locator('.el-popper:visible .el-dropdown-menu__item:has-text("停用")')
          .first()
          .click()
        await confirmElMessageBox(page, session, '停用 OAuth 客户端')

        const rowEnable = page.locator('.el-table__body tr', { hasText: clientName }).first()
        await rowEnable.locator('button:has-text("更多")').click()
        await page.waitForTimeout(250)
        await page
          .locator('.el-popper:visible .el-dropdown-menu__item:has-text("启用")')
          .first()
          .click()
        await waitIdle(page, 400)

        const rowDel = page.locator('.el-table__body tr', { hasText: clientName }).first()
        await rowDel.locator('button:has-text("更多")').click()
        await page.waitForTimeout(250)
        await page
          .locator('.el-popper:visible .el-dropdown-menu__item:has-text("删除")')
          .first()
          .click()
        await confirmElMessageBox(page, session, '删除 OAuth 客户端')

        const left = await page.locator('.el-table__body tr', { hasText: clientName }).count()
        if (left > 0) {
          session.recordError(`删除 OAuth 客户端 ${clientName} 后仍残留列表`)
        } else {
          session.note(`已删除清理 OAuth 客户端 ${clientName}`)
        }
      }

      await session.runStandardMultiStateAudit()
    } finally {
      await session.finish()
    }
  })

  test('#74 open-platform/oauth-debug', async ({ browser }) => {
    const session = await createPageAuditSession(browser, auth, {
      id: 74,
      module: 'open-platform',
      slug: 'oauth-debug',
      route: '#/open-platform/oauth-debug'
    })
    const { page } = session
    try {
      await session.goto()
      await waitForPageReady(page)
      await session.captureKeyframe('01-initial-light-1440')

      await page.locator('button:has-text("获取令牌")').click()
      await page.waitForTimeout(350)

      await page.locator('.el-radio').nth(1).click()
      await page.waitForTimeout(250)
      await session.captureKeyframe('02-auth-code-mode')
      const authBtnVisible = await page
        .locator('button:has-text("浏览器授权")')
        .isVisible()
        .catch(() => false)
      session.note(`授权码模式浏览器授权按钮可见=${authBtnVisible}`)

      await page.locator('.el-radio').nth(0).click()
      await page.waitForTimeout(200)
      await page.locator('input[placeholder="mc_xxxx"]').fill('mc_audit_g2_demo')
      await page.locator('input[type="password"]').first().fill('audit_secret_demo')

      const apiSelect = page.locator('.oauth-debug-form .el-select').first()
      await apiSelect.click()
      await page.waitForTimeout(250)
      await page.locator('.el-select-dropdown:visible .el-select-dropdown__item').first().click()
      await page.waitForTimeout(250)

      const callBtnDisabled = await page.locator('button:has-text("调用接口")').isDisabled()
      session.note(`无令牌时调用接口按钮禁用=${callBtnDisabled}`)
      await session.captureKeyframe('02-interaction')

      await session.runStandardMultiStateAudit()
    } finally {
      await session.finish()
    }
  })

  test('#75 open-platform/oauth-log', async ({ browser }) => {
    const session = await createPageAuditSession(browser, auth, {
      id: 75,
      module: 'open-platform',
      slug: 'oauth-log',
      route: '#/open-platform/oauth-log'
    })
    const { page } = session
    try {
      await session.goto()
      await waitForPageReady(page)
      await session.captureKeyframe('01-initial-light-1440')

      const initialRows = await page.locator('.oauth-log-page .el-table__body tr').count()
      session.note(`开放接口日志初始行数=${initialRows}`)

      const statusSelect = page.locator('.oauth-log-page .el-select').first()
      await statusSelect.click()
      await page.waitForTimeout(250)
      await page.locator('.el-select-dropdown:visible .el-select-dropdown__item').nth(0).click()
      await waitIdle(page, 350)

      await statusSelect.click()
      await page.waitForTimeout(250)
      await page.locator('.el-select-dropdown:visible .el-select-dropdown__item').nth(1).click()
      await waitIdle(page, 350)
      await session.captureKeyframe('02-interaction')

      await statusSelect.hover()
      const clearIcon = statusSelect.locator('.el-select__clear').first()
      if (await clearIcon.isVisible().catch(() => false)) {
        await clearIcon.click()
        await waitIdle(page, 350)
      }
      await page.locator('.oauth-log-page button:has-text("刷新")').first().click()
      await waitIdle(page, 350)

      const pagerVisible = await page
        .locator('.oauth-log-page .el-pagination')
        .isVisible()
        .catch(() => false)
      session.note(`开放接口日志筛选与刷新完成，分页栏可见=${pagerVisible}`)

      await session.runStandardMultiStateAudit()
    } finally {
      await session.finish()
    }
  })
})
