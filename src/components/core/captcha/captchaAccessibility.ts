import { computed, type Ref } from 'vue'
import { useI18n } from 'vue-i18n'
import { keyboardPressCount, KEY_SHIFT_MULTIPLIER, type CaptchaPanelKind } from '@/utils/captcha'

export type CaptchaStatus =
  | 'loading'
  | 'ready'
  | 'verifying'
  | 'success'
  | 'failed'
  | 'limited'
  | 'error'
  | 'noAccessible'
  | 'unavailable'

type CaptchaAction =
  { type: 'move'; x: number; y: number } | { type: 'submit' } | { type: 'select' }

/** 按住方向键时可以连续移动，按住确认键只选中或提交一次。 */
export function getCaptchaKeyAction(
  event: KeyboardEvent,
  panel: CaptchaPanelKind
): CaptchaAction | null {
  if (
    event.defaultPrevented ||
    event.isComposing ||
    event.keyCode === 229 ||
    event.ctrlKey ||
    event.altKey ||
    event.metaKey
  )
    return null
  if (event.key === 'Enter') return event.repeat ? null : { type: 'submit' }
  const dx = keyboardPressCount(event.key, event.shiftKey)
  if (dx !== null) return { type: 'move', x: dx, y: 0 }
  if (panel === 'slider' || panel === 'rotate') return null
  if (panel === 'jigsaw' && event.key === ' ') return event.repeat ? null : { type: 'select' }
  const step = event.shiftKey ? KEY_SHIFT_MULTIPLIER : 1
  if (event.key === 'ArrowUp') return { type: 'move', x: 0, y: -step }
  if (event.key === 'ArrowDown') return { type: 'move', x: 0, y: step }
  return null
}

export function useCaptchaDescriptions() {
  const { t } = useI18n()
  return {
    sliderValue: (offset: number, max: number) =>
      t('c6CoreUi.captcha.sliderValue', { value: Math.round(offset), max: Math.round(max) }),
    rotationValue: (degrees: number) =>
      t('c6CoreUi.captcha.rotationValue', { degrees: Math.round(degrees) }),
    cursorPosition: (x: number, y: number) =>
      t('c6CoreUi.captcha.cursorPosition', { x: Math.round(x), y: Math.round(y) })
  }
}

export function useCaptchaStatusText(status: Ref<CaptchaStatus>, retryLeft: Ref<number>) {
  const { t } = useI18n()
  return computed(() => {
    switch (status.value) {
      case 'loading':
        return t('pages.auth.slider.loading')
      case 'verifying':
        return t('pages.auth.slider.verifying')
      case 'success':
        return t('pages.auth.slider.success')
      case 'failed':
        return t('pages.auth.slider.failed')
      case 'limited':
        return t('pages.auth.slider.limited', { s: retryLeft.value })
      case 'error':
        return t('pages.auth.slider.networkError')
      case 'noAccessible':
        return t('pages.auth.slider.noAccessible')
      case 'unavailable':
        return t('pages.auth.slider.unavailable')
      default:
        return ''
    }
  })
}
