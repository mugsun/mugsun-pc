import {
  defineConfig,
  loadEnv,
  type Connect,
  type Plugin,
  type PreviewServer,
  type ViteDevServer
} from 'vite'
import vue from '@vitejs/plugin-vue'
import path from 'path'
import fs from 'node:fs'
import { createHash } from 'node:crypto'
import { fileURLToPath } from 'url'
import vueDevTools from 'vite-plugin-vue-devtools'
import viteCompression from 'vite-plugin-compression'
import { viteStaticCopy } from 'vite-plugin-static-copy'
import Components from 'unplugin-vue-components/vite'
import AutoImport from 'unplugin-auto-import/vite'
import ElementPlus from 'unplugin-element-plus/vite'
import { ElementPlusResolver } from 'unplugin-vue-components/resolvers'
import tailwindcss from '@tailwindcss/vite'
// import { visualizer } from 'rollup-plugin-visualizer'

export default ({ mode }: { mode: string }) => {
  const root = process.cwd()
  const env = loadEnv(mode, root)
  const modulePruningCheck = process.env.VITE_MODULE_PRUNING_CHECK !== 'true'
  const { VITE_VERSION, VITE_PORT, VITE_BASE_URL, VITE_API_URL, VITE_API_PROXY_URL } = env
  const publicBase = (VITE_BASE_URL || '/').endsWith('/')
    ? VITE_BASE_URL || '/'
    : `${VITE_BASE_URL}/`
  const cesiumSource = 'node_modules/cesium/Build/Cesium'
  const cesiumBaseUrl = 'cesiumStatic'
  const hasGis = fs.existsSync(resolvePath('modules/gis'))
  const enableGis = env.VITE_ENABLE_GIS !== 'false' && hasGis
  let cesiumChunks: Map<string, string> | undefined
  const enableCesium = enableGis && fs.existsSync(path.resolve(root, cesiumSource))
  const enableTrack = env.VITE_ENABLE_TRACK !== 'false'
  const enableCloud = env.VITE_ENABLE_CLOUD !== 'false'

  console.log(`🚀 API_URL = ${VITE_API_URL}`)
  console.log(`🚀 VERSION = ${VITE_VERSION}`)
  console.log(
    `🚀 MODULES = gis=${enableGis} track=${enableTrack} cloud=${enableCloud} cesium=${enableCesium}`
  )

  // 产品版本取 package.json（__APP_VERSION__ 来自 VITE_VERSION，仅用作存储键版本，勿混用）
  const pkgVersion: string = JSON.parse(
    fs.readFileSync(fileURLToPath(new URL('./package.json', import.meta.url)), 'utf-8')
  ).version

  return defineConfig({
    define: {
      // vue-i18n 消息走 JIT（AST 求值），不再用 new Function 编译，CSP 无需 'unsafe-eval'；
      // 同步关闭已废弃的 Legacy API 与生产期 devtools 钩子以显著瘦身首屏包体积
      __INTLIFY_JIT_COMPILATION__: true,
      __VUE_I18N_LEGACY_API__: false,
      __VUE_I18N_FULL_INSTALL__: true,
      __INTLIFY_PROD_DEVTOOLS__: false,
      __APP_VERSION__: JSON.stringify(VITE_VERSION),
      __PKG_VERSION__: JSON.stringify(pkgVersion),
      ...(enableCesium ? { CESIUM_BASE_URL: JSON.stringify(`${publicBase}${cesiumBaseUrl}/`) } : {})
    },
    base: VITE_BASE_URL,
    server: {
      port: Number(VITE_PORT),
      proxy: {
        '/api': {
          target: VITE_API_PROXY_URL,
          changeOrigin: true,
          // 支持 WebSocket 代理（消息推送长连接）
          ws: true,
          rewrite: (path) => path.replace(/^\/api/, '')
        }
      },
      host: true
    },
    // 预览构建产物（pnpm serve）沿用同一代理，保证生产构建可被端到端冒烟验证
    preview: {
      proxy: {
        '/api': {
          target: VITE_API_PROXY_URL,
          changeOrigin: true,
          ws: true,
          rewrite: (path) => path.replace(/^\/api/, '')
        }
      }
    },
    // 路径别名：更具体的可选模块别名必须写在 `@` 之前，否则会被 `@` → src 吃掉
    resolve: {
      alias: [
        ...(hasGis
          ? [
              { find: '@/gis', replacement: resolvePath('modules/gis/lib') },
              { find: '@/api/gis', replacement: resolvePath('modules/gis/api.ts') },
              {
                find: '@/components/gis',
                replacement: resolvePath('modules/gis/components')
              },
              { find: '@/views/gis', replacement: resolvePath('modules/gis/views') }
            ]
          : []),
        ...(fs.existsSync(resolvePath('modules/track'))
          ? [
              { find: '@/api/track', replacement: resolvePath('modules/track/api.ts') },
              { find: '@/views/track', replacement: resolvePath('modules/track/views') }
            ]
          : []),
        ...(fs.existsSync(resolvePath('modules/cloud'))
          ? [
              { find: '@/api/cloud', replacement: resolvePath('modules/cloud/api.ts') },
              { find: '@/views/cloud', replacement: resolvePath('modules/cloud/views') }
            ]
          : []),
        { find: '@', replacement: fileURLToPath(new URL('./src', import.meta.url)) },
        { find: '@views', replacement: resolvePath('src/views') },
        { find: '@imgs', replacement: resolvePath('src/assets/images') },
        { find: '@icons', replacement: resolvePath('src/assets/icons') },
        { find: '@utils', replacement: resolvePath('src/utils') },
        { find: '@stores', replacement: resolvePath('src/store') },
        { find: '@styles', replacement: resolvePath('src/assets/styles') }
      ]
    },
    build: {
      target: 'es2022',
      cssTarget: ['chrome100', 'edge100', 'firefox100', 'safari15.4'],
      cssMinify: 'lightningcss',
      outDir: 'dist',
      sourcemap: env.VITE_HIDDEN_SOURCEMAP === 'true' ? 'hidden' : false,
      chunkSizeWarningLimit: 2000,
      minify: 'terser',
      terserOptions: {
        compress: {
          // 生产环境去除 console；--mode gate 门禁构建保留 console.error/warn 供自动化抓错，仅去除 debug/log
          drop_console: mode !== 'gate',
          ...(mode === 'gate'
            ? { pure_funcs: ['console.log', 'console.debug', 'console.info'] }
            : {}),
          // 生产环境去除 debugger
          drop_debugger: true
        }
      },
      dynamicImportVarsOptions: {
        warnOnError: true,
        exclude: [],
        include: ['src/views/**/*.vue', 'modules/**/*.vue']
      },
      rollupOptions: {
        // 选点组件仅在显式注册时生效。关闭 GIS 后一并裁去其静态引入的 OL 样式与依赖。
        treeshake: enableGis
          ? undefined
          : {
              moduleSideEffects: (id) => !id.endsWith('/modules/gis/components/registerGisPick.ts')
            },
        output: {
          // 拆出稳定 Vue 核心与 iconify，缩小入口 chunk 并提升长缓存命中率；
          // 刻意不把 highlight.js 强行塞进 manualChunks（CommonJS interop 会令 Rollup 把它写进 index.html modulepreload）；
          // 刻意不把 element-plus 合并进单一大 vendor（form-create.ts 仅在表单设计器路由全量引入 ElementPlus + index.css）；
          // 同时保留 cesium/echarts/form-create/source-map/hogan 原有懒加载边界与 CSP no-eval 白名单前缀
          // 只合并显式选中的模块，避免 Cesium 收走首屏共用的依赖和运行时。
          onlyExplicitManualChunks: true,
          manualChunks(id, { getModuleIds, getModuleInfo }) {
            if (!id.includes('node_modules')) return
            // Cesium 仅在打开三维地图后加载。按静态依赖分层，避免按目录硬切产生循环引用。
            if (enableCesium && !cesiumChunks) {
              const groups = new Map<string, string>()
              const source = '/@cesium/engine/Source/'
              const modules = [...getModuleIds()]
              // 非三维页面及其懒加载的第三方包共享的依赖都不能被 Cesium 分块吸走，
              // 否则 2D 地图等非三维路由会反向加载 Cesium-core 触发 CSP wasm-eval 违规。
              const isCesiumModule = (key: string) =>
                key.includes('/node_modules/@cesium/') ||
                key.includes('/node_modules/cesium/') ||
                key.endsWith('/modules/gis/lib/cesiumMap.ts')
              const nonCesium = new Set(
                modules.filter(
                  (key) =>
                    getModuleInfo(key)?.isEntry ||
                    (!key.includes('/node_modules/') && !isCesiumModule(key))
                )
              )
              for (const key of nonCesium) {
                const info = getModuleInfo(key)
                for (const dep of info?.importedIds ?? []) nonCesium.add(dep)
                for (const dep of info?.dynamicallyImportedIds ?? []) {
                  if (!isCesiumModule(dep)) nonCesium.add(dep)
                }
              }

              // 只沿静态边收集各层 Cesium 专用依赖（排除一切非三维路由共享的第三方包）。
              const assign = (key: string, chunk: string) => {
                if (groups.has(key) || nonCesium.has(key) || !key.includes('/node_modules/')) return
                groups.set(key, chunk)
                for (const dep of getModuleInfo(key)?.importedIds ?? []) assign(dep, chunk)
              }
              const layers = [
                ['Cesium-core', 'Core/', 'Renderer/'],
                ['Cesium-model', 'Shaders/', 'Scene/Model/'],
                ['Cesium-data', 'Scene/Cesium3DTileset', 'DataSources/'],
                ['Cesium-scene', 'Scene/']
              ]
              const engine = modules.filter((key) => key.includes(source))
              for (const [chunk, ...roots] of layers) {
                for (const key of engine) {
                  if (roots.some((root) => key.includes(source + root))) assign(key, chunk)
                }
              }
              cesiumChunks = groups
            }
            const layer = cesiumChunks?.get(id)
            if (layer) return layer
            // 富文本指令始终使用 DOMPurify，关闭 GIS 后也保持独立缓存，避免并入入口。
            if (id.includes('/node_modules/dompurify/')) return 'vendor-dompurify'
            if (id.includes('/@iconify/')) return 'vendor-iconify'
            // 限定 Vue 自身的包路径，避免把埋点 SDK 的 dist/vue/ 入口并入首屏。
            if (
              id.includes('/node_modules/vue/') ||
              (id.includes('/@vue/') && !id.includes('/@vue/devtools-')) ||
              id.includes('/vue-router/') ||
              id.includes('/pinia/') ||
              id.includes('/@vueuse/')
            ) {
              return 'vendor-vue'
            }
          }
        }
      }
    },
    plugins: [
      vue(),
      tailwindcss(),
      // 自动按需导入 API
      AutoImport({
        imports: ['vue', 'vue-router', 'pinia', '@vueuse/core'],
        dts: modulePruningCheck ? 'src/types/import/auto-imports.d.ts' : false,
        resolvers: [ElementPlusResolver()],
        eslintrc: {
          enabled: modulePruningCheck,
          filepath: './.auto-import.json',
          globalsPropValue: true
        }
      }),
      // 自动按需导入组件
      Components({
        dts: modulePruningCheck ? 'src/types/import/components.d.ts' : false,
        resolvers: [ElementPlusResolver()]
      }),
      // 按需定制主题配置
      ElementPlus({
        useSource: true
      }),
      // 压缩
      viteCompression({
        verbose: false, // 是否在控制台输出压缩结果
        disable: false, // 是否禁用
        algorithm: 'gzip', // 压缩算法
        ext: '.gz', // 压缩后的文件名后缀
        threshold: 10240, // 只有大小大于该值的资源会被处理 10240B = 10KB
        deleteOriginFile: false // 压缩后是否删除原文件
      }),
      viteCompression({
        verbose: false,
        disable: false,
        algorithm: 'brotliCompress',
        ext: '.br',
        threshold: 10240,
        deleteOriginFile: false
      }),
      emitVersionJsonPlugin(pkgVersion),
      fixElementPlusBarrelTreeshakePlugin(),
      // UI 自检（pnpm test:ui-check）关掉 devtools：它注入的脚本偶发报错，会污染控制台断言
      process.env.UI_CHECK ? null : vueDevTools(),
      ...(enableCesium
        ? [
            {
              name: 'reset-cesium-chunks',
              buildStart() {
                cesiumChunks = undefined
              }
            },
            serveCesiumStatic(cesiumSource, cesiumBaseUrl),
            viteStaticCopy({
              targets: [
                { src: `${cesiumSource}/ThirdParty`, dest: cesiumBaseUrl },
                { src: `${cesiumSource}/Workers`, dest: cesiumBaseUrl },
                { src: `${cesiumSource}/Assets`, dest: cesiumBaseUrl },
                { src: `${cesiumSource}/Widgets`, dest: cesiumBaseUrl }
              ]
            })
          ]
        : [])
      // 打包分析
      // visualizer({
      //   open: true,
      //   gzipSize: true,
      //   brotliSize: true,
      //   filename: 'dist/stats.html' // 分析图生成的文件名及路径
      // }),
    ],
    // 依赖预构建：避免运行时重复请求与转换，提升首次加载速度
    optimizeDeps: {
      include: [
        'echarts/core',
        'echarts/charts',
        'echarts/components',
        'echarts/renderers',
        'xgplayer',
        'crypto-js',
        'file-saver',
        'vue-img-cutter',
        'element-plus/es',
        ...collectElementPlusStyleDeps(root),
        // 运行时才被发现的依赖会触发 Vite 二次预构建并整页重载，重载前后两份 deps 混用会让
        // vue-draggable-plus / vuedraggable 拿到另一份 Vue：回放页列设置报
        // 「Sortable: `el` must be an HTMLElement」，表单设计器组件面板错位、拖不进（仅开发环境）
        'vue-draggable-plus',
        '@form-create/element-ui',
        '@form-create/designer',
        'highlight.js/lib/core',
        'highlight.js/lib/languages/bash',
        'highlight.js/lib/languages/css',
        'highlight.js/lib/languages/diff',
        'highlight.js/lib/languages/dockerfile',
        'highlight.js/lib/languages/go',
        'highlight.js/lib/languages/java',
        'highlight.js/lib/languages/javascript',
        'highlight.js/lib/languages/json',
        'highlight.js/lib/languages/markdown',
        'highlight.js/lib/languages/plaintext',
        'highlight.js/lib/languages/properties',
        'highlight.js/lib/languages/python',
        'highlight.js/lib/languages/scss',
        'highlight.js/lib/languages/sql',
        'highlight.js/lib/languages/typescript',
        'highlight.js/lib/languages/xml',
        'highlight.js/lib/languages/yaml',
        ...(enableCesium ? (['cesium', 'cesium > @cesium/engine > mersenne-twister'] as const) : [])
      ]
    },
    css: {
      preprocessorOptions: {
        // sass variable and mixin
        scss: {
          additionalData: `
            @use "@styles/core/el-light.scss" as *; 
            @use "@styles/core/mixin.scss" as *;
          `
        }
      },
      postcss: {
        plugins: [
          {
            postcssPlugin: 'internal:charset-removal',
            AtRule: {
              charset: (atRule) => {
                if (atRule.name === 'charset') {
                  atRule.remove()
                }
              }
            }
          }
        ]
      }
    }
  })
}

