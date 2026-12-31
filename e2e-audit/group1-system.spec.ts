import { expect, test, type Locator, type Page } from '@playwright/test'
import {
  BASE_URL,
  captureAuthSnapshot,
  createPageAuditSession,
  type AuthSnapshot,
  type PageAuditSession
} from './helpers/audit-harness'

let auth: AuthSnapshot

function uniqueTag(slug: string): string {
  const suffix = `${Date.now().toString(36).slice(-5)}${Math.random().toString(36).slice(2, 4)}`
  return `audit_g1_${slug}_${suffix}`.toLowerCase().replace(/[^a-z0-9_]/g, '_')
}

async function waitNet(page: Page, ms = 400): Promise<void> {
  await page.waitForLoadState('networkidle', { timeout: 6_000 }).catch(() => {})
  if (ms > 0) await page.waitForTimeout(ms)
}

function activeDialog(page: Page): Locator {
  return page.locator('.el-dialog:visible').last()
}

async function waitVisible(locator: Locator, timeout = 5_000): Promise<boolean> {
  return locator
    .waitFor({ state: 'visible', timeout })
    .then(() => true)
    .catch(() => false)
}

async function closeActiveDialog(page: Page): Promise<void> {
  const dlg = activeDialog(page)
  if (!(await dlg.isVisible().catch(() => false))) return
  const cancelBtn = dlg
    .locator('.el-dialog__footer button:has-text("取消"), .el-dialog__headerbtn')
    .first()
  if (await cancelBtn.isVisible().catch(() => false)) {
    await cancelBtn.click().catch(() => {})
  } else {
    await page.keyboard.press('Escape').catch(() => {})
  }
  await dlg.waitFor({ state: 'hidden', timeout: 4_000 }).catch(() => {})
  await page.waitForTimeout(250)
}

async function confirmMessageBox(page: Page): Promise<boolean> {
  const box = page.locator('.el-message-box:visible').last()
  const dangerDlg = page
    .locator('.el-dialog:visible')
    .filter({ has: page.locator('code') })
    .last()
  const shownBox = await waitVisible(box, 1_500)
  if (shownBox) {
    const confirmBtn = box.locator('.el-message-box__btns .el-button--primary').last()
    await confirmBtn.click()
    await box.waitFor({ state: 'hidden', timeout: 6_000 }).catch(() => {})
    await waitNet(page, 400)
    return true
  }
  const shownDanger = await waitVisible(dangerDlg, 3_000)
  if (!shownDanger) return false
  const expected = (await dangerDlg.locator('code').first().textContent())?.trim() || ''
  if (expected) {
    await dangerDlg.locator('input:visible').first().fill(expected)
  }
  const dangerBtn = dangerDlg.locator('button.el-button--danger').last()
  await dangerBtn.click()
  await dangerDlg.waitFor({ state: 'hidden', timeout: 6_000 }).catch(() => {})
  await waitNet(page, 400)
  return true
}

async function submitDialogPrimary(dialog: Locator): Promise<void> {
  const btn = dialog.locator('.el-dialog__footer .el-button--primary').last()
  await btn.click()
}

async function fillByLabel(
  scope: Locator,
  label: string | RegExp,
  value: string,
  kind: 'input' | 'textarea' = 'input'
): Promise<void> {
  const item = scope
    .locator('.el-form-item')
    .filter({ has: scope.page().locator('.el-form-item__label', { hasText: label }) })
    .first()
  const control =
    kind === 'textarea'
      ? item.locator('textarea:visible:not([disabled])').first()
      : item.locator('input:visible:not([disabled])').first()
  await control.fill(value)
}

async function clickSearchAndReset(
  page: Page,
  session: PageAuditSession,
  keyword: string,
  scope?: Locator
): Promise<void> {
  const root = scope || page
  const input = root
    .locator(
      '.art-search-bar input:visible:not([readonly]), .art-page-toolbar input:visible:not([readonly]), .toolbar-filters input:visible:not([readonly]), .mt-filters input:visible:not([readonly]), .nt-filters input:visible:not([readonly]), .cl-filters input:visible:not([readonly]), .fb-filters input:visible:not([readonly]), .job-filters input:visible:not([readonly]), .doc-actions input:visible:not([readonly])'
    )
    .first()
  if (!(await input.isVisible().catch(() => false))) {
    session.note('未检测到文本查询输入框')
    return
  }
  await input.fill(keyword)
  const searchBtn = root
    .locator('button:visible:has-text("查询"), button:visible:has-text("搜索")')
    .first()
  if (await searchBtn.isVisible().catch(() => false)) {
    await searchBtn.click()
    await waitNet(page, 400)
    session.note(`查询(${keyword})已触发`)
  }
  const resetBtn = root.locator('button:visible:has-text("重置")').first()
  if (await resetBtn.isVisible().catch(() => false)) {
    await resetBtn.click()
    await waitNet(page, 400)
    session.note('重置已恢复列表')
  } else {
    await input.fill('')
    if (await searchBtn.isVisible().catch(() => false)) {
      await searchBtn.click()
      await waitNet(page, 400)
    }
  }
}

async function filterTableByKeyword(page: Page, keyword: string, scope?: Locator): Promise<void> {
  const root = scope || page
  const input = root
    .locator(
      '.art-search-bar input:visible:not([readonly]), .art-page-toolbar input:visible:not([readonly]), .toolbar-filters input:visible:not([readonly]), .mt-filters input:visible:not([readonly]), .nt-filters input:visible:not([readonly]), .cl-filters input:visible:not([readonly]), .job-filters input:visible:not([readonly]), .doc-actions input:visible:not([readonly])'
    )
    .first()
  if (await input.isVisible().catch(() => false)) {
    await input.fill(keyword)
    const searchBtn = root
      .locator('button:visible:has-text("查询"), button:visible:has-text("搜索")')
      .first()
    if (await searchBtn.isVisible().catch(() => false)) {
      await searchBtn.click()
      await waitNet(page, 450)
    }
  }
}

async function resetTableFilter(page: Page, scope?: Locator): Promise<void> {
  const root = scope || page
  const resetBtn = root.locator('button:visible:has-text("重置")').first()
  if (await resetBtn.isVisible().catch(() => false)) {
    await resetBtn.click()
    await waitNet(page, 400)
  }
}

async function deleteRowDirect(page: Page, rowText: string, scope?: Locator): Promise<boolean> {
  const root = scope || page
  const row = root.locator('.el-table__body tbody tr').filter({ hasText: rowText }).first()
  if (!(await row.isVisible({ timeout: 3_000 }).catch(() => false))) return false
  const delBtn = row.locator('button:has-text("删除")').first()
  if (!(await delBtn.isVisible().catch(() => false))) return false
  await delBtn.click()
  return await confirmMessageBox(page)
}

async function deleteRowViaMoreMenu(
  page: Page,
  rowText: string,
  scope?: Locator
): Promise<boolean> {
  const root = scope || page
  const row = root.locator('.el-table__body tbody tr').filter({ hasText: rowText }).first()
  if (!(await row.isVisible({ timeout: 3_000 }).catch(() => false))) return false
  const moreBtn = row.locator('.art-button-more__trigger').first()
  if (!(await moreBtn.isVisible().catch(() => false))) return false
  await moreBtn.click()
  await page.waitForTimeout(250)
  const delItem = page
    .locator('.el-dropdown__popper:visible .el-dropdown-menu__item')
    .filter({ hasText: '删除' })
    .first()
  if (!(await delItem.isVisible({ timeout: 2_500 }).catch(() => false))) return false
  await delItem.click()
  return await confirmMessageBox(page)
}

async function typeIntoWangEditor(dialog: Locator, text: string): Promise<boolean> {
  const editor = dialog.locator('.w-e-text-container [contenteditable="true"]').first()
  const ok = await editor.isVisible({ timeout: 6_000 }).catch(() => false)
  if (!ok) return false
  await editor.click()
  await dialog.page().keyboard.type(text)
  await dialog.page().waitForTimeout(250)
  return true
}

test.beforeAll(async ({ browser }) => {
  expect(BASE_URL).toBeTruthy()
  auth = await captureAuthSnapshot(browser)
})

// ============================================================================
// Module 1: system-notify (8 pages: #32, #34-#40)
// ============================================================================

