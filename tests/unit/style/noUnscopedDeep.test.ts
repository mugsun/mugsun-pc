import { describe, expect, it } from 'vitest'
import { readFileSync, readdirSync, statSync } from 'node:fs'
import { resolve, relative } from 'node:path'
import { parse } from '@vue/compiler-sfc'

const ROOT = resolve(__dirname, '../../../')

function walkFiles(dir: string, exts: string[]): string[] {
  const out: string[] = []
  for (const entry of readdirSync(dir)) {
    if (entry === 'node_modules' || entry === 'dist' || entry.startsWith('.')) continue
    const full = resolve(dir, entry)
    const st = statSync(full)
    if (st.isDirectory()) {
      out.push(...walkFiles(full, exts))
    } else if (exts.some((e) => full.endsWith(e))) {
      out.push(full)
    }
  }
  return out
}

describe('样式守卫：禁止非 scoped 或 Tailwind @reference CSS 使用 :deep()', () => {
  it('非 scoped 的 <style> 块及其 @use/@import 目标不得含 :deep()', () => {
    const vueFiles = [
      ...walkFiles(resolve(ROOT, 'src'), ['.vue']),
      ...walkFiles(resolve(ROOT, 'modules'), ['.vue'])
    ]
    const violations: string[] = []
    for (const file of vueFiles) {
      const rel = relative(ROOT, file)
      const { descriptor } = parse(readFileSync(file, 'utf8'))
      for (const style of descriptor.styles) {
        if (style.scoped) continue
        if (/:deep\s*\(/.test(style.content)) {
          violations.push(`${rel} (inline non-scoped <style>)`)
        }
        // 检查通过 @use / @import 引入的同目录样式文件（含 Sass _partial.scss 命名约定）
        for (const m of style.content.matchAll(/@(?:use|import)\s+['"](\.[^'"]+)['"]/g)) {
          const target = m[1]
          const baseDir = resolve(file, '..')
          const resolved = resolve(baseDir, target)
          const partialName = `_${target.split('/').pop()}`
          const partialDir = resolve(resolved, '..')
          const candidates = [
            resolved,
            `${resolved}.scss`,
            `${resolved}.css`,
            resolve(partialDir, `${partialName}.scss`),
            resolve(partialDir, partialName)
          ]
          for (const c of candidates) {
            try {
              if (statSync(c).isFile() && /:deep\s*\(/.test(readFileSync(c, 'utf8'))) {
                violations.push(`${rel} -> ${relative(ROOT, c)} (non-scoped import)`)
              }
            } catch {
              /* 不存在则跳过 */
            }
          }
        }
      }
    }
    expect(
      violations,
      '非 scoped 样式中的 :deep() 不会被 Vue 编译，会直接泄露无效选择器到生产 CSS'
    ).toEqual([])
  })

  it('带 Tailwind @reference 的 .css 文件或 Vue <style> 块不得含 :deep()（防 LightningCSS 警告）', () => {
    const cssFiles = [
      ...walkFiles(resolve(ROOT, 'src'), ['.css']),
      ...walkFiles(resolve(ROOT, 'modules'), ['.css'])
    ]
    const violations: string[] = []
    for (const file of cssFiles) {
      const text = readFileSync(file, 'utf8')
      if (/@reference\b/.test(text) && /:deep\s*\(/.test(text)) {
        violations.push(relative(ROOT, file))
      }
    }
    const vueFiles = [
      ...walkFiles(resolve(ROOT, 'src'), ['.vue']),
      ...walkFiles(resolve(ROOT, 'modules'), ['.vue'])
    ]
    for (const file of vueFiles) {
      const { descriptor } = parse(readFileSync(file, 'utf8'))
      for (const style of descriptor.styles) {
        if (/@reference\b/.test(style.content) && /:deep\s*\(/.test(style.content)) {
          violations.push(`${relative(ROOT, file)} (<style> with @reference)`)
        }
      }
    }
    expect(
      violations,
      '含 @reference 的样式会先过 LightningCSS，请将 :deep() 放进独立的 <style lang="scss" scoped>'
    ).toEqual([])
  })
})
