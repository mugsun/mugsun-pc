<!-- 第三方登录回调页：只处理本标签页发起的那次授权（登录页 / 个人中心跳转前记下的 state），按发起时的用途登录或绑定（绑定先确认）；
     别人发来的回调链接不发任何请求。openId 由服务端换取，前端不接触 -->
<template>
  <div class="social-callback">
    <ArtAmbientBackdrop />
    <div class="callback-brand">
      <AuthBrandLogo />
    </div>
    <AuthTopBar />

    <div class="callback-card">
      <ElResult :icon="icon" :title="title" :sub-title="subTitle">
        <template v-if="ignored || icon === 'error'" #extra>
          <div class="callback-actions">
            <ElButton v-if="canRetry" data-gate-action="edit" type="primary" @click="retryCallback">
              <ArtSvgIcon icon="ri:refresh-line" class="btn-icon" aria-hidden="true" />
              {{ t('c6DashAuth.auth.retryCallback') }}
            </ElButton>
            <ElButton data-gate-action="query" @click="leave">{{
              userStore.isLogin
                ? $t('pages.auth.socialCallback.leave')
                : $t('pages.auth.oauthConsent.backToLogin')
            }}</ElButton>
          </div>
        </template>
      </ElResult>
    </div>
  </div>
</template>

<script setup lang="ts">
  import { onMounted, onUnmounted, ref, watch } from 'vue'
  import { useRoute, useRouter } from 'vue-router'
  import { ElMessage, ElMessageBox } from 'element-plus'
  import { useI18n } from 'vue-i18n'
  import AuthBrandLogo from '@/components/core/views/login/AuthBrandLogo.vue'
  import AuthTopBar from '@/components/core/views/login/AuthTopBar.vue'
  import ArtAmbientBackdrop from '@/components/core/others/art-ambient-backdrop/index.vue'
  import { fetchSocialLogin, fetchSocialBind, fetchTwoFactor } from '@/api/auth'
  import { useUserStore } from '@/store/modules/user'
  import { sessionEpoch } from '@/utils/sessionEpoch'
  import { takeSocialFlow } from '@/utils/security/socialFlow'

  defineOptions({ name: 'SocialCallback' })

  const { t } = useI18n()

  const route = useRoute()
  const router = useRouter()
  const userStore = useUserStore()

  const icon = ref<'info' | 'success' | 'warning' | 'error'>('info')
  const title = ref(t('pages.auth.socialCallback.processing'))
  const subTitle = ref('')
  const ignored = ref(false)

  let redirectTimer: ReturnType<typeof setTimeout> | null = null
  const clearRedirectTimer = () => {
    if (redirectTimer !== null) {
      clearTimeout(redirectTimer)
      redirectTimer = null
    }
  }
  const scheduleRedirect = (fn: () => void, delayMs: number) => {
    clearRedirectTimer()
    const epoch = sessionEpoch
    redirectTimer = setTimeout(() => {
      redirectTimer = null
      if (epoch === sessionEpoch) fn()
    }, delayMs)
  }

  const canRetry = ref(false)
  const CALLBACK_TIMEOUT_MS = 15_000
  const timeoutError = new Error('timeout')
  let requestTimer: ReturnType<typeof setTimeout> | undefined
  let attempt = 0
  let retryStep: (() => Promise<void>) | undefined

  // Only time network requests. A confirmation or two-factor prompt may take longer.
  const requestWithTimeout = async <T,>(request: Promise<T>) => {
    let timer: ReturnType<typeof setTimeout> | undefined
    try {
      return await Promise.race([
        request,
        new Promise<never>((_, reject) => {
          timer = setTimeout(() => reject(timeoutError), CALLBACK_TIMEOUT_MS)
          requestTimer = timer
        })
      ])
    } finally {
      clearTimeout(timer)
      if (requestTimer === timer) requestTimer = undefined
    }
  }

  const cancel = () => {
    attempt++
    clearTimeout(requestTimer)
    clearRedirectTimer()
    retryStep = undefined
    canRetry.value = false
  }

  const leave = () => {
    cancel()
    router.push(userStore.isLogin ? '/system/user-center' : '/auth/login')
  }

  const retryCallback = () => {
    if (canRetry.value) void retryStep?.()
  }

  const startCallback = () => {
    cancel()
    ignored.value = false
    const { source, code, state } = route.query
    if (
      typeof source !== 'string' ||
      typeof code !== 'string' ||
      typeof state !== 'string' ||
      !source ||
      !code ||
      !state
    ) {
      icon.value = 'error'
      title.value = t('pages.auth.socialCallback.missingParams')
      subTitle.value = t('pages.auth.socialCallback.redirecting')
      scheduleRedirect(leave, 1500)
      return
    }
    const epoch = sessionEpoch
    const purpose = takeSocialFlow(source, state)
    if (!purpose) {
      icon.value = 'warning'
      title.value = t('pages.auth.socialCallback.notInitiated')
      subTitle.value = t('pages.auth.socialCallback.notInitiatedDetail')
      ignored.value = true
      return
    }
    // Consume the same-tab state once. Retrying cannot change the original payload or purpose.
    const payload = { source, code, state }
    const expiresAt = Date.now() + 10 * 60_000
    let challenge: Awaited<ReturnType<typeof fetchSocialLogin>> | undefined
    retryStep = async () => {
      if (epoch !== sessionEpoch || Date.now() >= expiresAt) {
        leave()
        return
      }
      const mine = ++attempt
      const current = () => mine === attempt && epoch === sessionEpoch
      canRetry.value = false
      icon.value = 'info'
      title.value = t('pages.auth.socialCallback.processing')
      subTitle.value = ''
      try {
        if (purpose === 'bind') {
          if (!userStore.isLogin) {
            throw new Error(t('pages.auth.socialCallback.bindNeedLogin'))
          }
          const confirmed = await ElMessageBox.confirm(
            t('pages.auth.socialCallback.confirmBind', { source }),
            t('pages.auth.socialCallback.confirmBindTitle'),
            { type: 'warning' }
          ).then(
            () => true,
            () => false
          )
          if (!current()) return
          if (!confirmed) {
            title.value = t('pages.auth.socialCallback.bindCancelled')
            subTitle.value = t('pages.auth.socialCallback.redirecting')
            scheduleRedirect(leave, 1500)
            return
          }
          await requestWithTimeout(fetchSocialBind(payload))
          if (!current()) return
          icon.value = 'success'
          title.value = t('pages.auth.socialCallback.bindSuccess')
          ElMessage.success(t('pages.auth.socialCallback.bindSuccessMessage'))
          scheduleRedirect(() => router.push('/system/user-center'), 800)
        } else {
          const resp = challenge ?? (await requestWithTimeout(fetchSocialLogin(payload)))
          if (!current()) return
          // 双因子开启时社交登录同样先停在二次验证码，输对才发会话
          if (resp.twoFactorRequired) {
            challenge = resp
            const { value: tfCode } = await ElMessageBox.prompt(
              t('pages.auth.login.twoFactorMessage'),
              t('pages.auth.login.twoFactorTitle'),
              {
                confirmButtonText: t('pages.auth.login.twoFactorConfirm'),
                cancelButtonText: t('common.cancel'),
                inputValue: resp.twoFactorCode || ''
              }
            )
            if (!current()) return
            const tf = await requestWithTimeout(
              fetchTwoFactor({
                twoFactorToken: resp.twoFactorToken as string,
                code: tfCode
              })
            )
            if (!current()) return
            userStore.startSession(tf.token, tf.refreshToken)
          } else {
            userStore.startSession(resp.token, resp.refreshToken)
          }
          icon.value = 'success'
          title.value = t('login.success.title')
          ElMessage.success(t('pages.auth.socialCallback.loginSuccessMessage'))
          scheduleRedirect(() => router.push('/'), 600)
        }
        retryStep = undefined
      } catch (error) {
        if (!current()) return
        icon.value = 'error'
        title.value = t('pages.auth.socialCallback.failed')
        subTitle.value =
          error === timeoutError ||
          (error instanceof Error && 'timedOut' in error && error.timedOut === true)
            ? t('c6DashAuth.auth.callbackTimeout')
            : (error instanceof Error && error.message) || t('pages.auth.socialCallback.retry')
        canRetry.value = purpose === 'login' || userStore.isLogin
      }
    }
    void retryStep()
  }

  onMounted(startCallback)
  watch(() => route.fullPath, startCallback)
  onUnmounted(cancel)
