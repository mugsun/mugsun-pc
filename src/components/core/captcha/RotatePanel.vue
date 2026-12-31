<!--
  旋转题：background 浅化底图 + 居中叠放已旋转的圆图 piece；
  拖动条与显示底图等宽，按滑块左边缘位移算，最大行程 = bgDisplayWidth（拖到最右 = 360°）。
  键盘：每次 ←/→ 转 keyboardStep 度（服务端施加角为其整数倍，可精确转正）。
-->
<template>
  <div class="cp-panel">
    <div
      class="cp-stage cp-rotate-stage"
      :class="rotateFineHintClass(dragging, fine)"
      :style="{ width: `${width}px`, height: `${stageHeight}px` }"
    >
      <div class="cp-rotate-bg-wrap">
        <img class="cp-img cp-rotate-bg" :src="challenge.background" alt="" draggable="false" />
      </div>
      <div
        class="cp-rotate-wrap"
        :style="{
          width: `${diameter}px`,
          height: `${diameter}px`,
          left: `${(width - diameter) / 2}px`,
          top: `${(stageHeight - diameter) / 2}px`
        }"
      >
        <img
          class="cp-rotate-piece"
          :src="challenge.piece"
          alt=""
          draggable="false"
          :style="{ transform: `rotate(${angle}deg)` }"
        />
      </div>
      <slot name="overlay" />
    </div>
    <div
      ref="trackRef"
      class="cp-track cp-rotate-track"
      :class="{ 'is-active': dragging || offset > 0, ...rotateFineHintClass(dragging, fine) }"
      :style="{ width: `${width}px` }"
    >
      <div class="cp-fill" :style="{ width: handleLeft > 0 ? `${handleLeft + 22}px` : '0px' }" />
      <span class="cp-track-text" aria-hidden="true">{{
        dragging ? '' : t('pages.auth.slider.rotateHint')
      }}</span>
      <div
        ref="handleRef"
        class="cp-handle"
        role="slider"
        tabindex="0"
        :aria-label="t('pages.auth.slider.rotateAria', { deg: Math.round(angle) })"
        aria-valuemin="0"
        aria-valuemax="360"
        :aria-valuenow="Math.round(angle)"
        :aria-valuetext="rotationValue(angle)"
        :aria-disabled="disabled"
        :aria-describedby="hintId"
        :style="{ transform: `translateX(${handleLeft}px)` }"
        @pointerdown="onPointerDown"
        @pointermove="onPointerMove"
        @pointerup="onPointerUp"
        @pointercancel="cancelDrag"
        @keydown="onKeydown"
      >
        <ArtSvgIcon icon="ri:refresh-line" class="cp-handle-icon" aria-hidden="true" />
      </div>
    </div>
    <p :id="hintId" class="cp-sr-only">{{ t('c6CoreUi.captcha.rotateKeys') }}</p>
  </div>
</template>

