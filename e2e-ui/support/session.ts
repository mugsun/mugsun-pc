import { readFileSync } from 'node:fs'
import { resolve } from 'node:path'
import { test as base, type Page } from '@playwright/test'

type Opts = { uiLang: 'zh' | 'en'; uiTheme: 'light' | 'dark' }
export const test = base.extend<Opts>({
  uiLang: ['zh', { option: true }],
  uiTheme: ['light', { option: true }]
})

const VERSION =
  readFileSync(resolve(process.cwd(), '.env'), 'utf-8')
    .match(/^\s*VITE_VERSION\s*=\s*([^\s#]+)/m)?.[1]
    ?.trim() || '1.0.0'
const INFO = {
  userId: 1,
  userName: 'admin',
  nickName: 'Admin',
  roles: ['R_SUPER'],
  buttons: ['*:*:*'],
  perms: ['*:*:*'],
  permissions: ['*:*:*'],
  menus: null,
  gisEnabled: true,
  aiEnabled: true,
  trackEnabled: true,
  cloudEnabled: true
}
const ROW = {
  id: '1',
  name: 'mock',
  title: 'mock',
  code: 'mock',
  status: 1,
  createTime: '2026-01-01 00:00:00'
}
/** 「入库图层」是 /gis/layer 的新增按钮（英文 Add layer），中文不以新增类动词开头，单独列出 */
export const ADD_RE = /^\s*(\+\s*)?(新增|添加|新建|创建|入库图层|(?:Add|New|Create)\b)/i
export const SUBMIT_RE = /^\s*(保存|提交|确定|确认|Save|Submit|OK|Confirm)\s*$/i
/**
 * 文字像「新增」但不打开弹窗的按钮（页内加一行 / 新开会话 / 进入设计器）。
 * 只按「路由 + 按钮文字」精确豁免，新增条目要写明原因。
 */
export const NOT_DIALOG: { route: string; text: RegExp; why: string }[] = [
  { route: '/ai/assistant', text: /^(新对话|新建对话|New chat)$/i, why: '新开一个会话，不是弹窗' },
  { route: '/system/message-send', text: /添加变量|Add Variable/i, why: '在表单里加一行变量' },
  { route: '/track/funnel', text: /^(添加步骤|Add step)$/i, why: '在漏斗里加一个步骤' },
  {
    route: '/system/gen-modeling',
    text: /^(手工新建|New model)$/i,
    why: '在页内打开空白建模画布'
  }
]
export const EDIT_RE = /^\s*(编辑|修改|Edit)\s*$/i
/** 只读/外链/示例路由不检查 */
export const SKIP_ROUTE = /^\/(auth|exception|outside|iframe|lock|redirect)\b|:/

export async function mockAll(page: Page) {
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
      // GIS：模块开启且有可用底图，否则「模块未开启」遮罩会盖住整页按钮
      if (u.includes('/system/gis/status'))
        return r.fulfill(
          ok({ enabled: true, providers: [{ code: 'mock', configured: true, enabled: true }] })
        )
      // 工作台概览与快捷入口：与后端真实契约对齐（shortcuts 为 JSON 字符串或空串，overview 为聚合对象）
      if (u.includes('/system/workbench/shortcuts')) return r.fulfill(ok(''))
      if (u.includes('/system/workbench/overview'))
        return r.fulfill(
          ok({
            userCount: 12,
            deptCount: 4,
            roleCount: 3,
            todoCount: 1,
            noticeUnread: 1,
            todayLoginCount: 5,
            todayOperCount: 8,
            logAvailable: true,
            myRecentOps: [],
            charts: {
              userStatus: [{ name: '正常', key: '1', value: 12 }],
              deptUser: [{ name: '研发部', value: 8 }],
              activity7d: [{ date: '2026-01-01', loginCount: 5, operCount: 8 }]
            }
          })
        )
      // 报表列表：parseCharts 严格校验单图字段（reportName / reportKey / chartType）
      if (/\/system\/report\/list\b/.test(u))
        return r.fulfill(
          ok([{ ...ROW, reportName: 'mock', reportKey: 'user_stats', chartType: 'bar' }])
        )
      // 通知公告详情：CR1-04 严格校验 allVisible 为 0 或 1 且 scopeList 为数组
      if (u.includes('/system/notice/detail'))
        return r.fulfill(ok({ ...ROW, allVisible: 1, scopeList: [] }))
      // 返回纯数组的 /list 接口（ElTable 直接消费数组，避免被分页包装对象触发 data is not iterable）
      if (/\/system\/(gen|job)\/list\b/.test(u)) return r.fulfill(ok([ROW]))
      if (/\/(page|list)\b/.test(u))
        return r.fulfill(
          ok({ records: [ROW], list: [ROW], rows: [ROW], total: 1, current: 1, size: 10 })
        )
      if (/\/(detail|info|get)\b/.test(u)) return r.fulfill(ok(ROW))
      return r.fulfill(ok([]))
    }
  )
  await page.routeWebSocket(/\/api\/ws\//, () => {})
}

/** 注入登录态、语言、主题（mock 会话，不走后端） */
export async function seedSession(page: Page, uiLang: string, uiTheme: string) {
  await page.addInitScript(
    ([v, lang, theme, info]) => {
      sessionStorage.setItem(
        `sys-v${v}-user-session`,
        JSON.stringify({ accessToken: 'mock', refreshToken: 'mock', isLogin: true })
      )
      localStorage.setItem(
        `sys-v${v}-user`,
        JSON.stringify({ language: lang, info, searchHistory: [] })
      )
      const key = `sys-v${v}-setting`
      const cur = JSON.parse(localStorage.getItem(key) || '{}')
      localStorage.setItem(
        key,
        JSON.stringify({ ...cur, systemThemeType: theme, systemThemeMode: theme })
      )
      localStorage.setItem('sys-version', v as string)
      const s = document.createElement('style')
      s.textContent = '*,*::before,*::after{transition:none!important;animation:none!important}'
      document.addEventListener('DOMContentLoaded', () => document.head.appendChild(s))
    },
    [VERSION, uiLang, uiTheme, INFO] as const
  )
}
