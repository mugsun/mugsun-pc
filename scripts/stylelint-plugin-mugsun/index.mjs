import { readFileSync, readdirSync, existsSync } from 'node:fs'
import path from 'node:path'
import { parse } from '@vue/compiler-sfc'
import stylelint from 'stylelint'

const { createPlugin, utils } = stylelint

function plugin(name, check) {
  const ruleName = 'mugsun/' + name
  const rule = (enabled) => (root, result) => {
    if (!utils.validateOptions(result, ruleName, { actual: enabled, possible: [true] })) return
    const warn = (node, message, index, length) =>
      utils.report({ ruleName, result, node, message, index, endIndex: index + length })
    check(root, warn)
  }
  rule.ruleName = ruleName
  return createPlugin(ruleName, rule)
}

function tokenFor(prop) {
  if (/^(?:border|outline|column-rule)/i.test(prop)) return '--el-border-color'
  if (/^background/i.test(prop)) return '--el-bg-color'
  if (/^color$/i.test(prop)) return '--el-text-color-primary'
  return '--el-color-primary'
}

// Consume comments, URLs and quoted strings as complete tokens. Keep indices in
// the original declaration, even when PostCSS normalizes embedded comments.
const hex = plugin('no-hardcoded-hex', (root, warn) => {
  root.walkDecls((decl) => {
    const value = decl.raws.value?.raw ?? decl.value
    if (!value.includes('#')) return
    const tokens =
      /\/\*[\s\S]*?\*\/|\burl\(\s*(?:"(?:\\.|[^"\\])*"|'(?:\\.|[^'\\])*'|\\.|[^)"'\\])*\)|"(?:\\.|[^"\\])*"|'(?:\\.|[^'\\])*'|\/\/[^\n]*|(?<![\w.-])(#[\da-f]{3,4}|#[\da-f]{6}|#[\da-f]{8})(?![\w-])/gi
    for (const match of value.matchAll(tokens)) {
      if (!match[1]) continue
      const index = decl.prop.length + (decl.raws.between ?? ':').length + match.index
      warn(
        decl,
        '请用 var(' +
          tokenFor(decl.prop) +
          ') 等语义变量替换 ' +
          match[1] +
          '，包括 var() 的回退色。',
        index,
        match[1].length
      )
    }
  })
})

function styleBlock(root) {
  const { input, start } = root.source
  // postcss-html stores the original document, including unsaved editor text.
  // An offset disambiguates adjacent style tags that share a line.
  const source = input.document ?? input.css
  if (!/<style[\s>]/i.test(source)) return
  const { styles } = parse(source, { sourceMap: false }).descriptor
  return styles.find(({ loc }) =>
    typeof start.offset === 'number'
      ? loc.start.offset <= start.offset && start.offset < loc.end.offset
      : loc.start.line <= start.line && start.line <= loc.end.line
  )
}

// A Sass partial (or <style src>) can be compiled with Vue's scoped transform.
// Index direct local consumers lazily, and reject any mixed scoped/global use.
const project = path.resolve(import.meta.dirname, '../..')
let scopedImports
function indexImports() {
  const imports = new Map()
  function scan(dir) {
    if (!existsSync(dir)) return
    for (const entry of readdirSync(dir, { withFileTypes: true })) {
      const file = path.join(dir, entry.name)
      if (entry.isDirectory() && !['node_modules', 'dist'].includes(entry.name)) scan(file)
      if (!entry.isFile() || !entry.name.endsWith('.vue')) continue
      const source = readFileSync(file, 'utf8')
      if (!/@(?:use|import)\s|<style[^>]+\bsrc\s*=/.test(source)) continue
      for (const block of parse(source, { filename: file, sourceMap: false }).descriptor.styles) {
        const refs = [...block.content.matchAll(/@(?:use|import)\s+['"](\.[^'"]+)['"]/g)].map(
          (m) => m[1]
        )
        if (block.src) refs.push(block.src)
        for (const ref of refs) {
          const target = path.resolve(dir, ref)
          const partial = path.join(path.dirname(target), '_' + path.basename(target))
          const match = [target, partial]
            .flatMap((base) => [base, base + '.scss', base + '.css'])
            .find(existsSync)
          if (match)
            imports.set(
              match,
              imports.get(match) !== false && !!block.scoped && !/@reference\b/.test(block.content)
            )
        }
      }
    }
  }
  for (const dir of ['src', 'modules']) scan(path.join(project, dir))
  return imports
}

function isScoped(root) {
  const { input } = root.source
  if (input.file?.endsWith('.vue') || /<style[\s>]/i.test(input.document))
    return styleBlock(root)?.scoped
  if (!input.file || !/^(?:src|modules)\//.test(path.relative(project, input.file))) return false
  scopedImports ??= indexImports()
  return scopedImports.get(input.file)
}

const deep = plugin('no-unscoped-deep', (root, warn) => {
  let reference = false
  let scoped
  root.walkAtRules(/^reference$/i, () => {
    reference = true
  })
  root.walkRules((rule) => {
    const match = /:deep\s*\(/.exec(rule.selector)
    if (!match) return
    scoped ??= !!isScoped(root)
    if (scoped && !reference) return
    warn(
      rule,
      reference
        ? '含 @reference 的样式块禁止使用 :deep()。'
        : '请将 :deep() 移至 Vue 的 <style scoped> 块。',
      match.index,
      match[0].length
    )
  })
})

export default [hex, deep]
