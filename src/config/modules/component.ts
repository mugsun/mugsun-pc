/**
 * 全局组件配置
 *
 * 统一管理系统级全局组件的注册。
 * 这些组件会在应用启动时全局注册，可在任何地方使用。
 *
 * ## 主要功能
 *
 * - 组件配置 - 集中管理全局组件的配置信息
 * - 异步加载 - 使用 defineAsyncComponent 实现按需加载
 * - 开关控制 - 支持通过 enabled 字段启用/禁用组件
 * - 配置查询 - 提供工具函数快速查询组件配置
 *
 * @module config/component
 */

import { defineAsyncComponent, type Component } from 'vue'
import { $t } from '@/locales'

/**
 * 全局组件配置列表
 */
export const globalComponentsConfig: GlobalComponentConfig[] = [
  {
    get name() {
      return $t('config.component.settingsPanel')
    },
    key: 'settings-panel',
    component: defineAsyncComponent(
      () => import('@/components/core/layouts/art-settings-panel/index.vue')
    ),
    enabled: true
  },
  {
    get name() {
      return $t('config.component.globalSearch')
    },
    key: 'global-search',
    component: defineAsyncComponent(
      () => import('@/components/core/layouts/art-global-search/index.vue')
    ),
    enabled: true
  },
  {
    get name() {
      return $t('config.component.watermark')
    },
    key: 'watermark',
    component: defineAsyncComponent(
      () => import('@/components/core/others/art-watermark/index.vue')
    ),
    enabled: true
  },
  {
    get name() {
      return $t('config.component.helpDrawer')
    },
    key: 'help-drawer',
    component: defineAsyncComponent(
      () => import('@/components/core/layouts/art-help-drawer/index.vue')
    ),
    enabled: true
  },
  {
    get name() {
      return $t('config.component.feedbackDialog')
    },
    key: 'feedback-dialog',
    component: defineAsyncComponent(
      () => import('@/components/core/layouts/art-feedback-dialog/index.vue')
    ),
    enabled: true
  },
  {
    get name() {
      return $t('topBar.user.lockScreen')
    },
    key: 'screen-lock',
    component: defineAsyncComponent(
      () => import('@/components/core/layouts/art-screen-lock/index.vue')
    ),
    enabled: true
  }
]

/**
 * 全局组件配置接口
 */
export interface GlobalComponentConfig {
  /** 组件名称 */
  name: string
  /** 组件标识 */
  key: string
  /** 组件 */
  component: Component
  /** 是否启用 */
  enabled?: boolean
  /** 组件描述 */
  description?: string
}

/**
 * 获取启用的全局组件
 * @returns 已启用的组件配置列表
 */
export const getEnabledGlobalComponents = () => {
  return globalComponentsConfig.filter((config) => config.enabled !== false)
}

/**
 * 根据 key 获取组件配置
 * @param key 组件标识
 * @returns 组件配置对象
 */
export const getGlobalComponentByKey = (key: string) => {
  return globalComponentsConfig.find((config) => config.key === key)
}
