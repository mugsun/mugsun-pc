<!-- 拼图还原面板（2×2）：点两块交换，或拖一块到另一块上交换；点「完成」提交 -->
<template>
  <div class="cp-panel">
    <div
      ref="stageRef"
      class="cp-stage cp-jigsaw"
      role="group"
      :aria-label="t('pages.auth.slider.jigsawHint')"
      :aria-describedby="hintId"
      :style="{
        width: `${width}px`,
        height: `${bgHeight}px`,
        gridTemplateColumns: `repeat(${cols}, 1fr)`,
        gridTemplateRows: `repeat(${rows}, 1fr)`
      }"
    >
      <button
        v-for="(cell, pos) in order"
        :key="cell"
        type="button"
        class="cp-tile"
        :class="{ 'is-selected': selected === pos, 'is-over': overPos === pos }"
        :data-pos="pos"
        :tabindex="pos === focusIndex ? 0 : -1"
        @focus="focusIndex = pos"
        @keydown="onKeydown($event, pos)"
        @click="onTileClick($event, pos)"
        :aria-label="t('pages.auth.slider.jigsawTile', { n: pos + 1 })"
        :aria-pressed="selected === pos"
        :disabled="disabled"
        :style="{ backgroundImage: `url(${challenge.tiles[cell]})`, backgroundSize: '100% 100%' }"
        @pointerdown="onPointerDown($event, pos)"
        @pointermove="onPointerMove"
        @pointerup="onPointerUp($event, pos)"
        @pointercancel="cancelDrag"
      />
      <slot name="overlay" />
    </div>
    <div class="cp-actions" :style="{ width: `${width}px` }">
      <span class="cp-progress">{{ t('pages.auth.slider.jigsawHint') }}</span>
      <button
        type="button"
        class="cp-btn cp-btn--primary"
        :disabled="disabled || !moved"
        @click="submit"
      >
        {{ t('pages.auth.slider.jigsawSubmit') }}
      </button>
    </div>
    <p :id="hintId" class="cp-sr-only">{{ t('c6CoreUi.captcha.jigsawKeys') }}</p>
    <div class="cp-sr-only" role="status" aria-live="polite">{{ live }}</div>
  </div>
</template>

