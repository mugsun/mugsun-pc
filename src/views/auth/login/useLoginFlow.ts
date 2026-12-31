import { computed, reactive, ref, onUnmounted } from 'vue'
import { useI18n } from 'vue-i18n'
import { ElMessage, ElMessageBox, type FormInstance, type FormRules } from 'element-plus'
import { HttpError } from '@/utils/http/error'
import {
  fetchLogin,
  fetchTwoFactor,
  fetchSmsCode,
  fetchSmsLogin,
  fetchSocialRender,
  fetchSocialSources
} from '@/api/auth'
import { encryptPassword, isGmEncryptError } from '@/utils/gm'
import { rememberSocialFlow } from '@/utils/security/socialFlow'
import { useCaptchaGate, isCaptchaCancelled, isCaptchaNotReady } from '@/hooks/core/useCaptchaGate'
import { sessionEpoch } from '@/utils/sessionEpoch'
import { classifyCaptchaError } from '@/utils/captcha'

interface LoginForm {
  username: string
  password: string
  tenantId: string
  rememberPassword: boolean
}

export function useLoginFlow(
  formData: LoginForm,
  applyToken: (token?: string, refreshToken?: string) => void,
  rememberedUsernameKey: string
) {
  const { t } = useI18n()
  const formRef = ref<FormInstance>()
  const smsFormRef = ref<FormInstance>()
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

  // 发起第三方登录：取授权地址并跳转（回调页处理 code+state）
  const handleSocialLogin = async (source: string) => {
    try {
      const { authorizeUrl } = await fetchSocialRender(source)
      rememberSocialFlow('login', source, authorizeUrl)
      window.location.href = authorizeUrl
    } catch (e) {
      ElMessage.error(
        e instanceof Error && e.message ? e.message : t('pages.auth.login.socialLoginFailed')
      )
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
      startSmsCountdown(60)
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
    const epoch = sessionEpoch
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
    if (epoch !== sessionEpoch) return null
    const result = await fetchTwoFactor({ twoFactorToken: resp.twoFactorToken as string, code })
    return epoch === sessionEpoch ? result : null
  }

  // 短信登录提交
  const handleSmsSubmit = async () => {
    if (!smsFormRef.value || loading.value) return
    loading.value = true

    try {
      loginError.value = ''
      const valid = await smsFormRef.value.validate().catch(() => false)
      if (!valid) return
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
      if (error instanceof HttpError) {
        loginError.value = error.message
        return
      }
      console.error('[Login] sms login error:', error)
      if (isGmEncryptError(error)) {
        ElMessage.error(t('pages.auth.login.gmEncryptFailed'))
      }
    } finally {
      loading.value = false
    }
  }

  onUnmounted(() => {
    if (smsTimer) clearInterval(smsTimer)
  })

  // 登录
  const handleSubmit = async () => {
    if (!formRef.value || loading.value) return
    loading.value = true

    try {
      loginError.value = ''
      const valid = await formRef.value.validate().catch(() => false)
      if (!valid) return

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
        localStorage.setItem(rememberedUsernameKey, username)
      } else {
        localStorage.removeItem(rememberedUsernameKey)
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

  return {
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
  }
}
