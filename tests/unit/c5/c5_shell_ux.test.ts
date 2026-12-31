import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import * as vue from 'vue'
import { createApp, h, nextTick, reactive, ref, type App, type Component } from 'vue'
import { createRouter, createMemoryHistory, type Router } from 'vue-router'
import { createPinia, disposePinia, setActivePinia, type Pinia } from 'pinia'
import { createI18n } from 'vue-i18n'
import ElementPlus, { ElMessage, ElMessageBox } from 'element-plus'
import ArtGlobalSearch from '@/components/core/layouts/art-global-search/index.vue'
import ArtShortcutDialog from '@/components/core/layouts/art-shortcut-dialog/index.vue'
import ArtWorkTab from '@/components/core/layouts/art-work-tab/index.vue'
import { useWorktabCloseGuard } from '@/components/core/layouts/art-work-tab/useWorktabCloseGuard'
import { useWorktabScroll } from '@/components/core/layouts/art-work-tab/useWorktabScroll'
import ArtTableHeader from '@/components/core/tables/art-table-header/index.vue'
import ArtForm from '@/components/core/forms/art-form/index.vue'
import { listShortcuts } from '@/hooks/core/useShortcutRegistry'
import { useWorktabStore } from '@/store/modules/worktab'
import { useTableStore } from '@/store/modules/table'
import { TableSizeEnum } from '@/enums/formEnum'
import type { ColumnOption } from '@/types/component'
import en from '@/locales/langs/en.json'
import zh from '@/locales/langs/zh.json'

const api = vi.hoisted(() => ({
  suggest: vi.fn(),
  dirty: vi.fn(),
  reset: vi.fn(),
  theme: vi.fn(),
  language: vi.fn(),
  history: vi.fn(),
  emit: vi.fn(),
  refresh: vi.fn()
}))
vi.mock('@/router', () => ({
  get router() {
    return router
  }
}))
vi.mock('@/locales', () => ({ default: { global: { te: () => false } }, $t: (key: string) => key }))
vi.mock('@/locales/switchLocale', () => ({ switchAppLanguage: api.language }))
vi.mock('@/hooks/core/useCommon', () => ({
  useCommon: () => ({ homePath: ref('/a'), refresh: api.refresh })
}))
vi.mock('@/hooks/core/useFormDirtyGuard', () => ({ hasGlobalDirtyForm: api.dirty }))
// Vitest 外置的 Element Plus ESM 入口将 async-validator 的 CommonJS 包装对象当成构造函数，
// 原生 ElForm 也抛出 “AsyncValidator is not a constructor”。改用官方 CJS 入口运行真实校验。
vi.mock('element-plus', async () => {
  const { createRequire } = await import('node:module')
  return createRequire(import.meta.url)('element-plus') as typeof import('element-plus')
})
vi.mock('@/api/search', () => ({ fetchSearchSuggest: api.suggest }))
vi.mock('@/api/table-column', () => ({ fetchResetTableColumn: api.reset }))
vi.mock('@/utils/router', () => ({ formatMenuTitle: (s: string) => s }))
vi.mock('@/utils/navigation', () => ({ handleMenuJump: vi.fn() }))
vi.mock('@/utils/sys', () => ({ mittBus: { on: vi.fn(), off: vi.fn(), emit: api.emit } }))
vi.mock('@/utils/ui/animation', () => ({ themeAnimation: api.theme }))
vi.mock('@/store/modules/menu', () => ({ useMenuStore: () => ({ menuList: menus }) }))
vi.mock('@/store/modules/setting', () => ({
  useSettingStore: () => ({
    isDark: ref(false),
    showWorkTab: showTabs,
    tabStyle: ref('tab-default')
  })
}))
vi.mock('@/store/modules/user', () => ({
  useUserStore: () => ({ searchHistory: ref([]), setSearchHistory: api.history })
}))
vi.mock('@/components/core/base/art-svg-icon/index.vue', () => ({ default: () => null }))

let app: App | undefined
let router: Router
let pinia: Pinia
const menus = ref([{ path: '/b', meta: { title: 'Settings' } }])
const showTabs = ref(true)
const paths = ['/a', '/b', '/c', '/d']
const scrollIntoView = vi.fn()
const originalScroll = HTMLElement.prototype.scrollIntoView

