import { readFileSync } from 'node:fs'
import { resolve } from 'node:path'
import { describe, expect, it } from 'vitest'

const readSrc = (rel: string) => readFileSync(resolve(process.cwd(), rel), 'utf-8')

function sumTableColumnWidths(tableMarkup: string): number {
  const colRegex = /<ElTableColumn\b[^>]*>/g
  let total = 0
  for (const match of tableMarkup.matchAll(colRegex)) {
    const tag = match[0]
    const w = tag.match(/\b(?:min-width|width)="(\d+)"/)
    if (w) total += Number(w[1])
  }
  return total
}

describe('Module 4 system-config pages polish (zero empty flash, 1280px fit, single toast)', () => {
  it('DictTreeView initializes loading=true, catches load errors, and fits 1280px viewport (<= 960px)', () => {
    const src = readSrc('src/views/system/dict/components/DictTreeView.vue')
    expect(src).toMatch(/const\s+loading\s*=\s*ref\(true\)/)
    expect(src).toMatch(/fields\.tag[\s\S]*?width="96"/)
    expect(src).toMatch(/const loadData[\s\S]*?catch\s*\{[\s\S]*?finally\s*\{/)
    const tableBlock = src.match(/<ElTable[\s\S]*?<\/ElTable>/)?.[0] ?? ''
    const totalWidth = sumTableColumnWidths(tableBlock)
    expect(totalWidth).toBeGreaterThan(0)
    expect(totalWidth).toBeLessThanOrEqual(960)
  })

  it('SerialNumber initializes loading=true and keeps formatPlaceholder compact', () => {
    const src = readSrc('src/views/system/serial-number/index.vue')
    expect(src).toMatch(/const\s+loading\s*=\s*ref\(true\)/)
    const zh = JSON.parse(readSrc('src/locales/langs/zh.json'))
    const en = JSON.parse(readSrc('src/locales/langs/en.json'))
    expect(zh.pages.system.serialNumber.formatPlaceholder.length).toBeLessThanOrEqual(24)
    expect(en.pages.system.serialNumber.formatPlaceholder.length).toBeLessThanOrEqual(26)
  })

  it('Region initializes loading=true and clears validation on change as well as blur', () => {
    const src = readSrc('src/views/system/region/index.vue')
    expect(src).toMatch(/const\s+loading\s*=\s*ref\(true\)/)
    expect(src).toMatch(/codeRequired[\s\S]*?trigger:\s*\['blur',\s*'change'\]/)
  })

  it('CryptoDemo suppresses interceptor toast on echo POST to prevent double error toast', () => {
    const src = readSrc('src/views/system/crypto/index.vue')
    expect(src).toMatch(/url:\s*'\/api\/system\/crypto\/echo'[\s\S]*?showErrorMessage:\s*false/)
  })

  it('RateLimit initializes ruleLoading=true and fits both rules & logs tables within 960px', () => {
    const src = readSrc('src/views/system/rate-limit/index.vue')
    expect(src).toMatch(/const\s+ruleLoading\s*=\s*ref\(true\)/)
    const tables = [...src.matchAll(/<ElTable[\s\S]*?<\/ElTable>/g)].map((m) => m[0])
    expect(tables).toHaveLength(2)
    expect(sumTableColumnWidths(tables[0])).toBeLessThanOrEqual(960)
    expect(sumTableColumnWidths(tables[1])).toBeLessThanOrEqual(960)
  })
})
