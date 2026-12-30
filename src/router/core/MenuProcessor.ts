/**
 * 菜单处理器
 *
 * 负责菜单数据的获取、过滤和处理
 *
 * @module router/core/MenuProcessor
 */

import type { AppRouteRecord } from '@/types/router'
import { useUserStore } from '@/store/modules/user'
import { useAppMode } from '@/hooks/core/useAppMode'
import { fetchGetMenuList } from '@/api/system-manage'
import { asyncRoutes } from '../routes/asyncRoutes'
import { cloudRoutes, menuGroupTitles } from '../modules'
import { RoutesAlias } from '../routesAlias'
import { formatMenuTitle } from '@/utils'
import { availableModules, isModulePathAvailable } from '../modules/availability'
import { matchPermission } from '@/utils/permission'

const CLOUD_ADMIN_ROLES = ['R_SUPER', 'R_ADMIN', 'admin']
const TRACK_ERROR_PATH = '/track/error'
const TRACK_ERROR_ISSUE_PATH = '/track/error-issue'

function isCloudPath(path: string): boolean {
  return path === '/cloud' || path.startsWith('/cloud/')
}

function hasCloudMenuAccess(info: { roles?: string[]; buttons?: string[] } | undefined): boolean {
  if (!info) return false
  const roles = info.roles ?? []
  if (roles.some((r) => CLOUD_ADMIN_ROLES.includes(r))) return true
  const buttons = info.buttons ?? []
  return matchPermission(buttons, 'sys:cloud:view')
}

export class MenuProcessor {
  /**
   * 获取菜单数据
   */
  async getMenuList(): Promise<AppRouteRecord[]> {
    const { info } = useUserStore()
    const allowed = info?.menus
    // 未绑套餐为 null/undefined；空名单明确禁用所有业务菜单。
    if (Array.isArray(allowed) && allowed.length === 0) return []

    const { isFrontendMode } = useAppMode()
    let menuList = isFrontendMode.value
      ? this.processFrontendMenu()
      : await this.processBackendMenu()
    if (!menuList.length) return []

    // 先做兼容补项，再统一取交集，避免 Cloud / Track 补菜单绕过套餐。
    const modules = availableModules(info)
    if (
      modules.cloud &&
      cloudRoutes &&
      hasCloudMenuAccess(info) &&
      !this.containsCloudRoute(menuList)
    ) {
      menuList = [...menuList, cloudRoutes]
    }
    menuList = this.filterMenus(menuList, modules, Array.isArray(allowed) ? new Set(allowed) : null)

    // 在规范化路径之前，验证原始路径配置
    this.validateMenuPaths(menuList)

    // 规范化路径（将相对路径转换为完整路径）
    return this.normalizeMenuPaths(menuList)
  }

  /**
   * 强制改密期间的菜单：只有改密表单所在的那一页，外面套它所属的目录壳。
   *
   * 这时后端除改密、登出、身份接口外一律拒绝，菜单接口取不到；照常回退静态路由再按角色过滤，
   * 持自定义角色的用户会被滤掉整棵 /system，改密页落到 404、改不了密。所以这里不取菜单、不看角色。
   */
  getForceChangePasswordMenuList(pagePath: string): AppRouteRecord[] {
    for (const root of asyncRoutes) {
      const page = root.children?.find(
        (child) => this.buildFullPath(child.path || '', root.path || '') === pagePath
      )
      if (page) {
        const shell: AppRouteRecord = {
          ...root,
          meta: { ...root.meta, roles: undefined },
          children: [{ ...page, meta: { ...page.meta, roles: undefined } }]
        }
        return this.normalizeMenuPaths([shell])
      }
    }
    return []
  }

  /**
   * 处理前端控制模式的菜单
   */
  private processFrontendMenu(): AppRouteRecord[] {
    const roles = useUserStore().info?.roles
    return roles?.length ? this.filterMenuByRoles(asyncRoutes, roles) : [...asyncRoutes]
  }

