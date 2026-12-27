/**
 * UI 自检：全站空状态（ArtEmptyState / ElTable #empty）X+Y 双轴居中与卡片等高守卫。
 *
 * 根治场景：
 * 1. CSS Grid 子项落入首列左上角（水平偏移 |dx| > 6px，如 /ai/knowledge 历史缺陷）。
 * 2. 定高 / min-height 卡片或表格未设 flex 列布局 / flex: 1，导致空态贴顶、下方大片留白（垂直偏移 |dy| > 18px，如工作台我的待办/通知公告历史缺陷）。
 * 3. 同页同时出现 ElTable 默认空块 + 外置 ArtEmptyState 的双重空态。
 * 4. 工作台同行多张卡片高度参差不齐。
 *
 * - 路由从运行中 vue-router 自动发现，新增页面自动纳入检查
 * - 浏览器内拦截 /api/** 返回空列表/空数据，强制所有卡片、图表、表格、抽屉真实渲染空态
 * - 覆盖 1440×900（常规屏）与 2560×1440（高分宽屏）双视口
 */
import { expect, type Page } from '@playwright/test'
import { test, seedSession, SKIP_ROUTE } from './support/session'
import { waitFiniteAnimations } from './support/animations'

const INFO = {
  userId: 1,
  userName: 'admin',
  nickName: 'Admin',
  roles: ['R_SUPER'],
  buttons: ['*:*:*'],
  perms: ['*:*:*'],
  permissions: ['*:*:*'],
  menus: null
}

