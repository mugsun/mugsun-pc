import { readFileSync, readdirSync } from 'node:fs'
import { join } from 'node:path'
import { parse } from '@vue/compiler-sfc'
import ts from 'typescript'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import * as Vue from 'vue'
import { createApp, h, nextTick, reactive, ref, type Component, type VNode } from 'vue'
import { createI18n } from 'vue-i18n'
import { createPinia, setActivePinia } from 'pinia'
import ElementPlus from 'element-plus'
import { element, flush } from '../regression/c4Harness'
import en from '@/locales/langs/en.json'
import zh from '@/locales/langs/zh.json'
import ArtSearchBar from '@/components/core/forms/art-search-bar/index.vue'
import {
  buildFilterChips,
  clearFilterField,
  countActiveFilters,
  defaultSanitizeOptions,
  hasOpenSearchPopup,
  isActiveFilterValue,
  restoreSearchDefaults,
  sanitizeSearchOutput,
  shouldIgnoreSearchKey,
  type SearchModel
} from '@/components/core/forms/art-search-bar/searchBarUtils'
import ArtTable from '@/components/core/tables/art-table/index.vue'
import CaptchaDialog from '@/components/core/captcha/CaptchaDialog.vue'
import ClickPanel from '@/components/core/captcha/ClickPanel.vue'
import JigsawPanel from '@/components/core/captcha/JigsawPanel.vue'
import RotatePanel from '@/components/core/captcha/RotatePanel.vue'
import SliderPanel from '@/components/core/captcha/SliderPanel.vue'
import {
  clampPoint,
  moveTile,
  pointerPosition,
  stepRotation,
  stepSlider
} from '@/components/core/captcha/captchaInteraction'
import {
  getCaptchaKeyAction,
  useCaptchaStatusText,
  type CaptchaStatus
} from '@/components/core/captcha/captchaAccessibility'
import type { CaptchaChallenge, SliderChallenge } from '@/api/captcha'
import type { PanelSubmit, VerifyPayload } from '@/utils/captcha'
import ArtScreenLock from '@/components/core/layouts/art-screen-lock/index.vue'
import { useUserStore } from '@/store/modules/user'

const api = vi.hoisted(() => ({
  challenge: vi.fn<() => Promise<CaptchaChallenge>>(),
  verify: vi.fn<(payload: VerifyPayload) => Promise<{ captchaToken: string }>>(),
  unlock: vi.fn<(value: string) => Promise<boolean>>(),
  lock: vi.fn<(value: string) => Promise<void>>()
}))
vi.mock('@/api/captcha', () => ({
  fetchCaptchaChallenge: api.challenge,
  fetchCaptchaVerify: api.verify
}))
vi.mock('@/utils/lock/lockSecret', () => ({
  setLockSecret: api.lock,
  verifyAndClearLockSecret: api.unlock
}))
vi.mock('@/store/modules/user', async () => {
  const { defineStore } = await import('pinia')
  return {
    useUserStore: defineStore('s1', {
      state: () => ({ info: { userName: 'v1' }, isLock: false }),
      actions: {
        setLockStatus(value: boolean) {
          this.isLock = value
        }
      }
    })
  }
})
vi.mock('@/store/modules/setting', async () => {
  const { defineStore } = await import('pinia')
  return { useSettingStore: defineStore('s2', { state: () => ({ isDark: false }) }) }
})
vi.mock('@/utils/sys', () => ({ mittBus: { on: vi.fn(), off: vi.fn() } }))
vi.mock('@/locales', () => ({ $t: (key: string) => key }))
vi.mock('@/hooks/core/useCommon', () => ({ useCommon: () => ({ scrollToTop: vi.fn() }) }))
vi.mock('@/components/core/base/art-avatar/index.vue', () => ({ default: () => null }))
vi.mock('@/components/core/others/art-ambient-backdrop/index.vue', () => ({ default: () => null }))
vi.mock('@iconify/vue', () => ({ Icon: { render: () => null } }))

let unmount: (() => void) | undefined
let reduced = false
let overflow = ''

beforeEach(() => {
  overflow = document.body.style.overflow
  reduced = false
  for (const method of [
    'ref',
    'computed',
    'reactive',
    'watch',
    'nextTick',
    'toRefs',
    'useTemplateRef',
    'onMounted',
    'onBeforeUnmount',
    'onUnmounted'
  ] as const)
    vi.stubGlobal(method, Vue[method])
  vi.stubGlobal('matchMedia', (media: string) => ({
    media,
    matches: reduced && media.includes('prefers-reduced-motion'),
    addEventListener: vi.fn(),
    removeEventListener: vi.fn(),
    addListener: vi.fn(),
    removeListener: vi.fn()
  }))
})

afterEach(() => {
  unmount?.()
  document.body.replaceChildren()
  document.body.style.overflow = overflow
  setActivePinia(undefined)
  vi.unstubAllGlobals()
  vi.useRealTimers()
  vi.resetAllMocks()
})

