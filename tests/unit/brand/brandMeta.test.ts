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

  it('AppConfig.authStage 默认启用大厂左右分屏大留白与零图片主题自适应插画', () => {
    expect(AppConfig.authStage).toBeDefined()
    expect(AppConfig.authStage?.layout).toBe('split')
    expect(AppConfig.authStage?.pattern).toBe('grid')
    expect(AppConfig.authStage?.heroStyle).toBe('artwork')
  })

  it('LoginLeftView 与 AuthHeroArtwork 不得静态导入背景位图或包含假监控卡片', () => {
    for (const rel of [
      'src/components/core/views/login/LoginLeftView.vue',
      'src/components/core/views/login/AuthHeroArtwork.vue'
    ]) {
      const src = readFileSync(path.join(root, rel), 'utf8')
      expect(src, rel).not.toMatch(/auth-bg-|\.(?:webp|png|jpe?g)\b/i)
      expect(src, rel).not.toMatch(/showcase-card|showcase-chart/)
    }
  })

  it('锁屏、异常页与设置缩略图均已升级为零图片毛玻璃微矢量体系', () => {
    const lockSrc = readFileSync(
      path.join(root, 'src/components/core/layouts/art-screen-lock/index.vue'),
      'utf8'
    )
    expect(lockSrc).not.toMatch(/bg_light\.webp|bg_dark\.webp/)
    expect(lockSrc).toContain('ArtAmbientBackdrop')

    for (const code of ['403', '404', '500']) {
      const src = readFileSync(path.join(root, `src/views/exception/${code}/index.vue`), 'utf8')
      expect(src).not.toMatch(new RegExp(`${code}\\.svg`))
      expect(src).toContain(`code: '${code}'`)
    }

    for (const widget of ['ThemeSettings.vue', 'MenuLayoutSettings.vue', 'MenuStyleSettings.vue']) {
      const src = readFileSync(
        path.join(root, `src/components/core/layouts/art-settings-panel/widget/${widget}`),
        'utf8'
      )
      expect(src).toContain('SettingPreviewThumb')
      expect(src).not.toContain('<img ')
    }
  })
})