/** 所有 /api/** 返回空数据，迫使页面/图表/表格/卡片真实渲染空状态 */
async function mockEmptyAll(page: Page) {
  const ok = (data: unknown) => ({
    status: 200,
    contentType: 'application/json',
    body: JSON.stringify({ code: 200, msg: 'ok', data })
  })
  await page.route(
    (u) => u.pathname.startsWith('/api/'),
    (r) => {
      const u = r.request().url()
      if (u.includes('/auth/info')) return r.fulfill(ok(INFO))
      if (u.includes('/system/gis/status')) {
        return r.fulfill(
          ok({ enabled: true, providers: [{ code: 'mock', configured: true, enabled: true }] })
        )
      }
      if (u.includes('/workbench/overview')) {
        return r.fulfill(
          ok({
            userCount: 0,
            roleCount: 0,
            deptCount: 0,
            todoCount: 0,
            noticeUnread: 0,
            charts: {
              userStatus: [],
              tenantUser: []
            }
          })
        )
      }
      if (u.includes('/workbench/shortcuts')) return r.fulfill(ok(null))
      if (u.includes('/changelog/recent')) return r.fulfill(ok([]))
      if (/\/ai\/app\/(detail\/)?1(\?|$)/.test(u)) {
        return r.fulfill(ok({ id: '1', name: 'Mock Workflow', appType: 'WORKFLOW', dsl: '{}' }))
      }
      if (/\/(page|list)\b/.test(u)) {
        return r.fulfill(ok({ records: [], list: [], rows: [], total: 0, current: 1, size: 10 }))
      }
      return r.fulfill(ok([]))
    }
  )
  await page.routeWebSocket(/\/api\/ws\//, () => {})
}

async function settle(page: Page) {
  await waitFiniteAnimations(page, 3_000)
  await page.waitForTimeout(120)
}

interface EmptyCheckResult {
  checked: number
  problems: string[]
}

/**
 * 在浏览器内对当前可见空状态做精确几何测量（X+Y 双轴居中 + 双重空态检测 + 同行卡片等高）。
 */
async function inspectVisibleEmptyStates(
  page: Page,
  scopeLabel: string,
  rootSelector: string
): Promise<EmptyCheckResult> {
  return page.evaluate(
    ({ label, selector }) => {
      const root = document.querySelector(selector) || document.body
      const problems: string[] = []
      let checked = 0

      const isVisible = (el: Element | null): el is Element => {
        if (!el || !(el instanceof Element)) return false
        const cs = getComputedStyle(el)
        if (cs.display === 'none' || cs.visibility === 'hidden' || Number(cs.opacity) === 0)
          return false
        const r = el.getBoundingClientRect()
        return r.width > 4 && r.height > 4
      }

      const unionVisibleChildren = (el: Element): DOMRect | null => {
        const kids = Array.from(el.children).filter(isVisible)
        if (!kids.length) {
          const r = el.getBoundingClientRect()
          return r.width > 4 && r.height > 4 ? r : null
        }
        let left = Infinity
        let top = Infinity
        let right = -Infinity
        let bottom = -Infinity
        for (const k of kids) {
          const r = k.getBoundingClientRect()
          left = Math.min(left, r.left)
          top = Math.min(top, r.top)
          right = Math.max(right, r.right)
          bottom = Math.max(bottom, r.bottom)
        }
        if (!Number.isFinite(left)) return null
        return new DOMRect(left, top, right - left, bottom - top)
      }

      const KNOWN_HOST_RE =
        /\b(art-card|el-card__body|el-drawer__body|art-card-grid|gis-panel-empty|gis-hud-panel|track-journey-list|track-spatial-map-wrap|track-ask-body|track-timeline|track-health-drawer-body|track-health|track-retention-card|track-funnel-result|changelog-body|help-list|props|replay-player-wrap|billing-empty|msgs-empty|msgs|ai-gen-preview__empty|ai-gen-preview|mcp-server-empty|crypto-empty-stage|modeling-empty-stage|monitor-grid|chart-wrap|ai-chat-welcome__inner|ai-chat-welcome)\b/

      const findEnclosingHost = (el: HTMLElement): HTMLElement | null => {
        // 表格内空态：以 .el-table__body-wrapper 为真实可视槽位
        const tableBody = el.closest('.el-table__body-wrapper')
        if (tableBody && isVisible(tableBody)) return tableBody

        let cur = el.parentElement
        let fallback: HTMLElement | null = null
        while (cur && cur !== document.body && cur !== document.documentElement) {
          const cls = typeof cur.className === 'string' ? cur.className : ''
          // 跳过 Element Plus 滚动条包装壳，继续向上找真实卡片/抽屉/表格容器
          if (/\bel-scrollbar(__wrap|__view)?\b/.test(cls)) {
            cur = cur.parentElement
            continue
          }
          if (/\b(el-row|art-page-view|page-content)\b/.test(cls)) break
          if (KNOWN_HOST_RE.test(cls)) {
            // 若命中 .el-card__body 且自身有外层 .art-card 样式壳，.el-card__body 就是精确内框
            return cur
          }
          const cs = getComputedStyle(cur)
          const hasBox =
            (cs.borderTopStyle !== 'none' && parseFloat(cs.borderTopWidth) > 0) ||
            cs.backgroundColor !== 'rgba(0, 0, 0, 0)'
          if (!fallback && hasBox && cur.getBoundingClientRect().width > 120) {
            fallback = cur
          }
          cur = cur.parentElement
        }
        return fallback || el.parentElement
      }

      const emptyNodes: HTMLElement[] = []
      root.querySelectorAll<HTMLElement>('.art-empty-state').forEach((el) => {
        if (isVisible(el)) emptyNodes.push(el)
      })
      // 独立 ElTable 使用默认 .el-table__empty-text（未嵌入 ArtEmptyState）时同样纳入检查
      root.querySelectorAll<HTMLElement>('.el-table__empty-block').forEach((el) => {
        if (!isVisible(el)) return
        if (el.querySelector('.art-empty-state')) return
        emptyNodes.push(el)
      })

      for (const node of emptyNodes) {
        // 跳过处于 loading 遮罩下的空态（加载过程中位置尚未稳定）
        const loadingHost = node.closest('.el-loading-parent--relative')
        if (loadingHost?.querySelector(':scope > .el-loading-mask')) {
          const mask = loadingHost.querySelector(':scope > .el-loading-mask')
          if (isVisible(mask)) continue
        }

        const host = findEnclosingHost(node)
        if (!host || !isVisible(host)) continue

        let contentRect: DOMRect | null = null
        if (node.classList.contains('el-table__empty-block')) {
          const emptyText = node.querySelector<HTMLElement>('.el-table__empty-text')
          if (emptyText) {
            // el-ui.scss 通过 ::before 绘制 64px 矢量插画，伪元素不在 children 中，须用含伪元素的内盒尺寸
            const beforeCs = getComputedStyle(emptyText, '::before')
            const hasBeforeArt = beforeCs.content !== 'none' && parseFloat(beforeCs.height) > 4
            if (hasBeforeArt) {
              const r = emptyText.getBoundingClientRect()
              const ecs = getComputedStyle(emptyText)
              const pl = parseFloat(ecs.paddingLeft) || 0
              const pr = parseFloat(ecs.paddingRight) || 0
              const pt = parseFloat(ecs.paddingTop) || 0
              const pb = parseFloat(ecs.paddingBottom) || 0
              contentRect = new DOMRect(
                r.left + pl,
                r.top + pt,
                Math.max(0, r.width - pl - pr),
                Math.max(0, r.height - pt - pb)
              )
            } else {
              contentRect = unionVisibleChildren(emptyText)
            }
          } else {
            contentRect = unionVisibleChildren(node)
          }
        } else {
          contentRect = unionVisibleChildren(node)
        }
        if (!contentRect || contentRect.width < 8 || contentRect.height < 8) continue

        checked++
        const hostRect = host.getBoundingClientRect()
        const hostCs = getComputedStyle(host)
        const padL = parseFloat(hostCs.paddingLeft) || 0
        const padR = parseFloat(hostCs.paddingRight) || 0
        const padT = parseFloat(hostCs.paddingTop) || 0
        const padB = parseFloat(hostCs.paddingBottom) || 0
        const bdrL = parseFloat(hostCs.borderLeftWidth) || 0
        const bdrR = parseFloat(hostCs.borderRightWidth) || 0
        const bdrT = parseFloat(hostCs.borderTopWidth) || 0
        const bdrB = parseFloat(hostCs.borderBottomWidth) || 0

        const slotLeft = hostRect.left + bdrL + padL
        const slotRight = hostRect.right - bdrR - padR
        let slotTop = hostRect.top + bdrT + padT
        let slotBottom = hostRect.bottom - bdrB - padB

        // 扣除 host 内部位于空态上方/下方的同级流式元素（如 .card-head / .card-title / .art-page-toolbar / .help-search）
        if (!host.classList.contains('el-table__body-wrapper')) {
          // 找到 node 在 host 下的直接祖先子项
          let branch: HTMLElement = node
          while (branch.parentElement && branch.parentElement !== host) {
            branch = branch.parentElement
          }
          for (const sib of Array.from(host.children)) {
            if (sib === branch || !isVisible(sib)) continue
            const scs = getComputedStyle(sib)
            if (scs.position === 'absolute' || scs.position === 'fixed') continue
            const sr = sib.getBoundingClientRect()
            if (sr.bottom <= contentRect.top + 4) {
              slotTop = Math.max(slotTop, sr.bottom)
            } else if (sr.top >= contentRect.bottom - 4) {
              slotBottom = Math.min(slotBottom, sr.top)
            }
          }
        }

        const slotWidth = slotRight - slotLeft
        const slotHeight = slotBottom - slotTop
        if (slotWidth < 60 || slotHeight < 40) continue

        const desc = (node.textContent || '').trim().replace(/\s+/g, ' ').slice(0, 28) || 'empty'
        const hostTag =
          typeof host.className === 'string' && host.className.trim()
            ? `.${host.className.trim().split(/\s+/).slice(0, 2).join('.')}`
            : host.tagName.toLowerCase()

        // 1) 水平居中检查
        const slotCx = (slotLeft + slotRight) / 2
        const contentCx = (contentRect.left + contentRect.right) / 2
        const dx = contentCx - slotCx
        if (Math.abs(dx) > 6) {
          problems.push(
            `${label} [${hostTag} 「${desc}」] 水平未居中：dx=${Math.round(dx)}px（slotW=${Math.round(slotWidth)}, contentW=${Math.round(contentRect.width)}）`
          )
        }

        // 2) 垂直居中检查（槽位余量 >= 60px 时，空态不得贴顶或沉底）
        const slackY = slotHeight - contentRect.height
        if (slackY >= 60) {
          const slotCy = (slotTop + slotBottom) / 2
          const contentCy = (contentRect.top + contentRect.bottom) / 2
          const dy = contentCy - slotCy
          const topGap = Math.round(contentRect.top - slotTop)
          const bottomGap = Math.round(slotBottom - contentRect.bottom)
          if (Math.abs(dy) > 18) {
            problems.push(
              `${label} [${hostTag} 「${desc}」] 垂直未居中：dy=${Math.round(dy)}px（上留白=${topGap}px, 下留白=${bottomGap}px, slotH=${Math.round(slotHeight)}, contentH=${Math.round(contentRect.height)}）`
            )
          }
        }
      }

      // 3) 双重空态检查 + 满高表卡片内空表格塌陷贴顶检查
      const visibleTablesEmpty = Array.from(
        root.querySelectorAll<HTMLElement>('.el-table__empty-block')
      ).filter(isVisible)
      for (const tblEmpty of visibleTablesEmpty) {
        const tbl = tblEmpty.closest<HTMLElement>('.el-table')
        const parent = tbl?.parentElement
        if (!tbl || !parent) continue
        const sibEmpty = Array.from(parent.children).find(
          (c) => c !== tbl && c.classList.contains('art-empty-state') && isVisible(c)
        )
        if (sibEmpty) {
          problems.push(`${label} 出现双重空态：ElTable 空块与同级 ArtEmptyState 同时可见`)
        }

        // 若该空表格位于 .art-full-height > .art-table-card 内（且不是多图混排/左右分栏小表），
        // 检查空表格底部是否被压扁、在卡片内留出 >140px 空白断层
        const fullCard = tbl.closest<HTMLElement>('.art-full-height .art-table-card')
        const cardBody = fullCard?.querySelector<HTMLElement>(':scope > .el-card__body')
        if (
          fullCard &&
          cardBody &&
          !tbl.closest('.el-dialog, .el-drawer, .el-row') &&
          isVisible(cardBody)
        ) {
          const allTablesInCard = Array.from(
            cardBody.querySelectorAll<HTMLElement>('.el-table')
          ).filter(isVisible)
          if (allTablesInCard.length === 1) {
            const tblRect = tbl.getBoundingClientRect()
            const bodyRect = cardBody.getBoundingClientRect()
            const bodyCs = getComputedStyle(cardBody)
            const bodyInnerBottom = bodyRect.bottom - (parseFloat(bodyCs.paddingBottom) || 0)
            // 扣除底部分页条等兄弟元素高度
            const footerBelow = Array.from(cardBody.querySelectorAll<HTMLElement>('*'))
              .filter((el) => {
                if (!isVisible(el) || tbl.contains(el) || el.contains(tbl)) return false
                const r = el.getBoundingClientRect()
                return r.top >= tblRect.bottom - 2 && r.bottom <= bodyInnerBottom + 2
              })
              .reduce((maxH, el) => Math.max(maxH, el.getBoundingClientRect().height), 0)
            const deadVoid = Math.round(bodyInnerBottom - tblRect.bottom - footerBelow)
            if (deadVoid > 140 && bodyRect.height > 420) {
              problems.push(
                `${label} 空表格未撑满 .art-table-card（缺 height="100%"）：表格高 ${Math.round(tblRect.height)}px，卡片底留白 ${deadVoid}px`
              )
            }
          }
        }
      }

      return { checked, problems }
    },
    { label: scopeLabel, selector: rootSelector }
  )
}

test('全站空状态 X+Y 双轴居中与卡片等高守卫（1440×900 + 2560×1440）', async ({
  page,
  uiLang,
  uiTheme
}, info) => {
  test.setTimeout(10 * 60_000)
  await seedSession(page, uiLang, uiTheme)
  await mockEmptyAll(page)
  await page.goto('/')
  await page.waitForFunction(() => (document.querySelector('#app') as any)?.__vue_app__, null, {
    timeout: 60_000
  })
  await page.waitForLoadState('networkidle')
  if (uiTheme === 'dark') await expect(page.locator('html')).toHaveClass(/dark/)

  const paths: string[] = await page.evaluate(() => {
    const router = (document.querySelector('#app') as any).__vue_app__.config.globalProperties
      .$router
    return [
      ...new Set<string>(
        router
          .getRoutes()
          .filter(
            (r: any) =>
              r.components?.default && !r.children?.length && !r.meta?.link && !r.meta?.isIframe
          )
          .map((r: any) => r.path)
      )
    ]
  })

  const only = process.env.UI_CHECK_ONLY ? new RegExp(process.env.UI_CHECK_ONLY) : null
  const targets = paths
    .filter((p) => p !== '/' && !SKIP_ROUTE.test(p) && (!only || only.test(p)))
    .sort()
  expect(targets.length, '未发现任何路由').toBeGreaterThan(only ? 0 : 10)

  const problems: string[] = []
  let totalChecked = 0
  let visited = 0
  page.on('pageerror', () => {})

  // Phase 1: 1440×900 遍历全部路由
  for (const p of targets) {
    await test.step(`1440 ${p}`, async () => {
      await page.goto('/#' + p)
      await page.waitForLoadState('networkidle', { timeout: 10_000 }).catch(() => {})
      await settle(page)
      const mounted = await page
        .waitForFunction(
          (routePath) => {
            const r = (document.querySelector('#app') as any).__vue_app__.config.globalProperties
              .$router.currentRoute.value
            const inst = r.matched.at(-1)?.instances?.default
            const el = inst?.$el as HTMLElement | undefined
            if (r.path !== routePath || !el) return false
            document
              .querySelectorAll('[data-ui-check-page]')
              .forEach((e) => e.removeAttribute('data-ui-check-page'))
            ;(el.nodeType === 1 ? el : el.parentElement!).setAttribute('data-ui-check-page', '')
            return true
          },
          p,
          { timeout: 12_000 }
        )
        .then(() => true)
        .catch(() => false)
      if (!mounted) return
      visited++
      const res = await inspectVisibleEmptyStates(page, `1440:${p}`, '[data-ui-check-page]')
      totalChecked += res.checked
      problems.push(...res.problems)
    })
  }

  // Phase 2: 顶栏抽屉/弹层空态（帮助文档抽屉）+ 参数化路由空态（AI 应用工作流设计器右侧属性面板）
  if (!only) {
    await test.step('1440 header overlays & parameterized routes', async () => {
      await page.goto('/#/dashboard/console')
      await page.waitForLoadState('networkidle', { timeout: 10_000 }).catch(() => {})
      await settle(page)

      // 帮助抽屉
      const helpBtn = page
        .locator('.help-btn, button[aria-label*="帮助"], button[aria-label*="Help"]')
        .first()
      if (await helpBtn.isVisible().catch(() => false)) {
        await helpBtn.click()
        await settle(page)
        const drawer = page.locator('.el-overlay:visible .el-drawer').last()
        if (await drawer.isVisible().catch(() => false)) {
          const res = await inspectVisibleEmptyStates(
            page,
            '1440:HelpDrawer',
            '.el-overlay:not([style*="display: none"]) .el-drawer'
          )
          totalChecked += res.checked
          problems.push(...res.problems)
          await page.keyboard.press('Escape')
          await settle(page)
        }
      }

      // AI 应用工作流设计器（参数化路由 /ai/app/design/:id，未选中节点时右侧属性面板为空态）
      await page.goto('/#/ai/app/design/1')
      await page.waitForLoadState('networkidle', { timeout: 10_000 }).catch(() => {})
      await settle(page)
      const designRes = await inspectVisibleEmptyStates(
        page,
        '1440:/ai/app/design/1',
        '.art-page-view'
      )
      totalChecked += designRes.checked
      problems.push(...designRes.problems)
    })
  }

  // Phase 3: 2560×1440 高分宽屏复测关键多栏/卡片/表格页 + 工作台同行卡片等高检查
  const wideRoutes = [
    '/dashboard/console',
    '/ai/knowledge',
    '/ai/model',
    '/ai/app',
    '/ai/vector',
    '/ai/prompt',
    '/ai/mcp',
    '/system/monitor',
    '/system/oss',
    '/system/sms',
    '/system/online-form',
    '/system/gen-datasource',
    '/track/overview',
    '/track/funnel',
    '/track/retention',
    '/track/spatial',
    '/track/ask'
  ].filter((p) => targets.includes(p))

  if (wideRoutes.length > 0) {
    await page.setViewportSize({ width: 2560, height: 1440 })
    for (const p of wideRoutes) {
      await test.step(`2560 ${p}`, async () => {
        await page.goto('/#' + p)
        await page.waitForLoadState('networkidle', { timeout: 10_000 }).catch(() => {})
        await settle(page)
        const res = await inspectVisibleEmptyStates(page, `2560:${p}`, '.art-page-view')
        totalChecked += res.checked
        problems.push(...res.problems)

        // 工作台：同排 3 张列表卡（我的待办 / 通知公告 / 更新日志）与 2 张图表卡须严格等高
        if (p === '/dashboard/console') {
          const rowIssues = await page.evaluate(() => {
            const out: string[] = []
            document.querySelectorAll('.console-page .el-row').forEach((row, idx) => {
              const cards = Array.from(
                row.querySelectorAll<HTMLElement>(':scope > .el-col > .art-card')
              ).filter((el) => el.getBoundingClientRect().height > 0)
              if (cards.length < 2) return
              // 只比较处于同一水平行的卡片（top 差 <= 4px）
              const firstTop = cards[0].getBoundingClientRect().top
              const sameRow = cards.filter(
                (c) => Math.abs(c.getBoundingClientRect().top - firstTop) <= 4
              )
              if (sameRow.length < 2) return
              const heights = sameRow.map((c) => Math.round(c.getBoundingClientRect().height))
              const diff = Math.max(...heights) - Math.min(...heights)
              if (diff > 2) {
                out.push(
                  `2560:/dashboard/console 第 ${idx + 1} 行卡片高度不一致：[${heights.join(', ')}]`
                )
              }
            })
            return out
          })
          problems.push(...rowIssues)
        }
      })
    }
  }

  const summary = `[${info.project.name}] 路由 ${visited}/${targets.length}，检测空态 ${totalChecked} 处，发现问题 ${problems.length} 处`
  console.log(summary)
  for (const pr of problems) console.log(`  ✗ ${pr}`)
  await info.attach('empty-state-summary', {
    body: [summary, ...problems].join('\n'),
    contentType: 'text/plain'
  })

  if (!only) {
    expect(totalChecked, '检测到的空态总数不应过低（确认 mock 生效）').toBeGreaterThanOrEqual(40)
  }
  expect(problems, summary).toEqual([])
})
