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

import { createMemoryHistory, createRouter } from 'vue-router'
import { MenuProcessor } from '@/router/core/MenuProcessor'
import { RouteRegistry } from '@/router/core/RouteRegistry'
import { RouteValidator } from '@/router/core/RouteValidator'
import { asyncRoutes } from '@/router/routes/asyncRoutes'
import { availableModules } from '@/router/modules/availability'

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

describe.each([true, false])('套餐菜单（isFrontendMode=%s）', (frontend) => {
  beforeEach(() => {
    state.isFrontendMode = frontend
    state.info = { roles: ['R_SUPER'], cloudEnabled: true }
    state.fetchMenus.mockReset().mockResolvedValue(sampleBackendMenus())
  })

  it.each([undefined, null])('menus=%s 保留原有权限与 Cloud 兼容菜单', async (menus) => {
    state.info.menus = menus
    const list = await new MenuProcessor().getMenuList()
    expect(list.some((item) => item.path === '/system')).toBe(true)
    expect(list.some((item) => item.path === '/cloud')).toBe(true)
  })

  it('空名单不取菜单，零交集或只命中目录不回退', async () => {
    state.info.menus = []
    expect(await new MenuProcessor().getMenuList()).toEqual([])
    expect(state.fetchMenus).not.toHaveBeenCalled()
    for (const name of ['NotInTree', 'System']) {
      state.info.menus = [name]
      expect(await new MenuProcessor().getMenuList()).toEqual([])
    }
  })

  it('部分命中只保留该叶子及必要的目录，不额外注入 Cloud', async () => {
    state.info.menus = ['User']
    const list = await new MenuProcessor().getMenuList()
    expect(list.map((item) => item.path)).toEqual(['/system'])
    expect(list[0].redirect).toBe('/system/user')
    expect(list[0].children?.map((child) => child.name)).toEqual(['User'])
  })
})

it('后端空树和请求失败均不回退静态树，失败保留异常', async () => {
  state.isFrontendMode = false
  state.info = { roles: ['R_SUPER'], cloudEnabled: true, menus: null }
  state.fetchMenus.mockResolvedValueOnce([]).mockRejectedValueOnce(new Error('offline'))
  const processor = new MenuProcessor()
  expect(await processor.getMenuList()).toEqual([])
  await expect(processor.getMenuList()).rejects.toThrow('offline')
})

describe('裁剪后菜单、模块标志和路由注册一致', () => {
  const optional = (name: string, page: string) => ({
    path: '/' + name,
    name,
    component: '/index/index',
    meta: { title: name },
    children: [
      { path: page, name: page, component: '/' + name + '/' + page, meta: { title: page } }
    ]
  })
  const raw = () => [
    optional('gis', 'workspace'),
    optional('track', 'overview'),
    ...sampleBackendMenus()
  ]
  it.each([
    [true, true],
    [true, false],
    [false, true],
    [false, false]
  ])('后端仍下发两个模块，GIS=%s Track=%s', async (gis, track) => {
    state.info = { gisEnabled: true, trackEnabled: true }
    state.isFrontendMode = false
    state.fetchMenus.mockResolvedValueOnce(raw())
    const installed = [...asyncRoutes]
    const routes = installed.filter(
      (route) => (gis || route.path !== '/gis') && (track || route.path !== '/track')
    )
    asyncRoutes.splice(0, asyncRoutes.length, ...routes)
    try {
      const expectedGis = routes.some((r) => r.path === '/gis')
      const expectedTrack = routes.some((r) => r.path === '/track')
      expect(availableModules(state.info)).toMatchObject({ gis: expectedGis, track: expectedTrack })
      const list = await new MenuProcessor().getMenuList()
      expect(list.some((r) => r.path === '/gis')).toBe(expectedGis)
      expect(list.some((r) => r.path === '/track')).toBe(expectedTrack)
      const router = createRouter({ history: createMemoryHistory(), routes: [] })
      const registry = new RouteRegistry(router)
      registry.register(list)
      expect(router.hasRoute('GisWorkspace')).toBe(expectedGis)
      expect(router.hasRoute('TrackOverview')).toBe(expectedTrack)
      expect(router.hasRoute('User')).toBe(true)
      registry.unregister()
    } finally {
      asyncRoutes.splice(0, asyncRoutes.length, ...installed)
    }
  })

  it.each([true, false])(
    '服务开关关闭或缺省时禁用，包括非标准路径引用的组件（前端模式 %s）',
    async (frontend) => {
      state.info = { roles: ['R_SUPER'], gisEnabled: false }
      state.isFrontendMode = frontend
      const menus = raw()
      menus[2].children.push({
        path: 'alias',
        name: 'Alias',
        component: '/track/overview',
        meta: { title: 'alias' }
      })
      state.fetchMenus.mockResolvedValue(menus)
      const list = await new MenuProcessor().getMenuList()
      expect(list.some((m) => ['/gis', '/track'].includes(m.path))).toBe(false)
      expect(
        list.find((m) => m.path === '/system')?.children?.some((c) => c.name === 'Alias')
      ).toBe(false)
    }
  )
})

describe('后端空目录与真正的叶子', () => {
  beforeEach(() => {
    state.isFrontendMode = false
    state.info = {}
    state.fetchMenus.mockReset()
  })

  const folder = { path: 'folder', name: 'Folder', meta: { title: '目录' }, children: [] }
  const root = sampleBackendMenus()[0]

  it.each([undefined, ['System', 'Folder']])(
    '空根目录、嵌套空目录均被清理，套餐 %j',
    async (menus) => {
      state.info = { menus }
      for (const children of [
        [],
        [folder],
        [{ ...folder, children: [{ ...folder, path: 'nested' }] }]
      ]) {
        state.fetchMenus.mockResolvedValueOnce([{ ...root, children }])
        expect(await new MenuProcessor().getMenuList()).toEqual([])
      }
    }
  )

  it('多级目录最后一个页面被套餐过滤时，重算默认跳转至可用页面', async () => {
    state.info = { menus: ['System', 'Folder', 'User'] }
    const removed = { path: 'old', name: 'Old', component: '/system/old', meta: { title: 'old' } }
    state.fetchMenus.mockResolvedValueOnce([
      {
        ...root,
        redirect: '/system/folder/second/old',
        children: [
          { ...folder, children: [{ ...folder, path: 'second', children: [removed] }] },
          { ...root.children[0], children: [] }
        ]
      }
    ])
    const list = await new MenuProcessor().getMenuList()
    expect(list[0].redirect).toBe('/system/user')
    expect(list[0].children?.map((item) => item.name)).toEqual(['User'])
    expect(new RouteValidator().validate(list).errors).toEqual([])
  })

  it('外链、iframe、页面即便 children 为空仍是合法叶子，目录和空白组件不保留', async () => {
    const children = [
      folder,
      { ...folder, name: 'Blank', component: '  ' },
      {
        ...folder,
        path: 'link',
        name: 'Link',
        meta: { title: 'link', link: 'https://example.org' }
      },
      { ...folder, path: 'frame', name: 'Frame', meta: { title: 'frame', isIframe: true } },
      { ...root.children[0], children: [] }
    ]
    state.fetchMenus.mockResolvedValueOnce([{ ...root, children }])
    const list = await new MenuProcessor().getMenuList()
    expect(list[0].children?.map((item) => item.name)).toEqual(['Link', 'Frame', 'User'])
    expect(list[0].redirect).toBe('/system/user')
    expect(new RouteValidator().validate(list).valid).toBe(true)
  })
})
