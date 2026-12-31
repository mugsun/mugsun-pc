import { nextTick, onMounted, onUnmounted, ref, watch, type Ref } from 'vue'
import { useI18n } from 'vue-i18n'
import { useWorktabStore } from '@/store/modules/worktab'
import { useCommon } from '@/hooks/core/useCommon'
import {
  hasOpenDialog,
  isEditableTarget,
  registerShortcut,
  unregisterShortcut
} from '@/hooks/core/useShortcutRegistry'
import type { useWorktabScroll } from './useWorktabScroll'

type TabCloseType = 'current' | 'left' | 'right' | 'other' | 'all'

export function useWorktabCloseGuard(
  activeTab: Readonly<Ref<string>>,
  showWorkTab: Readonly<Ref<boolean>>,
  scroll: ReturnType<typeof useWorktabScroll>
) {
  const store = useWorktabStore()
  const { homePath } = useCommon()
  const { t, locale } = useI18n()
  const isClosingTransaction = ref(false)
  const { tabsRef, tabButton, ensureActiveTabVisible } = scroll

  function candidates(type: TabCloseType, path: string) {
    const tabs = store.opened
    const index = tabs.findIndex((tab) => tab.path === path)
    if (tabs.length <= 1 || (type !== 'all' && index < 0)) return []
    const hasFixed = tabs.some((tab) => tab.fixedTab)
    return tabs.filter((tab, i) => {
      if (tab.fixedTab) return false
      switch (type) {
        case 'current':
          return i === index
        case 'left':
          return i < index
        case 'right':
          return i > index
        case 'other':
          return i !== index
        case 'all':
          return hasFixed || tab.path !== homePath.value
      }
    })
  }

  function focusPath(path: string) {
    const index = store.opened.findIndex((tab) => tab.path === path)
    tabButton(index)?.focus({ preventScroll: true })
  }

  async function closeWorktab(
    type: TabCloseType,
    path: string,
    { restoreKeyboardFocus = false } = {}
  ) {
    if (isClosingTransaction.value || !candidates(type, path).length) return false
    isClosingTransaction.value = true
    const activePathBefore = activeTab.value
    const focused = document.activeElement
    const focusedTabPathBefore =
      focused && tabsRef.value?.contains(focused)
        ? focused.closest<HTMLElement>('.worktab-item')?.dataset.path
        : undefined
    try {
      // 确认和原子提交均由 store 完成。取消时不触发滚动或更改页签。
      const closeActions = {
        current: () => store.removeTab(path),
        left: () => store.removeLeft(path),
        right: () => store.removeRight(path),
        other: () => store.removeOthers(path),
        all: () => store.removeAll()
      }
      const committed = await closeActions[type]()
      await nextTick()
      if (!committed) {
        if (
          activeTab.value === activePathBefore &&
          (restoreKeyboardFocus || focusedTabPathBefore || document.activeElement === document.body)
        ) {
          focusPath(focusedTabPathBefore ?? activePathBefore)
        }
        return false
      }

      ensureActiveTabVisible({ smooth: true })
      if (restoreKeyboardFocus || (focusedTabPathBefore && !focused?.isConnected))
        focusPath(activeTab.value)
      return true
    } finally {
      isClosingTransaction.value = false
    }
  }

  function handleShortcut(event: KeyboardEvent) {
    if (
      !event.altKey ||
      event.ctrlKey ||
      event.metaKey ||
      event.shiftKey ||
      (event.key.toLowerCase() !== 'w' && event.code !== 'KeyW')
    )
      return
    if (
      !showWorkTab.value ||
      event.isComposing ||
      event.defaultPrevented ||
      isEditableTarget(event.target) ||
      hasOpenDialog() ||
      !candidates('current', activeTab.value).length
    )
      return
    event.preventDefault()
    void closeWorktab('current', activeTab.value, { restoreKeyboardFocus: true })
  }

  const registerClose = () =>
    registerShortcut({
      id: 'worktab-close-current',
      group: t('components.shortcutDialog.groupNav'),
      description: t('c5ShellUx.worktab.closeCurrent'),
      keys: ['Alt', 'W']
    })
  onMounted(() => {
    registerClose()
    document.addEventListener('keydown', handleShortcut)
  })
  watch(locale, registerClose)
  onUnmounted(() => {
    document.removeEventListener('keydown', handleShortcut)
    unregisterShortcut('worktab-close-current')
  })
  return { closeWorktab, candidates, isClosingTransaction }
}