// 使用真实 Vue、Element Plus 和 Pinia，每个用例独立卸载，包含传送至 body 的节点。
function mount(
  component: Component,
  props: Record<string, unknown> = {},
  slots: Record<string, () => VNode> = {}
) {
  const app = createApp(() => h(component, { ...props }, slots))
  app.use(createPinia())
  app.use(createI18n({ legacy: false, locale: 'en', messages: { en, zh } }))
  app.use(ElementPlus)
  app.component('ArtLogo', () => null)
  app.component('ArtSvgIcon', () => null)
  app.directive('ripple', {})
  const host = document.body.appendChild(document.createElement('div'))
  unmount = () => {
    app.unmount()
    unmount = undefined
  }
  app.mount(host)
  return host
}

function press(target: EventTarget, key: string, options: KeyboardEventInit = {}) {
  const event = new KeyboardEvent('keydown', { key, cancelable: true, bubbles: true, ...options })
  target.dispatchEvent(event)
  return event
}

async function inputValue(input: HTMLInputElement, value: string) {
  input.value = value
  input.dispatchEvent(new Event('input', { bubbles: true }))
  await flush()
}

const live = '[role="status"][aria-live="polite"]'
const messages = en.c6CoreUi

describe('搜索参数与摘要', () => {
  it('空白、占位富文本、空数组和嵌套空对象不计入筛选，保留零值、布尔值和日期', () => {
    for (const item of [undefined, null, ' ', '<p><br></p>', [], [null, ''], {}, { a: [' '] }]) {
      expect(isActiveFilterValue(item)).toBe(false)
    }
    for (const item of [0, false, true, 'v1', [0], { a: false }, new Date(0)]) {
      expect(isActiveFilterValue(item)).toBe(true)
    }
  })

  it('递归清洗时按配置过滤，不复用调用方的日期或数组引用', () => {
    const row = { a: [new Date(1), ' ', false], b: 0, c: { d: '' } }
    const result = sanitizeSearchOutput(row, {
      ...defaultSanitizeOptions,
      keepZero: false,
      keepFalse: false
    })
    expect(result).toEqual({ a: [new Date(1)] })
    expect(result.a).not.toBe(row.a)
    expect((result.a as Date[])[0]).not.toBe(row.a[0])
    expect(row.a).toHaveLength(3)
  })

  it('摘要解析选项、树自定义字段、范围及非文本标签，排除隐藏项和分页参数', () => {
    const chips = buildFilterChips(
      [
        { key: 'a', label: 's1', options: [{ label: 'v1', value: 0 }] },
        {
          key: 'b',
          type: 'treeselect',
          label: 's2',
          props: {
            props: { value: 'k', label: 'n', children: 'c' },
            data: [{ c: [{ k: 1, n: 'v2' }] }]
          }
        },
        { key: 'c', type: 'daterange', label: () => null },
        { key: 'd', hidden: true },
        { key: 'e' }
      ],
      { a: 0, b: [1], c: ['r1', 'r2'], d: true, e: ' ', page: 2 }
    )
    expect(chips).toEqual([
      { key: 'a', label: 's1', displayValue: 'v1' },
      { key: 'b', label: 's2', displayValue: 'v2' },
      { key: 'c', label: 'c', displayValue: 'r1 – r2' }
    ])
    expect(countActiveFilters(chips)).toBe(3)
    expect(countActiveFilters([...chips, chips[0]])).toBe(3)
    expect(countActiveFilters([])).toBe(0)
  })

  it('清除一项不影响其余条件，每次重置都从独立的默认快照恢复', () => {
    const defaults = { a: [new Date(1)], b: false }
    const next = clearFilterField(defaults, 'b')
    expect(next).toEqual({ a: [new Date(1)] })
    expect(defaults.b).toBe(false)
    const first = restoreSearchDefaults(defaults)
    ;(first.a as Date[])[0].setTime(2)
    expect(restoreSearchDefaults(defaults)).toEqual({ a: [new Date(1)], b: false })
  })

  it('组合输入、已处理事件、修饰键、文本域和可编辑容器让出快捷键', () => {
    const input = document.createElement('input')
    expect(shouldIgnoreSearchKey(press(input, 'Enter'))).toBe(false)
    for (const options of [
      { isComposing: true },
      { repeat: true },
      { ctrlKey: true },
      { keyCode: 229 }
    ]) {
      expect(shouldIgnoreSearchKey(press(input, 'Enter', options))).toBe(true)
    }
    const handled = press(input, 'Escape')
    handled.preventDefault()
    expect(shouldIgnoreSearchKey(handled)).toBe(true)
    expect(shouldIgnoreSearchKey(press(document.createElement('textarea'), 'Escape'))).toBe(true)
    const rich = document.createElement('div')
    rich.setAttribute('contenteditable', 'true')
    expect(shouldIgnoreSearchKey(press(rich.appendChild(input), 'Enter'))).toBe(true)
  })

  it('检测传送到 body 的可见弹层，忽略已隐藏或已折叠的面板', () => {
    const root = document.createElement('section')
    const wrapper = document.body.appendChild(document.createElement('div'))
    const popup = wrapper.appendChild(document.createElement('div'))
    for (const name of ['el-popper', 'el-select-dropdown', 'el-picker-panel', 'el-time-panel']) {
      popup.className = name
      expect(hasOpenSearchPopup(root)).toBe(true)
      expect(shouldIgnoreSearchKey(press(popup, 'Enter'))).toBe(true)
    }
    wrapper.style.display = 'none'
    expect(hasOpenSearchPopup(root)).toBe(false)
    wrapper.style.display = ''
    popup.setAttribute('aria-hidden', 'true')
    expect(hasOpenSearchPopup(root)).toBe(false)
    root.appendChild(document.createElement('input')).setAttribute('aria-expanded', 'true')
    expect(hasOpenSearchPopup(root)).toBe(true)
  })
})