function mount(view: Component, props: Record<string, unknown> = {}) {
  app = createApp(() => h(view, props))
  app
    .use(pinia)
    .use(router)
    .use(ElementPlus)
    .use(createI18n({ legacy: false, locale: 'en', messages: { en, zh } }))
  app.component('ArtSvgIcon', () => null)
  app.directive('ripple', {})
  app.mount(document.body.appendChild(document.createElement('div')))
}

function unmount() {
  app?.unmount()
  app = undefined
}

async function flush() {
  for (let n = 0; n < 12; n++) await nextTick()
}

function find<T extends HTMLElement = HTMLElement>(selector: string) {
  const el = document.querySelector<T>(selector)
  if (!el) throw new Error('Missing ' + selector)
  return el
}

function key(value: string, init: KeyboardEventInit = {}, target: EventTarget = document) {
  const event = new KeyboardEvent('keydown', {
    key: value,
    bubbles: true,
    cancelable: true,
    ...init
  })
  target.dispatchEvent(event)
  return event
}

async function type(input: HTMLInputElement, value: string) {
  input.value = value
  input.dispatchEvent(new Event('input', { bubbles: true }))
  await flush()
}

beforeEach(async () => {
  vi.clearAllMocks()
  vi.useFakeTimers()
  pinia = createPinia()
  setActivePinia(pinia)
  router = createRouter({
    history: createMemoryHistory(),
    routes: paths.map((path) => ({ path, name: path, component: {} }))
  })
  await router.push('/c')
  showTabs.value = true
  menus.value = [{ path: '/b', meta: { title: 'Settings' } }]
  api.suggest.mockResolvedValue([])
  HTMLElement.prototype.scrollIntoView = scrollIntoView
  for (const name of [
    'computed',
    'ref',
    'reactive',
    'watch',
    'nextTick',
    'onMounted',
    'onUnmounted',
    'onBeforeUnmount',
    'useTemplateRef',
    'toRefs'
  ] as const)
    vi.stubGlobal(name, vue[name])
  vi.stubGlobal(
    'ResizeObserver',
    class {
      observe() {}
      unobserve() {}
      disconnect() {}
    }
  )
})

afterEach(() => {
  unmount()
  ElMessage.closeAll()
  disposePinia(pinia)
  vi.restoreAllMocks()
  vi.unstubAllGlobals()
  vi.useRealTimers()
  HTMLElement.prototype.scrollIntoView = originalScroll
  document.body.replaceChildren()
  for (const entry of [
    'art-table-density',
    'sys-v1-table',
    'sys-v1-worktab',
    'mugsun-ui-v1',
    'mugsun-ui-token',
    'mugsun-ui-Auth',
    'sys-v1-table-session',
    'sys-v1-worktab-Token',
    'sys-v1-user',
    's1'
  ])
    localStorage.removeItem(entry)
})

