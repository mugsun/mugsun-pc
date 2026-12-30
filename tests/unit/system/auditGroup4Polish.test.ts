import { readFileSync } from 'node:fs'
import { resolve } from 'node:path'
import { compileStyle, parse } from '@vue/compiler-sfc'
import { describe, expect, it } from 'vitest'

const ROOT = resolve(__dirname, '../../..')
const read = (rel: string) => readFileSync(resolve(ROOT, rel), 'utf-8')

function compileStyles(relPath: string): string {
  const source = read(relPath)
  const { descriptor } = parse(source)
  return descriptor.styles
    .map((block) => {
      const result = compileStyle({
        source: block.content,
        filename: relPath,
        id: 'data-v-g4',
        scoped: Boolean(block.scoped),
        preprocessLang: block.lang as 'scss' | undefined
      })
      expect(result.errors).toEqual([])
      return result.code
    })
    .join('\n')
}

function sumColumnWidths(src: string, startMarker: string, endMarker: string): number {
  const start = src.indexOf(startMarker)
  const end = src.indexOf(endMarker, start)
  expect(start, `未找到起始标记 ${startMarker}`).toBeGreaterThan(-1)
  expect(end, `未找到结束标记 ${endMarker}`).toBeGreaterThan(start)
  const block = src.slice(start, end)
  const widths = [...block.matchAll(/\b(?:minWidth|width):\s*(\d+)/g)].map((m) => Number(m[1]))
  expect(widths.length).toBeGreaterThan(0)
  return widths.reduce((a, b) => a + b, 0)
}

