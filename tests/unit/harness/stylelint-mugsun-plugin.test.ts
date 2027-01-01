// @vitest-environment node
import { createRequire } from 'node:module'
import { resolve } from 'node:path'
import { describe, expect, it } from 'vitest'
import stylelint from 'stylelint'

// Resolve the syntaxes through their owning config packages under pnpm.
const html = createRequire(import.meta.resolve('stylelint-config-html')).resolve('postcss-html')
const scss = createRequire(import.meta.resolve('stylelint-config-recommended-scss')).resolve(
  'postcss-scss'
)
const hex = 'mugsun/no-hardcoded-hex'
const deep = 'mugsun/no-unscoped-deep'
async function lint(code: string, extension = 'scss') {
  const result = await stylelint.lint({
    code,
    codeFilename: resolve('src/views/biz/v1/index.' + extension),
    customSyntax: extension === 'vue' ? html : scss,
    config: {
      plugins: [resolve('scripts/stylelint-plugin-mugsun/index.mjs')],
      rules: { [hex]: true, [deep]: true }
    }
  })
  const report = result.results[0]
  expect(report.parseErrors).toEqual([])
  expect(report.invalidOptionWarnings).toEqual([])
  expect(report.warnings.every((w) => [hex, deep].includes(w.rule))).toBe(true)
  return report.warnings
}

describe('mugsun/no-hardcoded-hex', () => {
  it.each([
    ['color', '#409eff', 'text-color-primary'],
    ['background', '#fff', 'bg-color'],
    ['border', '1px solid var(--x, #333)', 'border-color'],
    ['fill', '#abcd', 'color-primary'],
    ['box-shadow', '0 0 4px #409eff80', 'color-primary']
  ])('reports %s: %s and recommends a semantic variable', async (prop, value, token) => {
    const messages = await lint(`.v { ${prop}: ${value}; }`)
    expect(messages).toHaveLength(1)
    expect(messages[0]).toMatchObject({ rule: hex, severity: 'error' })
    expect(messages[0].text).toContain(`var(--el-${token})`)
  })
  it.each([
    '.v { color:var(--el-color-primary); }',
    '/* #123456 */ .v { color:var(--v, /* #123456 */ red); }',
    '.v { // #123456\n color:var(--el-color-primary); }',
    '.v { color:var(--v, // #123456\n red); }',
    '.v { fill:url(#grad); stroke:url("#abc"); }',
    '.v { content:"// #409eff"; background:url(https://example.test/v1.svg#abc); }'
  ])('skips tokens, comments, strings and fragments in %s', async (code) => {
    expect(await lint(code)).toEqual([])
  })
  it('resumes at the next line and after quoted text and URLs', async () => {
    const messages = await lint(`.v {
      color: var(--v, // #123456
        #fff);
      background: url(https://example.test/v1.svg#abc) #333;
      --v1: "//" #abcdef;
    }`)
    expect(messages.map((w) => [w.rule, w.line])).toEqual([
      [hex, 3],
      [hex, 4],
      [hex, 5]
    ])
  })
  it('reports both fallbacks in one CSS declaration', async () => {
    expect(
      (await lint('.v { background:linear-gradient(var(--x,#fff),#000); }', 'css')).map(
        (w) => w.rule
      )
    ).toEqual([hex, hex])
  })
})

describe('mugsun/no-unscoped-deep', () => {
  it.each([
    '<style>.v :deep(.x) { color:red; }</style>',
    '<style scoped>@reference "v1"; .v :deep(.x) { color:red; }</style>'
  ])('rejects invalid :deep in %s', async (code) => {
    const messages = await lint(code, 'vue')
    expect(messages).toHaveLength(1)
    expect(messages[0].rule).toBe(deep)
  })
  it('permits a clean scoped SCSS block even with a commented reference', async () => {
    expect(
      await lint(
        '<style lang="scss" scoped>/* @reference "v1"; */ .v { &:deep(.x) {color:red;} }</style>',
        'vue'
      )
    ).toEqual([])
  })
  it('uses the in-memory SFC offsets even for adjacent blocks on the same line', async () => {
    const body = '.v :deep(.x) { color:red; }'
    const code = `<style scoped>${body}</style><style>${body}</style>`
    const messages = await lint(code, 'vue')
    expect(messages).toHaveLength(1)
    expect(messages[0]).toMatchObject({
      rule: deep,
      line: 1,
      column: code.lastIndexOf(':deep') + 1
    })
  })
  it.each(['scss', 'css'])(
    'rejects a standalone %s file without a scoped consumer',
    async (ext) => {
      expect((await lint('.v:deep(.x) { color:red; }', ext)).map((w) => w.rule)).toEqual([deep])
    }
  )
})