describe('ArtGlobalSearch', () => {
  const row = { type: 'v1', typeName: 'r1', title: 'Setting 1', path: '/d' }
  async function open() {
    key('k', { ctrlKey: true })
    await flush()
    return find<HTMLInputElement>('input[role="combobox"]')
  }

  it('本地结果和业务请求独立流转，重试只访问失败来源', async () => {
    api.suggest.mockRejectedValueOnce(new Error('r1')).mockResolvedValueOnce([row])
    mount(ArtGlobalSearch)
    const input = await open()
    const status = find('.search-panel-body').dataset
    expect([status.menusStatus, status.dataStatus]).toEqual(['idle', 'idle'])
    await type(input, 'setting')
    expect([status.menusStatus, status.dataStatus]).toEqual(['ready', 'loading'])
    await vi.advanceTimersByTimeAsync(310)
    expect(status.dataStatus).toBe('error')
    const failure = find('[data-testid="search-error-data"][role="alert"].search-failure')
    expect(failure.dataset.sourceStatus).toBe('error')
    expect(document.querySelector('[data-testid="search-empty"]')).toBeNull()
    menus.value = []
    failure.querySelector('button')!.click()
    await flush()
    expect(find('[aria-labelledby="search-group-menus"]').textContent).toContain('Settings')
    expect([status.menusStatus, status.dataStatus]).toEqual(['ready', 'ready'])
    expect(api.suggest).toHaveBeenCalledTimes(2)

    menus.value = [
      {
        path: '/b',
        meta: {
          get title(): string {
            throw new Error('r1')
          }
        }
      }
    ]
    api.suggest.mockResolvedValueOnce([row])
    await type(input, 'Setting')
    await vi.advanceTimersByTimeAsync(310)
    expect([status.menusStatus, status.dataStatus]).toEqual(['error', 'ready'])
    menus.value = [{ path: '/b', meta: { title: 'Setting 2' } }]
    find('[data-testid="search-error-menus"][role="alert"] button').click()
    await flush()
    expect(status.menusStatus).toBe('ready')
    expect(find('[aria-labelledby="search-group-data"]').textContent).toContain(row.title)
    expect(api.suggest).toHaveBeenCalledTimes(3)
  })

  it('分组双向循环，高亮按文本处理 HTML 和正则符号', async () => {
    api.suggest.mockResolvedValueOnce([{ ...row, title: '<b>Setting</b>' }])
    mount(ArtGlobalSearch)
    const input = await open()
    await type(input, 'setting')
    await vi.advanceTimersByTimeAsync(310)
    const data = find('[aria-labelledby="search-group-data"]')
    expect(data.querySelector('mark.search-match-highlight')?.textContent).toBe('Setting')
    expect(data.querySelector('b')).toBeNull()
    expect(data.textContent).toContain('<b>Setting</b>')
    for (const [shiftKey, index] of [
      [false, 1],
      [false, 2],
      [false, 0],
      [true, 2],
      [true, 1]
    ] as const) {
      expect(key('Tab', { shiftKey }, input).defaultPrevented).toBe(true)
      await flush()
      expect(input.getAttribute('aria-activedescendant')).toBe('art-search-opt-' + index)
    }
    expect(scrollIntoView).toHaveBeenCalledWith({ block: 'nearest' })
    expect(key('Enter', { isComposing: true }, input).defaultPrevented).toBe(false)
    await type(input, '> ?')
    expect(find('[role="option"]').dataset.action).toBe('open-shortcuts')
  })

  it('未匹配的命令只显示空态，不发起联想或执行操作', async () => {
    mount(ArtGlobalSearch)
    const input = await open()
    await type(input, '> v9')
    await vi.advanceTimersByTimeAsync(350)
    expect(find('[data-testid="search-empty"]').textContent).toContain('v9')
    expect(
      document.querySelector('[role="option"], .search-failure, [data-testid="search-loading"]')
    ).toBeNull()
    expect(input.hasAttribute('aria-activedescendant')).toBe(false)
    key('Enter', {}, input)
    await flush()
    expect(input.value).toBe('> v9')
    expect(api.suggest).not.toHaveBeenCalled()
    expect(api.theme).not.toHaveBeenCalled()
  })

  it.each(['<script>', 'a+b(1)', '[v1]'])('高亮按字面值匹配 %s，不创建 HTML 节点', async (term) => {
    const title = term + ' v1 ' + term
    menus.value = [{ path: '/b', meta: { title } }]
    api.suggest.mockResolvedValueOnce([{ ...row, title }])
    mount(ArtGlobalSearch)
    await type(await open(), term)
    await vi.advanceTimersByTimeAsync(310)
    for (const source of ['menus', 'data']) {
      const group = find('[aria-labelledby="search-group-' + source + '"]')
      expect(group.textContent).toContain(title)
      expect(group.querySelector('script')).toBeNull()
      expect(
        Array.from(group.querySelectorAll('mark.search-match-highlight'), (el) => el.textContent)
      ).toEqual([term, term])
    }
  })

  it('切换查询时丢弃上一组结果尚未执行的键盘滚动', async () => {
    mount(ArtGlobalSearch)
    const input = await open()
    await type(input, '>')
    scrollIntoView.mockClear()
    key('ArrowDown', {}, input)
    await type(input, '> dark')
    expect(find('[role="option"]').dataset.action).toBe('toggle-theme')
    expect(scrollIntoView).not.toHaveBeenCalledWith({ block: 'nearest' })
  })

  it('命令模式阻止旧请求回写，并显示全部动作', async () => {
    let finish!: (value: (typeof row)[]) => void
    api.suggest.mockReturnValueOnce(
      new Promise((resolve) => {
        finish = resolve
      })
    )
    mount(ArtGlobalSearch)
    const input = await open()
    await type(input, 'v1')
    await vi.advanceTimersByTimeAsync(310)
    await type(input, '>')
    finish([row])
    await flush()
    expect(document.querySelectorAll('[role="option"]')).toHaveLength(7)
    expect(document.querySelector('[aria-labelledby="search-group-data"]')).toBeNull()
    const status = find('.search-panel-body').dataset
    expect([status.menusStatus, status.dataStatus]).toEqual(['idle', 'idle'])
    await type(input, '> dark')
    expect(find('mark.search-match-highlight').textContent).toBe('dark')
    await vi.advanceTimersByTimeAsync(350)
    expect(api.suggest).toHaveBeenCalledOnce()
  })

  it.each([
    ['dark', 'toggle-theme'],
    ['language', 'toggle-language'],
    ['缓存', 'clear-ui-cache'],
    ['shortcuts', 'open-shortcuts']
  ])('命令 %s 仅执行本地动作', async (query, action) => {
    mount(() => [h(ArtGlobalSearch), h(ArtShortcutDialog)])
    const input = await open()
    const preferences = ['art-table-density', 'sys-v1-table', 'sys-v1-worktab', 'mugsun-ui-v1']
    const retained = [
      'sys-v1-user',
      'mugsun-ui-token',
      'mugsun-ui-Auth',
      'sys-v1-table-session',
      'sys-v1-worktab-Token',
      's1'
    ]
    for (const entry of [...preferences, ...retained]) localStorage.setItem(entry, 'v1')
    await type(input, '> ' + query)
    await vi.advanceTimersByTimeAsync(350)
    expect(find('[role="option"]').dataset.action).toBe(action)
    key('Enter', {}, input)
    await flush()
    expect(api.suggest).not.toHaveBeenCalled()
    if (action === 'toggle-theme') expect(api.theme).toHaveBeenCalledOnce()
    if (action === 'toggle-language')
      expect(api.language).toHaveBeenCalledWith('zh', { refresh: api.refresh })
    if (action === 'clear-ui-cache') {
      expect(api.history).toHaveBeenCalledWith([])
      for (const entry of preferences) expect(localStorage.getItem(entry)).toBeNull()
      for (const entry of retained) expect(localStorage.getItem(entry)).toBe('v1')
      expect(find('.el-message').textContent).toContain(en.c5ShellUx.search.cacheCleared)
    }
    if (action === 'open-shortcuts')
      expect(find('.art-shortcut-dialog .shortcut-groups')).toBeTruthy()
  })
})

