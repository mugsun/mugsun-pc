// @vitest-environment node
import { ESLint } from 'eslint'
import { describe, expect, it } from 'vitest'

// Exercise the repository flat config, including vue-eslint-parser and the TS parser.
// These short inline fixtures intentionally omit project formatting.
const eslint = new ESLint({ overrideConfig: { rules: { 'prettier/prettier': 'off' } } })
const view = 'src/views/biz/v1/index.vue'
const script = 'src/views/biz/v1/v1.ts'
const wrap = (body: string) => `<template>${body}</template>`

async function check(code: string, rule: string, count: number, filePath = view) {
  const [result] = await eslint.lintText(code, { filePath })
  expect(result.fatalErrorCount, JSON.stringify(result.messages)).toBe(0)
  expect(result.messages.filter((m) => m.ruleId === null)).toEqual([])
  expect(
    result.messages.filter((m) => m.ruleId?.startsWith('mugsun/')).map((m) => m.ruleId)
  ).toEqual(Array(count).fill('mugsun/' + rule))
}

describe('mugsun/single-root-route-view', () => {
  const rule = 'single-root-route-view'
  it('ignores whitespace, comments and teleports', async () => {
    await check(wrap(' \n<!-- v1 --><main/><Teleport to="body"><span/></Teleport>'), rule, 0)
  })
  it.each([view, 'modules/v1/views/v1/index.vue'])('checks routes under %s', async (path) => {
    await check(wrap('<main/><aside/>'), rule, 1, path)
    await check(wrap('<template><main/></template>'), rule, 1, path)
    await check(wrap('<!-- v1 -->'), rule, 1, path)
  })
  it.each([
    'src/views/biz/v1/modules/v1-dialog.vue',
    'modules/v1/views/v1/components/v1.vue',
    'src/views/biz/v1/v1-drawer.vue'
  ])('skips non-route %s', async (path) => {
    await check(wrap('<main/><aside/>'), rule, 0, path)
  })
})

