const codeLengths = [2, 4, 6, 9, 12] as const
const provincePrefix = /^(?:1[1-5]|2[1-3]|3[1-7]|4[1-6]|5[0-4]|6[1-5]|71|8[12])/

export function inferRegionLevel(code: string): number | undefined {
  if (typeof code !== 'string' || !/^\d+$/.test(code) || !provincePrefix.test(code))
    return undefined
  const index = codeLengths.findIndex((length) => code.length === length)
  return index < 0 ? undefined : index + 1
}

export function validateRegionCode(code: string, parentCode?: string): boolean {
  const level = inferRegionLevel(code)
  if (!level) return false
  if (!parentCode) return true
  if (parentCode === '0') return level === 1
  const parentLevel = inferRegionLevel(parentCode)
  return !!parentLevel && level === parentLevel + 1 && code.startsWith(parentCode)
}

export type RegionRecord = ApiEntity<'SysRegion'>
export type RegionNode = RegionRecord & {
  code: string
  children?: RegionNode[]
}

// A lazy table supplies flat batches with parentCode. Also accept an already nested tree.
export function buildRegionAncestry(
  nodes: readonly RegionNode[],
  targetCode: string
): RegionNode[] {
  const byCode = new Map<string, RegionNode>()
  const parents = new Map<string, string>()
  function index(rows: readonly RegionNode[], parent?: string) {
    for (const row of rows) {
      if (byCode.has(row.code)) continue
      byCode.set(row.code, row)
      const parentCode = parent ?? row.parentCode
      if (parentCode && parentCode !== '0') parents.set(row.code, parentCode)
      if (row.children?.length) index(row.children, row.code)
    }
  }
  index(nodes)
  const path: RegionNode[] = []
  const visited = new Set<string>()
  let code: string | undefined = targetCode
  while (code && !visited.has(code)) {
    const row = byCode.get(code)
    if (!row) break
    visited.add(code)
    path.push(row)
    code = parents.get(code)
  }
  return path.reverse()
}

export interface HighlightSegment {
  text: string
  matched: boolean
}

export function splitHighlightSegments(text: string, keyword: string): HighlightSegment[] {
  const query = keyword.trim()
  if (!query) return [{ text, matched: false }]
  const segments: HighlightSegment[] = []
  const pattern = new RegExp(query.replace(/[.*+?^${}()|[\]\\]/g, '\\$&'), 'giu')
  let cursor = 0
  for (const match of text.matchAll(pattern)) {
    const start = match.index
    if (start > cursor) segments.push({ text: text.slice(cursor, start), matched: false })
    segments.push({ text: match[0], matched: true })
    cursor = start + match[0].length
  }
  if (cursor < text.length || !segments.length)
    segments.push({ text: text.slice(cursor), matched: false })
  return segments
}
