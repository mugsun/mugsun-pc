<!-- 锁屏 -->
<template>
  <div class="layout-lock-screen">
    <!-- 开发者工具警告覆盖层 -->
    <div
      v-if="showDevToolsWarning"
      class="fixed top-0 left-0 z-[999999] flex-cc w-full h-full text-white bg-gradient-to-br from-[#1e1e1e] to-black animate-fade-in"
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
        :width="370"
        :show-close="false"
        @open="handleDialogOpen"
        :close-on-click-modal="false"
      >
        <div class="flex-c flex-col">
          <ArtAvatar :src="userInfo.avatar" :name="userInfo.userName" :size="64" />
          <div class="mt-7.5 mb-3.5 text-base font-medium">{{ userInfo.userName }}</div>
          <ElForm
            ref="formRef"
            :model="formData"
            :rules="rules"
            class="w-[90%]"
            @submit.prevent="handleLock"
          >
            <ElFormItem prop="password">
              <ElInput
                v-model="formData.password"
                type="password"
                :placeholder="$t('lockScreen.lock.inputPlaceholder')"
                :show-password="true"
                autocomplete="new-password"
                ref="lockInputRef"
                class="w-full mt-9"
                @keyup.enter="handleLock"
              >
                <template #suffix>
                  <ArtSvgIcon icon="ri:lock-line" class="c-p text-base" @click="handleLock" />
                </template>
              </ElInput>
            </ElFormItem>
            <ElButton type="primary" class="w-full mt-0.5" @click="handleLock" v-ripple>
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
      aria-modal="true"
      :aria-label="t('components.screenLock.lockedTitle')"
      @keydown="handleUnlockTrapKeydown"
    >
      <ArtAmbientBackdrop />
      <div class="unlock-stage">
        <div class="unlock-brand">
          <ArtLogo
            :size="40"
            wordmark
            :on-dark="isDark"
            :word-color="isDark ? '#f1f5f9' : '#0f172a'"
          />
        </div>
        <div class="unlock-card">
          <div class="unlock-avatar-ring">
            <ArtAvatar :src="userInfo.avatar" :name="userInfo.userName" :size="60" />
          </div>
          <div class="unlock-username">
            {{ userInfo.userName }}
          </div>
          <ElForm
            ref="unlockFormRef"
            :model="unlockForm"
            :rules="rules"
            class="w-full"
            @submit.prevent="handleUnlock"
          >
            <ElFormItem prop="password">
              <ElInput
                v-model="unlockForm.password"
                type="password"
                :placeholder="$t('lockScreen.unlock.inputPlaceholder')"
                :show-password="true"
                autocomplete="new-password"
                ref="unlockInputRef"
                class="unlock-input"
              >
                <template #suffix>
                  <ArtSvgIcon icon="ri:lock-2-line" class="c-p text-base" @click="handleUnlock" />
                </template>
              </ElInput>
            </ElFormItem>

            <ElButton type="primary" class="w-full unlock-submit" @click="handleUnlock" v-ripple>
              {{ $t('lockScreen.unlock.btnText') }}
            </ElButton>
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
  import { ElMessage, type FormInstance, type FormRules } from 'element-plus'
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
  const lockInputRef = ref<any>(null)
  const unlockInputRef = ref<any>(null)
  const unlockOverlayRef = ref<HTMLElement | null>(null)
  const showDevToolsWarning = ref<boolean>(false)

  const formRef = ref<FormInstance>()
  const unlockFormRef = ref<FormInstance>()

  const formData = reactive({
    password: ''
  })

  const unlockForm = reactive({
    password: ''
  })

  const rules = computed<FormRules>(() => ({
    password: [
      {
        required: true,
        message: t('lockScreen.lock.inputPlaceholder'),
        trigger: 'blur'
      }
    ]
  }))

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
    if (isLock.value) return
    const isAltL =
      event.altKey &&
      !event.ctrlKey &&
      !event.metaKey &&
      (event.code === 'KeyL' || event.key.toLowerCase() === 'l')
    if (!isAltL || isEditableElement(event.target)) return
    event.preventDefault()
    visible.value = true
  }

  const FOCUSABLE_SELECTOR =
    'a[href], button:not([disabled]), input:not([disabled]), select:not([disabled]), textarea:not([disabled]), [tabindex]:not([tabindex="-1"])'

  const handleUnlockTrapKeydown = (event: KeyboardEvent) => {
    if (event.key !== 'Tab' || !unlockOverlayRef.value) return
    const focusables = Array.from(
      unlockOverlayRef.value.querySelectorAll<HTMLElement>(FOCUSABLE_SELECTOR)
    ).filter((el) => !el.hasAttribute('hidden') && el.getAttribute('aria-hidden') !== 'true')
    if (focusables.length === 0) {
      event.preventDefault()
      return
    }
    const first = focusables[0]
    const last = focusables[focusables.length - 1]
    const active = document.activeElement as HTMLElement | null
    const inside = active ? unlockOverlayRef.value.contains(active) : false

    if (event.shiftKey) {
      if (!inside || active === first) {
        event.preventDefault()
        last.focus()
      }
    } else if (!inside || active === last) {
      event.preventDefault()
      first.focus()
    }
  }

  const savedInertStates = new Map<HTMLElement, boolean>()
  const BACKGROUND_SHELL_IDS = ['app-layout', 'app-sidebar', 'app-header', 'app-main']

  const applyBackgroundInert = () => {
    const overlay = unlockOverlayRef.value
    for (const id of BACKGROUND_SHELL_IDS) {
      const el = document.getElementById(id)
      if (!el || (overlay && el.contains(overlay))) continue
      if (!savedInertStates.has(el)) {
        savedInertStates.set(el, Boolean((el as HTMLElement & { inert?: boolean }).inert))
      }
      ;(el as HTMLElement & { inert?: boolean }).inert = true
      el.setAttribute('inert', '')
    }
  }

  const restoreBackgroundInert = () => {
    savedInertStates.forEach((prevInert, el) => {
      ;(el as HTMLElement & { inert?: boolean }).inert = prevInert
      if (!prevInert) {
        el.removeAttribute('inert')
      }
    })
    savedInertStates.clear()
  }

  const handleDialogOpen = () => {
    setTimeout(() => {
      lockInputRef.value?.input?.focus()
    }, 100)
  }

  const handleLock = async () => {
    if (!formRef.value) return

    await formRef.value.validate(async (valid, fields) => {
      if (valid) {
        // lockFlow 先清空明文再算 hash；setLockSecret 失败时不锁屏
        const ok = await lockFlow(formData, setLockSecret)
        if (!ok) {
          ElMessage.error(t('lockScreen.lockFailed'))
          return
        }
        userStore.setLockStatus(true)
        visible.value = false
      } else {
        console.error('表单验证失败:', fields)
      }
    })
  }

  const handleUnlock = async () => {
    if (!unlockFormRef.value) return

    await unlockFormRef.value.validate(async (valid, fields) => {
      if (valid) {
        const isValid = await unlockFlow(unlockForm, verifyAndClearLockSecret)

        if (isValid) {
          try {
            userStore.setLockStatus(false)
            visible.value = false
            showDevToolsWarning.value = false
          } catch (error) {
            console.error('更新store失败:', error)
          }
        } else {
          // 触发抖动动画
          const inputElement = unlockInputRef.value?.$el
          if (inputElement) {
            inputElement.classList.add('shake-animation')
            setTimeout(() => {
              inputElement.classList.remove('shake-animation')
            }, 300)
          }
          ElMessage.error(t('lockScreen.pwdError'))
        }
      } else {
        console.error('表单验证失败:', fields)
      }
    })
  }

  const toLogin = () => {
    userStore.logOut()
  }

  const openLockScreen = () => {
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
    document.body.style.overflow = 'hidden'
    startDevToolsGuard()
    nextTick(() => {
      applyBackgroundInert()
      unlockInputRef.value?.input?.focus()
    })
  }

  const deactivateLockEffects = () => {
    document.body.style.overflow = 'auto'
    showDevToolsWarning.value = false
    stopDevToolsGuard()
    restoreBackgroundInert()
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
      visible.value = true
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

  .unlock-content {
    position: fixed;
    inset: 0;
    z-index: 2500;
    display: flex;
    align-items: center;
    justify-content: center;
    overflow: hidden;
    background-color: #f6f8fc;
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
    -webkit-backdrop-filter: blur(20px);
    backdrop-filter: blur(20px);
    border: 1px solid rgb(15 23 42 / 8%);
    border-radius: 18px;
    box-shadow:
      0 2px 6px rgb(15 23 42 / 4%),
      0 20px 48px -18px rgb(15 23 42 / 14%),
      inset 0 1px 0 rgb(255 255 255 / 92%);
  }

  .unlock-avatar-ring {
    padding: 3px;
    background-color: rgb(43 90 224 / 10%);
    border: 1px solid rgb(43 90 224 / 24%);
    border-radius: 50%;
  }

  @supports (color: color-mix(in srgb, red, blue)) {
    .unlock-avatar-ring {
      background-color: color-mix(in srgb, var(--el-color-primary, #2b5ae0) 10%, transparent);
      border-color: color-mix(in srgb, var(--el-color-primary, #2b5ae0) 24%, transparent);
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

  .dark {
    .unlock-content {
      background-color: #0b0f19;
    }

    .unlock-card {
      background-color: rgb(17 22 34 / 86%);
      border-color: rgb(255 255 255 / 9%);
      box-shadow:
        0 28px 64px -20px rgb(0 0 0 / 70%),
        inset 0 1px 0 rgb(255 255 255 / 8%);
    }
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
</style>
