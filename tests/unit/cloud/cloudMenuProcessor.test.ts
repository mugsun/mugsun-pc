import { beforeEach, describe, expect, it, vi } from 'vitest'

const state = vi.hoisted(() => ({
  isFrontendMode: false,
  info: {} as Record<string, unknown>,
  fetchMenus: vi.fn()
}))

vi.mock('@/store/modules/user', () => ({
  useUserStore: () => ({ info: state.info })
}))
vi.mock('@/hooks/core/useAppMode', () => ({
  useAppMode: () => ({ isFrontendMode: { value: state.isFrontendMode } })
}))
vi.mock('@/api/system-manage', () => ({
  fetchGetMenuList: state.fetchMenus
}))
vi.mock('@/utils', () => ({
  formatMenuTitle: (title: string) => title
}))

import { MenuProcessor } from '@/router/core/MenuProcessor'

const sampleBackendMenus = () => [
  {
    path: '/system',
    name: 'System',
    component: '/index/index',
    meta: { title: '系统管理' },
    children: [
      {
        path: 'user',
        name: 'User',
        component: '/system/user',
        meta: { title: '用户管理' }
      }
    ]
  }
]

const sampleBackendMenusWithCloud = () => [
  ...sampleBackendMenus(),
  {
    path: '/cloud',
    name: 'CloudCustom',
    component: '/index/index',
    meta: { title: '微服务治理' },
    children: [
      {
        path: 'overview',
        name: 'CloudOverviewCustom',
        component: '/cloud/overview',
        meta: { title: '集群大盘' }
      }
    ]
  }
]

describe('MenuProcessor 微服务治理菜单显隐与自动注入', () => {
  beforeEach(() => {
    state.isFrontendMode = false
    state.info = {}
    state.fetchMenus.mockReset()
  })

  it('后端模式：cloudEnabled 缺失或 false 时自动过滤后端下发的 /cloud', async () => {
    state.isFrontendMode = false
    state.info = { roles: ['R_SUPER'], cloudEnabled: false }
    state.fetchMenus.mockResolvedValue(sampleBackendMenusWithCloud())

    const menus = await new MenuProcessor().getMenuList()
    expect(menus.some((m) => m.path === '/cloud')).toBe(false)
  })

  it('前端模式：cloudEnabled 为 false 时过滤 /cloud', async () => {
    state.isFrontendMode = true
    state.info = { roles: ['R_SUPER'], cloudEnabled: false }

    const menus = await new MenuProcessor().getMenuList()
    expect(menus.some((m) => m.path === '/cloud')).toBe(false)
  })

  it('后端模式：cloudEnabled:true 且具备管理员角色但后端菜单无 /cloud 时自动注入 cloudRoutes', async () => {
    state.isFrontendMode = false
    state.info = { roles: ['R_ADMIN'], cloudEnabled: true }
    state.fetchMenus.mockResolvedValue(sampleBackendMenus())

    const menus = await new MenuProcessor().getMenuList()
    const cloud = menus.find((m) => m.path === '/cloud')
    expect(cloud).toBeDefined()
    expect(cloud?.children?.map((c) => c.path)).toEqual([
      '/cloud/overview',
      '/cloud/traffic',
      '/cloud/security',
      '/cloud/observability'
    ])
  })

  it('后端模式：cloudEnabled:true 且 roles 含 admin 时自动注入', async () => {
    state.isFrontendMode = false
    state.info = { roles: ['admin'], cloudEnabled: true }
    state.fetchMenus.mockResolvedValue(sampleBackendMenus())

    const menus = await new MenuProcessor().getMenuList()
    expect(menus.some((m) => m.path === '/cloud')).toBe(true)
  })

  it('后端模式：cloudEnabled:true 且 buttons 含 sys:cloud:view 或 * 时自动注入', async () => {
    state.isFrontendMode = false
    state.fetchMenus.mockResolvedValue(sampleBackendMenus())

    state.info = { roles: ['R_USER'], buttons: ['sys:cloud:view'], cloudEnabled: true }
    let menus = await new MenuProcessor().getMenuList()
    expect(menus.some((m) => m.path === '/cloud')).toBe(true)

    state.info = { roles: ['R_USER'], buttons: ['*'], cloudEnabled: true }
    menus = await new MenuProcessor().getMenuList()
    expect(menus.some((m) => m.path === '/cloud')).toBe(true)
  })

  it('后端模式：cloudEnabled:true 且普通用户无管理员角色/权限时不注入', async () => {
    state.isFrontendMode = false
    state.info = { roles: ['R_USER'], buttons: ['sys:user:list'], cloudEnabled: true }
    state.fetchMenus.mockResolvedValue(sampleBackendMenus())

    const menus = await new MenuProcessor().getMenuList()
    expect(menus.some((m) => m.path === '/cloud')).toBe(false)
  })

  it('后端模式：后端菜单已含 /cloud 时不重复注入且对齐静态名称/标题', async () => {
    state.isFrontendMode = false
    state.info = { roles: ['R_SUPER'], cloudEnabled: true }
    state.fetchMenus.mockResolvedValue(sampleBackendMenusWithCloud())

    const menus = await new MenuProcessor().getMenuList()
    const cloudEntries = menus.filter((m) => m.path === '/cloud')
    expect(cloudEntries).toHaveLength(1)
    expect(cloudEntries[0].name).toBe('Cloud')
    expect(cloudEntries[0].meta.title).toBe('menus.cloud.title')
    expect(cloudEntries[0].children?.[0].meta.title).toBe('menus.cloud.overview')
  })

  it('前端模式：cloudEnabled:true 且有管理员角色时保留 /cloud', async () => {
    state.isFrontendMode = true
    state.info = { roles: ['R_SUPER'], cloudEnabled: true }

    const menus = await new MenuProcessor().getMenuList()
    expect(menus.some((m) => m.path === '/cloud')).toBe(true)
  })

  it('前端模式：cloudEnabled:true 但仅普通角色无权限时不显示 /cloud', async () => {
    state.isFrontendMode = true
    state.info = { roles: ['R_USER'], buttons: [], cloudEnabled: true }

    const menus = await new MenuProcessor().getMenuList()
    expect(menus.some((m) => m.path === '/cloud')).toBe(false)
  })
})