<script setup lang="ts">
  import { useId } from 'vue'
  import { useI18n } from 'vue-i18n'
  import { getCaptchaKeyAction, useCaptchaDescriptions } from './captchaAccessibility'
  import { stepRotation } from './captchaInteraction'
  import ArtSvgIcon from '@/components/core/base/art-svg-icon/index.vue'
  import type { RotateChallenge } from '@/api/captcha'
  import {
    TrackRecorder,
    buildRotateAnswer,
    cssScale,
    RotateDrag,
    rotateFineHintClass,
    toDisplay,
    type InputMode,
    type PanelSubmit
  } from '@/utils/captcha'

  defineOptions({ name: 'RotatePanel' })

  const props = defineProps<{
    challenge: RotateChallenge
    width: number
    disabled: boolean
    inputMode: InputMode
  }>()
  const emit = defineEmits<{ submit: [part: PanelSubmit]; wantMode: [mode: InputMode] }>()
  const { t } = useI18n()
  const { rotationValue } = useCaptchaDescriptions()
  const hintId = useId()

  const HANDLE = 44
  /** 逻辑行程（显示像素，左边缘位移），[0, width] */
  const offset = ref(0)
  const angle = ref(0)
  const dragging = ref(false)
  const handleRef = ref<HTMLElement>()
  const trackRef = ref<HTMLElement>()
  let recorder: TrackRecorder | null = null
  let startY = 0
  let scale = 1
  let lastX = 0
  let lastT = 0
  const drag = new RotateDrag(0)
  /** 精调提示状态（光环 + 刻度），跟随 drag.fine */
  const fine = ref(false)
  let keySteps = 0

  const bgW = computed(() => props.challenge.bgWidth || 320)
  const stageHeight = computed(() =>
    Math.round(toDisplay(props.challenge.bgHeight || 180, bgW.value, props.width))
  )
  const diameter = computed(() =>
    Math.round(toDisplay(props.challenge.pieceSize || 160, bgW.value, props.width))
  )
  /** 滑块视觉位置：逻辑行程 [0, width] 映射到可视轨道 [0, width − 把手宽] */
  const handleLeft = computed(
    () => Math.round(((offset.value * (props.width - HANDLE)) / props.width) * 10) / 10
  )

  function submit() {
    if (!recorder) return
    emit('submit', {
      answer: buildRotateAnswer(angle.value),
      track: recorder.toJSON(),
      startTime: recorder.startTime,
      endTime: Date.now(),
      keyPresses: props.inputMode === 'keyboard' ? recorder.keyPresses : null
    })
  }

  function onPointerDown(e: PointerEvent) {
    if (props.disabled || (e.pointerType === 'mouse' && e.button !== 0)) return
    e.preventDefault()
    if (props.inputMode !== 'pointer') {
      emit('wantMode', 'pointer')
      return
    }
    ;(e.currentTarget as HTMLElement).setPointerCapture?.(e.pointerId)
    const el = trackRef.value
    scale = el ? cssScale(el.getBoundingClientRect().width, el.offsetWidth) : 1
    dragging.value = true
    offset.value = 0
    startY = e.clientY
    lastX = e.clientX
    lastT = performance.now()
    drag.reset(props.width)
    fine.value = false
    // 轨迹 x = 逻辑行程（布局像素），首末位移 = answer 换算行程
    recorder = new TrackRecorder(Date.now())
  }
  function onPointerMove(e: PointerEvent) {
    if (!dragging.value || !recorder) return
    e.preventDefault()
    // 低速精调：角度按增量累加（精调 0.6 倍），滑块由角度反算；track.x 记反算行程（v0.6.2 §3）
    const now = performance.now()
    const dx = (e.clientX - lastX) / scale
    angle.value = drag.move(dx, now - lastT, now)
    offset.value = drag.offset
    fine.value = drag.fine
    lastX = e.clientX
    lastT = now
    recorder.sample(offset.value, (e.clientY - startY) / scale, Date.now())
  }
  function onPointerUp(e: PointerEvent) {
    if (!dragging.value || !recorder) return
    dragging.value = false
    drag.tuner.reset()
    fine.value = false
    const el = e.currentTarget as HTMLElement
    if (el.hasPointerCapture?.(e.pointerId)) el.releasePointerCapture(e.pointerId)
    recorder.sample(offset.value, (e.clientY - startY) / scale, Date.now(), true)
    if (offset.value <= 0) {
      recorder = null
      return
    }
    submit()
  }

  function cancelDrag() {
    dragging.value = false
    offset.value = 0
    recorder = null
    angle.value = 0
    fine.value = false
    drag.tuner.reset()
  }

  function onKeydown(event: KeyboardEvent) {
    if (props.disabled || dragging.value) return
    const action = getCaptchaKeyAction(event, 'rotate')
    if (!action) return
    event.preventDefault()
    if (props.inputMode !== 'keyboard') {
      emit('wantMode', 'keyboard')
      return
    }
    if (action.type === 'submit') {
      if (keySteps > 0) submit()
      return
    }
    if (action.type !== 'move') return
    if (!recorder) recorder = new TrackRecorder(Date.now())
    const next = stepRotation(keySteps, action.x, props.challenge.keyboardStep, props.width)
    keySteps = next.steps
    angle.value = next.angle
    offset.value = next.offset
    recorder.key(offset.value, Date.now(), Math.abs(action.x))
    // 服务端校验的是最终位置对应的净步数。
    recorder.setKeyPresses(keySteps)
  }

  defineExpose({ focus: () => handleRef.value?.focus() })
</script>
