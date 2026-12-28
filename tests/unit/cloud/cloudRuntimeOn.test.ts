import { describe, expect, it } from 'vitest'
import { isCloudRuntimeOn } from '@/modules/flags'

describe('isCloudRuntimeOn：构建期开关 && /auth/info 的 cloudEnabled', () => {
  it('构建开关开 + cloudEnabled:true → 显示', () => {
    expect(isCloudRuntimeOn({ cloudEnabled: true }, true)).toBe(true)
  })

  it('cloudEnabled:false → 不显示', () => {
    expect(isCloudRuntimeOn({ cloudEnabled: false }, true)).toBe(false)
  })

  it('cloudEnabled 缺失 / undefined / 用户信息为空 → 当作 false（单体版默认隐藏）', () => {
    expect(isCloudRuntimeOn({}, true)).toBe(false)
    expect(isCloudRuntimeOn({ cloudEnabled: undefined }, true)).toBe(false)
    expect(isCloudRuntimeOn(null, true)).toBe(false)
    expect(isCloudRuntimeOn(undefined, true)).toBe(false)
  })

  it('构建开关关（代码不在包里）→ 即使 cloudEnabled:true 也不显示', () => {
    expect(isCloudRuntimeOn({ cloudEnabled: true }, false)).toBe(false)
  })
})
