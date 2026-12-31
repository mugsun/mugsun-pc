import { readFileSync, readdirSync } from 'node:fs'
import { parse } from '@vue/compiler-sfc'
import ts from 'typescript'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import * as vue from 'vue'
import { createI18n } from 'vue-i18n'
import ElementPlus, { ElMessage } from 'element-plus'
import zh from '@/locales/langs/zh.json'
import en from '@/locales/langs/en.json'
import ConsolePage from '@/views/dashboard/console/index.vue'
import {
  calculateKpiDelta,
  isStale,
  overviewDeltas
} from '@/views/dashboard/console/composables/consoleMetrics'
import { FRESH_MS } from '@/views/dashboard/console/composables/consoleCard'
import { workbenchSummary } from '@/views/dashboard/console/workbenchUtils'
import Login from '@/views/auth/login/index.vue'
import Register from '@/views/auth/register/index.vue'
import ForgetPassword from '@/views/auth/forget-password/index.vue'
import SocialCallback from '@/views/auth/social-callback/index.vue'
import { useCapsLock } from '@/views/auth/composables/useCapsLock'
import { useLoginFlow } from '@/views/auth/login/useLoginFlow'
import type { FormInstance } from 'element-plus'
import { passwordPolicy } from '@/views/system/user-center/passwordPolicy'
import Iframe from '@/views/outside/Iframe.vue'
import { resolveSafeIframeUrl } from '@/views/outside/iframeUrlGuard'
import Forbidden from '@/views/exception/403/index.vue'
import NotFound from '@/views/exception/404/index.vue'
import ServerError from '@/views/exception/500/index.vue'
import MessageSend from '@/views/system/message-send/index.vue'
import { messageSendMetrics } from '@/views/system/message-send/messageSendMetrics'
import { notifyChannelTestFeedback } from '@/views/system/notify-channel/notifyChannelTestFeedback'
import { useChannelTest } from '@/views/system/notify-channel/useChannelTest'

const api = vi.hoisted(() => ({
  overview: vi.fn(),
  todo: vi.fn(),
  notices: vi.fn(),
  shortcuts: vi.fn(),
  changelog: vi.fn(),
  demo: vi.fn(),
  loadGate: vi.fn(),
  social: vi.fn(),
  takeFlow: vi.fn(),
  channel: vi.fn(),
  login: vi.fn(),
  smsLogin: vi.fn(),
  startSession: vi.fn(),
  send: vi.fn(),
  register: vi.fn(),
  reset: vi.fn(),
  runGate: vi.fn()
}))
const router = {
  push: vi.fn(),
  back: vi.fn(),
  replace: vi.fn(),
  go: vi.fn(),
  resolve: () => ({ matched: [] })
}
const route = vue.reactive({
  path: '/p1',
  fullPath: '/p1',
  meta: { link: '' },
  query: { source: 'v1', code: 'r1', state: 's1' },
  redirectedFrom: undefined as { fullPath: string } | undefined
})
const user = { info: {}, isLogin: false, startSession: api.startSession }
// Match the C5 form suite. Vitest's external ESM entry cannot construct the
// CommonJS async-validator export. Load the actual Element Plus CJS build.
vi.mock('element-plus', async () => {
  const { createRequire } = await import('node:module')
  return createRequire(import.meta.url)('element-plus') as typeof import('element-plus')
})
vi.mock('@/hooks/core/useFormDirtyGuard', () => ({
  useFormDirtyGuard: () => ({ markClean: vi.fn() })
}))
vi.mock('@/hooks', () => ({
  useUserSelectSearch: () => ({
    userOptions: vue.ref([{ label: 'v1', value: 's1' }]),
    userSearching: vue.ref(false),
    searchUsers: vi.fn(),
    syncSelected: vi.fn()
  })
}))
vi.mock('@/api/message', () => ({
  fetchMsgTemplateList: async () => [],
  fetchSendMessage: api.send
}))
vi.mock('vue-router', () => ({ useRouter: () => router, useRoute: () => route }))
vi.mock('@/router/core', () => ({
  IframeRouteManager: { getInstance: () => ({ findByPath: () => undefined }) }
}))
vi.mock('@/router/modules/availability', () => ({ availableModules: () => ({}) }))
vi.mock('@/hooks/core/useCommon', () => ({ useCommon: () => ({ homePath: vue.ref('/p1') }) }))
vi.mock('@/store/modules/user', () => ({ useUserStore: () => user }))
vi.mock('@/store/modules/setting', () => ({ useSettingStore: () => ({}) }))
vi.mock('@/locales', () => ({ default: {}, $t: (key: string) => key }))
vi.mock('@/config', () => ({ default: { systemInfo: { name: 'v1' } } }))
vi.mock('@/plugins/echarts', () => ({
  echarts: { init: () => ({ setOption: vi.fn(), dispose: vi.fn(), resize: vi.fn() }) }
}))
vi.mock('@/api/workbench', () => ({
  fetchWorkbenchOverview: api.overview,
  fetchWorkbenchShortcuts: api.shortcuts,
  saveWorkbenchShortcuts: vi.fn()
}))
vi.mock('@/api/system-manage', () => ({
  fetchFlowMyTodo: api.todo,
  fetchMyNoticePage: api.notices,
  fetchTenantList: async () => []
}))
vi.mock('@/api/feedback', () => ({ fetchChangelogRecent: api.changelog }))
vi.mock('@/utils/http', () => ({ default: { get: api.channel } }))
vi.mock('@/utils/sys/demo', () => ({ getDemoConfig: api.demo }))
vi.mock('@/utils/security/socialFlow', () => ({ takeSocialFlow: api.takeFlow }))
vi.mock('@/utils/gm', () => ({ encryptPassword: vi.fn(), isGmEncryptError: () => false }))
vi.mock('@/utils/captcha', () => ({ classifyCaptchaError: vi.fn() }))
vi.mock('@/hooks/core/useAuthStage', () => ({
  useAuthStage: () => ({ authLayout: 'center', authCopyright: '' })
}))
vi.mock('@/hooks/core/useCaptchaGate', () => ({
  useCaptchaGate: (scene: string) => ({
    ready: vue.ref(true),
    visible: vue.ref(false),
    tenantId: vue.ref(''),
    loadConfig: () => api.loadGate(scene),
    run: api.runGate
  }),
  isCaptchaCancelled: () => false,
  isCaptchaNotReady: () => false
}))
vi.mock('@/api/auth', () => ({
  fetchLogin: api.login,
  fetchSmsLogin: api.smsLogin,
  fetchSocialSources: async () => ({ sources: [] }),
  fetchSocialLogin: api.social,
  fetchRegister: api.register,
  fetchForgetReset: api.reset,
  fetchSocialBind: vi.fn(),
  fetchTwoFactor: vi.fn()
}))
vi.mock('@/components/core/captcha/CaptchaDialog.vue', () => ({ default: () => null }))
vi.mock('@/components/core/captcha/CaptchaConfigError.vue', () => ({ default: () => null }))
vi.mock('@/components/core/views/login/AuthBrandLogo.vue', () => ({ default: () => null }))
vi.mock('@/components/core/views/login/AuthTopBar.vue', () => ({ default: () => null }))
vi.mock('@/components/core/others/art-ambient-backdrop/index.vue', () => ({ default: () => null }))
vi.mock('@/components/core/views/exception/ArtException.vue', () => ({ default: () => null }))
vi.mock('@/components/core/text-effect/art-count-to/index.vue', () => ({
  default: ({ target }: { target: number }) => String(target)
}))