describe('mugsun/dialog-explicit-close-policy', () => {
  const rule = 'dialog-explicit-close-policy'
  it.each([':close-on-click-modal', ':closeOnClickModal', 'v-bind:close-on-click-modal'])(
    'accepts %s bound to false',
    async (attr) => {
      await check(wrap(`<ElDialog ${attr}="false" />`), rule, 0)
    }
  )
  it('only allows the global search panel to opt in to backdrop dismissal', async () => {
    const code = wrap('<ElDialog :close-on-click-modal="true" />')
    await check(code, rule, 0, 'src/components/core/layouts/art-global-search/index.vue')
    await check(code, rule, 1, 'src/components/v1/index.vue')
  })
  it.each([
    '<ElDialog title="v1" />',
    '<el-dialog title="v1" :close-on-click-modal="true"></el-dialog>'
  ])('fixes %s and re-lints the output', async (input) => {
    const code = wrap(input)
    await check(code, rule, 1)
    const fixer = new ESLint({ fix: true })
    const [fixed] = await fixer.lintText(code, { filePath: view })
    expect(fixed.errorCount).toBe(0)
    expect(fixed.output).toContain('title="v1"')
    expect(fixed.output?.match(/:close-on-click-modal="false"/g)).toHaveLength(1)
    expect(fixed.output).not.toContain('="true"')
    const [verified] = await new ESLint().lintText(fixed.output!, { filePath: view })
    expect(verified.messages).toEqual([])
    const [again] = await fixer.lintText(fixed.output!, { filePath: view })
    expect(again.output).toBeUndefined()
  })
  it.each([
    '<ElDialog v-bind="options" />',
    '<ElDialog :close-on-click-modal="false" v-bind="options" />',
    '<ElDialog :closeOnClickModal="true" v-bind="options" />',
    '<ElDialog close-on-click-modal="false" v-bind="options" />',
    '<ElDialog v-bind.prop="first" :close-on-click-modal="false" v-bind="options" />'
  ])('puts the final policy after spreads in %s in one edit', async (input) => {
    const code = wrap(input)
    const [before] = await eslint.lintText(code, { filePath: view })
    const messages = before.messages.filter((m) => m.ruleId === 'mugsun/' + rule)
    expect(messages).toHaveLength(1)
    const fix = messages[0].fix!
    const output = code.slice(0, fix.range[0]) + fix.text + code.slice(fix.range[1])
    const prefix = input.includes('v-bind.prop="first"') ? ' v-bind.prop="first"' : ''
    expect(output).toBe(
      wrap(`<ElDialog${prefix} v-bind="options" :close-on-click-modal="false" />`)
    )
    const fixer = new ESLint({
      fix: true,
      overrideConfig: { rules: { 'prettier/prettier': 'off' } }
    })
    const [fixed] = await fixer.lintText(code, { filePath: view })
    expect(fixed.output).toBe(output)
    expect(fixed.messages).toEqual([])
    const [again] = await fixer.lintText(output, { filePath: view })
    expect(again.messages).toEqual([])
    expect(again.output).toBeUndefined()
  })
  it('accepts a final policy and checks spread order even for the search panel', async () => {
    await check(wrap('<ElDialog v-bind="options" :close-on-click-modal="false" />'), rule, 0)
    const file = 'src/components/core/layouts/art-global-search/index.vue'
    await check(wrap('<ElDialog :close-on-click-modal="true" v-bind="options" />'), rule, 1, file)
    await check(wrap('<ElDialog v-bind="options" :close-on-click-modal="true" />'), rule, 0, file)
  })
  it('relocates the global search opt-in without changing its value', async () => {
    const filePath = 'src/components/core/layouts/art-global-search/index.vue'
    const input = wrap('<ElDialog :close-on-click-modal="true" v-bind="options" />')
    const expected = wrap('<ElDialog v-bind="options" :close-on-click-modal="true" />')
    await check(input, rule, 1, filePath)
    const fixer = new ESLint({
      fix: true,
      overrideConfig: { rules: { 'prettier/prettier': 'off' } }
    })
    const [fixed] = await fixer.lintText(input, { filePath })
    expect(fixed.output).toBe(expected)
    expect(fixed.messages).toEqual([])
    const [again] = await fixer.lintText(expected, { filePath })
    expect(again.output).toBeUndefined()
    expect(again.messages).toEqual([])
  })
  it('keeps valid camelCase binding syntax when moving it after a spread', async () => {
    const fixer = new ESLint({
      fix: true,
      overrideConfig: { rules: { 'prettier/prettier': 'off' } }
    })
    const [fixed] = await fixer.lintText(
      wrap('<ElDialog :closeOnClickModal="false" v-bind="options" />'),
      { filePath: view }
    )
    expect(fixed.output).toBe(wrap('<ElDialog v-bind="options" :closeOnClickModal="false" />'))
    expect(fixed.messages).toEqual([])
  })
  it('reports a dynamic policy before a spread without discarding the expression', async () => {
    const input = wrap('<ElDialog :close-on-click-modal="canClose" v-bind="options" />')
    await check(input, rule, 1)
    const fixer = new ESLint({
      fix: true,
      overrideConfig: { rules: { 'prettier/prettier': 'off' } }
    })
    const [result] = await fixer.lintText(input, { filePath: view })
    expect(result.output).toBeUndefined()
    expect(result.messages).toHaveLength(1)
    expect(result.messages[0].ruleId).toBe('mugsun/' + rule)
    expect(result.messages[0].fix).toBeUndefined()
  })
  it('rejects a static false string and a runtime policy', async () => {
    await check(
      wrap(
        '<div><ElDialog close-on-click-modal="false"/><ElDialog :closeOnClickModal="flag"/></div>'
      ),
      rule,
      2
    )
  })
})

