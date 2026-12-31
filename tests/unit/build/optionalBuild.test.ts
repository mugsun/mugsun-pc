// @vitest-environment node
import fs from 'node:fs'
import { expect, it, vi } from 'vitest'

vi.mock('vite', () => ({
  defineConfig: (config: unknown) => config,
  loadEnv: () => ({ VITE_ENABLE_GIS: 'true', VITE_BASE_URL: '/' })
}))
vi.mock('vite-plugin-static-copy', () => ({ viteStaticCopy: () => ({ name: 'v1' }) }))

// 根目录 optionalBuild 覆盖开关矩阵和构建脚本，这里只检查分块图。
async function cesiumOutput() {
  const { default: makeConfig } = await import('../../../vite.config')
  const log = vi.spyOn(console, 'log').mockImplementation(() => {})
  const exists = fs.existsSync
  const probe = vi.spyOn(fs, 'existsSync').mockImplementation((path) => {
    if (/\/(modules\/gis|Build\/Cesium)$/.test(String(path))) return true
    if (String(path).endsWith('/element-plus/es/components')) return false
    return exists(path)
  })
  try {
    const output = makeConfig({ mode: 'test' }).build?.rollupOptions?.output
    const options = Array.isArray(output) ? output[0] : output
    if (!options?.onlyExplicitManualChunks) throw new Error('Missing onlyExplicitManualChunks')
    return options
  } finally {
    probe.mockRestore()
    log.mockRestore()
  }
}

const page = '/src/v1.ts'
const map = '/modules/gis/lib/cesiumMap.ts'
const core = '/node_modules/@cesium/engine/Source/Core/v1.js'
const lazy = '/node_modules/v1/a.js'
const shared = '/node_modules/v2/b.js'
const nested = '/node_modules/v3/c.js'
const privateDep = '/node_modules/v4/d.js'

it('非三维页面动态导入的包及其静态依赖不能被 Cesium-core 收走', async () => {
  const { manualChunks: chunk } = await cesiumOutput()
  if (typeof chunk !== 'function') throw new Error('Missing manualChunks')

  const edges = (importedIds: string[] = [], dynamicallyImportedIds: string[] = []) => ({
    importedIds,
    dynamicallyImportedIds
  })
  const modules = new Map([
    [page, edges([], [lazy, map, core])],
    [map, edges([core])],
    [core, edges([lazy, shared, nested, privateDep])],
    [lazy, edges([shared], [nested])],
    [shared, edges()],
    [nested, edges()],
    [privateDep, edges()]
  ])
  const graph = {
    getModuleIds: () => modules.keys(),
    getModuleInfo: (id: string) => modules.get(id)
  } as unknown as Parameters<typeof chunk>[1]
  for (const id of [lazy, shared, nested]) expect(chunk(id, graph)).toBeUndefined()
  for (const id of [core, privateDep]) expect(chunk(id, graph)).toBe('Cesium-core')
})

it('Vite 内存分块中非三维入口和懒加载包均没有指向 Cesium 的静态路径', async () => {
  const { build } = await vi.importActual<typeof import('vite')>('vite')
  const sources = new Map([
    [page, `globalThis.v1 = () => import('${lazy}'); globalThis.v2 = () => import('${map}')`],
    [map, `export { default } from '${core}'`],
    [
      core,
      `import a from '${shared}'; import b from '${nested}'; import c from '${privateDep}'; export default [a,b,c]`
    ],
    [lazy, `import a from '${shared}'; export default [a, () => import('${nested}')]`],
    [shared, 'export default "v1"'],
    [nested, 'export default "v2"'],
    [privateDep, 'export default "v3"']
  ])
  const result = await build({
    configFile: false,
    envFile: false,
    publicDir: false,
    logLevel: 'silent',
    plugins: [
      {
        name: 'v1',
        enforce: 'pre',
        resolveId: (id) => (sources.has(id) ? id : null),
        load: (id) => sources.get(id)
      }
    ],
    build: {
      write: false,
      minify: false,
      modulePreload: false,
      rollupOptions: { input: page, output: await cesiumOutput() }
    }
  })
  if (!('output' in result)) throw new Error('Missing output')
  const chunks = result.output.filter((entry) => entry.type === 'chunk')
  const cesium = chunks.find((chunk) => chunk.name === 'Cesium-core')
  expect(cesium?.moduleIds).toEqual(expect.arrayContaining([core, privateDep]))
  for (const id of [page, lazy, shared, nested]) {
    const start = chunks.find((chunk) => chunk.moduleIds.includes(id))
    if (!start) throw new Error('Missing module ' + id)
    const reachable = new Set([start.fileName])
    for (const file of reachable) {
      const chunk = chunks.find((item) => item.fileName === file)
      if (!chunk) throw new Error('Missing chunk ' + file)
      expect(chunk.name).not.toMatch(/^Cesium-/)
      for (const dep of chunk.imports) reachable.add(dep)
    }
  }
})
