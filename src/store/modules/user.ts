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
 * - localStorage 只保留语言，凭据和账户快照分别保存在 sessionStorage
 * - 服务端确认当前用户和租户后，才恢复属于此身份的搜索历史和标签
 * - 不持久化：isLock（刷新后锁屏态丢失，即刷新页面就会解锁；锁屏不是安全边界）
 * - 锁屏密码不进 store：只以加盐 hash 存在 utils/lock/lockSecret 的内存里
 * - isLogin 与 token 同存 sessionStorage，避免出现「已登录但无 token」的异常态
 * - 登出时自动清理
 *
 * @module store/modules/user
 */
import { defineStore, getActivePinia } from 'pinia'
import { ref, computed, onScopeDispose, watch } from 'vue'
import { LanguageEnum } from '@/enums/appEnum'
import { router } from '@/router'
import { useSettingStore } from './setting'
import { useWorktabStore } from './worktab'
import { AppRouteRecord } from '@/types/router'
import { resetRouterState } from '@/router/guards/beforeEach'
import { useMenuStore } from './menu'
import { useTopMenuStore } from './topMenu'
import { useDictStore } from './dict'
import { useMessageStore } from './message'
import { accountOwner, createAccountStorage, sameOwner, type AccountOwner } from '../accountStorage'
import { newTraceId } from '@/utils/http/traceId'
import { trackReset } from '@/plugins/track'
import { clearLockSecret } from '@/utils/lock/lockSecret'
import { clearTransportKey } from '@/utils/crypto/transportKey'
import {
  bindSessionTenant,
  getCurrentSessionScope,
  isSessionTransitioning,
  transitionSessionScope
} from '@/utils/sessionScope'
import * as httpModule from '@/utils/http'
import { broadcastTabEvent, subscribeTabEvents } from '@/utils/sys/tab-sync'
import { RoutesAlias } from '@/router/routesAlias'

export type AuthState = 'restoring' | 'authenticated' | 'terminating' | 'anonymous'

export interface LogoutOptions {
  reason?: string
  broadcast?: boolean
  revokeRemote?: boolean
}

function cancelInFlightRequests(): void {
  safeCleanup(() => {
    if ('cancelPendingRequests' in httpModule) httpModule.cancelPendingRequests()
  })
}

function safeCleanup(cleanup: () => void): void {
  try {
    cleanup()
  } catch {
    // 单项存储或模块清理失败不能阻断剩余会话清理。
  }
}

