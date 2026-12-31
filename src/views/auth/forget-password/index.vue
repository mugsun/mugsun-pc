<!-- 忘记密码：邮箱验证码重置（账号 → 发码 → 验证码+新密码 → 重置成功回登录） -->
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
            <h3 class="title">{{ $t('forgetPassword.title') }}</h3>
            <p class="sub-title">{{ $t('pages.auth.forgetPassword.subTitle') }}</p>

            <ElForm
              class="mt-7.5"
              ref="formRef"
              :model="formData"
              :rules="rules"
              label-position="top"
              @keyup.enter="submit"
            >
              <ElFormItem prop="username">
                <ElInput
                  class="custom-height"
                  v-model.trim="formData.username"
                  :placeholder="$t('login.placeholder.username')"
                  autocomplete="username"
                >
                  <template #prefix>
                    <ArtSvgIcon icon="ri:user-3-line" class="auth-input-icon" />
                  </template>
                </ElInput>
              </ElFormItem>

              <ElFormItem prop="tenantId">
                <ElInput
                  class="custom-height"
                  v-model.trim="formData.tenantId"
                  :placeholder="$t('pages.auth.tenantPlaceholder')"
                  maxlength="12"
                >
                  <template #prefix>
                    <ArtSvgIcon icon="ri:building-line" class="auth-input-icon" />
                  </template>
                </ElInput>
              </ElFormItem>

              <!-- 发码前的验证码配置拿不到：错误态（可重试），不回落 -->
              <CaptchaConfigError :gate="captchaGate" scene="forget" />

              <!-- 邮箱验证码：发码按钮带 60s 倒计时 -->
              <ElFormItem prop="code">
                <div class="flex w-full min-w-0 gap-2">
                  <ElInput
                    class="custom-height min-w-0 flex-1"
                    v-model.trim="formData.code"
                    :placeholder="$t('pages.auth.forgetPassword.emailCodePlaceholder')"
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
                    class="custom-height mail-code-btn"
                    :disabled="countdown > 0 || !captchaGate.ready.value"
                    :loading="sending"
                    @click="sendCode"
                  >
                    {{ countdown > 0 ? countdown + 's' : $t('pages.auth.sendCode') }}
                  </ElButton>
                </div>
              </ElFormItem>

              <ElFormItem prop="newPassword">
                <ElInput
                  class="custom-height"
                  v-model.trim="formData.newPassword"
                  :placeholder="$t('pages.auth.forgetPassword.newPasswordPlaceholder')"
                  type="password"
                  autocomplete="new-password"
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
              <AuthPasswordStrength v-if="formData.newPassword" :policy="policy" />

              <ElFormItem prop="confirmPassword">
                <ElInput
                  class="custom-height"
                  v-model.trim="formData.confirmPassword"
                  :placeholder="$t('pages.auth.forgetPassword.confirmPasswordPlaceholder')"
                  type="password"
                  autocomplete="new-password"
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

              <div style="margin-top: 15px">
                <ElButton
                  data-gate-action="edit"
                  class="w-full custom-height"
                  type="primary"
                  @click="submit"
                  :loading="loading"
                  v-ripple
                >
                  {{ $t('forgetPassword.submitBtnText') }}
                </ElButton>
              </div>

              <div style="margin-top: 15px">
                <ElButton
                  data-gate-action="edit"
                  class="w-full custom-height"
                  plain
                  @click="toLogin"
                >
                  {{ $t('forgetPassword.backBtnText') }}
                </ElButton>
              </div>
            </ElForm>
          </div>
        </div>

        <p v-if="authLayout === 'center' && authCopyright" class="auth-center-copyright">
          {{ authCopyright }}
        </p>
      </div>
    </div>
    <CaptchaDialog
      v-model:visible="captchaGate.visible.value"
      scene="forget"
      :client-id="captchaGate.clientId"
      :tenant-id="captchaGate.tenantId.value"
      @success="captchaGate.onSuccess"
      @skip="captchaGate.onSkip"
      @close="captchaGate.onClose"
    />
  </div>
</template>

