import { describe, expect, it } from 'vitest'
import en from '@/locales/langs/en.json'
import zh from '@/locales/langs/zh.json'

type LocaleTree = { [key: string]: unknown }

function collectLeaves(
  node: unknown,
  prefix = '',
  out = new Map<string, string>()
): Map<string, string> {
  if (typeof node === 'string') {
    out.set(prefix, node)
  } else if (node && typeof node === 'object' && !Array.isArray(node)) {
    for (const [key, value] of Object.entries(node as LocaleTree)) {
      const nextKey = prefix ? `${prefix}.${key}` : key
      collectLeaves(value, nextKey, out)
    }
  }
  return out
}

function collectShapeMismatches(
  zhNode: unknown,
  enNode: unknown,
  prefix = '',
  out: string[] = []
): string[] {
  const zhIsObj = Boolean(zhNode && typeof zhNode === 'object' && !Array.isArray(zhNode))
  const enIsObj = Boolean(enNode && typeof enNode === 'object' && !Array.isArray(enNode))
  if (zhIsObj !== enIsObj) {
    out.push(prefix)
    return out
  }
  if (zhIsObj && enIsObj) {
    const zhObj = zhNode as LocaleTree
    const enObj = enNode as LocaleTree
    for (const key of Object.keys(zhObj)) {
      if (key in enObj) {
        collectShapeMismatches(zhObj[key], enObj[key], prefix ? `${prefix}.${key}` : key, out)
      }
    }
  }
  return out
}

/** 提取 vue-i18n 命名插值占位符（如 `{value}`），忽略 `{'@'}` 等字面量转义 */
function extractPlaceholders(message: string): string[] {
  const matches = message.match(/\{([a-zA-Z_][a-zA-Z0-9_]*)\}/g) ?? []
  return Array.from(new Set(matches.map((item) => item.slice(1, -1)))).sort()
}

describe('locales parity (zh.json vs en.json)', () => {
  const zhLeaves = collectLeaves(zh)
  const enLeaves = collectLeaves(en)

  it('节点结构完全一致（不存在一侧为字符串、另一侧为对象）', () => {
    expect(collectShapeMismatches(zh, en)).toEqual([])
  })

  it('叶节点键集合 100% 相等', () => {
    const onlyInZh = Array.from(zhLeaves.keys())
      .filter((key) => !enLeaves.has(key))
      .sort()
    const onlyInEn = Array.from(enLeaves.keys())
      .filter((key) => !zhLeaves.has(key))
      .sort()

    expect({ onlyInZh, onlyInEn }).toEqual({ onlyInZh: [], onlyInEn: [] })
  })

  it('所有 {param} 插值占位符集合 100% 一致', () => {
    const mismatches: Array<{ key: string; zh: string[]; en: string[] }> = []

    for (const [key, zhValue] of zhLeaves.entries()) {
      const enValue = enLeaves.get(key)
      if (enValue === undefined) continue
      const zhParams = extractPlaceholders(zhValue)
      const enParams = extractPlaceholders(enValue)
      if (zhParams.join(',') !== enParams.join(',')) {
        mismatches.push({ key, zh: zhParams, en: enParams })
      }
    }

    expect(mismatches).toEqual([])
  })
})
