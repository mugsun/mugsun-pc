/**
 * 认证页（登录 / 注册 / 忘记密码）布局与背景视觉配置
 *
 * 下游业务团队二次开发无需制作或替换任何背景图片：
 * - layout: 一行切换整体布局——'center'（默认，居中极简卡片）/ 'split'（左右分屏大留白）；
 * - pattern: 背景肌理全部为纯 CSS3，自动跟随系统亮/暗模式与任意主题主色：
 *   'grid'（默认，精工坐标网格 + 天窗柔光）/ 'fluted'（建筑长虹玻璃光场）/ 'minimal'（纯粹柔光）/
 *   'custom'（确需企业自有品牌大图时使用，填写 customImage.light / dark；未配置自动回退 'grid'）；
 * - headline / subtitle / copyright 均支持直接填写业务文案，或填写 i18n key 自动翻译。
 *
 * @module config/modules/authStage
 */

import type { AuthStageConfig } from '@/types/config'

export const authStageConfig: AuthStageConfig = {
  layout: 'center',
  pattern: 'grid',
  headline: 'login.leftView.title',
  subtitle: 'login.leftView.subTitle',
  copyright: '© 2026 Mugsun'
}

export default authStageConfig
