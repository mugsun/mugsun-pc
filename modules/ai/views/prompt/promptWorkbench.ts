import { diffLines } from 'diff'

// Horizontal spacing is allowed, but a multiline JSON literal is never a placeholder.
const placeholder = /(?<!\{)(?:\{\{[ \t]*([\w.-]+)[ \t]*\}\}|\{[ \t]*([\w.-]+)[ \t]*\})(?!\})/g

export function extractPromptVariables(template: string): string[] {
  const names = new Set<string>()
  for (const match of template.matchAll(placeholder)) names.add(match[1] ?? match[2])
  return [...names]
}

export function renderPromptPreview(template: string, values: Record<string, string>): string {
  return template.replace(placeholder, (source, double: string | undefined, single: string) => {
    const name = double ?? single
    const value = Object.prototype.hasOwnProperty.call(values, name) ? values[name] : ''
    return value?.trim() ? value : source
  })
}

export function estimatePromptTokens(text: string) {
  const cjkChars =
    text.match(/[\p{Script=Han}\p{Script=Hiragana}\p{Script=Katakana}\p{Script=Hangul}]/gu)
      ?.length ?? 0
  const words = text.match(/[a-zA-Z0-9]+/g) ?? []
  const punctuation = text.match(/[\p{P}\p{S}]/gu)?.length ?? 0
  const wordTokens = words.reduce((count, word) => count + Math.ceil(word.length / 5), 0)
  return {
    total: cjkChars + wordTokens + Math.ceil(punctuation / 2),
    chars: Array.from(text).length,
    cjkChars,
    latinWords: words.length
  }
}

export interface PromptDiffLine {
  type: 'added' | 'removed' | 'unchanged'
  text: string
  oldLine?: number
  newLine?: number
}

export interface PromptDiffResult {
  added: number
  removed: number
  unchanged: number
  unified: PromptDiffLine[]
  sideBySide: { left?: PromptDiffLine; right?: PromptDiffLine }[]
}

export function buildPromptDiff(before: string, after: string): PromptDiffResult {
  const result: PromptDiffResult = {
    added: 0,
    removed: 0,
    unchanged: 0,
    unified: [],
    sideBySide: []
  }
  let oldLine = 0
  let newLine = 0
  const left: PromptDiffLine[] = []
  const right: PromptDiffLine[] = []
  function flush() {
    for (let i = 0; i < Math.max(left.length, right.length); i++) {
      result.sideBySide.push({ left: left[i], right: right[i] })
    }
    left.length = 0
    right.length = 0
  }
  for (const change of diffLines(before, after)) {
    const type = change.added ? 'added' : change.removed ? 'removed' : 'unchanged'
    const lines = change.value.split(/\r?\n/)
    if (lines[lines.length - 1] === '') lines.pop()
    if (type === 'unchanged') flush()
    for (const text of lines) {
      const line: PromptDiffLine = { type, text }
      if (type !== 'added') line.oldLine = ++oldLine
      if (type !== 'removed') line.newLine = ++newLine
      result[type]++
      result.unified.push(line)
      if (type === 'unchanged') result.sideBySide.push({ left: line, right: line })
      else if (type === 'removed') left.push(line)
      else right.push(line)
    }
  }
  flush()
  return result
}
