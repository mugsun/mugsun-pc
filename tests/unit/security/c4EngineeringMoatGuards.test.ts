import { readdirSync, readFileSync } from 'node:fs'
import { parse } from '@vue/compiler-sfc'
import ts from 'typescript'
import { beforeAll, describe, expect, it, vi } from 'vitest'
import { nextTick } from 'vue'
import { showOneTimeCredentials } from '@/utils/security/oneTimePassword'
import { copyText } from '@/utils/clipboard'

const read = (path: string) => readFileSync(path, 'utf8')
const core = /^(?:src\/(?:api|hooks|utils|store)\/.+|modules\/[^/]+\/api)\.ts$/
const batchUrl = '/api/system/flow/task/batch-actions'
const globalLimit = 1
const totals = new Map<string, number>()
const sharing: string[] = []
const conditions: string[] = []
const printer = ts.createPrinter({ removeComments: true })

function* sources(dir: string, extensions = /\.(?:ts|vue)$/): Generator<string> {
  for (const entry of readdirSync(dir, { withFileTypes: true })) {
    if (entry.name.startsWith('.env')) continue
    const path = dir + '/' + entry.name
    if (entry.isDirectory()) {
      if (!['node_modules', 'dist', 'unpackage'].includes(entry.name)) {
        yield* sources(path, extensions)
      }
    } else if (entry.isFile() && extensions.test(path)) yield path
  }
}