function mountSearch(disabledSearch = false) {
  const search = vi.fn()
  const reset = vi.fn()
  const props = reactive({
    items: [
      { key: 'a', label: 's1' },
      { key: 'b', label: 's2', props: { type: 'textarea' } },
      { key: 'c', label: 's3' },
      { key: 'd', label: 's4' }
    ],
    modelValue: { a: 'v1', d: 'v2' } as SearchModel,
    'onUpdate:modelValue': (value: SearchModel) => {
      props.modelValue = value
    },
    onSearch: search,
    onReset: reset,
    disabledSearch
  })
  const host = mount(ArtSearchBar, props)
  return { props, search, reset, host }
}

describe('ArtSearchBar 交互', () => {
  it('收起后仍能清除折叠行的字段，立即且仅查询一次，重置恢复默认值', async () => {
    const { host, props, search, reset } = mountSearch()
    expect(element('.active-filter-count').textContent).toBe('2')
    expect(host.querySelectorAll('.filter-chip')).toHaveLength(2)
    element('.filter-toggle').click()
    await nextTick()
    expect(host.querySelector('.active-filter-chips')).toBeNull()
    element('.filter-toggle').click()
    await nextTick()
    const close = element('.filter-chip__close[aria-label*="s4"]')
    close.click()
    expect(search).toHaveBeenCalledExactlyOnceWith({ a: 'v1' })
    expect(props.modelValue).toEqual({ a: 'v1' })
    await flush()
    expect(element('.active-filter-count').textContent).toBe('1')
    const input = element('.art-search-bar input') as HTMLInputElement
    await inputValue(input, 'r1')
    expect(press(input, 'Enter').defaultPrevented).toBe(true)
    expect(search).toHaveBeenLastCalledWith({ a: 'r1' })
    expect(search).toHaveBeenCalledTimes(2)
    press(input, 'Escape')
    await flush()
    expect(reset).toHaveBeenCalledOnce()
    expect(props.modelValue).toEqual({ a: 'v1', d: 'v2' })
  })

  it('输入法、文本域、弹层内部和同次按键关闭的日期面板不触发提交或重置', async () => {
    const { search, reset } = mountSearch()
    const input = element('.art-search-bar input')
    const textarea = element('.art-search-bar textarea')
    for (const key of ['Enter', 'Escape']) {
      press(textarea, key)
      press(input, key, { isComposing: true })
      input.dispatchEvent(new CompositionEvent('compositionstart', { bubbles: true }))
      press(input, key)
      input.dispatchEvent(new CompositionEvent('compositionend', { bubbles: true }))
      const popup = document.body.appendChild(document.createElement('div'))
      popup.className = 'el-picker-panel'
      input.addEventListener('keydown', () => popup.remove(), { once: true })
      press(input, key)
      expect(popup.isConnected).toBe(false)
    }
    await flush()
    expect(search).not.toHaveBeenCalled()
    expect(reset).not.toHaveBeenCalled()
    press(input, 'Enter')
    expect(search).toHaveBeenCalledOnce()
  })

  it('禁用搜索时，键盘和芯片都不能发出查询', () => {
    const { search, props } = mountSearch(true)
    press(element('.art-search-bar input'), 'Enter')
    element('.filter-chip__close').click()
    expect(search).not.toHaveBeenCalled()
    expect(props.modelValue).toEqual({ a: 'v1', d: 'v2' })
  })
})

