import { AppRouteRecord } from '@/types/router'

/**
 * 微服务治理驾驶舱路由（可插拔可选模块，仅 mugsun-cloud 运行时且具备管理员权限时挂载）。
 * 所有图标均已收录在 offline-icons.json 且具备 distinct -fill 激活态字形。
 */
export const cloudRoutes: AppRouteRecord = {
  path: '/cloud',
  name: 'Cloud',
  component: '/index/index',
  meta: {
    title: 'menus.cloud.title',
    icon: 'ri:cloud-line',
    roles: ['R_SUPER', 'R_ADMIN', 'admin']
  },
  children: [
    {
      path: 'overview',
      name: 'CloudOverview',
      component: '/cloud/overview',
      meta: {
        title: 'menus.cloud.overview',
        icon: 'ri:dashboard-line',
        keepAlive: true,
        roles: ['R_SUPER', 'R_ADMIN', 'admin']
      }
    },
    {
      path: 'traffic',
      name: 'CloudTraffic',
      component: '/cloud/traffic',
      meta: {
        title: 'menus.cloud.traffic',
        icon: 'ri:git-branch-line',
        keepAlive: true,
        roles: ['R_SUPER', 'R_ADMIN', 'admin']
      }
    },
    {
      path: 'security',
      name: 'CloudSecurity',
      component: '/cloud/security',
      meta: {
        title: 'menus.cloud.security',
        icon: 'ri:shield-keyhole-line',
        keepAlive: true,
        roles: ['R_SUPER', 'R_ADMIN', 'admin']
      }
    },
    {
      path: 'observability',
      name: 'CloudObservability',
      component: '/cloud/observability',
      meta: {
        title: 'menus.cloud.observability',
        icon: 'ri:line-chart-line',
        keepAlive: true,
        roles: ['R_SUPER', 'R_ADMIN', 'admin']
      }
    }
  ]
}
