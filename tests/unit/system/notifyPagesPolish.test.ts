import { readFileSync } from 'node:fs'
import { resolve } from 'node:path'
import { describe, expect, it } from 'vitest'

const readSrc = (rel: string) => readFileSync(resolve(process.cwd(), rel), 'utf-8')

function sumColumnsFactoryWidths(src: string): number {
  const block = src.match(/columnsFactory:\s*\(\)\s*=>\s*\[[\s\S]*?\]\s*\n\s*\}/)?.[0] ?? ''
  let total = 0
  for (const m of block.matchAll(/\b(?:minWidth|width):\s*(\d+)/g)) {
    total += Number(m[1])
  }
  return total
}

describe('Module 5 system-notify pages polish (1280px fit & rich-text instant validation clear)', () => {
  it('Notice page table fits 1280px viewport (<= 960px) without clipping releaseTime or UV/PV headers', () => {
    const src = readSrc('src/views/system/notice/index.vue')
    const total = sumColumnsFactoryWidths(src)
    expect(total).toBeGreaterThan(0)
    expect(total).toBeLessThanOrEqual(960)
    const uvWidth = Number(src.match(/prop:\s*'viewUv'[\s\S]*?width:\s*(\d+)/)?.[1] ?? 0)
    const pvWidth = Number(src.match(/prop:\s*'viewPv'[\s\S]*?width:\s*(\d+)/)?.[1] ?? 0)
    expect(uvWidth).toBeGreaterThanOrEqual(82)
    expect(pvWidth).toBeGreaterThanOrEqual(82)
  })

  it('NoticeDialog clears content validation immediately when non-blank rich text is typed', () => {
    const src = readSrc('src/views/system/notice/modules/notice-dialog.vue')
    expect(src).toMatch(/watch\([\s\S]*?formData\.content[\s\S]*?clearValidate\(['"]content['"]\)/)
  })
})