describe('ArtTable 状态与全屏', () => {
  it('首载骨架优先，错误可重试，筛空兼容新旧事件，真实空态可以覆盖', async () => {
    const retry = vi.fn()
    const clear = vi.fn()
    const reset = vi.fn()
    const props = reactive({
      data: [],
      loading: true,
      error: true,
      errorMessage: 'r1',
      hasActiveFilters: true,
      onRetry: retry,
      onClearFilters: clear,
      onResetFilters: reset
    })
    const host = mount(ArtTable, props, { empty: () => h('span', { class: 'v1' }, 's1') })
    await flush()
    expect(host.querySelector('.art-table-skeleton')).not.toBeNull()
    expect(host.querySelector('.art-empty-state')).toBeNull()
    expect(element('.art-table .sr-only').textContent).toBe(en.components.artTable.loading)
    props.loading = false
    await flush()
    expect(element('.art-empty-state.is-error').textContent).toContain('r1')
    expect(element('.art-empty-state button').textContent).toContain(messages.table.retry)
    element('.art-empty-state button').click()
    expect(retry).toHaveBeenCalledOnce()
    props.errorMessage = ''
    await flush()
    expect(element('.art-empty-state').textContent).toContain(messages.table.loadFailed)
    props.error = false
    await flush()
    expect(element('.art-empty-state').textContent).toContain(en.components.artTable.noMatches)
    expect(element('.art-empty-state button').textContent).toContain(messages.table.clearFilters)
    element('.art-empty-state button').click()
    expect(clear).toHaveBeenCalledOnce()
    expect(reset).toHaveBeenCalledOnce()
    props.hasActiveFilters = false
    await flush()
    expect(element('.v1').textContent).toBe('s1')
    expect(host.querySelector('.art-empty-state button')).toBeNull()
  })

  it('默认空态无操作按钮，加载与结果条数变化更新同一读屏节点', async () => {
    const props = reactive({ data: [] as { id: string }[], loading: false })
    const host = mount(ArtTable, props)
    await flush()
    const status = element('.art-table .sr-only' + live)
    expect(element('.art-empty-state').textContent).toContain(en.components.artTable.emptyText)
    expect(host.querySelector('button')).toBeNull()
    expect(status.textContent).toContain('0')
    props.loading = true
    await nextTick()
    expect(status.textContent).toBe(en.components.artTable.loading)
    props.data = [{ id: 'r1' }, { id: 'r2' }]
    props.loading = false
    await flush()
    expect(status.textContent).toBe(messages.table.results.replace('{count}', '2'))
    props.data.pop()
    await flush()
    expect(status.textContent).toBe(messages.table.results.replace('{count}', '1'))
  })

  it('容器全屏支持按钮、受控值、暴露方法与 Escape，关闭和卸载后释放按键', async () => {
    const table = ref<{ toggleFullscreen: () => void; exitFullscreen: () => void }>()
    const fullscreen = ref(false)
    const changed = vi.fn((value: boolean) => {
      fullscreen.value = value
    })
    const host = mount(() =>
      h(ArtTable, {
        ref: table,
        data: [],
        showFullscreen: true,
        fullscreen: fullscreen.value,
        'onUpdate:fullscreen': changed
      })
    )
    const toggle = element('.art-table__fullscreen-toggle')
    toggle.focus()
    toggle.click()
    await flush()
    expect(changed).toHaveBeenCalledExactlyOnceWith(true)
    expect(document.body.querySelector(':scope > .art-table.is-fullscreen')).not.toBeNull()
    expect(toggle.getAttribute('aria-pressed')).toBe('true')
    expect(document.activeElement).toBe(toggle)
    expect(press(document, 'Escape', { isComposing: true }).defaultPrevented).toBe(false)
    expect(press(document, 'Escape').defaultPrevented).toBe(true)
    await flush()
    expect(fullscreen.value).toBe(false)
    expect(host.contains(toggle)).toBe(true)
    expect(press(document, 'Escape').defaultPrevented).toBe(false)
    table.value!.toggleFullscreen()
    await flush()
    expect(fullscreen.value).toBe(true)
    table.value!.exitFullscreen()
    await flush()
    expect(toggle.getAttribute('aria-pressed')).toBe('false')
    fullscreen.value = true
    await flush()
    expect(document.querySelector('.art-table.is-fullscreen')).not.toBeNull()
    unmount?.()
    expect(document.querySelector('.art-table.is-fullscreen')).toBeNull()
    expect(press(document, 'Escape').defaultPrevented).toBe(false)
  })
})

const base = { captchaId: 's1', bgWidth: 320, bgHeight: 180, expireSeconds: 60 }
const slider: SliderChallenge = {
  ...base,
  inputMode: 'keyboard',
  type: 'SLIDER',
  background: 'v1',
  piece: 'v2',
  pieceWidth: 40,
  pieceHeight: 180,
  keyboardStep: 4
}

function mountPanel(component: Component, challenge: CaptchaChallenge) {
  const submit = vi.fn<(part: PanelSubmit) => void>()
  const mode = vi.fn()
  const props = reactive({
    challenge,
    inputMode: challenge.inputMode,
    width: 320,
    disabled: false,
    onSubmit: submit,
    onWantMode: mode
  })
  mount(component, props)
  return { submit, mode, props }
}