  /** 模块与套餐取交集。只保留可用页面、外链、iframe 及其祖先，空目录不能凭名称获权。 */
  private filterMenus(
    menu: AppRouteRecord[],
    modules: ReturnType<typeof availableModules>,
    allowed: Set<string> | null,
    parentPath = ''
  ): AppRouteRecord[] {
    const result: AppRouteRecord[] = []
    for (const item of menu) {
      const path = this.buildFullPath(item.path || '', parentPath)
      const component = item.component
      if (!isModulePathAvailable(path, modules)) continue
      if (typeof component === 'string' && !isModulePathAvailable(component, modules)) continue

      if (item.children?.length) {
        const children = this.filterMenus(item.children, modules, allowed, path)
        if (children.length) result.push({ ...item, children })
        continue
      }

      const isPage =
        typeof component === 'function' || (component?.trim() && component !== RoutesAlias.Layout)
      if (!isPage && !item.meta?.link?.trim() && item.meta?.isIframe !== true) continue
      if (allowed && !allowed.has(String(item.name ?? ''))) continue
      result.push({ ...item })
    }
    return result
  }

  /**
   * 处理后端控制模式的菜单
   * 后端空树保留为空；请求失败由守卫处理，不扩大为静态菜单权限。
   */
  private async processBackendMenu(): Promise<AppRouteRecord[]> {
    const menuList = await fetchGetMenuList()
    this.adoptStaticNames(menuList)
    return this.ensureTrackErrorIssueMenu(menuList)
  }

  /**
   * 后端已下发 /track/error（具备 sys:track-error:list 读权限）且尚未下发 /track/error-issue 时，
   * 从静态路由提取 TrackErrorIssue 紧邻插入 /track/error 之后，严格继承后端授权边界。
   */
  private ensureTrackErrorIssueMenu(menuList: AppRouteRecord[]): AppRouteRecord[] {
    if (this.containsRoutePath(menuList, TRACK_ERROR_ISSUE_PATH)) {
      return menuList
    }
    if (!this.containsRoutePath(menuList, TRACK_ERROR_PATH)) {
      return menuList
    }
    const staticIssue = this.findStaticRouteByPath(TRACK_ERROR_ISSUE_PATH)
    if (!staticIssue) {
      return menuList
    }
    const insertAfterError = (items: AppRouteRecord[], parentPath = ''): AppRouteRecord[] => {
      const next: AppRouteRecord[] = []
      for (const item of items) {
        const fullPath = this.buildFullPath(item.path || '', parentPath)
        const cloned: AppRouteRecord = item.children?.length
          ? { ...item, children: insertAfterError(item.children, fullPath) }
          : { ...item }
        next.push(cloned)
        if (fullPath === TRACK_ERROR_PATH) {
          const issuePath =
            parentPath.replace(/\/$/, '') === '/track' ? 'error-issue' : TRACK_ERROR_ISSUE_PATH
          next.push({
            ...staticIssue,
            path: issuePath,
            meta: { ...staticIssue.meta, roles: undefined }
          })
        }
      }
      return next
    }
    return insertAfterError(menuList)
  }

  private containsRoutePath(
    menuList: AppRouteRecord[],
    targetPath: string,
    parentPath = ''
  ): boolean {
    for (const item of menuList) {
      const fullPath = this.buildFullPath(item.path || '', parentPath)
      if (fullPath === targetPath) return true
      if (item.children?.length && this.containsRoutePath(item.children, targetPath, fullPath)) {
        return true
      }
    }
    return false
  }

  private findStaticRouteByPath(
    targetPath: string,
    routes: AppRouteRecord[] = asyncRoutes,
    parentPath = ''
  ): AppRouteRecord | undefined {
    for (const route of routes) {
      const fullPath = this.buildFullPath(route.path || '', parentPath)
      if (fullPath === targetPath) return route
      if (route.children?.length) {
        const found = this.findStaticRouteByPath(targetPath, route.children, fullPath)
        if (found) return found
      }
    }
    return undefined
  }