function resolvePath(paths: string) {
  return path.resolve(__dirname, paths)
}

/**
 * 显式枚举 Element Plus 全部组件样式入口供 Vite 7 dev optimizeDeps 启动期一次性预构建，
 * 避免 Element Plus 2.14.x 下通配符 glob 未展开导致首次访问页面触发 504 Outdated Optimize Dep 重载。
 */
function collectElementPlusStyleDeps(rootDir: string): string[] {
  const base = path.resolve(rootDir, 'node_modules/element-plus/es/components')
  if (!fs.existsSync(base)) return []
  const deps: string[] = []
  for (const name of fs.readdirSync(base)) {
    const dir = path.join(base, name, 'style')
    if (fs.existsSync(path.join(dir, 'css.mjs'))) {
      deps.push(`element-plus/es/components/${name}/style/css`)
    }
    if (fs.existsSync(path.join(dir, 'index.mjs'))) {
      deps.push(`element-plus/es/components/${name}/style/index`)
    }
  }
  return deps
}

/**
 * Element Plus 2.14.x 改用 tsdown 构建后，es/defaults.mjs 的 makeInstaller(...)、
 * es/index.mjs 顶层属性读取及组件入口 withInstall(...) 丢失 /*#__PURE__* / 标记，
 * 导致任意具名导入 `import { ElMessage } from 'element-plus'` 会把未用组件（如 ColorPicker/tinycolor 等）
 * 拖进入口 chunk。此处按 Element Plus 官方 package.json sideEffects 声明恢复非 style .mjs 模块的纯标记，
 * 完整保留 `import ElementPlus from 'element-plus'`（form-create 懒加载）与全部样式副作用。
 */
