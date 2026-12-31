<!-- 锁屏 -->
<template>
  <div class="layout-lock-screen">
    <!-- 开发者工具警告覆盖层 -->
    <div
      v-if="showDevToolsWarning"
      class="fixed top-0 left-0 z-[999999] flex-cc w-full h-full text-white lock-warning animate-fade-in"
    >
      <div class="p-5 text-center select-none">
        <div class="mb-7.5 text-5xl"><ArtSvgIcon icon="ri:lock-2-line" /></div>
        <h1 class="m-0 mb-5 text-3xl font-semibold text-danger">
          {{ $t('components.screenLock.lockedTitle') }}
        </h1>
        <p class="max-w-125 m-0 text-lg leading-relaxed text-white">
          {{ $t('components.screenLock.devToolsDetected') }}<br />
          {{ $t('components.screenLock.devToolsWarning') }}
        </p>
        <div class="mt-7.5 text-sm text-gray-400">{{ $t('lockScreen.securityActivated') }}</div>
      </div>
    </div>

    <!-- 锁屏弹窗 -->
    <div v-if="!isLock">
      <ElDialog
        v-model="visible"
        width="min(370px, calc(100vw - 32px))"
        :title="t('lockScreen.lock.btnText')"
        :show-close="false"
        @open-auto-focus="handleDialogOpen"
        @opened="handleDialogOpen"
        @closed="handleDialogClosed"
        :close-on-click-modal="false"
      >
        <div class="flex-c flex-col">
          <ArtAvatar :src="userInfo.avatar" :name="userInfo.userName" :size="64" />
          <div class="mt-7.5 mb-3.5 text-base font-medium">{{ userInfo.userName }}</div>
          <ElForm :model="formData" class="w-[90%]" @submit.prevent="handleLock">
            <ElFormItem
              prop="password"
              :error="missingPassword ? t('lockScreen.lock.inputPlaceholder') : ''"
            >
              <ElInput
                v-model="formData.password"
                aria-required="true"
                :aria-invalid="missingPassword"
                @input="clearFeedback"
                type="password"
                :aria-label="t('lockScreen.lock.inputPlaceholder')"
                :placeholder="$t('lockScreen.lock.inputPlaceholder')"
                :show-password="true"
                autocomplete="new-password"
                ref="lockInputRef"
                class="w-full mt-9"
                @keydown.enter="submitLockKey"
              >
                <template #suffix>
                  <ArtSvgIcon icon="ri:lock-line" class="text-base" aria-hidden="true" />
                </template>
              </ElInput>
            </ElFormItem>
            <ElButton type="primary" class="w-full mt-0.5" @click="handleLock" :loading="locking">
              {{ $t('lockScreen.lock.btnText') }}
            </ElButton>
          </ElForm>
        </div>
      </ElDialog>
    </div>

    <!-- 解锁界面（零图片毛玻璃锁屏舞台） -->
    <div
      v-else
      ref="unlockOverlayRef"
      class="unlock-content"
      role="dialog"
      tabindex="-1"
      aria-modal="true"
      :aria-label="t('components.screenLock.lockedTitle')"
      @keydown="handleUnlockTrapKeydown"
    >
      <ArtAmbientBackdrop v-if="!reducedMotion" />
      <div class="unlock-stage">
        <div class="unlock-brand">
          <ArtLogo
            :size="40"
            wordmark
            :on-dark="isDark"
            word-color="var(--el-text-color-primary)"
          />
        </div>
        <div class="unlock-card">
          <div class="unlock-avatar-ring">
            <ArtAvatar :src="userInfo.avatar" :name="userInfo.userName" :size="60" />
          </div>
          <div class="unlock-username">
            {{ userInfo.userName }}
          </div>
          <ElForm :model="unlockForm" class="w-full" @submit.prevent="handleUnlock">
            <ElFormItem
              prop="password"
              :error="missingPassword ? t('lockScreen.unlock.inputPlaceholder') : ''"
            >
              <ElInput
                v-model="unlockForm.password"
                aria-required="true"
                :aria-invalid="missingPassword"
                @input="clearFeedback"
                type="password"
                :aria-label="t('lockScreen.unlock.inputPlaceholder')"
                :placeholder="$t('lockScreen.unlock.inputPlaceholder')"
                :show-password="true"
                autocomplete="new-password"
                ref="unlockInputRef"
                class="unlock-input"
                :class="{ 'shake-animation': shaking && !reducedMotion }"
                @animationend="shaking = false"
              >
                <template #suffix>
                  <ArtSvgIcon icon="ri:lock-2-line" class="text-base" aria-hidden="true" />
                </template>
              </ElInput>
            </ElFormItem>

            <ElButton
              type="primary"
              class="w-full unlock-submit"
              @click="handleUnlock"
              :loading="unlocking"
            >
              {{ $t('lockScreen.unlock.btnText') }}
            </ElButton>
            <p class="unlock-feedback" role="status" aria-live="polite">{{ feedback }}</p>
            <div class="w-full text-center">
              <ElButton
                text
                class="mt-2.5 !text-g-600 hover:!text-theme hover:!bg-transparent"
                @click="toLogin"
              >
                {{ $t('lockScreen.unlock.backBtnText') }}
              </ElButton>
            </div>
          </ElForm>
        </div>
      </div>
    </div>
  </div>