describe('验证码坐标、步数与键盘映射', () => {
  it('缩放后的滑块步长来自原图，左右边缘按完整步限制，不因舍入越界', () => {
    expect(stepSlider(0, -1, slider, 160, 139)).toEqual({ steps: 0, offset: 0 })
    expect(stepSlider(1, 10, slider, 160, 139)).toEqual({ steps: 11, offset: 22 })
    expect(stepSlider(68, 10, slider, 160, 139)).toEqual({ steps: 69, offset: 138 })
    expect(stepSlider(0, 1, slider, 300, 200)).toEqual({ steps: 1, offset: 3.8 })
  })

  it('旋转角度与轨道位置同步，非法步长回退，不能越过整圈', () => {
    expect(stepRotation(0, -10, 5, 360)).toEqual({ steps: 0, angle: 0, offset: 0 })
    expect(stepRotation(0, 10, 0, 360)).toEqual({ steps: 10, angle: 50, offset: 50 })
    expect(stepRotation(70, 10, 5, 360)).toEqual({ steps: 71, angle: 355, offset: 355 })
    expect(stepRotation(1, 1, 45, 320).offset).toBe(80)
  })

  it('点选缩放还原显示坐标，四边都限制在舞台内', () => {
    const stage = document.createElement('div')
    Object.defineProperty(stage, 'offsetWidth', { value: 320 })
    vi.spyOn(stage, 'getBoundingClientRect').mockReturnValue(new DOMRect(4, 8, 160, 90))
    const event = new MouseEvent('click', { clientX: 24, clientY: 48 })
    expect(pointerPosition(event, stage, 320, 180)).toEqual({ x: 40, y: 80 })
    expect(clampPoint({ x: -1, y: 181 }, 320, 180)).toEqual({ x: 0, y: 180 })
    expect(clampPoint({ x: 321, y: -1 }, 320, 180)).toEqual({ x: 320, y: 0 })
  })

  it('拼图跨行保持阅读顺序，上下大步保持当前列，边缘不回绕', () => {
    expect(moveTile(0, { x: -1, y: 0 }, 2, 3)).toBe(0)
    expect(moveTile(2, { x: 1, y: 0 }, 2, 3)).toBe(3)
    expect(moveTile(1, { x: 0, y: 10 }, 2, 3)).toBe(4)
    expect(moveTile(4, { x: 0, y: -10 }, 2, 3)).toBe(1)
    expect(moveTile(1, { x: 10, y: 0 }, 2, 3)).toBe(5)
  })

  it.each(['slider', 'rotate', 'jigsaw', 'click'] as const)(
    '%s 识别左右和大步，抑制连按确认、组合输入和快捷键',
    (kind) => {
      const action = (key: string, options?: KeyboardEventInit) =>
        getCaptchaKeyAction(new KeyboardEvent('keydown', { key, ...options }), kind)
      expect(action('ArrowLeft')).toEqual({ type: 'move', x: -1, y: 0 })
      expect(action('ArrowRight', { shiftKey: true })).toEqual({ type: 'move', x: 10, y: 0 })
      expect(action('Enter')).toEqual({ type: 'submit' })
      expect(action('Enter', { repeat: true })).toBeNull()
      expect(action('Enter', { isComposing: true })).toBeNull()
      expect(action('ArrowRight', { metaKey: true })).toBeNull()
      expect(action('ArrowUp', { shiftKey: true })).toEqual(
        kind === 'click' || kind === 'jigsaw' ? { type: 'move', x: 0, y: -10 } : null
      )
    }
  )
})

