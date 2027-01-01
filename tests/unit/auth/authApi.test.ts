import { describe, expect, it, vi } from 'vitest'

const hoisted = vi.hoisted(() => ({ get: vi.fn() }))
vi.mock('@/utils/http', () => ({ default: { get: hoisted.get } }))
vi.mock('@/locales', () => ({ default: {}, $t: (key: string) => key }))

import { fetchGetUserInfo } from '@/api/auth'
import { fetchGetMenuList } from '@/api/system-manage'

describe('认证 API 路由初始化请求', () => {
  it('用户信息请求跳过路由切换批量取消', () => {
    fetchGetUserInfo()
    expect(hoisted.get).toHaveBeenCalledWith({ url: '/api/auth/info', skipCancel: true })
  })

  it('菜单请求和身份请求一样跳过路由切换批量取消', () => {
    fetchGetMenuList()
    expect(hoisted.get).toHaveBeenCalledWith({ url: '/api/v3/system/menus', skipCancel: true })
  })
})
