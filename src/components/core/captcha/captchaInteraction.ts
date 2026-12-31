import { computed, ref } from 'vue'
import { useResizeObserver } from '@vueuse/core'
import type { SliderChallenge } from '@/api/captcha'
import {
  clampOffset,
  clampRotateSteps,
  cssScale,
  displayKeyboardStep,
  normalizeAngle,
  rotateAngleToTravel,
  rotateKeyboardStep,
  shellLayout,
  toLayoutPx,
  type ClickPoint
} from '@/utils/captcha'

// 步数以服务端给出的原图单位累计，最后才换算成显示像素，避免连续小步的舍入误差。
export function stepSlider(
  steps: number,
  delta: number,
  challenge: Pick<SliderChallenge, 'keyboardStep' | 'bgWidth'>,
  width: number,
  max: number
) {
  const step = displayKeyboardStep(challenge.keyboardStep, challenge.bgWidth, width)
  const limit = step > 0 ? Math.floor(max / step + 1e-6) : 0
  const next = Math.min(limit, Math.max(0, steps + delta))
  return { steps: next, offset: clampOffset(next * step, max) }
}

export function stepRotation(
  steps: number,
  delta: number,
  keyboardStep: number | undefined,
  width: number
) {
  const step = rotateKeyboardStep(keyboardStep)
  const next = clampRotateSteps(steps + delta, step)
  const angle = normalizeAngle(next * step)
  return { steps: next, angle, offset: rotateAngleToTravel(angle, width) }
}

export function clampPoint(point: ClickPoint, width: number, height: number): ClickPoint {
  return {
    x: Math.max(0, Math.min(width, point.x)),
    y: Math.max(0, Math.min(height, point.y))
  }
}

export function pointerPosition(
  event: MouseEvent,
  stage: HTMLElement,
  width: number,
  height: number
) {
  const rect = stage.getBoundingClientRect()
  const scale = cssScale(rect.width, stage.offsetWidth)
  return clampPoint(
    {
      x: toLayoutPx(event.clientX - rect.left, scale),
      y: toLayoutPx(event.clientY - rect.top, scale)
    },
    width,
    height
  )
}

// 左右按阅读顺序移动，上下保留当前列。
export function moveTile(position: number, delta: ClickPoint, rows: number, cols: number) {
  if (delta.y) {
    const row = Math.max(0, Math.min(rows - 1, Math.floor(position / cols) + delta.y))
    return row * cols + (position % cols)
  }
  return Math.max(0, Math.min(rows * cols - 1, position + delta.x))
}

/** 外壳可以缩放，提交的宽度和面板坐标始终使用布局像素。 */
export function useCaptchaLayout() {
  const displayWidth = ref(320)
  const shellScale = ref(1)
  const boxHeight = ref(0)
  const wrapRef = ref<HTMLElement>()
  const outerRef = ref<HTMLElement>()
  const measure = () => {
    const width = outerRef.value?.clientWidth
    if (!width) return
    const layout = shellLayout(width)
    displayWidth.value = layout.width
    shellScale.value = layout.scale
    boxHeight.value = wrapRef.value?.offsetHeight ?? 0
  }
  useResizeObserver([outerRef, wrapRef], measure)
  const boxStyle = computed(() =>
    shellScale.value < 1
      ? {
          width: `${displayWidth.value}px`,
          transform: `scale(${shellScale.value})`,
          transformOrigin: 'top left'
        }
      : undefined
  )
  const outerStyle = computed(() =>
    shellScale.value < 1 && boxHeight.value
      ? { height: `${Math.ceil(boxHeight.value * shellScale.value)}px` }
      : undefined
  )
  return { displayWidth, shellScale, wrapRef, outerRef, boxStyle, outerStyle, measure }
}
