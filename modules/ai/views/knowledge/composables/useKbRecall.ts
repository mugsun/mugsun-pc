export interface KbRecallHit {
  score: number
  content: string
  source?: string
  fileName?: string
  assetName?: string
  assetId?: string | number
  segmentId?: string | number
  seq?: number
  metadata?: { fileName?: string; title?: string }
}

export interface HighlightSegment {
  text: string
  matched: boolean
}

export function tokenizeQueryTerms(query: string): string[] {
  const terms = new Set<string>()
  for (const part of query.slice(0, 4096).split(/[\s,;\uFF0C\u3002\u3001\uFF1B\uFF01\uFF1F]+/u)) {
    const term = Array.from(part.toLowerCase()).slice(0, 64).join('')
    if (term) terms.add(term)
    if (terms.size === 12) break
  }
  return [...terms]
}

// Case folding can expand a character. Keep offsets into the original text for rendering.
export function splitHighlightSegments(content: string, query: string): HighlightSegment[] {
  if (!content) return []
  const terms = tokenizeQueryTerms(query)
  if (!terms.length) return [{ text: content, matched: false }]
  const folded = content.toLowerCase()
  const offsets: number[] = []
  if (folded.length !== content.length) {
    let index = 0
    for (const char of content) {
      for (let i = 0; i < char.toLowerCase().length; i++) offsets.push(index)
      index += char.length
    }
    offsets.push(index)
  }
  // A bounded number of literal searches, including overlapping matches.
  const ends = new Map<number, number>()
  for (const term of terms) {
    let start = folded.indexOf(term)
    while (start !== -1) {
      const left = offsets[start] ?? start
      const right = Math.max(left + 1, offsets[start + term.length] ?? start + term.length)
      ends.set(left, Math.max(ends.get(left) ?? 0, right))
      start = folded.indexOf(term, start + 1)
    }
  }
  const segments: HighlightSegment[] = []
  let cursor = 0
  for (const [start, end] of [...ends].sort(([a], [b]) => a - b)) {
    if (end <= cursor) continue
    if (start > cursor) segments.push({ text: content.slice(cursor, start), matched: false })
    if (start <= cursor && segments.length) {
      segments[segments.length - 1].text += content.slice(cursor, end)
    } else {
      segments.push({ text: content.slice(start, end), matched: true })
    }
    cursor = end
  }
  if (cursor < content.length) segments.push({ text: content.slice(cursor), matched: false })
  return segments
}

export function filterAndRankHits(hits: KbRecallHit[], minScore: number, topK: number) {
  const qualified = hits
    .filter((hit) => Number.isFinite(hit.score) && hit.score >= minScore)
    .sort((a, b) => b.score - a.score)
  const matchedCount = qualified.length
  // TopK limits the preview. Only the threshold affects the evaluation cohort.
  return {
    items: qualified.slice(0, Math.max(0, Math.trunc(topK))),
    totalRaw: hits.length,
    matchedCount,
    filteredOutCount: hits.length - matchedCount,
    avgScore: matchedCount ? qualified.reduce((sum, hit) => sum + hit.score, 0) / matchedCount : 0,
    maxScore: qualified[0]?.score ?? 0
  }
}

export function scoreSeverity(score: number): 'high' | 'medium' | 'low' {
  return score >= 0.75 ? 'high' : score >= 0.45 ? 'medium' : 'low'
}

export function scoreToPercent(score: number): number {
  return Number.isFinite(score) ? Math.round(Math.min(1, Math.max(0, score)) * 100) : 0
}
