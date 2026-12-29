<!--
  行为验证码弹层（多题型）：按 challenge.type 分发到 Slider / Rotate / Click / Jigsaw 面板。
  壳负责取题、过期换题、校验、失败 / 过期 / 限流 / skip(40014) 与 inputMode 切换；面板只负责交互与 answer 构造。
  未知题型 → 显示「验证方式暂不可用」，可点「换一张」重新取题（不回落其他验证方式）。
-->
<template>
  <ElDialog
    :model-value="visible"
    :title="t('pages.auth.slider.title')"
    width="min(360px, calc(100vw - 16px))"
    class="captcha-dialog"
    append-to-body
    align-center
    destroy-on-close
    :close-on-click-modal="false"
    @update:model-value="(v: boolean) => !v && handleClose()"
    @opened="onOpened"
  >
    <div
      ref="outerRef"
      class="captcha-outer"
      :class="{ 'is-scaled': shellScale < 1 }"
      :style="outerStyle"
    >
      <div
        ref="wrapRef"
        class="captcha-box"
        :class="{ 'is-shaking': shaking }"
        :data-status="status"
        :data-type="challenge?.type || ''"
        :style="boxStyle"
      >
        <div class="cp-body">
          <component
            :is="panel"
            v-if="panel && challenge && status !== 'loading'"
            ref="panelRef"
            :key="challenge.captchaId + ':' + displayWidth"
            :challenge="challenge"
            :width="displayWidth"
            :disabled="!interactive"
            :input-mode="declaredMode"
            @submit="submit"
            @want-mode="switchMode"
          >
            <template #overlay>
              <div v-if="status === 'success'" class="cp-mask cp-mask--ok" aria-hidden="true">
                <span class="cp-mask-badge cp-mask-badge--ok">
                  <ArtSvgIcon icon="ri:check-line" class="cp-mask-icon" />
                </span>
                <span class="cp-mask-label cp-mask-label--ok">{{ statusText }}</span>
              </div>
              <div v-else-if="status === 'failed'" class="cp-mask cp-mask--fail" aria-hidden="true">
                <span class="cp-mask-badge cp-mask-badge--fail">
                  <ArtSvgIcon icon="ri:close-line" class="cp-mask-icon" />
                </span>
                <span class="cp-mask-label cp-mask-label--fail">{{ statusText }}</span>
              </div>
              <div v-else-if="status === 'limited' || status === 'error'" class="cp-mask">
                <ArtSvgIcon
                  icon="ri:error-warning-line"
                  class="cp-mask-warn-icon"
                  aria-hidden="true"
                />
                <span class="cp-mask-msg">{{ statusText }}</span>
                <button v-if="status === 'error'" type="button" class="cp-btn" @click="load()">
                  {{ t('pages.auth.slider.retry') }}
                </button>
              </div>
              <div v-else-if="status === 'verifying'" class="cp-mask cp-mask--soft">
                <span class="cp-mask-pill">{{ statusText }}</span>
              </div>
            </template>
          </component>
          <div
            v-else-if="status === 'loading'"
            class="cp-skeleton-wrap"
            :style="{ width: `${displayWidth}px` }"
          >
            <div class="cp-skeleton">
              <span>{{ statusText }}</span>
            </div>
            <div class="cp-skeleton-track" aria-hidden="true" />
          </div>
          <div
            v-else
            class="cp-skeleton cp-skeleton--state"
            :style="{ width: `${displayWidth}px` }"
          >
            <ArtSvgIcon icon="ri:error-warning-line" class="cp-mask-warn-icon" aria-hidden="true" />
            <span>{{ statusText }}</span>
            <button
              v-if="status === 'noAccessible'"
              type="button"
              class="cp-btn cp-btn--primary"
              @click="switchMode('pointer', true)"
            >
              {{ t('pages.auth.slider.usePointer') }}
            </button>
            <button
              v-else-if="status === 'error' || status === 'limited'"
              type="button"
              class="cp-btn"
              :disabled="status === 'limited'"
              @click="load()"
            >
              {{ t('pages.auth.slider.retry') }}
            </button>
          </div>
        </div>

        <div class="cp-toolbar" :style="{ width: `${displayWidth}px` }">
          <button
            type="button"
            class="cp-link"
            :disabled="status === 'loading' || status === 'verifying' || status === 'limited'"
            v-show="status !== 'noAccessible'"
            @click="switchMode(declaredMode === 'keyboard' ? 'pointer' : 'keyboard', true)"
          >
            <ArtSvgIcon
              :icon="declaredMode === 'keyboard' ? 'ri:cursor-line' : 'ri:command-fill'"
              class="cp-link-icon"
              aria-hidden="true"
            />
            <span>{{
              declaredMode === 'keyboard'
                ? t('pages.auth.slider.usePointer')
                : t('pages.auth.slider.useKeyboard')
            }}</span>
          </button>
          <button
            type="button"
            class="cp-link"
            :aria-label="t('pages.auth.slider.refresh')"
            :disabled="status === 'verifying' || status === 'limited' || status === 'loading'"
            @click="load()"
          >
            <ArtSvgIcon icon="ri:refresh-line" class="cp-link-icon" aria-hidden="true" />
            <span>{{ t('pages.auth.slider.refresh') }}</span>
          </button>
        </div>
        <div class="cp-sr-only" aria-live="polite" role="status">{{ announce }}</div>
      </div>
    </div>
  </ElDialog>