const read = (file: string) => readFileSync('src/views/' + file, 'utf8')
const labels = en.c6DashAuth
const originalHistory = window.history.state
let app: vue.App | undefined
let host: HTMLDivElement

// Vitest omits the development auto-import plugin. Mount the page with its real forms and i18n.
async function mount(page: vue.Component) {
  host = document.body.appendChild(document.createElement('div'))
  app = vue.createApp(page)
  app.use(createI18n({ legacy: false, locale: 'en', messages: { en, zh } }))
  app.use(ElementPlus)
  for (const name of ['LoginLeftView', 'AuthTopBar', 'ArtSvgIcon', 'RouterLink']) {
    app.component(name, () => null)
  }
  app.directive('ripple', {})
  app.directive('perm', {})
  app.mount(host)
  await settle()
}
function unmount() {
  app?.unmount()
  app = undefined
}
async function settle() {
  await vi.advanceTimersByTimeAsync(0)
  await vue.nextTick()
}
function find<T extends HTMLElement = HTMLElement>(selector: string) {
  const element = host.querySelector<T>(selector)
  if (!element) throw new Error('Missing element ' + selector)
  return element
}
function press(key: string, target: EventTarget = window, options: KeyboardEventInit = {}) {
  const event = new KeyboardEvent('keydown', { key, bubbles: true, cancelable: true, ...options })
  target.dispatchEvent(event)
  return event.defaultPrevented
}
async function fill(input: HTMLInputElement, value: string) {
  input.value = value
  input.dispatchEvent(new Event('input', { bubbles: true }))
  await vue.nextTick()
}

beforeEach(() => {
  vi.useFakeTimers()
  vi.setSystemTime(new Date(2026, 0, 2, 12))
  for (const key of [
    'ref',
    'shallowRef',
    'computed',
    'watch',
    'reactive',
    'nextTick',
    'onMounted',
    'onBeforeUnmount',
    'onUnmounted',
    'onActivated',
    'onDeactivated'
  ] as const) {
    vi.stubGlobal(key, vue[key])
  }
  vi.stubGlobal('useRoute', () => route)
  vi.stubGlobal('useRouter', () => router)
  vi.stubGlobal('storeToRefs', () => ({ isDark: vue.ref(false) }))
  route.meta.link = 'https://example.com/p1'
  route.fullPath = '/p1'
  route.redirectedFrom = undefined
  user.isLogin = false
  api.overview.mockResolvedValue({ userCount: 2, todoCount: 1 })
  api.shortcuts.mockResolvedValue(null)
  api.todo.mockResolvedValue([])
  api.notices.mockResolvedValue({ records: [] })
  api.changelog.mockResolvedValue([])
  api.demo.mockReturnValue({ enabled: false })
  api.takeFlow.mockReturnValue('login')
  api.runGate.mockImplementation((run: (token?: string) => Promise<unknown>) => run(undefined))
})

afterEach(() => {
  unmount()
  ElMessage.closeAll()
  window.history.replaceState(originalHistory, '')
  localStorage.removeItem('mugsun.remembered-username')
  document.body.replaceChildren()
  vi.clearAllTimers()
  vi.useRealTimers()
  vi.unstubAllGlobals()
  vi.resetAllMocks()
})

