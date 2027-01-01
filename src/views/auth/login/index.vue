<!-- 登录页面 -->
<template>
  <div class="auth-shell" :class="`auth-shell--${authLayout}`">
    <LoginLeftView :layout="authLayout" />

    <div class="auth-right-panel">
      <AuthTopBar :hide-brand="authLayout === 'center'" />

      <div class="auth-right-wrap">
        <div v-if="authLayout === 'center'" class="auth-center-brand">
          <AuthBrandLogo />
        </div>

        <div class="auth-card">
          <div class="form">
            <h3 class="title">{{ $t('login.title') }}</h3>
            <p class="sub-title">{{ loginSubtitle }}</p>

            <div v-if="isDemoMode" class="demo-account-box">
              <div class="demo-account-head">
                <span class="demo-account-badge">{{ $t('pages.auth.login.demoBadge') }}</span>
                <ElButton
                  v-if="demoUsername || demoPassword"
                  class="demo-account-fill"
                  data-gate-action="edit"
                  link
                  type="primary"
                  size="small"
                  @click="fillDemoAccount"
                >
                  {{ $t('pages.auth.login.demoFillBtn') }}
                </ElButton>
              </div>
              <p v-if="demoUsername || demoPassword" class="demo-account-creds">
                {{ $t('pages.auth.login.demoAccountLabel') }}<code>{{ demoUsername }}</code>
                <span v-if="demoPassword">
                  · {{ $t('pages.auth.login.demoPasswordLabel')
                  }}<code>{{ demoPassword }}</code></span
                >
              </p>
              <p class="demo-account-note">
                {{ $t('pages.auth.login.demoNote') }}
              </p>
            </div>

            <!-- GPU 合成态分段切换器（键盘 ArrowLeft / ArrowRight / Home / End 漫游） -->
            <div
              v-if="!isDemoMode"
              class="auth-seg"
              role="tablist"
              :aria-label="$t('pages.auth.login.modeTablistLabel')"
              @keydown="handleTabKeydown"
            >
              <span
                class="auth-seg__thumb"
                aria-hidden="true"
                :style="{ transform: loginType === 'sms' ? 'translateX(100%)' : 'translateX(0)' }"
              />
              <button
                id="auth-tab-account"
                ref="accountTabRef"
                type="button"
                role="tab"
                class="auth-seg__btn"
                :class="{ 'is-active': loginType === 'account' }"
                :aria-selected="loginType === 'account'"
                aria-controls="auth-panel-account"
                :tabindex="loginType === 'account' ? 0 : -1"
                @click="switchLoginType('account')"
              >
                {{ $t('pages.auth.login.accountTab') }}
              </button>
              <button
                id="auth-tab-sms"
                ref="smsTabRef"
                type="button"
                role="tab"
                class="auth-seg__btn"
                :class="{ 'is-active': loginType === 'sms' }"
                :aria-selected="loginType === 'sms'"
                aria-controls="auth-panel-sms"
                :tabindex="loginType === 'sms' ? 0 : -1"
                @click="switchLoginType('sms')"
              >
                {{ $t('pages.auth.login.smsTab') }}
              </button>
            </div>

            <!-- 单格 CSS Grid 层叠舞台：两面板始终等高占位，切换零位移零 CLS -->
            <div class="auth-form-stage">
              <!-- 账号密码登录 -->
              <div
                id="auth-panel-account"
                role="tabpanel"
                aria-labelledby="auth-tab-account"
                class="auth-form-panel"
                :class="{ 'is-active': loginType === 'account' }"
                :aria-hidden="loginType !== 'account'"
                :inert="loginType !== 'account'"
              >
                <ElForm ref="formRef" :model="formData" :rules="rules" @keyup.enter="handleSubmit">
                  <ElFormItem prop="username">
                    <ElInput
                      class="custom-height"
                      :placeholder="$t('login.placeholder.username')"
                      v-model.trim="formData.username"
                      autocomplete="username"
                    >
                      <template #prefix>
                        <ArtSvgIcon icon="ri:user-3-line" class="auth-input-icon" />
                      </template>
                    </ElInput>
                  </ElFormItem>
                  <ElFormItem prop="password">
                    <ElInput
                      class="custom-height"
                      :placeholder="$t('login.placeholder.password')"
                      v-model.trim="formData.password"
                      type="password"
                      autocomplete="current-password"
                      show-password
                      @keydown="updateCapsLock"
                      @keyup="updateCapsLock"
                      @blur="resetCapsLock"
                    >
                      <template #prefix>
                        <ArtSvgIcon icon="ri:lock-2-line" class="auth-input-icon" />
                      </template>
                    </ElInput>
                  </ElFormItem>
                  <p v-if="capsLockOn" role="status" class="caps-lock-hint">
                    <ArtSvgIcon icon="ri:error-warning-line" aria-hidden="true" />
                    {{ t('c6DashAuth.auth.capsLock') }}
                  </p>
                </ElForm>
              </div>

              <!-- 短信验证码登录 -->
              <div
                id="auth-panel-sms"
                role="tabpanel"
                aria-labelledby="auth-tab-sms"
                class="auth-form-panel"
                :class="{ 'is-active': loginType === 'sms' }"
                :aria-hidden="loginType !== 'sms'"
                :inert="loginType !== 'sms'"
              >
                <ElForm
                  ref="smsFormRef"
                  :model="smsForm"
                  :rules="smsRules"
                  @keyup.enter="handleSmsSubmit"
                >
                  <ElFormItem prop="phone">
                    <ElInput
                      class="custom-height"
                      :placeholder="$t('pages.auth.login.phonePlaceholder')"
                      v-model.trim="smsForm.phone"
                      maxlength="11"
                      inputmode="tel"
                      autocomplete="tel"
                    >
                      <template #prefix>
                        <ArtSvgIcon icon="ri:device-line" class="auth-input-icon" />
                      </template>
                    </ElInput>
                  </ElFormItem>
                  <ElFormItem prop="code">
                    <div class="flex w-full min-w-0 gap-2">
                      <ElInput
                        class="custom-height min-w-0 flex-1"
                        :placeholder="$t('pages.auth.login.smsCodePlaceholder')"
                        v-model.trim="smsForm.code"
                        maxlength="6"
                        inputmode="numeric"
                        autocomplete="one-time-code"
                      >
                        <template #prefix>
                          <ArtSvgIcon icon="ri:key-2-line" class="auth-input-icon" />
                        </template>
                      </ElInput>
                      <ElButton
                        data-gate-action="edit"
                        class="custom-height sms-code-btn"
                        :disabled="smsCountdown > 0 || !smsGate.ready.value"
                        @click="sendSmsCode"
                      >
                        {{ smsCountdown > 0 ? smsCountdown + 's' : $t('pages.auth.sendCode') }}
                      </ElButton>
                    </div>
                  </ElFormItem>
                </ElForm>
              </div>
            </div>

            <!-- 租户编号（账号/短信共用同一输入框：留空为平台租户，切换不丢输入与焦点） -->
            <div class="auth-shared-field">
              <ElInput
                class="custom-height"
                :placeholder="$t('pages.auth.tenantPlaceholder')"
                :aria-label="$t('pages.auth.tenantPlaceholder')"
                v-model.trim="formData.tenantId"
                maxlength="12"
                @keyup.enter="handleActiveSubmit"
              >
                <template #prefix>
                  <ArtSvgIcon icon="ri:building-line" class="auth-input-icon" />
                </template>
              </ElInput>
            </div>

            <!-- 登录失败常驻错误：不靠一闪而过的 toast，文案用后端原样返回的 message -->
            <ElAlert
              v-if="loginError"
              type="error"
              :closable="false"
              show-icon
              :title="loginError"
              class="login-error-alert"
              data-test="login-error"
            />

            <!-- 验证码配置拿不到：错误态（可重试），不回落 -->
            <div v-show="loginType === 'account'">
              <CaptchaConfigError :gate="captchaGate" scene="login" />
            </div>
            <!-- 发短信前的验证码（scene=sms）配置拿不到：错误态（可重试） -->
            <div v-show="loginType === 'sms'">
              <CaptchaConfigError :gate="smsGate" scene="sms" />
            </div>

            <!-- 记住账号 / 忘记密码行（CSS Grid 同格占位 + 零位移淡入淡出，彻底消除短信模式空白洞） -->
            <div class="auth-meta-row">
              <div
                class="auth-meta-pane"
                :class="{ 'is-active': loginType === 'account' }"
                :aria-hidden="loginType !== 'account'"
                :inert="loginType !== 'account'"
              >
                <ElCheckbox v-model="formData.rememberPassword">{{
                  $t('login.rememberPwd')
                }}</ElCheckbox>
                <RouterLink
                  v-if="!isDemoMode"
                  class="auth-action-link font-medium text-theme hover:underline underline-offset-2"
                  :to="{ name: 'ForgetPassword' }"
                  >{{ $t('login.forgetPwd') }}</RouterLink
                >
              </div>
              <div
                class="auth-meta-pane"
                :class="{ 'is-active': loginType === 'sms' }"
                :aria-hidden="loginType !== 'sms'"
                :inert="loginType !== 'sms'"
              >
                <span class="text-g-500">{{ $t('pages.auth.login.smsMetaHint') }}</span>
                <RouterLink
                  class="auth-action-link font-medium text-theme hover:underline underline-offset-2"
                  :to="{ name: 'ForgetPassword' }"
                  >{{ $t('login.forgetPwd') }}</RouterLink
                >
              </div>
            </div>

            <div class="login-submit-wrap">
              <ElButton
                v-show="loginType === 'account'"
                native-type="submit"
                data-gate-action="edit"
                class="w-full custom-height login-submit-btn"
                type="primary"
                @click.prevent="handleSubmit"
                :loading="loading"
                :disabled="!captchaGate.ready.value"
                v-ripple
              >
                {{ $t('login.btnText') }}
              </ElButton>
              <ElButton
                v-show="loginType === 'sms'"
                native-type="submit"
                data-gate-action="edit"
                class="w-full custom-height login-submit-btn"
                type="primary"
                @click.prevent="handleSmsSubmit"
                :loading="loading"
                v-ripple
              >
                {{ $t('login.btnText') }}
              </ElButton>
            </div>

            <!-- 第三方登录：按 /auth/social/sources 动态渲染（有真实源显示真实按钮、无则整区隐藏；mock 维持 DEV-only） -->
            <div class="social-login" v-if="showSocialArea">
              <ElDivider>{{ $t('pages.auth.login.socialDivider') }}</ElDivider>
              <ElButton
                data-gate-action="edit"
                v-for="src in socialSources"
                :key="src"
                class="w-full custom-height social-btn"
                @click="handleSocialLogin(src)"
                v-ripple
              >
                {{ $t('pages.auth.login.socialBtn', { name: socialLabel(src) }) }}
              </ElButton>
              <ElButton
                data-gate-action="edit"
                v-if="showMockSocial && socialMockAllowed"
                class="w-full custom-height social-btn"
                @click="handleSocialLogin('mock')"
                v-ripple
              >
                {{ $t('pages.auth.login.mockSocialBtn') }}
              </ElButton>
            </div>

            <div v-if="!isDemoMode" class="mt-5 text-[13px] text-g-500 register-hint">
              <span :class="{ 'mr-1': locale !== LanguageEnum.ZH }">{{
                $t('login.noAccount')
              }}</span>
              <RouterLink
                class="auth-action-link font-medium text-theme hover:underline underline-offset-2"
                :to="{ name: 'Register' }"
                >{{ $t('login.register') }}</RouterLink
              >
            </div>
          </div>
        </div>

        <p v-if="authLayout === 'center' && authCopyright" class="auth-center-copyright">
          {{ authCopyright }}
        </p>
      </div>
    </div>

    <!-- 行为验证码弹层（多题型）：账号登录（scene=login） -->
    <CaptchaDialog
      v-model:visible="captchaGate.visible.value"
      scene="login"
      :client-id="captchaGate.clientId"
      :tenant-id="captchaGate.tenantId.value"
      @success="captchaGate.onSuccess"
      @skip="captchaGate.onSkip"
      @close="captchaGate.onClose"
    />
    <!-- 行为验证码弹层（多题型）：发送短信验证码（scene=sms，sms-login 不再需要 token） -->
    <CaptchaDialog
      v-model:visible="smsGate.visible.value"
      scene="sms"
      :client-id="smsGate.clientId"
      :tenant-id="smsGate.tenantId.value"
      @success="smsGate.onSuccess"
      @skip="smsGate.onSkip"
      @close="smsGate.onClose"
    />
  </div>
