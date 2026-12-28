import { shallowReactive, watch, type App } from 'vue'
import { provideGlobalConfig } from 'element-plus'
import type { Language } from 'element-plus/es/locale'
import { useUserStore } from '@/store/modules/user'

/** Element Plus 弹层的 z-index 起算值：App.vue 的 ConfigProvider 和组件树外的全局配置必须是同一个数 */
export const ELEMENT_Z_INDEX = 3000

type ElementLangKey = 'zh' | 'en'

const normalizeElementLang = (lang: string): ElementLangKey => (lang === 'en' ? 'en' : 'zh')

const localeCache = shallowReactive<Partial<Record<ElementLangKey, Language>>>({})
const pendingLoads = new Map<ElementLangKey, Promise<Language>>()

if (import.meta.env.MODE === 'test') {
  const seed = (
    globalThis as typeof globalThis & {
      __MUGSUN_TEST_LOCALES__?: { elZh?: Language; elEn?: Language }
    }
  ).__MUGSUN_TEST_LOCALES__
  if (seed?.elZh) localeCache.zh = seed.elZh
  if (seed?.elEn) localeCache.en = seed.elEn
}

const elementLocaleLoaders: Record<ElementLangKey, () => Promise<{ default: Language }>> = {
  zh: () => import('element-plus/es/locale/lang/zh-cn'),
  en: () => import('element-plus/es/locale/lang/en')
}

/** 按需动态加载并缓存 Element Plus 自带文案 locale */
export async function loadElementLocale(lang: string): Promise<Language> {
  const key = normalizeElementLang(lang)
  const cached = localeCache[key]
  if (cached) return cached

  const inFlight = pendingLoads.get(key)
  if (inFlight) return inFlight

  const promise = elementLocaleLoaders[key]()
    .then((mod) => {
      localeCache[key] = mod.default
      return mod.default
    })
    .finally(() => {
      pendingLoads.delete(key)
    })

  pendingLoads.set(key, promise)
  return promise
}

/** 界面语言 → 已加载的 Element Plus 自带文案的 locale（主应用与 AI 抽屉共用这一份映射） */
export function elementLocale(lang: string): Language | undefined {
  const key = normalizeElementLang(lang)
  return localeCache[key] ?? localeCache.zh
}

/**
 * 给一个 Vue app 写入 Element Plus 的 app 级全局配置（locale + 弹层 z-index），并跟随用户语言切换。
 * MessageBox / Message / Notification 渲染在组件树外，不读 App.vue 的 ConfigProvider，所以要走 provideGlobalConfig。
 * provideGlobalConfig 每次整份替换全局配置：少了 zIndex，这些弹层会按默认的 2000 起算，
 * 落到按 ELEMENT_Z_INDEX 起算的对话框下面，提示和确认框被对话框盖住。
 * 依赖：调用前 pinia 必须已经激活（主应用 initStore 里 setActivePinia），这里直接 useUserStore()。
 */
export function bindElementLocale(app: App): void {
  const userStore = useUserStore()
  const applyConfig = (lang: string) => {
    const locale = elementLocale(lang)
    provideGlobalConfig(
      locale ? { locale, zIndex: ELEMENT_Z_INDEX } : { zIndex: ELEMENT_Z_INDEX },
      app,
      true
    )
  }
  const ensureAndApply = (lang: string) => {
    const key = normalizeElementLang(lang)
    applyConfig(key)
    if (!localeCache[key]) {
      void loadElementLocale(key).then(() => {
        if (normalizeElementLang(userStore.language) === key) {
          applyConfig(key)
        }
      })
    }
  }
  ensureAndApply(userStore.language)
  watch(
    () => userStore.language,
    (lang) => ensureAndApply(lang)
  )
}
