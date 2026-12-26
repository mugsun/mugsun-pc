import fs from 'node:fs'
import path from 'node:path'
import { describe, expect, it } from 'vitest'

const ROOT = path.resolve(__dirname, '../../..')

function collectVueFiles(dir: string): string[] {
  const out: string[] = []
  if (!fs.existsSync(dir)) return out
  for (const entry of fs.readdirSync(dir, { withFileTypes: true })) {
    const full = path.join(dir, entry.name)
    if (entry.isDirectory()) {
      out.push(...collectVueFiles(full))
    } else if (entry.name.endsWith('.vue')) {
      out.push(full)
    }
  }
  return out.sort()
}

function findMatchingParen(s: string, openIdx: number): number {
  let depth = 0
  let inStr: string | null = null
  for (let i = openIdx; i < s.length; i++) {
    const ch = s[i]
    if (inStr) {
      if (ch === '\\') {
        i++
        continue
      }
      if (ch === inStr) inStr = null
    } else {
      if (ch === '"' || ch === "'" || ch === '`') {
        inStr = ch
      } else if (ch === '(') {
        depth++
      } else if (ch === ')') {
        depth--
        if (depth === 0) return i
      }
    }
  }
  return -1
}

const ALL_VUE_FILES = [
  ...collectVueFiles(path.join(ROOT, 'src')),
  ...collectVueFiles(path.join(ROOT, 'modules'))
]

describe('全仓前端交互与表单质量守卫', () => {
  it('全仓 ElDialog 必须显式声明 :close-on-click-modal（除全局命令面板外禁止点击遮罩误关丢稿）', () => {
    const violations: string[] = []
    for (const file of ALL_VUE_FILES) {
      const rel = path.relative(ROOT, file)
      const txt = fs.readFileSync(file, 'utf8')
      const re = /<(?:ElDialog|el-dialog)\b([^>]*)>/gs
      let m: RegExpExecArray | null
      while ((m = re.exec(txt))) {
        const attrs = m[1]
        if (!attrs.includes('close-on-click-modal') && !attrs.includes('closeOnClickModal')) {
          violations.push(`${rel} (missing close-on-click-modal)`)
        } else if (
          !rel.endsWith('art-global-search/index.vue') &&
          /:?close-on-click-modal="true"/.test(attrs)
        ) {
          violations.push(`${rel} (backdrop click close unexpectedly enabled)`)
        }
      }
    }
    expect(violations).toEqual([])
  })

  it('禁止 resetSearchParams() 后重复调用 fetchData()/getData()/refreshData() 导致首请求中止', () => {
    const violations: string[] = []
    for (const file of ALL_VUE_FILES) {
      const txt = fs.readFileSync(file, 'utf8')
      if (/resetSearchParams\s*\(\s*\)[^}]*?(?:fetchData|getData|refreshData)\s*\(/.test(txt)) {
        violations.push(path.relative(ROOT, file))
      }
    }
    expect(violations).toEqual([])
  })

  it('禁止在 replaceSearchParams 中硬编码 pageSize 数字覆盖用户已选每页条数', () => {
    const violations: string[] = []
    for (const file of ALL_VUE_FILES) {
      const txt = fs.readFileSync(file, 'utf8')
      if (/replaceSearchParams\s*\(\s*\{[^}]*pageSize\s*:\s*\d+/.test(txt)) {
        violations.push(path.relative(ROOT, file))
      }
    }
    expect(violations).toEqual([])
  })

  it('所有非 await 链式 ElMessageBox.confirm/prompt().then() 必须挂 .catch() 防止取消泄漏 unhandledrejection', () => {
    const violations: string[] = []
    for (const file of ALL_VUE_FILES) {
      const rel = path.relative(ROOT, file)
      const txt = fs.readFileSync(file, 'utf8')
      const re = /ElMessageBox\.(?:confirm|prompt)\s*\(/g
      let m: RegExpExecArray | null
      while ((m = re.exec(txt))) {
        const pre = txt.slice(Math.max(0, m.index - 15), m.index)
        if (/await\s+$/.test(pre)) continue
        const closeP = findMatchingParen(txt, m.index + m[0].length - 1)
        if (closeP < 0) continue
        let cur = closeP + 1
        let hasThen = false
        let hasCatch = false
        while (true) {
          const rest = txt.slice(cur)
          const cm = /^\s*\.(then|catch|finally)\s*\(/.exec(rest)
          if (!cm) break
          const cClose = findMatchingParen(txt, cur + cm[0].length - 1)
          if (cClose < 0) break
          if (cm[1] === 'then') hasThen = true
          if (cm[1] === 'catch') hasCatch = true
          cur = cClose + 1
        }
        if (hasThen && !hasCatch) {
          const line = txt.slice(0, m.index).split('\n').length
          violations.push(`${rel}:${line}`)
        }
      }
    }
    expect(violations).toEqual([])
  })

  it('所有 await ElMessageBox.confirm/prompt 调用必须在 try 块内或挂 .catch()（防止取消抛出 [VueError] cancel）', () => {
    const violations: string[] = []
    for (const file of ALL_VUE_FILES) {
      const rel = path.relative(ROOT, file)
      const txt = fs.readFileSync(file, 'utf8')
      const re = /\bawait\s+ElMessageBox\.(?:confirm|prompt)\s*\(/g
      let m: RegExpExecArray | null
      while ((m = re.exec(txt))) {
        const openIdx = txt.indexOf('(', m.index)
        const closeP = findMatchingParen(txt, openIdx)
        if (closeP < 0) continue
        // 检查是否直接挂了 .catch(...) 或 .then(..., ...)
        const after = txt.slice(closeP + 1, closeP + 80)
        if (/^\s*(?:\.then\s*\([^)]*\))?\s*\.catch\s*\(/.test(after)) continue
        // 反向扫描括号深度，检查当前调用是否位于未闭合的 try { ... } 块内
        let depth = 0
        let inTry = false
        for (let i = m.index - 1; i >= 0; i--) {
          const ch = txt[i]
          if (ch === '}') {
            depth++
          } else if (ch === '{') {
            if (depth === 0) {
              const before = txt.slice(Math.max(0, i - 20), i)
              if (/\btry\s*$/.test(before)) {
                inTry = true
                break
              }
            } else {
              depth--
            }
          }
        }
        if (!inTry) {
          const line = txt.slice(0, m.index).split('\n').length
          violations.push(`${rel}:${line}`)
        }
      }
    }
    expect(violations).toEqual([])
  })

  it('非登录页的密码输入框必须显式声明 autocomplete 属性（防 Chrome 自动填充污染表单与相邻字段）', () => {
    const violations: string[] = []
    for (const file of ALL_VUE_FILES) {
      const rel = path.relative(ROOT, file)
      if (rel.startsWith('src/views/auth/')) continue
      const txt = fs.readFileSync(file, 'utf8')
      const re = /<(?:ElInput|el-input)\b([^>]*)>/gs
      let m: RegExpExecArray | null
      while ((m = re.exec(txt))) {
        const attrs = m[1]
        const isPassword = /type="password"/.test(attrs) || /\b:?show-password\b/.test(attrs)
        if (isPassword && !/\bautocomplete=/.test(attrs)) {
          const line = txt.slice(0, m.index).split('\n').length
          violations.push(`${rel}:${line}`)
        }
      }
    }
    expect(violations).toEqual([])
  })
})
