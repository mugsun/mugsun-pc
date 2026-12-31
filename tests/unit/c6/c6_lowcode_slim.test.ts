import { readFileSync, readdirSync } from 'node:fs'
import { resolve } from 'node:path'
import { compileStyle, parse, type SFCDescriptor } from '@vue/compiler-sfc'
import ts from 'typescript'
import { afterEach, describe, expect, it, vi } from 'vitest'
import { createApp, defineComponent, h, nextTick, reactive, type Component } from 'vue'
import { createI18n } from 'vue-i18n'
import ElementPlus, { ElMessageBox } from 'element-plus'
import { getIcon } from '@iconify/vue'
import en from '@/locales/langs/en.json'
import zh from '@/locales/langs/zh.json'
import ArtSvgIcon from '@/components/core/base/art-svg-icon/index.vue'
import FormDesignerToolbar from '@/views/system/form-designer/components/FormDesignerToolbar.vue'
import FormSchemaDiffDrawer from '@/views/system/form-designer/components/FormSchemaDiffDrawer.vue'
import { diffFormSchema } from '@/views/system/form-designer/composables/useFormSchemaDiff'
import { validateFormSchema } from '@/views/system/form-designer/composables/useFormSchemaValidation'
import { collectFormFields } from '@/views/system/flow-def/design'
import FlowPublishCheck from '@/views/system/flow-def/components/FlowPublishCheck.vue'
import { validateFlowDefForPublish } from '@/views/system/flow-def/composables/useFlowDefValidation'
import {
  blankColumn,
  columnSummary,
  orderedColumns
} from '@/views/system/gen-modeling/modelColumns'
import ModelColumnEditor from '@/views/system/gen-modeling/components/ModelColumnEditor.vue'
import { graphOptionsKey, type GraphOptions } from '@/views/system/flow-graph/graph-options'
import { Minus, Plus } from '@/views/system/flow-graph/zoom-icons'
import { useApprovalLabels } from '@/views/system/flow-center/composables/useApprovalLabels'
import ApprovalActions from '@/views/system/flow-center/components/ApprovalActions.vue'

import { useFlowDesignOptions } from '@/views/system/flow-def/composables/useFlowDesignOptions'
import GraphChain from '@/views/system/flow-graph/GraphChain.vue'
import { newNode } from '@/views/system/flow-graph/graph-model'
import { useModelingPlan } from '@/views/system/gen-modeling/useModelingPlan'

const api = vi.hoisted(() => ({
  fetchRoleCodeSelect: vi.fn(),
  fetchDeptSelect: vi.fn(),
  fetchFormPage: vi.fn()
}))
vi.mock('@/api/role', () => api)
vi.mock('@/api/system-manage', () => api)
vi.mock('@/api/form', () => api)
vi.mock('@/locales', () => ({ $t: (key: string) => key }))
vi.mock('@/views/system/flow-graph/flow-ai-apps', () => ({
  flowAiAppsStore: { list: [], loading: true }
}))

const root = resolve(__dirname, '../../../src/views/system')
const budgets = {
  'form-designer': 900,
  'flow-center': 850,
  'gen-modeling': 850,
  'flow-def': 750
}
const directories = [
  ...Object.keys(budgets),
  'flow-todo',
  'flow-running',
  'flow-graph',
  'gen',
  'gen-datasource',
  'gen-scheme',
  'report',
  'help-doc',
  'online-form'
]
const read = (file: string) => readFileSync(resolve(root, file), 'utf8')
function* walk(dir: string): Generator<string> {
  for (const entry of readdirSync(resolve(root, dir), { withFileTypes: true })) {
    const file = dir + '/' + entry.name
    if (entry.isDirectory()) yield* walk(file)
    else if (entry.isFile() && /\.(?:vue|ts|scss|css)$/.test(file)) yield file
  }
}
const files = directories
  .flatMap((dir) => [...walk(dir)])
  .map((file) => ({ file, source: read(file) }))