/** 登出时后端撤销当前会话与 refresh 族：
 *  1) 同步调用静态导入的 request.post（消除 Rollup 生产包中动态 import('@/utils/http')
 *     微任务落于 router.replace('Login') 守卫 cancelPendingRequests() 之前的竞态）；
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
    const authState = ref<AuthState>('anonymous')
    const verifiedOwner = ref<AccountOwner>()
    // 仅实际登录或换号需要发布新代次，刷新页面恢复资料不产生登录事件。
    let pendingLoginEpoch: number | undefined
    const accountStorage = createAccountStorage()
    const provisionalFamily = ref(newTraceId())
    // 当前 API 没有返回会话族编号。同源同租户同用户共享活动，未验证的页面各自隔离。
    const sessionFamilyId = computed(() => {
      const owner = verifiedOwner.value
      return owner ? JSON.stringify([owner.tenantId, owner.userId]) : provisionalFamily.value
    })
    watch(
      isLogin,
      (active) => {
        if (active) authState.value = 'restoring'
        else if (authState.value !== 'terminating') authState.value = 'anonymous'
      },
      { flush: 'sync' }
    )
    let tabSyncUnsubscribe: (() => void) | undefined
    let loggedOut = false
    let lifecycleBusy = false

    // 路由请求的 abort 回调可在内核切换前同步重入，先锁定整个 Store 操作。
    const runLifecycle = <T>(run: () => T): T | undefined => {
      if (lifecycleBusy || isSessionTransitioning()) return
      lifecycleBusy = true
      try {
        return run()
      } finally {
        lifecycleBusy = false
      }
    }
    const isLock = ref(false)
    const info = ref<Partial<Api.Auth.UserInfo>>({})
    const searchHistory = ref<AppRouteRecord[]>([])
    const accessToken = ref('')
    const refreshToken = ref('')

    const getUserInfo = computed(() => info.value)
    const getSettingState = computed(() => useSettingStore().$state)
    const pinia = getActivePinia()
    const getWorktabState = computed(() => useWorktabStore(pinia).$state)

    const forgetOwner = () => {
      verifiedOwner.value = undefined
      if (isLogin.value) authState.value = 'restoring'
      accountStorage.clear()
    }

    watch(
      () => {
        const owner = verifiedOwner.value
        if (!owner || !isLogin.value || !sameOwner(owner, accountOwner(info.value))) return
        return {
          owner,
          info: info.value,
          searchHistory: searchHistory.value,
          worktab: getWorktabState.value
        }
      },
      (snapshot) => {
        if (snapshot) accountStorage.write(snapshot)
      },
      { deep: true }
    )

    // 只接受当前会话确认的资料。先校验所有权，再允许响应式写回。
    const checkAndClearWorktabs = () => {
      const owner = accountOwner(info.value)
      if (!isLogin.value || !owner || owner.tenantId !== getCurrentSessionScope().tenantId) return
      if (sameOwner(owner, verifiedOwner.value)) return
      const snapshot = accountStorage.read(owner)
      const tabs = useWorktabStore(pinia)
      tabs.clearAll()
      searchHistory.value = snapshot?.searchHistory ?? []
      if (snapshot) {
        tabs.current = snapshot.worktab.current
        tabs.opened = snapshot.worktab.opened
        tabs.keepAliveExclude = snapshot.worktab.keepAliveExclude
      }
      verifiedOwner.value = owner
      authState.value = 'authenticated'
      if (pendingLoginEpoch === getCurrentSessionScope().epoch) {
        pendingLoginEpoch = undefined
        safeCleanup(() =>
          broadcastTabEvent('LOGIN', { tenantId: owner.tenantId }, sessionFamilyId.value)
        )
      }
    }

    /**
     * 设置用户信息
     * @param newInfo 新的用户信息
     */
    const setUserInfo = (newInfo: Api.Auth.UserInfo) => {
      if (!isLogin.value || lifecycleBusy || isSessionTransitioning()) return
      info.value = newInfo
      checkAndClearWorktabs()
    }

    /** 登录和登出共用，直接换号也不能保留旧身份、标签页或传输状态。 */
    const clearSessionState = () => {
      forgetOwner()
      searchHistory.value = []
      safeCleanup(() => useTopMenuStore().reset())
      safeCleanup(() => useDictStore().clear())
      safeCleanup(() => useMessageStore().reset())
      isLock.value = false
      safeCleanup(() => clearLockSecret())
      safeCleanup(() => clearTransportKey())
      // 立即清空工作台标签页（含 current、opened、keepAliveExclude，防同终端切租户泄露上一用户路径）
      safeCleanup(() => {
        const worktabStore = useWorktabStore(pinia)
        if (typeof worktabStore.clearAll === 'function') {
          worktabStore.clearAll()
        } else {
          if (worktabStore.current && typeof worktabStore.current === 'object') {
            worktabStore.current = {}
          }
          if (Array.isArray(worktabStore.opened)) worktabStore.opened = []
          if (Array.isArray(worktabStore.keepAliveExclude)) worktabStore.keepAliveExclude = []
        }
      })
      safeCleanup(() => sessionStorage.removeItem('iframeRoutes'))
      safeCleanup(() => useMenuStore().setHomePath(''))
    }

    // 首次恢复只绑定租户，后续换号始终结束旧会话。
    let awaitingInitialProfile = true
    watch(
      [
        () => info.value,
        () => info.value.userId,
        () => String(info.value.tenantId ?? '').trim() || null
      ],
      ([profile, userId, tenantId], [, oldUserId, oldTenant]) => {
        if (
          !isLogin.value ||
          (!verifiedOwner.value && !('userId' in profile || 'tenantId' in profile))
        )
          return
        runLifecycle(() => {
          const scope = getCurrentSessionScope()
          const restoring = awaitingInitialProfile && scope.epoch === 0
          awaitingInitialProfile = false
          const accountChanged = oldUserId != null && oldUserId !== userId
          const tenantChanged = !!verifiedOwner.value && verifiedOwner.value.tenantId !== tenantId
          // 路由已校验服务端的租户。这里兼容直接更新资料和修改租户的旧调用方。
          if (restoring || (!accountChanged && !tenantChanged)) {
            const binding = bindSessionTenant(scope.epoch, tenantId)
            if (binding === 'stale') return
            if (binding === 'ok') {
              if (restoring && oldUserId != null && (accountChanged || oldTenant !== tenantId)) {
                clearSessionState()
              }
              return
            }
          }
          // 首份资料可能纠正登录时的预选租户。新代次仍须发布已验证的登录。
          const confirmingLogin = !verifiedOwner.value && pendingLoginEpoch === scope.epoch
          const previousFamily = sessionFamilyId.value
          cancelInFlightRequests()
          const next = transitionSessionScope({
            reason: accountChanged ? 'account-change' : 'tenant-switch',
            tenantId
          })
          safeCleanup(trackReset)
          clearSessionState()
          resetRouterState(0)
          if (accountChanged || confirmingLogin) pendingLoginEpoch = next.epoch
          else safeCleanup(() => broadcastTabEvent('TENANT_CHANGED', { tenantId }, previousFamily))
        })
      },
      { flush: 'sync' }
    )

    const establishLogin = (tenantId?: string | null) => {
      const wasLogin = isLogin.value
      authState.value = 'restoring'
      provisionalFamily.value = newTraceId()
      info.value = {}
      isLogin.value = true
      loggedOut = false
      pendingLoginEpoch = transitionSessionScope({
        reason: wasLogin ? 'account-change' : 'login',
        tenantId
      }).epoch
      if (wasLogin) safeCleanup(trackReset)
      clearSessionState()
      resetRouterState(0)
    }

    // 轻量失效保留旧调用语义，不执行完整登出、路由重置、撤销或广播。
    const invalidateLogin = () => {
      isLogin.value = false
      forgetOwner()
      transitionSessionScope({ reason: 'reset', tenantId: null })
    }

    const setLoginStatus = (status: boolean, tenantId?: string | null) =>
      runLifecycle(() => {
        if (!status) return invalidateLogin()
        cancelInFlightRequests()
        establishLogin(tenantId)
      })

    /**
     * 设置语言
     * @param lang 语言枚举值
     */
    const setLanguage = (lang: LanguageEnum) => {
      language.value = lang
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
    const writeToken = (newAccessToken: string, newRefreshToken?: string) => {
      accessToken.value = newAccessToken
      refreshToken.value = newRefreshToken ?? ''
      if (newAccessToken && 'notifyCredentialRenewal' in httpModule) {
        httpModule.notifyCredentialRenewal()
      }
    }

    const setToken = (token: string, refresh?: string) =>
      runLifecycle(() => {
        writeToken(token, refresh)
        if (!token && isLogin.value) invalidateLogin()
      })

    /** 账号、短信和社交登录（含二次验证）的唯一入口。会话内刷新只调用 setToken。 */
    const startSession = (token: string, refresh?: string, tenantId?: string | null) =>
      runLifecycle(() => {
        if (!token) throw new Error('Login failed - no token received')
        cancelInFlightRequests()
        writeToken(token, refresh)
        establishLogin(tenantId)
        safeCleanup(() =>
          broadcastTabEvent(
            'LOGIN',
            { tenantId: getCurrentSessionScope().tenantId, provisional: true },
            sessionFamilyId.value
          )
        )
      })

    /**
     * 退出登录
     * 清空所有用户相关状态（含字典、消息、搜索历史与工作台标签页）并跳转到登录页
     * @param options.broadcast 是否向其他标签页广播 LOGOUT 事件（收到他页广播时传 false 防风暴）
     * @param options.revokeRemote 是否向后端撤销当前会话（收到他页广播时传 false）
     */
    let pendingLogout: Promise<void> | undefined
    const terminateSession = async (options: LogoutOptions = {}) => {
      authState.value = 'terminating'
      const family = sessionFamilyId.value
      const currentRoute = router.currentRoute.value
      const redirect = currentRoute.path !== RoutesAlias.Login ? currentRoute.fullPath : undefined
      const shouldBroadcast = options?.broadcast !== false
      const shouldRevokeRemote = options?.revokeRemote !== false
      const hadSession = Boolean(isLogin.value || accessToken.value || refreshToken.value)
      const wasLogin = isLogin.value
      const accessTokenValue = accessToken.value
      const refreshTokenValue = refreshToken.value
      const { tenantId } = getCurrentSessionScope()

      // 先撤销本地凭据，任何可选清理失败都不能留下可用会话。
      isLogin.value = false
      writeToken('')
      info.value = {}
      cancelInFlightRequests()

      // 后端撤销当前会话与 refresh 族（清空前捕获；仅有 accessToken 时也须发包以注销 Sa-Token 与断开 WS）
      if (shouldRevokeRemote && (accessTokenValue || refreshTokenValue)) {
        try {
          revokeSessionOnLogout(accessTokenValue, refreshTokenValue)
        } catch {
          // 撤销是尽力而为，本地会话仍必须完成清理。
        }
      }
      // 撤销请求属于旧会话，必须先捕获其版本和凭据。
      // 同步使旧请求和清理回调失效，导航等待期间由 terminating 屏蔽旧页面。
      const logoutScope = transitionSessionScope({
        reason: options.reason ?? 'logout',
        tenantId: null
      })
      // 通知其他同源标签页同步登出（仅在有会话时广播，防匿名重定向触发广播风暴）
      if (shouldBroadcast && hadSession) {
        safeCleanup(() =>
          broadcastTabEvent('LOGOUT', { reason: options.reason ?? 'manual', tenantId }, family)
        )
      }
      // 埋点登出重置：清登录身份、更换 anonymous_id、轮换会话（仅在已登录时执行，
      // 匿名访问被重定向登录页触发的 logOut 不轮换，保持匿名会话连续性）
      if (wasLogin) safeCleanup(trackReset)
      clearSessionState()
      try {
        resetRouterState(500)
      } catch {
        // 路由状态重置失败时仍尝试导航登录页。
      }
      try {
        await router.replace({
          name: 'Login',
          query: redirect ? { redirect } : undefined
        })
      } catch {
        // 异步组件加载失败由 router.onError 收尾，本地仍须结束登录态。
      } finally {
        if (logoutScope.isCurrent() && !isLogin.value) authState.value = 'anonymous'
      }
    }

    const logOut = (options?: LogoutOptions) =>
      runLifecycle(() => {
        if (!loggedOut) {
          loggedOut = true
          pendingLogout = terminateSession(options)
        }
        return pendingLogout
      })

    /**
     * 初始化跨标签页状态同步监听（幂等注册）
     * 收到其他标签页的 LOGOUT / TENANT_CHANGED 时中止在途请求并清理本地会话，不二次广播
     */
    const initTabSync = (): (() => void) => {
      if (tabSyncUnsubscribe) return tabSyncUnsubscribe
      const lastAccepted = new Map<string, { timestamp: number; seq: number }>()
      const rawUnsubscribe = subscribeTabEvents((message) => {
        if (message.type !== 'LOGOUT' && message.type !== 'TENANT_CHANGED') return
        if (!isLogin.value || lifecycleBusy || isSessionTransitioning()) return
        if (message.seq === undefined || message.sessionFamilyId !== sessionFamilyId.value) return
        const { timestamp, senderId, seq, sessionFamilyId: family } = message
        if (timestamp < getCurrentSessionScope().sessionEstablishedAt) return
        const key = JSON.stringify([family, senderId])
        const previous = lastAccepted.get(key)
        if (previous && (timestamp < previous.timestamp || seq <= previous.seq)) return
        lastAccepted.set(key, { timestamp, seq })
        if (lastAccepted.size > 256) lastAccepted.delete(lastAccepted.keys().next().value!)
        logOut({ reason: 'remote-tab', broadcast: false, revokeRemote: false })
      })
      const unsubscribe = (): void => {
        rawUnsubscribe()
        if (tabSyncUnsubscribe === unsubscribe) {
          tabSyncUnsubscribe = undefined
        }
      }
      tabSyncUnsubscribe = unsubscribe
      return unsubscribe
    }

    onScopeDispose(() => tabSyncUnsubscribe?.())

    return {
      language,
      isLogin,
      authState,
      // 不暴露可写的身份引用，恢复期间或资料已变更时禁止使用账户存储。
      verifiedOwner: computed(() => {
        const owner = verifiedOwner.value
        if (
          isLogin.value &&
          authState.value === 'authenticated' &&
          owner &&
          sameOwner(owner, accountOwner(info.value))
        ) {
          return Object.freeze({ ...owner })
        }
        return undefined
      }),
      sessionFamilyId,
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
        pick: ['language']
      },
      {
        key: 'user-session',
        storage: sessionStorage,
        pick: ['accessToken', 'refreshToken', 'isLogin'],
        afterHydrate: ({ store }) => {
          if (!store.accessToken) store.isLogin = false
          if (!store.isLogin) createAccountStorage().clear()
        }
      }
    ]
  }
)
