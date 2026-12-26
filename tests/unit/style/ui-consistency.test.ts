import fs from 'node:fs'
import path from 'node:path'
import { describe, expect, it } from 'vitest'

/**
 * 全仓 UI 一致性静态门禁：
 * 1. 所有表格操作列（<ElTableColumn ...operation/操作...>）内的 link/text ElButton 必须配语义图标，
 *    杜绝「有的页面有图标+文字、有的页面只有纯文字」的割裂感。
 * 2. 所有表格工具栏主新增按钮（data-gate-action="create" 且非 link/text）必须配前置图标。
 */
const root = path.resolve(__dirname, '../../..')

function collectVueFiles(dir: string, out: string[] = []): string[] {
  if (!fs.existsSync(dir)) return out
  for (const ent of fs.readdirSync(dir, { withFileTypes: true })) {
    if (ent.name === 'node_modules' || ent.name.startsWith('.')) continue
    const p = path.join(dir, ent.name)
    if (ent.isDirectory()) collectVueFiles(p, out)
    else if (ent.name.endsWith('.vue')) out.push(p)
  }
  return out
}

describe('全仓表格操作列与工具栏图标一致性门禁', () => {
  const files = [
    ...collectVueFiles(path.join(root, 'src/views')),
    ...collectVueFiles(path.join(root, 'modules'))
  ]

  it('所有模板表格操作列内的 link/text 按钮必须带统一语义图标', () => {
    const violations: string[] = []
    for (const f of files) {
      const src = fs.readFileSync(f, 'utf8')
      const rel = path.relative(root, f)
      const cols = src.matchAll(
        /<ElTableColumn([^>]*(?:operation|Operation|colOp|colAction|actions|操作)[^>]*)>([\s\S]*?)<\/ElTableColumn>/g
      )
      for (const m of cols) {
        const btns = m[2].matchAll(
          /<ElButton\b((?:[^>"']|"[^"]*"|'[^']*')*)>([\s\S]*?)<\/ElButton\s*>/g
        )
        for (const b of btns) {
          const attrs = b[1]
          const inner = b[2]
          if (!/\blink\b/.test(attrs) && !/\btext\b/.test(attrs)) continue
          const hasIcon =
            inner.includes('ArtSvgIcon') ||
            attrs.includes(':icon=') ||
            attrs.includes('icon=') ||
            inner.includes('<ElIcon') ||
            inner.includes('<el-icon')
          if (!hasIcon) {
            violations.push(`${rel}: ${inner.trim().slice(0, 48)}`)
          }
        }
      }
    }
    expect(violations).toEqual([])
  })

  it('所有独立/标准工具栏主新增按钮（data-gate-action="create"）必须带前置图标', () => {
    const violations: string[] = []
    for (const f of files) {
      const src = fs.readFileSync(f, 'utf8')
      const rel = path.relative(root, f)
      const btns = src.matchAll(
        /<ElButton\b((?:[^>"']|"[^"]*"|'[^']*')*data-gate-action="create"(?:[^>"']|"[^"]*"|'[^']*')*)>([\s\S]*?)<\/ElButton\s*>/g
      )
      for (const b of btns) {
        const attrs = b[1]
        const inner = b[2]
        if (/\blink\b/.test(attrs) || /\btext\b/.test(attrs)) continue
        const hasIcon =
          inner.includes('ArtSvgIcon') ||
          attrs.includes(':icon=') ||
          attrs.includes('icon=') ||
          inner.includes('<ElIcon') ||
          inner.includes('<el-icon')
        if (!hasIcon) {
          violations.push(`${rel}: ${inner.trim().slice(0, 48)}`)
        }
      }
    }
    expect(violations).toEqual([])
  })
})
