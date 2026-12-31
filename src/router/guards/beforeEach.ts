/**
 * 路由全局前置守卫模块
 *
 * 提供完整的路由导航守卫功能
 *
 * ## 主要功能
 *
 * - 登录状态验证和重定向
 * - 动态路由注册和权限控制
 * - 菜单数据获取和处理（前端/后端模式）
 * - 用户信息获取和缓存
 * - 页面标题设置
 * - 工作标签页管理
 * - 进度条和加载动画控制
 * - 静态路由识别和处理
 * - 错误处理和异常跳转
 *
 * ## 使用场景
 *
 * - 路由跳转前的权限验证
 * - 动态菜单加载和路由注册
 * - 用户登录状态管理
 * - 页面访问控制
 * - 路由级别的加载状态管理
 *
 * ## 工作流程
 *
 * 1. 检查登录状态，未登录跳转到登录页
 * 2. 首次访问时获取用户信息和菜单数据
 * 3. 根据权限动态注册路由
 * 4. 设置页面标题和工作标签页
 * 5. 处理根路径重定向到首页
 * 6. 未匹配路由跳转到 404 页面
 *
 * @module router/guards/beforeEach
 */
import type {
  Router,
  RouteLocationNormalized,
  RouteLocationRaw,
  NavigationGuardReturn
} from 'vue-router'
import { nextTick } from 'vue'
import { sessionEpoch } from '@/utils/sessionEpoch'
import NProgress from 'nprogress'
import { useSettingStore } from '@/store/modules/setting'
import { useUserStore } from '@/store/modules/user'
import { useMenuStore } from '@/store/modules/menu'
import { setWorktab } from '@/utils/navigation'
import { setPageTitle } from '@/utils/router'
import { RoutesAlias } from '../routesAlias'
import { staticRoutes } from '../routes/staticRoutes'
import { loadingService } from '@/utils/ui'
import { ensureTransportKey } from '@/utils/crypto/transportKey'
import { useCommon } from '@/hooks/core/useCommon'
import { useWorktabStore } from '@/store/modules/worktab'
import { fetchGetUserInfo } from '@/api/auth'
import { trackIdentify } from '@/plugins/track'
import { ApiStatus } from '@/utils/http/status'
import { isHttpError } from '@/utils/http/error'
import { RouteRegistry, MenuProcessor, IframeRouteManager, RoutePermissionValidator } from '../core'

/** 强制改密时仅放行个人中心（改密表单所在页） */
const FORCE_CHANGE_PASSWORD_PATH = '/system/user-center'

/**
 * 强制改密白名单：与 handleDynamicRoutes 对齐，不因 isStaticRoute 整放。
 * 仅改密页 + 登录/鉴权回流 + 错误页；iframe / oauth-consent / outside 等一律拦回。
 */
function isForceChangeAllowedPath(path: string): boolean {
  if (path === FORCE_CHANGE_PASSWORD_PATH) return true
  if (path === RoutesAlias.Login || path.startsWith('/auth/')) return true
  if (path === '/403' || path === '/500') return true
  return false
}

let routeRegistry: RouteRegistry | null = null
const menuProcessor = new MenuProcessor()
let pendingLoading = false

// 路由初始化失败标记，防止死循环（刷新、重新登录或从错误页返回首页时重置）
let routeInitFailed = false

// 路由初始化进行中标记，防止并发请求
let routeInitInProgress = false

// 登出延迟清理定时器（登录成功须取消，避免清掉新会话动态路由）
let resetRouterTimer: ReturnType<typeof setTimeout> | null = null

/**
 * 获取 pendingLoading 状态
 */
export function getPendingLoading(): boolean {
  return pendingLoading
}

/**
 * 重置 pendingLoading 状态
 */
export function resetPendingLoading(): void {
  pendingLoading = false
}

/**
 * 获取路由初始化失败状态
 */
export function getRouteInitFailed(): boolean {
  return routeInitFailed
}

/**
 * 重置路由初始化状态（用于重新登录场景）
 */
export function resetRouteInitState(): void {
  routeInitFailed = false
  routeInitInProgress = false
}

