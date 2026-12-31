import { sanitizeMarkdown } from '../gen/genHelpers'

export interface ConversationMessage {
  role: string
  content: string
  time: string
}

function text(value: unknown) {
  return typeof value === 'string' || typeof value === 'number' ? String(value) : ''
}

export function conversationMessages(detail: unknown): ConversationMessage[] {
  const data = detail && typeof detail === 'object' ? (detail as Record<string, unknown>) : {}
  const rows = Array.isArray(detail) ? detail : (data.messages ?? data.records)
  if (!Array.isArray(rows)) return []
  return rows.flatMap((row: unknown) => {
    if (!row || typeof row !== 'object') return []
    const item = row as Record<string, unknown>
    return [
      {
        role: text(item.role),
        content: text(item.content),
        time: text(
          item.createTime ?? item.createdAt ?? item.sendTime ?? item.timestamp ?? item.time
        )
      }
    ]
  })
}

export function filterMessages(messages: readonly ConversationMessage[], keyword: string) {
  const term = keyword.trim().toLowerCase()
  return term
    ? messages.filter(
        (m) => m.content.toLowerCase().includes(term) || m.role.toLowerCase().includes(term)
      )
    : messages
}

function header(value: string) {
  return (
    sanitizeMarkdown(value)
      .replace(/\s+/g, ' ')
      .replace(/[\\*_#[\]`!|]/g, '\\$&')
      .trim() || '—'
  )
}

export function exportConversationMarkdown(
  messages: readonly ConversationMessage[],
  title: string
): string {
  const sections = messages.map(({ role, time, content }) => {
    // Indent each line as literal Markdown code. Untrusted messages cannot end a fence,
    // add a new heading, or cause a Markdown viewer to resolve remote images.
    const body = sanitizeMarkdown(content)
      .split('\n')
      .map((line) => '    ' + line)
      .join('\n')
    return `## ${header(role)} · ${header(time)}\n\n${body}`
  })
  return [`# ${header(title)}`, ...sections].join('\n\n') + '\n'
}
