import { describe, expect, it } from 'vitest'
import zh from '@/locales/langs/zh.json'

/**
 * 企业级 UX 文案专业度门禁：禁止高度口语化/随意措辞回流到前台中文语言包。
 */
const FORBIDDEN_COLLOQUIAL_PATTERNS: Array<{ label: string; re: RegExp }> = [
  { label: '连不上（应改用「连接失败/无法连接」）', re: /连不上/ },
  { label: '登记一个（应改用「配置/注册」）', re: /登记一个/ },
  { label: '这套/这把（应改用「该」）', re: /这套|这把/ },
  { label: '写一条/写一封/写一篇（应改用「创建/录入/发布」）', re: /写一[条封篇]/ },
  { label: '点一下（应改用「点击」）', re: /点一下/ },
  { label: '还没连好/没配好/没发出去/读不出来', re: /还没连好|没配好|没发出去|读不出来/ },
  { label: '原来那个/先删掉', re: /原来那个|先删掉/ }
]

function flattenStrings(obj: unknown, prefix = '', out: Array<[string, string]> = []) {
  if (typeof obj === 'string') {
    out.push([prefix, obj])
    return out
  }
  if (obj && typeof obj === 'object' && !Array.isArray(obj)) {
    for (const [k, v] of Object.entries(obj)) {
      flattenStrings(v, prefix ? `${prefix}.${k}` : k, out)
    }
  }
  return out
}

describe('企业级中文 UX 文案专业度门禁', () => {
  it('zh.json 中不得包含口语化/随意措辞', () => {
    const entries = flattenStrings(zh)
    const violations: string[] = []
    for (const [key, value] of entries) {
      for (const rule of FORBIDDEN_COLLOQUIAL_PATTERNS) {
        if (rule.re.test(value)) {
          violations.push(`[${key}] 命中「${rule.label}」: ${value}`)
        }
      }
    }
    expect(violations).toEqual([])
  })
})