  private containsCloudRoute(menuList: AppRouteRecord[], parentPath = ''): boolean {
    for (const item of menuList) {
      const fullPath = this.buildFullPath(item.path || '', parentPath)
      if (isCloudPath(fullPath)) return true
      if (item.children?.length && this.containsCloudRoute(item.children, fullPath)) {
        return true
      }
    }
    return false
  }

  /**
   * 菜单名对齐静态路由（后端返回的派生名 → 静态路由 name）。
   * 按「父路径拼接」计算全路径与 asyncRoutes 索引匹配；匹配不到保留后端派生名（新生成/外部菜单）。
   * 标题同步对齐：命中静态路由即以其 menus.* i18n key 替换后端中文名，未命中保留后端原文。
   */
  private adoptStaticNames(menuList: AppRouteRecord[], parentPath = ''): void {
    const index = this.staticRouteIndex()
    for (const item of menuList) {
      const fullPath = this.buildFullPath(item.path || '', parentPath)
      const staticRoute = index.get(fullPath)
      if (staticRoute) {
        if (staticRoute.name) {
          item.name = staticRoute.name
        }
        if (item.meta && staticRoute.title) {
          item.meta = { ...item.meta, title: staticRoute.title }
        }
      }
      if (item.children?.length) {
        this.adoptStaticNames(item.children, fullPath)
      }
    }
  }

  /** 静态路由 全路径 → name/title 索引（惰性构建一次） */
  private _staticRouteIndex?: Map<string, { name?: string; title?: string }>
  private staticRouteIndex(): Map<string, { name?: string; title?: string }> {
    if (this._staticRouteIndex) {
      return this._staticRouteIndex
    }
    const index = new Map<string, { name?: string; title?: string }>()
    const walk = (routes: AppRouteRecord[], parentPath = '') => {
      for (const route of routes) {
        const fullPath = this.buildFullPath(route.path || '', parentPath)
        index.set(fullPath, {
          name: route.name ? String(route.name) : undefined,
          title: route.meta?.title
        })
        if (route.children?.length) {
          walk(route.children, fullPath)
        }
      }
    }
    walk(asyncRoutes)
    // 只做分组的菜单目录不在路由里，标题单独登记（已有同路径路由时以路由为准）
    for (const [fullPath, title] of Object.entries(menuGroupTitles)) {
      if (!index.has(fullPath)) {
        index.set(fullPath, { title })
      }
    }
    this._staticRouteIndex = index
    return index
  }

  /**
   * 根据角色过滤菜单
   */
  private filterMenuByRoles(menu: AppRouteRecord[], roles: string[]): AppRouteRecord[] {
    return menu.reduce((acc: AppRouteRecord[], item) => {
      const itemRoles = item.meta?.roles
      const hasPermission = !itemRoles || itemRoles.some((role) => roles?.includes(role))

      if (hasPermission) {
        const filteredItem = { ...item }
        if (filteredItem.children?.length) {
          filteredItem.children = this.filterMenuByRoles(filteredItem.children, roles)
        }
        acc.push(filteredItem)
      }

      return acc
    }, [])
  }

  /**
   * 验证菜单列表是否有效
   */
  validateMenuList(menuList: AppRouteRecord[]): boolean {
    return Array.isArray(menuList) && menuList.length > 0
  }

  /**
   * 规范化菜单路径
   * 将相对路径转换为完整路径，确保菜单跳转正确
   */
  private normalizeMenuPaths(menuList: AppRouteRecord[], parentPath = ''): AppRouteRecord[] {
    return menuList.map((item) => {
      // 构建完整路径
      const fullPath = this.buildFullPath(item.path || '', parentPath)

      // 递归处理子菜单
      const children = item.children?.length
        ? this.normalizeMenuPaths(item.children, fullPath)
        : item.children

      // 仅保留仍然可达的目录跳转，裁剪掉的目标不能把首页带到 404。
      let redirect = item.redirect
      if (
        children?.length &&
        (typeof redirect !== 'string' || !this.containsRoutePath(children, redirect))
      ) {
        redirect = this.resolveDefaultRedirect(children)
      }

      return {
        ...item,
        path: fullPath,
        redirect,
        children
      }
    })
  }