test('#32 system/message 站内消息', async ({ browser }) => {
  const session = await createPageAuditSession(browser, auth, {
    id: 32,
    module: 'system-notify',
    slug: 'message',
    route: '#/system/message',
    version: 'v2'
  })
  const { page } = session

  try {
    await session.goto()
    await session.captureKeyframe('01-initial-light-1440')

    // 状态筛选：选择「未读」→「已读」
    const statusSelect = page.locator('.toolbar-filters .el-select').first()
    if (await statusSelect.isVisible().catch(() => false)) {
      await statusSelect.click()
      await page.waitForTimeout(200)
      const unreadOpt = page
        .locator('.el-select-dropdown:visible .el-select-dropdown__item')
        .filter({ hasText: '未读' })
        .first()
      if (await unreadOpt.isVisible().catch(() => false)) {
        await unreadOpt.click()
        await waitNet(page, 350)
        const unreadRows = await page.locator('.el-table__body tbody tr').count()
        session.note(`筛选「未读」行数=${unreadRows}`)
      }
      await statusSelect.click()
      await page.waitForTimeout(200)
      const readOpt = page
        .locator('.el-select-dropdown:visible .el-select-dropdown__item')
        .filter({ hasText: '已读' })
        .first()
      if (await readOpt.isVisible().catch(() => false)) {
        await readOpt.click()
        await waitNet(page, 350)
      }
    }

    await clickSearchAndReset(page, session, '__audit_g1_probe__')

    // 若列表有消息，点击查看详情；否则观察无未读时点击「全部已读」的真实行为
    const rowCount = await page.locator('.el-table__body tbody tr').count()
    session.note(`重置后消息行数=${rowCount}`)

    let capturedInteraction = false
    if (rowCount > 0) {
      const viewBtn = page.locator('.el-table__body tbody tr button:has-text("查看")').first()
      if (await viewBtn.isVisible().catch(() => false)) {
        await viewBtn.click()
        await page.waitForTimeout(400)
        await session.captureKeyframe('02-interaction')
        capturedInteraction = true
        session.note('已打开消息详情弹窗')
        await closeActiveDialog(page)
      }
    }

    // 检查「全部已读」在无未读时处于禁用态（不发错误请求，无错误 Toast）
    const unreadBadgeCount = await page.locator('.el-table__body tbody tr .el-tag--danger').count()
    const readAllBtn = page.locator('button:visible:has-text("全部已读")').first()
    if (await readAllBtn.isVisible().catch(() => false)) {
      const isDisabled = await readAllBtn.isDisabled().catch(() => false)
      session.note(`无未读判定(红标数=${unreadBadgeCount})，「全部已读」disabled=${isDisabled}`)
      if (unreadBadgeCount === 0) {
        expect(isDisabled, '0 未读时「全部已读」必须禁用').toBe(true)
        await readAllBtn.hover({ force: true }).catch(() => {})
        await page.waitForTimeout(300)
        if (!capturedInteraction) {
          await session.captureKeyframe('02-interaction')
          capturedInteraction = true
        }
      }
    }
    if (!capturedInteraction) {
      await session.captureKeyframe('02-interaction')
    }

    await session.runStandardMultiStateAudit()
  } finally {
    await session.finish()
  }
})

test('#34 system/message-template 站内信模板 CRUD', async ({ browser }) => {
  const session = await createPageAuditSession(browser, auth, {
    id: 34,
    module: 'system-notify',
    slug: 'message-template',
    route: '#/system/message-template',
    version: 'v1'
  })
  const { page } = session
  const code = uniqueTag('msgtpl')
  const title = `${code}_标题`
  const updatedTitle = `${code}_已改`
  let created = false

  try {
    await session.goto()
    await session.captureKeyframe('01-initial-light-1440')
    await clickSearchAndReset(page, session, '__audit_g1_probe__')

    // 新增弹窗空提交校验
    await page.locator('button:visible:has-text("新增模板")').first().click()
    const dlg = activeDialog(page)
    await dlg.waitFor({ state: 'visible', timeout: 5_000 })
    await submitDialogPrimary(dlg)
    await page.waitForTimeout(350)
    const errCount = await dlg.locator('.el-form-item__error:visible').count()
    session.note(`新增空提交校验错误数=${errCount}`)
    await session.captureKeyframe('02-interaction')

    // 实增
    await fillByLabel(dlg, /编码/, code)
    await fillByLabel(dlg, /标题/, title)
    await fillByLabel(dlg, /内容/, '审核测试内容 ${name}', 'textarea')
    await submitDialogPrimary(dlg)
    await dlg.waitFor({ state: 'hidden', timeout: 8_000 })
    await waitNet(page, 450)
    created = true
    session.note(`实增站内信模板成功: ${code}`)

    // 检索 + 编辑
    await filterTableByKeyword(page, title)
    const row = page.locator('.el-table__body tbody tr').filter({ hasText: code }).first()
    await row.locator('button:has-text("编辑")').first().click()
    const editDlg = activeDialog(page)
    await editDlg.waitFor({ state: 'visible', timeout: 5_000 })
    await fillByLabel(editDlg, /标题/, updatedTitle)
    await submitDialogPrimary(editDlg)
    await editDlg.waitFor({ state: 'hidden', timeout: 8_000 })
    await waitNet(page, 450)
    session.note(`编辑站内信模板成功: ${updatedTitle}`)

    // 删除二次确认并清理
    await filterTableByKeyword(page, updatedTitle)
    const deleted = await deleteRowDirect(page, code)
    if (!deleted) session.recordError(`未能删除测试站内信模板 ${code}`)
    else {
      created = false
      session.note(`删除清理成功: ${code}`)
    }
    await resetTableFilter(page)

    await session.runStandardMultiStateAudit()
  } finally {
    if (created) {
      await closeActiveDialog(page)
      await filterTableByKeyword(page, code)
      await deleteRowDirect(page, code).catch(() => {})
      await resetTableFilter(page)
    }
    await session.finish()
  }
})

test('#35 system/mail-template 邮件模板 CRUD', async ({ browser }) => {
  const session = await createPageAuditSession(browser, auth, {
    id: 35,
    module: 'system-notify',
    slug: 'mail-template',
    route: '#/system/mail-template',
    version: 'v1'
  })
  const { page } = session
  const code = uniqueTag('mail')
  const name = `${code}_邮件`
  const updatedName = `${code}_邮件已改`
  let created = false

  try {
    await session.goto()
    await session.captureKeyframe('01-initial-light-1440')
    await clickSearchAndReset(page, session, '__audit_g1_probe__')

    await page.locator('button:visible:has-text("新增模板")').first().click()
    const dlg = activeDialog(page)
    await dlg.waitFor({ state: 'visible', timeout: 5_000 })
    await submitDialogPrimary(dlg)
    await page.waitForTimeout(350)
    const errCount = await dlg.locator('.el-form-item__error:visible').count()
    session.note(`新增空提交校验错误数=${errCount}`)
    await session.captureKeyframe('02-interaction')

    await fillByLabel(dlg, /编码/, code)
    await fillByLabel(dlg, /名称/, name)
    await fillByLabel(dlg, /主题/, `主题_${code}`)
    await fillByLabel(dlg, /正文|内容/, '测试邮件验证码 ${code}', 'textarea')
    await submitDialogPrimary(dlg)
    await dlg.waitFor({ state: 'hidden', timeout: 8_000 })
    await waitNet(page, 450)
    created = true
    session.note(`实增邮件模板成功: ${code}`)

    await filterTableByKeyword(page, name)
    const row = page.locator('.el-table__body tbody tr').filter({ hasText: code }).first()
    await row.locator('button:has-text("编辑")').first().click()
    const editDlg = activeDialog(page)
    await editDlg.waitFor({ state: 'visible', timeout: 5_000 })
    await fillByLabel(editDlg, /名称/, updatedName)
    await submitDialogPrimary(editDlg)
    await editDlg.waitFor({ state: 'hidden', timeout: 8_000 })
    await waitNet(page, 450)
    session.note(`编辑邮件模板成功: ${updatedName}`)

    await filterTableByKeyword(page, updatedName)
    const deleted = await deleteRowDirect(page, code)
    if (!deleted) session.recordError(`未能删除测试邮件模板 ${code}`)
    else {
      created = false
      session.note(`删除清理成功: ${code}`)
    }
    await resetTableFilter(page)

    await session.runStandardMultiStateAudit()
  } finally {
    if (created) {
      await closeActiveDialog(page)
      await filterTableByKeyword(page, code)
      await deleteRowDirect(page, code).catch(() => {})
      await resetTableFilter(page)
    }
    await session.finish()
  }
})

