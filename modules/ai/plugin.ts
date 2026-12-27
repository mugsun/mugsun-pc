import { createApp, h, ref, watch } from 'vue'
import ElementPlus from 'element-plus'
import { router } from '@/router'
import { hasPerm } from '@/utils/permission'
import { useUserStore } from '@/store/modules/user'
import i18n from '@/locales'
import { bindElementLocale } from '@/locales/element'
import AiDrawerHost from './views/shared/AiDrawerHost.vue'

let mounted = false
const visible = ref(false)
const allowed = ref(false)
const routeSuppressed = ref(false)

const SUPPRESSED_ROUTE_RE = /\/auth(\/|$)|\/login(\b|$)|\/ai\/assistant(\/|$|\?)/i

function isSuppressedRoute(path?: string): boolean {
  if (typeof path === 'string' && path) {
    return SUPPRESSED_ROUTE_RE.test(path)
  }
  const current = router.currentRoute.value
  if (current.matched.length > 0 && current.fullPath) {
    return SUPPRESSED_ROUTE_RE.test(current.fullPath)
  }
  if (typeof window === 'undefined') return false
  const raw = `${window.location.hash || ''}${window.location.pathname || ''}`
  return SUPPRESSED_ROUTE_RE.test(raw)
}

function syncRouteSuppression(path?: string): void {
  routeSuppressed.value = isSuppressedRoute(path)
  if (routeSuppressed.value) visible.value = false
}

/** 打开全局 AI 助手抽屉（无权限或未登录时 no-op） */
export function openAiAssistantDrawer(): void {
  const userStore = useUserStore()
  if (!userStore.isLogin || !hasPerm('ai:assistant:chat')) return
  visible.value = true
}

function refreshAllowed(isLogin?: boolean) {
  const userStore = useUserStore()
  const loggedIn = isLogin ?? userStore.isLogin
  syncRouteSuppression()
  allowed.value = Boolean(loggedIn) && hasPerm('ai:assistant:chat')
  if (!allowed.value || routeSuppressed.value) visible.value = false
}

/** 挂载顶栏 AI 助手入口钮（Teleport 至 #art-header-ai-slot）+ 全局抽屉；仅已登录且持 ai:assistant:chat 且非登录/AI 助手页时显示 */
export function setupAi(): void {
  if (mounted || typeof document === 'undefined') return
  mounted = true
  refreshAllowed()
  // Vue Router push/replace 使用 history.pushState，不触发 hashchange；挂 afterEach 确保登录后立即挂载入口钮
  router.afterEach((to) => {
    syncRouteSuppression(to.fullPath || to.path)
  })
  window.addEventListener('hashchange', () => syncRouteSuppression())
  window.addEventListener('popstate', () => syncRouteSuppression())
  const el = document.createElement('div')
  el.id = 'mugsun-ai-drawer-host'
  document.body.appendChild(el)
  const drawerApp = createApp({
    setup() {
      const userStore = useUserStore()
      watch(
        () => [userStore.isLogin, userStore.getUserInfo?.buttons],
        ([isLogin]) => refreshAllowed(Boolean(isLogin)),
        { deep: true, immediate: true }
      )
      return () => {
        if (!allowed.value || routeSuppressed.value) return null
        return h(AiDrawerHost, {
          visible: visible.value,
          'onUpdate:visible': (v: boolean) => {
            visible.value = v
          },
          onOpen: () => {
            if (userStore.isLogin && hasPerm('ai:assistant:chat')) visible.value = true
          }
        })
      }
    }
  })
  drawerApp.use(ElementPlus).use(i18n)
  bindElementLocale(drawerApp)
  drawerApp.mount(el)
}
