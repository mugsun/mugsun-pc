import { expect, it, vi } from 'vitest'
import { createApp, defineComponent, h, nextTick, onUnmounted, reactive, ref } from 'vue'
import { createMemoryHistory, createRouter } from 'vue-router'
import { createPinia, defineStore } from 'pinia'
import ArtPageContent from '@/components/core/layouts/art-page-content/index.vue'
import { advanceSessionEpoch } from '@/utils/sessionEpoch'
import { bindSessionTenant, getSessionScope, transitionSessionScope } from '@/utils/sessionScope'

const user = reactive({ authState: 'authenticated', info: { tenantId: 't-1' } })
vi.mock('@/store/modules/user', () => ({ useUserStore: () => user }))
vi.mock('@/store/modules/setting', () => ({
  useSettingStore: defineStore('setting', {
    state: () => ({ pageTransition: '', containerWidth: '100%', refresh: false })
  })
}))
vi.mock('@/store/modules/worktab', () => ({
  useWorktabStore: defineStore('worktab', { state: () => ({ keepAliveExclude: [] }) })
}))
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

async function mountPage(keepAlive: boolean) {
  user.info.tenantId = 't-1'
  transitionSessionScope({ reason: 'login' })
  const unmounted = vi.fn()
  const page = defineComponent({
    setup() {
      const count = ref(0)
      onUnmounted(() => unmounted())
      return () => h('button', { onClick: () => count.value++ }, String(count.value))
    }
  })
  const router = createRouter({
    history: createMemoryHistory(),
    routes: ['/', '/orders'].map((path) => ({
      path,
      component: page,
      meta: { keepAlive, isFullPage: true }
    }))
  })
  const host = document.createElement('div')
  const app = createApp(ArtPageContent).use(createPinia()).use(router)
  const warnings = vi.fn()
  app.config.warnHandler = (message) => warnings(message)
  app.component('ArtFestivalTextScroll', () => null)
  await router.isReady()
  app.mount(host)
  return { app, host, router, unmounted, warnings }
}

it('非缓存页仅切换 query 或 hash 保留状态，换代和直接切租户均重挂载', async () => {
  const { app, host, router, unmounted, warnings } = await mountPage(false)
  const button = () => host.querySelector('button')!
  try {
    const first = button()
    first.click()
    await router.push('/?q=v1')
    await router.push('/?q=v1#v2')
    expect(button()).toBe(first)
    expect(first.textContent).toBe('1')
    expect(unmounted).not.toHaveBeenCalled()

    advanceSessionEpoch()
    await nextTick()
    const second = button()
    expect(unmounted).toHaveBeenCalledTimes(1)
    expect(second).not.toBe(first)
    expect(second.textContent).toBe('0')

    second.click()
    await nextTick()
    expect(second.textContent).toBe('1')
    const scope = getSessionScope()
    user.info.tenantId = 't-2'
    await nextTick()
    expect(getSessionScope()).toBe(scope)
    expect(unmounted).toHaveBeenCalledTimes(2)
    expect(button()).not.toBe(second)
    expect(button().textContent).toBe('0')
  } finally {
    app.unmount()
  }
  expect(warnings).not.toHaveBeenCalled()
})

it('同会话保留页面状态，切换会话或租户时销毁当前页和后台缓存', async () => {
  const { app, host, router, unmounted, warnings } = await mountPage(true)
  try {
    host.querySelector('button')!.click()
    await router.push('/orders')
    host.querySelector('button')!.click()
    await router.push('/')
    expect(host.textContent).toBe('1')
    expect(unmounted).not.toHaveBeenCalled()

    advanceSessionEpoch()
    await nextTick()
    expect(host.textContent).toBe('0')
    expect(unmounted).toHaveBeenCalledTimes(2)
    await router.push('/orders')
    expect(host.textContent).toBe('0')
    host.querySelector('button')!.click()
    await nextTick()
    expect(host.textContent).toBe('1')
    const current = getSessionScope()
    expect(bindSessionTenant(current.epoch, 't-1')).toBe('ok')
    await nextTick()
    expect(host.textContent).toBe('0')
    expect(unmounted).toHaveBeenCalledTimes(4)
    host.querySelector('button')!.click()
    await nextTick()
    expect(host.textContent).toBe('1')
    user.info.tenantId = 't-2'
    await nextTick()
    expect(current.isCurrent()).toBe(true)
    expect(host.textContent).toBe('0')
    expect(unmounted).toHaveBeenCalledTimes(5)
    transitionSessionScope({ reason: 'tenant-switch', tenantId: 't-2' })
    await nextTick()
    expect(unmounted).toHaveBeenCalledTimes(6)
  } finally {
    app.unmount()
  }
  expect(warnings).not.toHaveBeenCalled()
})
