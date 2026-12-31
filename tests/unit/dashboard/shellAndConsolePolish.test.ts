import { readFileSync } from 'node:fs'
import { resolve } from 'node:path'
import { describe, expect, it, vi } from 'vitest'
import { createPinia, setActivePinia } from 'pinia'
import { unref } from 'vue'
import i18n, { initLocale, LanguageEnum } from '@/locales'
import * as element from '@/locales/element'
import { switchAppLanguage } from '@/locales/switchLocale'
import { useUserStore } from '@/store/modules/user'

vi.mock('@/router', () => ({
  router: { currentRoute: { value: { meta: { title: 'menus.test' } } } }
}))
vi.mock('@/router/guards/beforeEach', () => ({ resetRouterState: vi.fn() }))

const ROOT = resolve(__dirname, '../../..')
const read = (rel: string) => readFileSync(resolve(ROOT, rel), 'utf-8')

describe('Shell / Iframe / Console / Login 零闪烁与大厂细节守卫', () => {
  it('Iframe.vue：缺参或非法协议时不无限 loading，展示空态与返回首页按钮，并监听路由变化', () => {
    const src = read('src/views/outside/Iframe.vue')
    expect(src).toContain('ArtEmptyState')
    expect(src).toContain('isLoading.value = false')
    expect(src).toContain('resolveSafeIframeUrl')
    expect(src).toContain('/^https?:\\/\\//i')
    expect(src).toContain('watch(')
  })

  it('组件包尚未完成时标题与 store 保持原语言，就绪后只提交一次并立即更新标题', async () => {
    setActivePinia(createPinia())
    const user = useUserStore()
    const setLanguage = vi.spyOn(user, 'setLanguage')
    await initLocale(LanguageEnum.ZH)
    i18n.global.mergeLocaleMessage('en', { menus: { test: 'B' } })
    const previous = document.title
    document.title = 'A'
    const pending = Promise.withResolvers<Awaited<ReturnType<typeof element.loadElementLocale>>>()
    const english = await element.loadElementLocale('en')
    vi.spyOn(element, 'loadElementLocale').mockReturnValueOnce(pending.promise)
    try {
      const change = switchAppLanguage(LanguageEnum.EN)
      await Promise.resolve()
      expect([user.language, unref(i18n.global.locale), document.title]).toEqual(['zh', 'zh', 'A'])
      pending.resolve(english)
      await change
      expect([user.language, unref(i18n.global.locale)]).toEqual(['en', 'en'])
      expect(setLanguage).toHaveBeenCalledTimes(1)
      expect(document.title).toMatch(/^B - /)
    } finally {
      document.title = previous
      setActivePinia(undefined)
    }
  })

  it('三个界面入口不可绕过协调器写入业务语言或 store', () => {
    for (const file of [
      'layouts/art-header-bar/index.vue',
      'views/login/AuthTopBar.vue',
      'layouts/art-global-search/index.vue'
    ]) {
      const src = read('src/components/core/' + file)
      expect(src).toMatch(/\bswitchAppLanguage\(/)
      expect(src).not.toMatch(/locale\.value\s*=(?!=)|userStore\.setLanguage\(/)
    }
  })

  it('工作台 Console：加载期间禁止误闪空态（ArtEmptyState），且日期固定在右侧无首帧横跳 CLS', () => {
    const src = read('src/views/dashboard/console/index.vue')

    expect(src).toContain('shortcutsLoading')
    expect(src).toContain('!overviewLoading && activityEmpty')
    expect(src).toContain('!overviewLoading && pieEmpty')
    expect(src).toContain('!overviewLoading && distEmpty')
    expect(src).toContain('!shortcutsLoading && !shortcuts.length')
    expect(src).toContain('!noticeLoading && !noticeList.length')
    expect(src).toContain('!todoLoading && !todoList.length')
    // 日期始终留在 .hero-aside，不因 myLastLogin 到达而从左侧跳到右侧
    expect(src).not.toContain('const showHeroDate = computed(() => Boolean(lastLoginLine.value))')
  })

  it('登录成功提示文案：中文无硬编码英文逗号与感叹号，且用户输入时清理过期的 loginError', () => {
    const loginSrc = read('src/views/auth/login/index.vue')
    expect(loginSrc).not.toContain("`${t('login.success.message')}, ${systemName}!`")
    expect(loginSrc).toMatch(/watch\(\s*\(\)\s*=>\s*\[formData\.username/)
  })
})