/**
 * 设置路由全局前置守卫
 */
export function setupBeforeEachGuard(router: Router): void {
  routeRegistry = new RouteRegistry(router)

  router.beforeEach(
    async (
      to: RouteLocationNormalized,
      from: RouteLocationNormalized
    ): Promise<NavigationGuardReturn> => {
      const epoch = sessionEpoch
      try {
        const result = await handleRouteGuard(to, from, router)
        // 匿名重定向本身调用 logOut，会推进版本。
        if (epoch !== sessionEpoch && useUserStore().isLogin) return false
        return result
      } catch (error) {
        if (epoch !== sessionEpoch) return false
        console.error('[RouteGuard] 路由守卫处理失败:', error)
        closeLoading()
        return { name: 'Exception500' }
      }
    }
  )
}

/**
 * 关闭 loading 效果
 */
function closeLoading(): void {
  if (pendingLoading) {
    const epoch = sessionEpoch
    nextTick(() => {
      if (epoch !== sessionEpoch || !pendingLoading) return
      loadingService.hideLoading()
      pendingLoading = false
    })
  }
}

/**
 * 处理路由守卫逻辑
 */
async function handleRouteGuard(
  to: RouteLocationNormalized,
  from: RouteLocationNormalized,
  router: Router
): Promise<NavigationGuardReturn> {
  const settingStore = useSettingStore()
  const userStore = useUserStore()

  // 同路径仅 query/hash 变更时原地响应，不触发顶部进度条闪烁
  const isSamePathQueryNav = from.matched.length > 0 && to.path === from.path
  if (settingStore.showNprogress && !isSamePathQueryNav) {
    NProgress.start()
  }

  const loginRedirect = handleLoginStatus(to, userStore)
  if (loginRedirect) {
    return loginRedirect
  }

  // 强制改密：动态路由已注册时拦截到个人中心（初始化路径见 handleDynamicRoutes）
  if (routeRegistry?.isRegistered()) {
    const forceChangeRedirect = handleForceChangePassword(to, userStore)
    if (forceChangeRedirect) {
      return forceChangeRedirect
    }
  }

  // 菜单请求失败由 500 页承接，用户主动返回首页时允许重试。
  if (routeInitFailed && from.name === 'Exception500' && to.path === '/') {
    resetRouteInitState()
  }

  // 路由初始化已失败时直接放行到错误页面，避免死循环重试
  if (routeInitFailed) {
    if (to.matched.length > 0) {
      return
    }
    return { name: 'Exception500', replace: true }
  }

  // 处理动态路由注册（含登出延迟清理与重登竞态：registered 但菜单已空则强制重初始化）
  if (routeRegistry?.isRegistered() && userStore.isLogin) {
    const menuStore = useMenuStore()
    if (menuStore.menuList.length === 0) {
      routeRegistry.unregister()
      resetRouteInitState()
    }
  }

  if (!routeRegistry?.isRegistered() && userStore.isLogin) {
    // 无菜单落到静态 403 时不重复取身份和菜单，返回首页时可重新拉取。
    if (to.name === 'Exception403') return
    // 快速连续导航防并发初始化
    if (routeInitInProgress) {
      return false
    }
    return await handleDynamicRoutes(to, router)
  }

  const rootRedirect = handleRootPathRedirect(to)
  if (rootRedirect) {
    return rootRedirect
  }

  if (to.matched.length > 0) {
    setWorktab(to)
    setPageTitle(to)
    return
  }

  return { name: 'Exception404' }
}

/**
 * 是否须强制改密（一次性口令首次登录 / 策略到期）
 */
function needsForceChangePassword(userStore: ReturnType<typeof useUserStore>): boolean {
  return !!userStore.getUserInfo?.needChangePassword
}

/**
 * 强制改密拦截：已登录且须改密时，只放行白名单（个人中心 / auth / 错误页）
 * @returns 命中拦截时返回目标路由，否则返回 null
 */