describe('ArtWorkTab', () => {
  it('全部关闭无需锚点，无固定页签时排除首页，保留最后一个页签', async () => {
    const store = useWorktabStore()
    for (const path of paths) store.openTab({ path, title: path, name: path, fixedTab: false })
    let guard!: ReturnType<typeof useWorktabCloseGuard>
    mount(
      vue.defineComponent({
        setup() {
          const active = vue.computed(() => router.currentRoute.value.path)
          const list = vue.computed(() => store.opened)
          const index = vue.computed(() => list.value.findIndex((tab) => tab.path === active.value))
          guard = useWorktabCloseGuard(active, showTabs, useWorktabScroll(list, index))
          return () => h('div')
        }
      })
    )
    const remove = vi.spyOn(store, 'removeAll')
    expect(guard.candidates('left', '')).toEqual([])
    expect(guard.candidates('all', '').map((tab) => tab.path)).toEqual(['/b', '/c', '/d'])
    store.getTab('/b')!.fixedTab = true
    expect(guard.candidates('all', '/v1').map((tab) => tab.path)).toEqual(['/a', '/c', '/d'])
    store.getTab('/b')!.fixedTab = false
    expect(await guard.closeWorktab('all', '')).toBe(true)
    expect(store.opened.map((tab) => tab.path)).toEqual(['/a'])
    expect(router.currentRoute.value.path).toBe('/a')
    expect(await guard.closeWorktab('all', '')).toBe(false)
    expect(remove).toHaveBeenCalledOnce()
  })

  async function openTabs() {
    const store = useWorktabStore()
    for (const path of paths)
      store.openTab({ path, title: path, name: path, fixedTab: path === '/a' })
    store.current = store.getTab('/c')!
    mount(ArtWorkTab)
    await flush()
    return store
  }
  const active = () => find('[role="tab"][aria-selected="true"]')
  const trigger = (path: string) => find('[data-path="' + path + '"] [role="tab"]')
  async function selectMenu(index: number) {
    active().dispatchEvent(new MouseEvent('contextmenu', { bubbles: true, cancelable: true }))
    await flush()
    const item = document.querySelectorAll<HTMLElement>('.context-menu .menu-item')[index]
    expect(item.classList.contains('is-disabled')).toBe(false)
    item.click()
    await vi.advanceTimersByTimeAsync(0)
    await flush()
  }

  it.each([
    ['left', 2, ['/a', '/c', '/d']],
    ['right', 3, ['/a', '/b', '/c']],
    ['others', 4, ['/a', '/c']],
    ['all', 5, ['/a']]
  ] as const)('%s 取消时不修改页签，确认后一次提交', async (_, index, expected) => {
    const store = await openTabs()
    api.dirty.mockReturnValue(true)
    const confirm = vi
      .spyOn(ElMessageBox, 'confirm')
      .mockRejectedValueOnce('cancel')
      .mockResolvedValueOnce('confirm')
    const before = active()
    before.focus()
    const strip = find('.worktab-scroll-shell ul')
    const position = strip.style.transform
    const changes: string[][] = []
    const stop = vue.watch(
      () => store.opened.map((tab) => tab.path),
      (value) => changes.push(value),
      { flush: 'sync' }
    )
    await selectMenu(index)
    expect(confirm).toHaveBeenCalledOnce()
    expect(changes).toEqual([])
    expect(store.opened.map((tab) => tab.path)).toEqual(paths)
    expect(active()).toBe(before)
    expect(document.activeElement).toBe(before)
    expect(strip.style.transform).toBe(position)
    await selectMenu(index)
    stop()
    expect(confirm).toHaveBeenCalledTimes(2)
    expect(changes).toEqual([expected])
    expect(store.opened[0].fixedTab).toBe(true)
    expect(router.currentRoute.value.path).toBe(index === 5 ? '/a' : '/c')
  })

  it('Alt+W 与 Option+W 遵循可编辑、弹窗、固定页签和脏表单守卫，互斥并恢复焦点', async () => {
    const store = await openTabs()
    const close = vi.spyOn(store, 'removeTab')
    api.dirty.mockReturnValue(true)
    let cancel!: () => void
    const confirm = vi
      .spyOn(ElMessageBox, 'confirm')
      .mockImplementationOnce(
        () =>
          new Promise((_, reject) => {
            cancel = () => reject('cancel')
          })
      )
      .mockResolvedValueOnce('confirm')
    const entry = () => listShortcuts().find((item) => item.id === 'worktab-close-current')
    expect(entry()?.keys).toEqual(['Alt', 'W'])
    const input = document.body.appendChild(document.createElement('input'))
    expect(key('w', { altKey: true }, input).defaultPrevented).toBe(false)
    const dialog = document.body.appendChild(document.createElement('div'))
    dialog.setAttribute('role', 'dialog')
    expect(key('w', { altKey: true }).defaultPrevented).toBe(false)
    dialog.remove()
    for (const extra of [
      { ctrlKey: true },
      { shiftKey: true },
      { metaKey: true },
      { isComposing: true }
    ]) {
      expect(key('w', { altKey: true, ...extra }).defaultPrevented).toBe(false)
    }
    expect(close).not.toHaveBeenCalled()
    active().focus()
    expect(key('w', { altKey: true }).defaultPrevented).toBe(true)
    key('w', { altKey: true })
    expect(close).toHaveBeenCalledOnce()
    expect(confirm).toHaveBeenCalledOnce()
    input.focus()
    cancel()
    await flush()
    expect(store.opened.map((tab) => tab.path)).toEqual(paths)
    expect(document.activeElement).toBe(active())
    expect(key('∑', { altKey: true, code: 'KeyW' }).defaultPrevented).toBe(true)
    await vi.advanceTimersByTimeAsync(0)
    expect(store.opened.map((tab) => tab.path)).toEqual(['/a', '/b', '/d'])
    expect(document.activeElement).toBe(trigger('/d'))
    await router.push('/a')
    expect(key('w', { altKey: true }).defaultPrevented).toBe(false)
    unmount()
    expect(entry()).toBeUndefined()
  })

  it.each([false, true])('溢出时完整显示聚焦和激活页签，减少动态效果 %s', async (reduced) => {
    vi.stubGlobal('matchMedia', () => ({ matches: reduced }))
    await openTabs()
    const strip = find('.worktab-scroll-shell ul')
    Object.defineProperty(strip.parentElement!, 'offsetWidth', { value: 160 })
    Object.defineProperty(strip, 'offsetWidth', { value: 320 })
    Array.from(strip.children).forEach((el, index) =>
      Object.defineProperties(el, {
        offsetLeft: { value: index * 80 },
        offsetWidth: { value: 80 }
      })
    )
    key('ArrowRight', {}, active())
    await flush()
    expect(document.activeElement).toBe(trigger('/d'))
    expect(strip.style.transform).toBe('translateX(-160px)')
    expect(strip.style.transition.includes('280ms')).toBe(!reduced)
    expect(strip.parentElement!.classList.contains('fade-left')).toBe(true)
    expect(strip.parentElement!.classList.contains('fade-right')).toBe(false)
    await vi.advanceTimersByTimeAsync(200)
    await router.push('/a')
    await flush()
    expect(strip.style.transform).toBe('translateX(0px)')
    await vi.advanceTimersByTimeAsync(110)
    expect(strip.style.transition.includes('280ms')).toBe(!reduced)
    await vi.advanceTimersByTimeAsync(200)
    expect(strip.style.transition).toBe('')
  })
})

