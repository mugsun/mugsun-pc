import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { createApp, nextTick, ref, unref, type App } from 'vue'
import i18n, { initLocale, LanguageEnum } from '@/locales'
import { setPageTitle } from '@/utils/router'
import ElementPlus from 'element-plus'
import type { SearchSuggestItem } from '@/api/search'
import type { AppRouteRecord } from '@/types/router'
import type { WorkTab } from '@/types'

const routerPush = vi.fn()
const currentRoute = ref({ path: '/dashboard/console' })
const handleMenuJumpMock = vi.fn()
const themeAnimationMock = vi.fn()
const refreshMock = vi.fn()
const fetchSearchSuggestMock = vi.fn<(keyword: string) => Promise<SearchSuggestItem[]>>()
const setSearchHistoryMock = vi.fn()
const setLanguageMock = vi.fn()

const menuListRef = ref<AppRouteRecord[]>([])
const searchHistoryRef = ref<AppRouteRecord[]>([])
const openedTabsRef = ref<WorkTab[]>([])
const isDarkRef = ref(false)
const homePathRef = ref('/dashboard/console')

const mittHandlers = new Map<string, Set<(...args: unknown[]) => void>>()
const mittEmitMock = vi.fn((event: string, ...args: unknown[]) => {
  mittHandlers.get(event)?.forEach((fn) => fn(...args))
})
const mittOnMock = vi.fn((event: string, fn: (...args: unknown[]) => void) => {
  if (!mittHandlers.has(event)) mittHandlers.set(event, new Set())
  mittHandlers.get(event)!.add(fn)
})
const mittOffMock = vi.fn((event: string, fn: (...args: unknown[]) => void) => {
  mittHandlers.get(event)?.delete(fn)
})

vi.mock('@/router', () => ({ router: { currentRoute: { value: { meta: {} } } } }))

vi.mock('vue-router', () => ({
  useRouter: () => ({
    push: routerPush,
    currentRoute
  })
}))

vi.mock('@/utils/navigation', () => ({
  handleMenuJump: (...args: unknown[]) => handleMenuJumpMock(...args)
}))

vi.mock('@/utils/ui/animation', () => ({
  themeAnimation: (...args: unknown[]) => themeAnimationMock(...args)
}))

vi.mock('@/utils/sys', () => ({
  mittBus: {
    on: (...args: unknown[]) => mittOnMock(...(args as [string, (...a: unknown[]) => void])),
    off: (...args: unknown[]) => mittOffMock(...(args as [string, (...a: unknown[]) => void])),
    emit: (...args: unknown[]) => mittEmitMock(...(args as [string, ...unknown[]]))
  }
}))

vi.mock('@/utils/router', () => ({
  setPageTitle: vi.fn(),
  formatMenuTitle: (title: string) => {
    const map: Record<string, string> = {
      'menus.system.user': '用户管理',
      'menus.system.role': '角色管理',
      'menus.system.dept': '部门管理',
      'menus.dashboard.console': '工作台'
    }
    return map[title] || title
  }
}))

vi.mock('@/api/search', () => ({
  fetchSearchSuggest: (keyword: string) => fetchSearchSuggestMock(keyword)
}))

vi.mock('@/hooks/core/useCommon', () => ({
  useCommon: () => ({
    homePath: homePathRef,
    refresh: refreshMock
  })
}))

vi.mock('@/store/modules/menu', () => ({
  useMenuStore: () => ({
    menuList: menuListRef
  })
}))

vi.mock('@/store/modules/user', () => ({
  useUserStore: () => ({
    searchHistory: searchHistoryRef,
    setSearchHistory: (list: AppRouteRecord[]) => {
      searchHistoryRef.value = list
      setSearchHistoryMock(list)
    },
    setLanguage: setLanguageMock
  })
}))

vi.mock('@/store/modules/worktab', () => ({
  useWorktabStore: () => ({
    opened: openedTabsRef
  })
}))

vi.mock('@/store/modules/setting', () => ({
  useSettingStore: () => ({
    isDark: isDarkRef
  })
}))

vi.mock('@/components/core/base/art-svg-icon/index.vue', () => ({
  default: {
    name: 'ArtSvgIcon',
    props: { icon: String },
    template: '<span class="stub-svg-icon" :data-icon="icon" />'
  }
}))