function handleForceChangePassword(
  to: RouteLocationNormalized,
  userStore: ReturnType<typeof useUserStore>
): RouteLocationRaw | null {
  if (!userStore.isLogin || !needsForceChangePassword(userStore)) {
    return null
  }
  if (isForceChangeAllowedPath(to.path)) {
    return null
  }
  return { path: FORCE_CHANGE_PASSWORD_PATH, replace: true }
}

/**
 * 处理登录状态
 * @returns 未登录需跳转时返回目标路由，允许继续返回 null
 */
function handleLoginStatus(
  to: RouteLocationNormalized,
  userStore: ReturnType<typeof useUserStore>
): RouteLocationRaw | null {
  // 已登录或访问登录页或静态路由，直接放行
  if (userStore.isLogin || to.path === RoutesAlias.Login || isStaticRoute(to.path)) {
    return null
  }

  // 未登录且访问需要权限的页面，跳转到登录页并携带 redirect 参数
  userStore.logOut()
  return {
    name: 'Login',
    query: { redirect: to.fullPath }
  }
}

/**
 * 检查路由是否为静态路由
 */
function isStaticRoute(path: string): boolean {
  const checkRoute = (routes: typeof staticRoutes, targetPath: string): boolean => {
    return routes.some((route) => {
      // 404 catch-all 路由不应视为可匿名访问的静态页，
      // 否则未登录时手动输入任意地址会直接落到 404，无法跳转登录页。
      if (route.name === 'Exception404') {
        return false
      }

      // 处理动态路由参数匹配
      const routePath = route.path
      const pattern = routePath.replace(/:[^/]+/g, '[^/]+').replace(/\*/g, '.*')
      const regex = new RegExp(`^${pattern}$`)

      if (regex.test(targetPath)) {
        return true
      }
      if (route.children && route.children.length > 0) {
        return checkRoute(route.children, targetPath)
      }
      return false
    })
  }

  return checkRoute(staticRoutes, path)
}

/**
 * 处理动态路由注册
 */
async function handleDynamicRoutes(
  to: RouteLocationNormalized,
  router: Router
): Promise<NavigationGuardReturn> {
  const epoch = sessionEpoch
  routeInitInProgress = true
  pendingLoading = true
  loadingService.showLoading()

  try {
    await fetchUserInfo(epoch)
    if (epoch !== sessionEpoch) return false

    // 强制改密期间只注册改密页：菜单接口这时必被后端拒绝，回退的静态路由按角色过滤后也可能没有这一页
    const forceChange = needsForceChangePassword(useUserStore())
    const menuList = forceChange
      ? menuProcessor.getForceChangePasswordMenuList(FORCE_CHANGE_PASSWORD_PATH)
      : await menuProcessor.getMenuList()
    if (epoch !== sessionEpoch) return false

    if (!forceChange && menuList.length === 0) {
      useMenuStore().setMenuList([])
      routeInitInProgress = false
      closeLoading()
      return isStaticRoute(to.path) ? undefined : { name: 'Exception403', replace: true }
    }

    if (!menuProcessor.validateMenuList(menuList)) {
      throw new Error('获取菜单列表失败，请重新登录')
    }

    routeRegistry?.register(menuList)

    const menuStore = useMenuStore()
    menuStore.setMenuList(menuList)
    menuStore.addRemoveRouteFns(routeRegistry?.getRemoveRouteFns() || [])

    IframeRouteManager.getInstance().save()
    useWorktabStore().validateWorktabs(router)

    // 静态路由不依赖菜单权限，初始化后直接恢复目标地址。
    // 强制改密：不因 isStaticRoute 整放，仅白名单（与 handleForceChangePassword 对齐）
    if (isStaticRoute(to.path)) {
      routeInitInProgress = false
      const userStoreForOtp = useUserStore()
      if (needsForceChangePassword(userStoreForOtp) && !isForceChangeAllowedPath(to.path)) {
        return { path: FORCE_CHANGE_PASSWORD_PATH, replace: true }
      }
      return {
        path: to.path,
        query: to.query,
        hash: to.hash,
        replace: true
      }
    }

    // 强制改密优先：一次性口令首次登录只放行个人中心
    const userStore = useUserStore()
    if (needsForceChangePassword(userStore)) {
      routeInitInProgress = false
      return {
        path: FORCE_CHANGE_PASSWORD_PATH,
        replace: true
      }
    }

    const { homePath } = useCommon()
    const { path: validatedPath, hasPermission } = RoutePermissionValidator.validatePath(
      to.path,
      menuList,
      homePath.value || '/'
    )

    routeInitInProgress = false

    if (!hasPermission) {
      closeLoading()
      console.warn(`[RouteGuard] 用户无权限访问路径: ${to.path}，已跳转到首页`)
      return {
        path: validatedPath,
        replace: true
      }
    }
    return {
      path: to.path,
      query: to.query,
      hash: to.hash,
      replace: true
    }
  } catch (error) {
    if (epoch !== sessionEpoch) return false
    console.error('[RouteGuard] 动态路由注册失败:', error)
    closeLoading()

    // 401 错误：axios 拦截器已处理退出登录，取消当前导航
    if (isUnauthorizedError(error)) {
      routeInitInProgress = false
      return false
    }

    routeInitFailed = true
    routeInitInProgress = false

    if (isHttpError(error)) {
      console.error(`[RouteGuard] 错误码: ${error.code}, 消息: ${error.message}`)
    }

    return { name: 'Exception500', replace: true }
  }
}

