import type { CloudLanesOverview, CloudRoutesOverview } from './api'

/** 字节数格式化为可读单位（B / KiB / MiB / GiB） */
export function formatBytes(bytes: number | undefined | null): string {
  if (typeof bytes !== 'number' || !Number.isFinite(bytes) || bytes < 0) return '—'
  if (bytes < 1024) return `${Math.round(bytes)} B`
  const units = ['KiB', 'MiB', 'GiB', 'TiB']
  let val = bytes / 1024
  let idx = 0
  while (val >= 1024 && idx < units.length - 1) {
    val /= 1024
    idx++
  }
  return `${val >= 100 ? val.toFixed(0) : val.toFixed(1)} ${units[idx]}`
}

/** 0~1 小数比率格式化为百分比 */
export function formatRatioPercent(ratio: number | undefined | null): string {
  if (typeof ratio !== 'number' || !Number.isFinite(ratio) || ratio < 0) return '—'
  return `${(ratio * 100).toFixed(1)}%`
}

/** 运行时长（秒）格式化为紧凑文案 */
export function formatUptime(seconds: number | undefined | null): string {
  if (typeof seconds !== 'number' || !Number.isFinite(seconds) || seconds < 0) return '—'
  const total = Math.floor(seconds)
  const d = Math.floor(total / 86400)
  const h = Math.floor((total % 86400) / 3600)
  const m = Math.floor((total % 3600) / 60)
  if (d > 0) return `${d}d ${h}h`
  if (h > 0) return `${h}h ${m}m`
  if (m > 0) return `${m}m`
  return `${total}s`
}

/** 健康状态对应的 Element Plus Tag 语义色 */
export function healthTagType(
  status: string | undefined | null
): 'success' | 'warning' | 'danger' | 'info' {
  const s = (status || '').toUpperCase()
  if (s === 'UP') return 'success'
  if (s === 'DOWN' || s === 'UNREACHABLE') return 'danger'
  if (s === 'OUT_OF_SERVICE' || s === 'DEGRADED') return 'warning'
  return 'info'
}

/** 校验工具外链/内嵌 URL 安全性，仅放行 http://、https:// 或单斜杠相对路径 */
export function isSafeToolUrl(rawUrl: string | undefined | null): boolean {
  if (!rawUrl) return false
  const trimmed = rawUrl.trim()
  if (!trimmed) return false
  if (trimmed.startsWith('/') && !trimmed.startsWith('//')) return true
  const lower = trimmed.toLowerCase()
  if (!lower.startsWith('http://') && !lower.startsWith('https://')) return false
  try {
    const parsed = new URL(trimmed)
    return (parsed.protocol === 'http:' || parsed.protocol === 'https:') && Boolean(parsed.hostname)
  } catch {
    return false
  }
}

/** 轻量安全的 YAML 字符串序列化（用于只读配置快照预览） */
export function toYamlString(value: unknown, indent = 0): string {
  const pad = '  '.repeat(indent)
  if (value === null || value === undefined) return 'null'
  if (typeof value === 'boolean' || typeof value === 'number') return String(value)
  if (typeof value === 'string') {
    if (
      value === '' ||
      /[\n\r:#{}[\],&*!|>'"%@`]/.test(value) ||
      /^\s|\s$/.test(value) ||
      /^(true|false|null|~|-?\d+(\.\d+)?)$/i.test(value)
    ) {
      return JSON.stringify(value)
    }
    return value
  }
  if (Array.isArray(value)) {
    if (value.length === 0) return '[]'
    return value
      .map((item) => {
        if (item !== null && typeof item === 'object') {
          const nested = toYamlString(item, indent + 1)
          const lines = nested.split('\n')
          return `${pad}- ${lines[0].trimStart()}${lines.length > 1 ? '\n' + lines.slice(1).join('\n') : ''}`
        }
        return `${pad}- ${toYamlString(item, indent + 1)}`
      })
      .join('\n')
  }
  if (typeof value === 'object') {
    const entries = Object.entries(value as Record<string, unknown>)
    if (entries.length === 0) return '{}'
    return entries
      .map(([k, v]) => {
        const keyStr = /^[A-Za-z0-9_.-]+$/.test(k) ? k : JSON.stringify(k)
        if (v !== null && typeof v === 'object') {
          const isEmpty = Array.isArray(v) ? v.length === 0 : Object.keys(v).length === 0
          if (isEmpty) return `${pad}${keyStr}: ${Array.isArray(v) ? '[]' : '{}'}`
          return `${pad}${keyStr}:\n${toYamlString(v, indent + 1)}`
        }
        return `${pad}${keyStr}: ${toYamlString(v, indent + 1)}`
      })
      .join('\n')
  }
  return String(value)
}

/** 生成灰度规则只读 YAML 预览文本 */
export function buildLanesYamlPreview(data: CloudLanesOverview): string {
  const doc: Record<string, unknown> = {
    source: data.source,
    dataId: data.dataId,
    readOnly: data.readOnly,
    'header-from': data.headerFrom ?? [],
    lanes: data.rules ?? []
  }
  return toYamlString(doc)
}

/** 生成网关动态路由只读 YAML 预览文本 */
export function buildRoutesYamlPreview(data: CloudRoutesOverview): string {
  const doc: Record<string, unknown> = {
    source: data.source,
    dataId: data.dataId,
    readOnly: data.readOnly,
    routes: data.routes ?? []
  }
  return toYamlString(doc)
}

/** 可观测工具未配置时展示的后端环境变量提示 */
export const OBSERVABILITY_ENV_HINTS: Record<string, string> = {
  admin: 'MUGSUN_CLOUD_GOVERNANCE_ADMIN_URL',
  grafana: 'MUGSUN_CLOUD_GOVERNANCE_GRAFANA_URL',
  skywalking: 'MUGSUN_CLOUD_GOVERNANCE_SKYWALKING_URL',
  nacos: 'MUGSUN_CLOUD_GOVERNANCE_NACOS_URL',
  sentinel: 'MUGSUN_CLOUD_GOVERNANCE_SENTINEL_URL',
  swaggerUi: 'MUGSUN_CLOUD_GOVERNANCE_SWAGGER_UI_URL',
  mergedApiDocs: 'MUGSUN_CLOUD_GOVERNANCE_MERGED_API_DOCS_URL'
}
