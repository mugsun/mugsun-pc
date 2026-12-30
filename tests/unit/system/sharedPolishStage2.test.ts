import { existsSync, readFileSync } from 'node:fs'
import { resolve } from 'node:path'
import { afterEach, describe, expect, it, vi } from 'vitest'
import { compileStyle, parse } from '@vue/compiler-sfc'
import { createApp, createCommentVNode, defineComponent, h, nextTick, type App } from 'vue'
import { createPinia } from 'pinia'
import { createI18n } from 'vue-i18n'
import ElementPlus from 'element-plus'
import zh from '@/locales/langs/zh.json'
import en from '@/locales/langs/en.json'

const mockState = vi.hoisted(() => ({
  fetchMenus: vi.fn(),
  userInfo: { roles: ['R_SUPER'] } as Record<string, unknown>
}))

vi.mock('@/store/modules/user', () => ({
  useUserStore: () => ({ info: mockState.userInfo })
}))
vi.mock('@/hooks/core/useAppMode', () => ({
  useAppMode: () => ({ isFrontendMode: { value: false } })
}))
vi.mock('@/api/system-manage', () => ({
  fetchGetMenuList: mockState.fetchMenus
}))
vi.mock('@/utils', () => ({
  formatMenuTitle: (title: string) => title
}))
vi.mock('@/api/table-column', () => ({
  fetchResetTableColumn: vi.fn()
}))

import { MenuProcessor } from '@/router/core/MenuProcessor'
import { useChartOps } from '@/hooks/core/useChart'
import ArtTableHeader from '@/components/core/tables/art-table-header/index.vue'

const ROOT = resolve(__dirname, '../../..')
const trackTest = it.skipIf(!existsSync(resolve(ROOT, 'modules/track')))
const read = (rel: string) => readFileSync(resolve(ROOT, rel), 'utf-8')

const textOf = (msgs: unknown, key: string): unknown =>
  key.split('.').reduce<unknown>((o, k) => (o as Record<string, unknown> | undefined)?.[k], msgs)

let mountedApp: App | null = null

afterEach(() => {
  mountedApp?.unmount()
  mountedApp = null
  document.body.innerHTML = ''
  mockState.userInfo = { roles: ['R_SUPER'] }
})

function compileScopedStyles(relPath: string): string {
  const source = read(relPath)
  const { descriptor } = parse(source)
  return descriptor.styles
    .map((block) => {
      const result = compileStyle({
        source: block.content,
        filename: relPath,
        id: 'data-v-test',
        scoped: Boolean(block.scoped),
        preprocessLang: block.lang as 'scss' | undefined
      })
      expect(result.errors).toEqual([])
      return result.code
    })
    .join('\n')
}

async function mountTableHeader(leftSlot?: () => unknown) {
  const host = document.createElement('div')
  document.body.appendChild(host)
  const i18n = createI18n({ legacy: false, locale: 'zh', messages: { zh, en } })
  const Wrapper = defineComponent({
    setup() {
      return () => h(ArtTableHeader, { columns: [] }, leftSlot ? { left: leftSlot } : undefined)
    }
  })
  mountedApp = createApp(Wrapper)
  mountedApp.use(createPinia()).use(ElementPlus).use(i18n)
  mountedApp.component('ArtSvgIcon', { template: '<span class="svg-stub" />' })
  mountedApp.mount(host)
  await nextTick()
  return host
}