test('#36 system/notify-channel 通知渠道', async ({ browser }) => {
  const session = await createPageAuditSession(browser, auth, {
    id: 36,
    module: 'system-notify',
    slug: 'notify-channel',
    route: '#/system/notify-channel',
    version: 'v2'
  })
  const { page } = session
  let editedOriginalRemark: string | null = null
  let editedRowName = ''

  try {
    await session.goto()
    await session.captureKeyframe('01-initial-light-1440')
    await clickSearchAndReset(page, session, '__audit_g1_probe__')

    const initialRowCount = await page.locator('.el-table__body tbody tr').count()
    const delBtnCount = await page
      .locator('.el-table__body tbody tr button:has-text("删除")')
      .count()
    const addBtnVisible = await page
      .locator('button:visible:has-text("新增渠道")')
      .first()
      .isVisible()
      .catch(() => false)
    const delSelectedVisible = await page
      .locator('button:visible:has-text("删除所选")')
      .first()
      .isVisible()
      .catch(() => false)
    session.note(
      `当前渠道行数=${initialRowCount}, 可删行按钮数=${delBtnCount}, 新增渠道可见=${addBtnVisible}, 删除所选可见=${delSelectedVisible}`
    )
    if (initialRowCount >= 3 && delBtnCount === 0) {
      expect(addBtnVisible, '三大内置渠道齐全时应隐藏无解「新增渠道」').toBe(false)
      expect(delSelectedVisible, '无可删除行时应隐藏「删除所选」').toBe(false)
    }

    // 对现有内置渠道执行非破坏性「编辑弹窗校验 + 修改备注 -> 验证 -> 还原」闭环
    const firstRow = page.locator('.el-table__body tbody tr').first()
    if (await firstRow.isVisible().catch(() => false)) {
      editedRowName = (
        await firstRow
          .locator('td')
          .nth(2)
          .innerText()
          .catch(() => '')
      ).trim()
      await firstRow.locator('button:has-text("编辑")').first().click()
      const editDlg = activeDialog(page)
      await editDlg.waitFor({ state: 'visible', timeout: 5_000 })
      const nameInput = editDlg
        .locator('.el-form-item')
        .filter({ has: page.locator('.el-form-item__label', { hasText: /名称/ }) })
        .locator('input')
        .first()
      const originalName = await nameInput.inputValue().catch(() => editedRowName)
      await nameInput.fill('')
      await submitDialogPrimary(editDlg)
      await page.waitForTimeout(300)
      const editErrCount = await editDlg.locator('.el-form-item__error:visible').count()
      expect(editErrCount).toBeGreaterThanOrEqual(1)
      session.note(`编辑弹窗空名称校验红字数=${editErrCount}`)
      await session.captureKeyframe('02-interaction')
      await nameInput.fill(originalName)

      const remarkInput = editDlg
        .locator('.el-form-item')
        .filter({ has: page.locator('.el-form-item__label', { hasText: /备注/ }) })
        .locator('input')
        .first()
      editedOriginalRemark = await remarkInput.inputValue().catch(() => '')
      await remarkInput.fill('audit_g1_channel_probe')
      await submitDialogPrimary(editDlg)
      await editDlg.waitFor({ state: 'hidden', timeout: 8_000 })
      await waitNet(page, 400)
      session.note(`已编辑渠道「${editedRowName}」备注并保存`)

      // 立即还原备注
      const restoreRow = page
        .locator('.el-table__body tbody tr')
        .filter({ hasText: editedRowName })
        .first()
      await restoreRow.locator('button:has-text("编辑")').first().click()
      const restoreDlg = activeDialog(page)
      await restoreDlg.waitFor({ state: 'visible', timeout: 5_000 })
      const restoreRemarkInput = restoreDlg
        .locator('.el-form-item')
        .filter({ has: page.locator('.el-form-item__label', { hasText: /备注/ }) })
        .locator('input')
        .first()
      await restoreRemarkInput.fill(editedOriginalRemark)
      await submitDialogPrimary(restoreDlg)
      await restoreDlg.waitFor({ state: 'hidden', timeout: 8_000 })
      await waitNet(page, 350)
      editedOriginalRemark = null
      session.note(`已还原渠道「${editedRowName}」原始备注`)
    }

    await session.runStandardMultiStateAudit()
  } finally {
    if (editedOriginalRemark !== null && editedRowName) {
      await closeActiveDialog(page)
      const restoreRow = page
        .locator('.el-table__body tbody tr')
        .filter({ hasText: editedRowName })
        .first()
      if (await restoreRow.isVisible().catch(() => false)) {
        await restoreRow
          .locator('button:has-text("编辑")')
          .first()
          .click()
          .catch(() => {})
        const dlg = activeDialog(page)
        if (await dlg.isVisible({ timeout: 3_000 }).catch(() => false)) {
          await fillByLabel(dlg, /备注/, editedOriginalRemark).catch(() => {})
          await submitDialogPrimary(dlg).catch(() => {})
          await waitNet(page, 350)
        }
      }
    }
    await session.finish()
  }
})

test('#37 system/notify-template 通知模板 CRUD', async ({ browser }) => {
  const session = await createPageAuditSession(browser, auth, {
    id: 37,
    module: 'system-notify',
    slug: 'notify-template',
    route: '#/system/notify-template',
    version: 'v1'
  })
  const { page } = session
  const code = uniqueTag('ntpl')
  const name = `${code}_通知`
  const updatedName = `${code}_通知已改`
  let created = false

  try {
    await session.goto()
    await session.captureKeyframe('01-initial-light-1440')
    await clickSearchAndReset(page, session, '__audit_g1_probe__')

    await page.locator('button:visible:has-text("新增模板")').first().click()
    const dlg = activeDialog(page)
    await dlg.waitFor({ state: 'visible', timeout: 5_000 })
    await submitDialogPrimary(dlg)
    await page.waitForTimeout(350)
    const errCount = await dlg.locator('.el-form-item__error:visible').count()
    session.note(`新增空提交校验错误数=${errCount}`)
    await session.captureKeyframe('02-interaction')

    await fillByLabel(dlg, /编码/, code)
    await fillByLabel(dlg, /名称/, name)
    await fillByLabel(dlg, /主题/, `通知主题_${code}`)
    await fillByLabel(dlg, /正文|内容/, '测试通知内容 ${name}', 'textarea')
    await submitDialogPrimary(dlg)
    await dlg.waitFor({ state: 'hidden', timeout: 8_000 })
    await waitNet(page, 450)
    created = true
    session.note(`实增通知模板成功: ${code}`)

    await filterTableByKeyword(page, name)
    const row = page.locator('.el-table__body tbody tr').filter({ hasText: code }).first()
    await row.locator('button:has-text("编辑")').first().click()
    const editDlg = activeDialog(page)
    await editDlg.waitFor({ state: 'visible', timeout: 5_000 })
    await fillByLabel(editDlg, /名称/, updatedName)
    await submitDialogPrimary(editDlg)
    await editDlg.waitFor({ state: 'hidden', timeout: 8_000 })
    await waitNet(page, 450)
    session.note(`编辑通知模板成功: ${updatedName}`)

    await filterTableByKeyword(page, updatedName)
    const deleted = await deleteRowDirect(page, code)
    if (!deleted) session.recordError(`未能删除测试通知模板 ${code}`)
    else {
      created = false
      session.note(`删除清理成功: ${code}`)
    }
    await resetTableFilter(page)

    await session.runStandardMultiStateAudit()
  } finally {
    if (created) {
      await closeActiveDialog(page)
      await filterTableByKeyword(page, code)
      await deleteRowDirect(page, code).catch(() => {})
      await resetTableFilter(page)
    }
    await session.finish()
  }
})

