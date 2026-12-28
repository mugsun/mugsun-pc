import zhMessages from '@/locales/langs/zh.json'
import enMessages from '@/locales/langs/en.json'
import zhCn from 'element-plus/es/locale/lang/zh-cn'
import en from 'element-plus/es/locale/lang/en'

interface TestLocaleSeed {
  zh: Record<string, unknown>
  en: Record<string, unknown>
  elZh: typeof zhCn
  elEn: typeof en
}

// 仅预加载纯语言包数据，避免在 setupFiles 阶段提前加载 @/locales、@/store 等模块
// 而破坏各单测文件顶部的 vi.mock(...) 隔离。
;(
  globalThis as typeof globalThis & { __MUGSUN_TEST_LOCALES__?: TestLocaleSeed }
).__MUGSUN_TEST_LOCALES__ = {
  zh: zhMessages,
  en: enMessages,
  elZh: zhCn,
  elEn: en
}