const components = new Map<string, SFCDescriptor>()
const scripts = new Map<string, ts.SourceFile[]>()
const parseErrors: string[] = []
for (const { file, source } of files) {
  const blocks: string[] = []
  if (file.endsWith('.vue')) {
    const { descriptor, errors } = parse(source, { filename: resolve(root, file) })
    for (const error of errors) parseErrors.push(file + ' ' + String(error))
    components.set(file, descriptor)
    for (const block of [descriptor.script, descriptor.scriptSetup])
      if (block) blocks.push(block.content)
  } else if (file.endsWith('.ts')) blocks.push(source)
  if (blocks.length)
    scripts.set(
      file,
      blocks.map((code) =>
        ts.createSourceFile(file, code, ts.ScriptTarget.Latest, true, ts.ScriptKind.TS)
      )
    )
}
function matches(pattern: RegExp) {
  return files.filter(({ source }) => pattern.test(source)).map(({ file }) => file)
}

const panels = {
  'form-designer': ['FormDesignerToolbar', 'FormList', 'FormRecordsDialog', 'FormSchemaDiffDrawer'],
  'flow-center': [
    'ApprovalActions',
    'ApprovalForm',
    'ApprovalHistory',
    'ApprovalOperationDialog',
    'ApprovalTaskTabs',
    'FlowProgress'
  ],
  'gen-modeling': ['DdlPlanDialog', 'ModelColumnEditor'],
  'flow-def': [
    'FlowDefinitionFields',
    'FlowFieldPermissions',
    'FlowNodeEditor',
    'FlowPublishCheck',
    'FlowStartFields'
  ]
}

type TemplateNode = NonNullable<NonNullable<SFCDescriptor['template']>['ast']>['children'][number]
function* elements(children: TemplateNode[]): Generator<Extract<TemplateNode, { type: 1 }>> {
  for (const node of children) {
    if (node.type !== 1) continue
    yield node
    yield* elements(node.children)
  }
}