test('#38 system/help-doc 帮助文档 CRUD', async ({ browser }) => {
  const session = await createPageAuditSession(browser, auth, {
    id: 38,
    module: 'system-notify',
    slug: 'help-doc',
    route: '#/system/help-doc',
    version: 'v2'
  })
  const { page } = session
  const tag = uniqueTag('hdoc')
  const catName = `${tag}_目录`
  const docTitle = `${tag}_文档`
  const updatedDocTitle = `${tag}_文档已改`
  let createdCat = false
  let createdDoc = false

  try {
    await session.goto()
    await session.captureKeyframe('01-initial-light-1440')

    const leftCol = page.locator('.help-row > .el-col').first()
    const rightCol = page.locator('.help-row > .el-col').last()

    // 若目录树为空，先建临时目录（结束后清理）
    const catCount = await leftCol.locator('.el-table__body tbody tr').count()
    session.note(`初始帮助目录数=${catCount}`)
    if (catCount === 0) {
      await leftCol.locator('button:visible:has-text("新增目录")').first().click()
      const catDlg = activeDialog(page)
      await catDlg.waitFor({ state: 'visible', timeout: 5_000 })
      await fillByLabel(catDlg, /目录名称|名称/, catName)
      await submitDialogPrimary(catDlg)
      await catDlg.waitFor({ state: 'hidden', timeout: 8_000 })
      await waitNet(page, 450)
      createdCat = true
      await leftCol.locator('.el-table__body tbody tr').filter({ hasText: catName }).first().click()
      await waitNet(page, 350)
    }

    // 右侧「删除所选」未勾选文档时必须禁用
    const batchDelBtn = rightCol.locator('button:visible:has-text("删除所选")').first()
    if (await batchDelBtn.isVisible().catch(() => false)) {
      const batchDelDisabled = await batchDelBtn.isDisabled().catch(() => false)
      expect(batchDelDisabled, '未勾选任何文档时「删除所选」必须禁用').toBe(true)
      session.note(`未勾选文档时「删除所选」disabled=${batchDelDisabled}`)
    }

    // 右侧文档查询与重置
    await clickSearchAndReset(page, session, '__audit_g1_probe__', rightCol)

    // 新增文档：空提交校验 + 富文本输入 + 实增
    await rightCol.locator('button:visible:has-text("新增文档")').first().click()
    const docDlg = activeDialog(page)
    await docDlg.waitFor({ state: 'visible', timeout: 5_000 })
    await submitDialogPrimary(docDlg)
    await page.waitForTimeout(350)
    const errCount = await docDlg.locator('.el-form-item__error:visible').count()
    session.note(`新增文档空提交校验红字数=${errCount}`)

    await fillByLabel(docDlg, /标题/, docTitle)
    const typedRich = await typeIntoWangEditor(docDlg, `帮助文档富文本测试内容 ${tag}`)
    session.note(`WangEditor 富文本输入=${typedRich}`)
    await session.captureKeyframe('02-interaction')

    await submitDialogPrimary(docDlg)
    await docDlg.waitFor({ state: 'hidden', timeout: 8_000 })
    await waitNet(page, 500)
    createdDoc = true
    session.note(`实增帮助文档成功: ${docTitle}`)

    // 检索 + 编辑
    await filterTableByKeyword(page, docTitle, rightCol)
    const docRow = rightCol
      .locator('.el-table__body tbody tr')
      .filter({ hasText: docTitle })
      .first()
    await docRow.locator('button:has-text("编辑")').first().click()
    const editDlg = activeDialog(page)
    await editDlg.waitFor({ state: 'visible', timeout: 6_000 })
    await fillByLabel(editDlg, /标题/, updatedDocTitle)
    await submitDialogPrimary(editDlg)
    await editDlg.waitFor({ state: 'hidden', timeout: 8_000 })
    await waitNet(page, 500)
    session.note(`编辑帮助文档成功: ${updatedDocTitle}`)

    // 删除文档二次确认并清理（经 ArtButtonMore 更多菜单）
    await filterTableByKeyword(page, updatedDocTitle, rightCol)
    const deletedDoc = await deleteRowViaMoreMenu(page, updatedDocTitle, rightCol)
    if (!deletedDoc) session.recordError(`未能删除测试帮助文档 ${updatedDocTitle}`)
    else {
      createdDoc = false
      session.note(`经更多菜单删除帮助文档清理成功: ${updatedDocTitle}`)
    }
    await resetTableFilter(page, rightCol)

    if (createdCat) {
      const deletedCat = await deleteRowViaMoreMenu(page, catName, leftCol)
      if (deletedCat) createdCat = false
    }

    await session.runStandardMultiStateAudit()
  } finally {
    await closeActiveDialog(page)
    const leftCol = page.locator('.help-row > .el-col').first()
    const rightCol = page.locator('.help-row > .el-col').last()
    if (createdDoc) {
      await filterTableByKeyword(page, tag, rightCol)
      await deleteRowViaMoreMenu(page, tag, rightCol).catch(() => {})
      await resetTableFilter(page, rightCol)
    }
    if (createdCat) {
      await deleteRowViaMoreMenu(page, catName, leftCol).catch(() => {})
    }
    await session.finish()
  }
})

test('#39 system/changelog 更新日志 CRUD', async ({ browser }) => {
  const session = await createPageAuditSession(browser, auth, {
    id: 39,
    module: 'system-notify',
    slug: 'changelog',
    route: '#/system/changelog',
    version: 'v1'
  })
  const { page } = session
  const tag = uniqueTag('cl')
  const title = `${tag}_更新记录`
  const updatedTitle = `${tag}_更新记录已改`
  let created = false

  try {
    await session.goto()
    await session.captureKeyframe('01-initial-light-1440')
    await clickSearchAndReset(page, session, '__audit_g1_probe__')

    await page.locator('button:visible:has-text("新增记录")').first().click()
    const dlg = activeDialog(page)
    await dlg.waitFor({ state: 'visible', timeout: 5_000 })
    await submitDialogPrimary(dlg)
    await page.waitForTimeout(350)
    const errCount = await dlg.locator('.el-form-item__error:visible').count()
    session.note(`新增更新记录空提交校验红字数=${errCount}`)
    await session.captureKeyframe('02-interaction')

    await fillByLabel(dlg, /版本号|版本/, 'v9.9.99')
    await fillByLabel(dlg, /标题/, title)
    await typeIntoWangEditor(dlg, `版本更新测试说明 ${tag}`)
    await submitDialogPrimary(dlg)
    await dlg.waitFor({ state: 'hidden', timeout: 8_000 })
    await waitNet(page, 450)
    created = true
    session.note(`实增更新记录成功: ${title}`)

    await filterTableByKeyword(page, title)
    const row = page.locator('.el-table__body tbody tr').filter({ hasText: title }).first()
    await row.locator('button:has-text("编辑")').first().click()
    const editDlg = activeDialog(page)
    await editDlg.waitFor({ state: 'visible', timeout: 5_000 })
    await fillByLabel(editDlg, /标题/, updatedTitle)
    await submitDialogPrimary(editDlg)
    await editDlg.waitFor({ state: 'hidden', timeout: 8_000 })
    await waitNet(page, 450)
    session.note(`编辑更新记录成功: ${updatedTitle}`)

    await filterTableByKeyword(page, updatedTitle)
    const deleted = await deleteRowDirect(page, updatedTitle)
    if (!deleted) session.recordError(`未能删除测试更新记录 ${updatedTitle}`)
    else {
      created = false
      session.note(`删除清理成功: ${updatedTitle}`)
    }
    await resetTableFilter(page)

    await session.runStandardMultiStateAudit()
  } finally {
    if (created) {
      await closeActiveDialog(page)
      await filterTableByKeyword(page, tag)
      await deleteRowDirect(page, tag).catch(() => {})
      await resetTableFilter(page)
    }
    await session.finish()
  }
})

test('#40 system/feedback 意见反馈', async ({ browser }) => {
  const session = await createPageAuditSession(browser, auth, {
    id: 40,
    module: 'system-notify',
    slug: 'feedback',
    route: '#/system/feedback',
    version: 'v2'
  })
  const { page } = session

  try {
    await session.goto()
    await session.captureKeyframe('01-initial-light-1440')

    // 状态下拉筛选
    const statusSelect = page.locator('.fb-filters .el-select').first()
    if (await statusSelect.isVisible().catch(() => false)) {
      await statusSelect.click()
      await page.waitForTimeout(200)
      const opt = page
        .locator('.el-select-dropdown:visible .el-select-dropdown__item')
        .filter({ hasText: '待处理' })
        .first()
      if (await opt.isVisible().catch(() => false)) {
        await opt.click()
        await waitNet(page, 350)
        session.note('已筛选「待处理」状态')
      }
    }
    await session.captureKeyframe('02-interaction')
    await clickSearchAndReset(page, session, '__audit_g1_probe__')

    const rowCount = await page.locator('.el-table__body tbody tr').count()
    session.note(`反馈列表行数=${rowCount}（本页无详情/回复弹窗，仅行内状态切换与附件预览）`)

    await session.runStandardMultiStateAudit()
  } finally {
    await session.finish()
  }
})

// ============================================================================
// Module 2: system-ops (10 pages: #41-#50)
// ============================================================================