<script setup lang="ts">
  import { useId } from 'vue'
  import { useI18n } from 'vue-i18n'
  import { getCaptchaKeyAction } from './captchaAccessibility'
  import { moveTile } from './captchaInteraction'
  import type { JigsawChallenge } from '@/api/captcha'
  import {
    buildJigsawAnswer,
    initialOrder,
    swapTiles,
    toDisplay,
    type InputMode,
    type PanelSubmit,
    type TrackPoint
  } from '@/utils/captcha'

  defineOptions({ name: 'JigsawPanel' })

  const props = defineProps<{
    challenge: JigsawChallenge
    width: number
    disabled: boolean
    inputMode: InputMode
  }>()
  const emit = defineEmits<{ submit: [part: PanelSubmit]; wantMode: [mode: InputMode] }>()
  const { t } = useI18n()

  // tiles 按当前打乱后的位置给出：初始 order = [0..n-1]，order[cell] = 该格放的 tiles 下标
  const rows = computed(() => props.challenge.grid?.rows || 2)
  const cols = computed(() => props.challenge.grid?.cols || 2)
  const order = ref<number[]>(initialOrder(rows.value, cols.value))
  const selected = ref<number | null>(null)
  const overPos = ref<number | null>(null)
  const moved = ref(false)
  const hintId = useId()
  const focusIndex = ref(0)
  const live = ref('')
  const stageRef = ref<HTMLElement>()
  // bgDisplayWidth = 整个网格显示宽度；高度按原始网格比例
  const bgHeight = computed(() =>
    Math.round(
      toDisplay(
        props.challenge.bgHeight || props.challenge.tileHeight * rows.value,
        props.challenge.bgWidth || props.challenge.tileWidth * cols.value,
        props.width
      )
    )
  )
  let startTime = 0
  let track: TrackPoint[] = []
  let drag: { from: number; x: number; y: number; active: boolean } | null = null

  function record(pos: number) {
    if (!startTime) startTime = Date.now()
    track.push({ x: pos % cols.value, y: Math.floor(pos / cols.value), t: Date.now() - startTime })
  }

  function swap(a: number, b: number) {
    order.value = swapTiles(order.value, a, b)
    moved.value = true
    live.value = t('c6CoreUi.captcha.swapped', { first: a + 1, second: b + 1 })
    record(b)
    selected.value = null
  }

  function posAt(x: number, y: number): number | null {
    const el = document.elementFromPoint(x, y) as HTMLElement | null
    if (!el || !stageRef.value?.contains(el)) return null
    const v = el.closest<HTMLElement>('.cp-tile')?.dataset.pos
    return v === undefined ? null : Number(v)
  }

  function onPointerDown(e: PointerEvent, pos: number) {
    if (props.disabled || (e.pointerType === 'mouse' && e.button !== 0)) return
    drag = { from: pos, x: e.clientX, y: e.clientY, active: false }
    ;(e.currentTarget as HTMLElement).setPointerCapture?.(e.pointerId)
  }
  function onPointerMove(e: PointerEvent) {
    if (!drag) return
    if (!drag.active && Math.hypot(e.clientX - drag.x, e.clientY - drag.y) > 8) drag.active = true
    if (drag.active) overPos.value = posAt(e.clientX, e.clientY)
  }
  function onPointerUp(e: PointerEvent, pos: number) {
    const el = e.currentTarget as HTMLElement
    if (el.hasPointerCapture?.(e.pointerId)) el.releasePointerCapture(e.pointerId)
    if (!drag) return
    const d = drag
    drag = null
    overPos.value = null
    if (d.active) {
      const to = posAt(e.clientX, e.clientY)
      if (to !== null && to !== d.from) swap(d.from, to)
      return
    }
    selectTile(pos)
  }

  function focusTile(pos: number) {
    focusIndex.value = pos
    nextTick(() => stageRef.value?.querySelector<HTMLElement>(`[data-pos="${pos}"]`)?.focus())
  }

  function onKeydown(event: KeyboardEvent, pos: number) {
    if (props.disabled || drag) return
    const action = getCaptchaKeyAction(event, 'jigsaw')
    if (!action) {
      if (event.repeat && (event.key === 'Enter' || event.key === ' ')) event.preventDefault()
      return
    }
    event.preventDefault()
    if (action.type === 'move') {
      focusTile(moveTile(pos, action, rows.value, cols.value))
    } else if (action.type === 'submit' && moved.value && selected.value === null) {
      submit()
    } else {
      selectTile(pos)
      focusTile(pos)
    }
  }

  // 读屏器会直接派发 click。真实指针由上面的 pointerup 处理，不能再交换一次。
  function onTileClick(event: MouseEvent, pos: number) {
    if (event.detail === 0 && !props.disabled) {
      selectTile(pos)
      focusTile(pos)
    }
  }

  function selectTile(pos: number) {
    if (props.disabled) return
    if (selected.value === null) {
      selected.value = pos
      record(pos)
      live.value = t('pages.auth.slider.jigsawSelected', { n: pos + 1 })
    } else if (selected.value === pos) {
      selected.value = null
      live.value = t('c6CoreUi.captcha.deselected')
    } else {
      swap(selected.value, pos)
    }
  }
  function cancelDrag() {
    drag = null
    overPos.value = null
  }

  function submit() {
    if (props.disabled || !moved.value) return
    emit('submit', {
      answer: buildJigsawAnswer(order.value),
      track: track.slice(),
      startTime,
      endTime: Date.now(),
      keyPresses: null
    })
  }

  defineExpose({ focus: () => focusTile(focusIndex.value) })
</script>
