/**
 * 用户状态管理模块
 *
 * 提供用户相关的状态管理
 *
 * ## 主要功能
 *
 * - 用户登录状态管理
 * - 用户信息存储
 * - 访问令牌和刷新令牌管理
 * - 语言设置
 * - 搜索历史记录
 * - 锁屏状态和密码管理
 * - 登出清理逻辑
 *
 * ## 使用场景
 *
 * - 用户登录和认证
 * - 权限验证
 * - 个人信息展示
 * - 多语言切换
 * - 锁屏功能
 * - 搜索历史管理
 *
 * ## 持久化
 *
 * - localStorage（键 sys-v{version}-user）：仅非敏感字段 language、info、searchHistory
 * - sessionStorage（键 sys-v{version}-user-session）：accessToken、refreshToken、isLogin
 *   （仅当前标签页有效，关闭即失效；新标签页需重新登录）
 * - 不持久化：isLock（刷新后锁屏态丢失，即刷新页面就会解锁；锁屏不是安全边界）
 * - 锁屏密码不进 store：只以加盐 hash 存在 utils/lock/lockSecret 的内存里
 * - isLogin 与 token 同存 sessionStorage，避免出现「已登录但无 token」的异常态
 * - 登出时自动清理
 *
 * @module store/modules/user
 */
import { defineStore } from 'pinia'
import { ref, computed } from 'vue'
import { LanguageEnum } from '@/enums/appEnum'
import { router } from '@/router'
import { useSettingStore } from './setting'
import { useWorktabStore } from './worktab'
import { AppRouteRecord } from '@/types/router'
import { setPageTitle } from '@/utils/router'
import { setAppLocale } from '@/locales'
import { resetRouterState } from '@/router/guards/beforeEach'
import { useMenuStore } from './menu'
import { useTopMenuStore } from './topMenu'
import { useDictStore } from './dict'
import { useMessageStore } from './message'
import { StorageConfig } from '@/utils/storage/storage-config'
import { trackReset } from '@/plugins/track'
import { clearLockSecret } from '@/utils/lock/lockSecret'
import { clearTransportKey } from '@/utils/crypto/transportKey'
import { advanceSessionEpoch } from '@/utils/sessionEpoch'
import * as httpModule from '@/utils/http'
import { broadcastTabEvent, subscribeTabEvents } from '@/utils/sys/tab-sync'

/** 安全取消全部在途请求（兼容仅 mock 了 default/TOKEN_SCHEME 的历史单测） */
function cancelInFlightRequests(): void {
  if (
    'cancelPendingRequests' in httpModule &&
    typeof httpModule.cancelPendingRequests === 'function'
  ) {
    httpModule.cancelPendingRequests()
  }
}

/** 跨标签页同步订阅清理函数（模块级幂等保护） */
let tabSyncUnsubscribe: (() => void) | null = null

/** 登出时后端撤销当前会话与 refresh 族：
 *  1) 同步调用静态导入的 request.post（消除 Rollup 生产包中动态 import('@/utils/http')
 *     微任务落于 router.push('Login') 守卫 cancelPendingRequests() 之前的竞态）；
 *  2) 清空本地状态前捕获 accessToken 与 refreshToken，并标记 skipCancel: true（配合
 *     http 层 /auth/logout 豁免），确保登出请求跨越路由跳转稳定送达服务端注销 Sa-Token 与断开 WS */
function revokeSessionOnLogout(accessTokenValue: string, refreshTokenValue: string): void {
  void httpModule.default
    .post({
      url: '/api/auth/logout',
      data: refreshTokenValue ? { refreshToken: refreshTokenValue } : {},
      headers: accessTokenValue
        ? { Authorization: `${httpModule.TOKEN_SCHEME}${accessTokenValue}` }
        : undefined,
      skipAuthRefresh: true,
      skipCancel: true,
      showErrorMessage: false
    })
    .catch(() => undefined)
}

