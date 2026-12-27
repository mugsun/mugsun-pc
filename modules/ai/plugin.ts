import { createApp, h, ref, watch } from 'vue'
import ElementPlus from 'element-plus'
import { hasPerm } from '@/utils/permission'
import { useUserStore } from '@/store/modules/user'
import i18n from '@/locales'
import { bindElementLocale } from '@/locales/element'
import AiDrawerHost from './views/shared/AiDrawerHost.vue'

let mounted = false
const visible = ref(false)
const allowed = ref(false)
const routeSuppressed = ref(false)

function isSuppressedRoute(): boolean {
  if (typeof window === 'undefined') return false
  const raw = `${window.location.hash || ''}${window.location.pathname || ''}`
  return /\/auth(\/|$)|\/login(\b|$)|\/ai\/assistant(\/|$|\?)/i.test(raw)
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
  routeSuppressed.value = isSuppressedRoute()
  allowed.value = Boolean(loggedIn) && hasPerm('ai:assistant:chat')
  if (!allowed.value || routeSuppressed.value) visible.value = false
}

/** 挂载顶栏 AI 助手入口钮（Teleport 至 #art-header-ai-slot）+ 全局抽屉；仅已登录且持 ai:assistant:chat 且非登录/AI 助手页时显示 */
export function setupAi(): void {
  if (mounted || typeof document === 'undefined') return
  mounted = true
  refreshAllowed()
  window.addEventListener('hashchange', () => {
    routeSuppressed.value = isSuppressedRoute()
    if (routeSuppressed.value) visible.value = false
  })
  window.addEventListener('popstate', () => {
    routeSuppressed.value = isSuppressedRoute()
    if (routeSuppressed.value) visible.value = false
  })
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