describe('Console metrics and refresh', () => {
  it.each([
    [3, 2, 'up', 1, 50, 'success'],
    [2, 3, 'down', -1, -33.3, 'danger'],
    [2, 2, 'flat', 0, 0, 'neutral'],
    [0, 0, 'flat', 0, 0, 'neutral'],
    [2, 0, 'up', 2, null, 'success'],
    [-1, 0, 'down', -1, null, 'danger'],
    [-1, -2, 'up', 1, 50, 'success'],
    [-3, -2, 'down', -1, -50, 'danger']
  ] as const)(
    'current %s vs previous %s',
    (current, previous, direction, change, percent, tone) => {
      expect(calculateKpiDelta(current, previous)).toEqual({ direction, change, percent, tone })
    }
  )

  it('does not manufacture a baseline or compare tenant scopes', () => {
    expect(calculateKpiDelta(null, 0)).toBeNull()
    expect(calculateKpiDelta(1, undefined)).toBeNull()
    expect(calculateKpiDelta(NaN, 1)).toBeNull()
    expect(calculateKpiDelta(1, Infinity)).toBeNull()
    const first = workbenchSummary({ currentTenantId: 's1', userCount: 1, todoCount: 2 })
    const second = { ...first, userCount: 2, todoCount: 1 }
    expect(overviewDeltas(first).user).toBeNull()
    expect(overviewDeltas(second, first).todo).toMatchObject({ direction: 'down', tone: 'success' })
    expect(overviewDeltas({ ...second, currentTenantId: 's2' }, first).user).toBeNull()
    expect(overviewDeltas({ ...second, tenantViewAll: true }, first).todo).toBeNull()
  })

  it('shows the oldest observation until the threshold and clears stale on R refresh', async () => {
    expect(isStale(null, FRESH_MS, FRESH_MS)).toBe(false)
    expect(isStale(0, FRESH_MS, FRESH_MS)).toBe(true)
    await mount(ConsolePage)
    expect(find('.refresh-time').textContent).toContain(new Date().toLocaleTimeString('en'))
    expect(host.querySelector('.delta-badge')).toBeNull()
    await vi.advanceTimersByTimeAsync(FRESH_MS - 1)
    expect(host.querySelector('.stale-label')).toBeNull()
    await vi.advanceTimersByTimeAsync(1)
    expect(find('.stale-label').textContent).toBe(labels.console.stale)
    api.overview.mockResolvedValueOnce({ userCount: 3, todoCount: 0 })
    expect(press('R')).toBe(true)
    await settle()
    expect(api.overview).toHaveBeenCalledTimes(2)
    expect(host.querySelector('.stale-label')).toBeNull()
    expect(find('[data-test="kpi-tile-user"] .delta-badge').textContent).toContain('50%')
    expect(find('[data-test="kpi-tile-todo"] .delta-badge--success').dataset.direction).toBe('down')
    unmount()
    expect(press('r')).toBe(false)
    expect(api.overview).toHaveBeenCalledTimes(2)
  })

  it('retries just the failed todo and changelog, including a pending double click', async () => {
    vi.spyOn(console, 'error').mockImplementation(() => {})
    api.todo.mockRejectedValueOnce(new Error('r1'))
    api.changelog.mockRejectedValueOnce(new Error('r2'))
    await mount(ConsolePage)
    expect(find('.failed-widgets').textContent).toContain(labels.console.widgets.todo)
    expect(find('.failed-widgets').textContent).toContain(labels.console.widgets.changelog)
    expect(find('[data-test="changelog-error-id"]').textContent).toBeTruthy()
    const retry = find('[data-test="retry-failed-widgets"]')
    retry.click()
    retry.click()
    await settle()
    expect(api.todo).toHaveBeenCalledTimes(2)
    expect(api.changelog).toHaveBeenCalledTimes(2)
    expect(api.overview).toHaveBeenCalledTimes(1)
    expect(api.notices).toHaveBeenCalledTimes(1)
    expect(api.shortcuts).toHaveBeenCalledTimes(1)
    expect(host.querySelector('.failed-widgets')).toBeNull()
    expect(host.querySelector('[data-test="changelog-empty"]')).not.toBeNull()
  })

  it('keeps cached observations stale when only one refresh request fails', async () => {
    await mount(ConsolePage)
    await vi.advanceTimersByTimeAsync(FRESH_MS)
    api.notices.mockRejectedValueOnce(new Error('r1'))
    press('r')
    await settle()
    expect(find('.stale-label').textContent).toContain(labels.console.stale)
    find('[data-test="retry-failed-widgets"]').click()
    await settle()
    expect(api.notices).toHaveBeenCalledTimes(3)
    expect(api.overview).toHaveBeenCalledTimes(2)
    expect(host.querySelector('.stale-label')).toBeNull()
  })

  it('ignores focused editors, nested editable nodes, modifiers, IME and repeats', async () => {
    await mount(ConsolePage)
    for (const tag of ['input', 'textarea', 'select', 'div']) {
      const editor = document.body.appendChild(document.createElement(tag))
      if (tag === 'div') {
        editor.setAttribute('contenteditable', 'true')
        editor.tabIndex = 0
      }
      editor.focus()
      expect(document.activeElement).toBe(editor)
      expect(press('r')).toBe(false)
      expect(
        press('R', tag === 'div' ? editor.appendChild(document.createElement('span')) : editor)
      ).toBe(false)
      editor.remove()
    }
    for (const name of ['ctrlKey', 'metaKey', 'altKey', 'repeat', 'isComposing']) {
      expect(press('r', window, { [name]: true })).toBe(false)
    }
    expect(api.overview).toHaveBeenCalledTimes(1)
    expect(press('r')).toBe(true)
    await settle()
    expect(api.overview).toHaveBeenCalledTimes(2)
  })
})