  /**
   * 为目录型菜单推导默认跳转地址
   */
  private resolveDefaultRedirect(children?: AppRouteRecord[]): string | undefined {
    if (!children?.length) {
      return undefined
    }

    for (const child of children) {
      if (this.isNavigableRoute(child)) {
        return child.path
      }

      const nestedRedirect = this.resolveDefaultRedirect(child.children)
      if (nestedRedirect) {
        return nestedRedirect
      }
    }

    return undefined
  }

  /**
   * 判断子路由是否可以作为默认落点
   */
  private isNavigableRoute(route: AppRouteRecord): boolean {
    return Boolean(
      route.path &&
      route.path !== '/' &&
      !route.children?.length &&
      !route.meta?.link &&
      route.meta?.isIframe !== true &&
      route.component &&
      route.component !== RoutesAlias.Layout
    )
  }

  /**
   * 验证菜单路径配置
   * 检测非一级菜单是否错误使用了 / 开头的路径
   */
  private validateMenuPaths(menuList: AppRouteRecord[], level = 1): void {
    menuList.forEach((route) => {
      if (!route.children?.length) return

      const parentName = String(route.name || route.path || '未知路由')

      route.children.forEach((child) => {
        const childPath = child.path || ''

        // 跳过合法的绝对路径：外部链接和 iframe 路由
        if (this.isValidAbsolutePath(childPath)) return

        // 绝对路径：能对上静态路由的是分组目录与真实地址前缀不一致（如 AI 二级目录），
        // 前端按绝对地址跳转，不记配置错误。对不上静态路由的仍然报错。
        if (childPath.startsWith('/') && !this.staticRouteIndex().has(childPath)) {
          this.logPathError(child, childPath, parentName, level)
        }
      })

      // 递归检查更深层级的子路由
      this.validateMenuPaths(route.children, level + 1)
    })
  }

  /**
   * 判断是否为合法的绝对路径
   */
  private isValidAbsolutePath(path: string): boolean {
    return (
      path.startsWith('http://') ||
      path.startsWith('https://') ||
      path.startsWith('/outside/iframe/')
    )
  }

  /**
   * 输出路径配置错误日志
   */
  private logPathError(
    route: AppRouteRecord,
    path: string,
    parentName: string,
    level: number
  ): void {
    const routeName = String(route.name || path || '未知路由')
    const menuTitle = route.meta?.title || routeName
    const suggestedPath = path.split('/').pop() || path.slice(1)

    console.error(
      `[路由配置错误] 菜单 "${formatMenuTitle(menuTitle)}" (name: ${routeName}, path: ${path}) 配置错误\n` +
        `  位置: ${parentName} > ${routeName}\n` +
        `  问题: ${level + 1}级菜单的 path 不能以 / 开头\n` +
        `  当前配置: path: '${path}'\n` +
        `  应该改为: path: '${suggestedPath}'`
    )
  }

  /**
   * 构建完整路径
   */
  private buildFullPath(path: string, parentPath: string): string {
    if (!path) return ''

    // 外部链接直接返回
    if (path.startsWith('http://') || path.startsWith('https://')) {
      return path
    }

    // 如果已经是绝对路径，直接返回
    if (path.startsWith('/')) {
      return path
    }

    // 拼接父路径和当前路径
    if (parentPath) {
      // 移除父路径末尾的斜杠，移除子路径开头的斜杠，然后拼接
      const cleanParent = parentPath.replace(/\/$/, '')
      const cleanChild = path.replace(/^\//, '')
      return `${cleanParent}/${cleanChild}`
    }

    // 没有父路径，添加前导斜杠
    return `/${path}`
  }
}
