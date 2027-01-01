// @vitest-environment node
import { execFileSync, spawnSync } from 'node:child_process'
import {
  createReadStream,
  existsSync,
  mkdirSync,
  mkdtempSync,
  readFileSync,
  readdirSync,
  rmSync,
  symlinkSync,
  writeFileSync
} from 'node:fs'
import { createRequire } from 'node:module'
import { tmpdir } from 'node:os'
import { dirname, join, resolve } from 'node:path'
import { pathToFileURL } from 'node:url'
import { ESLint } from 'eslint'
import stylelint from 'stylelint'
import { afterAll, beforeAll, describe, expect, it } from 'vitest'

const { scanVueSource } = createRequire(import.meta.url)(
  '../../../scripts/gate/check-wild-buttons-ast.mjs'
) as {
  scanVueSource: (
    file: string,
    code: string
  ) => { inspectedButtons: number; wildButtons: unknown[]; mislabels: unknown[] }
}

const cli = resolve('scripts/gen-module.mjs')
const view = 'src/views/biz/purchase-order/index.vue'
const dialog = 'src/views/biz/purchase-order/modules/purchase-order-dialog.vue'
const api = 'src/api/purchase-order.ts'
const test = 'tests/unit/biz/purchase-order.test.ts'
const locale = (lang: string) => 'src/locales/langs/' + lang + '.json'
const files = [view, dialog, api, test, locale('zh'), locale('en')]
const eslint = new ESLint()
const layouts = ['crud', 'tree-table', 'master-detail', 'cockpit']
const detailFields =
  'code:string:编码:Code,units:number:数量:Units,status:status:状态:Status,day:date:日期:Date,remark:text:备注:Remark'
const iconNames = new Set<string>()
let root: string

function args(out: string, ...options: string[]) {
  return [
    cli,
    '--',
    '--name',
    'purchase_order',
    '--domain',
    'biz',
    '--title',
    '采购订单',
    '--en',
    'Purchase Order',
    '--out',
    out,
    ...options
  ]
}
function generate(out: string, ...options: string[]) {
  return execFileSync(process.execPath, args(out, ...options), { encoding: 'utf8' })
}
function read(out: string, file: string) {
  return readFileSync(join(out, file), 'utf8')
}