describe('Authentication forms', () => {
  it('reads the CapsLock modifier and resets safely on blur', () => {
    const caps = useCapsLock()
    expect(caps.capsLockOn.value).toBe(false)
    const event = new KeyboardEvent('keydown')
    const state = vi.spyOn(event, 'getModifierState').mockReturnValue(true)
    caps.updateCapsLock(event)
    expect(state).toHaveBeenCalledWith('CapsLock')
    expect(caps.capsLockOn.value).toBe(true)
    caps.resetCapsLock()
    expect(caps.capsLockOn.value).toBe(false)
    caps.updateCapsLock(new Event('keyup'))
    expect(caps.capsLockOn.value).toBe(false)
  })

  it('locks account submissions during validation and while the request is pending', async () => {
    const validate = Promise.withResolvers<boolean>()
    const request = Promise.withResolvers<{ token: string; refreshToken?: string }>()
    api.login.mockReturnValue(request.promise)
    let flow: ReturnType<typeof useLoginFlow> | undefined
    const flowApp = vue.createApp({
      setup() {
        flow = useLoginFlow(
          { username: 'v1', password: 's1', tenantId: '', rememberPassword: false },
          vi.fn(),
          'v1'
        )
        return () => null
      }
    })
    flowApp.use(createI18n({ legacy: false, locale: 'en', messages: { en, zh } }))
    flowApp.mount(document.body.appendChild(document.createElement('div')))
    try {
      flow!.formRef.value = {
        validate: vi.fn(() => validate.promise)
      } as unknown as FormInstance
      const first = flow!.handleSubmit()
      const second = flow!.handleSubmit()
      expect(flow!.loading.value).toBe(true)
      validate.resolve(true)
      await vi.waitFor(() => expect(api.login).toHaveBeenCalledOnce())
      expect(flow!.loading.value).toBe(true)
      await second
      request.resolve({ token: 'v1', refreshToken: 's1' })
      await first
      expect(flow!.loading.value).toBe(false)
    } finally {
      flowApp.unmount()
    }
  })

  it('locks SMS submissions during validation and while the request is pending', async () => {
    const validate = Promise.withResolvers<boolean>()
    const request = Promise.withResolvers<{ token: string; refreshToken?: string }>()
    api.smsLogin.mockReturnValue(request.promise)
    let flow: ReturnType<typeof useLoginFlow> | undefined
    const flowApp = vue.createApp({
      setup() {
        flow = useLoginFlow(
          { username: '', password: '', tenantId: '', rememberPassword: false },
          vi.fn(),
          'v1'
        )
        return () => null
      }
    })
    flowApp.use(createI18n({ legacy: false, locale: 'en', messages: { en, zh } }))
    flowApp.mount(document.body.appendChild(document.createElement('div')))
    try {
      flow!.smsFormRef.value = {
        validate: vi.fn(() => validate.promise)
      } as unknown as FormInstance
      const first = flow!.handleSmsSubmit()
      const second = flow!.handleSmsSubmit()
      expect(flow!.loading.value).toBe(true)
      validate.resolve(true)
      await vi.waitFor(() => expect(api.smsLogin).toHaveBeenCalledOnce())
      expect(flow!.loading.value).toBe(true)
      await second
      request.resolve({ token: 'v1', refreshToken: 's1' })
      await first
      expect(flow!.loading.value).toBe(false)
    } finally {
      flowApp.unmount()
    }
  })

  it('keeps the e506f32 demo shell, language keys and extracted flow under the line budget', () => {
    const login = read('auth/login/index.vue')
    expect(login.trimEnd().split('\n').length).toBeLessThan(680)
    expect(login).toContain('getDemoConfig()')
    expect(login).toContain('useLoginFlow(')
    for (const key of ['demoBadge', 'demoFillBtn', 'demoNote'] as const) {
      expect(login).toContain('pages.auth.login.' + key)
      expect(zh.pages.auth.login[key]).toBeTruthy()
      expect(en.pages.auth.login[key]).toBeTruthy()
    }
  })

  it('prefills the demo account ahead of remembered input and restores both fields on demand', async () => {
    localStorage.setItem('mugsun.remembered-username', 'r1')
    api.demo.mockReturnValue({ enabled: true, username: 'v1', password: 's1' })
    await mount(Login)
    const fields = [
      find<HTMLInputElement>('input[autocomplete="username"]'),
      find<HTMLInputElement>('input[autocomplete="current-password"]')
    ]
    expect(api.demo).toHaveBeenCalledOnce()
    expect(fields.map((field) => field.value)).toEqual(['v1', 's1'])
    expect(find('.demo-account-badge').textContent).toContain(en.pages.auth.login.demoBadge)
    expect(find('.demo-account-fill').textContent).toContain(en.pages.auth.login.demoFillBtn)
    expect(find('.demo-account-note').textContent).toContain(en.pages.auth.login.demoNote)
    expect(host.querySelector('.auth-seg')).toBeNull()
    expect(host.querySelector('.register-hint')).toBeNull()
    expect(api.loadGate.mock.calls).toEqual([['login']])
    for (const field of fields) await fill(field, '')
    find('.demo-account-fill').click()
    await settle()
    expect(fields.map((field) => field.value)).toEqual(['v1', 's1'])
    expect(localStorage.getItem('mugsun.remembered-username')).toBe('r1')
    expect(api.startSession).not.toHaveBeenCalled()
  })

  it('keeps both CAPTCHA gates available outside demo mode', async () => {
    localStorage.setItem('mugsun.remembered-username', 'r1')
    await mount(Login)
    expect(host.querySelector('.demo-account-box')).toBeNull()
    expect(find<HTMLInputElement>('input[autocomplete="username"]').value).toBe('r1')
    expect(api.loadGate.mock.calls).toEqual([['login'], ['sms']])
    find('#auth-tab-sms').click()
    await settle()
    expect(find('#auth-panel-sms').getAttribute('aria-hidden')).toBe('false')
    expect(find('#auth-panel-account').hasAttribute('inert')).toBe(true)
  })

  it.each([
    ['login', Login],
    ['register', Register],
    ['forget-password', ForgetPassword]
  ] as const)(
    'shows Caps Lock on each password field and hides it on blur in %s',
    async (name, page) => {
      await mount(page)
      const fields = host.querySelectorAll<HTMLInputElement>('input[type="password"]')
      expect(fields.length).toBe(name === 'login' ? 1 : 2)
      for (const field of fields) {
        field.focus()
        const event = new KeyboardEvent('keyup', { bubbles: true, key: 'v' })
        vi.spyOn(event, 'getModifierState').mockReturnValue(true)
        field.dispatchEvent(event)
        await settle()
        expect(find('.caps-lock-hint').textContent).toContain(labels.auth.capsLock)
        field.blur()
        await settle()
        expect(host.querySelector('.caps-lock-hint')).toBeNull()
      }
    }
  )

  it.each([
    ['register', Register],
    ['forget-password', ForgetPassword]
  ] as const)(
    '%s renders the shared strength score, confirmation and policy error',
    async (name, page) => {
      const source = read('auth/' + name + '/index.vue')
      expect(source).toContain("from '@/views/system/user-center/passwordPolicy'")
      expect(source).toContain('<AuthPasswordStrength')
      await mount(page)
      const [first, confirmation] = Array.from(
        host.querySelectorAll<HTMLInputElement>('input[type="password"]')
      )
      expect(host.querySelector('.password-strength')).toBeNull()
      first.focus()
      await fill(first, 'v1')
      const policy = passwordPolicy('v1')
      const bar = find('.password-strength [role="progressbar"]')
      expect(bar.getAttribute('aria-valuenow')).toBe(String(policy.score))
      expect(find('.strength-label').textContent).toContain(labels.auth.level[policy.level])
      first.blur()
      find('button.el-button--primary.custom-height').click()
      await vi.advanceTimersByTimeAsync(350)
      const field = first.closest('.el-form-item')
      expect(field?.querySelector('.el-form-item__error')?.textContent).toContain(
        labels.auth.policy
      )
      expect(api.runGate).not.toHaveBeenCalled()
      expect(api.reset).not.toHaveBeenCalled()
      expect(api.register).not.toHaveBeenCalled()
      await fill(confirmation, 'v1')
      expect(find('.policy-checks li:last-child').classList.contains('passed')).toBe(true)
      expect(bar.getAttribute('aria-valuenow')).toBe(String(policy.score))
      await fill(confirmation, 'v2')
      expect(find('.policy-checks li:last-child').classList.contains('passed')).toBe(false)
    }
  )
})

