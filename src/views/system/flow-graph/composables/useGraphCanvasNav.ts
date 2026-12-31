import { nextTick, onBeforeUnmount, onDeactivated, ref, watch, type Ref } from 'vue'

export function calculateFitZoom(
  width: number,
  height: number,
  stageWidth: number,
  stageHeight: number,
  min = 60,
  max = 140
): number {
  if ([width, height, stageWidth, stageHeight].some((v) => !Number.isFinite(v) || v <= 0))
    return 100
  const units = Math.min(width / stageWidth, height / stageHeight) * 20
  return Math.min(max, Math.max(min, Math.floor(units + 1e-8) * 5))
}

interface Controls {
  zoomIn: () => void
  zoomOut: () => void
  resetZoom: () => void
  min: number
  max: number
}

export function useGraphCanvasNav(visible: Ref<boolean>, zoom: Ref<number>, controls: Controls) {
  const viewport = ref<HTMLElement>()
  const stage = ref<HTMLElement>()
  let fitSeq = 0
  async function fitCanvas() {
    const view = viewport.value
    const content = stage.value
    if (!visible.value || !view || !content) return
    const seq = ++fitSeq
    const style = getComputedStyle(view)
    const px = (value: string) => parseFloat(value) || 0
    const width = view.clientWidth - px(style.paddingLeft) - px(style.paddingRight)
    const height = view.clientHeight - px(style.paddingTop) - px(style.paddingBottom)
    zoom.value = calculateFitZoom(
      width,
      height,
      content.offsetWidth,
      content.offsetHeight,
      controls.min,
      controls.max
    )
    await nextTick()
    if (seq === fitSeq && visible.value && view === viewport.value && content === stage.value) {
      view.scrollLeft = Math.max(0, (view.scrollWidth - view.clientWidth) / 2)
      view.scrollTop = Math.max(0, (view.scrollHeight - view.clientHeight) / 2)
    }
  }
  function onKey(event: KeyboardEvent) {
    if (!visible.value || event.defaultPrevented || event.isComposing || event.altKey) return
    if ((event.metaKey || event.ctrlKey) && !['+', '=', '-', '0'].includes(event.key)) return
    const editable =
      'input, textarea, select, [contenteditable="true"], [contenteditable=""], [role="textbox"], [role="combobox"], [role="listbox"], .el-select'
    if (
      (event.target instanceof Element && event.target.closest(editable)) ||
      document.activeElement?.closest(editable)
    )
      return
    const view = viewport.value
    if (!view) return
    const step = event.shiftKey ? 160 : 48
    switch (event.key) {
      case '+':
      case '=':
        controls.zoomIn()
        break
      case '-':
        controls.zoomOut()
        break
      case '0':
        controls.resetZoom()
        break
      case 'f':
      case 'F':
        void fitCanvas()
        break
      case 'ArrowLeft':
        view.scrollLeft -= step
        break
      case 'ArrowRight':
        view.scrollLeft += step
        break
      case 'ArrowUp':
        view.scrollTop -= step
        break
      case 'ArrowDown':
        view.scrollTop += step
        break
      default:
        return
    }
    event.preventDefault()
  }
  const stop = () => {
    fitSeq++
    window.removeEventListener('keydown', onKey)
  }
  watch(
    visible,
    (open) => {
      if (open) window.addEventListener('keydown', onKey)
      else stop()
    },
    { flush: 'sync', immediate: true }
  )
  onDeactivated(stop)
  onBeforeUnmount(stop)
  return { viewport, stage, fitCanvas }
}