function fixElementPlusBarrelTreeshakePlugin(): Plugin {
  return {
    name: 'fix-element-plus-barrel-treeshake',
    apply: 'build',
    transform(code, id) {
      const normalized = id.replace(/\\/g, '/')
      if (!normalized.includes('/element-plus/es/') || !normalized.endsWith('.mjs')) {
        return null
      }
      if (normalized.includes('/style/')) {
        return null
      }
      let next = code
      if (normalized.endsWith('/element-plus/es/defaults.mjs')) {
        next = next.replace('makeInstaller(', '/*#__PURE__*/ makeInstaller(')
      } else if (normalized.endsWith('/element-plus/es/index.mjs')) {
        next = next
          .replace(
            'const install = defaults_default.install;',
            'const install = /*#__PURE__*/ (() => defaults_default.install)();'
          )
          .replace(
            'const version = defaults_default.version;',
            'const version = /*#__PURE__*/ (() => defaults_default.version)();'
          )
      }
      return { code: next, map: null, moduleSideEffects: false }
    }
  }
}

/** 仅在 build 阶段产出 dist/version.json（版本、构建时间与产物指纹） */
function emitVersionJsonPlugin(pkgVersion: string): Plugin {
  return {
    name: 'emit-version-json',
    apply: 'build',
    generateBundle(_options, bundle) {
      const files = Object.keys(bundle).sort()
      const buildTime = new Date().toISOString()
      const hash = createHash('sha256')
        .update(`${pkgVersion}\n${files.join('\n')}`)
        .digest('hex')
        .slice(0, 8)
      this.emitFile({
        type: 'asset',
        fileName: 'version.json',
        source: `${JSON.stringify({ version: pkgVersion, buildTime, hash }, null, 2)}\n`
      })
    }
  }
}

