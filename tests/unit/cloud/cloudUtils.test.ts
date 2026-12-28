import { describe, expect, it } from 'vitest'
import {
  buildLanesYamlPreview,
  buildRoutesYamlPreview,
  formatBytes,
  formatRatioPercent,
  formatUptime,
  healthTagType,
  isSafeToolUrl
} from '../../../modules/cloud/utils'

describe('modules/cloud/utils.ts', () => {
  it('formatBytes / formatRatioPercent / formatUptime 正确处理边界与异常值', () => {
    expect(formatBytes(undefined)).toBe('—')
    expect(formatBytes(512)).toBe('512 B')
    expect(formatBytes(1024 * 1024 * 256)).toBe('256 MiB')
    expect(formatBytes(1024 * 1024 * 1024 * 1.5)).toBe('1.5 GiB')

    expect(formatRatioPercent(null)).toBe('—')
    expect(formatRatioPercent(0.256)).toBe('25.6%')

    expect(formatUptime(-1)).toBe('—')
    expect(formatUptime(42)).toBe('42s')
    expect(formatUptime(3660)).toBe('1h 1m')
    expect(formatUptime(90000)).toBe('1d 1h')
  })

  it('healthTagType 映射到对应语义标签色', () => {
    expect(healthTagType('UP')).toBe('success')
    expect(healthTagType('DOWN')).toBe('danger')
    expect(healthTagType('UNREACHABLE')).toBe('danger')
    expect(healthTagType('OUT_OF_SERVICE')).toBe('warning')
    expect(healthTagType('UNKNOWN')).toBe('info')
  })

  it('isSafeToolUrl 仅放行 http/https 或单斜杠相对路径，拦截 javascript:/协议相对 URL', () => {
    expect(isSafeToolUrl('/swagger-ui/index.html')).toBe(true)
    expect(isSafeToolUrl('https://grafana.example.com/dash')).toBe(true)
    expect(isSafeToolUrl('http://127.0.0.1:8200')).toBe(true)
    expect(isSafeToolUrl('//evil.example.com')).toBe(false)
    expect(isSafeToolUrl('javascript:alert(1)')).toBe(false)
    expect(isSafeToolUrl('')).toBe(false)
    expect(isSafeToolUrl(undefined)).toBe(false)
  })

  it('buildLanesYamlPreview 与 buildRoutesYamlPreview 输出可读只读 YAML 快照', () => {
    const lanesYaml = buildLanesYamlPreview({
      readOnly: true,
      source: 'nacos',
      dataId: 'mugsun-gateway-lanes.yaml',
      nacosConfigSourceAvailable: true,
      configured: true,
      updatedAt: '2026-12-28T00:00:00Z',
      parseError: null,
      headerFrom: ['X-Tenant-Id'],
      rules: [{ name: 'canary', ratio: 1000 }],
      instanceCountsByLane: { base: 2, canary: 1 },
      serviceLaneMatrix: {}
    })
    expect(lanesYaml).toContain('dataId: mugsun-gateway-lanes.yaml')
    expect(lanesYaml).toContain('readOnly: true')
    expect(lanesYaml).toContain('- X-Tenant-Id')
    expect(lanesYaml).toContain('name: canary')

    const routesYaml = buildRoutesYamlPreview({
      readOnly: true,
      source: 'nacos',
      dataId: 'mugsun-gateway-routes.yaml',
      nacosConfigSourceAvailable: true,
      configured: true,
      updatedAt: '2026-12-28T00:00:00Z',
      parseError: null,
      routeCount: 1,
      routes: [
        {
          id: 'system-api',
          uri: 'lb://mugsun-system',
          order: 100,
          predicates: ['Path=/system/**'],
          filters: []
        }
      ]
    })
    expect(routesYaml).toContain('dataId: mugsun-gateway-routes.yaml')
    expect(routesYaml).toContain('id: system-api')
    expect(routesYaml).toContain('uri: "lb://mugsun-system"')
  })
})