describe('验证码面板与弹窗', () => {
  it('状态文案随校验结果和剩余秒数变化，切回就绪后清空上一条提示', async () => {
    const status = ref<CaptchaStatus>('ready')
    const remaining = ref(7)
    const host = mount(
      Vue.defineComponent({
        setup() {
          const text = useCaptchaStatusText(status, remaining)
          return () => h('span', text.value)
        }
      })
    )
    const labels = en.pages.auth.slider
    for (const state of [
      'loading',
      'verifying',
      'success',
      'failed',
      'noAccessible',
      'unavailable'
    ] as const) {
      status.value = state
      await nextTick()
      expect(host.textContent).toBe(labels[state])
    }
    status.value = 'error'
    await nextTick()
    expect(host.textContent).toBe(labels.networkError)
    status.value = 'limited'
    await nextTick()
    expect(host.textContent).toBe(labels.limited.replace('{s}', '7'))
    remaining.value = 3
    await nextTick()
    expect(host.textContent).toBe(labels.limited.replace('{s}', '3'))
    status.value = 'ready'
    await nextTick()
    expect(host.textContent).toBe('')
  })

  it('滑块公布净位移和范围，未移动、禁用或按住 Enter 时不提交', async () => {
    const { props, submit } = mountPanel(SliderPanel, slider)
    const handle = element('[role="slider"]')
    expect(handle.getAttribute('aria-valuemin')).toBe('0')
    expect(handle.getAttribute('aria-valuemax')).toBe('280')
    press(handle, 'Enter')
    press(handle, 'ArrowRight', { shiftKey: true })
    press(handle, 'ArrowLeft')
    await nextTick()
    expect(handle.getAttribute('aria-valuenow')).toBe('36')
    expect(handle.getAttribute('aria-valuetext')).toBe('36 of 280 pixels')
    press(handle, 'Enter', { repeat: true })
    props.disabled = true
    await nextTick()
    press(handle, 'Enter')
    expect(submit).not.toHaveBeenCalled()
    props.disabled = false
    await nextTick()
    press(handle, 'Enter')
    expect(submit).toHaveBeenCalledExactlyOnceWith(
      expect.objectContaining({ answer: { x: 36 }, keyPresses: 9 })
    )
    expect(submit.mock.calls[0][0].track.at(-1)?.x).toBe(36)
  })

  it('指针滑块切换输入方式时请求换题，不沿用旧题提交', () => {
    const { mode, submit } = mountPanel(SliderPanel, { ...slider, inputMode: 'pointer' })
    press(element('[role="slider"]'), 'ArrowRight')
    expect(mode).toHaveBeenCalledExactlyOnceWith('keyboard')
    expect(submit).not.toHaveBeenCalled()
    expect(element('[role="slider"]').getAttribute('aria-valuenow')).toBe('0')
  })

  it('旋转面板按给定角度步进，读屏值与 Enter 提交角一致', async () => {
    const { submit } = mountPanel(RotatePanel, {
      ...base,
      type: 'ROTATE',
      inputMode: 'keyboard',
      background: 'v1',
      piece: 'v2',
      pieceSize: 120,
      keyboardStep: 5
    })
    const handle = element('[role="slider"]')
    press(handle, 'ArrowRight', { shiftKey: true })
    press(handle, 'ArrowLeft')
    await nextTick()
    expect(handle.getAttribute('aria-valuemax')).toBe('360')
    expect(handle.getAttribute('aria-valuenow')).toBe('45')
    expect(handle.getAttribute('aria-valuetext')).toBe('Rotated 45 degrees')
    press(handle, 'Enter')
    expect(submit).toHaveBeenCalledExactlyOnceWith(
      expect.objectContaining({ answer: { angle: 45 }, keyPresses: 9 })
    )
  })

  it('拼图焦点大步跳转，交换后焦点保留在目标格，Enter 提交新顺序', async () => {
    const { submit } = mountPanel(JigsawPanel, {
      ...base,
      type: 'JIGSAW',
      inputMode: 'pointer',
      grid: { rows: 2, cols: 2 },
      tiles: ['v1', 'v2', 'v3', 'v4'],
      tileWidth: 160,
      tileHeight: 90
    })
    const first = element('[data-pos="0"]')
    first.focus()
    press(first, ' ')
    await nextTick()
    expect(first.getAttribute('aria-pressed')).toBe('true')
    press(first, 'ArrowRight', { shiftKey: true })
    await flush()
    expect(document.activeElement).toBe(element('[data-pos="3"]'))
    press(element('[data-pos="3"]'), 'ArrowLeft')
    await flush()
    expect(document.activeElement).toBe(element('[data-pos="2"]'))
    press(element('[data-pos="2"]'), 'Enter')
    await flush()
    expect(submit).not.toHaveBeenCalled()
    expect(element(live).textContent).toContain('1 and 3')
    expect(document.activeElement).toBe(element('[data-pos="2"]'))
    expect(document.querySelectorAll('.cp-tile[tabindex="0"]')).toHaveLength(1)
    press(element('[data-pos="2"]'), 'Enter')
    expect(submit).toHaveBeenCalledExactlyOnceWith(
      expect.objectContaining({
        answer: { order: [2, 1, 0, 3] },
        keyPresses: null
      })
    )
  })

  it.each(['WORD_CLICK', 'ICON_CLICK'] as const)(
    '%s 键盘定位、撤销和确认共用实际点选路径',
    async (type) => {
      const { submit } = mountPanel(ClickPanel, {
        ...base,
        inputMode: 'pointer',
        type,
        background: 'v1',
        count: 2,
        promptNames: ['s1', 's2']
      })
      const stage = element('.cp-click-stage')
      expect(stage.tabIndex).toBe(0)
      stage.focus()
      press(stage, 'ArrowRight', { shiftKey: true })
      press(stage, 'ArrowUp')
      await nextTick()
      expect(element(live).textContent).toContain('170 pixels across and 89 pixels down')
      press(stage, 'Enter')
      press(stage, 'Enter', { repeat: true })
      await nextTick()
      expect(document.querySelectorAll('.cp-marker')).toHaveLength(1)
      expect(submit).not.toHaveBeenCalled()
      element('.cp-marker').click()
      await flush()
      expect(document.querySelector('.cp-marker')).toBeNull()
      expect(document.activeElement).toBe(stage)
      press(stage, 'ArrowLeft')
      press(stage, 'Enter')
      press(stage, 'ArrowDown', { shiftKey: true })
      press(stage, 'Enter')
      expect(submit).toHaveBeenCalledExactlyOnceWith(
        expect.objectContaining({
          answer: {
            points: [
              { x: 169, y: 89 },
              { x: 169, y: 99 }
            ]
          },
          keyPresses: null
        })
      )
      expect(submit.mock.calls[0][0].track).toHaveLength(2)
    }
  )

  it('弹窗播报加载、就绪和校验，关闭后丢弃仍在途的响应', async () => {
    const question = Promise.withResolvers<CaptchaChallenge>()
    const answer = Promise.withResolvers<{ captchaToken: string }>()
    api.challenge.mockReturnValueOnce(question.promise)
    api.verify.mockReturnValueOnce(answer.promise)
    const props = reactive({ scene: 'login', visible: true, onSuccess: vi.fn() })
    mount(CaptchaDialog, props)
    await flush()
    const status = element('.captcha-dialog .sr-only' + live)
    expect(status.textContent).toBe(en.pages.auth.slider.loading)
    question.resolve({ ...slider, inputMode: 'pointer' })
    await flush()
    expect(status.textContent).toBe(messages.captcha.ready)
    api.challenge.mockResolvedValueOnce({ ...slider, captchaId: 's2' })
    press(element('.cp-handle'), 'ArrowRight')
    await flush()
    expect(api.challenge).toHaveBeenLastCalledWith(
      expect.objectContaining({ inputMode: 'keyboard' })
    )
    press(element('.cp-handle'), 'ArrowRight')
    press(element('.cp-handle'), 'Enter')
    await flush()
    expect(status.textContent).toBe(en.pages.auth.slider.verifying)
    expect(api.verify).toHaveBeenCalledExactlyOnceWith(
      expect.objectContaining({
        captchaId: 's2',
        inputMode: 'keyboard',
        answer: { x: 4 },
        keyPresses: 1
      })
    )
    props.visible = false
    await flush()
    vi.useFakeTimers({ toFake: ['setTimeout', 'clearTimeout'] })
    answer.resolve({ captchaToken: 'v1' })
    await vi.advanceTimersByTimeAsync(700)
    expect(props.onSuccess).not.toHaveBeenCalled()
  })
})