// Stream just the icon names and aliases. Retain only a partial token across chunks.
async function loadIcons() {
  let prefix = ''
  let tail = ''
  for await (const chunk of createReadStream(resolve('src/assets/icons/offline-icons.json'), {
    encoding: 'utf8',
    highWaterMark: 4096
  })) {
    const part = tail + chunk
    const names =
      /"prefix"\s*:\s*"([\w-]+)"|"([\w-]+)"\s*:\s*\{\s*"(?:body|parent|height|width|left|top|rotate|hFlip|vFlip)"/g
    for (const match of part.matchAll(names)) {
      if (match.index + match[0].length <= tail.length) continue
      if (match[1]) prefix = match[1]
      else iconNames.add(prefix + ':' + match[2])
    }
    tail = part.slice(-160)
  }
}

function keys(value: unknown, prefix = ''): string[] {
  if (typeof value === 'string') return [prefix]
  if (!value || typeof value !== 'object' || Array.isArray(value))
    throw new Error('Invalid locale node ' + prefix)
  return Object.entries(value)
    .flatMap(([k, v]) => keys(v, prefix + '.' + k))
    .sort()
}

beforeAll(async () => {
  root = mkdtempSync(join(process.cwd(), '.harness-v3-'))
  await loadIcons()
  expect(iconNames.has('ri:add-line')).toBe(true)
  // Give lintText the generated files' actual project paths so overrides apply
  // without creating real routes or modifying the repository's translations.
  const config = await eslint.calculateConfigForFile(view)
  for (const rule of [
    'single-root-route-view',
    'dialog-explicit-close-policy',
    'dangerous-action-permission',
    'valid-persist-key',
    'no-eager-module-i18n',
    'no-hardcoded-hex-in-script'
  ]) {
    expect(config?.rules?.['mugsun/' + rule]?.[0]).toBe(2)
  }
  const styles = await stylelint.resolveConfig(view)
  expect(styles?.rules?.['mugsun/no-hardcoded-hex']).toEqual([true])
  expect(styles?.rules?.['mugsun/no-unscoped-deep']).toEqual([true])
}, 30000)

afterAll(() => {
  if (root) rmSync(root, { recursive: true, force: true })
})

describe('gen:module', () => {
  it('previews all targets and normalized names with no writes, defaulting to crud', () => {
    const out = join(root, 'preview')
    const output = generate(out, '--dry-run')
    expect(output).toContain('[dry-run] crud /biz/purchase-order')
    expect(output).toContain('PurchaseOrder')
    expect(output).toContain('biz_purchase_order_table')
    expect(output).toContain('pages.biz.purchaseOrder.fields.code')
    for (const file of files) expect(output).toContain(file)
    expect(existsSync(out)).toBe(false)
  })

  it.each([
    ['--layout', 'invalid'],
    ['--layout', ''],
    ['--fields', 'code:bad:编码:Code'],
    ['--fields', 'code:text:编码:Code,code:text:编码:Code']
  ])('rejects invalid %s %s before writing', (option, value) => {
    const out = join(root, 'invalid')
    const result = spawnSync(process.execPath, args(out, option, value), { encoding: 'utf8' })
    expect(result.status).toBe(1)
    expect(result.stderr.trim()).not.toBe('')
    expect(existsSync(out)).toBe(false)
  })

  it('refuses to replace an edited module and preflights locale conflicts', () => {
    const out = join(root, 'conflict')
    mkdirSync(join(out, 'src/locales/langs'), { recursive: true })
    const existing = JSON.stringify({ pages: { biz: { purchaseOrder: { title: 'v1' } } } })
    writeFileSync(join(out, locale('en')), existing)
    expect(spawnSync(process.execPath, args(out)).status).toBe(1)
    expect(read(out, locale('en'))).toBe(existing)
    expect(existsSync(join(out, api))).toBe(false)
    expect(existsSync(join(out, locale('zh')))).toBe(false)
    rmSync(join(out, locale('en')))
    generate(out)
    writeFileSync(join(out, api), '// v1')
    expect(spawnSync(process.execPath, args(out)).status).toBe(1)
    expect(read(out, api)).toBe('// v1')
  }, 30000)

  it('allows the real system temp directory even when the output tree does not exist', () => {
    const base = mkdtempSync(
      join(process.platform === 'darwin' ? '/tmp' : tmpdir(), 'module-test-')
    )
    try {
      const out = join(base, 'new/v1')
      generate(out)
      for (const file of files) expect(existsSync(join(out, file))).toBe(true)
    } finally {
      rmSync(base, { recursive: true, force: true })
    }
  })

  it('rejects user-created aliases and parent traversal in the selected output directory', () => {
    const base = join(root, 'alias')
    const actual = join(base, 'private/tmp')
    mkdirSync(actual, { recursive: true })
    symlinkSync(actual, join(base, 'tmp'), 'dir')
    for (const path of [join(base, 'tmp'), join(base, 'tmp/new/v1'), base + '/tmp/../v1']) {
      const run = spawnSync(process.execPath, args(path), { encoding: 'utf8' })
      expect(run.status).toBe(1)
      expect(run.stderr).toMatch(/Unsafe --out/)
      expect(run.stderr).not.toContain(base)
    }
    expect(readdirSync(actual)).toEqual([])
    expect(existsSync(join(base, 'v1'))).toBe(false)
  })

  it.each([
    'src',
    'src/api',
    'src/views/biz/purchase-order/modules',
    'src/locales/langs',
    'tests/unit/biz',
    api,
    view,
    dialog,
    test,
    locale('zh'),
    locale('en')
  ])('rejects a symlink at %s before writing anything', (rel) => {
    const base = mkdtempSync(join(root, 'link-'))
    const out = join(base, 'out')
    const link = join(out, rel)
    const target = join(base, 'v1')
    const isFile = files.includes(rel)
    mkdirSync(dirname(link), { recursive: true })
    if (isFile) writeFileSync(target, '{}')
    else mkdirSync(target)
    symlinkSync(target, link, isFile ? 'file' : 'dir')
    const before = readdirSync(out, { recursive: true })
    const result = spawnSync(process.execPath, args(out), { encoding: 'utf8' })
    expect(result.status).toBe(1)
    expect(result.stderr).toMatch(/symlink/i)
    expect(readdirSync(out, { recursive: true })).toEqual(before)
    if (isFile) expect(readFileSync(target, 'utf8')).toBe('{}')
    else expect(readdirSync(target)).toEqual([])
  })

  // Inject I/O failures in a child process only. The production CLI has no test flags.
  it.each([true, false])(
    'rolls back the last locale failure with preexisting zh=%s',
    (existingZh) => {
      const base = mkdtempSync(join(root, 'rollback-'))
      const out = join(base, 'out')
      const langs = join(out, 'src/locales/langs')
      mkdirSync(langs, { recursive: true })
      const zh = '{\r\n "v": "v1"\r\n}\r\n'
      const en = '{"v":"v1"}'
      if (existingZh) writeFileSync(join(out, locale('zh')), zh)
      writeFileSync(join(out, locale('en')), en)
      const hook = join(base, 'fail.mjs')
      writeFileSync(
        hook,
        `import fs from 'node:fs'
      import {syncBuiltinESMExports} from 'node:module'
      import {join,dirname} from 'node:path'
      const rename=fs.renameSync
      fs.renameSync=(from,to)=>{
        if(to.endsWith('en.json')&&fs.readFileSync(join(dirname(to),'zh.json'),'utf8').includes('purchaseOrder')){
          throw new Error('v1 rename failed')
        }
        rename(from,to)
      }
      syncBuiltinESMExports()`
      )
      const result = spawnSync(
        process.execPath,
        ['--import', pathToFileURL(hook).href, ...args(out)],
        { encoding: 'utf8' }
      )
      expect(result.status).toBe(1)
      expect(result.stderr.trim()).toBe('v1 rename failed')
      expect(read(out, locale('en'))).toBe(en)
      if (existingZh) expect(read(out, locale('zh'))).toBe(zh)
      expect(readdirSync(langs).sort()).toEqual(existingZh ? ['en.json', 'zh.json'] : ['en.json'])
      expect(readdirSync(out)).toEqual(['src'])
      expect(readdirSync(join(out, 'src'))).toEqual(['locales'])
    }
  )

  it('unwinds earlier source files when a later directory creation fails', () => {
    const base = mkdtempSync(join(root, 'mkdir-'))
    const hook = join(base, 'fail.mjs')
    writeFileSync(
      hook,
      `import fs from 'node:fs'
      import {syncBuiltinESMExports} from 'node:module'
      import {basename} from 'node:path'
      const mkdir=fs.mkdirSync
      fs.mkdirSync=(dir,...args)=>{
        if(basename(dir)==='modules')throw new Error('v1 mkdir failed')
        return mkdir(dir,...args)
      }
      syncBuiltinESMExports()`
    )
    const result = spawnSync(
      process.execPath,
      ['--import', pathToFileURL(hook).href, ...args(join(base, 'out'))],
      { encoding: 'utf8' }
    )
    expect(result.status).toBe(1)
    expect(result.stderr.trim()).toBe('v1 mkdir failed')
    expect(readdirSync(base)).toEqual(['fail.mjs'])
  })

  it('removes a partially written source and newly created output ancestors', () => {
    const base = mkdtempSync(join(root, 'partial-'))
    const hook = join(base, 'fail.mjs')
    writeFileSync(
      hook,
      `import fs from 'node:fs'
      import {syncBuiltinESMExports} from 'node:module'
      const write=fs.writeFileSync
      fs.writeFileSync=(file,...args)=>{
        if(typeof file==='number'){
          write(file,'v1')
          throw new Error('v1 partial write')
        }
        return write(file,...args)
      }
      syncBuiltinESMExports()`
    )
    const result = spawnSync(
      process.execPath,
      ['--import', pathToFileURL(hook).href, ...args(join(base, 'out/v1'))],
      { encoding: 'utf8' }
    )
    expect(result.status).toBe(1)
    expect(result.stderr.trim()).toBe('v1 partial write')
    expect(readdirSync(base)).toEqual(['fail.mjs'])
  })

  it.each([
    ['extra:string:附加:Extra,status:status:状态:Status', 'unexpectedField'],
    [
      'extra:string:附加:Extra,unexpectedField:string:字段:Field,unexpectedField1:string:字段一:Field 1',
      'unexpectedField2'
    ]
  ])('keeps generated probe keys distinct from %s', async (fields, probe) => {
    const out = join(root, probe)
    generate(out, '--fields', fields)
    const code = read(out, test)
    expect(code).toContain(`not.toHaveProperty('${probe}')`)
    expect(code).toContain("extra: 'v1'")
    expect(code).not.toContain("not.toHaveProperty('extra')")
    const [result] = await eslint.lintText(code, { filePath: test })
    expect(result.messages).toEqual([])
  })
  it('checks all generated pages, dialogs and APIs with the project vue-tsc settings', () => {
    const out = join(root, 'types')
    for (const layout of layouts) {
      generate(
        out,
        '--name',
        'sample-' + layout,
        '--layout',
        layout,
        ...(layout === 'master-detail' ? ['--fields', detailFields] : [])
      )
    }
    const config = resolve('tsconfig.json')
    const {
      compilerOptions: { paths }
    } = JSON.parse(readFileSync(config, 'utf8'))
    // Only generated modules shadow project imports. Keep the real composables,
    // global declarations, Element Plus types and Pinia persistence augmentation.
    const project = join(out, 'tsconfig.json')
    writeFileSync(join(out, 'src/persist.d.ts'), "import 'pinia-plugin-persistedstate'\n")
    writeFileSync(
      project,
      JSON.stringify({
        extends: config,
        compilerOptions: { paths: { ...paths, '@/*': [join(out, 'src/*'), ...paths['@/*']] } },
        include: [resolve('src/**/*.d.ts'), 'src/**/*.ts', 'src/**/*.vue', 'tests/**/*.ts']
      })
    )
    const compiler = createRequire(import.meta.url).resolve('vue-tsc/bin/vue-tsc.js')
    const result = spawnSync(process.execPath, [compiler, '--noEmit', '--project', project], {
      encoding: 'utf8',
      timeout: 90000
    })
    expect(result.error).toBeUndefined()
    expect(result.status, (result.stdout || result.stderr).slice(0, 1500)).toBe(0)
  }, 120000)

  it.each(layouts)(
    'generates a gate-passing %s module',
    async (layout) => {
      const out = join(root, layout)
      const custom = layout === 'master-detail'
      if (custom) {
        mkdirSync(join(out, 'src/locales/langs'), { recursive: true })
        for (const lang of ['zh', 'en']) {
          writeFileSync(
            join(out, locale(lang)),
            JSON.stringify({ common: { v: 'v1' }, pages: { biz: { v1: { title: 'v1' } } } })
          )
        }
      }
      const options = ['--layout', layout]
      if (custom) options.push('--fields', detailFields)
      generate(out, ...options)
      const created = readdirSync(out, {
        recursive: true,
        encoding: 'utf8',
        withFileTypes: true
      }).filter((f) => f.isFile())
      expect(created).toHaveLength(files.length)
      for (const file of files) expect(existsSync(join(out, file)), file).toBe(true)

      const page = read(out, view)
      const form = read(out, dialog)
      expect(page).toContain("persistKey: 'biz_purchase_order_table'")
      expect(page).toContain('useCrud(')
      expect(page).toContain('<PurchaseOrderDialog')
      expect(page).toContain('<ArtSearchBar')
      expect(page).toContain('<header class="page-heading">')
      expect(page).toContain('role="status"')
      expect(page).toContain(layout === 'cockpit' ? 'n(pagination.current)' : 'n(pagination.total)')
      for (const token of [
        '--art-section-gap',
        '--art-radius-md',
        '--art-card-border',
        '--default-box-color'
      ]) {
        expect(page).toContain('var(' + token + ')')
      }
      expect(page).toContain('@media (width <= 480px)')
      expect(page).toContain('#empty-actions')
      expect(page).toContain('!error && !searched')
      expect(page).toContain('@retry="refreshData"')
      expect(page).toContain('@reset-filters="resetSearch"')
      expect(page).toContain('<ArtTableHeader')
      expect(page).toMatch(/<ArtTable\s/)
      expect(page.includes('<ElTree')).toBe(layout === 'tree-table')
      expect(page.includes('<ElDrawer')).toBe(custom)
      expect(page.includes('class="metrics"')).toBe(layout === 'cockpit')
      if (layout === 'tree-table') {
        expect(page).toContain('aria-pressed')
        expect(page).toContain('@click="loadCategories"')
        expect(page).toContain('filter-node-method')
        expect(page).toContain('categoryId: categoryId.value')
      }
      if (custom) {
        expect(page).toContain('@click="loadDetail"')
        expect(page).toContain('detail.items?.length ?? 0')
        expect(page).toContain('<ElDescriptions')
        expect(page).toContain('<ElTableColumn')
        expect(form).toContain('<ElInputNumber')
        expect(form).toContain('<ElDatePicker')
      }
      if (layout === 'cockpit') {
        expect(page).toContain('repeat(2, minmax(0, 1fr))')
        expect(page).toContain('<ElSkeleton')
        expect(page.match(/pages\.biz\.purchaseOrder\.metrics\./g)).toHaveLength(4)
      }
      expect(form).toContain(':close-on-click-modal="false"')
      expect(form).toContain('data-gate-action="submit"')
      expect(form).toContain('data-gate-ignore="shell"')
      expect(form).toContain('requestClose')
      expect(read(out, api)).toContain('/api/biz/purchase-order/page')
      expect(read(out, test)).toContain('fetchSavePurchaseOrder')

      for (const file of [api, view, dialog, test]) {
        const code = read(out, file)
        expect(code).not.toMatch(/\bany\b/)
        const [result] = await eslint.lintText(code, { filePath: file })
        expect(result.messages, file).toEqual([])
        if (!file.endsWith('.vue')) continue
        expect(code).not.toMatch(/#[\da-f]{3,8}\b/i)
        expect(code).toContain('<style lang="scss" scoped>')
        const styles = await stylelint.lint({
          code,
          codeFilename: resolve(file),
          configFile: resolve('.stylelintrc.cjs')
        })
        expect(styles.results[0].warnings, file).toEqual([])
        expect(styles.errored).toBe(false)
        const scan = scanVueSource(file, code)
        expect(scan.inspectedButtons).toBeGreaterThanOrEqual(file === view ? 3 : 2)
        expect(scan.wildButtons, file).toEqual([])
        expect(scan.mislabels, file).toEqual([])
        const icons = Array.from(code.matchAll(/<ArtSvgIcon\b[^>]*?\s(:?icon)="([^"]+)"/g))
        expect(icons.length).toBeGreaterThan(0)
        expect(icons).toHaveLength(code.match(/<ArtSvgIcon\b/g)?.length ?? 0)
        for (const [, binding, icon] of icons) {
          if (binding === 'icon') {
            expect(iconNames.has(icon), icon).toBe(true)
          } else {
            expect(layout).toBe('cockpit')
            expect(icon).toBe('item.icon')
            const metrics = Array.from(code.matchAll(/\bicon:\s*['"]([^'"]+)['"]/g), (m) => m[1])
            expect(metrics).toHaveLength(4)
            for (const name of metrics) expect(iconNames.has(name), name).toBe(true)
          }
        }
      }

      const zh = JSON.parse(read(out, locale('zh')))
      const en = JSON.parse(read(out, locale('en')))
      expect(keys(zh)).toEqual(keys(en))
      expect(JSON.stringify(en)).not.toMatch(/[\p{Script=Han}\u3000-\u303f\uff00-\uffef]/u)
      expect(zh.pages.biz.purchaseOrder.title).toBe('采购订单')
      expect(en.pages.biz.purchaseOrder.title).toBe('Purchase Order')
      for (const tree of [zh, en]) {
        for (const [, key] of page.matchAll(/'pages\.biz\.purchaseOrder\.([\w.]+)'/g)) {
          expect(tree.pages.biz.purchaseOrder).toHaveProperty(key)
        }
        expect(Object.keys(tree.pages.biz.purchaseOrder.fields)).toEqual(
          custom
            ? ['code', 'units', 'status', 'day', 'remark']
            : ['code', 'name', 'status', 'remark']
        )
        if (custom) {
          expect(tree.common.v).toBe('v1')
          expect(tree.pages.biz.v1.title).toBe('v1')
        }
      }
    },
    30000
  )
})
