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
          <ElButton data-gate-action="edit" type="primary" @click="leave">{{
            userStore.isLogin
              ? $t('pages.auth.socialCallback.leave')
              : $t('pages.auth.oauthConsent.backToLogin')
          }}</ElButton>
        </template>
      </ElResult>
    </div>
  </div>
</template>

<script setup lang="ts">
  import { onMounted, onUnmounted, ref } from 'vue'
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

  const leave = () => {
    clearRedirectTimer()
    router.push(userStore.isLogin ? '/system/user-center' : '/auth/login')
  }

  onUnmounted(clearRedirectTimer)

  onMounted(async () => {
    const source = route.query.source as string
    const code = route.query.code as string
    const state = route.query.state as string
    if (!source || !code || !state) {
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
        if (epoch !== sessionEpoch) return
        if (!confirmed) {
          title.value = t('pages.auth.socialCallback.bindCancelled')
          subTitle.value = t('pages.auth.socialCallback.redirecting')
          scheduleRedirect(leave, 1500)
          return
        }
        await fetchSocialBind({ source, code, state })
        if (epoch !== sessionEpoch) return
        icon.value = 'success'
        title.value = t('pages.auth.socialCallback.bindSuccess')
        ElMessage.success(t('pages.auth.socialCallback.bindSuccessMessage'))
        scheduleRedirect(() => router.push('/system/user-center'), 800)
      } else {
        const resp = await fetchSocialLogin({ source, code, state })
        if (epoch !== sessionEpoch) return
        // 双因子开启时社交登录同样先停在二次验证码，输对才发会话
        if (resp.twoFactorRequired) {
          const { value: tfCode } = await ElMessageBox.prompt(
            t('pages.auth.login.twoFactorMessage'),
            t('pages.auth.login.twoFactorTitle'),
            {
              confirmButtonText: t('pages.auth.login.twoFactorConfirm'),
              cancelButtonText: t('common.cancel'),
              inputValue: resp.twoFactorCode || ''
            }
          )
          if (epoch !== sessionEpoch) return
          const tf = await fetchTwoFactor({
            twoFactorToken: resp.twoFactorToken as string,
            code: tfCode
          })
          if (epoch !== sessionEpoch) return
          userStore.startSession(tf.token, tf.refreshToken)
        } else {
          userStore.startSession(resp.token, resp.refreshToken)
        }
        icon.value = 'success'
        title.value = t('login.success.title')
        ElMessage.success(t('pages.auth.socialCallback.loginSuccessMessage'))
        scheduleRedirect(() => router.push('/'), 600)
      }
    } catch (e: any) {
      if (epoch !== sessionEpoch) return
      icon.value = 'error'
      title.value = t('pages.auth.socialCallback.failed')
      subTitle.value = e?.message || t('pages.auth.socialCallback.retry')
      scheduleRedirect(leave, 1500)
    }
  })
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
    background-color: #f7f9fc;
  }

  .callback-brand {
    position: absolute;
    top: 20px;
    left: 24px;
    z-index: 10;
  }

  .callback-card {
    position: relative;
    z-index: 2;
    box-sizing: border-box;
    width: min(460px, 100%);
    padding: 16px 24px;
    background-color: rgb(255 255 255 / 88%);
    border: 1px solid rgb(15 23 42 / 8%);
    border-radius: 16px;
    box-shadow:
      0 2px 6px rgb(15 23 42 / 4%),
      0 18px 44px -18px rgb(15 23 42 / 12%),
      inset 0 1px 0 rgb(255 255 255 / 90%);
    -webkit-backdrop-filter: blur(16px);
    backdrop-filter: blur(16px);
  }

  .dark .social-callback {
    background-color: #0b0f19;
  }

  .dark .callback-card {
    background-color: rgb(17 22 34 / 88%);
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
