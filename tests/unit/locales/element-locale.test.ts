import { readFileSync } from 'node:fs'
import { resolve } from 'node:path'
import { describe, expect, it, vi } from 'vitest'
import { dayjs } from 'element-plus'
import en from 'element-plus/es/locale/lang/en'
import zhCn from 'element-plus/es/locale/lang/zh-cn'
import { elementLocale, syncRuntimeLocale } from '@/locales/element'

// 只测映射，不拉起真实 store（它依赖构建期常量）
vi.mock('@/store/modules/user', () => ({ useUserStore: () => ({ language: 'zh' }) }))

const src = (f: string) => readFileSync(resolve(__dirname, '../../..', f), 'utf8')

describe('Element Plus 自带文案的 locale', () => {
  it('界面语言映射到 Element Plus locale', () => {
    expect(elementLocale('en')).toBe(en)
    expect(elementLocale('zh')).toBe(zhCn)
  })

  it('syncRuntimeLocale 同步 dayjs（中文周一为一周起始）与 html lang', () => {
    syncRuntimeLocale('zh')
    expect(dayjs.locale()).toBe('zh-cn')
    const zhLocale = (
      dayjs().locale('zh-cn') as unknown as { $locale(): { weekStart?: number } }
    ).$locale()
    expect(zhLocale.weekStart).toBe(1)
    if (typeof document !== 'undefined') expect(document.documentElement.lang).toBe('zh-CN')

    syncRuntimeLocale('en')
    expect(dayjs.locale()).toBe('en')
    if (typeof document !== 'undefined') expect(document.documentElement.lang).toBe('en')

    syncRuntimeLocale('zh')
  })

  it('主应用和 AI 抽屉的独立 app 都走同一份 bindElementLocale', () => {
    expect(src('src/main.ts')).toMatch(/bindElementLocale\(app\)/)
    const plugin = src('modules/ai/plugin.ts')
    expect(plugin).toMatch(/from '@\/locales\/element'/)
    expect(plugin).toMatch(/bindElementLocale\(drawerApp\)/)
    // 不在插件里另写一份映射
    expect(plugin).not.toMatch(/element-plus\/es\/locale\/lang/)
  })
})
