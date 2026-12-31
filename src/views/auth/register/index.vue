<!-- 注册页面 -->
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
            <h3 class="title">{{ $t('register.title') }}</h3>
            <p class="sub-title">{{ $t('register.subTitle') }}</p>
            <ElForm
              class="mt-7.5"
              ref="formRef"
              :model="formData"
              :rules="rules"
              label-position="top"
              @keyup.enter="register"
            >
              <ElFormItem prop="username">
                <ElInput
                  class="custom-height"
                  v-model.trim="formData.username"
                  :placeholder="$t('register.placeholder.username')"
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
                  v-model.trim="formData.password"
                  :placeholder="$t('register.placeholder.password')"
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
              <AuthPasswordStrength v-if="formData.password" :policy="policy" />

              <ElFormItem prop="confirmPassword">
                <ElInput
                  class="custom-height"
                  v-model.trim="formData.confirmPassword"
                  :placeholder="$t('register.placeholder.confirmPassword')"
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

              <ElFormItem prop="phone">
                <ElInput
                  class="custom-height"
                  v-model.trim="formData.phone"
                  :placeholder="$t('pages.auth.register.phonePlaceholder')"
                  maxlength="11"
                  inputmode="tel"
                  autocomplete="tel"
                >
                  <template #prefix>
                    <ArtSvgIcon icon="ri:device-line" class="auth-input-icon" />
                  </template>
                </ElInput>
              </ElFormItem>

              <!-- 验证码配置拿不到：错误态（可重试），不回落 -->
              <CaptchaConfigError :gate="captchaGate" scene="register" />

              <ElFormItem prop="agreement">
                <div class="inline-flex flex-wrap items-center gap-1 text-[13px] leading-snug">
                  <ElCheckbox v-model="formData.agreement">
                    {{ $t('register.agreeText') }}
                  </ElCheckbox>
                  <RouterLink
                    class="font-medium text-theme hover:underline underline-offset-2"
                    to="/privacy-policy"
                    >{{ $t('register.privacyPolicy') }}</RouterLink
                  >
                </div>
              </ElFormItem>

              <div style="margin-top: 15px">
                <ElButton
                  data-gate-action="edit"
                  class="w-full custom-height"
                  type="primary"
                  @click="register"
                  :loading="loading"
                  :disabled="!captchaGate.ready.value"
                  v-ripple
                >
                  {{ $t('register.submitBtnText') }}
                </ElButton>
              </div>

              <div class="mt-5 text-[13px] text-g-500">
                <span :class="{ 'mr-1': locale !== LanguageEnum.ZH }">{{
                  $t('register.hasAccount')
                }}</span>
                <RouterLink
                  class="font-medium text-theme hover:underline underline-offset-2"
                  :to="{ name: 'Login' }"
                  >{{ $t('register.toLogin') }}</RouterLink
                >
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
      scene="register"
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
  import { LanguageEnum } from '@/enums/appEnum'
  import { ElMessage, type FormInstance, type FormRules } from 'element-plus'
  import { fetchRegister } from '@/api/auth'
  import { encryptPassword, isGmEncryptError } from '@/utils/gm'
  import CaptchaDialog from '@/components/core/captcha/CaptchaDialog.vue'
  import CaptchaConfigError from '@/components/core/captcha/CaptchaConfigError.vue'
  import {
    useCaptchaGate,
    isCaptchaCancelled,
    isCaptchaNotReady
  } from '@/hooks/core/useCaptchaGate'

  defineOptions({ name: 'Register' })

  interface RegisterForm {
    username: string
    password: string
    confirmPassword: string
    phone: string
    agreement: boolean
  }

  const USERNAME_MIN_LENGTH = 3
  const USERNAME_MAX_LENGTH = 20

  const { t, locale } = useI18n()
  const { capsLockOn, updateCapsLock, resetCapsLock } = useCapsLock()
  const { authLayout, authCopyright } = useAuthStage()
  const router = useRouter()
  const formRef = ref<FormInstance>()

  const loading = ref(false)

  // 监听语言切换，仅清除校验文案，保留用户输入与焦点
  watch(locale, () => {
    formRef.value?.clearValidate()
  })

  const formData = reactive<RegisterForm>({
    username: '',
    password: '',
    confirmPassword: '',
    phone: '',
    agreement: false
  })

  const policy = computed(() => passwordPolicy(formData.password, formData.confirmPassword))

  // 验证码闸门（防批量注册，与登录同机制）：行为验证码 / 关闭；config 拿不到时显示错误态（不回落）
  const captchaGate = useCaptchaGate('register')
  onMounted(() => captchaGate.loadConfig())

  /**
   * 验证密码
   * 当密码输入后，如果确认密码已填写，则触发确认密码的验证
   */
  const validatePassword = (_rule: unknown, value: string, callback: (error?: Error) => void) => {
    if (!value) {
      callback(new Error(t('register.rule.passwordRequired')))
      return
    }

    if (formData.confirmPassword) {
      void formRef.value?.validateField('confirmPassword').catch(() => {})
    }

    const { checks, kindCount } = policy.value
    if (!checks.length || kindCount < 3) return callback(new Error(t('c6DashAuth.auth.policy')))
    callback()
  }

  /**
   * 验证确认密码
   * 检查确认密码是否与密码一致
   */
  const validateConfirmPassword = (
    _rule: unknown,
    value: string,
    callback: (error?: Error) => void
  ) => {
    if (!value) {
      callback(new Error(t('register.rule.confirmPasswordRequired')))
      return
    }

    if (!policy.value.checks.matches) {
      callback(new Error(t('register.rule.passwordMismatch')))
      return
    }

    callback()
  }

  /**
   * 验证用户协议
   * 确保用户已勾选同意协议
   */
  const validateAgreement = (_rule: unknown, value: boolean, callback: (error?: Error) => void) => {
    if (!value) {
      callback(new Error(t('register.rule.agreementRequired')))
      return
    }
    callback()
  }

  const rules = computed<FormRules<RegisterForm>>(() => ({
    username: [
      { required: true, message: t('register.rule.usernameRequired'), trigger: 'blur' },
      {
        min: USERNAME_MIN_LENGTH,
        max: USERNAME_MAX_LENGTH,
        message: t('register.rule.usernameLength'),
        trigger: 'blur'
      }
    ],
    password: [{ required: true, validator: validatePassword, trigger: 'blur' }],
    confirmPassword: [{ required: true, validator: validateConfirmPassword, trigger: 'blur' }],
    phone: [
      { pattern: /^1\d{10}$/, message: t('pages.auth.register.phoneInvalid'), trigger: 'blur' }
    ],
    agreement: [{ validator: validateAgreement, trigger: 'change' }]
  }))

  /**
   * 注册用户
   * 验证表单后提交注册请求
   */
  const register = async () => {
    if (!formRef.value) return
    const valid = await formRef.value.validate().catch(() => false)
    if (!valid) return

    try {
      loading.value = true
      await captchaGate.run(async (captchaToken) =>
        fetchRegister({
          username: formData.username,
          password: await encryptPassword(formData.password),
          nickname: formData.username,
          phone: formData.phone || undefined,
          ...(captchaToken ? { captchaToken } : {})
        })
      )
      ElMessage.success(t('pages.auth.register.successMessage'))
      router.push({ name: 'Login' })
    } catch (error) {
      if (isCaptchaCancelled(error)) return
      if (isCaptchaNotReady(error)) {
        ElMessage.warning(t('pages.auth.captchaConfig.notReady'))
        return
      }
      console.error('注册失败:', error)
      if (isGmEncryptError(error)) {
        ElMessage.error(t('pages.auth.login.gmEncryptFailed'))
      }
    } finally {
      loading.value = false
    }
  }
</script>

<style scoped>
  @import '../login/style.css';
</style>

<style lang="scss" scoped>
  @use '../login/auth-deep';
</style>