</template>

<script setup lang="ts">
  import AppConfig from '@/config'
  import AuthBrandLogo from '@/components/core/views/login/AuthBrandLogo.vue'
  import { useAuthStage } from '@/hooks/core/useAuthStage'
  import { useUserStore } from '@/store/modules/user'
  import { useCapsLock } from '../composables/useCapsLock'
  import { useI18n } from 'vue-i18n'
  import { LanguageEnum } from '@/enums/appEnum'
  import CaptchaDialog from '@/components/core/captcha/CaptchaDialog.vue'
  import CaptchaConfigError from '@/components/core/captcha/CaptchaConfigError.vue'
  import { getDemoConfig } from '@/utils/sys/demo'
  import { ElNotification } from 'element-plus'
  import { useLoginFlow } from './useLoginFlow'
  import { resolveSafeRedirect } from '@/utils/security/safeRedirect'

  defineOptions({ name: 'Login' })

  const { t, locale } = useI18n()
  const { capsLockOn, updateCapsLock, resetCapsLock } = useCapsLock()
  const { authLayout, authCopyright } = useAuthStage()

  const userStore = useUserStore()
  const router = useRouter()
  const route = useRoute()

  const systemName = AppConfig.systemInfo.name
  const accountTabRef = ref<HTMLButtonElement>()
  const smsTabRef = ref<HTMLButtonElement>()

  // 存储 token 并跳转（账号/短信登录共用）
  const applyToken = (token?: string, refreshToken?: string) => {
    if (!token) throw new Error('Login failed - no token received')
    userStore.startSession(token, refreshToken)
    // 消息推送长连接交由路由守卫在拉完用户信息且无需强制改密后建立，避免登录跳转取消换票或首登改密态刷 400
    showLoginSuccessNotice()
    router.push(resolveSafeRedirect(route.query.redirect))
  }

  // 切换语言时仅清除校验文案，保留用户已输入内容与焦点
  watch(locale, () => {
    formRef.value?.clearValidate()
    smsFormRef.value?.clearValidate()
  })

  // 公网只读演示站（优先读运行时 window.__MUGSUN_DEMO__，回退构建期 VITE_DEMO_*）
  const demoConfig = getDemoConfig()
  const isDemoMode = demoConfig.enabled
  const demoUsername = demoConfig.username
  const demoPassword = demoConfig.password
  const fillDemoAccount = () => {
    loginType.value = 'account'
    if (demoUsername) formData.username = demoUsername
    if (demoPassword) formData.password = demoPassword
  }

  /** 记住账号：仅持久化用户名（不落密码，防凭据泄露），下次登录自动回填 */
  const REMEMBERED_USERNAME_KEY = 'mugsun.remembered-username'

  const formData = reactive({
    username: '',
    password: '',
    tenantId: '',
    rememberPassword: false
  })

  const {
    formRef,
    smsFormRef,
    captchaGate,
    smsGate,
    rules,
    smsRules,
    smsForm,
    loading,
    loginError,
    smsCountdown,
    sendSmsCode,
    handleSmsSubmit,
    handleSubmit,
    showSocialArea,
    socialSources,
    showMockSocial,
    socialMockAllowed,
    socialLabel,
    loadSocialSources,
    handleSocialLogin
  } = useLoginFlow(formData, applyToken, REMEMBERED_USERNAME_KEY)

  // 用户修改任一输入项时清除过期的登录报错提示（忽略登录失败时代码主动清空密码框）
  watch(
    () => [formData.username, formData.password, formData.tenantId],
    ([u, p, tid], [prevU, prevP, prevTid]) => {
      if (!loginError.value) return
      const passwordEdited = p !== '' && p !== prevP
      if (u !== prevU || tid !== prevTid || passwordEdited) {
        loginError.value = ''
      }
    }
  )

  // ===== 短信登录 =====
  const loginType = ref<'account' | 'sms'>('account')
  const loginSubtitle = computed(() =>
    loginType.value === 'sms' ? t('pages.auth.login.smsSubTitle') : t('login.subTitle')
  )

  const switchLoginType = (type: 'account' | 'sms') => {
    if (loginType.value === type) return
    loginType.value = type
    resetCapsLock()
    loginError.value = ''
    formRef.value?.clearValidate()
    smsFormRef.value?.clearValidate()
  }

  const handleTabKeydown = (e: KeyboardEvent) => {
    let next: 'account' | 'sms' | null = null
    if (e.key === 'ArrowRight' || e.key === 'ArrowLeft') {
      next = loginType.value === 'account' ? 'sms' : 'account'
    } else if (e.key === 'Home') {
      next = 'account'
    } else if (e.key === 'End') {
      next = 'sms'
    }
    if (!next) return
    e.preventDefault()
    switchLoginType(next)
    nextTick(() => {
      if (next === 'account') accountTabRef.value?.focus()
      else smsTabRef.value?.focus()
    })
  }

  const handleActiveSubmit = () => {
    if (loginType.value === 'account') handleSubmit()
    else handleSmsSubmit()
  }

  onMounted(() => {
    // 回填记住的账号（仅用户名，密码绝不持久化）
    const remembered = localStorage.getItem(REMEMBERED_USERNAME_KEY)
    if (isDemoMode && (demoUsername || demoPassword)) {
      fillDemoAccount()
    } else if (remembered) {
      formData.username = remembered
      formData.rememberPassword = true
    } else if (import.meta.env.DEV) {
      // 仅开发环境预填演示账号（生产构建绝不携带默认凭据）
      formData.username = 'admin'
      formData.password = '123456'
    }
    captchaGate.loadConfig()
    if (!isDemoMode) {
      smsGate.loadConfig()
    }
    loadSocialSources()
  })

  // 登录成功提示
  const showLoginSuccessNotice = () => {
    setTimeout(() => {
      const welcomeMsg =
        locale.value === LanguageEnum.ZH
          ? `${t('login.success.message')}，${systemName}`
          : `${t('login.success.message')}, ${systemName}`
      ElNotification({
        title: t('login.success.title'),
        type: 'success',
        duration: 2500,
        offset: 56,
        zIndex: 10000,
        message: welcomeMsg
      })
    }, 1000)
  }