describe('low-code source boundaries', () => {
  it('inspects every feature and parses every Vue file', () => {
    expect(new Set(directories).size).toBe(13)
    expect(parseErrors).toEqual([])
    expect(directories.filter((name) => !components.has(name + '/index.vue'))).toEqual([])
    expect(
      files
        .filter(({ file }) => /\.(?:vue|ts)$/.test(file) && !scripts.has(file))
        .map(({ file }) => file)
    ).toEqual([])
  })
  it('rejects explicit any in both script blocks and standalone TypeScript', () => {
    const hits: string[] = []
    for (const [file, trees] of scripts)
      for (const tree of trees) {
        function visit(node: ts.Node) {
          if (node.kind === ts.SyntaxKind.AnyKeyword)
            hits.push(
              file + ' line ' + (tree.getLineAndCharacterOfPosition(node.getStart(tree)).line + 1)
            )
          ts.forEachChild(node, visit)
        }
        visit(tree)
      }
    expect(hits).toEqual([])
  })
  it('rejects hex literals including alpha colors but permits named Vue slots', () => {
    expect(matches(/#(?:[\da-f]{3,4}|[\da-f]{6}|[\da-f]{8})\b/i)).toEqual([])
  })
  it('disallows raw markup rendering and random identifiers', () => {
    expect(matches(/\bv-html\b/)).toEqual([])
    expect(matches(/\bMath\s*\.\s*random\s*\(/)).toEqual([])
  })
  it('uses the shared icon component for icon buttons and both movement directions', () => {
    expect(matches(/<el-?icon\b|<(?:ElButton|el-button)\b[^>]*\s:?icon=|[↑↓×]/i)).toEqual([])
    const editor = components.get('gen-modeling/components/ModelColumnEditor.vue')!.template!
      .content
    expect(editor).toMatch(/<ArtSvgIcon\s+icon="ri:arrow-up-wide-fill"/)
    expect(editor).toMatch(/<ArtSvgIcon\s+icon="ri:arrow-down-wide-fill"/)
    for (const { file } of files.filter(
      ({ file }) => file.includes('/components/') && file.endsWith('.vue')
    )) {
      const block = components.get(file)!.template!
      for (const node of elements(block.ast!.children)) {
        if (!/^(?:ElButton|el-button|button)$/.test(node.tag)) continue
        const button = file + ' line ' + node.loc.start.line
        const icons = node.children.filter((child) => child.type === 1)
        for (const icon of icons)
          if (icon.type === 1 && /^[A-Z]/.test(icon.tag))
            expect(icon.tag, button).toBe('ArtSvgIcon')
        expect(node.loc.source, button).not.toMatch(/>\s*[+−–-]\s*<\//)
      }
      const template = block.content
      expect(template, file).not.toMatch(/<(?:svg|i|icon|ElIcon)\b/i)
    }
  })
  it.each(Object.entries(budgets))('%s remains below %i lines', (name, limit) => {
    expect(
      read(name + '/index.vue')
        .trimEnd()
        .split(/\r?\n/).length
    ).toBeLessThan(limit)
  })
  it.each(Object.entries(panels))(
    '%s imports and mounts every extracted panel',
    (name, expected) => {
      const page = name + '/index.vue'
      const folder = name + '/components/'
      const children = [...components.keys()].filter((key) => key.startsWith(folder))
      expect(children.sort()).toEqual(expected.map((child) => folder + child + '.vue').sort())
      const imports = new Map<string, string>()
      for (const tree of scripts.get(page)!)
        for (const stmt of tree.statements) {
          if (
            ts.isImportDeclaration(stmt) &&
            ts.isStringLiteral(stmt.moduleSpecifier) &&
            stmt.importClause?.name &&
            !stmt.importClause.isTypeOnly
          )
            imports.set(stmt.moduleSpecifier.text, stmt.importClause.name.text)
        }
      const used = new Set(
        [...elements(components.get(page)!.template!.ast!.children)].map((node) => node.tag)
      )
      for (const child of expected) {
        const path = 'components/' + child + '.vue'
        expect(components.get(name + '/' + path)?.scriptSetup?.lang, path).toBe('ts')
        expect(imports.get('./' + path), path).toBe(child)
        expect(used.has(child), path).toBe(true)
      }
    }
  )
})

function compileCss(file: string) {
  const filename = resolve(root, file)
  return components
    .get(file)!
    .styles.map((block) => {
      const { code, errors } = compileStyle({
        source: block.content,
        filename,
        id: 'data-v-c6',
        scoped: block.scoped,
        preprocessLang: block.lang as 'scss' | undefined
      })
      expect(errors, file).toEqual([])
      return code
    })
    .join('\n')
}
describe('theme surfaces', () => {
  it('compiles the scoped designer theme and retains editor, panel and preview styles', () => {
    const theme = read('form-designer/_designer-theme.scss')
    const css = compileCss('form-designer/index.vue')
    for (const token of [
      'bg-color',
      'bg-color-page',
      'fill-color-light',
      'border-color',
      'text-color-primary',
      'color-primary'
    ]) {
      const value = 'var(--el-' + token + ')'
      expect(theme).toContain(value)
      expect(css).toContain(value)
    }
    expect(css).toContain('.CodeMirror')
    expect(css).toContain('._fd-preview-code')
    expect(css).toContain('._fd-ai-input')
  })
  it('switches designer and graph surfaces with the theme and accepts a live canvas override', () => {
    const css = ['flow-graph/index.vue', 'flow-graph/GraphChain.vue', 'form-designer/index.vue']
      .map(compileCss)
      .join('\n')
    const style = document.createElement('style')
    const host = document.createElement('section')
    const html = document.documentElement
    const wasDark = html.classList.contains('dark')
    try {
      style.textContent = css
      document.head.append(style)
      document.body.append(host)
      const designer = document.createElement('div')
      designer.className = 'fc-designer-scroll'
      designer.setAttribute('data-v-c6', '')
      host.append(designer)
      const tokens = [
        '--art-surface-subtle',
        '--default-box-color',
        '--el-bg-color-page',
        '--el-bg-color',
        '--el-fill-color-light'
      ]
      const nodes = ['fg-canvas', 'g-node', 'g-branch'].map((cls) => {
        const el = document.createElement('div')
        el.className = cls
        el.setAttribute('data-v-c6', '')
        host.append(el)
        return el
      })
      tokens.forEach((token, i) => host.style.setProperty(token, 'rgb(' + (i + 1) + ', 2, 3)'))
      const backgrounds = () => nodes.map((node) => getComputedStyle(node).backgroundColor)
      html.classList.remove('dark')
      expect(backgrounds()).toEqual(['rgb(1, 2, 3)', 'rgb(2, 2, 3)', 'rgb(1, 2, 3)'])
      expect(getComputedStyle(designer).backgroundColor).toBe('rgba(0, 0, 0, 0)')
      html.classList.add('dark')
      expect(getComputedStyle(designer).backgroundColor).toBe('rgb(3, 2, 3)')
      expect(backgrounds()).toEqual(['rgb(3, 2, 3)', 'rgb(4, 2, 3)', 'rgb(5, 2, 3)'])
      host.style.setProperty('--el-bg-color-page', 'var(--default-box-color)')
      expect(backgrounds()[0]).toBe('rgb(2, 2, 3)')
      expect(getComputedStyle(designer).backgroundColor).toBe('rgb(2, 2, 3)')
    } finally {
      html.classList.toggle('dark', wasDark)
      style.remove()
      host.remove()
    }
  })
})

function leaves(value: unknown, prefix = 'c6LowcodeSlim'): string[] {
  if (value && typeof value === 'object' && !Array.isArray(value)) {
    const entries = Object.entries(value)
    expect(entries.length, prefix).toBeGreaterThan(0)
    return entries.flatMap(([key, child]) => leaves(child, prefix + '.' + key))
  }
  expect(typeof value, prefix).toBe('string')
  expect(String(value).trim(), prefix).not.toBe('')
  return [prefix]
}
it('ships the same nonempty messages in both locales and uses every key in a translation call', () => {
  const keys = leaves(en.c6LowcodeSlim).sort()
  expect(keys).toEqual(leaves(zh.c6LowcodeSlim).sort())
  expect(JSON.stringify(en.c6LowcodeSlim)).not.toMatch(
    /[\p{Script=Han}\p{Script=Hiragana}\p{Script=Katakana}\p{Script=Hangul}]/u
  )
  const calls = new Set<string>()
  for (const sfc of components.values()) {
    const template = sfc.template!.content.replace(/<!--[\s\S]*?-->/g, '')
    for (const m of template.matchAll(/\b(?:t|\$t)\(\s*['"](c6LowcodeSlim\.[\w.]+)['"]/g))
      calls.add(m[1])
  }
  function collectCalls(node: ts.Node) {
    if (ts.isCallExpression(node)) {
      const target = node.expression
      const name = ts.isIdentifier(target)
        ? target.text
        : ts.isPropertyAccessExpression(target)
          ? target.name.text
          : ''
      const key = node.arguments[0]
      if (
        (name === 't' || name === '$t') &&
        key &&
        ts.isStringLiteralLike(key) &&
        key.text.startsWith('c6LowcodeSlim.')
      )
        calls.add(key.text)
    }
    ts.forEachChild(node, collectCalls)
  }
  for (const trees of scripts.values()) trees.forEach(collectCalls)
  expect([...calls].sort()).toEqual(keys)
})

describe('design fields and choices', () => {
  it('visits named fields in display order and uses field names when titles are missing', () => {
    const rules = [
      { field: 's1', title: 'v1', children: [{ field: 's2' }] },
      { children: [{ field: 's3', title: 1 }] }
    ]
    expect(collectFormFields(rules)).toEqual([
      { field: 's1', title: 'v1' },
      { field: 's2', title: 's2' },
      { field: 's3', title: 's3' }
    ])
    expect(rules[0].children).toEqual([{ field: 's2' }])
  })
  it('ignores malformed entries, empty fields and non-array children', () => {
    expect(collectFormFields(null)).toEqual([])
    expect(
      collectFormFields([null, 1, 'v1', { field: '' }, { field: 1 }, { children: { field: 's1' } }])
    ).toEqual([])
  })
  it('keeps working choices after partial failure and skips forms without a key', async () => {
    const options = useFlowDesignOptions()
    api.fetchRoleCodeSelect.mockResolvedValueOnce([{ label: 'r1', value: 'v1' }])
    api.fetchDeptSelect.mockRejectedValueOnce(new Error('s1'))
    api.fetchFormPage.mockResolvedValueOnce({
      records: [{}, { formKey: 's1' }, { formKey: 's2', name: 'v2' }]
    })
    await options.loadOptions()
    expect(options.roles.value).toEqual([{ label: 'r1', value: 'v1' }])
    expect(options.depts.value).toEqual([])
    expect(options.forms.value).toEqual([
      { label: 's1', value: 's1' },
      { label: 'v2', value: 's2' }
    ])
  })
  it('ignores in-flight responses after the designer is invalidated', async () => {
    const options = useFlowDesignOptions()
    api.fetchRoleCodeSelect.mockResolvedValueOnce([{ label: 'v1', value: 'r1' }])
    api.fetchDeptSelect.mockResolvedValueOnce([{ label: 'v2', value: 'r2' }])
    api.fetchFormPage.mockResolvedValueOnce({ records: [{ formKey: 's1' }] })
    const pending = options.loadOptions()
    options.invalidateOptions()
    await pending
    expect(options.roles.value).toEqual([])
    expect(options.depts.value).toEqual([])
    expect(options.forms.value).toEqual([])
  })
})
describe('column editing', () => {
  it('starts each column with fresh defaults', () => {
    const a = blankColumn()
    a.columnName = 's1'
    const b = blankColumn()
    expect(b).not.toBe(a)
    expect(b).toMatchObject({
      columnName: '',
      javaType: 'String',
      isInsert: 1,
      isEdit: 1,
      isList: 1,
      isQuery: 0
    })
  })
  it('orders payloads, tracks persisted renames and drops local metadata without mutating drafts', () => {
    const columns = [
      { id: 'r1', columnName: 's2', _origName: 's1', sort: 4 },
      { columnName: 's3', _origName: 's4' },
      { id: 'r2', columnName: 's5', _origName: 's5' }
    ]
    expect(orderedColumns({ table: {}, columns })).toEqual([
      { id: 'r1', columnName: 's2', columnNameOld: 's1', sort: 1 },
      { columnName: 's3', sort: 2 },
      { id: 'r2', columnName: 's5', sort: 3 }
    ])
    expect(columns[0]).toEqual({ id: 'r1', columnName: 's2', _origName: 's1', sort: 4 })
  })
  it('summarizes explicit defaults and handles nullable columns', () => {
    const columns = [
      { columnName: 's1', columnType: 'v1', javaType: 'v2', isRequired: 1, columnDefault: '0' },
      { columnName: 's2', javaType: 'v2', columnDefault: '', columnComment: 'r1' }
    ]
    expect(columnSummary({ table: {}, columns })).toBe(
      '1 s1 v1 NOT NULL DEFAULT 0\n2 s2 v2 NULL r1'
    )
    expect(columnSummary({ table: {}, columns: [] })).toBe('')
  })
})

const dispose: Array<() => void> = []
afterEach(() => {
  while (dispose.length) dispose.pop()?.()
})
// Keep the real Element Plus controls and Vue event handling. Icons are local, synchronous markers.
function mount(component: Component, props: Record<string, unknown> = {}, graph?: GraphOptions) {
  const host = document.body.appendChild(document.createElement('div'))
  const app = createApp({ render: () => h(component, props) })
  const i18n = createI18n({ legacy: false, locale: 'en', messages: { en, zh } })
  app.use(i18n)
  app.use(ElementPlus)
  app.component(
    'ArtSvgIcon',
    defineComponent({
      props: { icon: String },
      setup: (p) => () => h('span', { 'data-icon': p.icon })
    })
  )
  if (graph) app.provide(graphOptionsKey, graph)
  dispose.push(() => {
    app.unmount()
    host.remove()
  })
  app.mount(host)
  return { host, i18n }
}
function useMounted<T>(setup: () => T) {
  let result!: T
  const { i18n } = mount(
    defineComponent({
      setup() {
        result = setup()
        return () => null
      }
    })
  )
  return { result, i18n }
}

describe('workflow controls', () => {
  it('injects role choices into the real recursive graph editor', async () => {
    const graph: GraphOptions = reactive({
      roles: [{ label: 'v1', value: 'r1' }],
      depts: [],
      users: [],
      userSearching: false,
      searchUsers: vi.fn(),
      syncSelected: vi.fn()
    })
    const node = newNode('approval')
    node.candidates = [{ type: 'role', value: 'r1' }]
    const { host } = mount(GraphChain, { nodes: [node] }, graph)
    await nextTick()
    await nextTick()
    expect(host.querySelector('.g-cand-val')?.textContent).toContain('v1')
    expect(graph.searchUsers).not.toHaveBeenCalled()
    expect(graph.syncSelected).not.toHaveBeenCalled()
  })
  it('renders the zoom icons through ArtSvgIcon and registers the offline minus', () => {
    const minus = Minus()
    const plus = Plus()
    expect(minus.type).toBe(ArtSvgIcon)
    expect(plus.type).toBe(ArtSvgIcon)
    expect(minus.props?.icon).toBe('flow:minus')
    expect(plus.props?.icon).toBe('ri:add-line')
    expect(getIcon('flow:minus')?.body).toContain('currentColor')
  })
  it('switches status labels and preserves unknown action codes', async () => {
    const { result: labels, i18n } = useMounted(useApprovalLabels)
    expect(labels.statusText({ flowStatus: 2 })).toBe(en.pages.system.flowCenter.approved)
    expect(labels.statusText({})).toBe(en.pages.system.flowCenter.statusFallback)
    expect(labels.statusTag({ flowStatus: '4' })).toBe('danger')
    expect(labels.statusTag({ skipType: 'PASS' })).toBe('success')
    expect(labels.skipText('s1')).toBe('s1')
    expect(labels.skipText('')).toBe('-')
    i18n.global.locale.value = 'zh'
    await nextTick()
    expect(labels.statusText({ flowStatus: '2' })).toBe(zh.pages.system.flowCenter.approved)
    expect(labels.skipText('REJECT')).toBe(zh.pages.system.flowCenter.reject)
  })
  it('offers only authorized actions and emits each click once', () => {
    const onPass = vi.fn(),
      onOperation = vi.fn()
    const { host } = mount(ApprovalActions, {
      buttons: ['pass', 'reject'],
      submitting: false,
      onPass,
      onOperation
    })
    expect(host.querySelectorAll('button')).toHaveLength(2)
    expect(host.querySelector('.el-dropdown')).toBeNull()
    host.querySelector<HTMLButtonElement>('[data-gate-action="edit"]')!.click()
    host.querySelector<HTMLButtonElement>('[data-gate-action="delete"]')!.click()
    expect(onPass).toHaveBeenCalledTimes(1)
    expect(onOperation.mock.calls).toEqual([['reject']])
  })
  it('locks secondary operations during submission and hides unavailable actions', async () => {
    const onOperation = vi.fn()
    const props = reactive({ buttons: ['reject', 'transfer'], submitting: true, onOperation })
    const { host } = mount(ApprovalActions, props)
    const reject = host.querySelector<HTMLButtonElement>('[data-gate-action="delete"]')!
    expect(reject.disabled).toBe(true)
    expect(host.querySelector('.el-dropdown')).not.toBeNull()
    reject.click()
    expect(onOperation).not.toHaveBeenCalled()
    props.buttons = []
    await nextTick()
    expect(host.querySelectorAll('button')).toHaveLength(0)
  })
  it('reports the invalid candidate with one-based positions', () => {
    const publishReport = validateFlowDefForPublish({
      flowCode: 's1',
      flowName: 'v1',
      nodes: [{ name: 'r1', candidates: [{ type: 'role', value: '' }] }]
    })
    const { host } = mount(FlowPublishCheck, { publishReport })
    const labels = en.c5LowcodeFlow.flowDef
    expect(host.querySelector('strong')?.textContent).toBe(labels.blocked)
    expect(host.querySelectorAll('li')).toHaveLength(2)
    expect(host.querySelector('li')?.textContent).toContain(labels.node + ' 1')
    expect(host.querySelector('li')?.textContent).toContain(labels.candidateRow + ' 1')
    expect(host.querySelector('.el-tag--danger')).not.toBeNull()
  })
  it('keeps a valid new version publishable with a warning', () => {
    const publishReport = validateFlowDefForPublish(
      {
        flowCode: 's1',
        flowName: 'v1',
        nodes: [{ name: 'r1', candidates: [{ type: 'initiator' }] }]
      },
      [{ flowCode: 's1' }]
    )
    const { host } = mount(FlowPublishCheck, { publishReport })
    expect(host.querySelector('strong')?.textContent).toBe(en.c5LowcodeFlow.flowDef.ready)
    expect(host.querySelector('.el-tag--warning')).not.toBeNull()
    expect(host.querySelector('.el-tag--danger')).toBeNull()
  })
})

describe('editor panels', () => {
  const empty = { schema: '[]', option: '{}' }
  const field = (title: string) => ({
    schema: JSON.stringify([{ field: 's1', type: 'input', title }]),
    option: '{}'
  })
  it('offers draft recovery, dispatches the two choices and removes the gate', async () => {
    const onRestore = vi.fn(),
      onDiscard = vi.fn()
    const draft = { ...field('v1'), formId: 'r1', formKey: 's1', savedAt: 1 }
    const props = reactive({
      draftState: 'pending',
      pendingDraft: draft as typeof draft | null,
      recoveryDiff: diffFormSchema(empty, draft),
      onRestore,
      onDiscard
    })
    const { host } = mount(FormDesignerToolbar, props)
    expect(host.querySelector('[role="alert"]')?.textContent).toContain(
      en.c5LowcodeFlow.formDesigner.pendingGateHint
    )
    expect(host.querySelector('.fd-status')?.textContent).toContain(
      en.c5LowcodeFlow.formDesigner.added + ' 1'
    )
    const buttons = host.querySelectorAll('button')
    buttons[0].click()
    buttons[1].click()
    expect(onRestore).toHaveBeenCalledTimes(1)
    expect(onDiscard).toHaveBeenCalledTimes(1)
    props.pendingDraft = null
    props.draftState = 'saved'
    await nextTick()
    expect(host.querySelector('[role="alert"]')).toBeNull()
    expect(host.querySelectorAll('button')).toHaveLength(0)
    expect(host.textContent).toContain(en.c5LowcodeFlow.formDesigner.saved)
  })
  it('locates an invalid rule using the actual validation report', () => {
    const report = validateFormSchema([{ type: 'input', title: 'v1' }])
    const onLocate = vi.fn()
    const { host } = mount(FormDesignerToolbar, {
      draftState: 'failed',
      pendingDraft: null,
      recoveryDiff: null,
      report,
      onLocate
    })
    expect(host.querySelector('.el-tag--danger')).not.toBeNull()
    expect(host.querySelector('.fd-issues')?.textContent).toContain(report.issues[0].path)
    host.querySelector<HTMLButtonElement>('.fd-issues button')!.click()
    expect(onLocate).toHaveBeenCalledWith(report.issues[0])
  })
  it('shows the old and new values in the teleported drawer and handles unchanged schemas', async () => {
    const props = reactive({
      modelValue: true,
      schemaDiff: diffFormSchema(field('v1'), field('v2'))
    })
    mount(FormSchemaDiffDrawer, props)
    await nextTick()
    await nextTick()
    const drawer = document.querySelector<HTMLElement>('.el-drawer')!
    expect(drawer.querySelectorAll('.fd-change')).toHaveLength(1)
    const change = drawer.querySelector('.fd-change')!
    expect(change.textContent).toContain('v1')
    expect(change.textContent).toContain('v2')
    expect(change.textContent).toContain('s1')
    expect(drawer.querySelector('.fd-status')?.getAttribute('aria-label')).toBe(
      en.c6LowcodeSlim.form.diffSummary
    )
    props.schemaDiff = diffFormSchema(empty, empty)
    await nextTick()
    expect(drawer.querySelector('.fd-change')).toBeNull()
    expect(drawer.textContent).toContain(en.c5LowcodeFlow.formDesigner.unchanged)
  })
  it('disables boundary moves and emits indices and signed steps for enabled controls', async () => {
    const onMove = vi.fn()
    const columns = ['s1', 's2'].map((columnName) => ({ ...blankColumn(), columnName }))
    const { host } = mount(ModelColumnEditor, { columns, onMove })
    await nextTick()
    await nextTick()
    const controls = (label: string) =>
      Array.from(host.querySelectorAll<HTMLButtonElement>('button[aria-label="' + label + '"]'))
    const up = controls(en.c5LowcodeGen.ddl.up)
    const down = controls(en.c5LowcodeGen.ddl.down)
    expect(up.map((button) => button.disabled)).toEqual([true, false])
    expect(down.map((button) => button.disabled)).toEqual([false, true])
    expect(up[1].querySelector('[data-icon="ri:arrow-up-wide-fill"]')).not.toBeNull()
    expect(down[0].querySelector('[data-icon="ri:arrow-down-wide-fill"]')).not.toBeNull()
    up[0].click()
    down[1].click()
    expect(onMove).not.toHaveBeenCalled()
    up[1].click()
    down[0].click()
    expect(onMove.mock.calls).toEqual([
      [1, -1],
      [0, 1]
    ])
    expect(columns.map((c) => c.columnName)).toEqual(['s1', 's2'])
  })
  it('abandons a stale confirmation after leaving the modeling session', async () => {
    let revision = 1
    const { result: plan } = useMounted(() => useModelingPlan(() => revision))
    const action = vi.fn(async () => {})
    const confirm = vi.spyOn(ElMessageBox, 'confirm')
    try {
      plan.openDdlPlan([], 's1', 'v1', action)
      const pending = plan.applyDdlPlan()
      expect(plan.applying.value).toBe(true)
      const duplicate = plan.applyDdlPlan()
      expect(confirm).toHaveBeenCalledTimes(1)
      revision++
      await nextTick()
      const button = document.querySelector<HTMLButtonElement>(
        '.el-message-box__btns .el-button--primary'
      )
      expect(button).not.toBeNull()
      button!.click()
      await duplicate
      await pending
      expect(action).not.toHaveBeenCalled()
      expect(plan.applying.value).toBe(false)
      expect(plan.stages.apply.status).toBe('idle')
    } finally {
      ElMessageBox.close()
      confirm.mockRestore()
    }
  })
  it('allows retry only for failed stages and clears stale errors on reset', async () => {
    const { result: plan } = useMounted(() => useModelingPlan(() => 1))
    const retry = vi.fn().mockResolvedValue(undefined)
    await plan.runStage(
      'save',
      async () => {
        throw new Error('v1')
      },
      retry
    )
    expect(plan.stages.save).toMatchObject({ status: 'failed', error: 'v1' })
    await plan.retryStage('save')
    expect(retry).toHaveBeenCalledTimes(1)
    plan.resetStage('save')
    expect(plan.stages.save).toEqual({ status: 'idle', error: '' })
    await plan.retryStage('save')
    expect(retry).toHaveBeenCalledTimes(1)
  })
})