async function openLock() {
  const origin = document.body.appendChild(document.createElement('button'))
  origin.id = 'app-header'
  origin.focus()
  mount(ArtScreenLock)
  const user = useUserStore()
  user.setLockStatus(true)
  await flush()
  const input = element('.unlock-input input') as HTMLInputElement
  return { origin, user, input }
}

describe('ArtScreenLock 焦点与键盘', () => {
  it('快捷键打开锁屏设置，空提交显示字段提示，键盘设置后自动聚焦解锁输入框', async () => {
    const origin = document.body.appendChild(document.createElement('button'))
    origin.focus()
    mount(ArtScreenLock)
    press(origin, 'l', { altKey: true, code: 'KeyL' })
    await flush()
    const input = element('.el-dialog input') as HTMLInputElement
    await vi.waitFor(() => expect(document.activeElement).toBe(input))
    expect(input.getAttribute('aria-invalid')).toBe('false')
    press(input, 'Enter')
    await flush()
    expect(api.lock).not.toHaveBeenCalled()
    expect(input.getAttribute('aria-invalid')).toBe('true')
    await vi.waitFor(() =>
      expect(element('.el-form-item__error').textContent).toBe(en.lockScreen.lock.inputPlaceholder)
    )
    await inputValue(input, 's1')
    api.lock.mockResolvedValueOnce(undefined)
    press(input, 'Enter')
    await flush()
    expect(api.lock).toHaveBeenCalledExactlyOnceWith('s1')
    expect(useUserStore().isLock).toBe(true)
    expect(document.activeElement).toBe(element('.unlock-input input'))
    api.unlock.mockResolvedValueOnce(true)
    const unlock = element('.unlock-input input') as HTMLInputElement
    await inputValue(unlock, 's1')
    press(unlock, 'Enter')
    await flush()
    expect(document.activeElement).toBe(origin)
  })

  it('打开即聚焦，Tab 双向循环，拦截外部焦点，解锁后恢复原焦点与滚动状态', async () => {
    document.body.style.overflow = 'scroll'
    const outside = document.body.appendChild(document.createElement('button'))
    const { origin, user, input } = await openLock()
    expect(document.activeElement).toBe(input)
    expect(origin.hasAttribute('inert')).toBe(true)
    expect(document.body.style.overflow).toBe('hidden')
    const last = element('.unlock-card button:last-of-type:not(.unlock-submit)')
    press(input, 'Tab', { shiftKey: true })
    expect(document.activeElement).toBe(last)
    press(last, 'Tab')
    expect(document.activeElement).toBe(input)
    outside.focus()
    expect(document.activeElement).toBe(input)
    await inputValue(input, 's1')
    api.unlock.mockResolvedValueOnce(true)
    press(input, 'Enter')
    press(input, 'Enter')
    await flush()
    expect(api.unlock).toHaveBeenCalledExactlyOnceWith('s1')
    expect(user.isLock).toBe(false)
    expect(document.querySelector('.unlock-content')).toBeNull()
    expect(origin.hasAttribute('inert')).toBe(false)
    expect(document.body.style.overflow).toBe('scroll')
    expect(document.activeElement).toBe(origin)
    outside.focus()
    expect(document.activeElement).toBe(outside)
  })

  it('组合输入不清空也不提交，Escape 分别清空或提示，空提交留在密码框', async () => {
    const { input, user } = await openLock()
    await inputValue(input, 's1')
    press(input, 'Enter', { isComposing: true })
    press(input, 'Escape', { isComposing: true })
    await flush()
    expect(api.unlock).not.toHaveBeenCalled()
    expect(input.value).toBe('s1')
    expect(press(input, 'Escape').defaultPrevented).toBe(true)
    await nextTick()
    expect(input.value).toBe('')
    expect(element('.unlock-feedback').textContent).toBe(messages.screenLock.cleared)
    press(input, 'Escape')
    await nextTick()
    expect(element('.unlock-feedback').textContent).toBe(messages.screenLock.hint)
    expect(api.unlock).not.toHaveBeenCalled()
    press(input, 'Enter')
    await flush()
    expect(api.unlock).not.toHaveBeenCalled()
    expect(input.getAttribute('aria-invalid')).toBe('true')
    await vi.waitFor(() =>
      expect(element('.el-form-item__error').textContent).toBe(
        en.lockScreen.unlock.inputPlaceholder
      )
    )
    expect(user.isLock).toBe(true)
    expect(document.activeElement).toBe(input)
  })

  it.each([true, false])(
    '密码不匹配时清空并播报，按系统偏好控制抖动，reduce=%s',
    async (preferReduced) => {
      reduced = preferReduced
      const { input, user } = await openLock()
      await inputValue(input, 's1')
      api.unlock.mockResolvedValueOnce(false)
      press(input, 'Enter')
      await flush()
      expect(api.unlock).toHaveBeenCalledOnce()
      expect(user.isLock).toBe(true)
      expect(input.value).toBe('')
      expect(document.activeElement).toBe(input)
      expect(element('.unlock-feedback' + live).textContent).toBe(en.lockScreen.pwdError)
      expect(element('.unlock-input').classList.contains('shake-animation')).toBe(!preferReduced)
    }
  )
})