/**
 * 用户状态管理
 * 管理用户登录状态、个人信息、语言设置、搜索历史、锁屏状态等
 */
export const useUserStore = defineStore(
  'userStore',
  () => {
    const language = ref(LanguageEnum.ZH)
    const isLogin = ref(false)
    const isLock = ref(false)
    const info = ref<Partial<Api.Auth.UserInfo>>({})
    const searchHistory = ref<AppRouteRecord[]>([])
    const accessToken = ref('')
    const refreshToken = ref('')

    const getUserInfo = computed(() => info.value)
    const getSettingState = computed(() => useSettingStore().$state)
    const getWorktabState = computed(() => useWorktabStore().$state)

    /**
     * 设置用户信息
     * @param newInfo 新的用户信息
     */
    const setUserInfo = (newInfo: Api.Auth.UserInfo) => {
      info.value = newInfo
    }

    /** 登录和登出共用，直接换号也不能保留旧身份、标签页或传输状态。 */
    const clearSessionState = () => {
      // 清空用户信息与搜索历史（防跨用户/跨租户残留）
      info.value = {}
      searchHistory.value = []
      useTopMenuStore().reset()
      useDictStore().clear()
      useMessageStore().reset()
      isLock.value = false
      clearLockSecret()
      clearTransportKey()
      // 立即清空工作台标签页（含 current、opened、keepAliveExclude，防同终端切租户泄露上一用户路径）
      const worktabStore = useWorktabStore()
      if (typeof worktabStore.clearAll === 'function') {
        worktabStore.clearAll()
      } else {
        if (worktabStore.current && typeof worktabStore.current === 'object') {
          worktabStore.current = {}
        }
        if (Array.isArray(worktabStore.opened)) worktabStore.opened = []
        if (Array.isArray(worktabStore.keepAliveExclude)) worktabStore.keepAliveExclude = []
      }
      sessionStorage.removeItem('iframeRoutes')
      useMenuStore().setHomePath('')
    }

    const setLoginStatus = (status: boolean) => {
      advanceSessionEpoch()
      if (status) {
        if (isLogin.value) trackReset()
        clearSessionState()
        // 同步撤销旧路由并取消登出的延迟清理，守卫按新身份重新初始化。
        resetRouterState(0)
      }
      isLogin.value = status
    }

    /**
     * 设置语言
     * @param lang 语言枚举值
     */
    const setLanguage = (lang: LanguageEnum) => {
      language.value = lang
      void setAppLocale(lang).then(() => {
        setPageTitle(router.currentRoute.value)
      })
    }

    /**
     * 设置搜索历史
     * @param list 搜索历史列表
     */
    const setSearchHistory = (list: AppRouteRecord[]) => {
      searchHistory.value = list
    }

    /**
     * 设置锁屏状态
     * @param status 锁屏状态
     */
    const setLockStatus = (status: boolean) => {
      isLock.value = status
    }

    /**
     * 设置令牌
     * @param newAccessToken 访问令牌
     * @param newRefreshToken 刷新令牌（可选）
     */
    const setToken = (newAccessToken: string, newRefreshToken?: string) => {
      accessToken.value = newAccessToken
      refreshToken.value = newRefreshToken ?? ''
    }

    /** 账号、短信和社交登录（含二次验证）的唯一入口。会话内刷新只调用 setToken。 */
    const startSession = (token: string, refresh?: string) => {
      if (!token) throw new Error('Login failed - no token received')
      cancelInFlightRequests()
      setToken(token, refresh)
      setLoginStatus(true)
    }

    /**
     * 退出登录
     * 清空所有用户相关状态（含字典、消息、搜索历史与工作台标签页）并跳转到登录页
     * @param options.broadcast 是否向其他标签页广播 LOGOUT 事件（收到他页广播时传 false 防风暴）
     * @param options.revokeRemote 是否向后端撤销当前会话（收到他页广播时传 false）
     */
    const logOut = (options?: { broadcast?: boolean; revokeRemote?: boolean }) => {
      const shouldBroadcast = options?.broadcast !== false
      const shouldRevokeRemote = options?.revokeRemote !== false
      const hadSession = Boolean(isLogin.value || accessToken.value || refreshToken.value)

      // 后端撤销当前会话与 refresh 族（清空前捕获；仅有 accessToken 时也须发包以注销 Sa-Token 与断开 WS）
      if (shouldRevokeRemote && (accessToken.value || refreshToken.value)) {
        revokeSessionOnLogout(accessToken.value, refreshToken.value)
      }
      // 撤销请求属于旧会话，必须先捕获其版本和凭据。
      advanceSessionEpoch()
      // 通知其他同源标签页同步登出（仅在有会话时广播，防匿名重定向触发广播风暴）
      if (shouldBroadcast && hadSession) {
        broadcastTabEvent('LOGOUT', { reason: 'manual' })
      }
      // 埋点登出重置：清登录身份、更换 anonymous_id、轮换会话（仅在已登录时执行，
      // 匿名访问被重定向登录页触发的 logOut 不轮换，保持匿名会话连续性）
      if (isLogin.value) {
        trackReset()
      }
      // 保存当前用户 ID，用于下次登录时判断是否为同一用户
      const currentUserId = info.value.userId
      if (currentUserId) {
        localStorage.setItem(StorageConfig.LAST_USER_ID_KEY, String(currentUserId))
      }

      clearSessionState()
      isLogin.value = false
      setToken('')
      resetRouterState(500)
      const currentRoute = router.currentRoute.value
      const redirect = currentRoute.path !== '/login' ? currentRoute.fullPath : undefined
      router.push({
        name: 'Login',
        query: redirect ? { redirect } : undefined
      })
    }

    /**
     * 初始化跨标签页状态同步监听（幂等注册）
     * 收到其他标签页的 LOGOUT / TENANT_CHANGED 时中止在途请求并清理本地会话，不二次广播
     */
    const initTabSync = (): (() => void) => {
      if (tabSyncUnsubscribe) return tabSyncUnsubscribe
      const rawUnsubscribe = subscribeTabEvents((message) => {
        if (message.type === 'LOGOUT' || message.type === 'TENANT_CHANGED') {
          cancelInFlightRequests()
          logOut({ broadcast: false, revokeRemote: false })
        }
      })
      const unsubscribe = (): void => {
        rawUnsubscribe()
        if (tabSyncUnsubscribe === unsubscribe) {
          tabSyncUnsubscribe = null
        }
      }
      tabSyncUnsubscribe = unsubscribe
      return unsubscribe
    }

    /**
     * 检查并清理工作台标签页
     * 如果不是同一用户登录，清空工作台标签页
     * 应在登录成功后调用
     */
    const checkAndClearWorktabs = () => {
      const lastUserId = localStorage.getItem(StorageConfig.LAST_USER_ID_KEY)
      const currentUserId = info.value.userId

      if (!currentUserId || !lastUserId) return

      if (String(currentUserId) !== lastUserId) {
        const worktabStore = useWorktabStore()
        worktabStore.opened = []
        worktabStore.keepAliveExclude = []
      }

      localStorage.removeItem(StorageConfig.LAST_USER_ID_KEY)
    }

    return {
      language,
      isLogin,
      isLock,
      info,
      searchHistory,
      accessToken,
      refreshToken,
      getUserInfo,
      getSettingState,
      getWorktabState,
      setUserInfo,
      startSession,
      setLoginStatus,
      setLanguage,
      setSearchHistory,
      setLockStatus,
      setToken,
      logOut,
      initTabSync,
      checkAndClearWorktabs
    }
  },
  {
    persist: [
      {
        key: 'user',
        storage: localStorage,
        pick: ['language', 'info', 'searchHistory']
      },
      {
        key: 'user-session',
        storage: sessionStorage,
        pick: ['accessToken', 'refreshToken', 'isLogin']
      }
    ]
  }
)
