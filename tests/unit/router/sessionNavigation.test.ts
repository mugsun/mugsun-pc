import { beforeEach, describe, expect, it, vi } from 'vitest'
import type { Router } from 'vue-router'
import { createApp, nextTick } from 'vue'
import { createPinia, setActivePinia } from 'pinia'
import { useUserStore } from '@/store/modules/user'
import SocialCallback from '@/views/auth/social-callback/index.vue'
import { setupAfterEachGuard } from '@/router/guards/afterEach'

const state = vi.hoisted(() => ({
  info: vi.fn(),
  bootstrap: vi.fn(),
  menus: vi.fn(),
  register: vi.fn(),
  setMenus: vi.fn(),
  registered: false,
  menuList: [] as unknown[],
  social: vi.fn(),
  twoFactor: vi.fn(),
  push: vi.fn(),
  hide: vi.fn(),
  connect: vi.fn(),
  identify: vi.fn()
}))
vi.mock('@/utils/socket', () => ({ connectMessageSocket: state.connect }))
vi.mock('@/api/auth', () => ({
  fetchGetUserInfo: state.info,
  fetchSocialLogin: state.social,
  fetchTwoFactor: state.twoFactor
}))
vi.mock('@/utils/crypto/transportKey', () => ({
  ensureTransportKey: state.bootstrap,
  clearTransportKey: vi.fn()
}))
vi.mock('@/router', () => ({ router: { push: state.push } }))
vi.mock('vue-router', () => ({
  useRouter: () => ({ push: state.push }),
  useRoute: () => ({ query: { source: 'test', state: 'test', code: 'test' } })
}))
vi.mock('@/utils/security/socialFlow', () => ({ takeSocialFlow: () => 'login' }))
vi.mock('@/components/core/views/login/AuthBrandLogo.vue', () => ({ default: () => null }))
vi.mock('@/components/core/views/login/AuthTopBar.vue', () => ({ default: () => null }))
vi.mock('@/components/core/others/art-ambient-backdrop/index.vue', () => ({ default: () => null }))
vi.mock('element-plus', () => ({
  ElMessage: { success: vi.fn() },
  ElMessageBox: { prompt: async () => ({ value: 'demo' }) }
}))
vi.mock('vue-i18n', () => ({ useI18n: () => ({ t: (key: string) => key }) }))
vi.mock('@/locales', () => ({ setAppLocale: vi.fn() }))
vi.mock('@/utils/http', () => ({ cancelPendingRequests: vi.fn() }))
vi.mock('@/utils/lock/lockSecret', () => ({ clearLockSecret: vi.fn() }))
vi.mock('@/utils/sys/tab-sync', () => ({}))
vi.mock('@/store/modules/topMenu', () => ({ useTopMenuStore: () => ({ reset: vi.fn() }) }))
vi.mock('@/store/modules/dict', () => ({ useDictStore: () => ({ clear: vi.fn() }) }))
vi.mock('@/store/modules/message', () => ({ useMessageStore: () => ({ reset: vi.fn() }) }))
vi.mock('@/store/modules/setting', () => ({
  useSettingStore: () => ({ setWatermarkLocked: vi.fn(), setWatermarkVisible: vi.fn() })
}))
vi.mock('@/store/modules/menu', () => ({
  useMenuStore: () => ({
    menuList: state.menuList,
    setMenuList: state.setMenus,
    addRemoveRouteFns: vi.fn(),
    removeAllDynamicRoutes: vi.fn(),
    setHomePath: vi.fn()
  })
}))
vi.mock('@/store/modules/worktab', () => ({
  useWorktabStore: () => ({ validateWorktabs: vi.fn(), clearAll: vi.fn() })
}))
vi.mock('@/plugins/track', () => ({ trackIdentify: state.identify, trackReset: vi.fn() }))
vi.mock('@/utils/ui', () => ({ loadingService: { showLoading: vi.fn(), hideLoading: state.hide } }))
vi.mock('@/utils/navigation', () => ({ setWorktab: vi.fn() }))
vi.mock('@/utils/router', () => ({ setPageTitle: vi.fn() }))
vi.mock('@/utils/http/error', () => ({ isHttpError: () => false }))
vi.mock('@/hooks/core/useCommon', () => ({
  useCommon: () => ({ homePath: { value: '/' }, scrollToTop: vi.fn() })
}))
vi.mock('@/router/core', () => ({
  RouteRegistry: class {
    isRegistered = () => state.registered
    unregister = () => {
      state.registered = false
    }
    register = state.register
    getRemoveRouteFns = () => []
  },
  MenuProcessor: class {
    getMenuList = state.menus
    getForceChangePasswordMenuList = (path: string) => [{ path }]
    validateMenuList = (list: unknown[]) => list.length > 0
  },
  IframeRouteManager: { getInstance: () => ({ save: vi.fn(), clear: vi.fn() }) },
  RoutePermissionValidator: { validatePath: () => ({ hasPermission: true }) }
}))

