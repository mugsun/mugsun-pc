/**
 * 配置类型定义模块
 *
 * 提供系统配置相关的类型定义
 *
 * ## 主要功能
 *
 * - 主题设置类型
 * - 菜单布局类型
 * - 节日配置类型
 * - 系统基础配置类型
 * - 快速入口配置类型
 * - 顶部栏功能配置类型
 * - 环境配置类型
 * - 应用配置类型
 *
 * ## 使用场景
 *
 * - 系统配置文件类型约束
 * - 配置项类型定义
 * - 配置数据验证
 *
 * @module types/config/index
 */

import { MenuTypeEnum, SystemThemeEnum } from '@/enums/appEnum'
import { MenuThemeType, SystemThemeTypes } from '@/types/store'

// 主题设置
export interface ThemeSetting {
  /** 主题名称 */
  name: string
  /** 系统主题类型 */
  theme: SystemThemeEnum
  /** 主题颜色数组 */
  color: string[]
  /** 左侧线条颜色 */
  leftLineColor: string
  /** 右侧线条颜色 */
  rightLineColor: string
  /** 主题图片（已改为纯 CSS 高清预览，仅作可选扩展） */
  img?: string
}

// 菜单布局
export interface MenuLayout {
  /** 布局名称 */
  name: string
  /** 菜单类型值 */
  value: MenuTypeEnum
  /** 布局预览图（已改为纯 CSS 高清预览，仅作可选扩展） */
  img?: string
  /** 布局描述 */
  description?: string
}

// 节日配置
export interface FestivalConfig {
  /** 节日日期（单日）或开始日期（日期范围） */
  date: string
  /** 节日结束日期（可选，用于跨日期节日） */
  endDate?: string
  /** 节日名称 */
  name: string
  /** 烟花图片 */
  image: string
  /** 滚动文本 */
  scrollText: string
  /** 是否激活 */
  isActive?: boolean
  /** 烟花播放次数（可选，默认为 3 次） */
  count?: number
}

// 系统基础配置
export interface SystemBasicConfig {
  // 系统名称
  name: string
  // 系统描述
  description?: string
  // 系统logo
  logo?: string
  // 系统favicon
  favicon?: string
  // 版权信息
  copyright?: string
}

// 快速入口基础项
export interface FastEnterBaseItem {
  /** 名称 */
  name: string
  /** 是否启用 */
  enabled?: boolean
  /** 排序权重 */
  order?: number
  /** 路由名称 */
  routeName?: string
  /** 外部链接 */
  link?: string
}

// 快速入口应用项
export interface FastEnterApplication extends FastEnterBaseItem {
  /** 应用描述 */
  description: string
  /** 图标代码 */
  icon: string
  /** 图标颜色 */
  iconColor: string
}

// 快速链接项
export type FastEnterQuickLink = FastEnterBaseItem

// 快速入口配置
export interface FastEnterConfig {
  /** 应用列表 */
  applications: FastEnterApplication[]
  /** 快速链接 */
  quickLinks: FastEnterQuickLink[]
  /** 显示条件（屏幕宽度） */
  minWidth?: number
}

// 认证页整体布局：split（左右分屏大留白）/ center（居中极简卡片）
export type AuthLayoutMode = 'center' | 'split'

// 认证页背景肌理风格（零图片，自动跟随亮暗与主题主色）
export type AuthStagePattern = 'grid' | 'fluted' | 'minimal' | 'custom'

// 分屏模式左侧主视觉风格：artwork（微立体玻璃工作台插画）/ minimal（纯排版大留白）/ custom（自定义主图）
export type AuthHeroStyle = 'artwork' | 'minimal' | 'custom'

// 认证页视觉舞台与布局配置（零图片白标定制入口）
export interface AuthStageConfig {
  /** 整体布局：split（默认，大厂左右分屏·大留白）/ center（居中极简卡片） */
  layout: AuthLayoutMode
  /** 背景肌理：grid（默认，精工坐标网格+柔光）/ fluted（建筑长虹玻璃光场）/ minimal（纯粹柔光）/ custom（可选企业全幅背景图） */
  pattern: AuthStagePattern
  /** 仅 split 模式生效的左侧主视觉风格：artwork（默认）/ minimal / custom */
  heroStyle?: AuthHeroStyle
  /** 仅 heroStyle === 'custom' 时生效，支持 URL 或静态 import；未填则自动回退 artwork */
  heroImage?: {
    light?: string
    dark?: string
  }
  /** 仅 pattern === 'custom' 时使用；未配置则自动回退到 grid */
  customImage?: {
    light?: string
    dark?: string
  }
  /** 仅 layout === 'split' 左侧展示的主标题（支持 i18n key 或直出业务文案） */
  headline?: string
  /** 仅 layout === 'split' 左侧展示的副标题（支持 i18n key 或直出业务文案） */
  subtitle?: string
  /** 底部版权 / 备案信息（支持 i18n key 或直出文案；设为 false 或空串隐藏） */
  copyright?: string | false
}

// 系统配置
export interface SystemConfig {
  // 系统基础信息
  systemInfo: SystemBasicConfig
  // 系统主题样式
  systemThemeStyles: SystemThemeTypes
  // 设置主题列表
  settingThemeList: ThemeSetting[]
  // 菜单布局列表
  menuLayoutList: MenuLayout[]
  // 主题列表
  themeList: MenuThemeType[]
  // 暗色菜单样式
  darkMenuStyles: MenuThemeType[]
  // 系统主色调
  systemMainColor: readonly string[]
  // 快速入口配置
  fastEnter?: FastEnterConfig
  // 顶部栏功能配置
  headerBar?: HeaderBarFeatureConfig
  // 认证页左侧视觉舞台配置
  authStage?: AuthStageConfig
}

// 环境配置
export interface EnvConfig {
  // 环境名称
  NODE_ENV: string
  // 应用版本
  VITE_VERSION: string
  // 应用端口
  VITE_PORT: string
  // 应用基础路径
  VITE_BASE_URL: string
  // API 地址
  VITE_API_URL: string
  // 是否开启 Mock
  VITE_USE_MOCK?: string
  // 是否开启压缩
  VITE_USE_GZIP?: string
  // 是否开启 CDN
  VITE_USE_CDN?: string
}

// 应用配置
export interface AppConfig extends SystemConfig {
  // 环境配置
  env: EnvConfig
  // 开发模式
  isDev: boolean
  // 生产模式
  isProd: boolean
  // 测试模式
  isTest: boolean
}

// 功能配置项基础接口
export interface FeatureConfigItem {
  enabled: boolean
  description: string
}

// 顶部栏功能配置接口
export interface HeaderBarFeatureConfig {
  /** 菜单按钮 */
  menuButton: FeatureConfigItem
  /** 刷新按钮 */
  refreshButton: FeatureConfigItem
  /** 快速入口 */
  fastEnter: FeatureConfigItem & Pick<FastEnterConfig, 'minWidth'>
  /** 面包屑导航 */
  breadcrumb: FeatureConfigItem
  /** 全局搜索 */
  globalSearch: FeatureConfigItem
  /** 全屏功能 */
  fullscreen: FeatureConfigItem
  /** 通知功能 */
  notification: FeatureConfigItem
  /** 聊天功能 */
  chat: FeatureConfigItem
  /** 多语言切换 */
  language: FeatureConfigItem
  /** 在线帮助 */
  help: FeatureConfigItem
  /** 设置面板 */
  settings: FeatureConfigItem
  /** 主题切换 */
  themeToggle: FeatureConfigItem
}
