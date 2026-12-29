import { readFileSync } from 'node:fs'
import { resolve } from 'node:path'
import { describe, expect, it } from 'vitest'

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

  it('语言切换：header / auth-top-bar / userStore 先 await setAppLocale 再更新 document.title，杜绝中英混帧与标题滞后', () => {
    const headerSrc = read('src/components/core/layouts/art-header-bar/index.vue')
    const authTopBarSrc = read('src/components/core/views/login/AuthTopBar.vue')
    const userStoreSrc = read('src/store/modules/user.ts')
    const routerUtilSrc = read('src/utils/router.ts')

    expect(headerSrc).toContain('setAppLocale')
    expect(headerSrc).toContain('loadElementLocale')
    expect(authTopBarSrc).toContain('setAppLocale')
    expect(userStoreSrc).toContain('setAppLocale')
    // setPageTitle 立即更新 document.title，不延迟 150ms 留陈旧标题
    expect(routerUtilSrc).not.toContain('setTimeout(')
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
