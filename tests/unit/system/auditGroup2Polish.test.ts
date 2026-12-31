import { readFileSync } from 'node:fs'
import { resolve } from 'node:path'
import { describe, expect, it } from 'vitest'
import { compileStyle, parse } from '@vue/compiler-sfc'
import zh from '@/locales/langs/zh.json'
import en from '@/locales/langs/en.json'

const ROOT = resolve(__dirname, '../../..')
const read = (rel: string) => readFileSync(resolve(ROOT, rel), 'utf-8')

function sumTableColumnWidths(relPath: string, tableSelector?: string): number {
  const src = read(relPath)
  const tpl = parse(src).descriptor.template?.content ?? ''
  const tableMatch = tableSelector
    ? tpl.match(
        new RegExp(
          `<(?:ElTable|ArtTable)\\b[^>]*class="[^"]*${tableSelector}[^"]*"[\\s\\S]*?<\\/(?:ElTable|ArtTable)>`
        )
      )
    : tpl.match(/<(?:ElTable|ArtTable)\b[\s\S]*?<\/(?:ElTable|ArtTable)>/)
  expect(tableMatch, `${relPath} 未匹配到目标表格`).not.toBeNull()
  const body = tableMatch![0]
  if (body.includes(':columns="columns"')) {
    const factory = src.match(
      /const columnsFactory = \(\): ColumnOption\[\] => \[([\s\S]*?)\n {2}\]/
    )
    expect(factory, relPath).not.toBeNull()
    const columns = [...factory![1].matchAll(/\{([^{}]*)\}/g)]
    expect(columns.length).toBeGreaterThan(0)
    return columns.reduce((total, [, config]) => {
      const width = config.match(/\b(?:minWidth|width): (\d+)/)
      expect(width, relPath + ' 列缺少显式宽度 ' + config).not.toBeNull()
      return total + Number(width![1])
    }, 0)
  }
  let total = 0
  for (const m of body.matchAll(/<ElTableColumn\b([^>]*)\/?>/g)) {
    const attrs = m[1]
    const w = attrs.match(/(?:min-width|width)="(\d+)"/)
    expect(w, `${relPath} 列缺少显式 width/min-width: ${attrs.trim()}`).not.toBeNull()
    total += Number(w![1])
  }
  return total
}

function compileAllStyles(relPath: string): string {
  const source = read(relPath)
  const { descriptor } = parse(source)
  return descriptor.styles
    .map((block) => {
      const result = compileStyle({
        source: block.content,
        filename: relPath,
        id: 'data-v-g2',
        scoped: Boolean(block.scoped),
        preprocessLang: block.lang as 'scss' | undefined
      })
      expect(result.errors, `${relPath} 样式编译错误`).toEqual([])
      return result.code
    })
    .join('\n')
}

