import type { CloudLoggerItem } from '@/api/cloud'

export const LOG_LEVELS = ['ALL', 'ERROR', 'WARN', 'INFO', 'DEBUG'] as const
export type LogFilter = (typeof LOG_LEVELS)[number]
export interface LogEntry {
  level: string
  text: string
}
export interface LogLine extends LogEntry {
  number: number
}

export function normalizeLogLevel(level: string | null | undefined) {
  return level?.trim().toUpperCase() || '—'
}

export function countLogLevels(lines: readonly LogEntry[]): Record<LogFilter, number> {
  const counts = { ALL: lines.length, ERROR: 0, WARN: 0, INFO: 0, DEBUG: 0 }
  for (const line of lines) {
    const level = normalizeLogLevel(line.level)
    if (level === 'ERROR' || level === 'WARN' || level === 'INFO' || level === 'DEBUG') {
      counts[level]++
    }
  }
  return counts
}

// 只折叠 ASCII 大小写，避免 Unicode 大小写转换改变原文下标。关键词始终是字面量。
const fold = (text: string) => text.replace(/[A-Z]/g, (letter) => letter.toLowerCase())

export function filterLogLines(lines: readonly LogLine[], level: LogFilter, keyword = '') {
  if (level === 'ALL' && !keyword) return lines
  const needle = fold(keyword)
  return lines.filter(
    (line) =>
      (level === 'ALL' || normalizeLogLevel(line.level) === level) &&
      (!needle || fold(line.text).includes(needle))
  )
}

export function splitLogSegments(text: string, keyword: string) {
  if (!keyword) return [{ text, match: false }]
  const source = fold(text)
  const needle = fold(keyword)
  const segments: { text: string; match: boolean }[] = []
  let start = 0
  for (let at = source.indexOf(needle); at !== -1; at = source.indexOf(needle, start)) {
    if (at > start) segments.push({ text: text.slice(start, at), match: false })
    start = at + needle.length
    segments.push({ text: text.slice(at, start), match: true })
  }
  if (start < text.length || !segments.length)
    segments.push({ text: text.slice(start), match: false })
  return segments
}

// ECMA-48 的字符串控制序列起始符：DCS、SOS、OSC、PM、APC。
const STRING_CONTROLS = new Set([0x90, 0x98, 0x9d, 0x9e, 0x9f])
const ESC = 0x1b
const CSI = 0x9b
const ST = 0x9c
const BEL = 0x07

// 按行消费终端控制序列。未闭合的 OSC / DCS 最多吞掉当前行，不能影响下一行。
export function sanitizeLogText(input: string): string {
  const text = input.replace(/\r\n?|\u2028|\u2029/g, '\n')
  let result = ''
  for (let i = 0; i < text.length; i++) {
    let code = text.charCodeAt(i)
    if (code === ESC) {
      const next = text.charCodeAt(i + 1)
      if (!(next >= 0x20 && next <= 0x7e)) continue
      i++
      if (next < 0x40) {
        while (text.charCodeAt(i) >= 0x20 && text.charCodeAt(i) <= 0x2f) i++
        if (!(text.charCodeAt(i) >= 0x30 && text.charCodeAt(i) <= 0x7e)) i--
        continue
      }
      if (next > 0x5f) continue
      // 将 ESC 加单字符的七位表示转换为相应的 C1 控制码。
      code = next + 0x40
    }
    if (code === CSI) {
      while (text.charCodeAt(i + 1) >= 0x20 && text.charCodeAt(i + 1) <= 0x3f) i++
      if (text.charCodeAt(i + 1) >= 0x40 && text.charCodeAt(i + 1) <= 0x7e) i++
    } else if (STRING_CONTROLS.has(code)) {
      while (i + 1 < text.length && text[i + 1] !== '\n') {
        const c = text.charCodeAt(++i)
        if (c === BEL || c === ST) break
        if (c === ESC && text[i + 1] === '\\') {
          i++
          break
        }
      }
    } else if (code === 9 || code === 10 || (code >= 0x20 && (code < 0x7f || code > 0x9f))) {
      result += text[i]
    }
  }
  return result.replace(/[\u061c\u200b-\u200f\u202a-\u202e\u2060-\u206f\ufeff]/g, '')
}

// 服务器只提供日志器快照。按名称比较配置，重复轮询或顺序变化不产生新行。
export function loggerChanges(
  current: readonly CloudLoggerItem[],
  previous: readonly CloudLoggerItem[],
  time: string,
  inherited: string
): LogEntry[] {
  const before = new Map(previous.map((row) => [row.name, row]))
  const entries: LogEntry[] = []
  for (const row of current) {
    const old = before.get(row.name)
    if (
      old &&
      old.effectiveLevel === row.effectiveLevel &&
      old.configuredLevel === row.configuredLevel
    ) {
      continue
    }
    const level = normalizeLogLevel(row.effectiveLevel)
    const text = time + ' [' + level + '] ' + row.name + ' · ' + (row.configuredLevel || inherited)
    entries.push({ level, text })
  }
  return entries
}

export const LOG_BUFFER_LIMIT = 500

export interface LogTail {
  paused: boolean
  lines: LogLine[]
  buffer: LogLine[]
  pending: number
  nextNumber: number
}

export function createLogTail(): LogTail {
  return { paused: false, lines: [], buffer: [], pending: 0, nextNumber: 1 }
}

// 可见行和暂停缓冲分别有上限。即使缓冲溢出，待查看总数和原始行号也不回绕。
export function appendLogLines(tail: LogTail, entries: readonly LogEntry[]): LogTail {
  if (!entries.length) return tail
  const nextNumber = tail.nextNumber + entries.length
  const incoming = entries.slice(-LOG_BUFFER_LIMIT)
  const lines = incoming.map((entry, index) => ({
    number: nextNumber - incoming.length + index,
    level: entry.level,
    text: sanitizeLogText(entry.text).replace(/\n/g, ' ')
  }))
  if (tail.paused) {
    return {
      ...tail,
      nextNumber,
      buffer: tail.buffer.concat(lines).slice(-LOG_BUFFER_LIMIT),
      pending: tail.pending + entries.length
    }
  }
  return { ...tail, nextNumber, lines: tail.lines.concat(lines).slice(-LOG_BUFFER_LIMIT) }
}

export function setTailPaused(tail: LogTail, paused: boolean): LogTail {
  if (tail.paused === paused) return tail
  if (paused) return { ...tail, paused }
  return {
    ...tail,
    paused,
    lines: tail.lines.concat(tail.buffer).slice(-LOG_BUFFER_LIMIT),
    buffer: [],
    pending: 0
  }
}

export function buildLogExport(lines: readonly LogLine[], withNumbers = false): string {
  return lines
    .map((line) => (withNumbers ? line.number + '\t' : '') + sanitizeLogText(line.text))
    .join('\n')
}

export function buildLogFilename(serviceId: string, instanceId: string): string {
  const parts = [serviceId, instanceId]
    .map((id) =>
      sanitizeLogText(id)
        .replace(/[^a-z0-9_-]+/gi, '_')
        .slice(0, 48)
    )
    .filter((id) => /[a-z0-9]/i.test(id))
  return 'cloud-' + (parts.join('-') || 'logs') + '.log'
}