import ArtGlobalSearch from '@/components/core/layouts/art-global-search/index.vue'

let app: App | null = null
let host: HTMLElement | null = null
let scrollIntoViewSpy: ReturnType<typeof vi.fn>

async function flushTicks(count = 4) {
  for (let i = 0; i < count; i++) {
    await Promise.resolve()
    await nextTick()
  }
}

async function mountComponent(locale: 'zh' | 'en' = 'zh') {
  host = document.createElement('div')
  document.body.appendChild(host)
  // 与真实切换入口共用应用级 i18n，每次挂载先复位到测试指定语言。
  await initLocale(locale === 'zh' ? LanguageEnum.ZH : LanguageEnum.EN)
  app = createApp(ArtGlobalSearch)
  app.use(ElementPlus).use(i18n)
  app.mount(host)
  await flushTicks()
}

function dispatchKey(key: string, init: KeyboardEventInit = {}) {
  const evt = new KeyboardEvent('keydown', { key, bubbles: true, cancelable: true, ...init })
  document.dispatchEvent(evt)
  return evt
}

async function openDialog() {
  mittEmitMock('openSearchDialog')
  await flushTicks(5)
}

function getComboboxInput(): HTMLInputElement {
  const el = document.body.querySelector('input[role="combobox"]') as HTMLInputElement | null
  if (!el) throw new Error('Combobox input not found')
  return el
}

async function typeQuery(val: string) {
  const input = getComboboxInput()
  input.value = val
  input.dispatchEvent(new Event('input', { bubbles: true }))
  await flushTicks()
}

function getOptions(): HTMLElement[] {
  return Array.from(document.body.querySelectorAll('[role="listbox"] [role="option"]'))
}

function getActiveOption(): HTMLElement | null {
  const input = getComboboxInput()
  const activeId = input.getAttribute('aria-activedescendant')
  if (!activeId) return null
  return document.getElementById(activeId)
}

beforeEach(() => {
  vi.useFakeTimers()
  scrollIntoViewSpy = vi.fn()
  HTMLElement.prototype.scrollIntoView = scrollIntoViewSpy
  mittHandlers.clear()
  currentRoute.value = { path: '/dashboard/console' }
  homePathRef.value = '/dashboard/console'
  isDarkRef.value = false
  menuListRef.value = [
    {
      path: '/system',
      name: 'System',
      meta: { title: '系统管理' },
      children: [
        { path: '/system/user', name: 'User', meta: { title: 'menus.system.user' } },
        { path: '/system/role', name: 'Role', meta: { title: 'menus.system.role' } },
        { path: '/system/dept', name: 'Dept', meta: { title: 'menus.system.dept' } }
      ]
    } as AppRouteRecord
  ]
  openedTabsRef.value = []
  searchHistoryRef.value = []
  fetchSearchSuggestMock.mockResolvedValue([])
})

afterEach(() => {
  app?.unmount()
  app = null
  host?.remove()
  host = null
  document.body.innerHTML = ''
  vi.useRealTimers()
})

