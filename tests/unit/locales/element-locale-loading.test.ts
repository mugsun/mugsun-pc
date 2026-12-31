import { unref } from 'vue'
import { LanguageEnum as Lang } from '@/enums/appEnum'
import { afterEach, describe, expect, it, vi } from 'vitest'
import en from 'element-plus/es/locale/lang/en'
import zhCn from 'element-plus/es/locale/lang/zh-cn'

const { user, title } = vi.hoisted(() => ({
  user: {
    language: 'zh',
    setLanguage: vi.fn((lang: string) => {
      user.language = lang
    })
  },
  title: vi.fn()
}))
vi.mock('@/store/modules/user', () => ({ useUserStore: () => user }))
vi.mock('@/router', () => ({ router: { currentRoute: { value: {} } } }))
vi.mock('@/utils/router', () => ({ setPageTitle: title }))

describe('Element Plus 语言包冷启动', () => {
  it('无预置缓存时直接提供英文，中文加载期间切回英文仍使用同一个包', async () => {
    vi.stubGlobal('__MUGSUN_TEST_LOCALES__', undefined)
    try {
      vi.resetModules()
      const { elementLocale, loadElementLocale } = await import('@/locales/element')
      expect(elementLocale('en')).toBe(en)
      expect(elementLocale('zh')).toBeUndefined()
      const zh = loadElementLocale('zh')
      const fallback = loadElementLocale('zh-CN')
      expect(await loadElementLocale('en')).toBe(en)
      expect(await zh).toBe(zhCn)
      expect(await fallback).toBe(zhCn)
      expect(elementLocale('zh')).toBe(zhCn)
      expect(elementLocale('en')).toBe(en)
    } finally {
      vi.unstubAllGlobals()
      vi.resetModules()
    }
  })
})

describe('跨入口的语言切换', () => {
  afterEach(() => {
    vi.useRealTimers()
    vi.restoreAllMocks()
    vi.clearAllMocks()
    vi.unstubAllGlobals()
    vi.doUnmock('element-plus/es/locale/lang/zh-cn')
    vi.resetModules()
  })

  async function start(initial: Lang) {
    const locales = await import('@/locales')
    user.language = initial
    await locales.initLocale(initial)
    const { switchAppLanguage } = await import('@/locales/switchLocale')
    const current = () => [unref(locales.default.global.locale), user.language]
    return { locales, current, switchAppLanguage }
  }

  it.each([
    [Lang.ZH, Lang.EN],
    [Lang.EN, Lang.ZH]
  ])('%s → %s → 原语言，迟到的请求不能写入 store、标题或刷新页面', async (from, to) => {
    const { locales, current, switchAppLanguage } = await start(from)
    const gate = Promise.withResolvers<Record<string, never>>()
    vi.spyOn(locales, 'loadLocaleMessages').mockReturnValueOnce(gate.promise)
    const refresh = vi.fn()
    vi.useFakeTimers()
    const header = switchAppLanguage(to, { refresh })
    await switchAppLanguage(from)
    gate.resolve({})
    expect(await header).toBe(false)
    vi.runAllTimers()
    expect(current()).toEqual([from, from])
    expect(user.setLanguage).not.toHaveBeenCalled()
    expect(title).not.toHaveBeenCalled()
    expect(refresh).not.toHaveBeenCalled()
  })

  it('同目标并发只加载一次中文组件包，只提交最新入口', async () => {
    vi.stubGlobal('__MUGSUN_TEST_LOCALES__', undefined)
    const load = vi.fn(() => ({ default: zhCn }))
    vi.doMock('element-plus/es/locale/lang/zh-cn', load)
    const { switchAppLanguage, current } = await start(Lang.EN)
    const first = switchAppLanguage(Lang.ZH)
    const second = switchAppLanguage(Lang.ZH)
    expect(await Promise.all([first, second])).toEqual([false, true])
    expect(current()).toEqual([Lang.ZH, Lang.ZH])
    expect(load).toHaveBeenCalledTimes(1)
    expect(user.setLanguage).toHaveBeenCalledTimes(1)
    expect(title).toHaveBeenCalledTimes(1)
  })

  it('中文组件包未就绪或加载失败时保持英文，重选可成功', async () => {
    const { switchAppLanguage, current } = await start(Lang.EN)
    const element = await import('@/locales/element')
    const gate = Promise.withResolvers<typeof zhCn>()
    vi.spyOn(element, 'loadElementLocale').mockReturnValueOnce(gate.promise)
    vi.spyOn(console, 'warn').mockImplementation(() => {})
    const switching = switchAppLanguage(Lang.ZH)
    await Promise.resolve()
    expect(current()).toEqual([Lang.EN, Lang.EN])
    gate.reject(new Error('load'))
    expect(await switching).toBe(false)
    expect(current()).toEqual([Lang.EN, Lang.EN])
    expect(user.setLanguage).not.toHaveBeenCalled()
    expect(title).not.toHaveBeenCalled()
    expect(await switchAppLanguage(Lang.ZH)).toBe(true)
    expect(current()).toEqual([Lang.ZH, Lang.ZH])
  })

  it('页头、登录栏和搜索交叉切换，只执行最后一次刷新，旧失败不回退', async () => {
    const { locales, switchAppLanguage, current } = await start(Lang.ZH)
    const gate = Promise.withResolvers<Record<string, never>>()
    vi.spyOn(locales, 'loadLocaleMessages').mockReturnValueOnce(gate.promise)
    vi.useFakeTimers()
    const header = vi.fn()
    const search = vi.fn()
    const late = switchAppLanguage(Lang.EN, { refresh: header })
    await switchAppLanguage(Lang.ZH)
    await switchAppLanguage(Lang.EN, { refresh: header })
    await switchAppLanguage(Lang.ZH)
    await switchAppLanguage(Lang.EN, { refresh: search })
    gate.reject(new Error('late'))
    await late
    vi.advanceTimersByTime(50)
    expect(current()).toEqual([Lang.EN, Lang.EN])
    expect(user.setLanguage.mock.calls).toEqual([[Lang.EN], [Lang.ZH], [Lang.EN]])
    expect(title).toHaveBeenCalledTimes(3)
    expect(header).not.toHaveBeenCalled()
    expect(search).toHaveBeenCalledTimes(1)
  })
})