test('#41 system/attach 附件管理', async ({ browser }) => {
  const session = await createPageAuditSession(browser, auth, {
    id: 41,
    module: 'system-ops',
    slug: 'attach',
    route: '#/system/attach',
    version: 'v2'
  })
  const { page } = session

  try {
    await session.goto()
    await session.captureKeyframe('01-initial-light-1440')

    const initialRows = await page.locator('.el-table__body tbody tr').count()
    session.note(`初始附件行数=${initialRows}`)

    // 查询与重置
    const filenameInput = page.locator('.art-search-bar input:visible').first()
    if (await filenameInput.isVisible().catch(() => false)) {
      await filenameInput.fill('__audit_g1_probe__')
      const searchBtn = page
        .locator(
          '.art-search-bar button:visible:has-text("搜索"), .art-search-bar button:visible:has-text("查询")'
        )
        .first()
      if (await searchBtn.isVisible().catch(() => false)) {
        await searchBtn.click()
        await waitNet(page, 400)
        await session.captureKeyframe('02-interaction')
        session.note('已执行文件名模糊搜索')
      }
      const resetBtn = page.locator('.art-search-bar button:visible:has-text("重置")').first()
      if (await resetBtn.isVisible().catch(() => false)) {
        await resetBtn.click()
        await waitNet(page, 400)
        session.note('已重置查询条件')
      }
    }

    // 检查「上传」入口（直调隐藏 input[type=file]，无独立上传弹窗）
    const uploadBtn = page.locator('button:visible:has-text("上传")').first()
    if (await uploadBtn.isVisible().catch(() => false)) {
      const chooserPromise = page.waitForEvent('filechooser', { timeout: 3_000 }).catch(() => null)
      await uploadBtn.click()
      const chooser = await chooserPromise
      session.note(
        `点击上传按钮触发原生 filechooser=${Boolean(chooser)}（页面设计为直选文件无上传弹窗）`
      )
    }

    await session.runStandardMultiStateAudit()
  } finally {
    await session.finish()
  }
})

test('#42 system/oss 对象存储配置 CRUD', async ({ browser }) => {
  const session = await createPageAuditSession(browser, auth, {
    id: 42,
    module: 'system-ops',
    slug: 'oss',
    route: '#/system/oss',
    version: 'v1'
  })
  const { page } = session
  const code = uniqueTag('oss')
  const name = `${code}_存储`
  const updatedName = `${code}_存储已改`
  let created = false

  try {
    await session.goto()
    await session.captureKeyframe('01-initial-light-1440')
    await clickSearchAndReset(page, session, '__audit_g1_probe__')

    await page
      .locator('button:visible:has-text("新增"), button:visible:has-text("新建")')
      .first()
      .click()
    const dlg = activeDialog(page)
    await dlg.waitFor({ state: 'visible', timeout: 5_000 })
    await submitDialogPrimary(dlg)
    await page.waitForTimeout(350)
    const errCount = await dlg.locator('.el-form-item__error:visible').count()
    session.note(`新增存储空提交校验红字数=${errCount}`)
    await session.captureKeyframe('02-interaction')

    await fillByLabel(dlg, /名称/, name)
    await fillByLabel(dlg, /存储标识|标识/, code)
    await fillByLabel(dlg, /存储路径|路径/, `/tmp/${code}`)
    await submitDialogPrimary(dlg)
    await dlg.waitFor({ state: 'hidden', timeout: 8_000 })
    await waitNet(page, 450)
    created = true
    session.note(`实增对象存储成功: ${code}`)

    await filterTableByKeyword(page, name)
    const row = page.locator('.el-table__body tbody tr').filter({ hasText: code }).first()
    await row.locator('button:has-text("编辑")').first().click()
    const editDlg = activeDialog(page)
    await editDlg.waitFor({ state: 'visible', timeout: 5_000 })
    await fillByLabel(editDlg, /名称/, updatedName)
    await submitDialogPrimary(editDlg)
    await editDlg.waitFor({ state: 'hidden', timeout: 8_000 })
    await waitNet(page, 450)
    session.note(`编辑对象存储成功: ${updatedName}`)

    await filterTableByKeyword(page, updatedName)
    const deleted = await deleteRowViaMoreMenu(page, code)
    if (!deleted) session.recordError(`未能删除测试对象存储 ${code}`)
    else {
      created = false
      session.note(`经更多菜单删除清理成功: ${code}`)
    }
    await resetTableFilter(page)

    await session.runStandardMultiStateAudit()
  } finally {
    if (created) {
      await closeActiveDialog(page)
      await filterTableByKeyword(page, code)
      await deleteRowViaMoreMenu(page, code).catch(() => {})
      await resetTableFilter(page)
    }
    await session.finish()
  }
})

test('#43 system/sms 短信配置 CRUD', async ({ browser }) => {
  const session = await createPageAuditSession(browser, auth, {
    id: 43,
    module: 'system-ops',
    slug: 'sms',
    route: '#/system/sms',
    version: 'v2'
  })
  const { page } = session
  const code = uniqueTag('sms')
  const name = `${code}_短信`
  const updatedName = `${code}_短信已改`
  let created = false

  try {
    await session.goto()
    await session.captureKeyframe('01-initial-light-1440')
    await clickSearchAndReset(page, session, '__audit_g1_probe__')

    await page
      .locator('button:visible:has-text("新增"), button:visible:has-text("新建")')
      .first()
      .click()
    const dlg = activeDialog(page)
    await dlg.waitFor({ state: 'visible', timeout: 5_000 })
    await submitDialogPrimary(dlg)
    await page.waitForTimeout(350)
    const errCount = await dlg.locator('.el-form-item__error:visible').count()
    session.note(`新增短信配置空提交校验红字数=${errCount}`)
    expect(errCount, '新增短信空提交须至少校验 5 个必填项').toBeGreaterThanOrEqual(5)
    await session.captureKeyframe('02-interaction')

    await fillByLabel(dlg, /名称/, name)
    await fillByLabel(dlg, /配置标识|标识/, code)
    await fillByLabel(dlg, /签名/, 'MugsunAudit')
    await fillByLabel(dlg, /AccessKey/i, 'audit_g1_ak_test')
    await fillByLabel(dlg, /SecretKey/i, 'audit_g1_sk_test')
    await fillByLabel(dlg, /模板/, 'SMS_AUDIT_G1')
    await submitDialogPrimary(dlg)
    await dlg.waitFor({ state: 'hidden', timeout: 8_000 })
    await waitNet(page, 450)
    created = true
    session.note(`实增短信配置成功: ${code}`)

    await filterTableByKeyword(page, name)
    const row = page.locator('.el-table__body tbody tr').filter({ hasText: code }).first()
    await row.locator('button:has-text("编辑")').first().click()
    const editDlg = activeDialog(page)
    await editDlg.waitFor({ state: 'visible', timeout: 5_000 })
    await fillByLabel(editDlg, /名称/, updatedName)
    await submitDialogPrimary(editDlg)
    await editDlg.waitFor({ state: 'hidden', timeout: 8_000 })
    await waitNet(page, 450)
    session.note(`编辑短信配置成功: ${updatedName}`)

    await filterTableByKeyword(page, updatedName)
    const deleted = await deleteRowViaMoreMenu(page, code)
    if (!deleted) session.recordError(`未能删除测试短信配置 ${code}`)
    else {
      created = false
      session.note(`经更多菜单删除清理成功: ${code}`)
    }
    await resetTableFilter(page)

    await session.runStandardMultiStateAudit()
  } finally {
    if (created) {
      await closeActiveDialog(page)
      await filterTableByKeyword(page, code)
      await deleteRowViaMoreMenu(page, code).catch(() => {})
      await resetTableFilter(page)
    }
    await session.finish()
  }
})

test('#44 system/cache 缓存管理', async ({ browser }) => {
  const session = await createPageAuditSession(browser, auth, {
    id: 44,
    module: 'system-ops',
    slug: 'cache',
    route: '#/system/cache',
    version: 'v1'
  })
  const { page } = session

  try {
    await session.goto()
    await session.captureKeyframe('01-initial-light-1440')

    const leftPanel = page.locator('.cache-panel').first()
    const rightPanel = page.locator('.cache-panel').last()

    // 刷新缓存分组
    const refreshBtn = leftPanel.locator('button:visible:has-text("刷新")').first()
    if (await refreshBtn.isVisible().catch(() => false)) {
      await refreshBtn.click()
      await waitNet(page, 400)
      session.note('已触发缓存分组刷新')
    }

    const groupRows = leftPanel.locator('.el-table__body tbody tr')
    const groupCount = await groupRows.count()
    session.note(`缓存分组数=${groupCount}`)

    // 切换缓存分类并查看键值详情
    let openedDetail = false
    for (let i = 0; i < Math.min(groupCount, 3); i++) {
      await groupRows.nth(i).click()
      await waitNet(page, 400)
      const keyRows = rightPanel.locator('.el-table__body tbody tr')
      const keyCount = await keyRows.count()
      if (i === 1) session.note(`切换至第2分组，键数=${keyCount}`)
      if (keyCount > 0 && !openedDetail) {
        const viewBtn = keyRows.first().locator('button:has-text("查看")').first()
        if (await viewBtn.isVisible().catch(() => false)) {
          await viewBtn.click()
          const dlg = activeDialog(page)
          if (await waitVisible(dlg, 5_000)) {
            await page.waitForTimeout(450)
            await session.captureKeyframe('02-interaction')
            openedDetail = true
            session.note('已打开缓存键值与 TTL 详情弹窗')
            await closeActiveDialog(page)
          }
        }
      }
      if (openedDetail && i >= 1) break
    }
    if (!openedDetail) {
      await session.captureKeyframe('02-interaction')
    }

    await session.runStandardMultiStateAudit()
  } finally {
    await session.finish()
  }
})

