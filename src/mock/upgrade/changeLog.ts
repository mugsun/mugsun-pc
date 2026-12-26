import { ref } from 'vue'

interface UpgradeLog {
  version: string
  title: string
  date: string
  detail?: string[]
  requireReLogin?: boolean
  remark?: string
}

export const upgradeLogList = ref<UpgradeLog[]>([
  {
    version: 'v1.0.0',
    title: 'Mugsun PC 1.0.0 正式发布',
    date: '2026-12-26',
    detail: [
      '系统管理、多租户运营、工作流、低代码建模与开放平台完整控制台',
      '内置可选 GIS 地理信息、Track 行为埋点与 AI 智能中心模块',
      '支持中英双语、亮暗主题自适应、国密传输加固与严格 CSP 部署'
    ]
  }
])
