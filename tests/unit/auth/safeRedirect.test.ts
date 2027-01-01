import { describe, expect, it } from 'vitest'
import { resolveSafeRedirect } from '@/utils/security/safeRedirect'

describe('登录回跳地址安全归一化', () => {
  it('保留站内路径和查询串', () => {
    expect(resolveSafeRedirect('/dashboard/console?tab=home')).toBe('/dashboard/console?tab=home')
  })

  it.each([
    undefined,
    [' /dashboard/console '],
    'https://evil.example.test/steal',
    '//evil.example.test/steal',
    'javascript:alert(1)',
    '/auth/login',
    '/Auth/Login/',
    '/auth/login/?redirect=/orders',
    '/auth/login?redirect=/dashboard/console'
  ])('拒绝不安全或自循环值 %s', (value) => {
    expect(resolveSafeRedirect(value)).toBe('/')
  })
})