describe('ArtGlobalSearch 全局命令面板', () => {
  it('仅命中 dataResult 时 ArrowDown 不产生 NaN，并支持 Enter 跳转与 scrollIntoView', async () => {
    fetchSearchSuggestMock.mockResolvedValue([
      {
        type: 'user',
        typeName: '用户',
        title: '张三',
        subtitle: '研发部',
        path: '/system/user?id=101'
      },
      {
        type: 'user',
        typeName: '用户',
        title: '张三丰',
        subtitle: '武当组',
        path: '/system/user?id=102'
      }
    ])

    await mountComponent()
    await openDialog()

    await typeQuery('张三')
    expect(document.body.querySelector('[data-testid="search-loading"]')).not.toBeNull()

    await vi.advanceTimersByTimeAsync(300)
    await flushTicks(5)

    expect(document.body.querySelector('[data-testid="search-loading"]')).toBeNull()
    const options = getOptions()
    expect(options).toHaveLength(2)
    expect(getActiveOption()?.textContent).toContain('张三')

    // ArrowDown 切换至第二项，无 NaN
    dispatchKey('ArrowDown')
    await flushTicks()
    const second = getActiveOption()
    expect(second?.id).toBe('art-search-opt-1')
    expect(second?.getAttribute('aria-selected')).toBe('true')
    expect(second?.textContent).toContain('张三丰')
    expect(scrollIntoViewSpy).toHaveBeenCalledWith({ block: 'nearest' })

    // 再按一次 ArrowDown 循环回第一项
    dispatchKey('ArrowDown')
    await flushTicks()
    expect(getActiveOption()?.id).toBe('art-search-opt-0')

    // ArrowUp 反向循环回最后一项
    dispatchKey('ArrowUp')
    await flushTicks()
    expect(getActiveOption()?.id).toBe('art-search-opt-1')

    // Enter 跳转对应业务详情
    dispatchKey('Enter')
    await flushTicks()
    expect(routerPush).toHaveBeenCalledWith('/system/user?id=102')
  })

  it('跨分组键盘导航：actions -> menus -> data 无缝循环', async () => {
    menuListRef.value = [
      {
        path: '/system/settings-audit',
        name: 'SettingsAudit',
        meta: { title: '设置审计' }
      } as AppRouteRecord
    ]
    fetchSearchSuggestMock.mockResolvedValue([
      {
        type: 'notice',
        typeName: '通知',
        title: '设置变更通知',
        subtitle: null,
        path: '/system/notice?id=9'
      }
    ])

    await mountComponent()
    await openDialog()
    await typeQuery('设置')
    await vi.advanceTimersByTimeAsync(300)
    await flushTicks(5)

    const options = getOptions()
    expect(options).toHaveLength(3)
    expect(options[0].textContent).toContain('打开系统设置')
    expect(options[1].textContent).toContain('设置审计')
    expect(options[2].textContent).toContain('设置变更通知')

    expect(getActiveOption()?.id).toBe('art-search-opt-0')

    dispatchKey('ArrowDown')
    await flushTicks()
    expect(getActiveOption()?.id).toBe('art-search-opt-1')

    dispatchKey('ArrowDown')
    await flushTicks()
    expect(getActiveOption()?.id).toBe('art-search-opt-2')

    dispatchKey('Enter')
    await flushTicks()
    expect(routerPush).toHaveBeenCalledWith('/system/notice?id=9')
  })

  it('空查询展示最近访问页签（倒序、排除当前页、最多 5 个）与精简核心动作', async () => {
    currentRoute.value = { path: '/tab-6' }
    openedTabsRef.value = [1, 2, 3, 4, 5, 6, 7].map((n) => ({
      title: `页签-${n}`,
      path: `/tab-${n}`,
      name: `Tab${n}`,
      keepAlive: false
    }))

    await mountComponent()
    await openDialog()

    const recentGroup = document.body.querySelector('[aria-labelledby="search-group-recent"]')
    const recentItems = Array.from(recentGroup?.querySelectorAll('[role="option"]') ?? [])
    expect(recentItems).toHaveLength(5)
    expect(recentItems.map((el) => el.textContent?.trim())).toEqual([
      '页签-7',
      '页签-5',
      '页签-4',
      '页签-3',
      '页签-2'
    ])

    const actionGroup = document.body.querySelector('[aria-labelledby="search-group-actions"]')
    const actionItems = Array.from(actionGroup?.querySelectorAll('[role="option"]') ?? [])
    // 空查询精简展示 4 个核心动作（切换语言仅在搜索时匹配展示）
    expect(actionItems).toHaveLength(4)
    expect(actionGroup?.textContent).not.toContain('切换语言')
  })

  it('无命中时展示清晰空态，且防竞态丢弃过期联想响应', async () => {
    let resolveSlow!: (rows: SearchSuggestItem[]) => void
    fetchSearchSuggestMock
      .mockImplementationOnce(
        () =>
          new Promise<SearchSuggestItem[]>((resolve) => {
            resolveSlow = resolve
          })
      )
      .mockResolvedValueOnce([])

    await mountComponent()
    await openDialog()

    // 第一次请求挂起
    await typeQuery('zzz-old')
    await vi.advanceTimersByTimeAsync(300)
    await flushTicks()
    expect(document.body.querySelector('[data-testid="search-loading"]')).not.toBeNull()

    // 第二次请求先完成并返回空
    await typeQuery('不存在的词')
    await vi.advanceTimersByTimeAsync(300)
    await flushTicks(5)

    // 过期请求此时才返回，不应污染当前空态
    resolveSlow([
      {
        type: 'user',
        typeName: '用户',
        title: '过期结果',
        subtitle: null,
        path: '/stale'
      }
    ])
    await flushTicks(5)

    const empty = document.body.querySelector('[data-testid="search-empty"]')
    expect(empty).not.toBeNull()
    expect(empty?.textContent).toContain('不存在的词')
    expect(getOptions()).toHaveLength(0)
  })

  it('快捷动作：主题切换 / 语言切换 / 锁屏 / 系统设置 / 返回工作台均可触发', async () => {
    await mountComponent('zh')

    // 1) 主题切换
    await openDialog()
    await typeQuery('dark')
    dispatchKey('Enter')
    await flushTicks()
    expect(themeAnimationMock).toHaveBeenCalledTimes(1)

    // 2) 语言切换
    await openDialog()
    await typeQuery('english')
    dispatchKey('Enter')
    await flushTicks()
    expect(unref(i18n.global.locale)).toBe('en')
    expect(setPageTitle).toHaveBeenCalledTimes(1)
    expect(setLanguageMock).toHaveBeenCalledWith('en')
    await vi.advanceTimersByTimeAsync(60)
    expect(refreshMock).toHaveBeenCalledTimes(1)

    // 3) 锁定屏幕
    await openDialog()
    await typeQuery('lock')
    dispatchKey('Enter')
    await flushTicks()
    expect(mittEmitMock).toHaveBeenCalledWith('openLockScreen')

    // 4) 打开系统设置
    await openDialog()
    await typeQuery('settings')
    dispatchKey('Enter')
    await flushTicks()
    expect(mittEmitMock).toHaveBeenCalledWith('openSetting')

    // 5) 返回工作台
    await openDialog()
    await typeQuery('workbench')
    dispatchKey('Enter')
    await flushTicks()
    expect(routerPush).toHaveBeenCalledWith('/dashboard/console')
  })

  it('历史删除按钮为原生 button 且带 aria-label，点击仅删历史不导航', async () => {
    searchHistoryRef.value = [
      { path: '/system/user', name: 'User', meta: { title: 'menus.system.user' } } as AppRouteRecord
    ]

    await mountComponent()
    await openDialog()

    const delBtn = document.body.querySelector(
      'button.history-delete-btn'
    ) as HTMLButtonElement | null
    expect(delBtn).not.toBeNull()
    expect(delBtn?.getAttribute('type')).toBe('button')
    expect(delBtn?.getAttribute('aria-label')).toContain('用户管理')

    delBtn!.click()
    await flushTicks()

    expect(setSearchHistoryMock).toHaveBeenCalledTimes(1)
    expect(searchHistoryRef.value).toHaveLength(0)
    expect(handleMenuJumpMock).not.toHaveBeenCalled()
  })

  it('Combobox ARIA 完整，Escape 关闭后焦点恢复至原触发元素', async () => {
    await mountComponent()

    const trigger = document.createElement('button')
    trigger.textContent = '搜索触发器'
    document.body.appendChild(trigger)
    trigger.focus()
    expect(document.activeElement).toBe(trigger)

    await openDialog()

    const input = getComboboxInput()
    expect(input.getAttribute('role')).toBe('combobox')
    expect(input.getAttribute('aria-expanded')).toBe('true')
    const controls = input.getAttribute('aria-controls')
    expect(controls).toBe('art-global-search-listbox')
    expect(document.getElementById(controls!)).not.toBeNull()
    expect(input.getAttribute('aria-activedescendant')).toBe('art-search-opt-0')

    dispatchKey('Escape')
    await flushTicks(5)
    expect(document.activeElement).toBe(trigger)
  })

  it('卸载时解绑 mittBus 与 keydown 监听', async () => {
    const removeListenerSpy = vi.spyOn(document, 'removeEventListener')
    await mountComponent()

    const registeredHandler = mittOnMock.mock.calls.find(
      (call) => call[0] === 'openSearchDialog'
    )?.[1]
    expect(typeof registeredHandler).toBe('function')

    app?.unmount()
    app = null

    expect(mittOffMock).toHaveBeenCalledWith('openSearchDialog', registeredHandler)
    expect(removeListenerSpy).toHaveBeenCalledWith('keydown', expect.any(Function))
  })
})
