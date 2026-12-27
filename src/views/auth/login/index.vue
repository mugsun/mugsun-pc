<!-- 登录页面 -->
<template>
  <div class="flex w-full h-screen overflow-x-hidden">
    <LoginLeftView />

    <div class="relative flex flex-1 min-w-0 items-center justify-center overflow-hidden">
      <AuthTopBar />

      <div class="auth-right-wrap">
        <div class="form">
          <h3 class="title">{{ $t('login.title') }}</h3>
          <p class="sub-title">{{ $t('login.subTitle') }}</p>

          <ElTabs v-model="loginType" class="login-tabs mt-6 mb-5">
            <ElTabPane :label="$t('pages.auth.login.accountTab')" name="account" />
            <ElTabPane :label="$t('pages.auth.login.smsTab')" name="sms" />
          </ElTabs>

          <!-- 账号密码登录 -->
          <ElForm
            v-if="loginType === 'account'"
            ref="formRef"
            :model="formData"
            :rules="rules"
            :key="formKey"
            @keyup.enter="handleSubmit"
          >
            <ElFormItem prop="username">
              <ElInput
                class="custom-height"
                :placeholder="$t('login.placeholder.username')"
                v-model.trim="formData.username"
              />
            </ElFormItem>
            <ElFormItem prop="password">
              <ElInput
                class="custom-height"
                :placeholder="$t('login.placeholder.password')"
                v-model.trim="formData.password"
                type="password"
                autocomplete="off"
                show-password
              />
            </ElFormItem>

            <!-- 租户编号（多租户登录；留空为平台租户） -->
            <ElFormItem prop="tenantId">
              <ElInput
                class="custom-height"
                :placeholder="$t('pages.auth.tenantPlaceholder')"
                v-model.trim="formData.tenantId"
                maxlength="12"
              />
            </ElFormItem>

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
            <CaptchaConfigError :gate="captchaGate" scene="login" />

            <div class="flex-cb mt-1 text-[13px]">
              <ElCheckbox v-model="formData.rememberPassword">{{
                $t('login.rememberPwd')
              }}</ElCheckbox>
              <RouterLink
                class="font-medium text-theme hover:underline underline-offset-2"
                :to="{ name: 'ForgetPassword' }"
                >{{ $t('login.forgetPwd') }}</RouterLink
              >
            </div>

            <div class="login-submit-wrap">
              <ElButton
                data-gate-action="edit"
                class="w-full custom-height login-submit-btn"
                type="primary"
                @click="handleSubmit"
                :loading="loading"
                :disabled="!captchaGate.ready.value"
                v-ripple
              >
                {{ $t('login.btnText') }}
              </ElButton>
            </div>
          </ElForm>

          <!-- 短信验证码登录 -->
          <ElForm
            v-else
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
              />
            </ElFormItem>
            <ElFormItem prop="code">
              <div class="flex w-full min-w-0 gap-2">
                <ElInput
                  class="custom-height min-w-0 flex-1"
                  :placeholder="$t('pages.auth.login.smsCodePlaceholder')"
                  v-model.trim="smsForm.code"
                  maxlength="6"
                />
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
            <!-- 发短信前的验证码（scene=sms）配置拿不到：错误态（可重试） -->
            <CaptchaConfigError :gate="smsGate" scene="sms" />

            <div class="login-submit-wrap">
              <ElButton
                data-gate-action="edit"
                class="w-full custom-height login-submit-btn"
                type="primary"
                @click="handleSmsSubmit"
                :loading="loading"
                v-ripple
              >
                {{ $t('login.btnText') }}
              </ElButton>
            </div>
          </ElForm>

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

          <div class="mt-5 text-[13px] text-g-500 register-hint">
            <span :class="{ 'mr-1': locale !== LanguageEnum.ZH }">{{ $t('login.noAccount') }}</span>
            <RouterLink
              class="font-medium text-theme hover:underline underline-offset-2"
              :to="{ name: 'Register' }"
              >{{ $t('login.register') }}</RouterLink
            >
          </div>
        </div>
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
  import { useUserStore } from '@/store/modules/user'
  import { useI18n } from 'vue-i18n'
  import { LanguageEnum } from '@/enums/appEnum'
  import { HttpError } from '@/utils/http/error'
  import { fetchLogin, fetchTwoFactor, fetchSmsCode, fetchSmsLogin } from '@/api/auth'
  import { encryptPassword, isGmEncryptError } from '@/utils/gm'
  import { fetchSocialRender, fetchSocialSources } from '@/api/auth'
  import { rememberSocialFlow } from '@/utils/security/socialFlow'
  import CaptchaDialog from '@/components/core/captcha/CaptchaDialog.vue'
  import CaptchaConfigError from '@/components/core/captcha/CaptchaConfigError.vue'
  import {
    useCaptchaGate,
    isCaptchaCancelled,
    isCaptchaNotReady
  } from '@/hooks/core/useCaptchaGate'
  import { classifyCaptchaError } from '@/utils/captcha'
  import { trackIdentify } from '@/plugins/track'
  import { resetRouterStateImmediate } from '@/router/guards/beforeEach'
  import {
    ElNotification,
    ElMessage,
    ElMessageBox,
    type FormInstance,
    type FormRules
  } from 'element-plus'

  defineOptions({ name: 'Login' })

  const { t, locale } = useI18n()
  const formKey = ref(0)

  // 监听语言切换，重置表单
  watch(locale, () => {
    formKey.value++
  })

  const userStore = useUserStore()
  const router = useRouter()
  const route = useRoute()

  const systemName = AppConfig.systemInfo.name
  const formRef = ref<FormInstance>()
  // mock 社交登录按钮仅 dev 展示（mock 来源身份固定，生产构建绝不出现）
  // 仅显式开启 VITE_ENABLE_MOCK_SOCIAL=true 时才展示开发期模拟第三方登录按钮，默认保持正式商业观感
  const showMockSocial = import.meta.env.DEV && import.meta.env.VITE_ENABLE_MOCK_SOCIAL === 'true'

  // ===== 第三方登录：按 /auth/social/sources 动态渲染 =====
  const socialSources = ref<string[]>([])
  const socialMockAllowed = ref(false)
  // 有真实源显示真实按钮，无源且 mock 不可用整区隐藏
  const showSocialArea = computed(
    () => socialSources.value.length > 0 || (showMockSocial && socialMockAllowed.value)
  )
  const SOCIAL_LABELS = computed<Record<string, string>>(() => ({
    github: 'GitHub',
    gitee: 'Gitee',
    qq: 'QQ',
    wechat_open: t('pages.auth.login.wechat')
  }))
  const socialLabel = (source: string) => SOCIAL_LABELS.value[source] || source
  const loadSocialSources = async () => {
    try {
      const data = await fetchSocialSources()
      socialSources.value = data.sources || []
      socialMockAllowed.value = !!data.mockEnabled
    } catch {
      // 获取失败按无源处理（整区隐藏，不阻断登录主流程）
      socialSources.value = []
      socialMockAllowed.value = false
    }
  }

  /** 记住账号：仅持久化用户名（不落密码，防凭据泄露），下次登录自动回填 */
  const REMEMBERED_USERNAME_KEY = 'mugsun.remembered-username'

  const formData = reactive({
    username: '',
    password: '',
    tenantId: '',
    rememberPassword: false
  })

  // 验证码闸门：行为验证码 / 关闭；config 拿不到时显示错误态（不回落）
  const captchaGate = useCaptchaGate('login', { tenantId: () => formData.tenantId })
  const smsGate = useCaptchaGate('sms', { tenantId: () => formData.tenantId })

  const rules = computed<FormRules>(() => ({
    username: [{ required: true, message: t('login.placeholder.username'), trigger: 'blur' }],
    password: [{ required: true, message: t('login.placeholder.password'), trigger: 'blur' }]
  }))

  const loading = ref(false)

  /** 登录失败的常驻错误文案（后端 message 原样）：toast 秒退看不清，常驻在表单里直到下次提交 */
  const loginError = ref('')

  // ===== 短信登录 =====
  const loginType = ref<'account' | 'sms'>('account')
  const smsFormRef = ref<FormInstance>()
  const smsForm = reactive({ phone: '', code: '' })
  const smsRules = computed<FormRules>(() => ({
    phone: [
      { required: true, message: t('pages.auth.login.phonePlaceholder'), trigger: 'blur' },
      { pattern: /^1\d{10}$/, message: t('pages.auth.phoneInvalid'), trigger: 'blur' }
    ],
    code: [{ required: true, message: t('pages.auth.login.smsCodePlaceholder'), trigger: 'blur' }]
  }))
  const smsCountdown = ref(0)
  let smsTimer: ReturnType<typeof setInterval> | null = null
  const startSmsCountdown = (seconds: number) => {
    if (smsTimer) clearInterval(smsTimer)
    smsCountdown.value = Math.max(0, Math.ceil(seconds))
    if (smsCountdown.value <= 0) return
    smsTimer = setInterval(() => {
      smsCountdown.value--
      if (smsCountdown.value <= 0 && smsTimer) {
        clearInterval(smsTimer)
        smsTimer = null
      }
    }, 1000)
  }

  // 存储 token 并跳转（账号/短信登录共用）
  const applyToken = (token?: string, refreshToken?: string) => {
    if (!token) throw new Error('Login failed - no token received')
    userStore.setToken(token, refreshToken)
    userStore.setLoginStatus(true)
    // 取消登出延迟清理并重置动态路由，确保守卫重新拉菜单注册（避免重登后 404）
    resetRouterStateImmediate()
    // 埋点身份绑定兜底：快速路径（动态路由已注册时守卫不再拉取用户信息）用已缓存信息即时绑定；
    // 常规路径由路由守卫 fetchUserInfo 后 identify（SDK 幂等，重复绑定无副作用）
    const cachedUserId = userStore.getUserInfo.userId
    if (cachedUserId) trackIdentify(cachedUserId)
    // 消息推送长连接交由路由守卫在拉完用户信息且无需强制改密后建立，避免登录跳转取消换票或首登改密态刷 400
    showLoginSuccessNotice()
    const redirect = route.query.redirect as string
    router.push(redirect || '/')
  }

  // 发起第三方登录：取授权地址并跳转（回调页处理 code+state）
  const handleSocialLogin = async (source: string) => {
    try {
      const { authorizeUrl } = await fetchSocialRender(source)
      rememberSocialFlow('login', source, authorizeUrl)
      window.location.href = authorizeUrl
    } catch (e: any) {
      ElMessage.error(e?.message || t('pages.auth.login.socialLoginFailed'))
    }
  }

  // 发送短信验证码（开发环境后端回显，自动填充）
  const sendSmsCode = async () => {
    if (!/^1\d{10}$/.test(smsForm.phone)) {
      ElMessage.warning(t('pages.auth.login.enterValidPhone'))
      return
    }
    try {
      // 验证码拦在发短信这一步（短信登录提交本身不再需要验证码）
      const resp = await smsGate.run((captchaToken) => fetchSmsCode(smsForm.phone, captchaToken))
      smsCountdown.value = 60
      smsTimer = setInterval(() => {
        smsCountdown.value--
        if (smsCountdown.value <= 0 && smsTimer) {
          clearInterval(smsTimer)
          smsTimer = null
        }
      }, 1000)
      if (resp?.code) {
        smsForm.code = resp.code
        ElMessage.success(t('pages.auth.login.smsCodeSentEcho', { code: resp.code }))
      } else {
        ElMessage.success(t('pages.auth.login.smsCodeSent'))
      }
    } catch (error) {
      if (isCaptchaCancelled(error)) return
      if (isCaptchaNotReady(error)) {
        ElMessage.warning(t('pages.auth.captchaConfig.notReady'))
        return
      }
      // sms-code 频控 40012：按 retryAfter 禁用发送按钮并倒计时
      const info = classifyCaptchaError(error)
      if (info.kind === 'rateLimited') {
        startSmsCountdown(info.retryAfter ?? 60)
        ElMessage.warning(info.msg || t('pages.auth.slider.limited', { s: info.retryAfter ?? 60 }))
        return
      }
      console.error('[Login] send sms code failed:', error)
    }
  }

  // 双因子挑战承接：账密/短信/社交登录第一道通过后都先停在这里输二次验证码（策略开启时）
  const completeTwoFactor = async (resp: {
    twoFactorRequired?: boolean
    twoFactorToken?: string
    twoFactorCode?: string
  }) => {
    let code: string
    try {
      const res = await ElMessageBox.prompt(
        t('pages.auth.login.twoFactorMessage'),
        t('pages.auth.login.twoFactorTitle'),
        {
          confirmButtonText: t('pages.auth.login.twoFactorConfirm'),
          cancelButtonText: t('common.cancel'),
          inputValue: resp.twoFactorCode || ''
        }
      )
      code = res.value
    } catch {
      return null
    }
    return fetchTwoFactor({ twoFactorToken: resp.twoFactorToken as string, code })
  }

  // 短信登录提交
  const handleSmsSubmit = async () => {
    if (!smsFormRef.value) return
    const valid = await smsFormRef.value.validate().catch(() => false)
    if (!valid) return

    try {
      loading.value = true
      const resp = await fetchSmsLogin({
        phone: smsForm.phone,
        code: smsForm.code,
        tenantId: formData.tenantId || undefined
      })
      if (resp.twoFactorRequired) {
        const tf = await completeTwoFactor(resp)
        if (!tf) return
        applyToken(tf.token, tf.refreshToken)
        return
      }
      applyToken(resp.token, resp.refreshToken)
    } catch (error) {
      if (!(error instanceof HttpError)) {
        console.error('[Login] sms login error:', error)
        if (isGmEncryptError(error)) {
          ElMessage.error(t('pages.auth.login.gmEncryptFailed'))
        }
      }
    } finally {
      loading.value = false
    }
  }

  onUnmounted(() => {
    if (smsTimer) clearInterval(smsTimer)
  })

  onMounted(() => {
    // 回填记住的账号（仅用户名，密码绝不持久化）
    const remembered = localStorage.getItem(REMEMBERED_USERNAME_KEY)
    if (remembered) {
      formData.username = remembered
      formData.rememberPassword = true
    } else if (import.meta.env.DEV) {
      // 仅开发环境预填演示账号（生产构建绝不携带默认凭据）
      formData.username = 'admin'
      formData.password = '123456'
    }
    captchaGate.loadConfig()
    smsGate.loadConfig()
    loadSocialSources()
  })

  // 登录
  const handleSubmit = async () => {
    if (!formRef.value) return
    const valid = await formRef.value.validate().catch(() => false)
    if (!valid) return

    try {
      loginError.value = ''
      loading.value = true

      // 登录请求
      const { username, password, tenantId } = formData

      const resp = await captchaGate.run(async (captchaToken) =>
        fetchLogin({
          username,
          password: await encryptPassword(password),
          tenantId: tenantId || undefined,
          ...(captchaToken ? { captchaToken } : {})
        })
      )

      // 记住账号：勾选则持久化用户名，未勾选清除
      if (formData.rememberPassword) {
        localStorage.setItem(REMEMBERED_USERNAME_KEY, username)
      } else {
        localStorage.removeItem(REMEMBERED_USERNAME_KEY)
      }

      let token = resp.token
      let refreshToken = resp.refreshToken

      // 双因子登录：需二次验证码
      if (resp.twoFactorRequired) {
        const tf = await completeTwoFactor(resp)
        if (!tf) return
        token = tf.token
        refreshToken = tf.refreshToken
      }

      // 验证并存储 token，跳转
      applyToken(token, refreshToken)
    } catch (error) {
      // 用户关闭验证码弹层：静默
      if (isCaptchaCancelled(error)) return
      // 验证码配置未就绪（Enter 键绕过了禁用的按钮）：提示先完成验证，不回落
      if (isCaptchaNotReady(error)) {
        ElMessage.warning(t('pages.auth.captchaConfig.notReady'))
        return
      }
      if (error instanceof HttpError) {
        // 常驻显示后端错误文案并清空密码框：不让错误 toast 秒退、错密码留在框里被反复提交
        loginError.value = error.message
        formData.password = ''
        return
      }
      console.error('[Login] Unexpected error:', error)
      if (isGmEncryptError(error)) {
        ElMessage.error(t('pages.auth.login.gmEncryptFailed'))
      }
    } finally {
      loading.value = false
    }
  }

  // 登录成功提示
  const showLoginSuccessNotice = () => {
    setTimeout(() => {
      ElNotification({
        title: t('login.success.title'),
        type: 'success',
        duration: 2500,
        zIndex: 10000,
        message: `${t('login.success.message')}, ${systemName}!`
      })
    }, 1000)
  }
</script>

<style scoped>
  @import './style.css';
</style>

<style lang="scss" scoped>
  @use './auth-deep';

  :deep(.el-select__wrapper) {
    height: 40px !important;
    border-radius: 8px;
  }

  .login-submit-btn {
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
</style>
