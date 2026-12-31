import { onActivated, onBeforeUnmount, onDeactivated, onMounted } from 'vue'
import { hasOpenDialog, isEditableTarget } from '@/hooks/core/useShortcutRegistry'

/** Only active pages own shortcuts. Leave text editing, dialogs and native controls alone. */
export function usePageShortcuts(actions: Record<string, (() => void) | undefined>) {
  const onKey = (event: KeyboardEvent) => {
    if (
      event.defaultPrevented ||
      event.repeat ||
      event.isComposing ||
      event.ctrlKey ||
      event.metaKey ||
      event.altKey
    )
      return
    const key = event.key.toLowerCase()
    if (!Object.hasOwn(actions, key)) return
    const action = actions[key]
    if (
      !action ||
      isEditableTarget(event.target) ||
      isEditableTarget(document.activeElement) ||
      hasOpenDialog()
    )
      return
    if (
      key === 'enter' &&
      [event.target, document.activeElement].some(
        (el) =>
          el instanceof Element && el.closest('button, a, [role="button"], [role="link"], summary')
      )
    )
      return
    event.preventDefault()
    action()
  }
  const bind = () => window.addEventListener('keydown', onKey)
  const unbind = () => window.removeEventListener('keydown', onKey)
  onMounted(bind)
  onActivated(bind)
  onDeactivated(unbind)
  onBeforeUnmount(unbind)
}
