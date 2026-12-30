/**
 * 轻量声明预生成脚本（供 typecheck / lint / build 前置执行，不产出 dist/ 产物）：
 * 复用与 vite.config.ts 相同的 unplugin-auto-import 与 unplugin-vue-components 配置，
 * 扫描 src/ 与当前存在的 modules/，在干净检出仓库直接生成：
 * - src/types/import/auto-imports.d.ts
 * - src/types/import/components.d.ts
 * - .auto-import.json
 */
import fs from 'node:fs'
import path from 'node:path'
import { fileURLToPath } from 'node:url'
import { parse, compileTemplate } from '@vue/compiler-sfc'
import AutoImport from 'unplugin-auto-import/vite'
import Components from 'unplugin-vue-components/vite'
import { ElementPlusResolver } from 'unplugin-vue-components/resolvers'

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..')
process.chdir(root)
const SCAN_ROOTS = ['src', 'modules']
const SOURCE_EXTS = new Set(['.ts', '.tsx', '.vue'])

function walkFiles(dir, out = []) {
  if (!fs.existsSync(dir)) return out
  for (const entry of fs.readdirSync(dir, { withFileTypes: true })) {
    if (entry.name.startsWith('.') || entry.name === 'node_modules' || entry.name === 'dist') {
      continue
    }
    const full = path.join(dir, entry.name)
    if (entry.isDirectory()) {
      walkFiles(full, out)
    } else if (SOURCE_EXTS.has(path.extname(entry.name))) {
      out.push(full)
    }
  }
  return out
}

async function runHook(hook, thisArg, ...args) {
  if (!hook) return undefined
  const fn = typeof hook === 'function' ? hook : hook.handler
  if (typeof fn !== 'function') return undefined
  return await fn.apply(thisArg, args)
}

async function main() {
  const autoImport = AutoImport({
    imports: ['vue', 'vue-router', 'pinia', '@vueuse/core'],
    dts: 'src/types/import/auto-imports.d.ts',
    resolvers: [ElementPlusResolver()],
    eslintrc: {
      enabled: true,
      filepath: './.auto-import.json',
      globalsPropValue: true
    }
  })

  const components = Components({
    dts: 'src/types/import/components.d.ts',
    resolvers: [ElementPlusResolver()]
  })

  const fakeConfig = {
    root,
    command: 'build',
    build: { watch: null },
    resolve: { alias: [] }
  }
  const pluginCtx = {
    error(err) {
      throw err instanceof Error ? err : new Error(String(err))
    }
  }

  fs.mkdirSync(path.join(root, 'src/types/import'), { recursive: true })

  await runHook(autoImport.configResolved, pluginCtx, fakeConfig)
  await runHook(components.configResolved, pluginCtx, fakeConfig)
  await runHook(autoImport.buildStart, pluginCtx)
  await runHook(components.buildStart, pluginCtx)

  const files = SCAN_ROOTS.flatMap((rel) => walkFiles(path.join(root, rel)))

  for (const file of files) {
    const raw = fs.readFileSync(file, 'utf8')
    if (file.endsWith('.vue')) {
      const { descriptor } = parse(raw, { filename: file })
      const scriptCode = [descriptor.script?.content ?? '', descriptor.scriptSetup?.content ?? '']
        .filter(Boolean)
        .join('\n')
      if (scriptCode) {
        await runHook(autoImport.transform, pluginCtx, scriptCode, file)
      }
      if (descriptor.template?.content) {
        const compiled = compileTemplate({
          source: descriptor.template.content,
          filename: file,
          id: file
        })
        if (compiled.code) {
          await runHook(components.transform, pluginCtx, compiled.code, file)
        }
      }
    } else {
      await runHook(autoImport.transform, pluginCtx, raw, file)
    }
  }

  await runHook(autoImport.buildEnd, pluginCtx)
  await runHook(components.buildEnd, pluginCtx)

  // unplugin-vue-components 使用 500ms trailing throttle 异步落盘 components.d.ts，等待其刷写完成
  await new Promise((resolve) => setTimeout(resolve, 650))

  const expected = [
    path.join(root, 'src/types/import/auto-imports.d.ts'),
    path.join(root, 'src/types/import/components.d.ts'),
    path.join(root, '.auto-import.json')
  ]
  for (const target of expected) {
    if (!fs.existsSync(target) || fs.statSync(target).size === 0) {
      throw new Error(`prepare-dts 未生成预期声明文件：${path.relative(root, target)}`)
    }
  }
}

await main()
