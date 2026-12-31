<!--
  文字 / 图标点选：提示优先显示服务端 promptImage，prompt / promptNames 供读屏；
  点击坐标为显示像素、原点底图左上角（外壳被 CSS 缩放时先换回布局像素）；集满 count 个自动提交。
-->
<template>
  <div class="cp-panel">
    <div class="cp-click-hint" :style="{ width: `${width}px` }">
      <span class="cp-click-label">{{
        challenge.type === 'WORD_CLICK'
          ? t('pages.auth.slider.wordHint')
          : t('pages.auth.slider.iconHint')
      }}</span>
      <img
        v-if="challenge.promptImage"
        class="cp-prompt-img"
        :src="challenge.promptImage"
        :alt="promptLabel"
        draggable="false"
      />
      <template v-else>
        <b
          v-for="(h, i) in promptTexts"
          :key="i"
          class="cp-chip"
          :class="{ 'is-done': i < points.length }"
          >{{ h }}</b
        >
      </template>
    </div>
    <div
      ref="stageRef"
      :tabindex="disabled ? -1 : 0"
      :aria-disabled="disabled"
      @keydown.self="onKeydown"
      class="cp-stage cp-click-stage"
      role="group"
      :aria-label="[t('pages.auth.slider.clickAria'), promptLabel].join(' ')"
      :aria-describedby="hintId"
      :style="{ width: `${width}px`, height: `${bgHeight}px` }"
      @click="onStageClick"
    >
      <img class="cp-img" :src="challenge.background" alt="" draggable="false" />
      <span
        class="cp-cursor"
        aria-hidden="true"
        :style="{ left: `${cursor.x}px`, top: `${cursor.y}px` }"
      >
        <ArtSvgIcon icon="ri:add-line" />
      </span>
      <button
        v-for="(p, i) in points"
        :key="i"
        type="button"
        class="cp-marker"
        :style="{ left: `${p.x}px`, top: `${p.y}px`, '--cp-hit': `${hitDiameter}px` }"
        :aria-label="t('pages.auth.slider.clickMarker', { n: i + 1 })"
        :disabled="disabled"
        @click.stop="undo(i)"
        >{{ i + 1 }}</button
      >
      <slot name="overlay" />
    </div>
    <div class="cp-actions" :style="{ width: `${width}px` }">
      <span class="cp-progress" aria-live="polite">
        {{ t('pages.auth.slider.clickProgress', { n: points.length, total }) }}
      </span>
      <button type="button" class="cp-btn" :disabled="disabled || !points.length" @click="undo()">
        {{ t('pages.auth.slider.undo') }}
      </button>
    </div>
    <p :id="hintId" class="cp-sr-only">{{ t('c6CoreUi.captcha.clickKeys') }}</p>
    <div class="cp-sr-only" role="status" aria-live="polite" aria-atomic="true">
      {{ cursorPosition(cursor.x, cursor.y) }}
    </div>
  </div>
</template>

<script setup lang="ts">
  import { useId } from 'vue'
  import { useI18n } from 'vue-i18n'
  import ArtSvgIcon from '@/components/core/base/art-svg-icon/index.vue'
  import { getCaptchaKeyAction, useCaptchaDescriptions } from './captchaAccessibility'
  import { clampPoint, pointerPosition } from './captchaInteraction'
  import type { ClickChallenge } from '@/api/captcha'
  import {
    clickPromptChars,
    clickPromptLabel,
    clickTargetCount,
    addClickPoint,
    buildClickAnswer,
    clickHitRadius,
    toDisplay,
    undoClickPoint,
    type ClickPoint,
    type InputMode,
    type PanelSubmit,
    type TrackPoint
  } from '@/utils/captcha'

  defineOptions({ name: 'ClickPanel' })

  const props = defineProps<{
    challenge: ClickChallenge
    width: number
    disabled: boolean
    inputMode: InputMode
  }>()
  const emit = defineEmits<{ submit: [part: PanelSubmit]; wantMode: [mode: InputMode] }>()
  const { t } = useI18n()

  const stageRef = ref<HTMLElement>()
  const hintId = useId()
  const { cursorPosition } = useCaptchaDescriptions()
  const points = ref<ClickPoint[]>([])
  // 字数 / 点击数由响应决定（v0.6.2：2–4 字词语或成语，含干扰字，点击数不固定）
  const promptTexts = computed(() => clickPromptChars(props.challenge))
  const promptLabel = computed(() => clickPromptLabel(props.challenge))
  const total = computed(() => clickTargetCount(props.challenge))
  const bgHeight = computed(() =>
    Math.round(toDisplay(props.challenge.bgHeight, props.challenge.bgWidth, props.width))
  )
  /** 服务端命中圈直径（显示像素）：max(itemSize × 0.75, 22) × 2，按显示比例换算；标记外圈按此绘制 */
  const hitDiameter = computed(() =>
    Math.round(
      toDisplay(clickHitRadius(props.challenge.itemSize) * 2, props.challenge.bgWidth, props.width)
    )
  )
  const center = () => ({ x: Math.round(props.width / 2), y: Math.round(bgHeight.value / 2) })
  const cursor = ref<ClickPoint>(center())
  let startTime = 0
  let track: TrackPoint[] = []

  watch(
    () => props.width,
    () => {
      cursor.value = center()
      points.value = []
      track = []
    }
  )

  function onStageClick(event: MouseEvent) {
    if (props.disabled || !stageRef.value) return
    cursor.value = pointerPosition(event, stageRef.value, props.width, bgHeight.value)
    confirmPoint(cursor.value)
  }

  function onKeydown(event: KeyboardEvent) {
    if (props.disabled) return
    const action = getCaptchaKeyAction(event, 'click')
    if (!action) return
    event.preventDefault()
    if (action.type === 'move') {
      cursor.value = clampPoint(
        { x: cursor.value.x + action.x, y: cursor.value.y + action.y },
        props.width,
        bgHeight.value
      )
    } else if (action.type === 'submit') {
      confirmPoint(cursor.value)
    }
  }

  // 点选和键盘定位复用同一条提交路径，保留出题时声明的输入模式。
  function confirmPoint({ x, y }: ClickPoint) {
    if (props.disabled || points.value.length >= total.value) return
    const now = Date.now()
    if (!points.value.length) {
      startTime = now
      track = []
    }
    points.value = addClickPoint(points.value, { x, y }, total.value)
    // track[].t 为相对 startTime 的毫秒数（v0.6.1 #8）
    track.push({ x: Math.round(x * 10) / 10, y: Math.round(y * 10) / 10, t: now - startTime })
    if (points.value.length >= total.value) {
      emit('submit', {
        answer: buildClickAnswer(points.value),
        track: track.slice(),
        startTime,
        endTime: now,
        keyPresses: null
      })
    }
  }

  function undo(index?: number) {
    if (props.disabled) return
    points.value = undoClickPoint(points.value, index)
    track = track.slice(0, points.value.length)
    nextTick(() => stageRef.value?.focus())
  }

  defineExpose({ focus: () => stageRef.value?.focus() })
</script>
