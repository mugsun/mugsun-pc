/**
 * 组件加载器
 *
 * 负责动态加载 Vue 组件。核心页在 src/views；GIS / 埋点 / AI / 微服务治理页在 modules 下对应 views。
 *
 * @module router/core/ComponentLoader
 */

import { h } from 'vue'
import { enableAi, enableCloud, enableGis, enableTrack } from '@/modules/flags'

export class ComponentLoader {
  private modules: Record<string, () => Promise<any>>

  constructor() {
    // 排除页面私有子目录（components/modules/shared/drawer），避免非路由子组件被拆成独立入口并膨胀首屏清单
    const core = import.meta.glob([
      '../../views/**/*.vue',
      '!../../views/**/components/**/*.vue',
      '!../../views/**/modules/**/*.vue',
      '!../../views/**/shared/**/*.vue',
      '!../../views/**/drawer/**/*.vue'
    ])
    const gis = enableGis
      ? import.meta.glob([
          '../../../modules/gis/views/**/*.vue',
          '!../../../modules/gis/views/**/components/**/*.vue',
          '!../../../modules/gis/views/**/modules/**/*.vue',
          '!../../../modules/gis/views/**/shared/**/*.vue'
        ])
      : {}
    const track = enableTrack
      ? import.meta.glob([
          '../../../modules/track/views/**/*.vue',
          '!../../../modules/track/views/**/components/**/*.vue',
          '!../../../modules/track/views/**/modules/**/*.vue',
          '!../../../modules/track/views/**/shared/**/*.vue'
        ])
      : {}
    const ai = enableAi
      ? import.meta.glob([
          '../../../modules/ai/views/**/*.vue',
          '!../../../modules/ai/views/**/components/**/*.vue',
          '!../../../modules/ai/views/**/modules/**/*.vue',
          '!../../../modules/ai/views/**/shared/**/*.vue',
          '!../../../modules/ai/views/**/drawer/**/*.vue'
        ])
      : {}
    const cloud = enableCloud
      ? import.meta.glob([
          '../../../modules/cloud/views/**/*.vue',
          '!../../../modules/cloud/views/**/components/**/*.vue',
          '!../../../modules/cloud/views/**/modules/**/*.vue',
          '!../../../modules/cloud/views/**/shared/**/*.vue'
        ])
      : {}
    this.modules = { ...core }
    for (const [k, loader] of Object.entries(gis)) {
      const rel = k.replace('../../../modules/gis/views', '../../views/gis')
      this.modules[rel] = loader
    }
    for (const [k, loader] of Object.entries(track)) {
      const rel = k.replace('../../../modules/track/views', '../../views/track')
      this.modules[rel] = loader
    }
    for (const [k, loader] of Object.entries(ai)) {
      const rel = k.replace('../../../modules/ai/views', '../../views/ai')
      this.modules[rel] = loader
    }
    for (const [k, loader] of Object.entries(cloud)) {
      const rel = k.replace('../../../modules/cloud/views', '../../views/cloud')
      this.modules[rel] = loader
    }
  }

  /**
   * 加载组件
   */
  load(componentPath: string): () => Promise<any> {
    if (!componentPath) {
      return this.createEmptyComponent()
    }

    const fullPath = `../../views${componentPath}.vue`
    const fullPathWithIndex = `../../views${componentPath}/index.vue`
    const module = this.modules[fullPath] || this.modules[fullPathWithIndex]

    if (!module) {
      console.error(
        `[ComponentLoader] 未找到组件: ${componentPath}，尝试过的路径: ${fullPath} 和 ${fullPathWithIndex}`
      )
      return this.createErrorComponent(componentPath)
    }

    return module
  }

  loadLayout(): () => Promise<any> {
    return () => import('@/views/index/index.vue')
  }

  loadIframe(): () => Promise<any> {
    return () => import('@/views/outside/Iframe.vue')
  }

  private createEmptyComponent(): () => Promise<any> {
    return () =>
      Promise.resolve({
        render() {
          return h('div', {})
        }
      })
  }

  private createErrorComponent(componentPath: string): () => Promise<any> {
    return () =>
      Promise.resolve({
        render() {
          return h('div', { class: 'route-error' }, `组件未找到: ${componentPath}`)
        }
      })
  }
}
