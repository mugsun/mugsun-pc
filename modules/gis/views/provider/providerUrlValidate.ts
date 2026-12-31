type UrlError = 'whitespace' | 'protocol' | 'address' | 'placeholders'
type UrlWarning = 'mixedContent' | 'missingSubdomains' | 'unusedSubdomains' | 'trim'

export function validateProviderUrl(raw: string, subdomains = '', pageProtocol = '', xyz = true) {
  const errors: UrlError[] = []
  const warnings: UrlWarning[] = []
  const missing: string[] = []
  const template = raw.trim()
  // 空值由底图服务使用默认配置，连通性测试也支持不传模板。
  if (raw !== template) warnings.push('trim')
  if (template) {
    const request = template.split('#', 1)[0]
    if (/\s/.test(template)) errors.push('whitespace')
    if (!/^https?:\/\//i.test(template)) errors.push('protocol')
    else {
      try {
        const url = new URL(template.replace(/\{(?:s|[a-z0-9]-[a-z0-9])\}/gi, 'a'))
        if (
          !url.hostname ||
          /[{}]/.test(url.hostname) ||
          /^https?:\/\/\//i.test(template) ||
          template.includes('\\') ||
          url.hostname.split('.').some((part) => !part) ||
          /[{}]/.test(request.replace(/\{[-\w.]+\}/g, ''))
        ) {
          errors.push('address')
        }
        if (pageProtocol === 'https:' && url.protocol === 'http:') warnings.push('mixedContent')
      } catch {
        errors.push('address')
      }
    }
    if (xyz) {
      if (!request.includes('{z}')) missing.push('{z}')
      if (!request.includes('{x}')) missing.push('{x}')
      if (!/\{-?y\}/.test(request)) missing.push('{y} / {-y}')
      if (missing.length) errors.push('placeholders')
    }
    const hasSubdomains = subdomains.split(',').some((item) => item.trim())
    if (request.includes('{s}') && !hasSubdomains) warnings.push('missingSubdomains')
    if (!request.includes('{s}') && hasSubdomains) warnings.push('unusedSubdomains')
  }
  return { valid: !errors.length, errors, warnings, missing }
}
