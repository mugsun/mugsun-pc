import { nextTick } from 'vue'
import { sessionEpoch } from '@/utils/sessionEpoch'
import { useSettingStore } from '@/store/modules/setting'
import { Router } from 'vue-router'
import NProgress from 'nprogress'
import { useCommon } from '@/hooks/core/useCommon'
import { loadingService } from '@/utils/ui'
import { useUserStore } from '@/store/modules/user'
import { connectMessageSocket } from '@/utils/socket'
import { getPendingLoading, resetPendingLoading } from './beforeEach'

/** 路由全局后置守卫 */
export function setupAfterEachGuard(router: Router) {
  const { scrollToTop } = useCommon()

  router.afterEach((to, from, failure) => {
    // 旧守卫返回 false 的取消导航不能收掉新会话的加载层或提前换票。
    if (failure) return
    const epoch = sessionEpoch
    const isSamePathQueryNav = from.matched.length > 0 && to.path === from.path

    if (!isSamePathQueryNav) {
      scrollToTop()
    }

    // 关闭进度条（同路径仅 query/hash 变更未开启进度条，无需闪烁或延迟移除）
    const settingStore = useSettingStore()
    if (settingStore.showNprogress && !isSamePathQueryNav) {
      NProgress.done()
      // 确保进度条完全移除，避免残影
      setTimeout(() => {
        if (epoch === sessionEpoch) NProgress.remove()
      }, 600)
    }

    // 关闭 loading 效果
    if (getPendingLoading()) {
      nextTick(() => {
        if (epoch !== sessionEpoch || !getPendingLoading()) return
        loadingService.hideLoading()
        resetPendingLoading()
      })
    }

    // 导航稳定后再建立消息推送连接，避免重定向时被 beforeEach 的 cancelPendingRequests 中断换票，
    // 且在强制改密态跳过连接
    const userStore = useUserStore()
    if (
      userStore.isLogin &&
      userStore.accessToken &&
      userStore.getUserInfo?.userId != null &&
      !userStore.getUserInfo.needChangePassword
    ) {
      connectMessageSocket()
    }
  })
}
