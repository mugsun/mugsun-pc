import { computed, onMounted, onUnmounted, ref, watch, type Ref } from 'vue'
import { useResizeObserver } from '@vueuse/core'
import type { WorkTab } from '@/types'

export function useWorktabScroll(
  list: Readonly<Ref<WorkTab[]>>,
  activeTabIndex: Readonly<Ref<number>>
) {
  const scrollRef = ref<HTMLElement | null>(null)
  const tabsRef = ref<HTMLElement | null>(null)
  const scrollState = ref({ translateX: 0, transition: '' })
  const minX = ref(0)
  const canScrollLeft = computed(() => scrollState.value.translateX < 0)
  const canScrollRight = computed(() => scrollState.value.translateX > minX.value)
  let transitionTimer: ReturnType<typeof setTimeout> | undefined

  function measure() {
    const viewport = scrollRef.value
    const strip = tabsRef.value
    if (!viewport || !strip) return 0
    const width = viewport.offsetWidth || viewport.clientWidth
    minX.value = Math.min(0, width - Math.max(strip.scrollWidth, strip.offsetWidth))
    return width
  }

  const clamp = (x: number) => Math.max(minX.value, Math.min(0, x))

  function moveTo(x: number, smooth: boolean) {
    const state = scrollState.value
    const next = clamp(x)
    if (next === state.translateX) return
    clearTimeout(transitionTimer)
    if (smooth && !window.matchMedia?.('(prefers-reduced-motion: reduce)').matches) {
      state.transition = 'transform 280ms cubic-bezier(0.22, 1, 0.36, 1)'
      transitionTimer = setTimeout(() => {
        state.transition = ''
      }, 300)
    } else {
      state.transition = ''
    }
    state.translateX = next
  }

  function ensureActiveTabVisible({ smooth = true, index = activeTabIndex.value } = {}) {
    const width = measure()
    if (!width) return
    const target = tabsRef.value?.children[index] as HTMLElement | undefined
    let x = clamp(scrollState.value.translateX)
    if (target) {
      const left = target.offsetLeft
      const right = left + target.offsetWidth
      if (left + x < 0 || target.offsetWidth >= width) x = -left
      else if (right + x > width) x = width - right
    }
    moveTo(x, smooth)
  }

  function tabButton(index: number) {
    return tabsRef.value?.children[index]?.querySelector<HTMLButtonElement>('[role="tab"]')
  }

  function focusTabAt(index: number) {
    tabButton(index)?.focus({ preventScroll: true })
    ensureActiveTabVisible({ index })
  }

  const offsets = () =>
    Array.from(tabsRef.value?.children ?? [], (el) => (el as HTMLElement).offsetLeft)
  function scrollTabs(direction: -1 | 1) {
    if (!measure()) return
    const edge = -scrollState.value.translateX
    const positions = offsets()
    const target =
      direction > 0
        ? (positions.find((x) => x > edge + 1) ?? -minX.value)
        : (positions.reverse().find((x) => x < edge - 1) ?? 0)
    moveTo(-target, true)
  }

  function handleWheelScroll(event: WheelEvent) {
    if (event.ctrlKey || !measure() || !minX.value) return
    const delta = Math.abs(event.deltaX) > Math.abs(event.deltaY) ? event.deltaX : event.deltaY
    const next = clamp(scrollState.value.translateX - delta)
    if (next === scrollState.value.translateX) return
    event.preventDefault()
    moveTo(next, false)
  }

  let touchX = 0
  function handleTouchStart(event: TouchEvent) {
    touchX = event.touches[0].clientX
    measure()
  }
  function handleTouchMove(event: TouchEvent) {
    const x = event.touches[0].clientX
    moveTo(scrollState.value.translateX + x - touchX, false)
    touchX = x
  }
  function handleTouchEnd() {
    const x = scrollState.value.translateX
    const nearest = [...offsets().map((offset) => -offset), minX.value].reduce(
      (best, pos) => (Math.abs(pos - x) < Math.abs(best - x) ? pos : best),
      0
    )
    moveTo(nearest, true)
  }

  onMounted(() => ensureActiveTabVisible({ smooth: false }))
  onUnmounted(() => clearTimeout(transitionTimer))
  watch(
    [activeTabIndex, () => list.value.map((tab) => tab.path), tabsRef],
    () => ensureActiveTabVisible(),
    { flush: 'post' }
  )
  useResizeObserver([scrollRef, tabsRef], () => {
    const focused = document.activeElement?.closest('.worktab-item')
    const index =
      focused && tabsRef.value ? Array.from(tabsRef.value.children).indexOf(focused) : -1
    ensureActiveTabVisible({ index: index < 0 ? activeTabIndex.value : index })
  })

  return {
    scrollRef,
    tabsRef,
    scrollState,
    canScrollLeft,
    canScrollRight,
    ensureActiveTabVisible,
    tabButton,
    focusTabAt,
    scrollTabs,
    handleWheelScroll,
    handleTouchStart,
    handleTouchMove,
    handleTouchEnd
  }
}