</template>

<script setup lang="ts">
  import ArtAvatar from '@/components/core/base/art-avatar/index.vue'
  import ArtAmbientBackdrop from '@/components/core/others/art-ambient-backdrop/index.vue'
  import { storeToRefs } from 'pinia'
  import { useMediaQuery } from '@vueuse/core'
  import { ElMessage, type InputInstance } from 'element-plus'
  import { useI18n } from 'vue-i18n'
  import { setLockSecret, verifyAndClearLockSecret } from '@/utils/lock/lockSecret'
  import { lockFlow, unlockFlow } from '@/utils/lock/lockFlow'
  import { useSettingStore } from '@/store/modules/setting'
  import { useUserStore } from '@/store/modules/user'
  import { mittBus } from '@/utils/sys'

  const { t } = useI18n()

  // 锁屏只是遮挡界面，不是安全边界：解锁是纯前端比对，刷新页面就会解锁。
  // 密码只以加盐 SHA-256 hash 存在内存里（见 utils/lock/lockSecret），不落任何存储。

  const userStore = useUserStore()
  const settingStore = useSettingStore()
  const { isDark } = storeToRefs(settingStore)
  const { info: userInfo, isLock } = storeToRefs(userStore)

  const visible = ref<boolean>(false)
  const lockInputRef = ref<InputInstance | null>(null)
  const unlockInputRef = ref<InputInstance | null>(null)
  const unlockOverlayRef = ref<HTMLElement | null>(null)
  const showDevToolsWarning = ref<boolean>(false)
  const reducedMotion = useMediaQuery('(prefers-reduced-motion: reduce)')
  const locking = ref(false)
  const unlocking = ref(false)
  const shaking = ref(false)
  const feedback = ref('')
  let previousFocus: HTMLElement | null = null
  let previousOverflow: string | undefined

  // 两个界面互斥，必填提示由实际输入值控制，避免校验与清空之间出现竞态。
  const missingPassword = ref(false)
  const clearFeedback = () => {
    missingPassword.value = false
    feedback.value = ''
  }

  const formData = reactive({
    password: ''
  })

  const unlockForm = reactive({
    password: ''
  })

  const isMobile = () => {
    return /Android|webOS|iPhone|iPad|iPod|BlackBerry|IEMobile|Opera Mini/i.test(
      navigator.userAgent
    )
  }

  const disableDevTools = () => {
    const handleContextMenu = (e: Event) => {
      if (isLock.value) {
        e.preventDefault()
        e.stopPropagation()
        return false
      }
    }
    document.addEventListener('contextmenu', handleContextMenu, true)

    const handleKeyDown = (e: KeyboardEvent) => {
      if (!isLock.value) return

      if (e.key === 'F12') {
        e.preventDefault()
        e.stopPropagation()
        return false
      }

      if (e.ctrlKey && e.shiftKey) {
        const key = e.key.toLowerCase()
        if (['i', 'j', 'c', 'k'].includes(key)) {
          e.preventDefault()
          e.stopPropagation()
          return false
        }
      }

      if (e.ctrlKey && ['u', 's', 'a', 'p', 'f', 'w', 'r'].includes(e.key.toLowerCase())) {
        e.preventDefault()
        e.stopPropagation()
        return false
      }

      if (
        (e.altKey && e.key === 'Tab') ||
        (e.ctrlKey && e.key === 'Tab') ||
        e.key === 'F5' ||
        (e.ctrlKey && e.shiftKey && e.key.toLowerCase() === 'r')
      ) {
        e.preventDefault()
        e.stopPropagation()
        return false
      }
    }
    document.addEventListener('keydown', handleKeyDown, true)

    const handleSelectStart = (e: Event) => {
      if (isLock.value) {
        e.preventDefault()
        return false
      }
    }
    document.addEventListener('selectstart', handleSelectStart, true)

    const handleDragStart = (e: Event) => {
      if (isLock.value) {
        e.preventDefault()
        return false
      }
    }
    document.addEventListener('dragstart', handleDragStart, true)

    let devtools = { open: false }
    const threshold = 160
    let devToolsInterval: ReturnType<typeof setInterval> | null = null

    const checkDevTools = () => {
      if (!isLock.value || isMobile()) return

      const isDevToolsOpen =
        window.outerHeight - window.innerHeight > threshold ||
        window.outerWidth - window.innerWidth > threshold

      if (isDevToolsOpen && !devtools.open) {
        devtools.open = true
        showDevToolsWarning.value = true
      } else if (!isDevToolsOpen && devtools.open) {
        devtools.open = false
        showDevToolsWarning.value = false
      }
    }

    if (!isMobile()) {
      devToolsInterval = setInterval(checkDevTools, 500)
    }

    return () => {
      document.removeEventListener('contextmenu', handleContextMenu, true)
      document.removeEventListener('keydown', handleKeyDown, true)
      document.removeEventListener('selectstart', handleSelectStart, true)
      document.removeEventListener('dragstart', handleDragStart, true)
      if (devToolsInterval) {
        clearInterval(devToolsInterval)
      }
    }
  }

  const isEditableElement = (target: EventTarget | null): boolean => {
    if (!(target instanceof HTMLElement)) return false
    const tag = target.tagName
    return tag === 'INPUT' || tag === 'TEXTAREA' || tag === 'SELECT' || target.isContentEditable
  }

  const handleKeydown = (event: KeyboardEvent) => {
    if (isLock.value) {
      if (!(event.target instanceof Node && unlockOverlayRef.value?.contains(event.target))) {
        handleUnlockTrapKeydown(event)
      }
      return
    }
    const isAltL =
      event.altKey &&
      !event.ctrlKey &&
      !event.metaKey &&
      (event.code === 'KeyL' || event.key.toLowerCase() === 'l')
    if (!isAltL || isEditableElement(event.target)) return
    event.preventDefault()
    openLockScreen()
  }

  const rememberFocus = () => {
    const current = document.activeElement
    if (!previousFocus && current instanceof HTMLElement && current !== document.body) {
      previousFocus = current
    }
  }

  const restoreFocus = () => {
    const target = previousFocus
    previousFocus = null
    nextTick(() => {
      if (!isLock.value && !visible.value && target?.isConnected)
        target.focus({ preventScroll: true })
    })
  }

  const focusUnlockInput = () => {
    if (!isLock.value) return
    const target = unlockInputRef.value?.input ?? unlockOverlayRef.value
    target?.focus({ preventScroll: true })
  }

  // 处理页面脚本或传送到 body 的浮层把焦点移出锁屏的情况。
  const keepFocusInside = (event: FocusEvent) => {
    const overlay = unlockOverlayRef.value
    if (overlay && event.target instanceof Node && !overlay.contains(event.target)) {
      focusUnlockInput()
    }
  }

  const FOCUSABLE_SELECTOR =
    'a[href], button, input, select, textarea, [tabindex], [contenteditable]'

  const isTabStop = (element: HTMLElement) => {
    if (element.tabIndex < 0 || element.matches(':disabled, input[type="hidden"]')) return false
    if (element.closest('[hidden], [inert], [aria-hidden="true"], [aria-disabled="true"]'))
      return false
    for (let el: HTMLElement | null = element; el; el = el.parentElement) {
      const style = getComputedStyle(el)
      if (style.display === 'none' || style.visibility === 'hidden') return false
      if (el === unlockOverlayRef.value) break
    }
    return true
  }

  const handleUnlockTrapKeydown = (event: KeyboardEvent) => {
    const overlay = unlockOverlayRef.value
    if (!overlay || event.defaultPrevented || event.isComposing || event.keyCode === 229) return
    if (event.key === 'Escape') {
      event.preventDefault()
      event.stopPropagation()
      const hadValue = !!unlockForm.password
      unlockForm.password = ''
      missingPassword.value = false
      feedback.value = hadValue ? t('c6CoreUi.screenLock.cleared') : t('c6CoreUi.screenLock.hint')
      focusUnlockInput()
      return
    }
    if (event.key === 'Enter' && event.target === unlockInputRef.value?.input) {
      event.preventDefault()
      if (!event.repeat) void handleUnlock()
      return
    }
    if (event.key !== 'Tab' || event.altKey || event.ctrlKey || event.metaKey) return
    event.preventDefault()
    const stops = Array.from(overlay.querySelectorAll<HTMLElement>(FOCUSABLE_SELECTOR)).filter(
      isTabStop
    )
    if (!stops.length) {
      overlay.focus()
      return
    }
    const index = stops.findIndex((el) => el === document.activeElement)
    const next = event.shiftKey
      ? index <= 0
        ? stops.length - 1
        : index - 1
      : (index + 1) % stops.length
    stops[next].focus()
  }

  const savedInertStates = new Map<HTMLElement, boolean>()
  const BACKGROUND_SHELL_IDS = ['app-layout', 'app-sidebar', 'app-header', 'app-main']

  const applyBackgroundInert = () => {
    const overlay = unlockOverlayRef.value
    for (const id of BACKGROUND_SHELL_IDS) {
      const el = document.getElementById(id)
      if (!el || (overlay && el.contains(overlay))) continue
      if (!savedInertStates.has(el)) {
        savedInertStates.set(el, el.inert || el.hasAttribute('inert'))
      }
      el.inert = true
      el.setAttribute('inert', '')
    }
  }

  const restoreBackgroundInert = () => {
    savedInertStates.forEach((prevInert, el) => {
      el.inert = prevInert
      if (!prevInert) {
        el.removeAttribute('inert')
      }
    })
    savedInertStates.clear()
  }

  const handleDialogOpen = () => {
    nextTick(() => {
      if (visible.value && !isLock.value) lockInputRef.value?.focus()
    })
  }

  const handleDialogClosed = () => {
    formData.password = ''
    clearFeedback()
    if (!isLock.value) restoreFocus()
  }

  const submitLockKey = (event: Event) => {
    if (!(event instanceof KeyboardEvent)) return
    if (event.isComposing || event.keyCode === 229) return
    event.preventDefault()
    if (!event.repeat) void handleLock()
  }

  const handleLock = async () => {
    if (!visible.value || locking.value || isLock.value) return
    missingPassword.value = !formData.password
    if (missingPassword.value) {
      lockInputRef.value?.focus()
      return
    }
    locking.value = true
    try {
      const ok = await lockFlow(formData, setLockSecret)
      if (!ok) {
        ElMessage.error(t('lockScreen.lockFailed'))
        lockInputRef.value?.focus()
        return
      }
      userStore.setLockStatus(true)
      visible.value = false
    } finally {
      locking.value = false
    }
  }

  const handleUnlock = async () => {
    if (!isLock.value || unlocking.value) return
    feedback.value = ''
    shaking.value = false
    missingPassword.value = !unlockForm.password
    if (missingPassword.value) {
      focusUnlockInput()
      return
    }
    unlocking.value = true
    try {
      const isValid = await unlockFlow(unlockForm, verifyAndClearLockSecret)
      if (isValid) {
        userStore.setLockStatus(false)
      } else {
        shaking.value = !reducedMotion.value
        feedback.value = t('lockScreen.pwdError')
        focusUnlockInput()
      }
    } finally {
      unlocking.value = false
    }
  }

  const toLogin = () => {
    userStore.logOut()
  }

  const openLockScreen = () => {
    if (isLock.value || visible.value) return
    rememberFocus()
    visible.value = true
  }

  let cleanupDevTools: (() => void) | null = null

  const startDevToolsGuard = () => {
    if (cleanupDevTools) return
    cleanupDevTools = disableDevTools()
  }

  const stopDevToolsGuard = () => {
    if (cleanupDevTools) {
      cleanupDevTools()
      cleanupDevTools = null
    }
  }

  const activateLockEffects = () => {
    clearFeedback()
    if (!visible.value) rememberFocus()
    previousOverflow = document.body.style.overflow
    document.body.style.overflow = 'hidden'
    startDevToolsGuard()
    document.addEventListener('focusin', keepFocusInside, true)
    nextTick(() => {
      if (!isLock.value || !unlockOverlayRef.value) return
      applyBackgroundInert()
      focusUnlockInput()
    })
  }

  const deactivateLockEffects = () => {
    document.removeEventListener('focusin', keepFocusInside, true)
    if (previousOverflow !== undefined) {
      document.body.style.overflow = previousOverflow
      previousOverflow = undefined
    }
    showDevToolsWarning.value = false
    stopDevToolsGuard()
    restoreBackgroundInert()
    unlockForm.password = ''
    clearFeedback()
    shaking.value = false
    restoreFocus()
  }

  watch(isLock, (newValue) => {
    if (newValue) {
      activateLockEffects()
    } else {
      deactivateLockEffects()
    }
  })

  onMounted(() => {
    mittBus.on('openLockScreen', openLockScreen)
    document.addEventListener('keydown', handleKeydown)

    if (isLock.value) {
      activateLockEffects()
    }
  })

  onUnmounted(() => {
    mittBus.off('openLockScreen', openLockScreen)
    document.removeEventListener('keydown', handleKeydown)
    deactivateLockEffects()
  })