</script>

<style scoped>
  .social-callback {
    position: relative;
    box-sizing: border-box;
    display: flex;
    align-items: center;
    justify-content: center;
    min-height: 100vh;
    min-height: 100dvh;
    padding: 24px;
    overflow-x: hidden;
    background-color: var(--el-bg-color-page);
  }

  .callback-brand {
    position: absolute;
    top: 20px;
    left: 24px;
    z-index: 10;
  }

  .callback-actions {
    display: flex;
    flex-wrap: wrap;
    gap: 8px;
    justify-content: center;
  }

  .callback-actions .el-button {
    margin: 0;
  }

  .callback-card {
    position: relative;
    z-index: 2;
    box-sizing: border-box;
    width: min(460px, 100%);
    padding: 16px 24px;
    background-color: color-mix(in srgb, var(--el-bg-color) 92%, transparent);
    border: 1px solid rgb(15 23 42 / 8%);
    border-radius: 16px;
    box-shadow:
      0 2px 6px rgb(15 23 42 / 4%),
      0 18px 44px -18px rgb(15 23 42 / 12%),
      inset 0 1px 0 rgb(255 255 255 / 90%);
    -webkit-backdrop-filter: blur(16px);
    backdrop-filter: blur(16px);
  }

  .dark .callback-card {
    border-color: rgb(255 255 255 / 9%);
    box-shadow:
      0 24px 56px -20px rgb(0 0 0 / 64%),
      inset 0 1px 0 rgb(255 255 255 / 8%);
  }

  /* stylelint-disable-next-line media-feature-range-notation */
  @media (max-width: 1180px) {
    .callback-brand {
      display: none;
    }
  }
</style>