test('#45 system/monitor 服务监控', async ({ browser }) => {
  const session = await createPageAuditSession(browser, auth, {
    id: 45,
    module: 'system-ops',
    slug: 'monitor',
    route: '#/system/monitor',
    version: 'v1'
  })
  const { page } = session

  try {
    await session.goto()
    await session.captureKeyframe('01-initial-light-1440')

    const metricInfo = await page.evaluate(() => {
      const cards = Array.from(document.querySelectorAll('.monitor-card'))
      const values = cards.map((c) => {
        const val = c.querySelector('.monitor-card-value') as HTMLElement | null
        const style = val ? getComputedStyle(val) : null
        return {
          title: (c.querySelector('.monitor-card-title')?.textContent || '').trim(),
          text: (val?.textContent || '').trim(),
          tabular: style?.fontVariantNumeric || ''
        }
      })
      return { count: cards.length, values }
    })
    session.note(
      `监控指标卡数=${metricInfo.count}, tabular=${metricInfo.values.map((v) => `${v.title}:${v.text}(${v.tabular})`).join(', ')}`
    )

    // 刷新监控数据
    const refreshBtn = page.locator('button:visible:has-text("刷新")').first()
    if (await refreshBtn.isVisible().catch(() => false)) {
      await refreshBtn.click()
      await waitNet(page, 450)
      session.note('已刷新服务监控指标')
    }

    // 打开数据库文档弹窗检查交互与关闭
    const dbDocBtn = page.locator('button:visible:has-text("数据库文档")').first()
    if (await dbDocBtn.isVisible().catch(() => false)) {
      await dbDocBtn.click()
      const dlg = activeDialog(page)
      if (await waitVisible(dlg, 8_000)) {
        await page.waitForTimeout(450)
        await session.captureKeyframe('02-interaction')
        session.note('已打开在线数据库文档弹窗')
        await closeActiveDialog(page)
      }
    } else {
      await session.captureKeyframe('02-interaction')
    }

    await session.runStandardMultiStateAudit()
  } finally {
    await session.finish()
  }
})

test('#46 system/online 在线会话', async ({ browser }) => {
  const session = await createPageAuditSession(browser, auth, {
    id: 46,
    module: 'system-ops',
    slug: 'online',
    route: '#/system/online',
    version: 'v2'
  })
  const { page } = session

  try {
    await session.goto()
    await session.captureKeyframe('01-initial-light-1440')

    const rows = page.locator('.el-table__body tbody tr')
    const rowCount = await rows.count()
    const kickoutBtnCount = await rows.locator('button:has-text("强制下线")').count()
    const hasSearchInput = (await page.locator('.online-toolbar input:visible').count()) > 0
    session.note(
      `在线会话行数=${rowCount}, 强制下线按钮数=${kickoutBtnCount}(未点击避免自踢), 搜索栏存在=${hasSearchInput}`
    )

    // 触发刷新
    const refreshBtn = page.locator('button:visible:has-text("刷新")').first()
    if (await refreshBtn.isVisible().catch(() => false)) {
      await refreshBtn.click()
      await waitNet(page, 400)
      session.note('已触发在线会话刷新')
    }
    await session.captureKeyframe('02-interaction')

    await session.runStandardMultiStateAudit()
  } finally {
    await session.finish()
  }
})

test('#47 system/client 客户端管理 CRUD', async ({ browser }) => {
  const session = await createPageAuditSession(browser, auth, {
    id: 47,
    module: 'system-ops',
    slug: 'client',
    route: '#/system/client',
    version: 'v2'
  })
  const { page } = session
  const clientId = uniqueTag('cli')
  const clientName = `${clientId}_端`
  const updatedName = `${clientId}_端已改`
  let created = false

  try {
    await session.goto()
    await session.captureKeyframe('01-initial-light-1440')
    await clickSearchAndReset(page, session, '__audit_g1_probe__')

    await page.locator('button:visible:has-text("新增客户端")').first().click()
    const dlg = activeDialog(page)
    await dlg.waitFor({ state: 'visible', timeout: 5_000 })
    await submitDialogPrimary(dlg)
    await page.waitForTimeout(350)
    const errCount = await dlg.locator('.el-form-item__error:visible').count()
    session.note(`新增客户端空提交校验红字数=${errCount}`)
    await session.captureKeyframe('02-interaction')

    await fillByLabel(dlg, /客户端码|标识|ClientId/i, clientId)
    await fillByLabel(dlg, /名称/, clientName)
    await submitDialogPrimary(dlg)
    await dlg.waitFor({ state: 'hidden', timeout: 8_000 })
    await waitNet(page, 450)
    created = true
    session.note(`实增客户端成功: ${clientId}`)

    await filterTableByKeyword(page, clientId)
    const row = page.locator('.el-table__body tbody tr').filter({ hasText: clientId }).first()
    await row.locator('button:has-text("编辑")').first().click()
    const editDlg = activeDialog(page)
    await editDlg.waitFor({ state: 'visible', timeout: 5_000 })
    await fillByLabel(editDlg, /名称/, updatedName)
    await submitDialogPrimary(editDlg)
    await editDlg.waitFor({ state: 'hidden', timeout: 8_000 })
    await waitNet(page, 450)
    session.note(`编辑客户端成功: ${updatedName}`)

    await filterTableByKeyword(page, clientId)
    const deleted = await deleteRowViaMoreMenu(page, clientId)
    if (!deleted) session.recordError(`未能删除测试客户端 ${clientId}`)
    else {
      created = false
      session.note(`经更多菜单删除清理成功: ${clientId}`)
    }
    await resetTableFilter(page)

    await session.runStandardMultiStateAudit()
  } finally {
    if (created) {
      await closeActiveDialog(page)
      await filterTableByKeyword(page, clientId)
      await deleteRowViaMoreMenu(page, clientId).catch(() => {})
      await resetTableFilter(page)
    }
    await session.finish()
  }
})

test('#48 system/job 定时任务与 PowerJob 联动', async ({ browser }) => {
  const session = await createPageAuditSession(browser, auth, {
    id: 48,
    module: 'system-ops',
    slug: 'job',
    route: '#/system/job',
    version: 'v2'
  })
  const { page } = session

  try {
    await session.goto()
    await session.captureKeyframe('01-initial-light-1440')

    const alerts = await page.locator('.job-default-hint').allTextContents()
    const rowCount = await page.locator('.el-table__body tbody tr').count()
    session.note(
      `PowerJob 联动现状: 任务行数=${rowCount}, 提示横幅=${alerts.map((s) => s.trim()).join(' | ') || '无'}`
    )

    await clickSearchAndReset(page, session, '__audit_g1_probe__')

    // 新增任务弹窗空提交校验 & 处理器下拉检查
    await page.locator('button:visible:has-text("新建任务")').first().click()
    const dlg = activeDialog(page)
    await dlg.waitFor({ state: 'visible', timeout: 5_000 })
    await submitDialogPrimary(dlg)
    await page.waitForTimeout(350)
    const errCount = await dlg.locator('.el-form-item__error:visible').count()
    session.note(`新建任务空提交校验红字数=${errCount}`)
    await session.captureKeyframe('02-interaction')
    await closeActiveDialog(page)

    await session.runStandardMultiStateAudit()
  } finally {
    await session.finish()
  }
})

