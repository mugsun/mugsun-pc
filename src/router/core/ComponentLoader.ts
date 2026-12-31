/**
 * 组件加载器
 *
 * 负责动态加载 Vue 组件。核心页在 src/views；GIS / 埋点 / AI / 微服务治理页在 modules 下对应 views。
 *
 * @module router/core/ComponentLoader
 */

import { h } from 'vue'
import type { AppRouteLoader, RouteModule } from '@/types/router'
import { enableAi, enableCloud, enableGis, enableTrack } from '@/modules/flags'

export class ComponentLoader {
  private readonly modules: Record<string, AppRouteLoader>

  constructor() {
    // 排除页面私有子目录（components/modules/shared/drawer），避免非路由子组件被拆成独立入口并膨胀首屏清单
    const core = import.meta.glob<RouteModule>([
      '../../views/**/*.vue',
      '!../../views/**/components/**/*.vue',
      '!../../views/**/modules/**/*.vue',
      '!../../views/**/shared/**/*.vue',
      '!../../views/**/drawer/**/*.vue'
    ])
    const gis = enableGis
      ? import.meta.glob<RouteModule>([
          '../../../modules/gis/views/**/*.vue',
          '!../../../modules/gis/views/**/components/**/*.vue',
          '!../../../modules/gis/views/**/modules/**/*.vue',
          '!../../../modules/gis/views/**/shared/**/*.vue'
        ])
      : {}
    const track = enableTrack
      ? import.meta.glob<RouteModule>([
          '../../../modules/track/views/**/*.vue',
          '!../../../modules/track/views/**/components/**/*.vue',
          '!../../../modules/track/views/**/modules/**/*.vue',
          '!../../../modules/track/views/**/shared/**/*.vue'
        ])
      : {}
    const ai = enableAi
      ? import.meta.glob<RouteModule>([
          '../../../modules/ai/views/**/*.vue',
          '!../../../modules/ai/views/**/components/**/*.vue',
          '!../../../modules/ai/views/**/modules/**/*.vue',
          '!../../../modules/ai/views/**/shared/**/*.vue',
          '!../../../modules/ai/views/**/drawer/**/*.vue'
        ])
      : {}
    const cloud = enableCloud
      ? import.meta.glob<RouteModule>([
          '../../../modules/cloud/views/**/*.vue',
          '!../../../modules/cloud/views/**/components/**/*.vue',
          '!../../../modules/cloud/views/**/modules/**/*.vue',
          '!../../../modules/cloud/views/**/shared/**/*.vue'
        ])
      : {}
    this.modules = core
    for (const [name, views] of Object.entries({ gis, track, ai, cloud })) {
      for (const [path, loader] of Object.entries(views)) {
        const key = path.replace(`../../../modules/${name}/views`, `../../views/${name}`)
        this.modules[key] = loader
      }
    }
  }

  /**
   * 加载组件
   */
  load(componentPath: string): AppRouteLoader {
    if (!componentPath) {
      return this.createEmptyComponent()
    }

    const path = componentPath.replace(/^\/?/, '/').replace(/(?:\.vue|\/)$/, '')
    const fullPath = `../../views${path}.vue`
    const fullPathWithIndex = `../../views${path}/index.vue`
    const module = this.modules[fullPath] || this.modules[fullPathWithIndex]

    if (!module) {
      console.error(
        `[ComponentLoader] 未找到组件: ${componentPath}，尝试过的路径: ${fullPath} 和 ${fullPathWithIndex}`
      )
      return this.createErrorComponent(componentPath)
    }

    return module
  }

  loadLayout(): AppRouteLoader {
    return () => import('@/views/index/index.vue')
  }

  loadIframe(): AppRouteLoader {
    return () => import('@/views/outside/Iframe.vue')
  }

  private createEmptyComponent(): AppRouteLoader {
    return () =>
      Promise.resolve({
        render() {
          return h('div', {})
        }
      })
  }

  private createErrorComponent(componentPath: string): AppRouteLoader {
    return () =>
      Promise.resolve({
        render() {
          return h('div', { class: 'route-error' }, `组件未找到: ${componentPath}`)
        }
      })
  }
}