describe('Group 2 9页根治与防回退守卫', () => {
  it('7 个列表页主表格列宽总和收敛至 930px 以内，确保 1280px 零固定列遮挡', () => {
    const targets: Array<[string, string?]> = [
      ['src/views/system/gen-datasource/index.vue', 'gen-ds-table'],
      ['src/views/system/gen-scheme/index.vue', 'gen-scheme-table'],
      ['src/views/system/flow-graph/index.vue', 'fg-table'],
      ['src/views/system/tenant/index.vue'],
      ['src/views/system/tenant-datasource/index.vue', 'tds-table'],
      ['src/views/system/api-key/index.vue', 'apikey-table'],
      ['src/views/system/oauth-client/index.vue', 'oauth-table']
    ]
    for (const [rel, selector] of targets) {
      const sum = sumTableColumnWidths(rel, selector)
      expect(sum, `${rel} 列宽总和 ${sum}px 超过 930px 上限`).toBeLessThanOrEqual(930)
      expect(sum, `${rel} 列宽总和异常偏低`).toBeGreaterThanOrEqual(700)
    }
  })

  it('#62 form-designer 关闭第三方云端 AI 并补齐全部暗黑子面板/CodeMirror/hljs/按钮/水印规则', () => {
    const rel = 'src/views/system/form-designer/index.vue'
    const src = read(rel)
    expect(src).toContain(':config="designerConfig"')
    expect(src).toMatch(/showAi:\s*false/)
    expect(src).toContain('const loading = ref(true)')

    const compiled = compileAllStyles(rel)
    // AI 面板兜底深色覆盖
    for (const token of [
      '._fd-ai-input',
      '._fd-ai-input-container',
      '._fd-ai-suggestion-item',
      '._fd-ai-welcome-icon'
    ]) {
      expect(compiled, `缺少 AI 暗黑覆盖 ${token}`).toContain(token)
    }
    // CodeMirror GitHub Dark 覆盖
    for (const token of [
      '.CodeMirror.cm-s-default',
      '.cm-property',
      '.cm-string',
      '.cm-atom',
      '.cm-keyword'
    ]) {
      expect(compiled, `缺少 CodeMirror 暗黑覆盖 ${token}`).toContain(token)
    }
    // 预览弹窗 highlight.js 高对比暗黑覆盖
    for (const token of [
      '._fd-preview-code',
      '.hljs-keyword',
      '.hljs-name',
      '.hljs-attr',
      '.hljs-string',
      '.hljs-title'
    ]) {
      expect(compiled, `缺少预览 hljs 暗黑覆盖 ${token}`).toContain(token)
    }
    // 工具栏清空钮、联动编辑数据、大纲树选中、禁用字段 ID、FormCreate 水印柔和化
    expect(compiled).toContain('.el-button--danger.is-plain')
    expect(compiled).toContain('._fd-struct .el-button')
    expect(compiled).toContain('._fc-tree-node.active')
    expect(compiled).toContain('.el-input.is-disabled .el-input__inner')
    expect(compiled).toContain("a[href*='form-create.com']")
  })

  it('#63 flow-def 与 #70 tenant-datasource 初始 loading=true 且 #empty 仅 !loading 渲染', () => {
    const flowDef = read('src/views/system/flow-def/index.vue')
    expect(flowDef).toContain('const loading = ref(true)')
    expect(flowDef).toMatch(/<template #empty>[\s\S]*?v-if="!loading"[\s\S]*?<\/template>/)
    expect(zh.pages.system.flowDef.addNode).not.toMatch(/^\s*\+/)
    expect(en.pages.system.flowDef.addNode).not.toMatch(/^\s*\+/)

    const tds = read('src/views/system/tenant-datasource/index.vue')
    expect(tds).toContain('const loading = ref(true)')
    expect(tds).toMatch(/<ArtTable\b[^>]*:loading="loading"/)
    const table = read('src/components/core/tables/art-table/index.vue')
    expect(table).toMatch(
      /<template #empty>[\s\S]*?v-if="isFirstLoading"[\s\S]*?v-else-if="loading"[\s\S]*?<ArtEmptyState\s+v-else/
    )
    expect(tds).toMatch(
      /formLabelWidth\s*=\s*computed\(\(\)\s*=>\s*\(locale\.value\s*===\s*'en'\s*\?\s*'132px'\s*:\s*'108px'\)\)/
    )
  })

  it('#64 flow-graph 校验文案、无冗余 Toast、暗黑三层表面、连线提亮与 60%-140% 缩放条', () => {
    const idxPath = 'src/views/system/flow-graph/index.vue'
    const chainPath = 'src/views/system/flow-graph/GraphChain.vue'
    const idx = read(idxPath)

    expect(idx).toContain("t('pages.system.flowGraph.flowCodeRequired')")
    expect(idx).toContain("t('pages.system.flowGraph.flowNameRequired')")
    expect(idx).not.toContain("message: t('pages.system.flowGraph.flowCodePlaceholder')")
    expect(idx).not.toContain("message: t('pages.system.flowGraph.flowNamePlaceholder')")
    expect(idx).not.toContain("ElMessage.warning(t('pages.system.flowGraph.msgCodeNameRequired'))")

    expect(idx).toContain('ArtButtonMore')
    expect(idx).toContain("hasPerm('sys:flow:definition')")
    expect(idx).not.toContain("auth: 'sys:flow:definition'")
    expect(idx).toContain('const ZOOM_MIN = 60')
    expect(idx).toContain('const ZOOM_MAX = 140')
    expect(idx).toContain('data-testid="fg-zoom-bar"')
    expect(idx).toContain('data-testid="fg-zoom-out"')
    expect(idx).toContain('data-testid="fg-zoom-in"')
    expect(idx).toContain('data-testid="fg-zoom-reset"')
    expect(idx).not.toContain('ri:subtract-line')
    expect(idx).toContain('<Minus />')
    expect(idx).toContain('<Plus />')
    expect(idx).toMatch(/data-gate-action="query"[\s\S]*?data-testid="fg-zoom-out"/)
    expect(idx).toMatch(/data-gate-action="query"[\s\S]*?data-testid="fg-zoom-in"/)
    expect(idx).toMatch(/data-gate-action="query"[\s\S]*?data-testid="fg-zoom-reset"/)

    const idxCss = compileAllStyles(idxPath)
    expect(idxCss).toMatch(
      /html\.dark \.fg-canvas\[data-v-g2\]\s*\{[^}]*background-color:\s*var\(--el-bg-color-page\);/
    )
    expect(idxCss).toMatch(/\.fg-form\[data-v-g2\][\s\S]*?padding:\s*12px 16px 8px/)

    const chainCss = compileAllStyles(chainPath)
    expect(chainCss).toMatch(
      /html\.dark \.g-node\[data-v-g2\]\s*\{[^}]*background:\s*var\(--el-bg-color\);/
    )
    expect(chainCss).toMatch(
      /html\.dark \.g-branch\[data-v-g2\]\s*\{[^}]*background:\s*var\(--el-fill-color-light\);/
    )
    expect(chainCss).toMatch(/html\.dark \.g-add\[data-v-g2\]::before[\s\S]*?34%/)
  })

  it('#68 tenant 保持 000000 平台租户保护逻辑完好，#72 api-key 保留权限码', () => {
    const tenant = read('src/views/system/tenant/index.vue')
    expect(tenant).toContain("row.tenantCode !== '000000'")
    expect(tenant).toMatch(/type: 'selection',\s*selectable: canSelect/)
    expect(tenant).toContain('data-testid="tenant-captcha"')
    const tenantOpWidth = tenant.match(
      /label: t\('pages\.system\.tenant\.actions'\),\s*width: (\d+)/
    )
    expect(Number(tenantOpWidth?.[1] || 0)).toBeGreaterThanOrEqual(212)

    const apiKey = read('src/views/system/api-key/index.vue')
    expect(apiKey).toContain('ArtButtonMore')
    expect(apiKey).toContain("hasPerm('sys:api-key:log')")
    expect(apiKey).toContain("hasPerm('sys:api-key:remove')")
    expect(apiKey).not.toContain("auth: 'sys:api-key:")
    expect(apiKey).toContain('v-perm="\'sys:api-key:edit\'"')
  })
})