describe('Social callback recovery', () => {
  it('times out, retries the validated payload once and ignores the late first result', async () => {
    const late = Promise.withResolvers<{ token: string }>()
    api.social.mockReturnValueOnce(late.promise).mockResolvedValueOnce({ token: 'v2' })
    await mount(SocialCallback)
    await vi.advanceTimersByTimeAsync(14999)
    expect(host.querySelector('.callback-actions')).toBeNull()
    await vi.advanceTimersByTimeAsync(1)
    expect(host.textContent).toContain(labels.auth.callbackTimeout)
    const retry = find('.callback-actions [data-gate-action="edit"]')
    expect(retry.textContent).toContain(labels.auth.retryCallback)
    retry.click()
    retry.click()
    await settle()
    expect(api.takeFlow).toHaveBeenCalledExactlyOnceWith('v1', 's1')
    expect(api.social).toHaveBeenCalledTimes(2)
    expect(api.social.mock.calls[1]).toEqual(api.social.mock.calls[0])
    expect(api.startSession).toHaveBeenCalledExactlyOnceWith('v2', undefined)
    late.resolve({ token: 'v1' })
    await vi.advanceTimersByTimeAsync(600)
    expect(api.startSession).toHaveBeenCalledOnce()
    expect(router.push).toHaveBeenCalledExactlyOnceWith('/')
  })
  it('does not offer a retry for an uninitiated flow', async () => {
    api.takeFlow.mockReturnValueOnce(null)
    await mount(SocialCallback)
    expect(api.social).not.toHaveBeenCalled()
    expect(host.querySelector('[data-gate-action="edit"]')).toBeNull()
    find('.callback-actions button').click()
    expect(router.push).toHaveBeenCalledWith('/auth/login')
  })
  it('allows returning to login after a network timeout without auto-redirecting', async () => {
    api.social.mockRejectedValueOnce(Object.assign(new Error('r1'), { timedOut: true }))
    await mount(SocialCallback)
    expect(host.textContent).toContain(labels.auth.callbackTimeout)
    await vi.advanceTimersByTimeAsync(2000)
    expect(router.push).not.toHaveBeenCalled()
    find('.callback-actions [data-gate-action="query"]').click()
    expect(router.push).toHaveBeenCalledExactlyOnceWith('/auth/login')
  })
  it('cancels a pending callback on unmount', async () => {
    const late = Promise.withResolvers<{ token: string }>()
    api.social.mockReturnValueOnce(late.promise)
    await mount(SocialCallback)
    unmount()
    late.resolve({ token: 'v1' })
    await vi.advanceTimersByTimeAsync(16000)
    expect(api.startSession).not.toHaveBeenCalled()
    expect(router.push).not.toHaveBeenCalled()
  })
  it('cancels the successful redirect when leaving the callback', async () => {
    api.social.mockResolvedValueOnce({ token: 'v1' })
    await mount(SocialCallback)
    expect(api.startSession).toHaveBeenCalledOnce()
    unmount()
    await vi.advanceTimersByTimeAsync(600)
    expect(router.push).not.toHaveBeenCalled()
  })
})