test('#49 system/job-server 任务服务 CRUD', async ({ browser }) => {
  const session = await createPageAuditSession(browser, auth, {
    id: 49,
    module: 'system-ops',
    slug: 'job-server',
    route: '#/system/job-server',
    version: 'v2'
  })
  const { page } = session
  const tag = uniqueTag('js')
  const serverName = `${tag}_服务`
  const updatedName = `${tag}_服务已改`
  let created = false

  try {
    await session.goto()
    await session.captureKeyframe('01-initial-light-1440')
    await clickSearchAndReset(page, session, '__audit_g1_probe__')

    await page.locator('button:visible:has-text("登记服务")').first().click()
    const dlg = activeDialog(page)
    await dlg.waitFor({ state: 'visible', timeout: 5_000 })
    await submitDialogPrimary(dlg)
    await page.waitForTimeout(350)
    const errTexts = (await dlg.locator('.el-form-item__error:visible').allTextContents()).map(
      (s) => s.trim()
    )
    expect(errTexts.length).toBeGreaterThanOrEqual(4)
    for (const msg of errTexts) {
      expect(msg, `校验提示不应为裸字段名: ${msg}`).toMatch(/请输入|Please enter/i)
    }
    session.note(`登记任务服务空提交校验红字数=${errTexts.length}: ${errTexts.join(' | ')}`)
    await session.captureKeyframe('02-interaction')

    await fillByLabel(dlg, /名称|服务名/, serverName)
    await fillByLabel(dlg, /地址|URL/i, 'http://localhost:17700')
    await fillByLabel(dlg, /应用/, tag)
    await fillByLabel(dlg, /口令|密码/, 'AuditG1Pass123')
    await submitDialogPrimary(dlg)
    await dlg.waitFor({ state: 'hidden', timeout: 10_000 })
    await waitNet(page, 450)
    created = true
    session.note(`实增任务服务成功: ${serverName}`)

    await filterTableByKeyword(page, serverName)
    const row = page.locator('.el-table__body tbody tr').filter({ hasText: serverName }).first()
    await row.locator('button:has-text("编辑")').first().click()
    const editDlg = activeDialog(page)
    await editDlg.waitFor({ state: 'visible', timeout: 5_000 })
    await fillByLabel(editDlg, /名称|服务名/, updatedName)
    await submitDialogPrimary(editDlg)
    await editDlg.waitFor({ state: 'hidden', timeout: 10_000 })
    await waitNet(page, 450)
    session.note(`编辑任务服务成功: ${updatedName}`)

    await filterTableByKeyword(page, updatedName)
    const deleted = await deleteRowViaMoreMenu(page, updatedName)
    if (!deleted) session.recordError(`未能删除测试任务服务 ${updatedName}`)
    else {
      created = false
      session.note(`经更多菜单删除清理成功: ${updatedName}`)
    }
    await resetTableFilter(page)

    await session.runStandardMultiStateAudit()
  } finally {
    if (created) {
      await closeActiveDialog(page)
      await filterTableByKeyword(page, tag)
      await deleteRowViaMoreMenu(page, tag).catch(() => {})
      await resetTableFilter(page)
    }
    await session.finish()
  }
})

test('#50 system/report 报表管理 CRUD', async ({ browser }) => {
  const session = await createPageAuditSession(browser, auth, {
    id: 50,
    module: 'system-ops',
    slug: 'report',
    route: '#/system/report',
    version: 'v1'
  })
  const { page } = session
  const tag = uniqueTag('rpt')
  const reportName = `${tag}_报表`
  const updatedName = `${tag}_报表已改`
  let created = false

  try {
    await session.goto()
    await session.captureKeyframe('01-initial-light-1440')
    await clickSearchAndReset(page, session, '__audit_g1_probe__')

    await page.locator('button:visible:has-text("新建报表")').first().click()
    const dlg = activeDialog(page)
    await dlg.waitFor({ state: 'visible', timeout: 5_000 })
    await submitDialogPrimary(dlg)
    await page.waitForTimeout(350)
    const errCount = await dlg.locator('.el-form-item__error:visible').count()
    session.note(`新建报表空提交校验红字数=${errCount}`)
    await session.captureKeyframe('02-interaction')

    await fillByLabel(dlg, /名称/, reportName)
    await fillByLabel(dlg, /备注/, 'audit_g1 报表测试', 'textarea')
    await submitDialogPrimary(dlg)
    await dlg.waitFor({ state: 'hidden', timeout: 8_000 })
    await waitNet(page, 450)
    created = true
    session.note(`实增报表成功: ${reportName}`)

    // 预览图表 + 编辑 + 删除清理
    await filterTableByKeyword(page, reportName)
    const row = page.locator('.el-table__body tbody tr').filter({ hasText: reportName }).first()
    const previewBtn = row.locator('button:has-text("预览")').first()
    if (await previewBtn.isVisible().catch(() => false)) {
      await previewBtn.click()
      const previewDlg = activeDialog(page)
      if (await waitVisible(previewDlg, 5_000)) {
        await waitNet(page, 600)
        const canvasCount = await previewDlg.locator('canvas').count()
        session.note(`报表预览 ECharts canvas 数=${canvasCount}`)
        await closeActiveDialog(page)
      }
    }

    await row.locator('button:has-text("编辑")').first().click()
    const editDlg = activeDialog(page)
    await editDlg.waitFor({ state: 'visible', timeout: 5_000 })
    await fillByLabel(editDlg, /名称/, updatedName)
    await submitDialogPrimary(editDlg)
    await editDlg.waitFor({ state: 'hidden', timeout: 8_000 })
    await waitNet(page, 450)
    session.note(`编辑报表成功: ${updatedName}`)

    await filterTableByKeyword(page, updatedName)
    const deleted = await deleteRowDirect(page, updatedName)
    if (!deleted) session.recordError(`未能删除测试报表 ${updatedName}`)
    else {
      created = false
      session.note(`删除清理成功: ${updatedName}`)
    }
    await resetTableFilter(page)

    await session.runStandardMultiStateAudit()
  } finally {
    if (created) {
      await closeActiveDialog(page)
      await filterTableByKeyword(page, tag)
      await deleteRowDirect(page, tag).catch(() => {})
      await resetTableFilter(page)
    }
    await session.finish()
  }
})

// ============================================================================
// Module 3: system-logs (6 pages: #51-#56)
// ============================================================================

test('#51 system/login-log 登录日志', async ({ browser }) => {
  const session = await createPageAuditSession(browser, auth, {
    id: 51,
    module: 'system-logs',
    slug: 'login-log',
    route: '#/system/login-log',
    version: 'v2'
  })
  const { page } = session

  try {
    await session.goto()
    await session.captureKeyframe('01-initial-light-1440')

    const hasDatePicker = (await page.locator('.art-search-bar .el-date-editor').count()) > 0
    session.note(`查询栏日期范围选择器存在=${hasDatePicker}`)
    await clickSearchAndReset(page, session, 'admin')

    // 打开首行详情弹窗
    const detailBtn = page.locator('.el-table__body tbody tr button:has-text("详情")').first()
    if (await detailBtn.isVisible().catch(() => false)) {
      await detailBtn.click()
      const dlg = activeDialog(page)
      if (await waitVisible(dlg, 5_000)) {
        await page.waitForTimeout(300)
        await session.captureKeyframe('02-interaction')
        session.note('已打开登录日志详情弹窗')
        await closeActiveDialog(page)
      }
    } else {
      await session.captureKeyframe('02-interaction')
    }

    // 分页检查
    const page2 = page.locator('.el-pagination .el-pager li.number', { hasText: /^2$/ }).first()
    if (await page2.isVisible().catch(() => false)) {
      await page2.click()
      await waitNet(page, 400)
      session.note('分页跳转第 2 页成功')
      const page1 = page.locator('.el-pagination .el-pager li.number', { hasText: /^1$/ }).first()
      await page1.click().catch(() => {})
      await waitNet(page, 350)
    }

    await session.runStandardMultiStateAudit()
  } finally {
    await session.finish()
  }
})

test('#52 system/log 操作日志', async ({ browser }) => {
  const session = await createPageAuditSession(browser, auth, {
    id: 52,
    module: 'system-logs',
    slug: 'log',
    route: '#/system/log',
    version: 'v2'
  })
  const { page } = session

  try {
    await session.goto()
    await session.captureKeyframe('01-initial-light-1440')

    await clickSearchAndReset(page, session, '保存')

    // 打开首行操作日志详情弹窗
    const viewBtn = page
      .locator('.el-table__body tbody tr button.art-table-action[aria-label="详情"]')
      .first()
    if (await viewBtn.isVisible().catch(() => false)) {
      await viewBtn.click()
      const dlg = activeDialog(page)
      if (await waitVisible(dlg, 5_000)) {
        await page.waitForTimeout(300)
        await session.captureKeyframe('02-interaction')
        session.note('已打开操作日志详情弹窗')
        await closeActiveDialog(page)
      }
    } else {
      await session.captureKeyframe('02-interaction')
    }

    const page2 = page.locator('.el-pagination .el-pager li.number', { hasText: /^2$/ }).first()
    if (await page2.isVisible().catch(() => false)) {
      await page2.click()
      await waitNet(page, 400)
      session.note('操作日志分页跳转第 2 页成功')
      const page1 = page.locator('.el-pagination .el-pager li.number', { hasText: /^1$/ }).first()
      await page1.click().catch(() => {})
      await waitNet(page, 350)
    }

    await session.runStandardMultiStateAudit()
  } finally {
    await session.finish()
  }
})

