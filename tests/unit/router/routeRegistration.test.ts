import { beforeEach, expect, it, vi } from 'vitest'
import { createMemoryHistory, createRouter, type RouteRecordRaw } from 'vue-router'
import { createPinia, setActivePinia } from 'pinia'
import { RouteRegistry } from '@/router/core/RouteRegistry'
import { IframeRouteManager } from '@/router/core/IframeRouteManager'
import { useMenuStore } from '@/store/modules/menu'

vi.mock('@/router', () => ({ HOME_PAGE_PATH: '' }))
vi.mock('@/utils', () => import('@/utils/navigation/route'))

beforeEach(() => {
  setActivePinia(createPinia())
  sessionStorage.clear()
  IframeRouteManager.getInstance().clear()
})

function setup() {
  const router = createRouter({
    history: createMemoryHistory(),
    routes: [{ name: 's1', path: '/s1', component: {} }]
  })
  const menus = useMenuStore()
  const frames = IframeRouteManager.getInstance()
  const registry = new RouteRegistry(router)
  const routes = ['u-a', 'u-b', 'v1'].map((name) => ({
    name,
    path: '/' + name,
    meta: { title: 'v1', isIframe: true }
  }))
  return { router, registry, menus, frames, routes }
}

it('第三次注册抛错时按逆序还原路由与 iframe，再次注册成功', () => {
  const { router, registry, menus, frames, routes } = setup()
  const snapshot = router.getRoutes()
  const removed: number[] = []
  const add = router.addRoute.bind(router)
  let count = 0
  vi.spyOn(router, 'addRoute').mockImplementation((config: RouteRecordRaw) => {
    const index = ++count
    expect(registry.isRegistered()).toBe(false)
    if (index === 3) throw new Error('v1')
    const remove = add(config)
    return () => {
      removed.push(index)
      remove()
    }
  })
  expect(() => registry.register(routes, menus)).toThrow('v1')
  expect(removed).toEqual([2, 1])
  expect(router.getRoutes()).toEqual(snapshot)
  expect(registry.isRegistered()).toBe(false)
  expect(registry.getRemoveRouteFns()).toEqual([])
  expect(menus.menuList).toEqual([])
  expect(menus.removeRouteFns).toEqual([])
  expect(frames.getAll()).toEqual([])
  expect(sessionStorage.getItem('iframeRoutes')).toBeNull()
  registry.register(routes, menus)
  expect(registry.isRegistered()).toBe(true)
  expect(routes.every((route) => router.hasRoute(route.name))).toBe(true)
  expect(menus.menuList).toEqual(routes)
  expect(frames.getAll()).toEqual(routes)
  expect(JSON.parse(sessionStorage.getItem('iframeRoutes')!)).toEqual(routes)
  registry.unregister()
  expect(router.getRoutes()).toEqual(snapshot)
})

it('addRoute 已经写入布局及子路由才抛错时仍然精确回滚', () => {
  const { router, registry, menus, frames, routes } = setup()
  const before = router.getRoutes()
  const add = router.addRoute.bind(router)
  let count = 0
  vi.spyOn(router, 'addRoute').mockImplementation((config: RouteRecordRaw) => {
    const remove = add(config)
    if (++count === 3) throw new Error('v1')
    return remove
  })
  expect(() => registry.register(routes, menus)).toThrow('v1')
  expect(router.getRoutes()).toEqual(before)
  expect(registry.getRemoveRouteFns()).toEqual([])
  expect(registry.isRegistered()).toBe(false)
  expect(menus.menuList).toEqual([])
  expect(frames.getAll()).toEqual([])
  registry.register(routes, menus)
  expect(routes.every(({ name }) => router.hasRoute(name))).toBe(true)
  registry.unregister()
  expect(router.getRoutes()).toEqual(before)
})

it('菜单发布中断时同时还原旧首页、菜单、内存和存储中的 iframe', () => {
  const { router, registry, menus, frames, routes } = setup()
  const snapshot = router.getRoutes()
  const previous = { path: '/s1', name: 's1', meta: { title: 's1' } }
  menus.setMenuList([previous])
  frames.add(previous)
  frames.save()
  const saved = sessionStorage.getItem('iframeRoutes')
  vi.spyOn(menus, 'addRemoveRouteFns').mockImplementationOnce(() => {
    expect(registry.isRegistered()).toBe(false)
    throw new Error('v1')
  })
  expect(() => registry.register(routes, menus)).toThrow('v1')
  expect(router.getRoutes()).toEqual(snapshot)
  expect(menus.menuList).toEqual([previous])
  expect(menus.getHomePath()).toBe('/s1')
  expect(menus.removeRouteFns).toEqual([])
  expect(frames.getAll()).toEqual([previous])
  expect(sessionStorage.getItem('iframeRoutes')).toBe(saved)
  expect(registry.isRegistered()).toBe(false)
})