describe('mugsun/dangerous-action-permission', () => {
  const rule = 'dangerous-action-permission'
  it.each([
    `v-perm="'v1'" data-gate-action="delete"`,
    `v-if="ok && hasPerm('v1')" @click="handleDelete(row)"`,
    `v-show="hasPerm('v1')" @click="removeRow(row)"`,
    'data-gate-ignore="shell" @click="closeDialog"',
    'data-gate-action="query" @click="resetSearch"',
    'data-gate-action="delete" @click="draft.rows.splice(i, 1)"',
    '@click="removeVisible = false"'
  ])('accepts %s', async (attrs) => {
    await check(wrap(`<ElButton ${attrs} />`), rule, 0)
  })
  it.each([
    'data-gate-action="delete"',
    '@click="handleDelete(row)"',
    '@click.stop="() => api.revokeAccess(row)"',
    'v-if="ok" @click="resetPassword"',
    `v-if="'hasPerm()'" @click="clearCache"`,
    `v-auth="'v1'" @click="unbindUser"`
  ])('requires a guard on the button itself for %s', async (attrs) => {
    await check(wrap(`<div v-perm="'v1'"><el-button ${attrs}/></div>`), rule, 1)
  })
  it.each([
    'v-perm',
    'v-perm=""',
    'v-perm="   "',
    `v-perm="''"`,
    `v-perm="'   '"`,
    'v-perm="[]"',
    'v-perm="null"',
    'v-perm="undefined"',
    'v-perm="false"',
    `v-if="!hasPerm('v1')"`,
    `v-if="visible || hasPerm('v1')"`,
    `v-show="hasPerm('v1') ?? visible"`,
    `v-show="hasPerm('v1') ? true : visible"`,
    `v-if="visible ? hasPerm('v1') : true"`,
    `v-if="fn(hasPerm('v1'))"`,
    `v-if="hasPerm('')"`,
    `v-show="hasPerm('  ')"`,
    'v-if="hasPerm()"'
  ])('rejects empty or nonessential permission %s', async (attr) => {
    await check(wrap(`<ElButton ${attr} data-gate-action="delete" />`), rule, 1)
  })
  it.each([
    `v-perm="['v1']"`,
    `v-if="visible && hasPerm('v1')"`,
    `v-if="hasPerm('a') || hasPerm('b')"`,
    `v-show="hasPerm('a') ?? hasPerm('b')"`,
    `v-if="visible ? hasPerm('a') : hasPerm('b')"`,
    `v-show="hasPerm('v1') ? visible : false"`,
    `v-if="hasPerm('v1') ? visible : 0"`,
    `v-if="(hasPerm('v1')! as boolean) satisfies boolean"`,
    `v-if="hasPerm?.('v1')"`
  ])('requires positive permission along every visible path for %s', async (attr) => {
    await check(
      wrap(`<ElButton ${attr} data-gate-action="delete" />`) + '<script setup lang="ts"></script>',
      rule,
      0
    )
  })
  it.each([
    'data-gate-action="delete" @click="handleDelete(row)"',
    '@click="handleDelete(row)"',
    'data-gate-action="delete"',
    '@click="clear"',
    '@click="clearInput"',
    '@click="disableUser(row)"',
    '@click="resetAccess"'
  ])('does not treat shell as authorization for %s', async (attrs) => {
    await check(wrap(`<ElButton data-gate-ignore="shell" ${attrs} />`), rule, 1)
  })
  it('limits the local clearInput exception to the verified control', async () => {
    const path = 'src/views/system/crypto/index.vue'
    await check(wrap('<ElButton data-gate-ignore="shell" @click="clearInput" />'), rule, 0, path)
    await check(wrap('<ElButton data-gate-ignore="shell" @click="clearAccount" />'), rule, 1, path)
  })
  it.each([
    '{}',
    "'' + ''",
    "false || ''",
    "perm || ''",
    "cond ? 'sys:a:del' : ''",
    'NaN',
    "[, 'sys:a:del']",
    "['v1', '']",
    '[...[]]',
    "perm ?? ''",
    "'v1' - 'v1'",
    '() => permission',
    'function () { return permission }',
    '(permission, permission)',
    "`${''}`"
  ])('rejects unsupported or possibly empty v-perm expression %s', async (expr) => {
    const code = wrap(`<ElButton v-perm="${expr}" data-gate-action="delete" />`)
    await check(code, rule, 1)
  })
  it.each([
    "permPrefix + ':remove'",
    'permission',
    'props.perm',
    'permOf(row)',
    "customPerm || 'sys:x:del'",
    "customPerm ?? 'sys:x:del'",
    "visible && 'v1'",
    "cond ? 'v1' : 'v2'",
    "['v1', ...perms]",
    '`${permission}`',
    '`v1:${row.id}`'
  ])('accepts a supported v-perm expression %s', async (expr) => {
    await check(wrap(`<ElButton v-perm="${expr}" data-gate-action="delete" />`), rule, 0)
  })
  it.each([
    'undefined',
    'NaN',
    'void 0',
    '!true',
    '!!false',
    'false',
    '0',
    '0n',
    'null',
    "''",
    '``',
    '-0',
    '+0',
    "+''",
    '+false',
    '+null',
    '!{}',
    '![]',
    '!function () {}',
    '!(() => true)',
    '!`v1`',
    '(ready && false)',
    '(false && ready)',
    '(null || undefined)',
    '(null ?? 0)',
    '(ready ? false : void 0)'
  ])('rejects a statically falsy permission guard %s', async (left) => {
    await check(wrap(`<ElButton v-perm="${left} && 'v1'" data-gate-action="delete" />`), rule, 1)
  })
  it('accepts a runtime permission guard', async () => {
    await check(wrap(`<ElButton v-perm="ready && 'v1'" data-gate-action="delete" />`), rule, 0)
  })
  it.each([
    ['void 0', 0],
    ['!!false', 0],
    ['(ready ? 0 : null)', 0],
    ['!ready', 1],
    ['(false || ready)', 1],
    ['(null ?? ready)', 1],
    ['(ready ? 0 : 1)', 1]
  ] as const)(
    'checks the alternate branch of a permission conditional with %s',
    async (alternate, count) => {
      await check(
        wrap(`<ElButton v-if="hasPerm('v1') ? ready : ${alternate}" data-gate-action="delete" />`),
        rule,
        count
      )
    }
  )
  it('does not exempt another removal in a legacy AI view', async () => {
    const button = '<ElButton data-gate-action="delete" @click="remove(row)" />'
    await check(
      wrap('<main>' + button + button + '</main>'),
      rule,
      1,
      'modules/ai/views/model/index.vue'
    )
  })
})