function hexColors(source: string): string[] {
  const colors: string[] = []
  const hex = /(?<![\w./-])#(?:[\da-f]{3,4}|[\da-f]{6}|[\da-f]{8})(?![\w-]|\s*\{)/gi
  // 链接、SVG 引用和 DOM 查询中的片段标识符可能恰好只含十六进制字符。
  const fragment =
    /(?:\b(?:url|querySelector(?:All)?)\s*\(|\b(?:href|hash|url)\s*[:=]|\bto=)\s*['"`]*$/i
  for (const match of source.matchAll(hex)) {
    if (fragment.test(source.slice(0, match.index))) continue
    colors.push(match[0])
  }
  return colors
}

function scan(path: string, code: string, kind = ts.ScriptKind.TS) {
  const tree = ts.createSourceFile(path, code, ts.ScriptTarget.Latest, true, kind)
  let count = 0
  function visit(node: ts.Node) {
    if (node.kind === ts.SyntaxKind.AnyKeyword) count++
    // 同时捕获简写、下标与赋值形式，防止绕开对象字面量白名单。
    if ((ts.isIdentifier(node) || ts.isStringLiteralLike(node)) && node.text === 'sharePending') {
      const parent = node.parent
      if (ts.isPropertySignature(parent)) return
      if (
        ts.isPropertyAccessExpression(parent) &&
        path === 'src/utils/http/index.ts' &&
        ts.isBinaryExpression(parent.parent) &&
        parent.parent.operatorToken.kind === ts.SyntaxKind.EqualsEqualsEqualsToken
      )
        return
      if (!ts.isPropertyAssignment(parent) || parent.name !== node) {
        sharing.push(path + ' 非白名单用法')
        return
      }
      const fn = ts.findAncestor(node, ts.isFunctionDeclaration)
      const options = parent.parent
      const call = options.parent
      const url = options.properties.find(
        (p) => ts.isPropertyAssignment(p) && p.name.getText(tree) === 'url'
      )
      sharing.push(
        [
          path,
          fn?.name?.text,
          ts.isCallExpression(call) && call.expression.getText(tree),
          url &&
            ts.isPropertyAssignment(url) &&
            ts.isStringLiteral(url.initializer) &&
            url.initializer.text,
          parent.initializer.getText(tree)
        ].join(' ')
      )
    }
    if (
      path === 'src/utils/http/index.ts' &&
      ts.isReturnStatement(node) &&
      node.expression?.getText(tree).startsWith('existing.promise')
    ) {
      const branch = ts.findAncestor(node, ts.isIfStatement)
      conditions.push(
        branch
          ? printer.printNode(ts.EmitHint.Expression, branch.expression, tree).replace(/\s+/g, ' ')
          : ''
      )
    }
    ts.forEachChild(node, visit)
  }
  visit(tree)
  return count
}

beforeAll(() => {
  for (const dir of ['src', 'modules']) {
    for (const path of sources(dir)) {
      const source = read(path)
      if (path.endsWith('.ts')) {
        totals.set(path, scan(path, source))
        continue
      }
      const { descriptor, errors } = parse(source, { filename: path, sourceMap: false })
      if (errors.length) throw new Error(path + ': ' + errors.join(', '))
      let count = 0
      for (const block of [descriptor.script, descriptor.scriptSetup]) {
        if (block)
          count += scan(
            path,
            block.content,
            block.lang === 'tsx' ? ts.ScriptKind.TSX : ts.ScriptKind.TS
          )
      }
      totals.set(path, count)
    }
  }
}, 30000)

describe('C4 工程棘轮', () => {
  it('核心层每个文件的 AnyKeyword 必须为零', () => {
    const files = [...totals].filter(([path]) => core.test(path))
    for (const dir of ['api', 'hooks', 'utils', 'store']) {
      expect(files.some(([path]) => path.startsWith('src/' + dir + '/'))).toBe(true)
    }
    expect(files.filter(([, count]) => count !== 0)).toEqual([])
  })

  it('全仓 TS 及 Vue 两种脚本块的显式类型总量只降不升', () => {
    const total = [...totals.values()].reduce((sum, n) => sum + n, 0)
    const coreSize = [...totals.keys()].filter((path) => core.test(path)).length
    expect(total, '扫描 ' + totals.size + ' 个文件，核心 ' + coreSize + ' 个').toBeLessThanOrEqual(
      globalLimit
    )
  })

  it('一次性凭证弹窗外层和每个明文节点都具有双层屏蔽', async () => {
    const done = showOneTimeCredentials({
      title: 'A',
      tip: 'B',
      items: [
        { label: 'C', value: 'x' },
        { label: 'D', value: 'y' }
      ]
    })
    await nextTick()
    const panel = document.querySelector('.otp-box')!
    try {
      const codes = Array.from(panel.querySelectorAll('code'))
      expect(codes.map((node) => node.textContent)).toEqual(['x', 'y'])
      for (const node of [panel, ...codes]) {
        expect(node.classList.contains('rr-block')).toBe(true)
        expect(node.hasAttribute('data-track-mask')).toBe(true)
      }
    } finally {
      panel
        .closest('.el-message-box')!
        .querySelector<HTMLButtonElement>('.el-message-box__btns button')!
        .click()
      await done
    }
  })

  it('降级复制的 textarea 在 appendChild 之前已有双层屏蔽', async () => {
    vi.stubGlobal('navigator', {})
    const append = document.body.appendChild.bind(document.body)
    const snapshots: boolean[][] = []
    const spy = vi.spyOn(document.body, 'appendChild').mockImplementation((node) => {
      if (node instanceof HTMLTextAreaElement) {
        snapshots.push([node.classList.contains('rr-block'), node.hasAttribute('data-track-mask')])
      }
      return append(node)
    })
    try {
      await copyText('x')
      expect(snapshots).toEqual([[true, true]])
      expect(document.body.querySelector('textarea')).toBeNull()
    } finally {
      spy.mockRestore()
      vi.unstubAllGlobals()
    }
  })

  it('仅 GET 与显式选择共享的批量动作查询可复用在途 Promise', () => {
    expect(conditions).toEqual([
      "method === 'GET' || (method === 'POST' && config.sharePending === true && config.url === '" +
        batchUrl +
        "')"
    ])
    expect(sharing).toEqual([
      'src/api/system-manage.ts fetchFlowTaskBatchActions request.post ' + batchUrl + ' true'
    ])
  })

  it('HEX 仅匹配完整的 3、4、6、8 位颜色，排除链接锚点和非颜色片段', () => {
    const sample = (length: number) => '#' + 'A'.repeat(length)
    const colors = [3, 4, 6, 8].map(sample)
    expect(
      hexColors(`fill:${colors[0]}; var(--v1, ${colors[1]}) '${colors[2]}' "${colors[3]}"`)
    ).toEqual(colors)
    const id = sample(3)
    expect(hexColors(`href="${id}" url(${id}) url('v1.svg${id}') hash: '${id}'`)).toEqual([])
    expect(hexColors(`${id} { background: url("${id}") ${id}; }`)).toEqual([id])
    expect(hexColors([2, 5, 7, 9].map(sample).join(' ') + ` ${id}g ${id}-v1`)).toEqual([])
  })

  it.each(['src/views', 'modules'])('%s 下所有页面、脚本和样式禁止硬编码 HEX 回流', (dir) => {
    const files = [...sources(dir, /\.(?:vue|ts|scss|css)$/)]
    const violations = files.flatMap((path) =>
      hexColors(read(path)).map((color) => path + ' ' + color)
    )
    expect(violations).toEqual([])
  })

  it.each([
    'src/config/modules/chartColors.ts',
    'src/views/dashboard/console/workbenchUtils.ts',
    'src/utils/security/oneTimePassword.ts',
    'src/views/system/user/modules/EffectivePermissionDrawer.vue',
    'src/views/system/log/shared/TraceTimelineDrawer.vue',
    'modules/track/views/shared/CohortUsersDrawer.vue'
  ])('%s 禁止硬编码 HEX 回流', (path) => {
    expect(hexColors(read(path))).toEqual([])
  })

  it('全仓 persistKey / logListOptions 必须匹配后端 TableColumnController.TABLE_KEY 正则', () => {
    const tableKeyRe = /^[A-Za-z][A-Za-z0-9_-]{0,127}$/
    const violations: string[] = []
    for (const dir of ['src/views', 'modules']) {
      for (const path of sources(dir, /\.(?:vue|ts)$/)) {
        const src = read(path)
        for (const m of src.matchAll(/\b(?:persistKey\s*:\s*|logListOptions\(\s*)'([^']+)'/g)) {
          if (!tableKeyRe.test(m[1])) violations.push(`${path}: ${m[1]}`)
        }
      }
    }
    expect(violations).toEqual([])
  })

  it('所有由 ComponentLoader 挂载的路由视图 SFC 必须是单根元素（防丢 .art-page-view）', () => {
    const excluded = /(?:^|\/)(?:components|modules|shared|drawer)\//
    const nonRoutedSuffix =
      /(?:Drawer|Dialog|Panel|Card|Fields|Tags|Page|Layout|Nav|Pane|Hud)\.vue$/
    const violations: string[] = []
    for (const dir of ['src/views', 'modules']) {
      for (const path of sources(dir, /\.vue$/)) {
        if (dir === 'modules' && !/^modules\/[^/]+\/views\//.test(path)) continue
        if (excluded.test(path) || nonRoutedSuffix.test(path)) continue
        const { descriptor, errors } = parse(read(path), { filename: path, sourceMap: false })
        if (errors.length) {
          violations.push(`${path}: parse errors`)
          continue
        }
        const children = (descriptor.template?.ast?.children ?? []).filter(
          (node) => node.type !== 3 && !(node.type === 2 && !node.content.trim())
        )
        if (children.length !== 1) {
          violations.push(`${path}: rootNodes=${children.length}`)
        }
      }
    }
    expect(violations).toEqual([])
  })

  it('全仓 src/ 与 modules/ 下不存在超千行巨型 SFC（< 1000 行）', () => {
    const oversized: string[] = []
    for (const dir of ['src', 'modules']) {
      for (const path of sources(dir, /\.vue$/)) {
        const lines = read(path).trimEnd().split('\n').length
        if (lines >= 1000) oversized.push(`${path}: ${lines}`)
      }
    }
    expect(oversized).toEqual([])
  })
})