test('#53 system/api-log 访问日志', async ({ browser }) => {
  const session = await createPageAuditSession(browser, auth, {
    id: 53,
    module: 'system-logs',
    slug: 'api-log',
    route: '#/system/api-log',
    version: 'v2'
  })
  const { page } = session

  try {
    await session.goto()
    await session.captureKeyframe('01-initial-light-1440')

    // 切换仅慢接口 → 全部
    const slowBtn = page.locator('.el-radio-button:visible', { hasText: '仅慢接口' }).first()
    const allBtn = page.locator('.el-radio-button:visible', { hasText: '全部' }).first()
    if (await slowBtn.isVisible().catch(() => false)) {
      await slowBtn.click()
      await waitNet(page, 350)
      await allBtn.click()
      await waitNet(page, 350)
      session.note('已切换「仅慢接口」与「全部」筛选')
    }

    // URI 查询并清空恢复
    const uriInput = page.locator('.api-log-filter input:visible').first()
    if (await uriInput.isVisible().catch(() => false)) {
      await uriInput.fill('/api/system')
      await page
        .locator('button:visible:has-text("查询"), button:visible:has-text("搜索")')
        .first()
        .click()
      await waitNet(page, 400)
      await uriInput.fill('')
      await page
        .locator('button:visible:has-text("查询"), button:visible:has-text("搜索")')
        .first()
        .click()
      await waitNet(page, 400)
      session.note('已执行 URI 筛选与清空（注：顶栏无独立方法筛选器及重置按钮）')
    }

    // 查看首行详情弹窗
    const viewBtn = page
      .locator('.el-table__body tbody tr button.art-table-action[aria-label="详情"]')
      .first()
    if (await viewBtn.isVisible().catch(() => false)) {
      await viewBtn.click()
      const dlg = activeDialog(page)
      if (await waitVisible(dlg, 5_000)) {
        await page.waitForTimeout(300)
        await session.captureKeyframe('02-interaction')
        session.note('已打开访问日志详情弹窗')
        await closeActiveDialog(page)
      }
    } else {
      await session.captureKeyframe('02-interaction')
    }

    const page2 = page.locator('.el-pagination .el-pager li.number', { hasText: /^2$/ }).first()
    if (await page2.isVisible().catch(() => false)) {
      await page2.click()
      await waitNet(page, 400)
      session.note('访问日志分页跳转第 2 页成功')
      const page1 = page.locator('.el-pagination .el-pager li.number', { hasText: /^1$/ }).first()
      await page1.click().catch(() => {})
      await waitNet(page, 350)
    }

    await session.runStandardMultiStateAudit()
  } finally {
    await session.finish()
  }
})

test('#54 system/error-log 错误日志', async ({ browser }) => {
  const session = await createPageAuditSession(browser, auth, {
    id: 54,
    module: 'system-logs',
    slug: 'error-log',
    route: '#/system/error-log',
    version: 'v2'
  })
  const { page } = session

  try {
    await session.goto()
    await session.captureKeyframe('01-initial-light-1440')

    // 状态单选切换
    const pendingBtn = page.locator('.el-radio-button:visible', { hasText: '待处理' }).first()
    const allBtn = page.locator('.el-radio-button:visible', { hasText: '全部' }).first()
    if (await pendingBtn.isVisible().catch(() => false)) {
      await pendingBtn.click()
      await waitNet(page, 350)
      await allBtn.click()
      await waitNet(page, 350)
      session.note('已切换错误日志状态筛选（待处理/全部）')
    }

    // 查看详情堆栈及暗黑对比度检测
    const viewBtn = page
      .locator('.el-table__body tbody tr button.art-table-action[aria-label="详情"]')
      .first()
    if (await viewBtn.isVisible().catch(() => false)) {
      await viewBtn.click()
      const dlg = activeDialog(page)
      if (await waitVisible(dlg, 5_000)) {
        await session.setTheme('dark')
        await page.waitForTimeout(350)
        const stackStyle = await page.evaluate(() => {
          const pre = document.querySelector('.error-log-stack') as HTMLElement | null
          if (!pre) return null
          const s = getComputedStyle(pre)
          return { bg: s.backgroundColor, color: s.color }
        })
        session.note(`暗黑堆栈块样式=${JSON.stringify(stackStyle)}`)
        await session.captureKeyframe('02-interaction')
        await session.setTheme('light')
        await closeActiveDialog(page)
      }
    } else {
      session.note('错误日志当前无数据，跳过堆栈详情弹窗')
      await session.captureKeyframe('02-interaction')
    }

    await session.runStandardMultiStateAudit()
  } finally {
    await session.finish()
  }
})

test('#55 system/usual-log 通用日志', async ({ browser }) => {
  const session = await createPageAuditSession(browser, auth, {
    id: 55,
    module: 'system-logs',
    slug: 'usual-log',
    route: '#/system/usual-log',
    version: 'v2'
  })
  const { page } = session

  try {
    await session.goto()
    await session.captureKeyframe('01-initial-light-1440')

    // 级别筛选
    const levelSelect = page.locator('.art-search-bar .el-select').first()
    if (await levelSelect.isVisible().catch(() => false)) {
      await levelSelect.click()
      await page.waitForTimeout(200)
      const firstOpt = page.locator('.el-select-dropdown:visible .el-select-dropdown__item').first()
      if (await firstOpt.isVisible().catch(() => false)) {
        await firstOpt.click()
        const searchBtn = page
          .locator(
            '.art-search-bar button:visible:has-text("搜索"), .art-search-bar button:visible:has-text("查询")'
          )
          .first()
        if (await searchBtn.isVisible().catch(() => false)) {
          await searchBtn.click()
          await waitNet(page, 400)
          session.note('已触发级别筛选查询')
        }
      }
      const resetBtn = page.locator('.art-search-bar button:visible:has-text("重置")').first()
      if (await resetBtn.isVisible().catch(() => false)) {
        await resetBtn.click()
        await waitNet(page, 400)
        session.note('已重置通用日志筛选')
      }
    }

    const detailBtn = page.locator('.el-table__body tbody tr button:has-text("详情")').first()
    if (await detailBtn.isVisible().catch(() => false)) {
      await detailBtn.click()
      const dlg = activeDialog(page)
      if (await waitVisible(dlg, 5_000)) {
        await page.waitForTimeout(300)
        await session.captureKeyframe('02-interaction')
        session.note('已打开通用日志详情弹窗')
        await closeActiveDialog(page)
      }
    } else {
      session.note('通用日志当前无数据，跳过详情弹窗')
      await session.captureKeyframe('02-interaction')
    }

    await session.runStandardMultiStateAudit()
  } finally {
    await session.finish()
  }
})

test('#56 system/data-audit 数据变更审计', async ({ browser }) => {
  const session = await createPageAuditSession(browser, auth, {
    id: 56,
    module: 'system-logs',
    slug: 'data-audit',
    route: '#/system/data-audit',
    version: 'v2'
  })
  const { page } = session

  try {
    await session.goto()
    await session.captureKeyframe('01-initial-light-1440')

    await clickSearchAndReset(page, session, 'sys_user')

    // 查看 Diff 对比弹窗，同时检测 diff2html 亮/暗态样式对比
    const viewBtn = page
      .locator('.el-table__body tbody tr button.art-table-action[aria-label="详情"]')
      .first()
    if (await viewBtn.isVisible().catch(() => false)) {
      await viewBtn.click()
      const dlg = activeDialog(page)
      if (await waitVisible(dlg, 6_000)) {
        await waitNet(page, 400)
        const lightDiff = await page.evaluate(() => {
          const tbl = document.querySelector('.diff-view .d2h-diff-table') as HTMLElement | null
          if (!tbl) return null
          const s = getComputedStyle(tbl)
          return { bg: s.backgroundColor, color: s.color }
        })
        await session.setTheme('dark')
        await page.waitForTimeout(350)
        const darkDiff = await page.evaluate(() => {
          const tbl = document.querySelector('.diff-view .d2h-diff-table') as HTMLElement | null
          const ins = document.querySelector('.diff-view .d2h-ins') as HTMLElement | null
          const del = document.querySelector('.diff-view .d2h-del') as HTMLElement | null
          return {
            tableBg: tbl ? getComputedStyle(tbl).backgroundColor : null,
            tableColor: tbl ? getComputedStyle(tbl).color : null,
            insBg: ins ? getComputedStyle(ins).backgroundColor : null,
            delBg: del ? getComputedStyle(del).backgroundColor : null
          }
        })
        session.note(`Diff 弹窗亮态=${JSON.stringify(lightDiff)}, 暗态=${JSON.stringify(darkDiff)}`)
        await session.captureKeyframe('02-interaction')
        await session.setTheme('light')
        await closeActiveDialog(page)
      }
    } else {
      session.note('数据变更记录当前无数据，跳过 Diff 对比弹窗')
      await session.captureKeyframe('02-interaction')
    }

    await session.runStandardMultiStateAudit()
  } finally {
    await session.finish()
  }
})