</template>

<script setup lang="ts">
  import { type Component } from 'vue'
  import { useI18n } from 'vue-i18n'
  import {
    fetchCaptchaChallenge,
    fetchCaptchaVerify,
    type CaptchaChallenge,
    type CaptchaScene
  } from '@/api/captcha'
  import {
    buildPayload,
    classifyCaptchaError,
    classifyVerifyError,
    resolvePanel,
    shellLayout,
    type CaptchaPanelKind,
    type InputMode,
    type PanelSubmit
  } from '@/utils/captcha'
  import ArtSvgIcon from '@/components/core/base/art-svg-icon/index.vue'
  import SliderPanel from './SliderPanel.vue'
  import RotatePanel from './RotatePanel.vue'
  import ClickPanel from './ClickPanel.vue'
  import JigsawPanel from './JigsawPanel.vue'

  defineOptions({ name: 'CaptchaDialog' })

  const props = withDefaults(
    defineProps<{
      scene: CaptchaScene
      clientId?: string
      tenantId?: string
      visible?: boolean
    }>(),
    { clientId: 'web', tenantId: undefined, visible: false }
  )
  const emit = defineEmits<{
    success: [captchaToken: string]
    /** challenge 返回 40014：当前无需验证，调用方直接提交 */
    skip: []
    close: []
    'update:visible': [value: boolean]
  }>()

  const { t } = useI18n()

  const PANELS: Record<CaptchaPanelKind, Component> = {
    slider: SliderPanel,
    rotate: RotatePanel,
    click: ClickPanel,
    jigsaw: JigsawPanel
  }

  type Status =
    | 'loading'
    | 'ready'
    | 'verifying'
    | 'success'
    | 'failed'
    | 'limited'
    | 'error'
    | 'noAccessible'
    | 'unavailable'
  const status = ref<Status>('loading')
  const challenge = ref<CaptchaChallenge | null>(null)
  const shaking = ref(false)
  const announce = ref('')
  const retryLeft = ref(0)
  const displayWidth = ref(320)
  /** 容器 < 260px 时整体缩放（上报宽度仍 ≥ 260，v0.6.1 #7） */
  const shellScale = ref(1)
  const boxHeight = ref(0)
  const wrapRef = ref<HTMLElement>()
  const outerRef = ref<HTMLElement>()
  let boxObserver: ResizeObserver | null = null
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
  const panelRef = ref<{ focus?: () => void } | null>(null)
  const declaredMode = ref<InputMode>('pointer')
  let wantedMode: InputMode = 'pointer'
  let expireTimer: ReturnType<typeof setTimeout> | null = null
  let limitTimer: ReturnType<typeof setInterval> | null = null
  let alive = false
  let seq = 0

  const panel = computed(() => {
    const kind = resolvePanel(challenge.value?.type)
    return kind ? PANELS[kind] : null
  })
  const interactive = computed(() => status.value === 'ready' && !!challenge.value)

  const clearTimers = () => {
    if (expireTimer) clearTimeout(expireTimer)
    if (limitTimer) clearInterval(limitTimer)
    expireTimer = limitTimer = null
  }

  const measure = () => {
    const w = outerRef.value?.clientWidth
    if (!w) return
    const layout = shellLayout(w)
    displayWidth.value = layout.width
    shellScale.value = layout.scale
    if (!boxObserver && wrapRef.value && typeof ResizeObserver !== 'undefined') {
      boxObserver = new ResizeObserver(() => {
        boxHeight.value = wrapRef.value?.offsetHeight || 0
      })
      boxObserver.observe(wrapRef.value)
    }
  }

  async function load(mode: InputMode = wantedMode) {
    wantedMode = mode
    const my = ++seq
    clearTimers()
    status.value = 'loading'
    try {
      const data = await fetchCaptchaChallenge({
        scene: props.scene,
        clientId: props.clientId,
        tenantId: props.scene === 'sms' ? undefined : props.tenantId || undefined,
        inputMode: mode
      })
      if (!alive || my !== seq) return
      if (!resolvePanel(data?.type)) {
        // 未知题型：不回落，提示暂不可用（「换一张」可重新取题）
        console.error('[Captcha] unsupported challenge type', data?.type)
        clearTimers()
        challenge.value = null
        status.value = 'unavailable'
        announce.value = t('pages.auth.slider.unavailable')
        return
      }
      challenge.value = data
      declaredMode.value = data.inputMode || mode
      wantedMode = declaredMode.value
      status.value = 'ready'
      expireTimer = setTimeout(
        () => {
          // 正在校验：交给校验结果处理（超过 TTL 时服务端回 40010 → 自动换题）
          if (status.value === 'verifying') return
          announce.value = t('pages.auth.slider.expired')
          load(wantedMode)
        },
        Math.max(5, data.expireSeconds || 120) * 1000
      )
      if (mode === 'keyboard') nextTick(() => panelRef.value?.focus?.())
    } catch (err) {
      if (my === seq) handleError(err)
    }
  }

  /** 切换 pointer↔keyboard：作废当前题并重新取题（keyboard 题只会是 SLIDER / ROTATE） */
  async function switchMode(mode: InputMode, force = false) {
    if (!force && declaredMode.value === mode && status.value === 'ready') return
    await load(mode)
    announce.value = t('pages.auth.slider.modeSwitched')
  }

  function startLimit(seconds: number) {
    clearTimers()
    status.value = 'limited'
    retryLeft.value = seconds
    announce.value = t('pages.auth.slider.limited', { s: seconds })
    limitTimer = setInterval(() => {
      retryLeft.value--
      if (retryLeft.value % 10 === 0 && retryLeft.value > 0) {
        announce.value = t('pages.auth.slider.limited', { s: retryLeft.value })
      }
      if (retryLeft.value <= 0) {
        clearTimers()
        load(wantedMode)
      }
    }, 1000)
  }

  function handleError(err: unknown, verifying = false) {
    if (!alive) return
    // v0.4：verify 阶段 40012 直接倒计时；连接错误按 40011 处理
    const info = verifying ? classifyVerifyError(err) : classifyCaptchaError(err)
    switch (info.kind) {
      case 'failed':
        announce.value = t('pages.auth.slider.failed')
        status.value = 'failed'
        shaking.value = true
        setTimeout(() => {
          shaking.value = false
          if (alive && status.value === 'failed') load(wantedMode)
        }, 700)
        return
      case 'expired':
        announce.value = t('pages.auth.slider.expired')
        load(wantedMode)
        return
      case 'rateLimited':
        startLimit(info.retryAfter ?? 60)
        return
      case 'disabled':
        clearTimers()
        emit('skip')
        emit('update:visible', false)
        return
      case 'unavailable':
        // 40016：验证方式暂不可用（素材缺失），不自动重试
        clearTimers()
        challenge.value = null
        status.value = 'unavailable'
        announce.value = t('pages.auth.slider.unavailable')
        return
      case 'noAccessible':
        // 40015：租户未启用键盘可操作题型，不自动重试，提示改用鼠标 / 触屏
        clearTimers()
        challenge.value = null
        status.value = 'noAccessible'
        announce.value = t('pages.auth.slider.noAccessible')
        return
    }
    status.value = 'error'
    announce.value = info.msg || t('pages.auth.slider.networkError')
  }

  async function submit(part: PanelSubmit) {
    const c = challenge.value
    if (!c || status.value !== 'ready') return
    status.value = 'verifying'
    try {
      const res = await fetchCaptchaVerify(
        buildPayload({
          captchaId: c.captchaId,
          displayWidth: displayWidth.value,
          inputMode: declaredMode.value,
          part
        })
      )
      if (!alive) return
      clearTimers()
      status.value = 'success'
      announce.value = t('pages.auth.slider.success')
      setTimeout(() => {
        if (!alive) return
        emit('success', res.captchaToken)
        emit('update:visible', false)
      }, 600)
    } catch (err) {
      // 等待期间本地 TTL 计时器已换题：旧题的 40010 / 40011 不再触发第二次取题
      if (challenge.value?.captchaId !== c.captchaId) return
      handleError(err, true)
    }
  }

  const statusText = computed(() => {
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

  function handleClose() {
    emit('update:visible', false)
    emit('close')
  }

  function onOpened() {
    measure()
  }

  function start() {
    alive = true
    wantedMode = 'pointer'
    challenge.value = null
    nextTick(measure)
    load('pointer')
  }
  function stop() {
    boxObserver?.disconnect()
    boxObserver = null
    alive = false
    seq++
    clearTimers()
  }

  watch(
    () => props.visible,
    (v) => (v ? start() : stop())
  )
  onMounted(() => {
    if (props.visible) start()
  })
  onBeforeUnmount(stop)

  defineExpose({ refresh: () => load() })
</script>

<style>
  .el-dialog.captcha-dialog {
    width: min(360px, calc(100vw - 24px)) !important;
    max-width: 360px;
  }

  .captcha-dialog .el-dialog__body {
    padding: 10px 16px 12px;
    overflow: visible;
  }

  @media (width <= 360px) {
    .captcha-dialog .el-dialog__body {
      padding: 10px 8px 12px;
    }
  }

  .captcha-outer {
    width: 100%;
    overflow: visible;
  }

  .captcha-outer.is-scaled {
    overflow: hidden;
  }

  .captcha-box,
  .captcha-box .cp-panel {
    display: flex;
    flex-direction: column;
    gap: 10px;
    align-items: center;
    width: 100%;
    min-width: 260px;
    user-select: none;
  }

  /* 稳定五题型与加载态主体高度，换一张无剧烈跳动 */
  .captcha-box .cp-body {
    display: flex;
    flex-direction: column;
    align-items: center;
    justify-content: center;
    width: 100%;
    min-height: 280px;
  }

  .captcha-box .cp-stage {
    position: relative;
    overflow: hidden;
    background: #f1f5f9;
    border-radius: 8px;
  }

  /* 用内嵌伪元素描边：零坐标偏移（不改变 ClickPanel clientWidth），同时隔离浅色雪景与亮白弹窗底 */
  .captcha-box .cp-stage::after {
    position: absolute;
    inset: 0;
    z-index: 4;
    pointer-events: none;
    content: '';
    border: 1px solid rgb(15 23 42 / 10%);
    border-radius: inherit;
  }

  html.dark .captcha-box .cp-stage {
    background: #141720;
  }

  html.dark .captcha-box .cp-stage::after {
    border-color: rgb(255 255 255 / 12%);
  }

  .captcha-box .cp-img {
    display: block;
    width: 100%;
    height: 100%;
    pointer-events: none;
  }

  .captcha-box .cp-piece {
    position: absolute;
    top: 0;
    left: 0;
    pointer-events: none;
    filter: drop-shadow(0 2px 5px rgb(0 0 0 / 35%));
  }

  /* 旋转题：深浅柔和舞台 + 径向柔化底图（屏蔽 rot-01..12.jpg 四角白底）+ 内圈圆形裁剪 */
  .captcha-box .cp-rotate-stage {
    background: radial-gradient(circle at center, #fff 0%, #f1f5f9 75%);
  }

  html.dark .captcha-box .cp-rotate-stage {
    background: radial-gradient(circle at center, #1b2030 0%, #141720 75%);
  }

  .captcha-box .cp-rotate-bg-wrap {
    position: absolute;
    inset: 0;
    overflow: hidden;
    pointer-events: none;
    border-radius: 50%;
    -webkit-mask-image: radial-gradient(
      ellipse 46% 50% at 50% 50%,
      #000 62%,
      rgb(0 0 0 / 48%) 78%,
      transparent 95%
    );
    mask-image: radial-gradient(
      ellipse 46% 50% at 50% 50%,
      #000 62%,
      rgb(0 0 0 / 48%) 78%,
      transparent 95%
    );
  }

  .captcha-box .cp-rotate-wrap {
    position: absolute;
    z-index: 1;
    box-sizing: border-box;
    overflow: hidden;
    pointer-events: none;
    border: 2px solid rgb(255 255 255 / 90%);
    border-radius: 50%;
    box-shadow:
      0 4px 14px rgb(15 23 42 / 22%),
      0 0 0 1px rgb(15 23 42 / 10%);
    transition:
      border-color 0.15s ease,
      box-shadow 0.15s ease;
  }

  html.dark .captcha-box .cp-rotate-wrap {
    border-color: rgb(255 255 255 / 32%);
    box-shadow:
      0 6px 18px rgb(0 0 0 / 48%),
      0 0 0 1px rgb(255 255 255 / 12%);
  }

  .captcha-box .cp-rotate-stage.is-fine .cp-rotate-wrap {
    border-color: var(--el-color-primary);
    box-shadow:
      0 0 0 3px color-mix(in srgb, var(--el-color-primary) 28%, transparent),
      0 4px 14px rgb(15 23 42 / 22%);
  }

  html.dark .captcha-box .cp-rotate-stage.is-fine .cp-rotate-wrap {
    border-color: var(--art-primary-text, var(--el-color-primary));
    box-shadow:
      0 0 0 3px
        color-mix(in srgb, var(--art-primary-text, var(--el-color-primary)) 32%, transparent),
      0 6px 18px rgb(0 0 0 / 48%);
  }

  .captcha-box .cp-rotate-piece {
    display: block;
    width: 100%;
    height: 100%;
    pointer-events: none;
    border-radius: 50%;
  }

  /* 加载骨架：180px 舞台 + 44px 轨道条占位，带柔和流光 */
  .captcha-box .cp-skeleton-wrap {
    display: flex;
    flex-direction: column;
    gap: 10px;
  }

  .captcha-box .cp-skeleton {
    position: relative;
    display: flex;
    flex-direction: column;
    gap: 10px;
    align-items: center;
    justify-content: center;
    height: 180px;
    padding: 0 16px;
    overflow: hidden;
    font-size: 13px;
    line-height: 1.6;
    color: var(--el-text-color-secondary);
    text-align: center;
    background: #f1f5f9;
    border: 1px solid rgb(15 23 42 / 8%);
    border-radius: 8px;
  }

  .captcha-box .cp-skeleton-track {
    position: relative;
    height: 44px;
    overflow: hidden;
    background: #f1f5f9;
    border: 1px solid rgb(15 23 42 / 8%);
    border-radius: 8px;
  }

  .captcha-box .cp-skeleton--state {
    height: 234px;
  }

  html.dark .captcha-box .cp-skeleton,
  html.dark .captcha-box .cp-skeleton-track {
    background: #141720;
    border-color: rgb(255 255 255 / 10%);
  }

  .captcha-box[data-status='loading'] .cp-skeleton::before,
  .captcha-box[data-status='loading'] .cp-skeleton-track::before {
    position: absolute;
    inset: 0;
    pointer-events: none;
    content: '';
    background: linear-gradient(
      90deg,
      transparent 0%,
      rgb(255 255 255 / 55%) 50%,
      transparent 100%
    );
    transform: translateX(-100%);
    animation: cp-shimmer 1.4s ease-in-out infinite;
  }

  html.dark .captcha-box[data-status='loading'] .cp-skeleton::before,
  html.dark .captcha-box[data-status='loading'] .cp-skeleton-track::before {
    background: linear-gradient(90deg, transparent 0%, rgb(255 255 255 / 6%) 50%, transparent 100%);
  }

  /* 舞台遮罩（成功 / 失败 / 校验中 / 错误 / 限流） */
  .captcha-box .cp-mask {
    position: absolute;
    inset: 0;
    z-index: 3;
    display: flex;
    flex-direction: column;
    gap: 8px;
    align-items: center;
    justify-content: center;
    padding: 0 16px;
    font-size: 13px;
    color: var(--el-text-color-primary);
    text-align: center;
    background: rgb(255 255 255 / 86%);
    border-radius: inherit;
    -webkit-backdrop-filter: blur(3px);
    backdrop-filter: blur(3px);
  }

  html.dark .captcha-box .cp-mask {
    background: rgb(20 23 32 / 86%);
  }

  .captcha-box .cp-mask--soft {
    background: rgb(255 255 255 / 56%);
  }

  html.dark .captcha-box .cp-mask--soft {
    background: rgb(20 23 32 / 58%);
  }

  .captcha-box .cp-mask--ok {
    background: rgb(236 253 245 / 82%);
  }

  html.dark .captcha-box .cp-mask--ok {
    background: rgb(6 78 59 / 72%);
  }

  .captcha-box .cp-mask--fail {
    background: rgb(254 242 242 / 84%);
  }

  html.dark .captcha-box .cp-mask--fail {
    background: rgb(127 29 29 / 72%);
  }

  .captcha-box .cp-mask-badge {
    display: inline-flex;
    align-items: center;
    justify-content: center;
    width: 40px;
    height: 40px;
    color: #fff;
    border-radius: 50%;
    box-shadow: 0 4px 12px rgb(0 0 0 / 22%);
  }

  .captcha-box .cp-mask-badge--ok {
    background: #047857;
  }

  .captcha-box .cp-mask-badge--fail {
    background: #dc2626;
  }

  .captcha-box .cp-mask-icon {
    font-size: 22px;
  }

  .captcha-box .cp-mask-warn-icon {
    font-size: 24px;
    color: var(--el-color-warning);
  }

  .captcha-box .cp-mask-label {
    padding: 3px 12px;
    font-size: 13px;
    font-weight: 600;
    line-height: 1.4;
    border-radius: 999px;
  }

  .captcha-box .cp-mask-label--ok {
    color: #047857;
    background: #ecfdf5;
    border: 1px solid #a7f3d0;
  }

  html.dark .captcha-box .cp-mask-label--ok {
    color: #ecfdf5;
    background: #065f46;
    border-color: rgb(52 211 153 / 40%);
  }

  .captcha-box .cp-mask-label--fail {
    color: #b91c1c;
    background: #fef2f2;
    border: 1px solid #fecaca;
  }

  html.dark .captcha-box .cp-mask-label--fail {
    color: #fef2f2;
    background: #991b1b;
    border-color: rgb(248 113 113 / 40%);
  }

  .captcha-box .cp-mask-pill {
    padding: 4px 14px;
    font-size: 13px;
    font-weight: 500;
    color: var(--el-text-color-primary);
    background: var(--el-bg-color-overlay);
    border: 1px solid var(--default-border);
    border-radius: 999px;
    box-shadow: 0 2px 8px rgb(0 0 0 / 12%);
  }

  .captcha-box .cp-mask-msg {
    line-height: 1.5;
  }

  /* 滑块 / 旋转轨道：浅色 #f1f5f9，暗黑凹陷 #141720 与 #1e2330 弹层形成清晰层次 */
  .captcha-box .cp-track {
    position: relative;
    height: 44px;
    overflow: hidden;
    background: #f1f5f9;
    border: 1px solid #d6dce6;
    border-radius: 8px;
    box-shadow: inset 0 1px 2px rgb(15 23 42 / 6%);
  }

  html.dark .captcha-box .cp-track {
    background: #141720;
    border-color: rgb(255 255 255 / 12%);
    box-shadow: inset 0 1px 3px rgb(0 0 0 / 40%);
  }

  .captcha-box .cp-fill {
    position: absolute;
    inset: 0 auto 0 0;
    background: color-mix(in srgb, var(--el-color-primary) 16%, transparent);
    transition: background-color 0.15s ease;
  }

  html.dark .captcha-box .cp-fill {
    background: color-mix(in srgb, var(--el-color-primary) 28%, transparent);
  }

  .captcha-box[data-status='failed'] .cp-fill {
    background: rgb(220 38 38 / 18%);
  }

  html.dark .captcha-box[data-status='failed'] .cp-fill {
    background: rgb(220 38 38 / 26%);
  }

  .captcha-box[data-status='success'] .cp-fill {
    background: rgb(4 120 87 / 18%);
  }

  html.dark .captcha-box[data-status='success'] .cp-fill {
    background: rgb(4 120 87 / 28%);
  }

  .captcha-box .cp-track-text {
    position: absolute;
    inset: 0;
    display: flex;
    align-items: center;
    justify-content: center;
    padding-left: 44px;
    font-size: 13px;
    color: #475569;
    pointer-events: none;
  }

  html.dark .captcha-box .cp-track-text {
    color: #94a3b8;
  }

  .captcha-box .cp-handle {
    position: absolute;
    top: 0;
    left: 0;
    display: flex;
    align-items: center;
    justify-content: center;
    width: 44px;
    height: 42px;
    font-size: 18px;
    color: #fff;
    touch-action: none;
    cursor: grab;
    background: var(--el-color-primary);
    border-radius: 7px;
    box-shadow: 0 2px 6px color-mix(in srgb, var(--el-color-primary) 32%, transparent);
    transition:
      background-color 0.15s ease,
      box-shadow 0.15s ease;
  }

  .captcha-box .cp-handle-icon {
    font-size: 18px;
    pointer-events: none;
  }

  .captcha-box .cp-handle:hover:not([aria-disabled='true']) {
    background: var(--el-color-primary-light-3);
  }

  .captcha-box .cp-handle:active {
    cursor: grabbing;
  }

  /* 校准失败 / 成功把手填色：#fff 图标对比度 4.83:1 / 5.48:1（暗黑与浅色均达 WCAG AA） */
  .captcha-box[data-status='failed'] .cp-handle {
    background: #dc2626;
    box-shadow: 0 2px 6px rgb(220 38 38 / 38%);
  }

  .captcha-box[data-status='success'] .cp-handle {
    background: #047857;
    box-shadow: 0 2px 6px rgb(4 120 87 / 38%);
  }

  .captcha-box .cp-handle[aria-disabled='true'] {
    cursor: not-allowed;
  }

  /* 旋转精调提示（无文字）：主题色光环 + 轨道淡刻度；进入即显示，退出 150ms 淡出 */
  .captcha-box .cp-rotate-track {
    overflow: visible;
  }

  .captcha-box .cp-rotate-track .cp-fill {
    border-radius: 7px 0 0 7px;
  }

  .captcha-box .cp-rotate-track::before {
    position: absolute;
    inset: 8px 0;
    pointer-events: none;
    content: '';
    background: repeating-linear-gradient(
      to right,
      var(--el-text-color-placeholder) 0 1px,
      transparent 1px 12px
    );
    opacity: 0;
    transition: opacity 150ms ease-out;
  }

  .captcha-box .cp-rotate-track .cp-handle {
    box-shadow:
      0 0 0 2px transparent,
      0 0 0 4px transparent;
    transition:
      background-color 0.15s ease,
      box-shadow 150ms ease-out;
  }

  .captcha-box .cp-rotate-track.is-fine::before {
    opacity: 0.38;
    transition: none;
  }

  .captcha-box .cp-rotate-track.is-fine .cp-handle {
    box-shadow:
      0 0 0 2px var(--el-bg-color-overlay, #fff),
      0 0 0 4px var(--el-color-primary);
    transition: none;
  }

  html.dark .captcha-box .cp-rotate-track.is-fine .cp-handle {
    box-shadow:
      0 0 0 2px var(--el-bg-color-overlay, #1e2330),
      0 0 0 4px var(--art-primary-text, var(--el-color-primary));
  }

  /* 点选提示条：浅色 / 暗黑统一圆角条 + 亮色衬底胶囊确保暗黑下深色字形/图标 100% 锐利 */
  .captcha-box .cp-click-hint {
    box-sizing: border-box;
    display: flex;
    flex-wrap: nowrap;
    gap: 8px;
    align-items: center;
    justify-content: space-between;
    max-width: 100%;
    min-height: 40px;
    padding: 4px 10px;
    font-size: 13px;
    color: var(--el-text-color-regular);
    white-space: nowrap;
    background: #f8fafc;
    border: 1px solid #e5e9f0;
    border-radius: 8px;
  }

  html.dark .captcha-box .cp-click-hint {
    background: #141720;
    border-color: rgb(255 255 255 / 10%);
  }

  .captcha-box .cp-click-label {
    flex-shrink: 0;
    font-size: 13px;
    font-weight: 500;
  }

  .captcha-box .cp-prompt-img {
    box-sizing: content-box;
    display: block;
    flex-shrink: 1;
    min-width: 0;
    max-width: calc(100% - 92px);
    height: auto;
    max-height: 24px;
    padding: 4px 10px;
    pointer-events: none;
    object-fit: contain;
    background: #f8fafc;
    border: 1px solid rgb(15 23 42 / 10%);
    border-radius: 6px;
  }

  html.dark .captcha-box .cp-prompt-img {
    background: #f8fafc;
    border-color: rgb(255 255 255 / 22%);
    box-shadow: 0 1px 3px rgb(0 0 0 / 28%);
  }

  .captcha-box .cp-chip {
    display: inline-flex;
    flex-shrink: 1;
    align-items: center;
    justify-content: center;
    min-width: 28px;
    height: 30px;
    padding: 0 5px;
    font-size: 16px;
    font-weight: 600;
    color: var(--art-primary-text, var(--el-color-primary));
    background: color-mix(in srgb, var(--el-color-primary) 10%, transparent);
    border: 1px solid color-mix(in srgb, var(--el-color-primary) 30%, transparent);
    border-radius: 6px;
  }

  html.dark .captcha-box .cp-chip {
    background: color-mix(in srgb, var(--el-color-primary) 18%, transparent);
    border-color: color-mix(
      in srgb,
      var(--art-primary-text, var(--el-color-primary)) 38%,
      transparent
    );
  }

  .captcha-box .cp-chip--icon {
    width: 34px;
    padding: 4px;
  }

  .captcha-box .cp-chip.is-done {
    opacity: 0.45;
  }

  .captcha-box .cp-click-stage {
    touch-action: manipulation;
    cursor: crosshair;
  }

  /* 精致编号目标钉（24px 核心徽标 + 34px 柔和准星环 + 44px 隐形触控热区） */
  .captcha-box .cp-marker {
    position: absolute;
    z-index: 2;
    display: flex;
    align-items: center;
    justify-content: center;
    width: 24px;
    height: 24px;
    padding: 0;
    font-size: 12px;
    font-weight: 700;
    line-height: 1;
    color: #fff;
    cursor: pointer;
    background: var(--el-color-primary);
    border: 2px solid #fff;
    border-radius: 50%;
    box-shadow:
      0 2px 6px rgb(0 0 0 / 35%),
      0 0 0 1px rgb(0 0 0 / 12%);
    transform: translate(-50%, -50%);
    transition: transform 0.12s ease;
  }

  .captcha-box .cp-marker:hover:not(:disabled) {
    transform: translate(-50%, -50%) scale(1.08);
  }

  .captcha-box .cp-marker::after {
    position: absolute;
    top: 50%;
    left: 50%;
    width: 34px;
    height: 34px;
    pointer-events: none;
    content: '';
    background: color-mix(in srgb, var(--el-color-primary) 14%, transparent);
    border: 1px solid rgb(255 255 255 / 60%);
    border-radius: 50%;
    transform: translate(-50%, -50%);
  }

  /* 扩大点击热区到 44px */
  .captcha-box .cp-marker::before {
    position: absolute;
    inset: -10px;
    content: '';
  }

  .captcha-box .cp-actions {
    display: flex;
    gap: 8px;
    align-items: center;
    justify-content: space-between;
    min-height: 36px;
  }

  .captcha-box .cp-toolbar {
    display: flex;
    gap: 8px;
    align-items: center;
    justify-content: space-between;
    padding-top: 8px;
    margin-top: 2px;
    border-top: 1px solid var(--default-border);
  }

  .captcha-box .cp-progress {
    font-size: 13px;
    color: var(--el-text-color-secondary);
  }

  /* 32px 精致视觉高度 + 隐形 ::after 44px 触控热区 */
  .captcha-box .cp-btn {
    position: relative;
    display: inline-flex;
    gap: 5px;
    align-items: center;
    justify-content: center;
    min-width: 32px;
    height: 32px;
    min-height: 32px;
    padding: 0 12px;
    font-size: 13px;
    font-weight: 500;
    color: #334155;
    cursor: pointer;
    background: #fff;
    border: 1px solid #d6dce6;
    border-radius: 6px;
    transition:
      color 0.15s ease,
      background-color 0.15s ease,
      border-color 0.15s ease;
  }

  .captcha-box .cp-btn::after,
  .captcha-box .cp-link::after {
    position: absolute;
    inset: -6px 0;
    content: '';
  }

  .captcha-box .cp-btn:hover:not(:disabled) {
    color: var(--el-color-primary);
    background: #f8fafc;
    border-color: color-mix(in srgb, var(--el-color-primary) 50%, #d6dce6);
  }

  html.dark .captcha-box .cp-btn {
    color: #e2e8f0;
    background: rgb(255 255 255 / 6%);
    border-color: rgb(255 255 255 / 14%);
  }

  html.dark .captcha-box .cp-btn:hover:not(:disabled) {
    color: #fff;
    background: rgb(255 255 255 / 12%);
    border-color: rgb(255 255 255 / 24%);
  }

  .captcha-box .cp-btn:disabled {
    color: #94a3b8;
    cursor: not-allowed;
    background: #f8fafc;
    border-color: #e2e8f0;
  }

  html.dark .captcha-box .cp-btn:disabled {
    color: #64748b;
    background: rgb(255 255 255 / 3%);
    border-color: rgb(255 255 255 / 8%);
  }

  .captcha-box .cp-btn--primary {
    color: #fff;
    background: var(--el-color-primary);
    border-color: var(--el-color-primary);
  }

  .captcha-box .cp-btn--primary:hover:not(:disabled) {
    color: #fff;
    background: var(--el-color-primary-light-3);
    border-color: var(--el-color-primary-light-3);
  }

  html.dark .captcha-box .cp-btn--primary {
    color: #fff;
    background: var(--el-color-primary);
    border-color: var(--el-color-primary);
  }

  html.dark .captcha-box .cp-btn--primary:hover:not(:disabled) {
    color: #fff;
    background: var(--el-color-primary-light-3);
    border-color: var(--el-color-primary-light-3);
  }

  .captcha-box .cp-btn--primary:disabled {
    color: #94a3b8;
    background: #e2e8f0;
    border-color: #e2e8f0;
  }

  html.dark .captcha-box .cp-btn--primary:disabled {
    color: #64748b;
    background: rgb(255 255 255 / 6%);
    border-color: rgb(255 255 255 / 10%);
  }

  .captcha-box .cp-link {
    position: relative;
    display: inline-flex;
    gap: 5px;
    align-items: center;
    justify-content: center;
    height: 32px;
    min-height: 32px;
    padding: 0 8px;
    font-size: 13px;
    font-weight: 500;
    color: var(--art-primary-text, var(--el-color-primary));
    cursor: pointer;
    background: transparent;
    border: 0;
    border-radius: 6px;
    transition:
      color 0.15s ease,
      background-color 0.15s ease;
  }

  .captcha-box .cp-link-icon {
    font-size: 14px;
    pointer-events: none;
  }

  .captcha-box .cp-link:hover:not(:disabled) {
    background: var(--art-hover-color);
  }

  html.dark .captcha-box .cp-link:hover:not(:disabled) {
    background: rgb(255 255 255 / 7%);
  }

  .captcha-box .cp-link:disabled {
    color: var(--el-text-color-disabled);
    cursor: not-allowed;
    background: transparent;
    opacity: 0.7;
  }

  .captcha-box .cp-jigsaw {
    display: grid;
    gap: 0;
  }

  .captcha-box .cp-tile {
    position: relative;
    min-width: 44px;
    min-height: 44px;
    padding: 0;
    touch-action: none;
    cursor: pointer;
    background-repeat: no-repeat;
    border: 0;

    /* 无 gap：柔和亮线分隔，暗黑不再压黑十字线，且不 scale 避免露底细缝 */
    box-shadow: inset 0 0 0 1px rgb(255 255 255 / 44%);
    transition:
      box-shadow 0.15s ease,
      filter 0.15s ease;
  }

  html.dark .captcha-box .cp-tile {
    box-shadow: inset 0 0 0 1px rgb(255 255 255 / 26%);
  }

  .captcha-box .cp-tile.is-selected {
    z-index: 1;
    box-shadow:
      inset 0 0 0 3px var(--el-color-primary),
      inset 0 0 0 5px rgb(255 255 255 / 88%);
  }

  html.dark .captcha-box .cp-tile.is-selected {
    box-shadow:
      inset 0 0 0 3px var(--art-primary-text, var(--el-color-primary)),
      inset 0 0 0 5px rgb(20 23 32 / 82%);
  }

  .captcha-box .cp-tile.is-over {
    z-index: 1;
    box-shadow: inset 0 0 0 3px var(--art-primary-text, var(--el-color-primary));
    filter: brightness(1.08);
  }

  .captcha-box .cp-handle:focus-visible,
  .captcha-box .cp-btn:focus-visible,
  .captcha-box .cp-link:focus-visible,
  .captcha-box .cp-marker:focus-visible,
  .captcha-box .cp-tile:focus-visible {
    outline: 2px solid var(--art-primary-text, var(--el-color-primary));
    outline-offset: 2px;
  }

  .captcha-box .cp-sr-only {
    position: absolute;
    width: 1px;
    height: 1px;
    padding: 0;
    margin: -1px;
    overflow: hidden;
    white-space: nowrap;
    border: 0;
    clip-path: inset(50%);
  }

  .captcha-box.is-shaking .cp-stage,
  .captcha-box.is-shaking .cp-track {
    animation: cp-shake 0.5s;
  }

  @keyframes cp-shake {
    0%,
    100% {
      transform: translateX(0);
    }

    20%,
    60% {
      transform: translateX(-6px);
    }

    40%,
    80% {
      transform: translateX(6px);
    }
  }

  @keyframes cp-shimmer {
    100% {
      transform: translateX(100%);
    }
  }

  @media (prefers-reduced-motion: reduce) {
    .captcha-box.is-shaking .cp-stage,
    .captcha-box.is-shaking .cp-track,
    .captcha-box[data-status='loading'] .cp-skeleton::before,
    .captcha-box[data-status='loading'] .cp-skeleton-track::before,
    .captcha-box .cp-tile,
    .captcha-box .cp-marker,
    .captcha-box .cp-rotate-wrap,
    .captcha-box .cp-rotate-track::before,
    .captcha-box .cp-rotate-track .cp-handle {
      transition: none;
      animation: none;
    }
  }
</style>
