/**
 * 快速入口配置
 * 包含：应用列表、快速链接等配置
 * 仅保留已登录管理台真实常用入口（已移除登录/注册/忘记密码等认证外链）
 */
import type { FastEnterConfig } from '@/types/config'

const fastEnterConfig: FastEnterConfig = {
  // 显示条件（屏幕宽度）
  minWidth: 1200,
  // 应用列表（name/description 为 i18n key，由渲染侧 $t 解析）
  applications: [
    {
      name: 'menus.dashboard.console',
      description: 'components.fastEnter.consoleDesc',
      icon: 'ri:pie-chart-line',
      iconColor: '#377dff',
      enabled: true,
      order: 1,
      routeName: 'Console'
    },
    {
      name: 'menus.system.user',
      description: '',
      icon: 'ri:user-line',
      iconColor: '#0e7a56',
      enabled: true,
      order: 2,
      routeName: 'User'
    },
    {
      name: 'menus.system.role',
      description: '',
      icon: 'ri:user-settings-line',
      iconColor: '#7c3aed',
      enabled: true,
      order: 3,
      routeName: 'Role'
    },
    {
      name: 'menus.system.menu',
      description: '',
      icon: 'ri:menu-line',
      iconColor: '#d97706',
      enabled: true,
      order: 4,
      routeName: 'Menus'
    },
    {
      name: 'menus.system.notice',
      description: '',
      icon: 'ri:notification-2-line',
      iconColor: '#dc2626',
      enabled: true,
      order: 5,
      routeName: 'Notice'
    },
    {
      name: 'menus.system.changelog',
      description: 'components.fastEnter.changelogDesc',
      icon: 'ri:history-line',
      iconColor: '#0284c7',
      enabled: true,
      order: 6,
      routeName: 'ChangeLog'
    }
  ],
  // 快速链接（name 为 i18n key，仅保留已登录常用功能页）
  quickLinks: [
    {
      name: 'menus.system.userCenter',
      enabled: true,
      order: 1,
      routeName: 'UserCenter'
    },
    {
      name: 'menus.system.myNotice',
      enabled: true,
      order: 2,
      routeName: 'MyNotice'
    },
    {
      name: 'menus.system.message',
      enabled: true,
      order: 3,
      routeName: 'Message'
    },
    {
      name: 'menus.system.flowCenter',
      enabled: true,
      order: 4,
      routeName: 'FlowCenter'
    },
    {
      name: 'menus.system.gen',
      enabled: true,
      order: 5,
      routeName: 'Gen'
    }
  ]
}

export default Object.freeze(fastEnterConfig)