import {
  getPendingLoading,
  getRouteInitFailed,
  resetRouteInitState,
  setupBeforeEachGuard
} from '@/router/guards/beforeEach'

describe('首次导航', () => {
  const before = vi.fn()
  const visit = (path = '/dashboard/console', name = 'Console') =>
    before.mock.calls[0][0]({ path, name, matched: [] }, { path: '/', matched: [] })

  beforeEach(() => {
    setActivePinia(createPinia())
    useUserStore().isLogin = true
    state.registered = false
    state.menuList = []
    state.setMenus.mockImplementation((list) => {
      state.menuList = list
    })
    state.register.mockImplementation(() => {
      state.registered = true
    })
    resetRouteInitState()
    setupBeforeEachGuard({ beforeEach: before } as unknown as Router)
    state.info.mockResolvedValue({ needChangePassword: false })
    state.menus.mockResolvedValue([{ path: '/dashboard/console' }])
  })

  it('后置守卫只为导航成功且身份已就绪的账号建连，旧 nextTick 不能关掉新加载层', async () => {
    const after = vi.fn()
    setupAfterEachGuard({ afterEach: after } as unknown as Router)
    const finish = (failure?: Error) =>
      after.mock.calls[0][0]({ path: '/dashboard/console' }, { path: '/', matched: [] }, failure)
    const user = useUserStore()
    user.setToken('first')
    finish()
    expect(state.connect).not.toHaveBeenCalled()
    state.info.mockResolvedValueOnce({ userId: 1 })
    await visit()
    finish(new Error('cancelled'))
    expect(state.connect).not.toHaveBeenCalled()
    finish()
    expect(state.connect).toHaveBeenCalledOnce()
    user.startSession('second')
    const hides = state.hide.mock.calls.length
    state.info.mockResolvedValueOnce({ userId: 2, needChangePassword: true })
    await visit()
    expect(state.hide).toHaveBeenCalledTimes(hides)
    expect(getPendingLoading()).toBe(true)
    finish()
    await nextTick()
    expect(state.connect).toHaveBeenCalledOnce()
    expect(getPendingLoading()).toBe(false)
  })

  it('强制改密跳过传输密钥与普通菜单，空套餐也可进入个人中心', async () => {
    state.info.mockResolvedValue({ needChangePassword: true, menus: [] })
    expect(await visit()).toEqual({ path: '/system/user-center', replace: true })
    expect(state.bootstrap).not.toHaveBeenCalled()
    expect(state.menus).not.toHaveBeenCalled()
    expect(state.register).toHaveBeenCalledWith([{ path: '/system/user-center' }])
  })

  it('正常登录仍初始化传输密钥并注册业务菜单', async () => {
    expect(await visit()).toMatchObject({ path: '/dashboard/console' })
    expect(state.bootstrap).toHaveBeenCalledWith(true, { silent: true })
    expect(state.menus).toHaveBeenCalledTimes(1)
    expect(state.register).toHaveBeenCalledTimes(1)
  })

  it('菜单接口失败进入 500，从错误页返回首页时允许重试', async () => {
    vi.spyOn(console, 'error').mockImplementation(() => {})
    state.menus.mockRejectedValueOnce(new Error('offline'))
    expect(await visit()).toEqual({ name: 'Exception500', replace: true })
    expect(getRouteInitFailed()).toBe(true)
    const retry = await before.mock.calls[0][0](
      { path: '/', matched: [] },
      { name: 'Exception500', path: '/500', matched: [{}] }
    )
    expect(retry).toMatchObject({ path: '/' })
    expect(getRouteInitFailed()).toBe(false)
    expect(state.menus).toHaveBeenCalledTimes(2)
  })

  it('合法空树只进入一次 403，不注册、不进 500、返回首页可重新拉取', async () => {
    state.menus.mockResolvedValueOnce([])
    expect(await visit()).toEqual({ name: 'Exception403', replace: true })
    expect(state.setMenus).toHaveBeenCalledWith([])
    expect(state.register).not.toHaveBeenCalled()
    expect(getRouteInitFailed()).toBe(false)
    expect(await visit('/403', 'Exception403')).toBeUndefined()
    expect(state.info).toHaveBeenCalledTimes(1)
    expect(await visit('/')).toMatchObject({ path: '/' })
    expect(state.menus).toHaveBeenCalledTimes(2)
  })

  it.each([true, false])(
    '社交登录直接换号会撤销已有菜单并重取身份，二次验证=%s',
    async (twoFactor) => {
      vi.useFakeTimers()
      const user = useUserStore()
      user.setToken('first', 'old')
      state.info.mockResolvedValueOnce({ userId: 1 })
      await visit()
      expect(state.registered).toBe(true)
      expect(state.menuList).toHaveLength(1)
      state.social.mockResolvedValue({ twoFactorRequired: twoFactor, token: 'second' })
      state.twoFactor.mockResolvedValue({ token: 'verified' })
      const app = createApp(SocialCallback)
      app.component('ElResult', () => null)
      app.component('ElButton', () => null)
      try {
        app.mount(document.createElement('div'))
        await vi.advanceTimersByTimeAsync(600)
        expect(state.push).toHaveBeenCalledWith('/')
        expect(user.accessToken).toBe(twoFactor ? 'verified' : 'second')
        expect(user.refreshToken).toBe('')
        expect(user.info).toEqual({})
        expect(state.registered).toBe(false)
        expect(state.menuList).toEqual([])
        state.info.mockResolvedValueOnce({ userId: 2, needChangePassword: twoFactor, menus: [] })
        state.menus.mockResolvedValueOnce([])
        expect(await visit('/')).toEqual(
          twoFactor
            ? { path: '/system/user-center', replace: true }
            : { name: 'Exception403', replace: true }
        )
        expect(state.info).toHaveBeenCalledTimes(2)
        expect(state.identify).toHaveBeenLastCalledWith(2)
        expect(state.menuList).toEqual(twoFactor ? [{ path: '/system/user-center' }] : [])
      } finally {
        app.unmount()
        vi.useRealTimers()
        state.menus.mockReset()
      }
    }
  )

  it.each(['identity', 'bootstrap', 'menu'])('旧 %s 成功晚到无法提交或注册', async (phase) => {
    const pending = Promise.withResolvers<unknown>()
    const step = { identity: state.info, bootstrap: state.bootstrap, menu: state.menus }[phase]
    step.mockReturnValueOnce(pending.promise)
    const old = visit()
    await vi.waitFor(() => expect(step).toHaveBeenCalledOnce())
    const user = useUserStore()
    user.startSession('next')
    state.info.mockResolvedValueOnce({ userId: 2, needChangePassword: true })
    await visit()
    const hides = state.hide.mock.calls.length
    pending.resolve(phase === 'menu' ? [{ path: '/old' }] : { userId: 1 })
    expect(await old).toBe(false)
    expect(user.info.userId).toBe(2)
    expect(state.register).toHaveBeenCalledTimes(1)
    expect(state.menuList).toEqual([{ path: '/system/user-center' }])
    expect(state.hide).toHaveBeenCalledTimes(hides)
    expect(getRouteInitFailed()).toBe(false)
    if (phase === 'identity') expect(state.identify).not.toHaveBeenCalledWith(1)
  })

  it('旧取消不得释放新导航的加载锁，或将新会话的 403 改成 500', async () => {
    const first = Promise.withResolvers<unknown>()
    const second = Promise.withResolvers<unknown>()
    const active = Promise.withResolvers<unknown>()
    state.info
      .mockReturnValueOnce(first.promise)
      .mockReturnValueOnce(second.promise)
      .mockReturnValueOnce(active.promise)
    const old = visit()
    useUserStore().startSession('second')
    const middle = visit()
    useUserStore().startSession('third')
    const current = visit()
    const hides = state.hide.mock.calls.length
    first.reject(new Error('cancelled'))
    expect(await old).toBe(false)
    await nextTick()
    expect(getPendingLoading()).toBe(true)
    expect(state.hide).toHaveBeenCalledTimes(hides)
    expect(await visit()).toBe(false)
    state.menus.mockResolvedValueOnce([])
    active.resolve({ userId: 3 })
    expect(await current).toEqual({ name: 'Exception403', replace: true })
    second.reject(new Error('cancelled'))
    expect(await middle).toBe(false)
    expect(getRouteInitFailed()).toBe(false)
    expect(getPendingLoading()).toBe(false)
  })
})
