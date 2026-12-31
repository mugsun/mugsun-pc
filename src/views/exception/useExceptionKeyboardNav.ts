import { useRoute, useRouter } from 'vue-router'
import { useCommon } from '@/hooks/core/useCommon'
import { useUserStore } from '@/store/modules/user'
import { usePageShortcuts } from '@/views/index/usePageShortcuts'

export type ExceptionCode = '403' | '404' | '500'

export function useExceptionKeyboardNav(code: ExceptionCode) {
  const route = useRoute()
  const router = useRouter()
  const { homePath } = useCommon()
  const user = useUserStore()

  // Match ArtException's recovery buttons, including login redirects and failed menu setup.
  const home = () => {
    const target = homePath.value || '/'
    void router.push(user.isLogin ? target : { name: 'Login', query: { redirect: target } })
  }
  const back = () => {
    if (window.history.state?.back) router.back()
    else home()
  }
  const retry = async () => {
    const original = route.redirectedFrom?.fullPath
    if (original && original !== route.fullPath) await router.replace(original)
    router.go(0)
  }

  usePageShortcuts({
    h: home,
    enter: home,
    b: back,
    escape: back,
    r: code === '500' ? retry : undefined
  })
}
