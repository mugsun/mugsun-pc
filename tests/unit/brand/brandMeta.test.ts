import { readFileSync } from 'node:fs'
import path from 'node:path'
import { describe, expect, it } from 'vitest'
import AppConfig from '@/config'
import {
  formatBrandWordmark,
  getBrandMonogram,
  isDefaultMugsunBrand
} from '@/utils/brand/brandMeta'

const root = path.resolve(__dirname, '../../..')

describe('白标品牌元信息与零图片认证舞台', () => {
  it('isDefaultMugsunBrand 正确识别默认 Mugsun 品牌与空值', () => {
    expect(isDefaultMugsunBrand()).toBe(true)
    expect(isDefaultMugsunBrand('')).toBe(true)
    expect(isDefaultMugsunBrand('  mugsun  ')).toBe(true)
    expect(isDefaultMugsunBrand('Mugsun')).toBe(true)
    expect(isDefaultMugsunBrand('Acme Cloud')).toBe(false)
    expect(isDefaultMugsunBrand('智联云脑')).toBe(false)
  })

  it('formatBrandWordmark 对英文转大写、对中文保持原文', () => {
    expect(formatBrandWordmark('')).toBe('MUGSUN')
    expect(formatBrandWordmark(null)).toBe('MUGSUN')
    expect(formatBrandWordmark('Mugsun')).toBe('MUGSUN')
    expect(formatBrandWordmark('Acme Cloud')).toBe('ACME CLOUD')
    expect(formatBrandWordmark('智联云脑')).toBe('智联云脑')
  })

  it('getBrandMonogram 正确生成 1-2 位首字母徽标', () => {
    expect(getBrandMonogram('')).toBe('M')
    expect(getBrandMonogram(undefined)).toBe('M')
    expect(getBrandMonogram('Acme Cloud')).toBe('AC')
    expect(getBrandMonogram('nova-ops')).toBe('NO')
    expect(getBrandMonogram('Nova')).toBe('NO')
    expect(getBrandMonogram('智联云脑')).toBe('智')
  })

  it('AppConfig.authStage 默认启用零图片 fluted 舞台且特性列表非空', () => {
    expect(AppConfig.authStage).toBeDefined()
    expect(AppConfig.authStage?.pattern).toBe('fluted')
    expect(AppConfig.authStage?.showShowcaseCard).toBe(true)
    expect(AppConfig.authStage?.showcase?.highlights.length).toBeGreaterThan(0)
  })

  it('LoginLeftView 不得静态导入任何背景位图文件', () => {
    const src = readFileSync(
      path.join(root, 'src/components/core/views/login/LoginLeftView.vue'),
      'utf8'
    )
    expect(src).not.toMatch(/auth-bg-|\.(?:webp|png|jpe?g)\b/i)
    expect(src).toContain('AppConfig.authStage')
  })
})
