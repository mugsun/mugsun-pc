import { RoutesAlias } from '@/router/routesAlias'

/** 仅允许站内绝对路径，拒绝数组、协议 URL、协议相对 URL 和登录页自循环。 */
export function resolveSafeRedirect(value: unknown, fallback = '/'): string {
  if (typeof value !== 'string' || !value || !value.startsWith('/') || value.startsWith('//')) {
    return fallback
  }
  if (/^[\\/]?(?:[a-z][a-z\d+.-]*:|\\)/i.test(value)) return fallback

  try {
    const parsed = new URL(value, 'http://mugsun.local')
    // 与路由默认的大小写、尾斜杠匹配规则保持一致。
    const path = parsed.pathname.replace(/\/+$/, '').toLowerCase()
    if (parsed.origin !== 'http://mugsun.local' || path === RoutesAlias.Login.toLowerCase()) {
      return fallback
    }
  } catch {
    return fallback
  }
  return value
}