describe('Outside and exception navigation', () => {
  it.each(['http://example.com/p1', 'https://example.com/p1'])(
    'accepts an absolute web address %s',
    (url) => {
      expect(resolveSafeIframeUrl(' ' + url + ' ')).toBe(url)
    }
  )
  it.each([
    'javascript:v1',
    'data:v1',
    'blob:v1',
    'file:/p1',
    '//example.com/p1',
    '/p1',
    'v1',
    'https:',
    'http:///p1',
    'https://v1 v2',
    'https://example.com:r1',
    '',
    null,
    1
  ])('blocks %s', (value) => {
    expect(resolveSafeIframeUrl(value)).toBe('')
  })
  it('offers a safe external link and replaces the frame on timeout, then clears recovery on load', async () => {
    await mount(Iframe)
    const original = find('iframe')
    await vi.advanceTimersByTimeAsync(14999)
    expect(host.querySelector('.iframe-recovery')).toBeNull()
    await vi.advanceTimersByTimeAsync(1)
    expect(find('.iframe-recovery').textContent).toContain(labels.iframe.timeout)
    const link = find<HTMLAnchorElement>('.iframe-recovery a')
    expect(link.href).toBe(route.meta.link)
    expect(link.target).toBe('_blank')
    expect(link.rel.split(' ')).toEqual(expect.arrayContaining(['noopener', 'noreferrer']))
    find('.iframe-recovery button').click()
    await settle()
    const next = find('iframe')
    expect(next).not.toBe(original)
    expect(host.querySelector('.iframe-recovery')).toBeNull()
    next.dispatchEvent(new Event('load'))
    await vi.advanceTimersByTimeAsync(16000)
    expect(host.querySelector('.iframe-recovery')).toBeNull()
  })
  it('discards the previous error and both recovery targets when a route becomes unsafe', async () => {
    await mount(Iframe)
    find('iframe').dispatchEvent(new Event('error'))
    await settle()
    expect(find('.iframe-recovery').textContent).toContain(labels.iframe.failed)
    route.meta.link = 'data:v1'
    route.fullPath = '/p2'
    await settle()
    expect(host.querySelector('iframe, .iframe-recovery, a')).toBeNull()
    expect(find('.iframe-empty').textContent).toContain(labels.iframe.blocked)
    find('.iframe-empty button').click()
    expect(router.push).toHaveBeenCalledExactlyOnceWith('/')
  })
  it('clears the pending frame timeout when unmounted', async () => {
    const clear = vi.spyOn(globalThis, 'clearTimeout')
    const schedule = vi.spyOn(globalThis, 'setTimeout')
    await mount(Iframe)
    const index = schedule.mock.calls.findIndex(([, ms]) => ms === 15000)
    expect(index).toBeGreaterThanOrEqual(0)
    unmount()
    expect(clear).toHaveBeenCalledWith(schedule.mock.results[index].value)
  })

  it.each([
    ['403', Forbidden],
    ['404', NotFound],
    ['500', ServerError]
  ] as const)(
    'routes only the supported shortcuts for %s, outside editors and native controls',
    async (code, page) => {
      user.isLogin = true
      window.history.replaceState({ back: '/p2' }, '')
      await mount(page)
      expect(find('.keyboard-help').textContent).toContain(labels.exception.home)
      const editor = document.body.appendChild(document.createElement('textarea'))
      editor.focus()
      for (const key of ['h', 'Enter', 'B', 'Escape', 'r']) expect(press(key, editor)).toBe(false)
      expect(router.push).not.toHaveBeenCalled()
      expect(router.back).not.toHaveBeenCalled()
      expect(router.go).not.toHaveBeenCalled()
      editor.remove()
      const button = host.appendChild(document.createElement('button'))
      expect(press('Enter', button)).toBe(false)
      press('H')
      press('Enter')
      expect(router.push.mock.calls).toEqual([['/p1'], ['/p1']])
      press('B')
      press('Escape')
      expect(router.back).toHaveBeenCalledTimes(2)
      expect(press('R')).toBe(code === '500')
      expect(router.go.mock.calls).toEqual(code === '500' ? [[0]] : [])
      unmount()
      expect(press('h')).toBe(false)
    }
  )
  it('uses the sign-in redirect if there is no previous page or session', async () => {
    window.history.replaceState(null, '')
    await mount(Forbidden)
    press('Escape')
    expect(router.push).toHaveBeenCalledExactlyOnceWith({
      name: 'Login',
      query: { redirect: '/p1' }
    })
  })
  it('restores a 500 redirect before retrying the original route', async () => {
    route.redirectedFrom = { fullPath: '/p2' }
    await mount(ServerError)
    press('r')
    await settle()
    expect(router.replace).toHaveBeenCalledExactlyOnceWith('/p2')
    expect(router.replace).toHaveBeenCalledBefore(router.go)
    expect(router.go).toHaveBeenCalledWith(0)
  })
})