</script>

<style scoped>
  @import './style.css';
</style>

<style lang="scss" scoped>
  @use './auth-deep';

  .auth-action-link,
  .auth-right-wrap :deep(.el-button),
  .auth-meta-pane :deep(.el-checkbox) {
    user-select: none;
  }

  @media (width <= 640px) {
    .auth-action-link {
      display: inline-flex;
      align-items: center;
      justify-content: center;
      min-width: 40px;
      vertical-align: middle;
    }

    .auth-action-link,
    .auth-meta-pane :deep(.el-checkbox),
    .auth-right-wrap :deep(.el-button) {
      min-height: 40px;
    }
  }

  :deep(.el-select__wrapper) {
    height: 40px !important;
    border-radius: 8px;
  }

  .login-submit-wrap .login-submit-btn,
  .login-submit-wrap .el-button + .el-button.login-submit-btn {
    margin-left: 0;
    font-weight: 600;
  }

  .sms-code-btn {
    flex-shrink: 0;
    width: 118px;
    font-weight: 500;
  }

  /* 第三方登录按钮纵向堆叠：清掉 el-button 相邻左间距，整行独占 */
  .social-btn {
    margin: 8px 0 0;
    font-weight: 500;
  }

  /* 登录错误常驻区：与验证码错误态(CaptchaConfigError)同处表单内，间距对齐表单项节奏 */
  .login-error-alert {
    margin-bottom: 16px;
  }

  .demo-account-box {
    padding: 10px 12px;
    margin-bottom: 14px;
    font-size: 12px;
    line-height: 1.5;
    color: var(--el-text-color-regular);
    background: var(--el-color-primary-light-9);
    border: 1px solid var(--el-color-primary-light-7);
    border-radius: 8px;
  }

  .demo-account-head {
    display: flex;
    align-items: center;
    justify-content: space-between;
    margin-bottom: 4px;
  }

  .demo-account-badge {
    font-weight: 600;
    color: var(--el-color-primary);
  }

  .demo-account-fill {
    font-weight: 600;
    color: var(--el-color-primary) !important;
  }

  .demo-account-fill:hover,
  .demo-account-fill:focus,
  .demo-account-fill:active {
    color: var(--el-color-primary-dark-2) !important;
    text-decoration: underline;
    opacity: 1 !important;
  }

  .demo-account-creds {
    margin: 0 0 2px;
  }

  .demo-account-creds code {
    padding: 1px 5px;
    font-family: ui-monospace, SFMono-Regular, Menlo, Monaco, Consolas, monospace;
    font-size: 12px;
    color: var(--el-text-color-primary);
    background: var(--el-bg-color);
    border-radius: 4px;
  }

  .demo-account-note {
    margin: 0;
    font-size: 11px;
    color: var(--el-text-color-secondary);
  }
</style>
