import { nextTick } from 'vue'
import { sessionEpoch } from '@/utils/sessionEpoch'
import { useWorktabStore } from '@/store/modules/worktab'
import { setWorktab } from '@/utils/navigation'
import { setPageTitle } from '@/utils/router'
import { Router } from 'vue-router'
import NProgress from 'nprogress'
import { useCommon } from '@/hooks/core/useCommon'
import { loadingService } from '@/utils/ui'
import { useUserStore } from '@/store/modules/user'
import { ensureMessageSocket } from '@/utils/socket'
import { consumeWorktabValidation, getPendingLoading, resetPendingLoading } from './beforeEach'

/** 路由全局后置守卫 */
export function setupAfterEachGuard(router: Router) {
  const { scrollToTop } = useCommon()

  router.onError((_error, to) => {
    // 懒加载失败不会触发 afterEach。保留已提交页面，不重定向或重载。
    NProgress.done()
    if (getPendingLoading(to)) {
      resetPendingLoading()
      loadingService.hideLoading()
    }
  })

  router.afterEach((to, from, failure) => {
    NProgress.done()
    // 取消导航不能提交标题、标签或关闭下一次导航的加载层。
    if (failure) return
    const epoch = sessionEpoch
    const userStore = useUserStore()
    setPageTitle(to)
    if (userStore.isLogin) {
      if (consumeWorktabValidation()) useWorktabStore().validateWorktabs(router)
      setWorktab(to)
    }
    const isSamePathQueryNav = from.matched.length > 0 && to.path === from.path

    if (!isSamePathQueryNav) {
      scrollToTop()
    }

    // 关闭 loading 效果
    if (getPendingLoading()) {
      nextTick(() => {
        if (epoch !== sessionEpoch || !getPendingLoading()) return
        loadingService.hideLoading()
        resetPendingLoading()
      })
    }

    // 导航只初始化消息连接，后续重试由连接状态机管理。强制改密期间跳过。
    if (
      userStore.isLogin &&
      userStore.accessToken &&
      userStore.getUserInfo?.userId != null &&
      !userStore.getUserInfo.needChangePassword
    ) {
      ensureMessageSocket()
    }
  })
}