describe('共享组件、样式、主题、图表、路由与 i18n 守卫', () => {
  it('全局按钮隔离层叠上下文且禁止 span z-index: 10 穿透外部浮层', () => {
    const css = read('src/assets/styles/core/el-ui.scss')
    const buttonBlock = css.match(/:root \.el-button\s*\{[\s\S]*?> span\s*\{[\s\S]*?\}/)?.[0] ?? ''
    expect(buttonBlock).toContain('isolation: isolate;')
    expect(buttonBlock).not.toContain('z-index: 10;')
    expect(buttonBlock).toContain('z-index: 1;')
  })

  it('全局加载遮罩激活期间同时覆盖 [loading-number] 与 .el-loading-parent--relative 并隐藏全部空态', () => {
    const css = read('src/assets/styles/core/el-ui.scss')
    expect(css).toMatch(
      /\[loading-number\],\s*\.el-loading-parent--relative:has\(> \.el-loading-mask\)\s*\{[\s\S]*?\.el-table__empty-block,[\s\S]*?\.el-table__empty-text,[\s\S]*?\.el-tree__empty-block,[\s\S]*?\.el-empty\s*\{[\s\S]*?visibility:\s*hidden !important;[\s\S]*?opacity:\s*0 !important;/
    )
  })

  it('暗黑模式顶栏租户徽章不再误用 :global(.dark)，正确编译为 html.dark 选择器', () => {
    const sfc = read('src/components/core/layouts/art-header-bar/widget/ArtTenantBadge.vue')
    expect(sfc).not.toContain(':global(.dark)')

    const compiled = compileScopedStyles(
      'src/components/core/layouts/art-header-bar/widget/ArtTenantBadge.vue'
    )
    expect(compiled).toMatch(/html\.dark \.art-tenant-badge\.is-platform\[data-v-test\]/)
    expect(compiled).toMatch(/html\.dark \.art-tenant-badge\.is-tenant\[data-v-test\]/)
    expect(compiled).toMatch(/html\.dark \.art-tenant-badge\.is-view-all\[data-v-test\]/)
    expect(compiled).toContain('#93c5fd')
    expect(compiled).not.toMatch(/^\.dark\s*\{/m)
  })

  it('暗黑模式禁用按钮文字对比度提亮至 #7c8aa3', () => {
    const darkCss = read('src/assets/styles/core/dark.scss')
    expect(darkCss).toContain('--el-button-disabled-text-color: #7c8aa3;')
    expect(darkCss).not.toContain('--el-button-disabled-text-color: #525e73;')

    const elUiCss = read('src/assets/styles/core/el-ui.scss')
    expect(elUiCss).toMatch(/\.dark \.el-button--danger\.is-plain\.is-disabled[\s\S]*?#7c8aa3/)
  })

  it('ArtTableHeader 无左侧插槽或仅注释节点时挂 is-empty-left，窄屏彻底隐藏无占位条', async () => {
    const hostEmpty = await mountTableHeader()
    expect(hostEmpty.querySelector('.art-table-header')?.classList.contains('is-empty-left')).toBe(
      true
    )
    mountedApp?.unmount()
    mountedApp = null

    const hostCommentOnly = await mountTableHeader(() => [createCommentVNode('v-if')])
    expect(
      hostCommentOnly.querySelector('.art-table-header')?.classList.contains('is-empty-left')
    ).toBe(true)
    mountedApp?.unmount()
    mountedApp = null

    const hostWithButton = await mountTableHeader(() => [h('button', '新增')])
    expect(
      hostWithButton.querySelector('.art-table-header')?.classList.contains('is-empty-left')
    ).toBe(false)

    const compiled = compileScopedStyles('src/components/core/tables/art-table-header/index.vue')
    expect(compiled).toMatch(/@media\s*\(width\s*<\s*640px\)/)
    expect(compiled).toMatch(
      /\.art-table-header\.is-empty-left\[data-v-test\][\s\S]*?display:\s*none !important/
    )
  })

  it('暗黑模式 HTTP GET 标签文字与边框提亮，清晰度与 POST 绿标对齐', () => {
    const compiled = compileScopedStyles('src/components/core/tables/art-http-method-tag/index.vue')
    expect(compiled).toMatch(/html\.dark \.art-http-method\.is-GET\[data-v-test\]/)
    expect(compiled).toContain('#93c5fd')
  })

  it('默认图表色板前两色避免同为蓝色系撞色', () => {
    const { colors } = useChartOps()
    expect(colors[1]).toBe('#10B981')
    expect(colors[1]).not.toBe('#3B82F6')
    expect(colors[1]).not.toBe(colors[0])
  })

  trackTest('按后端授权补齐 /track/error-issue，保留套餐限制', async () => {
    mockState.userInfo.trackEnabled = true
    mockState.fetchMenus.mockResolvedValue([
      {
        path: '/track',
        name: 'Track',
        component: '/index/index',
        meta: { title: '埋点分析' },
        children: [
          {
            path: 'overview',
            name: 'TrackOverview',
            component: '/track/overview',
            meta: { title: '数据概览' }
          },
          {
            path: 'error',
            name: 'TrackError',
            component: '/track/error',
            meta: { title: '错误监控' }
          },
          {
            path: 'replay',
            name: 'TrackReplay',
            component: '/track/replay',
            meta: { title: '会话回放' }
          }
        ]
      }
    ])

    const list = await new MenuProcessor().getMenuList()
    const track = list.find((m) => m.path === '/track')
    const paths = track?.children?.map((c) => c.path) ?? []
    expect(paths).toEqual([
      '/track/overview',
      '/track/error',
      '/track/error-issue',
      '/track/replay'
    ])
    const issueRoute = track?.children?.find((c) => c.path === '/track/error-issue')
    expect(issueRoute?.name).toBe('TrackErrorIssue')
    expect(issueRoute?.component).toBe('/track/error-issue')
    expect(issueRoute?.meta?.title).toBe('menus.track.errorIssue')

    // 未获 /track/error 授权的用户绝不注入 /track/error-issue
    mockState.fetchMenus.mockResolvedValue([
      {
        path: '/track',
        name: 'Track',
        component: '/index/index',
        meta: { title: '埋点分析' },
        children: [
          {
            path: 'overview',
            name: 'TrackOverview',
            component: '/track/overview',
            meta: { title: '数据概览' }
          }
        ]
      }
    ])
    const unauthorized = await new MenuProcessor().getMenuList()
    const unauthorizedPaths =
      unauthorized.find((m) => m.path === '/track')?.children?.map((c) => c.path) ?? []
    expect(unauthorizedPaths).toEqual(['/track/overview'])

    // 租户套餐过滤掉 TrackError 后同样不得注入 TrackErrorIssue
    mockState.userInfo = { roles: ['R_ADMIN'], trackEnabled: true, menus: ['TrackOverview'] }
    mockState.fetchMenus.mockResolvedValue([
      {
        path: '/track',
        name: 'Track',
        component: '/index/index',
        meta: { title: '埋点分析' },
        children: [
          {
            path: 'overview',
            name: 'TrackOverview',
            component: '/track/overview',
            meta: { title: '数据概览' }
          },
          {
            path: 'error',
            name: 'TrackError',
            component: '/track/error',
            meta: { title: '错误监控' }
          }
        ]
      }
    ])
    const pkgFiltered = await new MenuProcessor().getMenuList()
    const pkgPaths =
      pkgFiltered.find((m) => m.path === '/track')?.children?.map((c) => c.path) ?? []
    expect(pkgPaths).toEqual(['/track/overview'])

    // 后端已返回 /track/error-issue 时不重复插入
    mockState.userInfo = { roles: ['R_SUPER'], trackEnabled: true }
    mockState.fetchMenus.mockResolvedValue([
      {
        path: '/track',
        name: 'Track',
        component: '/index/index',
        meta: { title: '埋点分析' },
        children: [
          {
            path: 'error',
            name: 'TrackError',
            component: '/track/error',
            meta: { title: '错误监控' }
          },
          {
            path: 'error-issue',
            name: 'TrackErrorIssue',
            component: '/track/error-issue',
            meta: { title: '错误问题单' }
          }
        ]
      }
    ])
    const alreadyExists = await new MenuProcessor().getMenuList()
    const existingPaths =
      alreadyExists.find((m) => m.path === '/track')?.children?.map((c) => c.path) ?? []
    expect(existingPaths).toEqual(['/track/error', '/track/error-issue'])

    // 后端已返回 /track/error-issue 但租户套餐仅放行 TrackError 时，绝不绕过套餐屏蔽重新注入
    mockState.userInfo = { roles: ['R_ADMIN'], trackEnabled: true, menus: ['TrackError'] }
    mockState.fetchMenus.mockResolvedValue([
      {
        path: '/track',
        name: 'Track',
        component: '/index/index',
        meta: { title: '埋点分析' },
        children: [
          {
            path: 'error',
            name: 'TrackError',
            component: '/track/error',
            meta: { title: '错误监控' }
          },
          {
            path: 'error-issue',
            name: 'TrackErrorIssue',
            component: '/track/error-issue',
            meta: { title: '错误问题单' }
          }
        ]
      }
    ])
    const packageBlocked = await new MenuProcessor().getMenuList()
    const packageBlockedPaths =
      packageBlocked.find((m) => m.path === '/track')?.children?.map((c) => c.path) ?? []
    expect(packageBlockedPaths).toEqual(['/track/error'])
  })

  it('预置中英文 i18n 键 1:1 完整且英文无中文字符、addNode 无前导 +', () => {
    expect(textOf(zh, 'pages.system.flowDef.addNode')).toBe('添加审批节点')
    expect(textOf(en, 'pages.system.flowDef.addNode')).toBe('Add Approval Node')

    const requiredKeys = [
      'pages.system.flowGraph.flowCodeRequired',
      'pages.system.flowGraph.flowNameRequired',
      'pages.system.notifyChannel.credentialAddPlaceholder',
      'pages.system.sms.signatureRequired',
      'pages.system.sms.templateIdRequired',
      'pages.system.sms.accessKeyRequired',
      'pages.system.sms.secretKeyRequired',
      'pages.system.jobServer.nameRequired',
      'pages.system.jobServer.serverUrlRequired',
      'pages.system.jobServer.appNameRequired',
      'pages.system.jobServer.passwordRequired',
      'pages.system.dataAudit.bizSysRole',
      'pages.system.dataAudit.bizSysDept',
      'pages.system.dataAudit.bizSysPost',
      'pages.system.dataAudit.bizSysMenu',
      'pages.system.dataAudit.bizSysDict',
      'pages.system.dataAudit.bizSysParam',
      'pages.system.dataAudit.bizSysTenant',
      'pages.system.dataAudit.bizSysTenantPackage',
      'pages.system.dataAudit.bizSysTenantDatasource',
      'pages.system.dataAudit.bizSysApiKey',
      'pages.system.dataAudit.bizSysOauthClient',
      'pages.system.dataAudit.bizSysNotice',
      'pages.system.dataAudit.bizSysMessage',
      'pages.system.dataAudit.bizSysOss',
      'pages.system.dataAudit.bizSysSms',
      'pages.system.dataAudit.bizSysClient',
      'pages.system.dataAudit.bizCustomer',
      'pages.system.message.noUnreadTip',
      'aiDatasetConfig.datasourceRequired'
    ]

    for (const key of requiredKeys) {
      const zhVal = textOf(zh, key)
      const enVal = textOf(en, key)
      expect(zhVal, `zh.json 缺少 ${key}`).toEqual(expect.any(String))
      expect(String(zhVal).trim().length, `zh.json 空值 ${key}`).toBeGreaterThan(0)
      expect(enVal, `en.json 缺少 ${key}`).toEqual(expect.any(String))
      expect(String(enVal).trim().length, `en.json 空值 ${key}`).toBeGreaterThan(0)
      expect(String(enVal), `en.json 含中文字符 ${key}`).not.toMatch(/[\u4e00-\u9fff]/)
    }
  })
})
