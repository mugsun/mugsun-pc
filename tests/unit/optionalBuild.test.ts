// @vitest-environment node
import fs, { existsSync, readFileSync } from 'node:fs'
import { resolve } from 'node:path'
import { afterEach, describe, expect, it, vi } from 'vitest'
import { filterValidCells, filterValidPoints } from '@/modules/trackSpatial'

// 在真实配置工厂上做矩阵测试，不读取开发机环境或拷贝文件。
const build = vi.hoisted(() => ({
  env: vi.fn(),
  copy: vi.fn(() => ({ name: 'test-static-copy' }))
}))
vi.mock('vite', () => ({ defineConfig: (config: unknown) => config, loadEnv: build.env }))
vi.mock('vite-plugin-static-copy', () => ({ viteStaticCopy: build.copy }))

const root = resolve(__dirname, '../..')
const read = (file: string) => readFileSync(resolve(root, file), 'utf8')
const hasTrack = existsSync(resolve(root, 'modules/track'))
const hasGis = existsSync(resolve(root, 'modules/gis'))
const loadMaps = Object.values(
  import.meta.glob<{ GisHeatMap?: unknown; GisSpatialMap?: unknown }>(
    '../../modules/track/views/shared/optionalMaps.ts'
  )
).at(0)

describe('可选模块与构建顺序', () => {
  afterEach(() => {
    vi.unstubAllEnvs()
    vi.resetModules()
  })

  it('空间数据过滤不依赖可选模块，两侧都不直接导入对方', () => {
    const valid = { lon: 0, lat: 0 }
    expect(filterValidCells([valid, { lon: NaN, lat: 1 }])).toEqual([valid])
    expect(filterValidPoints([{ lon: 1, lat: Infinity }, valid])).toEqual([valid])
    if (hasTrack)
      for (const path of [
        'spatial-shape.ts',
        'views/overview/index.vue',
        'views/spatial/index.vue'
      ]) {
        expect(read('modules/track/' + path)).not.toMatch(/@\/(?:components\/)?gis\//)
      }
    if (hasGis) expect(read('modules/gis/views/workspace/index.vue')).not.toContain('@/api/track')
  })

  it.skipIf(!hasTrack).each(['true', 'false'])(
    '地图组件按构建开关加载，VITE_ENABLE_GIS=%s',
    async (enabled) => {
      vi.stubEnv('VITE_ENABLE_GIS', enabled)
      const maps = await loadMaps!()
      expect(Boolean(maps.GisHeatMap)).toBe(hasGis && enabled === 'true')
      expect(Boolean(maps.GisSpatialMap)).toBe(hasGis && enabled === 'true')
    }
  )

  it.each([
    [true, true],
    [true, false],
    [false, true],
    [false, false]
  ])('静态路由、菜单与工作台共用可用性：构建 GIS=%s Track=%s', async (gis, track) => {
    vi.stubEnv('VITE_ENABLE_GIS', String(gis))
    vi.stubEnv('VITE_ENABLE_TRACK', String(track))
    const { availableModules } = await import('@/router/modules/availability')
    expect(availableModules({ gisEnabled: true, trackEnabled: true })).toMatchObject({
      gis: gis && hasGis,
      track: track && hasTrack
    })
    expect(availableModules({ gisEnabled: false })).toMatchObject({ gis: false, track: false })
  })

  it.each([
    [false, true, true, false],
    [false, false, true, false],
    [true, false, true, false],
    [true, true, false, false],
    [true, true, true, true]
  ])('Cesium 资源矩阵：GIS=%s 目录=%s 引擎=%s', async (enabled, dir, engine, expected) => {
    const { default: makeConfig } = await import('../../vite.config')
    build.env.mockReturnValue({ VITE_ENABLE_GIS: String(enabled), VITE_BASE_URL: '/pc/' })
    vi.spyOn(console, 'log').mockImplementation(() => {})
    const exists = fs.existsSync
    vi.spyOn(fs, 'existsSync').mockImplementation((path) => {
      if (String(path).endsWith('/modules/gis')) return dir
      if (String(path).endsWith('/Build/Cesium')) return engine
      if (String(path).endsWith('/element-plus/es/components')) return false
      return exists(path)
    })
    const config = makeConfig({ mode: 'test' })
    const plugins = config.plugins?.flat() ?? []
    const names = plugins.map((plugin) => (plugin && 'name' in plugin ? plugin.name : ''))
    expect(names.includes('serve-cesium-static')).toBe(expected)
    expect(names.includes('test-static-copy')).toBe(expected)
    expect(build.copy).toHaveBeenCalledTimes(expected ? 1 : 0)
    expect(config.define?.CESIUM_BASE_URL).toBe(
      expected ? JSON.stringify('/pc/cesiumStatic/') : undefined
    )
    expect(config.optimizeDeps?.include?.filter((item) => item.includes('cesium'))).toEqual(
      expected ? ['cesium', 'cesium > @cesium/engine > mersenne-twister'] : []
    )
    if (expected) {
      expect(build.copy).toHaveBeenCalledWith({
        targets: ['ThirdParty', 'Workers', 'Assets', 'Widgets'].map((name) => ({
          src: expect.stringMatching(new RegExp('/Cesium/' + name + '$')),
          dest: 'cesiumStatic'
        }))
      })
    }
  })

  it.each(['build', 'build:gate'])(
    '%s 先执行类型检查（含声明预生成），再运行 Vite 打包',
    (name) => {
      const { scripts } = JSON.parse(read('package.json'))
      expect(scripts['prepare:dts']).toBe('node scripts/prepare-dts.mjs')
      expect(scripts.typecheck).toBe('pnpm run prepare:dts && vue-tsc --noEmit')
      expect(scripts.lint).toBe('pnpm run prepare:dts && eslint')
      const [check, build] = scripts[name].split(/\s*&&\s*/)
      expect(check).toBe('pnpm run typecheck')
      expect(build).toBe(name === 'build' ? 'vite build' : 'vite build --mode gate')
    }
  )
})
