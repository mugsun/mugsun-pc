import fs from 'node:fs'
import path from 'node:path'
import { describe, expect, it } from 'vitest'

const root = path.resolve(__dirname, '../../..')
const read = (rel: string) => fs.readFileSync(path.join(root, rel), 'utf8')

describe('路由守卫 Vue Router 5 规范与认证页细节回归守卫', () => {
  it('beforeEach.ts 不再使用已废弃的 3 参数 next() 回调（消除 VUE_ROUTER_R0025 警告）', () => {
    const src = read('src/router/guards/beforeEach.ts')
    expect(src).not.toContain('NavigationGuardNext')
    expect(src).not.toMatch(/\bnext\s*\(/)
  })

  it('main.ts 在 initRouter(app) 之前完成 initLocale 与离线图标加载（杜绝首屏 document.title 落回 key）', () => {
    const src = read('src/main.ts')
    const localeIdx = src.indexOf('initLocale(')
    const routerIdx = src.indexOf('initRouter(app)')
    expect(localeIdx).toBeGreaterThan(-1)
    expect(routerIdx).toBeGreaterThan(-1)
    expect(localeIdx).toBeLessThan(routerIdx)
  })

  it('register 页 validatePassword 触发 confirmPassword 联动校验时必须吞掉预期校验拒绝对象', () => {
    const src = read('src/views/auth/register/index.vue')
    expect(src).toMatch(/validateField\(\s*['"]confirmPassword['"]\s*\)\.catch\s*\(/)
  })

  it('login 页切换账号/短信模式时清除旧校验红字，且登录请求不弹重复全局 toast', () => {
    const loginVue = read('src/views/auth/login/index.vue')
    const switchBlock = loginVue.slice(
      loginVue.indexOf('const switchLoginType'),
      loginVue.indexOf('const handleTabKeydown')
    )
    expect(switchBlock).toContain('formRef.value?.clearValidate()')
    expect(switchBlock).toContain('smsFormRef.value?.clearValidate()')

    const authApi = read('src/api/auth.ts')
    const fetchLoginBlock = authApi.slice(
      authApi.indexOf('export function fetchLogin'),
      authApi.indexOf('export function fetchTwoFactor')
    )
    const fetchSmsLoginBlock = authApi.slice(
      authApi.indexOf('export function fetchSmsLogin'),
      authApi.indexOf('export function fetchSocialRender')
    )
    expect(fetchLoginBlock).toContain('showErrorMessage: false')
    expect(fetchSmsLoginBlock).toContain('showErrorMessage: false')
  })

  it('social-callback 页在组件卸载时清理自动跳转定时器，避免手动返回后二次跳走', () => {
    const src = read('src/views/auth/social-callback/index.vue')
    expect(src).toContain('onUnmounted')
    expect(src).toContain('clearTimeout')
  })

  it('注册页密码不一致校验文案不使用半角英文感叹号', () => {
    const zh = JSON.parse(read('src/locales/langs/zh.json'))
    expect(zh.register.rule.passwordMismatch).not.toContain('!')
  })
})
