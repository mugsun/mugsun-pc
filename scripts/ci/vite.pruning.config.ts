import { existsSync, readdirSync } from 'node:fs'
import { join } from 'node:path'
import { defineConfig, type Plugin } from 'vite'
import production from '../../vite.config'

process.env.VITE_MODULE_PRUNING_CHECK = 'true'

// 按实际开关检查 Rollup 来源，兼容被重命名、内联或拆到公共 chunk 的视图。
const modules = [
  {
    name: 'gis',
    view: 'workspace',
    source: /\/(?:modules\/gis|node_modules\/(?:ol|cesium|@cesium))\//,
    file: /^(?:gis|ol|openlayers|cesium(?:Static)?)(?:[-._/]|$)/i
  },
  {
    name: 'track',
    view: 'overview',
    source: /\/(?:modules\/track|node_modules\/@mugsun\/track-web)\//,
    file: /^track(?:[-._/]|$)/i
  },
  { name: 'ai', view: 'app', source: /\/modules\/ai\//, file: /^ai(?:[-._/]|$)/i },
  { name: 'cloud', view: 'overview', source: /\/modules\/cloud\//, file: /^cloud(?:[-._/]|$)/i }
]

const normalize = (id: string) => '/' + id.replaceAll('\\', '/').replace(/^\/+/, '')

function checkModules(): Plugin {
  let disabled: typeof modules = []
  const requiredViews = new Set<string>()
  return {
    name: 'check-module-pruning',
    enforce: 'post',
    configResolved({ env, root }) {
      disabled = modules.filter(({ name }) => env['VITE_ENABLE_' + name.toUpperCase()] === 'false')
      requiredViews.clear()
      for (const mod of modules) {
        if (disabled.includes(mod)) continue
        const base = '/modules/' + mod.name + '/views/'
        // 固定代表页防止整个模块意外消失，同时验证其余所有路由目录的首页。
        requiredViews.add(base + mod.view + '/index.vue')
        for (const dir of readdirSync(join(root, base))) {
          const view = base + dir + '/index.vue'
          if (existsSync(join(root, view))) requiredViews.add(view)
        }
      }
    },
    writeBundle({ dir }, bundle) {
      if (!dir) this.error('check-module-pruning: 未指定输出目录')
      const leaks = new Set<string>()
      const missing = new Set(requiredViews)
      const forbidden = (id: string) => disabled.some((mod) => mod.source.test(id))
      let chunks = 0
      // public 目录复制进来的资源不会出现在 Rollup 模块表中。
      for (const file of readdirSync(dir, { recursive: true, encoding: 'utf8' })) {
        const path = normalize(file)
        const name = path.replace(/^\/(?:assets\/)?/, '')
        if (
          disabled.some((mod) => mod.file.test(name)) ||
          forbidden(path) ||
          (path.startsWith('/assets/') && /\.m?js$/.test(name) && !bundle[path.slice(1)])
        ) {
          leaks.add(path)
        }
      }
      for (const output of Object.values(bundle)) {
        if (output.type === 'asset') {
          for (const original of output.originalFileNames) {
            if (forbidden(normalize(original))) leaks.add(output.fileName)
          }
          continue
        }
        chunks++
        // Vue 的入口可能仅重导出编译后的 script，入口自身 renderedLength 为 0。
        // 仅接受有默认导出的真实入口或有渲染代码的视图，不能用样式或空壳充数。
        if (output.facadeModuleId && output.exports.includes('default') && output.code.trim()) {
          const facade = normalize(output.facadeModuleId)
          for (const view of missing) {
            if (facade.endsWith(view)) missing.delete(view)
          }
        }
        for (const [id, info] of Object.entries(output.modules)) {
          if (!info.renderedLength && id !== output.facadeModuleId) continue
          const source = normalize(id)
          if (forbidden(source)) leaks.add(source + ' → ' + output.fileName)
          const view = source
            .split('?vue&type=script')[0]
            .match(/\/modules\/[^/]+\/views\/[^/]+\/index\.vue$/)
          if (view && info.renderedLength > 0) missing.delete(view[0])
        }
      }
      if (!chunks) this.error('check-module-pruning: 缺少 JS chunk')
      if (leaks.size || missing.size) {
        this.error(
          'check-module-pruning: FAIL ' +
            leaks.size +
            ' 处残留，缺少 ' +
            missing.size +
            ' 个视图\n' +
            [...leaks]
              .slice(0, 12)
              .concat([...missing])
              .join('\n')
        )
      }
      console.log(
        'check-module-pruning: 已检查 ' +
          chunks +
          ' 个 JS chunk，' +
          requiredViews.size +
          ' 个路由首页，专属资源与模块残留 0'
      )
    }
  }
}

export default defineConfig((env) => {
  const config = production(env)
  return { ...config, plugins: [...(config.plugins ?? []), checkModules()] }
})
