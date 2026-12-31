import DOMPurify from 'dompurify'

export interface Heading {
  id: string
  title: string
  level: number
  children: Heading[]
}

export function buildDocOutline(html: string) {
  const fragment = DOMPurify.sanitize(html, {
    RETURN_DOM_FRAGMENT: true,
    USE_PROFILES: { html: true },
    ALLOW_DATA_ATTR: false,
    FORBID_TAGS: [
      'style',
      'form',
      'input',
      'button',
      'textarea',
      'select',
      'iframe',
      'object',
      'embed'
    ],
    FORBID_ATTR: ['style', 'name', 'id', 'srcset', 'autofocus']
  })
  if (!fragment) throw new TypeError('Invalid document')
  const headings: Heading[] = []
  const tree: Heading[] = []
  const stack: Heading[] = []
  const ids = new Set<string>()
  for (const element of Array.from(fragment.querySelectorAll('h1,h2,h3,h4'))) {
    const title = element.textContent?.trim().replace(/\s+/g, ' ')
    if (!title) continue
    const level = Number(element.tagName.slice(1))
    const slug = title
      .toLowerCase()
      .replace(/[^\p{L}\p{N}]+/gu, '-')
      .replace(/^-|-$/g, '')
      .slice(0, 64)
    const base = 'help-toc-' + (slug || 'heading')
    let id = base
    let n = 1
    while (ids.has(id)) id = base + '-' + ++n
    ids.add(id)
    element.id = id
    element.setAttribute('data-toc-id', id)
    const entry: Heading = { id, title, level, children: [] }
    while (stack.length && stack[stack.length - 1].level >= level) stack.pop()
    const siblings = stack.length ? stack[stack.length - 1].children : tree
    siblings.push(entry)
    stack.push(entry)
    headings.push(entry)
  }
  return { fragment, tree, headings }
}

export function splitHighlightSegments(text: string, keyword: string) {
  const term = keyword.trim()
  if (!term) return [{ text, match: false }]
  const expression = new RegExp('(' + term.replace(/[.*+?^$()|[\]{}\\]/g, '\\$&') + ')', 'gi')
  return text
    .split(expression)
    .map((part, index) => ({ text: part, match: index % 2 === 1 }))
    .filter((part) => part.text.length > 0)
}