describe('System delivery and channel feedback', () => {
  it('keeps typed row operations and sanitized message rendering', () => {
    const changelog = read('system/changelog/index.vue')
    const messages = read('system/message/index.vue')
    expect(changelog).toContain('prop="changeType"')
    expect(changelog).toContain('row.changeType')
    expect(messages).toContain('row.msgType')
    expect(messages).toContain('v-safe-html="current.content"')
    expect(messages).toContain('row.messageId != null')
    const send = read('system/message-send/index.vue')
    expect(send).toContain(':percentage="metrics.successRate"')
    expect(send).toContain(':color="metrics.color"')
    expect(send).toContain('v-for="item in metrics.topReasons"')
  })

  it('aggregates failed and accepted batches without losing a failed draft', async () => {
    api.send.mockRejectedValueOnce({ code: 403 }).mockResolvedValueOnce(undefined)
    // jsdom does not calculate the auto label width used by the send form.
    const computedStyle = window.getComputedStyle.bind(window)
    vi.spyOn(window, 'getComputedStyle').mockImplementation((element, pseudo) => {
      const style = computedStyle(element, pseudo)
      if (!element.matches('.el-form-item__label, .el-form-item__label-wrap')) return style
      return new Proxy(style, {
        get: (target, key) => (key === 'width' ? '96px' : Reflect.get(target, key))
      })
    })
    await mount(MessageSend)
    const submit = find('button[data-gate-action="edit"].el-button--primary:not(.is-link)')
    submit.click()
    await vi.advanceTimersByTimeAsync(250)
    expect(api.send).not.toHaveBeenCalled()
    expect(host.textContent).toContain(en.pages.system.messageSend.recipientRequired)
    expect(host.textContent).toContain(en.pages.system.messageSend.titleRequired)
    find('.el-select__wrapper').click()
    await vi.advanceTimersByTimeAsync(350)
    const item = Array.from(
      document.querySelectorAll<HTMLElement>('.el-select-dropdown__item')
    ).find((el) => el.textContent?.trim() === 'v1')
    expect(item).toBeDefined()
    item!.click()
    await settle()
    const title = find<HTMLInputElement>('.send-form .el-input__inner')
    await fill(title, 'r1')
    submit.click()
    await vi.advanceTimersByTimeAsync(250)
    expect(api.send).toHaveBeenCalledWith(
      expect.objectContaining({ recipientIds: ['s1'], title: 'r1' })
    )
    expect(find('.last-failure').textContent).toContain(labels.failure.denied)
    expect(title.value).toBe('r1')
    submit.click()
    await vi.advanceTimersByTimeAsync(250)
    expect(api.send).toHaveBeenCalledTimes(2)
    expect(title.value).toBe('')
    expect(find('.send-metrics [role="progressbar"]').getAttribute('aria-valuenow')).toBe('50')
    expect(find('.send-metrics li').textContent).toContain(labels.failure.denied)
    expect(host.querySelector('.last-failure')).toBeNull()
  })
  it('returns finite progress for no requests, all successful and all failed', () => {
    expect(messageSendMetrics([])).toEqual({
      total: 0,
      succeeded: 0,
      failed: 0,
      successRate: 0,
      color: 'var(--el-color-info)',
      topReasons: []
    })
    expect(messageSendMetrics([{ success: true }, { success: true }])).toMatchObject({
      total: 2,
      succeeded: 2,
      failed: 0,
      successRate: 100,
      color: 'var(--el-color-success)'
    })
    expect(messageSendMetrics([{ success: false, reason: 'timeout' }])).toMatchObject({
      failed: 1,
      successRate: 0,
      color: 'var(--el-color-danger)'
    })
  })
  it('rounds mixed batches and ranks only the three most common failure categories', () => {
    const failed = (reason: 'network' | 'denied' | 'timeout' | 'server') => ({
      success: false as const,
      reason
    })
    const metrics = messageSendMetrics([
      { success: true },
      failed('server'),
      failed('network'),
      failed('denied'),
      failed('timeout'),
      failed('network'),
      failed('timeout'),
      failed('timeout'),
      failed('network'),
      failed('network'),
      failed('denied')
    ])
    expect(metrics).toMatchObject({
      total: 11,
      succeeded: 1,
      failed: 10,
      successRate: 9.1,
      color: 'var(--el-color-warning)'
    })
    expect(metrics.topReasons).toEqual([
      { reason: 'network', count: 4 },
      { reason: 'timeout', count: 3 },
      { reason: 'denied', count: 2 }
    ])
  })
  it('distinguishes a reachable disabled channel from a missing or different channel', () => {
    const feedback = notifyChannelTestFeedback(
      1,
      { ok: true, channel: { id: '1', status: 0 } },
      12.6,
      20
    )
    expect(feedback).toEqual({
      connected: true,
      code: 200,
      disabled: true,
      durationMs: 13,
      testedAt: 20,
      reason: null
    })
    expect(notifyChannelTestFeedback(1, { ok: true, channel: null }, -2, 3)).toMatchObject({
      connected: false,
      durationMs: 0,
      reason: 'missing'
    })
    expect(
      notifyChannelTestFeedback('s1', { ok: true, channel: { id: 's2' } }, 1, 2).connected
    ).toBe(false)
  })
  it.each([
    [{ code: 403 }, 'denied', 403],
    [{ code: 0 }, 'network', null],
    [{ code: 504 }, 'timeout', 504],
    [{ timedOut: true }, 'timeout', null],
    [{ code: 500 }, 'server', 500],
    [{ code: 400, bizCode: 3, errorKind: 'business' }, 'business', 3],
    [{ message: 'r1' }, 'unknown', null]
  ] as const)('reduces %j to a safe failure category', (error, reason, code) => {
    expect(notifyChannelTestFeedback('s1', { ok: false, error }, 4.4, 5)).toEqual({
      connected: false,
      disabled: false,
      reason,
      code,
      durationMs: 4,
      testedAt: 5
    })
  })
  it('aborts obsolete tests, discards late responses, supports retesting and closing', async () => {
    let channel!: ReturnType<typeof useChannelTest>
    await mount({
      setup() {
        channel = useChannelTest()
        return () => null
      }
    })
    const pending = Promise.withResolvers<{ id: string }>()
    api.channel
      .mockReturnValueOnce(pending.promise)
      .mockRejectedValueOnce({ code: 500 })
      .mockResolvedValueOnce({ id: 's2' })
    const first = channel.test({ id: 's1', name: 'v1' })
    await channel.test({ id: 's1', name: 'v1' })
    expect(api.channel).toHaveBeenCalledOnce()
    const request = api.channel.mock.calls[0][0]
    expect(request.params).toEqual({ id: 's1' })
    expect(request.signal.aborted).toBe(false)
    await channel.test({ id: 's2', name: 'v2' })
    expect(request.signal.aborted).toBe(true)
    pending.resolve({ id: 's1' })
    await first
    expect(channel.target.value?.id).toBe('s2')
    expect(channel.feedback.value?.reason).toBe('server')
    await channel.test({ id: 's2', name: 'v2' })
    expect(channel.feedback.value?.connected).toBe(true)
    expect(channel.testing.value).toBe(false)
    channel.close()
    expect(channel.target.value).toBeUndefined()
    expect(channel.feedback.value).toBeUndefined()
  })
})

