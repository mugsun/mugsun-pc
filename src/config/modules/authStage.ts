/**
 * 认证页（登录 / 注册 / 忘记密码）布局与视觉舞台配置
 *
 * 下游业务团队二次开发无需制作或替换任何背景图片：
 * - layout: 一行切换整体布局——'split'（默认，大厂左右分屏·大留白）/ 'center'（居中极简卡片）；
 * - heroStyle（split 模式下生效）：'artwork'（默认，零图片零文字主题自适应微立体工作台插画）/
 *   'minimal'（纯排版大留白）/ 'custom'（自定义主图，填写 heroImage.light / dark；未填自动回退 'artwork'）；
 * - pattern: 背景肌理全部为纯 CSS3，自动跟随系统亮/暗模式与任意主题主色：
 *   'grid'（默认，精工坐标网格 + 柔光）/ 'fluted'（建筑长虹玻璃光场）/ 'minimal'（纯粹柔光）/
 *   'custom'（可选企业全幅背景图，填写 customImage.light / dark；未填自动回退 'grid'）；
 * - headline / subtitle / copyright 均支持直接填写业务文案，或填写 i18n key 自动翻译。
 *
 * @module config/modules/authStage
 */

import type { AuthStageConfig } from '@/types/config'

export const authStageConfig: AuthStageConfig = {
  layout: 'split',
  pattern: 'grid',
  heroStyle: 'artwork',
  headline: 'login.leftView.title',
  subtitle: 'login.leftView.subTitle',
  copyright: '© 2026 Mugsun'
}

export default authStageConfig
