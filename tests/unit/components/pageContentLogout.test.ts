import { expect, it, vi } from 'vitest'
import { createApp, defineComponent, h, nextTick, onMounted, onUnmounted, ref } from 'vue'
import { createPinia, defineStore } from 'pinia'
import { createMemoryHistory, createRouter, RouterView } from 'vue-router'
import ArtPageContent from '@/components/core/layouts/art-page-content/index.vue'
import { useUserStore } from '@/store/modules/user'
import { router } from '@/router'

vi.mock('@/router', () => ({
  router: createRouter({ history: createMemoryHistory(), routes: [] })
}))
vi.mock('@/router/guards/beforeEach', () => ({ resetRouterState: vi.fn() }))
vi.mock('@/store/modules/setting', () => ({
  useSettingStore: defineStore('setting', {
    state: () => ({ pageTransition: '', containerWidth: '100%', refresh: false })
  })
}))
vi.mock('@/store/modules/worktab', () => ({
  useWorktabStore: defineStore('worktab', {
    state: () => ({ keepAliveExclude: [], current: {}, opened: [] }),
    actions: {
      clearAll() {
        this.$reset()
      }
    }
  })
}))
vi.mock('@/store/modules/menu', () => ({ useMenuStore: () => ({ setHomePath: vi.fn() }) }))
vi.mock('@/store/modules/topMenu', () => ({ useTopMenuStore: () => ({ reset: vi.fn() }) }))
vi.mock('@/store/modules/dict', () => ({ useDictStore: () => ({ clear: vi.fn() }) }))
vi.mock('@/store/modules/message', () => ({ useMessageStore: () => ({ reset: vi.fn() }) }))
vi.mock('@/utils/http', () => ({ cancelPendingRequests: vi.fn() }))
vi.mock('@/utils/sys/tab-sync', () => ({ broadcastTabEvent: vi.fn() }))
vi.mock('@/utils/crypto/transportKey', () => ({ clearTransportKey: vi.fn() }))
vi.mock('@/utils/lock/lockSecret', () => ({ clearLockSecret: vi.fn() }))
vi.mock('@/plugins/track', () => ({ trackReset: vi.fn() }))
vi.mock('@/hooks/core/useLayoutHeight', () => ({
  useAutoLayoutHeight: () => ({ containerMinHeight: ref('0px') })
}))
vi.mock('@/components/core/layouts/art-page-content/ArtErrorBoundary.vue', () => ({
  default: defineComponent({
    setup:
      (_, { slots }) =>
      () =>
        slots.default?.()
  })
}))

it.each(['/auth/login', '/privacy-policy', '/outside/iframe/v1'])(
  '匿名会话可在布局内显示公开页 %s，未知路径仍被拦住',
  async (path) => {
    const component = defineComponent({ render: () => h('span', 'v1') })
    const local = createRouter({
      history: createMemoryHistory(),
      routes: [
        { path, component, meta: { isFullPage: true } },
        { path: '/:pathMatch(.*)*', name: 'Exception404', component, meta: { isFullPage: true } }
      ]
    })
    const pinia = createPinia()
    const host = document.createElement('div')
    const app = createApp(ArtPageContent).use(pinia)
    app.component('ArtFestivalTextScroll', () => null)
    await local.push(path)
    app.use(local).mount(host)
    try {
      expect(useUserStore(pinia).authState).toBe('anonymous')
      expect(host.textContent).toBe('v1')
      await local.push('/u-a')
      await nextTick()
      expect(host.textContent).toBe('')
    } finally {
      app.unmount()
    }
  }
)

it.each([true, false])('登出到达登录页前后受保护页面只卸载一次，缓存=%s', async (keepAlive) => {
  const mounted = vi.fn()
  const unmounted = vi.fn()
  const page = defineComponent({
    setup() {
      onMounted(() => mounted())
      onUnmounted(() => unmounted())
      return () => h('button', 'v1')
    }
  })
  const removePage = router.addRoute({
    path: '/v1',
    component: ArtPageContent,
    children: [{ path: '', component: page, meta: { keepAlive, isFullPage: true } }]
  })
  const removeLogin = router.addRoute({
    path: '/auth/login',
    name: 'Login',
    component: () => Promise.resolve({ render: () => h('div', 's1') })
  })
  const entered = Promise.withResolvers<void>()
  const release = Promise.withResolvers<void>()
  const stop = router.beforeEach(async (to) => {
    if (to.name !== 'Login') return
    entered.resolve()
    await release.promise
  })
  const pinia = createPinia()
  const user = useUserStore(pinia)
  const host = document.createElement('div')
  const app = createApp(RouterView).use(pinia)
  app.component('ArtFestivalTextScroll', () => null)
  try {
    user.startSession('tok-a')
    await router.push('/v1')
    app.use(router).mount(host)
    expect(user.authState).toBe('restoring')
    expect(mounted).not.toHaveBeenCalled()
    user.setUserInfo({
      userId: 1,
      userName: 'u-a',
      tenantId: 't-1',
      roles: [],
      buttons: [],
      email: ''
    })
    await nextTick()
    expect(mounted).toHaveBeenCalledOnce()
    const logout = user.logOut({ broadcast: false, revokeRemote: false })
    expect(user.authState).toBe('terminating')
    expect(user.isLogin).toBe(false)
    await entered.promise
    await nextTick()
    expect(router.currentRoute.value.path).toBe('/v1')
    expect(user.authState).toBe('terminating')
    expect(host.querySelector('button')).toBeNull()
    expect(unmounted).toHaveBeenCalledOnce()
    expect(mounted).toHaveBeenCalledOnce()
    release.resolve()
    await logout
    await nextTick()
    expect(router.currentRoute.value.name).toBe('Login')
    expect(host.textContent).toBe('s1')
    expect(user.authState).toBe('anonymous')
    expect(mounted).toHaveBeenCalledOnce()
    expect(unmounted).toHaveBeenCalledOnce()
  } finally {
    release.resolve()
    app.unmount()
    stop()
    removePage()
    removeLogin()
  }
})