</script>

<style lang="scss" scoped>
  .layout-lock-screen :deep(.el-dialog) {
    border-radius: 10px;
  }

  .lock-warning {
    background: linear-gradient(135deg, var(--el-color-info-dark-2), var(--el-color-black));
  }

  .unlock-feedback {
    margin: 8px 0 0;
    font-size: 13px;
    line-height: 1.5;
    color: var(--el-text-color-regular);
    text-align: center;

    &:empty {
      margin: 0;
    }
  }

  .unlock-content {
    position: fixed;
    inset: 0;
    z-index: 2500;
    display: flex;
    align-items: center;
    justify-content: center;
    overflow: auto;
    background-color: var(--el-bg-color-page);
    transition: opacity 0.25s ease;
  }

  .unlock-stage {
    position: relative;
    z-index: 2;
    display: flex;
    flex-direction: column;
    gap: 22px;
    align-items: center;
    width: min(380px, calc(100vw - 32px));
    padding-block: 16px;
    margin-block: auto;
    animation: fade-in 0.35s cubic-bezier(0.22, 1, 0.36, 1) both;
  }

  .unlock-brand {
    display: flex;
    justify-content: center;
  }

  .unlock-card {
    box-sizing: border-box;
    display: flex;
    flex-direction: column;
    align-items: center;
    width: 100%;
    padding: 34px 30px 26px;
    background-color: rgb(255 255 255 / 84%);
    border: 1px solid rgb(15 23 42 / 8%);
    border-radius: 18px;
    box-shadow:
      0 2px 6px rgb(15 23 42 / 4%),
      0 20px 48px -18px rgb(15 23 42 / 14%),
      inset 0 1px 0 rgb(255 255 255 / 92%);
    -webkit-backdrop-filter: blur(20px);
    backdrop-filter: blur(20px);
  }

  .unlock-avatar-ring {
    padding: 3px;
    background-color: rgb(43 90 224 / 10%);
    border: 1px solid rgb(43 90 224 / 24%);
    border-radius: 50%;
  }

  @supports (color: color-mix(in srgb, red, blue)) {
    .unlock-avatar-ring {
      background-color: color-mix(in srgb, var(--el-color-primary) 10%, transparent);
      border-color: color-mix(in srgb, var(--el-color-primary) 24%, transparent);
    }
  }

  .unlock-username {
    margin: 14px 0 22px;
    font-size: 16px;
    font-weight: 600;
    color: var(--art-gray-900);
    letter-spacing: -0.01em;
  }

  .unlock-input :deep(.el-input__wrapper) {
    height: 40px;
    border-radius: 8px;
  }

  .unlock-submit {
    height: 40px;
    margin-top: 6px;
    font-weight: 600;
    border-radius: 8px;
  }

  html.dark .unlock-card {
    background-color: rgb(17 22 34 / 86%);
    border-color: rgb(255 255 255 / 9%);
    box-shadow:
      0 28px 64px -20px rgb(0 0 0 / 70%),
      inset 0 1px 0 rgb(255 255 255 / 8%);
  }

  @keyframes fade-in {
    from {
      opacity: 0;
      transform: scale(0.9);
    }

    to {
      opacity: 1;
      transform: scale(1);
    }
  }

  .animate-fade-in {
    animation: fade-in 0.3s ease-in-out;
  }

  @keyframes shake {
    0%,
    100% {
      transform: translateX(0);
    }

    10%,
    30%,
    50%,
    70%,
    90% {
      transform: translateX(-10px);
    }

    20%,
    40%,
    60%,
    80% {
      transform: translateX(10px);
    }
  }

  .shake-animation {
    animation: shake 0.5s ease-in-out;
  }

  @media (prefers-reduced-motion: reduce) {
    .layout-lock-screen,
    .layout-lock-screen :deep(*),
    .unlock-stage,
    .shake-animation,
    .animate-fade-in {
      scroll-behavior: auto !important;
      transition: none !important;
      animation: none !important;
    }
  }
</style>
