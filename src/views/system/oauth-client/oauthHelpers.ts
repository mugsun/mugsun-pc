export type OAuthKind = 'grant' | 'scope'
export type OAuthList = string | readonly string[] | null | undefined

type TagType = 'primary' | 'success' | 'warning' | 'danger' | 'info'

function tagType(value: string, kind: OAuthKind): TagType {
  if (kind === 'grant') {
    if (value === 'client_credentials') return 'warning'
    if (value === 'authorization_code') return 'primary'
    if (value === 'refresh_token') return 'success'
  } else {
    if (/(^|[:.])write$/i.test(value)) return 'warning'
    if (/(^|[:.])read$/i.test(value)) return 'success'
    if (value === '*') return 'danger'
  }
  return 'info'
}

export function parseOAuthTokens(raw: OAuthList, kind: OAuthKind, limit = 2) {
  const source = typeof raw === 'string' ? raw : (raw?.join(',') ?? '')
  const all = [...new Set(source.split(/[,\s]+/).filter(Boolean))]
  const visible = all.slice(0, Math.max(0, limit)).map((text) => ({
    text,
    type: tagType(text, kind)
  }))
  const overflow = all.length - visible.length
  return { all, visible, overflow, summary: overflow ? `+${overflow}` : '' }
}
