<!-- 拖拽验证组件 -->
<template>
  <div
    ref="dragVerify"
    class="drag_verify"
    :style="dragVerifyStyle"
    @mousemove="dragMoving"
    @mouseup="dragFinish"
    @mouseleave="dragFinish"
    @touchmove="dragMoving"
    @touchend="dragFinish"
    @touchcancel="cancelDrag"
  >
    <!-- 进度条 -->
    <div class="dv_progress_bar" ref="progressBar" :style="progressBarStyle"> </div>

    <!-- 提示文本 -->
    <div class="dv_text" :style="textStyle" ref="messageRef">
      <slot name="textBefore" v-if="$slots.textBefore"></slot>
      {{ message }}
      <slot name="textAfter" v-if="$slots.textAfter"></slot>
    </div>

    <!-- 滑块处理器 -->
    <div
      class="dv_handler dv_handler_bg"
      @mousedown="dragStart"
      @touchstart="dragStart"
      ref="handler"
      :style="handlerStyle"
    >
      <ArtSvgIcon :icon="value ? successIcon : handlerIcon" class="text-g-600"></ArtSvgIcon>
    </div>
  </div>
</template>

<script setup lang="ts">
  import { computed, nextTick, onMounted, reactive, ref } from 'vue'
  import { useI18n } from 'vue-i18n'

  defineOptions({ name: 'ArtDragVerify' })

  const { t } = useI18n()

  const emit = defineEmits(['handlerMove', 'update:value', 'passCallback'])

  interface PropsType {
    /** 是否通过验证 */
    value: boolean
    /** 组件宽度 */
    width?: number | string
    /** 组件高度 */
    height?: number
    /** 默认提示文本 */
    text?: string
    /** 成功提示文本 */
    successText?: string
    /** 背景色 */
    background?: string
    /** 进度条背景色 */
    progressBarBg?: string
    /** 完成状态背景色 */
    completedBg?: string
    /** 是否圆角 */
    circle?: boolean
    /** 圆角大小 */
    radius?: string
    /** 滑块图标 */
    handlerIcon?: string
    /** 成功图标 */
    successIcon?: string
    /** 滑块背景色 */
    handlerBg?: string
    /** 文本大小 */
    textSize?: string
    /** 文本颜色 */
    textColor?: string
  }

  const props = withDefaults(defineProps<PropsType>(), {
    value: false,
    width: '100%',
    height: 40,
    successText: 'success',
    background: '#eee',
    progressBarBg: '#1385FF',
    completedBg: '#57D187',
    circle: false,
    radius: 'calc(var(--custom-radius) / 3 + 2px)',
    handlerIcon: 'ri:arrow-right-s-line',
    successIcon: 'ri:check-fill',
    handlerBg: '#fff',
    textSize: '13px',
    textColor: '#333'
  })

  const state = reactive({ isMoving: false, x: 0 })
  const dragVerify = ref<HTMLElement>()
  const messageRef = ref<HTMLElement>()
  const handler = ref<HTMLElement>()
  const progressBar = ref<HTMLElement>()

  type DragEvent = MouseEvent | TouchEvent
  let activeTouch: number | undefined
  const pageX = (e: DragEvent) => {
    if ('pageX' in e) return activeTouch === undefined ? e.pageX : undefined
    // touchend 时 touches 中已无离开的手指，不能拿另一触点的坐标完成拖拽。
    const touches = e.type === 'touchend' ? e.changedTouches : e.touches
    return Array.from(touches).find((touch) => touch.identifier === activeTouch)?.pageX
  }

  const getNumericWidth = (): number => {
    if (typeof props.width === 'string') {
      return dragVerify.value?.offsetWidth || 260
    }
    return props.width
  }

  const getStyleWidth = (): string => {
    if (typeof props.width === 'string') {
      return props.width
    }
    return props.width + 'px'
  }

  onMounted(() => {
    dragVerify.value?.style.setProperty('--textColor', props.textColor)

    nextTick(() => {
      const numericWidth = getNumericWidth()
      dragVerify.value?.style.setProperty('--width', Math.floor(numericWidth / 2) + 'px')
      dragVerify.value?.style.setProperty('--pwidth', -Math.floor(numericWidth / 2) + 'px')
    })
  })

  const handlerStyle = {
    touchAction: 'pan-y',
    left: '0',
    width: props.height + 'px',
    height: props.height + 'px',
    background: props.handlerBg
  }

  const dragVerifyStyle = computed(() => ({
    width: getStyleWidth(),
    height: props.height + 'px',
    lineHeight: props.height + 'px',
    background: props.background,
    borderRadius: props.circle ? props.height / 2 + 'px' : props.radius
  }))

  const progressBarStyle = {
    background: props.progressBarBg,
    height: props.height + 'px',
    borderRadius: props.circle
      ? props.height / 2 + 'px 0 0 ' + props.height / 2 + 'px'
      : props.radius
  }

  const textStyle = computed(() => ({
    fontSize: props.textSize
  }))

  const message = computed(() => {
    return props.value ? props.successText : (props.text ?? t('components.dragVerify.text'))
  })

  const dragStart = (e: DragEvent) => {
    if (state.isMoving) return
    activeTouch = 'changedTouches' in e ? e.changedTouches[0]?.identifier : undefined
    const x = pageX(e)
    if (x == null || !handler.value) return
    if (!props.value) {
      state.isMoving = true
      handler.value.style.transition = 'none'
      state.x = x - parseInt(handler.value.style.left, 10)
    }
    emit('handlerMove')
  }

  const dragMoving = (e: DragEvent) => {
    if (!handler.value || !progressBar.value) return
    if (state.isMoving && !props.value) {
      const numericWidth = getNumericWidth()
      const x = pageX(e)
      if (x == null) return
      const _x = x - state.x

      if (_x > 0 && _x <= numericWidth - props.height) {
        handler.value.style.left = _x + 'px'
        progressBar.value.style.width = _x + props.height / 2 + 'px'
      } else if (_x > numericWidth - props.height) {
        handler.value.style.left = numericWidth - props.height + 'px'
        progressBar.value.style.width = numericWidth - props.height / 2 + 'px'
        passVerify()
      }
    }
  }

  const cancelDrag = () => {
    if (!state.isMoving || props.value || !handler.value || !progressBar.value) return
    state.isMoving = false
    handler.value.style.left = '0'
    handler.value.style.transition = 'all 0.2s'
    progressBar.value.style.width = '0'
  }

  const dragFinish = (e: DragEvent) => {
    if (!handler.value || !progressBar.value) return
    if (state.isMoving && !props.value) {
      const numericWidth = getNumericWidth()
      const x = pageX(e)
      if (x == null) return
      const _x = x - state.x

      if (_x < numericWidth - props.height) {
        cancelDrag()
      } else {
        handler.value.style.transition = 'none'
        handler.value.style.left = numericWidth - props.height + 'px'
        progressBar.value.style.width = numericWidth - props.height / 2 + 'px'
        passVerify()
      }
      state.isMoving = false
    }
  }

  const passVerify = () => {
    if (!progressBar.value || !messageRef.value) return
    emit('update:value', true)
    state.isMoving = false
    progressBar.value.style.background = props.completedBg
    messageRef.value.style.webkitTextFillColor = 'unset'
    messageRef.value.style.animation = 'slidetounlock2 2s cubic-bezier(0, 0.2, 1, 1) infinite'
    messageRef.value.style.color = '#fff'
    emit('passCallback')
  }

  const reset = () => {
    if (!handler.value || !progressBar.value || !messageRef.value) return
    handler.value.style.left = '0'
    progressBar.value.style.width = '0'
    progressBar.value.style.background = props.progressBarBg
    messageRef.value.style.webkitTextFillColor = 'transparent'
    messageRef.value.style.animation = 'slidetounlock 2s cubic-bezier(0, 0.2, 1, 1) infinite'
    messageRef.value.style.color = props.background
    emit('update:value', false)
    state.isMoving = false
    state.x = 0
  }

  defineExpose({
    reset
  })
