import { ref } from 'vue'

/** Listen on password inputs only. Keyup also catches the Caps Lock toggle itself. */
export function useCapsLock() {
  const capsLockOn = ref(false)
  const updateCapsLock = (event: Event | KeyboardEvent) => {
    if ('getModifierState' in event && typeof event.getModifierState === 'function') {
      capsLockOn.value = event.getModifierState('CapsLock')
    }
  }
  const resetCapsLock = () => {
    capsLockOn.value = false
  }
  return { capsLockOn, updateCapsLock, resetCapsLock }
}