/** 开发/预览把 Cesium Assets/Workers 挂到 /cesiumStatic，避免 SPA 把缺失路径回成 HTML 导致三维停渲 */
function serveCesiumStatic(sourceDir: string, mount: string) {
  const root = path.resolve(sourceDir)
  const mime: Record<string, string> = {
    '.json': 'application/json',
    '.js': 'text/javascript',
    '.css': 'text/css',
    '.png': 'image/png',
    '.jpg': 'image/jpeg',
    '.jpeg': 'image/jpeg',
    '.gif': 'image/gif',
    '.webp': 'image/webp',
    '.svg': 'image/svg+xml',
    '.wasm': 'application/wasm',
    '.woff': 'font/woff',
    '.woff2': 'font/woff2'
  }
  const handler: Connect.NextHandleFunction = (req, res, next) => {
    const rel = decodeURIComponent((req.url || '/').split('?')[0])
    const file = path.resolve(root, `.${rel.startsWith('/') ? rel : `/${rel}`}`)
    if (!file.startsWith(root) || !fs.existsSync(file) || fs.statSync(file).isDirectory()) {
      next()
      return
    }
    const ext = path.extname(file).toLowerCase()
    res.setHeader('Content-Type', mime[ext] || 'application/octet-stream')
    res.setHeader('Cache-Control', 'public, max-age=86400')
    fs.createReadStream(file).pipe(res)
  }
  return {
    name: 'serve-cesium-static',
    configureServer(server: ViteDevServer) {
      server.middlewares.use(`/${mount}`, handler)
    },
    configurePreviewServer(server: PreviewServer) {
      server.middlewares.use(`/${mount}`, handler)
    }
  }
}
