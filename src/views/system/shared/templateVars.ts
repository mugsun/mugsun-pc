export type Syntax = 'dollar' | 'double' | 'brace' | 'position'
type Part = 'subject' | 'content'
export interface TemplateVariable {
  name: string
  syntax: Syntax
  syntaxes: Syntax[]
}
export interface TemplateDiagnostic {
  type: 'unclosed' | 'orphan' | 'empty' | 'invalidName'
  source: Part
  position: number
  fragment: string
}
export interface TemplateToken {
  type: 'text' | 'filled' | 'missing' | 'invalid'
  text: string
  name?: string
}

export function parseTemplate(content: string, subject = '') {
  const variables = new Map<string, TemplateVariable>()
  const diagnostics: TemplateDiagnostic[] = []

  function scan(input: string, source: Part) {
    const tokens: TemplateToken[] = []
    let offset = 0
    while (offset < input.length) {
      const position = offset
      const invalid = (type: TemplateDiagnostic['type']) => {
        const fragment = input.slice(position, offset)
        diagnostics.push({ type, source, position, fragment })
        tokens.push({ type: 'invalid', text: fragment })
      }
      if (input[offset] === '}') {
        offset += input.startsWith('}}', offset) ? 2 : 1
        invalid('orphan')
        continue
      }
      const dollar = input.startsWith('${', offset)
      if (!dollar && input[offset] !== '{') {
        do {
          offset++
        } while (
          offset < input.length &&
          input[offset] !== '{' &&
          input[offset] !== '}' &&
          !input.startsWith('${', offset)
        )
        tokens.push({ type: 'text', text: input.slice(position, offset) })
        continue
      }
      const double = input.startsWith('{{', offset)
      const closing = double ? '}}' : '}'
      offset += double || dollar ? 2 : 1
      const start = offset
      // 不吞掉下一行或下一个有效变量，便于输入过程中恢复解析。
      while (
        offset < input.length &&
        !/[{}\r\n]/.test(input[offset]) &&
        !input.startsWith('${', offset)
      )
        offset++
      const name = input.slice(start, offset).trim()
      if (!input.startsWith(closing, offset)) {
        if (input[offset] === '}') offset++
        invalid('unclosed')
        continue
      }
      offset += closing.length
      if (!name || !/^[\p{L}\p{N}_.$-]+$/u.test(name)) {
        invalid(name ? 'invalidName' : 'empty')
        continue
      }
      const syntax: Syntax = dollar
        ? 'dollar'
        : double
          ? 'double'
          : /^\d+$/.test(name)
            ? 'position'
            : 'brace'
      const known = variables.get(name)
      if (!known) variables.set(name, { name, syntax, syntaxes: [syntax] })
      else if (!known.syntaxes.includes(syntax)) known.syntaxes.push(syntax)
      tokens.push({ type: 'missing', text: input.slice(position, offset), name })
    }
    return tokens
  }

  const title = scan(subject, 'subject')
  const body = scan(content, 'content')
  return { subject: title, content: body, variables: [...variables.values()], diagnostics }
}

// 样本值只替换一次，不再解析其中的占位符或 HTML。
export function renderTemplate(
  parsed: ReturnType<typeof parseTemplate>,
  samples: ReadonlyMap<string, string>
) {
  function render(tokens: TemplateToken[]) {
    const parts = tokens.map((token): TemplateToken => {
      const value = token.name && samples.get(token.name)
      return value ? { ...token, type: 'filled', text: value } : token
    })
    return { tokens: parts, text: parts.map((part) => part.text).join('') }
  }
  return { subject: render(parsed.subject), content: render(parsed.content) }
}
