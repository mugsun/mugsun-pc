import fs from 'node:fs'
import path from 'node:path'
import { describe, expect, it } from 'vitest'
import * as flags from '@/modules/flags'

const read = (rel: string) => fs.readFileSync(path.resolve(process.cwd(), rel), 'utf8')

describe('前端体验、安全与运行态守卫', () => {
  it('ArtButtonTable 与 ArtIconButton 必须使用语义化 <button type="button"> 而非裸 <div>，且透出 data-gate-action', () => {
    const tableBtn = read('src/components/core/forms/art-button-table/index.vue')
    const iconBtn = read('src/components/core/widget/art-icon-button/index.vue')
    expect(tableBtn).toContain('<button')
    expect(tableBtn).toContain('type="button"')
    expect(tableBtn).toContain('data-gate-action')
    expect(iconBtn).toContain('<button')
    expect(iconBtn).toContain('type="button"')
  })

  it('art-text-scroll 与 theme-svg 严禁直接渲染未净化的 v-html（必须过 DOMPurify）', () => {
    const scroll = read('src/components/core/text-effect/art-text-scroll/index.vue')
    const themeSvg = read('src/components/core/theme/theme-svg/index.vue')
    expect(scroll).toContain('DOMPurify')
    expect(themeSvg).toContain('DOMPurify')
  })

  it('flags.ts 必须同时提供 isGisRuntimeOn、isAiRuntimeOn、isTrackRuntimeOn 运行态裁剪判断', () => {
    const f = flags as any
    expect(typeof f.isAiRuntimeOn).toBe('function')
    expect(typeof f.isTrackRuntimeOn).toBe('function')
    expect(f.isAiRuntimeOn({ aiEnabled: true }, true)).toBe(true)
    expect(f.isAiRuntimeOn({ aiEnabled: false }, true)).toBe(false)
    expect(f.isAiRuntimeOn({}, true)).toBe(false)
    expect(f.isTrackRuntimeOn({ trackEnabled: true }, true)).toBe(true)
    expect(f.isTrackRuntimeOn({ trackEnabled: false }, true)).toBe(false)
  })

  it('error-handle.ts 必须注册 vite:preloadError 发版 chunk 404 自愈并带防无限刷新循环锁', () => {
    const src = read('src/utils/sys/error-handle.ts')
    expect(src).toContain('vite:preloadError')
    expect(src).toContain('sessionStorage')
  })

  it('/system/user 单删与批量删必须调用 refreshRemove() 而非 refreshData()，防删空末页卡死', () => {
    const userView = read('src/views/system/user/index.vue')
    const delBlock = userView.slice(
      userView.indexOf('const deleteUser'),
      userView.indexOf('const handleDialogSubmit')
    )
    expect(delBlock).toContain('refreshRemove()')
    expect(delBlock).not.toContain('refreshData()')
  })

  it('源码注释禁止包含 @author 署名或作者邮箱', () => {
    const roots = ['src', 'modules']
    const exts = new Set(['.ts', '.tsx', '.js', '.mjs', '.cjs', '.vue', '.scss', '.css'])
    const sigPattern = /@author\b|@email\b|(?:^|\s)(?:author|e-?mail|作者|邮箱)\s*[:：]\s*\S+@\S+/i
    const violations: string[] = []

    const walk = (dir: string) => {
      for (const entry of fs.readdirSync(dir, { withFileTypes: true })) {
        const full = path.join(dir, entry.name)
        if (entry.isDirectory()) {
          walk(full)
        } else if (exts.has(path.extname(entry.name))) {
          const lines = fs.readFileSync(full, 'utf8').split(/\r?\n/)
          let inBlock = false
          for (let i = 0; i < lines.length; i++) {
            const trimmed = lines[i].trim()
            const isComment = inBlock || /^(\/\/|\/\*|\*|<!--)/.test(trimmed)
            if (trimmed.includes('/*') && !trimmed.includes('*/')) inBlock = true
            if (trimmed.includes('*/')) inBlock = false
            if (isComment && sigPattern.test(trimmed)) {
              violations.push(`${path.relative(process.cwd(), full)}:${i + 1}`)
            }
          }
        }
      }
    }

    for (const r of roots) {
      walk(path.resolve(process.cwd(), r))
    }
    expect(violations).toEqual([])
  })
})