describe('ArtTableHeader', () => {
  const columnInput = () => find<HTMLInputElement>('[data-testid="column-search-input"]')
  const options = () =>
    document.querySelectorAll<HTMLElement>('.art-table-columns-popover .column-option')
  async function openColumns() {
    find('.art-table-header .button').click()
    await vi.advanceTimersByTimeAsync(360)
    await flush()
  }

  it('按显示名和 prop 过滤 18 列，禁用拖放，恢复顺序、固定与可见性基线', async () => {
    const columns = ref<ColumnOption[]>([])
    const reset = vi.fn()
    mount(() =>
      h(ArtTableHeader, {
        layout: 'columns',
        columns: columns.value,
        'onUpdate:columns': (value: ColumnOption[]) => {
          columns.value = value
        },
        onResetColumns: reset
      })
    )
    columns.value = Array.from({ length: 18 }, (_, i) => ({
      label: 'V' + i,
      prop: 'r' + i,
      visible: i !== 3,
      checked: i !== 3,
      fixed: i === 0 ? 'left' : false
    }))
    const baseline = columns.value.map((column) => ({ ...column }))
    await flush()
    await openColumns()
    expect(options()).toHaveLength(18)
    await type(columnInput(), 'v13')
    expect(options()).toHaveLength(1)
    expect(find('[data-drag-disabled="true"]')).toBeTruthy()
    options()[0].querySelector('input')!.click()
    await flush()
    expect(columns.value[13].checked).toBe(false)
    expect(columns.value.map((column) => column.prop)).toEqual(
      baseline.map((column) => column.prop)
    )
    await type(columnInput(), 'R17')
    expect(options()[0].textContent).toContain('V17')
    await type(columnInput(), 's1')
    expect(options()).toHaveLength(0)
    expect(find('[data-testid="column-search-empty"]').textContent).toContain(
      en.c5ShellUx.tableHeader.columnEmpty
    )
    await type(columnInput(), '')
    expect(find('[data-drag-disabled="false"]')).toBeTruthy()
    expect(options()).toHaveLength(18)
    columns.value[0].fixed = 'right'
    columns.value[3].checked = columns.value[3].visible = true
    columns.value.reverse()
    await type(columnInput(), 'v3')
    find('[data-testid="reset-columns-btn"]').click()
    await flush()
    expect(columnInput().value).toBe('')
    expect(columns.value).toEqual(baseline)
    expect(reset).toHaveBeenCalledOnce()
    expect(api.reset).not.toHaveBeenCalled()
  })

  it('传入表格标识和外部监听时仅由父级发起一次远端重置', async () => {
    const reset = vi.fn(() => api.reset('s1'))
    mount(ArtTableHeader, {
      layout: 'columns',
      tableKey: 's1',
      columns: [{ prop: 'v1', visible: true }],
      onResetColumns: reset
    })
    await openColumns()
    await type(columnInput(), 'v1')
    find('[data-testid="reset-columns-btn"]').click()
    await flush()
    expect(reset).toHaveBeenCalledOnce()
    expect(api.reset).toHaveBeenCalledExactlyOnceWith('s1')
    expect(columnInput().value).toBe('')
  })

  it('远端重置成功后还原本地基线', async () => {
    const columns = ref<ColumnOption[]>([{ prop: 'v1', visible: true }])
    mount(() =>
      h(ArtTableHeader, {
        layout: 'columns',
        tableKey: 's1',
        columns: columns.value,
        'onUpdate:columns': (value: ColumnOption[]) => {
          columns.value = value
        }
      })
    )
    await openColumns()
    columns.value[0].visible = false
    find('[data-testid="reset-columns-btn"]').click()
    await flush()
    expect(api.reset).toHaveBeenCalledWith('s1')
    expect(columns.value[0].visible).toBe(true)
  })

  it.each([
    ['compact', TableSizeEnum.SMALL],
    ['default', TableSizeEnum.DEFAULT],
    ['relaxed', TableSizeEnum.LARGE]
  ] as const)('持久化 %s，重新挂载同步到 store', async (density, size) => {
    mount(ArtTableHeader, { layout: 'size' })
    await flush()
    const selector = '[data-density="' + density + '"]'
    find(selector).click()
    await flush()
    expect(localStorage.getItem('art-table-density')).toBe(density)
    expect(useTableStore().tableSize).toBe(size)
    expect(find(selector).getAttribute('aria-checked')).toBe('true')
    unmount()
    useTableStore().setTableSize(
      size === TableSizeEnum.SMALL ? TableSizeEnum.LARGE : TableSizeEnum.SMALL
    )
    mount(ArtTableHeader, { layout: 'size' })
    await flush()
    expect(useTableStore().tableSize).toBe(size)
    expect(find(selector).getAttribute('aria-checked')).toBe('true')
  })
})

