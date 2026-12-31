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
    @opened="measure"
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
            :disabled="
              status === 'loading' ||
              status === 'verifying' ||
              status === 'limited' ||
              status === 'success'
            "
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
            :disabled="
              status === 'verifying' ||
              status === 'limited' ||
              status === 'loading' ||
              status === 'success'
            "
            @click="load()"
          >
            <ArtSvgIcon icon="ri:refresh-line" class="cp-link-icon" aria-hidden="true" />
            <span>{{ t('pages.auth.slider.refresh') }}</span>
          </button>
        </div>
        <div class="cp-sr-only sr-only" aria-live="polite" aria-atomic="true" role="status">{{
          announce
        }}</div>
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
    type CaptchaPanelKind,
    type InputMode,
    type PanelSubmit
  } from '@/utils/captcha'
  import ArtSvgIcon from '@/components/core/base/art-svg-icon/index.vue'
  import { useCaptchaLayout } from './captchaInteraction'
  import { useCaptchaStatusText, type CaptchaStatus } from './captchaAccessibility'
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

  const status = ref<CaptchaStatus>('loading')
  const challenge = ref<CaptchaChallenge | null>(null)
  const shaking = ref(false)
  const announce = ref('')
  const retryLeft = ref(0)
  const statusText = useCaptchaStatusText(status, retryLeft)
  const { displayWidth, shellScale, wrapRef, outerRef, boxStyle, outerStyle, measure } =
    useCaptchaLayout()
  const panelRef = ref<{ focus?: () => void } | null>(null)
  const declaredMode = ref<InputMode>('pointer')
  let wantedMode: InputMode = 'pointer'
  let expireTimer: ReturnType<typeof setTimeout> | null = null
  let limitTimer: ReturnType<typeof setInterval> | null = null
  let feedbackTimer: ReturnType<typeof setTimeout> | undefined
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
    clearTimeout(feedbackTimer)
    shaking.value = false
  }

  async function load(mode: InputMode = wantedMode, message = t('pages.auth.slider.loading')) {
    if (!alive) return
    announce.value = message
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
      announce.value = t('c6CoreUi.captcha.ready')
      expireTimer = setTimeout(
        () => {
          // 正在校验：交给校验结果处理（超过 TTL 时服务端回 40010 → 自动换题）
          if (status.value === 'verifying') return
          load(wantedMode, t('pages.auth.slider.expired'))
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
    if (alive && status.value === 'ready' && declaredMode.value === mode) {
      announce.value = t('pages.auth.slider.modeSwitched')
    }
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
        feedbackTimer = setTimeout(() => {
          shaking.value = false
          if (alive && status.value === 'failed') load(wantedMode)
        }, 700)
        return
      case 'expired':
        load(wantedMode, t('pages.auth.slider.expired'))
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
    const requestId = seq
    status.value = 'verifying'
    announce.value = statusText.value
    try {
      const res = await fetchCaptchaVerify(
        buildPayload({
          captchaId: c.captchaId,
          displayWidth: displayWidth.value,
          inputMode: declaredMode.value,
          part
        })
      )
      if (!alive || requestId !== seq) return
      clearTimers()
      status.value = 'success'
      announce.value = t('pages.auth.slider.success')
      feedbackTimer = setTimeout(() => {
        if (!alive || requestId !== seq) return
        emit('success', res.captchaToken)
        emit('update:visible', false)
      }, 600)
    } catch (err) {
      // 等待期间本地 TTL 计时器已换题：旧题的 40010 / 40011 不再触发第二次取题
      if (!alive || requestId !== seq || challenge.value?.captchaId !== c.captchaId) return
      handleError(err, true)
    }
  }

  function handleClose() {
    emit('update:visible', false)
    emit('close')
  }

  function start() {
    alive = true
    wantedMode = 'pointer'
    challenge.value = null
    nextTick(measure)
    load('pointer')
  }
  function stop() {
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

<style src="./captchaDialog.css"></style>