</script>

<style lang="scss" scoped>
  .drag_verify {
    position: relative;
    box-sizing: border-box;
    overflow: hidden;
    text-align: center;
    border: 1px solid var(--default-border-dashed);

    .dv_handler {
      position: absolute;
      top: 0;
      left: 0;
      display: flex;
      align-items: center;
      justify-content: center;
      cursor: move;

      i {
        padding-left: 0;
        font-size: 14px;
        color: #999;
      }

      .el-icon-circle-check {
        margin-top: 9px;
        color: #6c6;
      }
    }

    .dv_progress_bar {
      position: absolute;
      width: 0;
      height: 34px;
    }

    .dv_text {
      position: absolute;
      inset: 0;
      display: flex;
      align-items: center;
      justify-content: center;
      color: transparent;
      user-select: none;
      background: linear-gradient(
        to right,
        var(--textColor) 0%,
        var(--textColor) 40%,
        #fff 50%,
        var(--textColor) 60%,
        var(--textColor) 100%
      );
      -webkit-background-clip: text;
      background-clip: text;
      animation: slidetounlock 2s cubic-bezier(0, 0.2, 1, 1) infinite;
      -webkit-text-fill-color: transparent;
      text-size-adjust: none;

      * {
        -webkit-text-fill-color: var(--textColor);
      }
    }
  }
</style>

<style lang="scss">
  @keyframes slidetounlock {
    0% {
      background-position: var(--pwidth) 0;
    }

    100% {
      background-position: var(--width) 0;
    }
  }

  @keyframes slidetounlock2 {
    0% {
      background-position: var(--pwidth) 0;
    }

    100% {
      background-position: var(--pwidth) 0;
    }
  }
</style>
