import { unref } from 'vue'
import { router } from '@/router'
import { useUserStore } from '@/store/modules/user'
import { setPageTitle } from '@/utils/router'
import i18n, { applyLocale, loadLocaleMessages, type LanguageEnum } from './index'
import { loadElementLocale } from './element'

let intent = 0

/** 三个入口共享意图。加载器各自复用在途请求，只有最后一次选择可以提交或刷新。 */
export async function switchAppLanguage(
  target: LanguageEnum,
  { refresh }: { refresh?: () => void } = {}
): Promise<boolean> {
  const mine = ++intent
  const store = useUserStore()
  if (unref(i18n.global.locale) === target && store.language === target) return false

  try {
    await Promise.all([loadLocaleMessages(target), loadElementLocale(target)])
  } catch (error) {
    // 两个加载器均只预热缓存，无需写回旧值，失败后可重新选择。
    if (mine === intent) console.warn('[i18n] 语言包加载失败', error)
    return false
  }
  if (mine !== intent) return false

  applyLocale(target)
  store.setLanguage(target)
  setPageTitle(router.currentRoute.value)
  if (refresh) {
    setTimeout(() => {
      if (mine === intent) refresh()
    }, 50)
  }
  return true
}