describe('ArtForm', () => {
  it('嵌套日期独立克隆，过滤非法日期，同步提交，多次重置并重锚初始值', async () => {
    const form = ref<InstanceType<typeof ArtForm>>()
    const submit = vi.fn()
    const reset = vi.fn()
    const day = new Date(1)
    const value = reactive({ rows: [{ sub: { days: [day, new Date(NaN)] } }], v1: 's1' })
    mount(ArtForm, { ref: form, modelValue: value, items: [], onSubmit: submit, onReset: reset })
    const output = form.value!.getOutput()
    find('button.submit-button').click()
    expect(submit).toHaveBeenCalledOnce()
    const submitted = submit.mock.calls[0][0] as typeof value
    expect(output).toEqual({ rows: [{ sub: { days: [new Date(1)] } }], v1: 's1' })
    expect(output).toEqual(submitted)
    expect(submitted.rows[0].sub.days[0]).not.toBe(day)
    submitted.rows[0].sub.days[0].setTime(3)
    expect(day.getTime()).toBe(1)
    expect((output as typeof value).rows[0].sub.days[0].getTime()).toBe(1)
    Reflect.deleteProperty(value, 'v1')
    Reflect.set(value, 'v2', 's2')
    day.setTime(2)
    form.value!.reset()
    const restored = value.rows[0].sub.days[0]
    expect(restored.getTime()).toBe(1)
    expect(value.v1).toBe('s1')
    expect(value).not.toHaveProperty('v2')
    restored.setTime(4)
    form.value!.reset()
    expect(value.rows[0].sub.days[0]).not.toBe(restored)
    expect(value.rows[0].sub.days[0].getTime()).toBe(1)
    const edit = { v1: 's2', day: new Date(5) }
    form.value!.setInitialBaseline(edit)
    edit.day.setTime(6)
    form.value!.reset()
    expect(value).toEqual({ v1: 's2', day: new Date(5) })
    value.v1 = 's3'
    form.value!.setInitialBaseline()
    value.v1 = 's4'
    form.value!.reset()
    await flush()
    expect(value.v1).toBe('s3')
    expect(reset).toHaveBeenCalledTimes(4)
  })

  it('嵌套写入替换错误容器，删除数组索引不留空洞', async () => {
    const value = reactive<Record<string, unknown>>({ v1: new Date(1), v2: {}, v3: ['r1', 'r2'] })
    mount(ArtForm, {
      modelValue: value,
      items: ['v1.s1', 'v2.0.s2', 'v3.0'].map((key) => ({ key, label: key, type: 'input' }))
    })
    await flush()
    const controls = document.querySelectorAll<HTMLInputElement>('.art-form input')
    await type(controls[0], 'r1')
    await type(controls[1], 'r2')
    await type(controls[2], '')
    expect(value).toEqual({ v1: { s1: 'r1' }, v2: [{ s2: 'r2' }], v3: ['r2'] })
  })

  it('重置使尚未完成的原生异步校验失效，不回填错误或抢焦点', async () => {
    const form = ref<InstanceType<typeof ArtForm>>()
    let fail!: (reason: Error) => void
    const pending = new Promise<void>((_, reject) => {
      fail = reject
    })
    const validator = vi.fn(() => pending)
    mount(ArtForm, {
      ref: form,
      modelValue: { v1: 'r1' },
      items: [{ key: 'v1', label: 'r1', type: 'input' }],
      rules: { v1: [{ asyncValidator: validator }] }
    })
    await flush()
    const validating = form.value!.validate()
    await flush()
    expect(validator).toHaveBeenCalledOnce()
    form.value!.reset()
    fail(new Error('s1'))
    await expect(validating).resolves.toBe(false)
    await flush()
    expect(find('.art-form [role="alert"]').textContent).toBe('')
    expect(
      document.querySelector('.art-form .is-error, .art-form [aria-invalid="true"]')
    ).toBeNull()
    expect(document.activeElement).not.toBe(find('.art-form input'))
    expect(scrollIntoView).not.toHaveBeenCalled()
  })

  it('按可见顺序滚动到首个校验错误、关联公告并聚焦，成功与重置清理状态', async () => {
    vi.useRealTimers()
    const form = ref<InstanceType<typeof ArtForm>>()
    const value = reactive({ v1: '', v2: '' })
    mount(ArtForm, {
      ref: form,
      modelValue: value,
      items: [
        { key: 'v2', label: 'r2', type: 'input' },
        { key: 'v1', label: 'r1', type: 'input' }
      ],
      rules: { v1: [{ required: true, message: 's1' }], v2: [{ required: true, message: 's2' }] }
    })
    await flush()
    const scroll = vi.spyOn(form.value!.ref!, 'scrollToField')
    await expect(form.value!.validate()).rejects.toHaveProperty('v1')
    await flush()
    const control = find('[data-form-field="v2"] input')
    expect(scroll).toHaveBeenCalledWith('v2')
    expect(document.activeElement).toBe(control)
    expect(control.getAttribute('aria-invalid')).toBe('true')
    const description = control.getAttribute('aria-describedby')!
    expect(document.getElementById(description)?.textContent).toContain('s2')
    const alert = find('.art-form [role="alert"][aria-live="assertive"]')
    expect(alert.textContent).toBe('s2')
    value.v1 = value.v2 = 'r1'
    await expect(form.value!.validate()).resolves.toBe(true)
    expect(alert.textContent).toBe('')
    expect(control.hasAttribute('aria-invalid')).toBe(false)
    value.v1 = value.v2 = ''
    const callback = vi.fn()
    await expect(form.value!.validate(callback)).resolves.toBe(false)
    expect(callback).toHaveBeenCalledOnce()
    form.value!.reset()
    await flush()
    expect(alert.textContent).toBe('')
    expect(document.querySelector('.art-form .is-error')).toBeNull()
    expect(control.hasAttribute('aria-invalid')).toBe(false)
  })
})