const root = 'src/components/core'
const owned = [
  'src/types/component',
  ...[
    'forms/art-search-bar',
    'tables/art-table',
    'captcha',
    'layouts/art-header-bar',
    'layouts/art-screen-lock'
  ].map((dir) => join(root, dir))
]

function sourceFiles(dir: string): string[] {
  return readdirSync(dir, { withFileTypes: true }).flatMap((entry) => {
    if (entry.name.startsWith('.') || ['node_modules', 'dist', 'unpackage'].includes(entry.name))
      return []
    const path = join(dir, entry.name)
    if (entry.isDirectory()) return sourceFiles(path)
    return entry.isFile() && /\.(?:vue|tsx?|s?css)$/.test(entry.name) ? [path] : []
  })
}

function anyKeywords(path: string, code: string) {
  const hits: number[] = []
  const scan = (script: string) => {
    const tree = ts.createSourceFile(
      path,
      script,
      ts.ScriptTarget.Latest,
      true,
      path.endsWith('.tsx') ? ts.ScriptKind.TSX : ts.ScriptKind.TS
    )
    const visit = (node: ts.Node) => {
      if (node.kind === ts.SyntaxKind.AnyKeyword)
        hits.push(tree.getLineAndCharacterOfPosition(node.getStart()).line + 1)
      ts.forEachChild(node, visit)
    }
    visit(tree)
  }
  if (path.endsWith('.vue')) {
    const { descriptor, errors } = parse(code, { filename: path })
    expect(errors, path).toEqual([])
    for (const block of [descriptor.script, descriptor.scriptSetup]) if (block) scan(block.content)
  } else if (/\.tsx?$/.test(path)) scan(code)
  return hits
}

function leafSignatures(value: unknown, path = ''): string[] {
  if (typeof value === 'string') return [path + (value.match(/\{\w+\}/g) ?? []).sort().join('')]
  if (!value || typeof value !== 'object') throw new Error(path)
  return Object.entries(value)
    .flatMap(([key, field]) => leafSignatures(field, path + '.' + key))
    .sort()
}

describe('核心组件源码与语言包约束', () => {
  it('类型定义和组件脚本递归扫描 TypeScript AST，所有权范围内无不安全渲染或新增固定颜色', () => {
    const files = owned.flatMap(sourceFiles)
    expect(files).toContain('src/types/component/index.ts')
    expect(files).toContain('src/types/component/chart.ts')
    for (const path of files) {
      const code = readFileSync(path, 'utf8')
      expect(anyKeywords(path, code), path).toEqual([])
      expect(code, path).not.toMatch(/\bv-html\b|\bMath\.random\s*\(/)
      expect(code, path).not.toMatch(/<(?:svg|el-?icon)\b/i)
      // 历史租户徽章已有 10 处色值，sharedPolishStage2 还约束了暗色值。
      const cap = path.endsWith('/widget/ArtTenantBadge.vue') ? 10 : 0
      expect(code.match(/#[\da-f]{3,8}\b/gi)?.length ?? 0, path).toBeLessThanOrEqual(cap)
    }
    const self = 'tests/unit/c6/c6_core_ui.test.ts'
    expect(anyKeywords(self, readFileSync(self, 'utf8'))).toEqual([])
  })

  it('弹窗行数与拆分边界，验证码模块和外部样式均无硬编码色值', () => {
    const dialog = readFileSync(join(root, 'captcha/CaptchaDialog.vue'), 'utf8')
    expect(dialog.trimEnd().split(/\r?\n/).length).toBeLessThan(800)
    expect(dialog).toContain("from './captchaInteraction'")
    expect(dialog).toContain("from './captchaAccessibility'")
    expect(dialog).toContain('src="./captchaDialog.css"')
    for (const file of sourceFiles(join(root, 'captcha'))) {
      expect(readFileSync(file, 'utf8'), file).not.toMatch(/#[\da-f]{3,8}\b/i)
    }
  })

  it('顶栏通过语言协调器切换，顶栏和锁屏都为减弱动画提供脚本与样式路径', () => {
    const header = readFileSync(join(root, 'layouts/art-header-bar/index.vue'), 'utf8')
    expect(header).toContain("import { switchAppLanguage } from '@/locales/switchLocale'")
    expect(header).toMatch(/await switchAppLanguage\(lang, \{ refresh \}\)/)
    expect(header).not.toMatch(/locale\.value\s*=(?!=)|userStore\.setLanguage\(/)
    expect(header).toContain('if (!reducedMotion.value) return themeAnimation(event)')
    expect(header).toContain('useTheme().switchThemeStyles')
    for (const code of [
      header,
      readFileSync(join(root, 'layouts/art-screen-lock/index.vue'), 'utf8')
    ]) {
      expect(code).toMatch(/@media\s*\(prefers-reduced-motion: reduce\)[\s\S]*?animation: none/)
    }
  })

  it('中英文的叶子键与插值参数对齐，英文全文无汉字', () => {
    const keys = leafSignatures(zh.c6CoreUi)
    expect(Object.keys(zh.c6CoreUi).sort()).toEqual(['captcha', 'screenLock', 'searchBar', 'table'])
    expect(keys.length).toBeGreaterThanOrEqual(20)
    expect(leafSignatures(en.c6CoreUi)).toEqual(keys)
    expect(JSON.stringify(en)).not.toMatch(/\p{Script=Han}/u)
  })
})
