/**
 * 路由注册核心类
 *
 * 负责动态路由的注册、验证和管理
 *
 * @module router/core/RouteRegistry
 */

import type { Router, RouteRecordRaw } from 'vue-router'
import type { AppRouteRecord } from '@/types/router'
import { ComponentLoader } from './ComponentLoader'
import { RouteValidator } from './RouteValidator'
import { RouteTransformer } from './RouteTransformer'
import { IframeRouteManager } from './IframeRouteManager'
import type { useMenuStore } from '@/store/modules/menu'

function rollback(disposers: (() => void)[]): void {
  for (let i = disposers.length - 1; i >= 0; i--) {
    try {
      disposers[i]()
    } catch {
      // 单项清理失败不应跳过其余回滚或覆盖原始安装错误。
    }
  }
}

export class RouteRegistry {
  private router: Router
  private componentLoader: ComponentLoader
  private validator: RouteValidator
  private transformer: RouteTransformer
  private removeRouteFns: (() => void)[] = []
  private registered = false

  constructor(router: Router) {
    this.router = router
    this.componentLoader = new ComponentLoader()
    this.validator = new RouteValidator()
    this.transformer = new RouteTransformer(this.componentLoader)
  }

  /**
   * 注册动态路由
   */
  register(menuList: AppRouteRecord[], menuStore?: ReturnType<typeof useMenuStore>): void {
    if (this.registered) {
      console.warn('[RouteRegistry] 路由已注册，跳过重复注册')
      return
    }

    // 验证路由配置
    const validationResult = this.validator.validate(menuList)
    if (!validationResult.valid) {
      throw new Error(`路由配置验证失败: ${validationResult.errors.join(', ')}`)
    }

    const iframes = IframeRouteManager.getInstance()
    const undo = [iframes.checkpoint()]
    const removers: (() => void)[] = []
    try {
      for (const route of menuList) {
        if (!route.name || this.router.hasRoute(route.name)) continue
        const config = this.transformer.transform(route) as RouteRecordRaw
        // Vue Router 会隐式移除重名记录，正常的 disposer 无法还原它。
        this.checkChildNames(config.children ?? [])
        // 一级页面的布局包装没有名字。给它独立标识，以便 addRoute 在写入后抛错时回收整棵树。
        const name = config.name || Symbol()
        const disposerRef: { fn?: () => void } = {}
        let active = true
        const dispose = () => {
          if (!active) return
          active = false
          if (disposerRef.fn) disposerRef.fn()
          else if (this.router.hasRoute(name)) this.router.removeRoute(name)
        }
        undo.push(dispose)
        disposerRef.fn = this.router.addRoute({ ...config, name })
        removers.push(dispose)
      }

      iframes.save()
      if (menuStore) {
        const homePath = menuStore.getHomePath()
        const previous = {
          menuList: menuStore.menuList,
          removeRouteFns: [...menuStore.removeRouteFns]
        }
        undo.push(() => menuStore.setHomePath(homePath))
        undo.push(() =>
          menuStore.$patch((state) => {
            state.menuList = previous.menuList
            state.removeRouteFns = previous.removeRouteFns
          })
        )
        menuStore.setMenuList(menuList)
        menuStore.addRemoveRouteFns(removers)
      }
      this.removeRouteFns = removers
      this.registered = true
    } catch (error) {
      rollback(undo)
      throw error
    }
  }

  private checkChildNames(children: RouteRecordRaw[]): void {
    for (const child of children) {
      if (child.name && this.router.hasRoute(child.name)) {
        throw new Error('动态路由名称与现有路由冲突')
      }
      this.checkChildNames(child.children ?? [])
    }
  }

  /**
   * 移除所有动态路由
   */
  unregister(): void {
    rollback(this.removeRouteFns)
    this.removeRouteFns = []
    this.registered = false
  }

  /**
   * 检查是否已注册
   */
  isRegistered(): boolean {
    return this.registered
  }

  /**
   * 获取移除函数列表（用于 store 管理）
   */
  getRemoveRouteFns(): (() => void)[] {
    return [...this.removeRouteFns]
  }
}