/**
 * 获取用户信息
 */
async function fetchUserInfo(epoch: number): Promise<void> {
  const userStore = useUserStore()
  const data = await fetchGetUserInfo()
  if (epoch !== sessionEpoch) return
  userStore.setUserInfo(data)
  // 埋点身份绑定（$identify；事件级 user_id 最终由服务端按 token 裁定）
  trackIdentify(data.userId)
  // 按后端策略开关并锁定全局水印（等保：用户名+租户+时间，防截屏泄露溯源）
  const settingStore = useSettingStore()
  const watermarkEnforced = !!data.watermark
  settingStore.setWatermarkLocked(watermarkEnforced)
  settingStore.setWatermarkVisible(watermarkEnforced)
  // 检查并清理工作台标签页（如果是不同用户登录）
  userStore.checkAndClearWorktabs()
  // 登录成功 / 刷新恢复登录态后拉取接口传输密钥（只存内存；失败则禁用加密）
  // silent：避免与 crypto 演示页 Alert 双提示；失败由演示页或后续加密请求呈现
  if (!data.needChangePassword) await ensureTransportKey(true, { silent: true })
}

/**
 * 立即重置路由相关状态（登录成功前调用，取消尚未执行的登出延迟清理）
 */
export function resetRouterStateImmediate(): void {
  if (resetRouterTimer) {
    clearTimeout(resetRouterTimer)
    resetRouterTimer = null
  }

  if (pendingLoading) {
    loadingService.hideLoading()
    resetPendingLoading()
  }
  routeRegistry?.unregister()
  IframeRouteManager.getInstance().clear()

  const menuStore = useMenuStore()
  menuStore.removeAllDynamicRoutes()
  menuStore.setMenuList([])

  resetRouteInitState()
}

/**
 * 重置路由相关状态（登出时延迟执行，避免跳转登录页瞬间白屏）
 */
export function resetRouterState(delay: number): void {
  if (resetRouterTimer) {
    clearTimeout(resetRouterTimer)
    resetRouterTimer = null
  }

  if (delay <= 0) {
    resetRouterStateImmediate()
    return
  }

  resetRouterTimer = setTimeout(() => {
    resetRouterTimer = null
    resetRouterStateImmediate()
  }, delay)
}

/**
 * 处理根路径重定向到首页
 * @returns 需重定向时返回目标路由，否则返回 null
 */
function handleRootPathRedirect(to: RouteLocationNormalized): RouteLocationRaw | null {
  if (to.path !== '/') {
    return null
  }

  const { homePath } = useCommon()
  if (homePath.value && homePath.value !== '/') {
    return { path: homePath.value, replace: true }
  }

  return null
}

/**
 * 判断是否为未授权错误（401）
 */
function isUnauthorizedError(error: unknown): boolean {
  return isHttpError(error) && error.code === ApiStatus.unauthorized
}