const roots = [
  'dashboard',
  'auth',
  'exception',
  'index',
  'outside',
  'system/changelog',
  'system/message',
  'system/message-send',
  'system/notify-channel'
]
function* files(dir: string): Generator<string> {
  for (const entry of readdirSync('src/views/' + dir, { withFileTypes: true })) {
    const path = dir + '/' + entry.name
    if (entry.isDirectory() && !['node_modules', 'dist', 'unpackage'].includes(entry.name))
      yield* files(path)
    if (
      entry.isFile() &&
      !entry.name.startsWith('.env') &&
      /\.(?:[jt]sx?|vue|s?css)$/.test(entry.name)
    )
      yield path
  }
}

function explicitAny(file: string, code: string, jsx: boolean) {
  const tree = ts.createSourceFile(
    file,
    code,
    ts.ScriptTarget.Latest,
    true,
    jsx ? ts.ScriptKind.TSX : ts.ScriptKind.TS
  )
  const positions: string[] = []
  const visit = (node: ts.Node) => {
    if (node.kind === ts.SyntaxKind.AnyKeyword) {
      const { line, character } = tree.getLineAndCharacterOfPosition(node.getStart())
      positions.push(file + ':' + (line + 1) + ':' + (character + 1))
    }
    ts.forEachChild(node, visit)
  }
  visit(tree)
  return positions
}

function localeKeys(messages: Record<string, unknown>, prefix = ''): string[] {
  return Object.entries(messages)
    .flatMap(([name, value]) => {
      const key = prefix + name
      return typeof value === 'string'
        ? [key]
        : localeKeys(value as Record<string, unknown>, key + '.')
    })
    .sort()
}

describe('Campaign 6 source and locale invariants', () => {
  it('checks both Vue script blocks and standalone scripts in every owned directory', () => {
    const anyLocations: string[] = []
    const hex: string[] = []
    const html: string[] = []
    const random: string[] = []
    const foreignIcons: string[] = []
    let iconButtons = 0
    for (const root of roots) {
      const paths = [...files(root)]
      expect(paths.length, root).toBeGreaterThan(0)
      for (const file of paths) {
        const source = read(file)
        if (/#[\da-f]{3,8}\b/i.test(source)) hex.push(file)
        if (/\bv-html\b/.test(source)) html.push(file)
        if (/\bMath\s*\.\s*random\s*\(/.test(source)) random.push(file)
        if (/\.[jt]sx?$/.test(file))
          anyLocations.push(...explicitAny(file, source, file.endsWith('x')))
        if (!file.endsWith('.vue')) continue
        const { descriptor, errors } = parse(source, { filename: file })
        expect(errors, file).toEqual([])
        for (const script of [descriptor.script, descriptor.scriptSetup]) {
          if (script)
            anyLocations.push(
              ...explicitAny(file, script.content, script.lang?.endsWith('x') ?? false)
            )
        }
        const template = descriptor.template?.ast
        if (!template) continue
        type TemplateNode = (typeof template.children)[number]
        function checkIcon(node: TemplateNode, inButton = false) {
          if (node.type !== 1) return
          const isButton = /^(?:el-?button|button)$/i.test(node.tag)
          if (
            isButton &&
            node.props.some((prop) =>
              prop.type === 6
                ? prop.name === 'icon'
                : prop.name === 'bind' && prop.arg?.type === 4 && prop.arg.content === 'icon'
            )
          ) {
            foreignIcons.push(file)
          }
          if (inButton && /^(?:i|svg|.*icon)$/i.test(node.tag)) {
            if (node.tag === 'ArtSvgIcon') iconButtons++
            else foreignIcons.push(file)
          }
          for (const child of node.children) checkIcon(child, inButton || isButton)
        }
        for (const node of template.children) checkIcon(node)
      }
    }
    expect(anyLocations).toEqual([])
    expect(hex).toEqual([])
    expect(html).toEqual([])
    expect(random).toEqual([])
    expect(iconButtons).toBeGreaterThan(0)
    expect(foreignIcons).toEqual([])
  })
  it('ships identical c6DashAuth paths and CJK-free English with matching placeholders', () => {
    const keys = localeKeys(zh.c6DashAuth)
    expect(keys).toEqual(localeKeys(en.c6DashAuth))
    expect(keys).toContain('console.widgets.changelog')
    expect(keys).toContain('auth.checks.matches')
    expect(keys).toContain('notify.elapsed')
    expect(JSON.stringify(en.c6DashAuth)).not.toMatch(
      /[\p{Script=Han}\p{Script=Hiragana}\p{Script=Katakana}\p{Script=Hangul}]/u
    )
    function slots(pack: Record<string, unknown>, path: string) {
      const message = path
        .split('.')
        .reduce<unknown>((group, k) => (group as Record<string, unknown>)[k], pack)
      return (
        String(message)
          .match(/\{\w+\}/g)
          ?.sort() ?? []
      )
    }
    for (const key of keys)
      expect(slots(en.c6DashAuth, key), key).toEqual(slots(zh.c6DashAuth, key))
  })
})
