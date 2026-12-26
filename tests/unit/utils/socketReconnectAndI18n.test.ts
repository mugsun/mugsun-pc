import fs from 'node:fs'
import path from 'node:path'
import { describe, expect, it, vi } from 'vitest'
import zh from '@/locales/langs/zh.json'
import en from '@/locales/langs/en.json'

vi.mock('@/locales', () => ({ $t: (k: string) => k }))
vi.mock('@/router', () => ({ router: { push: vi.fn() } }))
vi.mock('@/store/modules/user', () => ({
  useUserStore: () => ({ accessToken: '', getUserInfo: {}, logOut: vi.fn() })
}))
vi.mock('@/store/modules/message', () => ({
  useMessageStore: () => ({ refreshUnread: vi.fn() })
}))
vi.mock('@/utils/http', () => ({ default: { post: vi.fn() } }))

const socketModule = await import('@/utils/socket')

describe('WebSocket 重连随机抖动与通知国际化', () => {
  it('导出 computeReconnectDelay 且包含随机抖动（防滚动重启惊群）并受最大延迟封顶', () => {
    const compute = (socketModule as any).computeReconnectDelay as
      | ((attempt: number, rand?: number) => number)
      | undefined
    expect(typeof compute).toBe('function')

    const low = compute!(2, 0)
    const high = compute!(2, 1)
    expect(high).toBeGreaterThan(low)
    expect(compute!(10, 1)).toBeLessThanOrEqual(30_000)
    expect(compute!(1, 0)).toBeGreaterThanOrEqual(1_000)
  })

  it('socket/index.ts 禁止在 ElNotification 中硬编码中文文案，且中英语言包均包含 socket 键', () => {
    const src = fs.readFileSync(path.resolve(process.cwd(), 'src/utils/socket/index.ts'), 'utf8')
    expect(src).not.toContain("'新消息提醒'")
    expect(src).not.toContain("'公告通知'")
    expect(src).not.toContain("'强制下线'")
    expect(src).not.toContain('您的账号已被管理员强制下线')

    const zhSocket = (zh as any).socket
    const enSocket = (en as any).socket
    expect(zhSocket).toBeDefined()
    expect(enSocket).toBeDefined()
    for (const k of [
      'newMessageTitle',
      'newMessageDefault',
      'newNoticeTitle',
      'newNoticeDefault',
      'forceOfflineTitle',
      'forceOfflineDefault'
    ]) {
      expect(typeof zhSocket?.[k]).toBe('string')
      expect(typeof enSocket?.[k]).toBe('string')
      expect(/[\u4e00-\u9fff]/.test(enSocket?.[k] || '')).toBe(false)
    }
  })
})
