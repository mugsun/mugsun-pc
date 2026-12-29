import { shallowReactive, watch, type App } from 'vue'
import { dayjs, provideGlobalConfig } from 'element-plus'
import type { Language } from 'element-plus/es/locale'
import { useUserStore } from '@/store/modules/user'

/**
 * 向 Element Plus 复用的 dayjs 注册 zh-cn 语言包（与 dayjs/locale/zh-cn 一致，关键为 weekStart: 1）：
 * ElDatePicker / ElCalendar 读取 dayjs locale 的 weekStart，未注册时会回退到 en（周日起始）。
 */
const DAYJS_ZH_CN = {
  name: 'zh-cn',
  weekdays: '星期日_星期一_星期二_星期三_星期四_星期五_星期六'.split('_'),
  weekdaysShort: '周日_周一_周二_周三_周四_周五_周六'.split('_'),
  weekdaysMin: '日_一_二_三_四_五_六'.split('_'),
  months: '一月_二月_三月_四月_五月_六月_七月_八月_九月_十月_十一月_十二月'.split('_'),
  monthsShort: '1月_2月_3月_4月_5月_6月_7月_8月_9月_10月_11月_12月'.split('_'),
  ordinal: (n: number, period?: string) => (period === 'W' ? `${n}周` : `${n}日`),
  weekStart: 1,
  yearStart: 4,
  formats: {
    LT: 'HH:mm',
    LTS: 'HH:mm:ss',
    L: 'YYYY/MM/DD',
    LL: 'YYYY年M月D日',
    LLL: 'YYYY年M月D日Ah点mm分',
    LLLL: 'YYYY年M月D日ddddAh点mm分'
  },
  relativeTime: {
    future: '%s内',
    past: '%s前',
    s: '几秒',
    m: '1 分钟',
    mm: '%d 分钟',
    h: '1 小时',
    hh: '%d 小时',
    d: '1 天',
    dd: '%d 天',
    M: '1 个月',
    MM: '%d 个月',
    y: '1 年',
    yy: '%d 年'
  }
}
dayjs.locale(DAYJS_ZH_CN, undefined, true)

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

/** 同步 dayjs 全局语言（中文下周一为一周起始）与 <html lang> 属性 */
export function syncRuntimeLocale(lang: string): void {
  const isEn = lang === 'en'
  dayjs.locale(isEn ? 'en' : 'zh-cn')
  if (typeof document !== 'undefined' && document.documentElement) {
    document.documentElement.lang = isEn ? 'en' : 'zh-CN'
  }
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
    syncRuntimeLocale(key)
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
