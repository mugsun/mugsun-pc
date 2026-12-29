import { readFileSync } from 'node:fs'
import { resolve } from 'node:path'
import { describe, expect, it } from 'vitest'
import { getColumnChecks } from '@/hooks/core/useTableColumns'
import i18n, { LanguageEnum } from '@/locales'

const readSrc = (rel: string) => readFileSync(resolve(process.cwd(), rel), 'utf-8')

describe('Lazy i18n evaluation (zero intlify Not found warnings before initLocale)', () => {
  it('shared components never invoke eager $t() inside withDefaults() prop declarations', () => {
    const targets = [
      'src/components/core/forms/art-wang-editor/index.vue',
      'src/components/core/tables/art-table/index.vue',
      'src/components/core/forms/art-drag-verify/index.vue'
    ]
    for (const file of targets) {
      const src = readSrc(file)
      const blocks = src.match(/withDefaults\([\s\S]*?\n\s*\}\)/g) ?? []
      for (const block of blocks) {
        expect(block, `${file} must not evaluate $t() eagerly inside withDefaults()`).not.toMatch(
          /\$t\(/
        )
      }
    }
  })

  it('useTableColumns does not evaluate $t() at module top-level and resolves labels lazily', () => {
    const src = readSrc('src/hooks/core/useTableColumns.ts')
    const specialBlock = src.match(/const SPECIAL_COLUMNS[\s\S]*?=\s*\{[\s\S]*?\n\}/)?.[0] ?? ''
    expect(specialBlock).toBeTruthy()
    expect(specialBlock).not.toMatch(/\$t\(/)

    // Ensure lazy lookup reads the active locale messages dynamically
    i18n.global.setLocaleMessage(LanguageEnum.ZH, {
      ...(i18n.global.getLocaleMessage(LanguageEnum.ZH) as Record<string, any>),
      table: {
        column: {
          selection: '勾选',
          expand: '展开',
          index: '序号'
        }
      }
    })
    const checks = getColumnChecks([{ type: 'selection' }, { type: 'expand' }, { type: 'index' }])
    expect(checks.map((c) => c.label)).toEqual(['勾选', '展开', '序号'])
  })
})