describe('mugsun/valid-persist-key', () => {
  const rule = 'valid-persist-key'
  it('checks literals, static template literals and length in JS and TS', async () => {
    await check(
      "export const v = {persistKey:'biz_purchase_order_table', tableKey:key}",
      rule,
      0,
      script
    )
    await check(
      "export const v = {persistKey:'sys:user:table', 'tableKey':`sys:v1`}",
      rule,
      2,
      'src/api/v1.js'
    )
    await check(
      `export const v = {persistKey:'${'a'.repeat(128)}',tableKey:'${'a'.repeat(129)}'}`,
      rule,
      1,
      script
    )
  })
  it('checks static and bound kebab-case and camelCase attributes', async () => {
    await check(wrap(`<ArtTable :persist-key="'sys:user:table'" table-key="v:1"/>`), rule, 2)
    await check(wrap(`<ArtTable :tableKey="'0v'" persistKey="v 1"/>`), rule, 2)
    await check(
      wrap('<ArtTable :persist-key="key" table-key="biz_purchase_order_table"/>'),
      rule,
      0
    )
  })
})

describe('mugsun/no-eager-module-i18n', () => {
  const rule = 'no-eager-module-i18n'
  it('distinguishes lazy functions, getters and methods from module calls', async () => {
    await check(
      "export const v={get title(){return $t('v1')},label(){return t('v1')}}; export const f=()=>t('v1');function g(){return $t('v1')}",
      rule,
      0,
      script
    )
    await check("const X=$t('v1');export const v={name:t('v1')}", rule, 2, script)
  })
  it('uses script ranges for mixed Vue scripts', async () => {
    await check(
      `<script lang="ts">export const v=t('v1')</script>
      <script setup lang="ts">const label=$t('v1')</script>`,
      rule,
      1
    )
    await check(`<script setup lang="ts">const label=t('v1')</script>`, rule, 0)
  })
  it.each([
    ["$t('v1')", 1],
    ["t('v1')", 1],
    ["()=>t('v1')", 0],
    ["function(){return $t('v1')}", 0]
  ] as const)('checks defaults using %s', async (value, count) => {
    await check(
      `<script setup lang="ts">withDefaults(defineProps<{title?:string}>(),{title:${value}})</script>`,
      rule,
      count
    )
  })
})

describe('mugsun/no-hardcoded-hex-in-script', () => {
  const rule = 'no-hardcoded-hex-in-script'
  it('ignores comments, URLs, selectors, fragments and non-colors', async () => {
    await check(
      `// #409eff
      /* #123456 */
      document.querySelector("#abc")
      export const v = {href:'#abc',hash:'#abc',to:'#abc',values:['https://example.test/#abc','url(#abc)','var(--el-color-primary)','#12345','#abc-1']}`,
      rule,
      0,
      script
    )
  })
  it.each(['#409eff', '#fff', '#abcd', '#409eff80'])('detects %s', async (color) => {
    await check(`export const fill='${color}'`, rule, 1, script)
  })
  it('checks template quasis inside script setup', async () => {
    await check('<script setup lang="ts">const color=`${width}px solid #112233`</script>', rule, 1)
  })
})
