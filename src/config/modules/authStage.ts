/**
 * 认证页（登录 / 注册 / 忘记密码）左侧视觉舞台配置
 *
 * 下游业务团队二次开发无需制作或替换任何背景图片：
 * - 默认 pattern: 'fluted' 为纯 CSS3 建筑长虹玻璃光场，自动跟随系统亮/暗模式与任意主题主色；
 * - 如需更换风格，可切换为 'grid'（极简工程网格）或 'minimal'（纯粹柔光场）；
 * - 确需使用企业自有品牌大图时，将 pattern 设为 'custom' 并填写 customImage.light / dark；
 * - 所有文案字段均支持直接填写中文/英文字符串，或填写 i18n key 自动按当前语言翻译。
 *
 * @module config/modules/authStage
 */

import type { AuthStageConfig } from '@/types/config'

export const authStageConfig: AuthStageConfig = {
  pattern: 'fluted',
  versionBadge: 'v1.0',
  headline: 'login.leftView.title',
  subtitle: 'login.leftView.subTitle',
  showShowcaseCard: true,
  showcase: {
    title: 'pages.auth.leftView.cardTitle',
    status: 'pages.auth.leftView.cardStatus',
    showTrend: true,
    highlights: [
      {
        icon: 'ri:building-line',
        label: 'pages.auth.leftView.pillarTenant',
        value: 'pages.auth.leftView.cardMetricA'
      },
      {
        icon: 'ri:lock-2-line',
        label: 'pages.auth.leftView.pillarCaptcha',
        value: 'pages.auth.leftView.cardMetricB'
      },
      {
        icon: 'ri:shield-keyhole-line',
        label: 'pages.auth.leftView.pillarCrypto',
        value: 'pages.auth.leftView.cardMetricC'
      }
    ]
  },
  footerItems: ['Spring Boot 4', 'Vue 3', 'PG / MySQL / DM8 / openGauss / Kingbase / Oracle']
}

export default authStageConfig