<script setup lang="ts">
  import { useCapsLock } from '../composables/useCapsLock'
  import { passwordPolicy } from '@/views/system/user-center/passwordPolicy'
  import AuthPasswordStrength from '../components/AuthPasswordStrength.vue'
  import { useI18n } from 'vue-i18n'
  import AuthBrandLogo from '@/components/core/views/login/AuthBrandLogo.vue'
  import { useAuthStage } from '@/hooks/core/useAuthStage'
  import { ElMessage, type FormInstance, type FormRules } from 'element-plus'
  import { fetchForgetCode, fetchForgetReset } from '@/api/auth'
  import { encryptPassword, isGmEncryptError } from '@/utils/gm'
  import CaptchaDialog from '@/components/core/captcha/CaptchaDialog.vue'
  import CaptchaConfigError from '@/components/core/captcha/CaptchaConfigError.vue'
  import {
    useCaptchaGate,
    isCaptchaCancelled,
    isCaptchaNotReady
  } from '@/hooks/core/useCaptchaGate'

  defineOptions({ name: 'ForgetPassword' })

  interface ForgetForm {
    username: string
    tenantId: string
    code: string
    newPassword: string
    confirmPassword: string
  }

  const { t, locale } = useI18n()
  const { capsLockOn, updateCapsLock, resetCapsLock } = useCapsLock()
  const { authLayout, authCopyright } = useAuthStage()
  const router = useRouter()
  const formRef = ref<FormInstance>()

  // 监听语言切换，仅清除校验文案，保留用户输入与焦点
  watch(locale, () => {
    formRef.value?.clearValidate()
  })

  const loading = ref(false)
  const sending = ref(false)

  const formData = reactive<ForgetForm>({
    username: '',
    tenantId: '',
    code: '',
    newPassword: '',
    confirmPassword: ''
  })

  const policy = computed(() => passwordPolicy(formData.newPassword, formData.confirmPassword))

  // 验证码闸门（发码防爆破，与登录/注册同机制）：行为验证码 / 关闭；config 拿不到时显示错误态（不回落）
  const captchaGate = useCaptchaGate('forget', { tenantId: () => formData.tenantId })
  onMounted(() => captchaGate.loadConfig())

  // 发码倒计时（同短信登录 60s 节流）
  const countdown = ref(0)
  let timer: ReturnType<typeof setInterval> | null = null
  const startCountdown = () => {
    if (timer) clearInterval(timer)
    countdown.value = 60
    timer = setInterval(() => {
      countdown.value--
      if (countdown.value <= 0 && timer) {
        clearInterval(timer)
        timer = null
      }
    }, 1000)
  }
  onUnmounted(() => {
    if (timer) clearInterval(timer)
  })

  // 发送邮箱验证码：账号 + 行为验证码前置校验；账号不存在后端同样返回成功（防枚举）
  const sendCode = async () => {
    if (!formData.username) {
      ElMessage.warning(t('pages.auth.forgetPassword.enterUsernameFirst'))
      return
    }
    try {
      sending.value = true
      await captchaGate.run((captchaToken) =>
        fetchForgetCode({
          username: formData.username,
          tenantId: formData.tenantId || undefined,
          ...(captchaToken ? { captchaToken } : {})
        })
      )
      startCountdown()
      // v0.4：forget-code 永远成功，给中性提示（不暴露账号是否存在）
      ElMessage.info(t('pages.auth.forgetPassword.codeSent'))
    } catch (error) {
      if (isCaptchaCancelled(error)) return
      if (isCaptchaNotReady(error)) {
        ElMessage.warning(t('pages.auth.captchaConfig.notReady'))
        return
      }
      console.error('[ForgetPassword] send code failed:', error)
    } finally {
      sending.value = false
    }
  }

  const validateConfirmPassword = (
    _rule: unknown,
    value: string,
    callback: (error?: Error) => void
  ) => {
    if (!value) {
      callback(new Error(t('pages.auth.forgetPassword.confirmPasswordPlaceholder')))
      return
    }
    if (!policy.value.checks.matches) {
      callback(new Error(t('pages.auth.forgetPassword.passwordMismatch')))
      return
    }
    callback()
  }

  const rules = computed<FormRules<ForgetForm>>(() => ({
    username: [{ required: true, message: t('login.placeholder.username'), trigger: 'blur' }],
    code: [
      {
        required: true,
        message: t('pages.auth.forgetPassword.emailCodePlaceholder'),
        trigger: 'blur'
      }
    ],
    newPassword: [
      {
        required: true,
        message: t('pages.auth.forgetPassword.newPasswordPlaceholder'),
        trigger: 'blur'
      },
      {
        validator: (_r: unknown, v: string, cb: (e?: Error) => void) => {
          if (formData.confirmPassword) {
            void formRef.value?.validateField('confirmPassword').catch(() => {})
          }
          const { checks, kindCount } = policy.value
          if (v && (!checks.length || kindCount < 3))
            return cb(new Error(t('c6DashAuth.auth.policy')))
          cb()
        },
        trigger: 'blur'
      }
    ],
    confirmPassword: [{ required: true, validator: validateConfirmPassword, trigger: 'blur' }]
  }))

  // 提交重置：新密码 SM2 传输；成功后回登录页用新密码登录
  const submit = async () => {
    if (!formRef.value) return
    const valid = await formRef.value.validate().catch(() => false)
    if (!valid) return

    try {
      loading.value = true
      await fetchForgetReset({
        username: formData.username,
        tenantId: formData.tenantId || undefined,
        code: formData.code,
        newPassword: await encryptPassword(formData.newPassword)
      })
      ElMessage.success(t('pages.auth.forgetPassword.resetSuccess'))
      router.push({ name: 'Login' })
    } catch (error) {
      console.error('[ForgetPassword] reset failed:', error)
      if (isGmEncryptError(error)) {
        ElMessage.error(t('pages.auth.login.gmEncryptFailed'))
      }
    } finally {
      loading.value = false
    }
  }

  const toLogin = () => {
    router.push({ name: 'Login' })
  }
</script>

<style scoped>
  @import '../login/style.css';

  .mail-code-btn {
    flex-shrink: 0;
    width: 125px;
  }
</style>

<style lang="scss" scoped>
  @use '../login/auth-deep';
</style>
