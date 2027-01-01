import { beforeEach, expect, it, vi } from 'vitest'
import { createMemoryHistory, createRouter } from 'vue-router'
import { createPinia, setActivePinia } from 'pinia'
import { setupAfterEachGuard } from '@/router/guards/afterEach'
import { setupBeforeEachGuard } from '@/router/guards/beforeEach'
import { useWorktabStore } from '@/store/modules/worktab'
import NProgress from 'nprogress'

const progress = vi.hoisted(() => ({ active: false }))
vi.mock('nprogress', () => ({
  default: {
    start: vi.fn(() => {
      progress.active = true
    }),
    done: vi.fn(() => {
      progress.active = false
    })
  }
}))
vi.mock('@/router', () => ({ router: {} }))
vi.mock('@/router/core', () => ({
  RouteRegistry: class {
    isRegistered = () => true
  },
  MenuProcessor: class {}
}))
vi.mock('@/utils/navigation', () => import('@/utils/navigation/worktab'))
vi.mock('@/config', () => ({ default: { systemInfo: { name: 'v1' } } }))
vi.mock('@/hooks/core/useCommon', () => ({
  useCommon: () => ({ scrollToTop: vi.fn(), homePath: { value: '/v1' } })
}))
vi.mock('@/hooks/core/useFormDirtyGuard', () => ({ hasGlobalDirtyForm: vi.fn() }))
vi.mock('@/store/modules/user', () => ({ useUserStore: () => ({ isLogin: true }) }))
vi.mock('@/store/modules/setting', () => ({
  useSettingStore: () => ({ showNprogress: true, showWorkTab: true })
}))
vi.mock('@/store/modules/menu', () => ({ useMenuStore: () => ({ menuList: [{}] }) }))
vi.mock('@/locales', () => ({ default: {}, $t: (key: string) => key }))
vi.mock('@/utils/socket', () => ({ ensureMessageSocket: vi.fn() }))
vi.mock('@/utils/ui', () => ({ loadingService: { hideLoading: vi.fn() } }))
vi.mock('@/utils/crypto/transportKey', () => ({}))
vi.mock('@/plugins/track', () => ({}))
vi.mock('@/api/auth', () => ({}))
vi.mock('@/utils/http/error', () => ({}))

beforeEach(() => {
  setActivePinia(createPinia())
  document.title = ''
  progress.active = false
})

it('懒加载被超越后失败，地址、标题和标签只提交获胜的导航', async () => {
  const started = Promise.withResolvers<void>()
  const deferred = Promise.withResolvers<never>()
  const router = createRouter({
    history: createMemoryHistory(),
    routes: [
      { path: '/v1', name: 'v1', component: {}, meta: { title: 'v1' } },
      {
        path: '/u-a',
        name: 'u-a',
        meta: { title: 'u-a' },
        component: () => {
          started.resolve()
          return deferred.promise
        }
      },
      { path: '/u-b', name: 'u-b', component: {}, meta: { title: 'u-b' } }
    ]
  })
  setupBeforeEachGuard(router)
  setupAfterEachGuard(router)
  const tabs = useWorktabStore()
  await router.push('/v1')
  const late = router.push('/u-a')
  await started.promise
  expect(progress.active).toBe(true)
  expect(document.title).toBe('v1 - v1')
  expect(tabs.current.path).toBe('/v1')
  await router.push('/u-b')
  expect(progress.active).toBe(false)
  vi.mocked(NProgress.done).mockClear()
  deferred.reject(new Error('v1'))
  await expect(late).rejects.toThrow('v1')
  expect(NProgress.done).toHaveBeenCalledOnce()
  expect(progress.active).toBe(false)
  expect(router.currentRoute.value.fullPath).toBe('/u-b')
  expect(router.options.history.location).toBe('/u-b')
  expect(document.title).toBe('u-b - v1')
  expect(tabs.current.path).toBe('/u-b')
  expect(tabs.opened.map((tab) => tab.path)).toEqual(['/v1', '/u-b'])
  router.beforeEach(() => false)
  await router.push('/v1')
  expect(progress.active).toBe(false)
  expect(tabs.current.path).toBe('/u-b')
  expect(document.title).toBe('u-b - v1')
})

it('加载失败即使没有后续导航也会关闭进度条', async () => {
  const router = createRouter({
    history: createMemoryHistory(),
    routes: [{ path: '/v1', component: () => Promise.reject(new Error('v1')) }]
  })
  setupBeforeEachGuard(router)
  setupAfterEachGuard(router)
  await expect(router.push('/v1')).rejects.toThrow('v1')
  expect(NProgress.start).toHaveBeenCalledOnce()
  expect(NProgress.done).toHaveBeenCalledOnce()
  expect(progress.active).toBe(false)
  expect(useWorktabStore().opened).toEqual([])
  expect(document.title).toBe('')
})
