/**
 * 国际化配置
 *
 * 基于 vue-i18n 实现的多语言国际化解决方案。
 * 支持中文和英文切换，自动从本地存储恢复用户的语言偏好。
 *
 * ## 主要功能
 *
 * - 多语言支持 - 支持中文（简体）和英文两种语言
 * - 语言切换 - 运行时动态切换语言，无需刷新页面
 * - 持久化存储 - 自动保存和恢复用户的语言偏好
 * - 全局注入 - 在任何组件中都可以使用 $t 函数进行翻译
 * - 类型安全 - 提供 TypeScript 类型支持
 *
 * ## 支持的语言
 *
 * - zh: 简体中文
 * - en: English
 *
 * @module locales
 */

import { isRef, watch } from 'vue'
import { createI18n } from 'vue-i18n'
import type { I18n, I18nOptions, LocaleMessageValue, VueMessageType } from 'vue-i18n'
import { LanguageEnum } from '@/enums/appEnum'
import { getSystemStorage } from '@/utils/storage'
import { StorageKeyManager } from '@/utils/storage/storage-key-manager'

export { LanguageEnum }

type LocaleMessages = Record<string, LocaleMessageValue<VueMessageType>>

/**
 * 存储键管理器实例
 */
const storageKeyManager = new StorageKeyManager()

/**
 * 语言包按需动态加载器
 */
const localeLoaders: Record<LanguageEnum, () => Promise<{ default: LocaleMessages }>> = {
  [LanguageEnum.ZH]: () => import('./langs/zh.json'),
  [LanguageEnum.EN]: () => import('./langs/en.json')
}

const loadedLocales = new Set<LanguageEnum>()
const pendingLocaleLoads = new Map<LanguageEnum, Promise<LocaleMessages>>()
let localeApplySeq = 0

const normalizeLanguage = (lang?: string): LanguageEnum => {
  return lang === LanguageEnum.EN ? LanguageEnum.EN : LanguageEnum.ZH
}

/**
 * 语言选项列表
 * 用于语言切换下拉框
 */
export const languageOptions = [
  { value: LanguageEnum.ZH, label: '简体中文' },
  { value: LanguageEnum.EN, label: 'English' }
]

/**
 * 从存储中获取语言设置
 * @returns 语言设置，如果获取失败则返回默认语言
 */
export const getDefaultLanguage = (): LanguageEnum => {
  // 尝试从版本化的存储中获取语言设置
  try {
    const storageKey = storageKeyManager.getStorageKey('user')
    const userStore = localStorage.getItem(storageKey)

    if (userStore) {
      const { language } = JSON.parse(userStore)
      if (language && Object.values(LanguageEnum).includes(language)) {
        return language
      }
    }
  } catch (error) {
    console.warn('[i18n] 从版本化存储获取语言设置失败:', error)
  }

  // 尝试从系统存储中获取语言设置
  try {
    const sys = getSystemStorage()
    if (sys) {
      const { user } = JSON.parse(sys)
      if (user?.language && Object.values(LanguageEnum).includes(user.language)) {
        return user.language
      }
    }
  } catch (error) {
    console.warn('[i18n] 从系统存储获取语言设置失败:', error)
  }

  // 返回默认语言
  console.debug('[i18n] 使用默认语言:', LanguageEnum.ZH)
  return LanguageEnum.ZH
}

/**
 * i18n 配置选项（初始 messages 为空，由 initLocale / loadLocaleMessages 按需加载）
 */
const i18nOptions: I18nOptions = {
  locale: getDefaultLanguage(),
  legacy: false,
  globalInjection: true,
  fallbackLocale: LanguageEnum.ZH,
  messages: {}
}

/**
 * i18n 实例
 */
const i18n: I18n = createI18n(i18nOptions)

if (import.meta.env.MODE === 'test') {
  const seed = (
    globalThis as typeof globalThis & {
      __MUGSUN_TEST_LOCALES__?: { zh?: LocaleMessages; en?: LocaleMessages }
    }
  ).__MUGSUN_TEST_LOCALES__
  if (seed?.zh) {
    i18n.global.setLocaleMessage(LanguageEnum.ZH, seed.zh)
    loadedLocales.add(LanguageEnum.ZH)
  }
  if (seed?.en) {
    i18n.global.setLocaleMessage(LanguageEnum.EN, seed.en)
    loadedLocales.add(LanguageEnum.EN)
  }
}

const applyLocale = (lang: LanguageEnum): void => {
  if (isRef(i18n.global.locale)) {
    i18n.global.locale.value = lang
  } else {
    i18n.global.locale = lang
  }
}

/**
 * 按需加载并缓存指定语言包，同时注册到 vue-i18n 实例
 */
export async function loadLocaleMessages(lang: LanguageEnum): Promise<LocaleMessages> {
  const target = normalizeLanguage(lang)
  if (loadedLocales.has(target)) {
    return i18n.global.getLocaleMessage(target) as LocaleMessages
  }

  const inFlight = pendingLocaleLoads.get(target)
  if (inFlight) {
    return inFlight
  }

  const promise = localeLoaders[target]()
    .then((mod) => {
      const msgs = mod.default
      i18n.global.setLocaleMessage(target, msgs)
      loadedLocales.add(target)
      return msgs
    })
    .finally(() => {
      pendingLocaleLoads.delete(target)
    })

  pendingLocaleLoads.set(target, promise)
  return promise
}

/**
 * 应用启动前初始化并加载目标语言包，保证首屏零闪烁、零未翻译 key
 */
export async function initLocale(lang?: LanguageEnum): Promise<LanguageEnum> {
  const target = normalizeLanguage(lang ?? getDefaultLanguage())
  const mine = ++localeApplySeq
  await loadLocaleMessages(target)
  if (mine === localeApplySeq) applyLocale(target)
  return target
}

/**
 * 切换应用语言：先加载目标语言包，再更新当前 locale
 */
export async function setAppLocale(lang: LanguageEnum): Promise<LanguageEnum> {
  const target = normalizeLanguage(lang)
  const mine = ++localeApplySeq
  await loadLocaleMessages(target)
  if (mine === localeApplySeq) applyLocale(target)
  return target
}

// 兼容直接修改 locale.value 的既有调用方，确保目标语言包会被自动懒加载
if (isRef(i18n.global.locale)) {
  watch(i18n.global.locale, (nextLocale) => {
    const target = normalizeLanguage(nextLocale)
    if (!loadedLocales.has(target)) {
      void loadLocaleMessages(target)
    }
  })
}

/**
 * 翻译函数类型
 */
interface Translation {
  (key: string): string
  (key: string, named: Record<string, unknown>): string
  (key: string, named: Record<string, unknown>, options: { plural: number }): string
}

/**
 * 全局翻译函数
 * 可在任何地方使用，无需导入 useI18n
 */
export const $t = i18n.global.t as Translation

export default i18n
