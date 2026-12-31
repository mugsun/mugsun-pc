/**
 * 全局快捷键注册表（P2-1）
 *
 * 维护全站快捷键清单，供 `?` 速查弹窗分组展示，并自动适配 macOS 与 Win/Linux 修饰键文案。
 *
 * @module hooks/core/useShortcutRegistry
 */
import { readonly, ref } from 'vue'
import i18n from '@/locales'

export interface ShortcutEntry {
  /** 唯一标识 */
  id: string
  /** 分组标题 */
  group: string
  /** 按键组合（使用 'Mod' 表示 macOS ⌘ / Win & Linux Ctrl） */
  keys: string[]
  /** 可选 macOS 专属按键覆盖 */
  macKeys?: string[]
  /** 功能说明 */
  description: string
}

function tr(key: string, fallback: string): string {
  const globalI18n = i18n?.global as
    { te?: (k: string) => boolean; t?: (k: string) => string } | undefined
  if (globalI18n?.te?.(key) && globalI18n.t) {
    return globalI18n.t(key)
  }
  return fallback
}

export function isMacPlatform(): boolean {
  if (typeof navigator === 'undefined') return false
  return /MAC/i.test(navigator.platform || navigator.userAgent)
}

export function formatShortcutKeys(keys: readonly string[], isMac = isMacPlatform()): string[] {
  return keys.map((key) => {
    switch (key) {
      case 'Mod':
        return isMac ? '⌘' : 'Ctrl'
      case 'Alt':
        return isMac ? '⌥' : 'Alt'
      case 'Shift':
        return isMac ? '⇧' : 'Shift'
      case 'Enter':
        return '↵'
      default:
        return key
    }
  })
}

export function isEditableTarget(target: EventTarget | null): boolean {
  if (!target || !(target instanceof HTMLElement)) return false
  const tag = target.tagName.toLowerCase()
  if (tag === 'input' || tag === 'textarea' || tag === 'select') return true
  if (target.isContentEditable) return true
  if (target.getAttribute('role') === 'textbox') return true
  return Boolean(
    target.closest(
      '[contenteditable]:not([contenteditable="false"]), [role="textbox"], .el-input, .el-textarea, .w-e-text-container'
    )
  )
}

/** Element Plus 会缓存已关闭的遮罩，不能只检查 DOM 是否存在。 */
export function hasOpenDialog(): boolean {
  const dialogs = document.querySelectorAll(
    'dialog[open], [role="dialog"], [role="alertdialog"], .el-dialog, .el-drawer, .el-message-box'
  )
  return Array.from(dialogs).some((dialog) => {
    for (let el: Element | null = dialog; el; el = el.parentElement) {
      if (el.matches('[hidden], [aria-hidden="true"]')) return false
      const style = getComputedStyle(el)
      if (style.display === 'none' || style.visibility === 'hidden') return false
    }
    return true
  })
}

function createBuiltinShortcuts(): ShortcutEntry[] {
  const navGroup = tr('components.shortcutDialog.groupNav', '全局导航')
  const generalGroup = tr('components.shortcutDialog.groupGeneral', '通用操作')
  return [
    {
      id: 'global-search',
      group: navGroup,
      keys: ['Mod', 'K'],
      description: tr('components.shortcutDialog.descSearch', '打开全局命令面板与菜单搜索')
    },
    {
      id: 'screen-lock',
      group: navGroup,
      keys: ['Alt', 'L'],
      description: tr('components.shortcutDialog.descLock', '锁定当前屏幕')
    },
    {
      id: 'shortcut-help',
      group: generalGroup,
      keys: ['?'],
      description: tr('components.shortcutDialog.descHelp', '打开快捷键速查弹窗')
    },
    {
      id: 'close-overlay',
      group: generalGroup,
      keys: ['Esc'],
      description: tr('components.shortcutDialog.descClose', '关闭当前弹窗、抽屉或命令面板')
    }
  ]
}

const registry = ref<ShortcutEntry[]>([])

function ensureBuiltins(): void {
  if (registry.value.length > 0) return
  registry.value = createBuiltinShortcuts()
}

export function registerShortcut(entry: ShortcutEntry): void {
  ensureBuiltins()
  const index = registry.value.findIndex((item) => item.id === entry.id)
  if (index >= 0) {
    registry.value.splice(index, 1, entry)
  } else {
    registry.value.push(entry)
  }
}

export function unregisterShortcut(id: string): void {
  const index = registry.value.findIndex((item) => item.id === id)
  if (index >= 0) {
    registry.value.splice(index, 1)
  }
}

export function listShortcuts(): readonly ShortcutEntry[] {
  ensureBuiltins()
  return registry.value
}

export function useShortcutRegistry() {
  ensureBuiltins()
  return {
    shortcuts: readonly(registry),
    registerShortcut,
    unregisterShortcut,
    listShortcuts,
    formatShortcutKeys,
    isMacPlatform
  }
}