describe('Group 4（AI 全模块）体验根治与防回退守卫', () => {
  it('#95 ChatPanel：390px 会话覆盖层 z-index >= 20、新建会话不重复拉消息、暗黑禁用发送可读', () => {
    const src = read('modules/ai/views/assistant/ChatPanel.vue')
    const css = compileStyles('modules/ai/views/assistant/ChatPanel.vue')

    expect(css).toMatch(
      /\.ai-chat-panel\.narrow\s+\.ai-chat-sessions\[data-v-g4\][\s\S]*?z-index:\s*20/
    )
    expect(css).toMatch(/\.ai-chat-sessions-toggle\[data-v-g4\]/)
    expect(css).toMatch(/html\.dark\s+\.ai-chat-send-btn\.is-disabled\[data-v-g4\]/)

    expect(src).toMatch(/async function loadSessions\(autoSelect = true\)/)
    expect(src).toContain('if (autoSelect && !activeId.value && sessions.value[0])')
    expect(src).toContain('await loadSessions(!row?.id)')
  })

  it('#96 app/index：卡片底栏收敛复制/导出/删除至 ArtButtonMore，单行不折行', () => {
    const src = read('modules/ai/views/app/index.vue')
    expect(src).toContain('ArtButtonMore')
    expect(src).toContain('class="card-action-more"')
    expect(src).toContain("key: 'copy'")
    expect(src).toContain("key: 'export'")
    expect(src).toContain("key: 'delete'")
    expect(src).not.toContain('card-action-danger')

    const css = compileStyles('modules/ai/views/app/index.vue')
    expect(css).toMatch(/\.art-resource-card__footer\[data-v-g4\][\s\S]*?flex-wrap:\s*nowrap/)
  })

  it('#97 app/design：顶栏折行防溢出、<=1360 无选中自动收起属性栏并 fitView、<=768 窄屏可折叠', () => {
    const src = read('modules/ai/views/app/design.vue')
    const css = compileStyles('modules/ai/views/app/design.vue')

    expect(src).toContain('useWindowSize')
    expect(src).toContain('isCompactDesktop = computed(() => viewportWidth.value <= 1360)')
    expect(src).toContain('isNarrow = computed(() => viewportWidth.value <= 768)')
    expect(src).toContain('is-props-collapsed')
    expect(src).toContain('ResizeObserver')
    expect(src).toContain('scheduleFitView')
    expect(src).toContain('class="flow-mobile-bar"')
    expect(src).toContain('class="toolbar-actions"')

    expect(css).toMatch(/\.toolbar\[data-v-g4\][\s\S]*?flex-wrap:\s*wrap/)
    expect(css).toMatch(/@media\s*\(width\s*<=\s*768px\)/)
    expect(css).toMatch(/\.flow-layout\.is-props-collapsed\[data-v-g4\]/)
    expect(css).toMatch(
      /\.canvas\[data-v-g4\]\s+\.vue-flow[\s\S]*?position:\s*absolute[\s\S]*?inset:\s*0/
    )
  })

  it('AI 精修页面引用的全部离线 ri:* 图标均已收录于 offline-icons.json', () => {
    const offline = JSON.parse(read('src/assets/icons/offline-icons.json')) as
      | Array<{ prefix: string; icons: Record<string, unknown> }>
      | { collections?: Array<{ prefix: string; icons: Record<string, unknown> }> }
    const sets = Array.isArray(offline) ? offline : (offline.collections ?? [])
    const riIcons = sets.find((c) => c.prefix === 'ri')?.icons ?? {}
    expect(Object.keys(riIcons).length).toBeGreaterThan(50)
    const touched = [
      'modules/ai/views/assistant/ChatPanel.vue',
      'modules/ai/views/app/index.vue',
      'modules/ai/views/app/design.vue',
      'modules/ai/views/knowledge/detail.vue',
      'modules/ai/views/dataset/config.vue',
      'modules/ai/views/quota/index.vue',
      'modules/ai/views/gen/GenLayout.vue',
      'modules/ai/views/channel/index.vue'
    ]
    const missing: string[] = []
    for (const rel of touched) {
      const src = read(rel)
      for (const m of src.matchAll(/ri:([a-z0-9-]+)/g)) {
        if (!riIcons[m[1]]) missing.push(`${rel}: ri:${m[1]}`)
      }
    }
    expect(missing).toEqual([])
  })

  it('#99 knowledge/detail：assetCols 7 列最小总宽 <= 900px 且操作列宽 <= 210px', () => {
    const src = read('modules/ai/views/knowledge/detail.vue')
    const total = sumColumnWidths(src, 'const assetCols = computed', 'const segLoading = ref')
    expect(total).toBeLessThanOrEqual(900)
    const opWidth = Number(
      src.match(/prop:\s*'operation'[\s\S]{0,160}?width:\s*(\d+)/)?.[1] ?? '999'
    )
    expect(opWidth).toBeLessThanOrEqual(210)
  })

  it('#101 dataset/config：页头折行截断、仅数据表 Tab 显示保存、空数据源前置拦截、窄屏 Transfer 堆叠', () => {
    const src = read('modules/ai/views/dataset/config.vue')
    const css = compileStyles('modules/ai/views/dataset/config.vue')

    expect(src).toContain('v-if="tab === \'tables\'"')
    expect(src).toContain("t('aiDatasetConfig.datasourceRequired')")
    expect(src).toContain('tableFormRef')
    expect(src).toContain('ai-dataset-transfer')

    expect(css).toMatch(/\.hd\[data-v-g4\][\s\S]*?flex-wrap:\s*wrap/)
    expect(css).toMatch(
      /\.hd h3\[data-v-g4\][\s\S]*?min-width:\s*0[\s\S]*?text-overflow:\s*ellipsis[\s\S]*?white-space:\s*nowrap/
    )
    expect(css).toMatch(/@media\s*\(width\s*<=\s*640px\)[\s\S]*?\.ai-dataset-transfer/)
  })

  it('#113 quota/index：10 列最小总宽 <= 920px 防 1280 遮挡，弹窗具备前端表单校验规则', () => {
    const src = read('modules/ai/views/quota/index.vue')
    const total = sumColumnWidths(src, 'const columns = computed', 'async function reload()')
    expect(total).toBeLessThanOrEqual(920)

    expect(src).toContain('ref="formRef"')
    expect(src).toContain(':rules="formRules"')
    expect(src).toContain('prop="warnPercent"')
    expect(src).toContain('prop="overAction"')
    expect(src).toContain('await formRef.value?.validate()')
  })

  it('#114-#120 GenLayout：<=900px 单列堆叠显预览、size-row min-width: 0、ElForm 行内校验与聚焦', () => {
    const src = read('modules/ai/views/gen/GenLayout.vue')
    const css = compileStyles('modules/ai/views/gen/GenLayout.vue')

    expect(src).toContain('<ElForm ref="formRef" :model="form" :rules="formRules"')
    expect(src).toContain('prop="title"')
    expect(src).toContain('prop="topic"')
    expect(src).toContain('titleInputRef.value?.focus()')
    expect(src).toContain('topicInputRef.value?.focus()')

    expect(css).not.toMatch(/\.ai-gen-size-row[\s\S]*?min-width:\s*120px/)
    expect(css).toMatch(/\.ai-gen-size-row\[data-v-g4\]\s+\.el-input-number[\s\S]*?min-width:\s*0/)
    expect(css).toMatch(
      /@media\s*\(width\s*<=\s*900px\)[\s\S]*?\.ai-gen-body\[data-v-g4\][\s\S]*?grid-template-columns:\s*minmax\(0,\s*1fr\)/
    )
  })

  it('#109 channel/index：Webhook 空值渲染 — 占位符', () => {
    const src = read('modules/ai/views/channel/index.vue')
    expect(src).toMatch(/prop:\s*'webhookUrl'[\s\S]{0,260}?formatter:[\s\S]{0,80}?'—'/)
  })
})
