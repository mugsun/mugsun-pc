// 从 URL 和路径模块中导入必要的功能
import fs from 'fs'
import path, { dirname } from 'path'
import { fileURLToPath } from 'url'

// 从 ESLint 插件中导入推荐配置
import pluginJs from '@eslint/js'
import eslintPluginPrettierRecommended from 'eslint-plugin-prettier/recommended'
import pluginVue from 'eslint-plugin-vue'
import globals from 'globals'
import tseslint from 'typescript-eslint'
import mugsun from './scripts/eslint-plugin-mugsun/index.mjs'

// 使用 import.meta.url 获取当前模块的路径
const __filename = fileURLToPath(import.meta.url)
const __dirname = dirname(__filename)

// 读取 .auto-import.json 文件的内容，并将其解析为 JSON 对象
const autoImportPath = path.resolve(__dirname, '.auto-import.json')
if (!fs.existsSync(autoImportPath)) {
  throw new Error('缺少 .auto-import.json，请先执行 pnpm run prepare:dts 生成自动导入声明')
}
const autoImportConfig = JSON.parse(fs.readFileSync(autoImportPath, 'utf-8'))

export default [
  // 指定文件匹配规则
  {
    files: ['**/*.{js,mjs,cjs,ts,tsx,vue}']
  },
  // 指定全局变量和环境
  {
    languageOptions: {
      globals: {
        ...globals.browser,
        ...globals.node
      }
    }
  },
  // 扩展配置
  pluginJs.configs.recommended,
  ...tseslint.configs.recommended,
  ...pluginVue.configs['flat/essential'],
  // 自定义规则
  {
    // 针对所有 JavaScript、TypeScript 和 Vue 文件应用以下配置
    files: ['**/*.{js,mjs,cjs,ts,tsx,vue}'],

    languageOptions: {
      globals: {
        // 合并从 autoImportConfig 中读取的全局变量配置
        ...autoImportConfig.globals,
        // TypeScript 全局命名空间
        Api: 'readonly',
        // vite define 注入的产品版本（package.json version）
        __PKG_VERSION__: 'readonly'
      }
    },
    rules: {
      quotes: ['error', 'single'], // 使用单引号
      semi: ['error', 'never'], // 语句末尾不加分号
      'no-var': 'error', // 要求使用 let 或 const 而不是 var
      '@typescript-eslint/no-explicit-any': 'off', // 禁用 any 检查
      'vue/multi-word-component-names': 'off', // 禁用对 Vue 组件名称的多词要求检查
      'no-multiple-empty-lines': ['warn', { max: 1 }], // 不允许多个空行
      'no-unexpected-multiline': 'error' // 禁止空余的多行
    }
  },
  // vue 规则
  {
    files: ['**/*.vue'],
    languageOptions: {
      parserOptions: { parser: tseslint.parser }
    },
    rules: {
      // 所有 v-html 调用点均经 DOMPurify.sanitize 净化并附审计注释
      'vue/no-v-html': 'error'
    }
  },
  // 纯底层清洁工具文件禁止使用显式 any
  {
    files: [
      'src/utils/csv.ts',
      'src/utils/http/traceId.ts',
      'src/utils/http/retry.ts',
      'src/utils/http/fieldErrors.ts',
      'src/utils/sys/tab-sync.ts',
      'src/utils/sys/version-check.ts',
      'src/utils/ui/confirmDanger.ts',
      'src/utils/file/validateFile.ts',
      'src/utils/intl.ts'
    ],
    rules: {
      '@typescript-eslint/no-explicit-any': 'error'
    }
  },
  // 架构守卫：
  // 1) crypto.randomUUID 只在安全上下文（HTTPS / localhost）里有，内网 HTTP 部署下调用会直接报错；
  // 2) Vite 代理与生产 Nginx 仅转发 /api/*，请求后端接口漏写 /api 前缀会导致开发和生产环境静默回退 SPA。
  {
    files: ['src/**/*.{js,ts,tsx,vue}', 'modules/**/*.{js,ts,tsx,vue}'],
    rules: {
      'no-restricted-syntax': [
        'error',
        {
          selector: "MemberExpression[property.name='randomUUID']",
          message:
            '内网 HTTP 部署下没有 crypto.randomUUID，请改用 newTraceId()（@/utils/http/traceId）'
        },
        {
          selector: "Property[key.name='url'] > Literal[value=/^\\x2f(auth|system|app|ws)\\x2f/]",
          message:
            '后端接口/WS 路径必须以 /api/ 开头（Vite 代理与生产 Nginx 仅转发 /api/*），否则开发与生产环境均会失效'
        },
        {
          selector:
            "Property[key.name='url'] > TemplateLiteral > TemplateElement:first-child[value.raw=/^\\x2f(auth|system|app|ws)\\x2f/]",
          message:
            '后端接口/WS 模板路径必须以 /api/ 开头（Vite 代理与生产 Nginx 仅转发 /api/*），否则开发与生产环境均会失效'
        },
        {
          selector:
            'CallExpression[callee.property.name=/^(get|post|put|delete|patch|request)$/] > Literal:first-child[value=/^\\x2f(auth|system|app|ws)\\x2f/]',
          message:
            '后端接口路径必须以 /api/ 开头（Vite 代理与生产 Nginx 仅转发 /api/*），否则开发与生产环境均会失效'
        },
        {
          selector:
            'CallExpression[callee.property.name=/^(get|post|put|delete|patch|request)$/] > TemplateLiteral:first-child > TemplateElement:first-child[value.raw=/^\\x2f(auth|system|app|ws)\\x2f/]',
          message:
            '后端接口模板路径必须以 /api/ 开头（Vite 代理与生产 Nginx 仅转发 /api/*），否则开发与生产环境均会失效'
        },
        {
          selector:
            "CallExpression[callee.name='fetch'] > Literal:first-child[value=/^\\x2f(auth|system|app|ws)\\x2f/]",
          message: 'fetch 请求后端接口必须以 /api/ 开头（Vite 代理与生产 Nginx 仅转发 /api/*）'
        },
        {
          selector:
            "CallExpression[callee.name='fetch'] > TemplateLiteral:first-child > TemplateElement:first-child[value.raw=/^\\x2f(auth|system|app|ws)\\x2f/]",
          message:
            'fetch 模板路径请求后端接口必须以 /api/ 开头（Vite 代理与生产 Nginx 仅转发 /api/*）'
        }
      ]
    }
  },
  {
    files: ['{src,modules}/**/*.{js,mjs,cjs,ts,tsx,vue}'],
    plugins: { mugsun },
    rules: {
      'mugsun/single-root-route-view': 'error',
      'mugsun/dialog-explicit-close-policy': 'error',
      'mugsun/valid-persist-key': 'error',
      'mugsun/no-eager-module-i18n': 'error'
    }
  },
  {
    files: ['{src/views,modules}/**/*.{js,mjs,cjs,ts,tsx,vue}'],
    plugins: { mugsun },
    rules: {
      'mugsun/dangerous-action-permission': 'error',
      'mugsun/no-hardcoded-hex-in-script': 'error'
    }
  },
  // 忽略文件
  {
    ignores: [
      'node_modules',
      'dist',
      'public',
      '.vscode/**',
      '.stryker-tmp/**',
      'reports/**',
      'test-results/**',
      'e2e-report/**',
      'e2e-ui-report/**',
      'src/assets/**',
      'src/utils/console.ts',
      // dist-no-eval 负向夹具（模拟 dist chunk，不走业务 lint）
      'scripts/ci/fixtures/**'
    ]
  },
  // prettier 配置
  eslintPluginPrettierRecommended
]
