<!-- 个人中心：头像/昵称/密码维护 + 联系方式展示 + 第三方账号绑定 -->
<template>
  <div class="user-center-page art-full-height">
    <ElAlert
      v-if="needChangePassword"
      type="warning"
      :closable="false"
      show-icon
      class="uc-force-pwd-alert"
      :title="$t('pages.system.userCenter.forceChangeTitle')"
      :description="$t('pages.system.userCenter.forceChangeDesc')"
    />
    <div class="uc-row" :class="{ 'is-force-pwd': needChangePassword }">
      <div class="uc-col-info">
        <ElCard shadow="never" class="uc-info-card">
          <template #header>
            <span class="uc-card-title">{{ $t('pages.system.userCenter.infoTitle') }}</span>
          </template>
          <div class="uc-avatar-row">
            <div class="uc-profile-identity">
              <img
                v-if="info.avatar"
                :src="resolveAvatarUrl(info.avatar)"
                class="uc-avatar"
                :alt="$t('pages.system.userCenter.avatarAlt')"
              />
              <div v-else class="uc-avatar uc-avatar-fallback">
                {{ (info.nickName || info.userName || '?').slice(0, 1) }}
              </div>
              <div class="uc-profile-meta">
                <div class="uc-profile-name">{{ info.nickName || info.userName }}</div>
                <div class="uc-profile-account">@{{ info.userName }}</div>
              </div>
            </div>
            <ElTooltip
              :disabled="!needChangePassword"
              :content="$t('pages.system.userCenter.forceChangeTitle')"
              placement="top"
            >
              <!-- 强制改密：不挂 Upload，避免 disabled 仍可点开选文件 -->
              <span class="uc-inline-block uc-force-lock-wrap">
                <ElButton
                  data-gate-action="edit"
                  v-if="needChangePassword"
                  disabled
                  aria-disabled="true"
                  class="is-force-locked"
                  >{{ $t('pages.system.userCenter.changeAvatar') }}</ElButton
                >
                <ElUpload
                  v-else
                  :auto-upload="false"
                  :show-file-list="false"
                  accept=".png,.jpg,.jpeg,.gif,.webp,image/png,image/jpeg,image/gif,image/webp"
                  :on-change="handleAvatarChange"
                >
                  <ElButton data-gate-action="import" :loading="avatarUploading"
                    ><ArtSvgIcon icon="ri:upload-line" class="btn-icon" />{{
                      $t('pages.system.userCenter.changeAvatar')
                    }}</ElButton
                  >
                </ElUpload>
              </span>
            </ElTooltip>
          </div>
          <ElDescriptions :column="1" border :label-width="descLabelWidth" class="uc-descriptions">
            <ElDescriptionsItem :label="$t('pages.system.userCenter.labelUsername')">{{
              info.userName
            }}</ElDescriptionsItem>
            <ElDescriptionsItem :label="$t('pages.system.userCenter.labelNickname')">{{
              info.nickName
            }}</ElDescriptionsItem>
            <ElDescriptionsItem :label="$t('pages.system.userCenter.labelEmail')">
              <ArtSensitiveText v-if="info.email" :value="info.email" type="email" />
              <span v-else>{{ $t('pages.system.userCenter.unbound') }}</span>
            </ElDescriptionsItem>
            <ElDescriptionsItem :label="$t('pages.system.userCenter.labelPhone')">
              <ArtSensitiveText v-if="info.phone" :value="info.phone" type="phone" />
              <span v-else>{{ $t('pages.system.userCenter.unbound') }}</span>
            </ElDescriptionsItem>
            <ElDescriptionsItem :label="$t('pages.system.userCenter.labelRoles')">{{
              roleNames
            }}</ElDescriptionsItem>
          </ElDescriptions>
        </ElCard>
      </div>

      <div class="uc-col-forms">
        <ElCard shadow="never" class="uc-form-card uc-pwd-card" ref="pwdCardRef">
          <template #header>
            <span class="uc-card-title">{{ $t('pages.system.userCenter.editPasswordTitle') }}</span>
          </template>
          <ElForm
            ref="pwdRef"
            :model="pwdForm"
            :rules="pwdRules"
            :label-width="formLabelWidth"
            class="uc-form"
          >
            <ElFormItem :label="$t('pages.system.userCenter.oldPassword')" prop="oldPassword">
              <ElInput
                ref="oldPwdInputRef"
                v-model="pwdForm.oldPassword"
                type="password"
                autocomplete="current-password"
                show-password
                class="w-full"
              />
            </ElFormItem>
            <ElFormItem :label="$t('pages.system.userCenter.newPassword')" prop="newPassword">
              <ElInput
                v-model="pwdForm.newPassword"
                type="password"
                autocomplete="new-password"
                show-password
                class="w-full"
              />
            </ElFormItem>
            <ElFormItem
              :label="$t('pages.system.userCenter.confirmPassword')"
              prop="confirmPassword"
            >
              <ElInput
                v-model="pwdForm.confirmPassword"
                type="password"
                autocomplete="new-password"
                show-password
                class="w-full"
              />
            </ElFormItem>
            <ElFormItem class="uc-form-actions">
              <ElButton
                data-gate-action="edit"
                type="primary"
                :loading="pwdSaving"
                @click="savePassword"
                >{{ $t('pages.system.userCenter.save') }}</ElButton
              >
            </ElFormItem>
          </ElForm>
        </ElCard>

        <ElCard shadow="never" class="uc-form-card uc-nickname-card">
          <template #header>
            <span class="uc-card-title">{{ $t('pages.system.userCenter.editNicknameTitle') }}</span>
          </template>
          <ElForm
            ref="infoRef"
            :model="infoForm"
            :rules="infoRules"
            :label-width="formLabelWidth"
            :disabled="needChangePassword"
            class="uc-form"
          >
            <ElFormItem :label="$t('pages.system.userCenter.labelNickname')" prop="nickname">
              <ElInput
                v-model="infoForm.nickname"
                :placeholder="$t('pages.system.userCenter.nicknamePlaceholder')"
                class="w-full"
              />
            </ElFormItem>
            <ElFormItem class="uc-form-actions">
              <ElTooltip
                :disabled="!needChangePassword"
                :content="$t('pages.system.userCenter.forceChangeTitle')"
                placement="top"
              >
                <span class="uc-inline-block uc-force-lock-wrap">
                  <ElButton
                    data-gate-action="edit"
                    :type="needChangePassword ? 'default' : 'primary'"
                    :loading="infoSaving"
                    :disabled="needChangePassword"
                    :aria-disabled="needChangePassword ? 'true' : undefined"
                    class="uc-nickname-save"
                    :class="{ 'is-force-locked': needChangePassword }"
                    @click="saveInfo"
                    >{{ $t('pages.system.userCenter.save') }}</ElButton
                  >
                </span>
              </ElTooltip>
            </ElFormItem>
          </ElForm>
        </ElCard>

        <!-- 第三方账号：mock 来源仅 dev 且后端允许时可见（门控与登录页对齐，生产绝不出现） -->
        <ElCard shadow="never" class="uc-form-card" v-if="showMockBind && !needChangePassword">
          <template #header>
            <span class="uc-card-title">{{ $t('pages.system.userCenter.socialTitle') }}</span>
          </template>
          <div class="uc-social">
            <span class="uc-social-name">{{ $t('pages.system.userCenter.mockSocial') }}</span>
            <div class="uc-social-actions">
              <ElButton data-gate-action="edit" type="primary" @click="bindSocial('mock')">{{
                $t('pages.system.userCenter.bind')
              }}</ElButton>
              <ElButton data-gate-action="edit" @click="unbindSocial('mock')">{{
                $t('pages.system.userCenter.unbind')
              }}</ElButton>
            </div>
          </div>
        </ElCard>
      </div>
    </div>
  </div>
</template>

<script setup lang="ts">
  import { resolveAvatarUrl } from '@/utils/avatar'
  import ArtSensitiveText from '@/components/core/others/art-sensitive-text/index.vue'
  import { watch, nextTick, ref, reactive, computed, onMounted } from 'vue'
  import type { FormInstance, FormRules, UploadFile } from 'element-plus'
  import { useUserStore } from '@/store/modules/user'
  import { useSettingStore } from '@/store/modules/setting'
  import { fetchUpdateInfo, fetchUpdatePassword, uploadAvatarFile } from '@/api/system-manage'
  import { fetchSocialBindRender, fetchSocialUnbind, fetchSocialSources } from '@/api/auth'
  import { rememberSocialFlow } from '@/utils/security/socialFlow'
  import { fetchRoleCodeSelect } from '@/api/role'
  import { encryptPassword, isGmEncryptError } from '@/utils/gm'
  import { ElMessage } from 'element-plus'
  import { useI18n } from 'vue-i18n'

  defineOptions({ name: 'UserCenter' })

  const { t, locale } = useI18n()
  const formLabelWidth = computed(() => (locale.value === 'en' ? '148px' : '90px'))
  const descLabelWidth = computed(() => (locale.value === 'en' ? '96px' : '76px'))

  const userStore = useUserStore()
  const settingStore = useSettingStore()
  const needChangePassword = computed(() => !!userStore.getUserInfo?.needChangePassword)
  const info = computed<any>(() => userStore.getUserInfo || {})
  const pwdCardRef = ref<any>()
  const oldPwdInputRef = ref<any>()

  /** 强制改密：关掉顶栏新手引导；滚到改密卡并聚焦原密码 */
  const focusForceChangePassword = async (): Promise<void> => {
    if (!needChangePassword.value) return
    settingStore.hideSettingGuide()
    await nextTick()
    // 不 scrollIntoView：390 首屏须同时看见顶部横幅 + 改密表单
    const pageEl = document.querySelector('.user-center-page') as HTMLElement | null
    if (pageEl) pageEl.scrollTop = 0
    window.scrollTo(0, 0)
    await nextTick()
    const input = oldPwdInputRef.value
    // preventScroll：避免聚焦把横幅顶出视口
    const native = (input?.input || input?.$el?.querySelector?.('input')) as
      HTMLInputElement | undefined
    if (native?.focus) native.focus({ preventScroll: true })
    else if (input?.focus) input.focus()
  }

  // 角色码 → 角色名映射：/auth/info 只返回角色码（admin/user/R_SUPER…）；
  // 仅在具备管理员/角色管理身份时拉取 /system/role/code-select，杜绝普通新用户进入个人中心触发 403 红框报错
  const roleNameMap = ref<Record<string, string>>({})
  const ROLE_LIST_ROLES = ['R_SUPER', 'R_ADMIN', 'admin']
  onMounted(async () => {
    const roles: string[] = info.value.roles || []
    const canFetchRoles = roles.some((r) => ROLE_LIST_ROLES.includes(r))
    if (!needChangePassword.value && canFetchRoles) {
      try {
        const options = (await fetchRoleCodeSelect()) || []
        roleNameMap.value = Object.fromEntries(options.map((o: any) => [String(o.value), o.label]))
      } catch {
        roleNameMap.value = {}
      }
    }
    await focusForceChangePassword()
  })

  watch(needChangePassword, (v) => {
    if (v) void focusForceChangePassword()
  })
  // R_SUPER/R_ADMIN 是菜单门控伪角色（非 sys_role 真实角色），不展示；真实角色码翻译为中文名
  const PSEUDO_ROLES = ['R_SUPER', 'R_ADMIN']
  const roleNames = computed(() => {
    const roles: string[] = info.value.roles || []
    const builtinRoleLabel = (code: string) => {
      if (code === 'admin') return t('login.roles.admin')
      if (code === 'user') return t('login.roles.user')
      return code
    }
    const names = roles
      .filter((r) => !PSEUDO_ROLES.includes(r))
      .map((r) => roleNameMap.value[r] || builtinRoleLabel(r))
    return names.length ? names.join(', ') : roles.map(builtinRoleLabel).join(', ')
  })

  const infoRef = ref<FormInstance>()
  const infoForm = reactive({ nickname: info.value.nickName || '' })
  const infoSaving = ref(false)
  const infoRules = computed<FormRules>(() => ({
    nickname: [
      { required: true, message: t('pages.system.userCenter.nicknameRequired'), trigger: 'blur' }
    ]
  }))

  const saveInfo = async (): Promise<void> => {
    if (needChangePassword.value) return
    if (!infoRef.value || infoSaving.value) return
    await infoRef.value.validate(async (valid) => {
      if (!valid) return
      infoSaving.value = true
      try {
        await fetchUpdateInfo({ nickname: infoForm.nickname })
        userStore.setUserInfo({ ...(userStore.getUserInfo as any), nickName: infoForm.nickname })
        ElMessage.success(t('pages.system.userCenter.nicknameSaved'))
      } catch {
        /* http 拦截器已弹错 */
      } finally {
        infoSaving.value = false
      }
    })
  }

  // ===== 头像上传：/auth/avatar/upload（后端同时落 sys_user.avatar）=====
  const avatarUploading = ref(false)
  const AVATAR_MAX_SIZE = 2 * 1024 * 1024
  const AVATAR_MIME = ['image/png', 'image/jpeg', 'image/gif', 'image/webp']
  const AVATAR_EXT = ['png', 'jpg', 'jpeg', 'gif', 'webp']
  /** MIME 与扩展名须同时命中白名单 */
  const isAllowedAvatar = (file: File): boolean => {
    const ext = file.name.split('.').pop()?.toLowerCase() || ''
    return AVATAR_MIME.includes(file.type) && AVATAR_EXT.includes(ext)
  }

  const handleAvatarChange = async (uploadFile: UploadFile): Promise<void> => {
    if (needChangePassword.value) return
    const raw = uploadFile.raw
    if (!raw) return
    if (!isAllowedAvatar(raw)) {
      ElMessage.warning(t('pages.system.userCenter.avatarTypeInvalid'))
      return
    }
    if (raw.size > AVATAR_MAX_SIZE) {
      ElMessage.warning(t('pages.system.userCenter.avatarTooLarge'))
      return
    }
    try {
      avatarUploading.value = true
      const attach = await uploadAvatarFile(raw)
      if (!attach?.url) {
        ElMessage.error(t('pages.system.userCenter.avatarUploadFailed'))
        return
      }
      // 后端上传成功即已更新本人头像，前端仅同步本地状态
      userStore.setUserInfo({ ...(userStore.getUserInfo as any), avatar: attach.url })
      ElMessage.success(t('pages.system.userCenter.avatarUpdated'))
    } catch (error) {
      // 错误提示（后端 msg）已由 http 层 HttpError + showError 统一弹出，此处仅记录
      console.error('[UserCenter] upload avatar failed:', error)
    } finally {
      avatarUploading.value = false
    }
  }

  const pwdRef = ref<FormInstance>()
  const pwdForm = reactive({ oldPassword: '', newPassword: '', confirmPassword: '' })
  const pwdSaving = ref(false)
  const pwdRules = computed<FormRules>(() => ({
    oldPassword: [
      { required: true, message: t('pages.system.userCenter.oldPasswordRequired'), trigger: 'blur' }
    ],
    newPassword: [
      { required: true, message: t('pages.system.userCenter.passwordRule'), trigger: 'blur' },
      {
        validator: (_r: unknown, v: string, cb: (e?: Error) => void) => {
          const kinds =
            Number(/[a-z]/.test(v)) +
            Number(/[A-Z]/.test(v)) +
            Number(/\d/.test(v)) +
            Number(/[^a-zA-Z0-9]/.test(v))
          if (!v || v.length < 8 || kinds < 3)
            cb(new Error(t('pages.system.userCenter.passwordRule')))
          else cb()
        },
        trigger: 'blur'
      }
    ],
    confirmPassword: [
      {
        required: true,
        message: t('pages.system.userCenter.confirmPasswordRequired'),
        trigger: 'blur'
      },
      {
        validator: (_r: any, v: string, cb: any) => {
          if (!v) return cb()
          if (v === pwdForm.newPassword) return cb()
          cb(new Error(t('pages.system.userCenter.passwordMismatch')))
        },
        trigger: 'blur'
      }
    ]
  }))

  const savePassword = async (): Promise<void> => {
    if (!pwdRef.value || pwdSaving.value) return
    await pwdRef.value.validate(async (valid) => {
      if (!valid) return
      pwdSaving.value = true
      try {
        await fetchUpdatePassword({
          oldPassword: await encryptPassword(pwdForm.oldPassword),
          newPassword: await encryptPassword(pwdForm.newPassword)
        })
        ElMessage.success(t('pages.system.userCenter.passwordSaved'))
        pwdForm.oldPassword = ''
        pwdForm.newPassword = ''
        pwdForm.confirmPassword = ''
        // 清强制改密标记；后端改密即全端下线，前端同步清理并回登录页
        if (userStore.getUserInfo?.needChangePassword) {
          userStore.setUserInfo({
            ...userStore.getUserInfo,
            needChangePassword: false
          } as Api.Auth.UserInfo)
        }
        setTimeout(() => {
          userStore.logOut()
        }, 800)
      } catch (error) {
        if (isGmEncryptError(error)) {
          ElMessage.error(t('pages.auth.login.gmEncryptFailed'))
        }
      } finally {
        pwdSaving.value = false
      }
    })
  }

  // ===== 第三方账号：mock 绑定区门控与登录页对齐（仅 DEV 且显式开启 VITE_ENABLE_MOCK_SOCIAL=true 且后端允许） =====
  const showMockBind = ref(false)
  onMounted(async () => {
    if (
      !import.meta.env.DEV ||
      import.meta.env.VITE_ENABLE_MOCK_SOCIAL !== 'true' ||
      needChangePassword.value
    ) {
      return
    }
    try {
      const data = await fetchSocialSources()
      showMockBind.value = !!data.mockEnabled
    } catch {
      showMockBind.value = false
    }
  })

  // 绑定第三方账号：取绑定专用的授权地址，记下本标签页发起的这次绑定再跳转（回调页只认这条记录）
  const bindSocial = async (source: string) => {
    try {
      const { authorizeUrl } = await fetchSocialBindRender(source)
      rememberSocialFlow('bind', source, authorizeUrl)
      window.location.href = authorizeUrl
    } catch (e: any) {
      ElMessage.error(e?.message || t('pages.system.userCenter.bindFailed'))
    }
  }

  const unbindSocial = async (source: string) => {
    try {
      await fetchSocialUnbind(source)
      ElMessage.success(t('pages.system.userCenter.unbindSuccess'))
    } catch {
      /* http 拦截器已弹错 */
    }
  }
</script>

<style scoped>
  /* 个人信息 + 三张表单卡为自由增长内容：art-full-height 定高下页面须自备纵向滚动，
     采用 CSS Grid 替代 ElRow 负外边距 gutter，彻底消除 8px 横向溢出 */
  .user-center-page {
    overflow: hidden auto;
  }

  .uc-row {
    display: grid;
    flex-shrink: 0;
    grid-template-columns: minmax(0, 10fr) minmax(0, 14fr);
    gap: 16px;
    align-items: start;
  }

  .uc-col-info,
  .uc-col-forms {
    min-width: 0;
  }

  .uc-card-title {
    font-size: 14px;
    font-weight: 600;
    color: var(--art-gray-900);
  }

  .uc-form-card {
    margin-bottom: 16px;
  }

  .uc-form-card:last-child {
    margin-bottom: 0;
  }

  .uc-form {
    max-width: 460px;
  }

  .uc-form-actions {
    margin-bottom: 0;
  }

  .uc-avatar-row {
    display: flex;
    flex-wrap: wrap;
    gap: 12px;
    align-items: center;
    justify-content: space-between;
    margin-bottom: 16px;
  }

  .uc-profile-identity {
    display: flex;
    gap: 12px;
    align-items: center;
    min-width: 0;
  }

  .uc-profile-meta {
    min-width: 0;
  }

  .uc-profile-name {
    overflow: hidden;
    text-overflow: ellipsis;
    font-size: 15px;
    font-weight: 600;
    line-height: 1.35;
    color: var(--art-gray-900);
    white-space: nowrap;
  }

  .uc-profile-account {
    margin-top: 2px;
    font-family: var(--art-font-mono);
    font-size: 12.5px;
    color: var(--el-text-color-secondary);
  }

  .uc-avatar {
    flex-shrink: 0;
    width: 56px;
    height: 56px;
    object-fit: cover;
    border: 1px solid var(--default-border);
    border-radius: 50%;
  }

  .uc-avatar-fallback {
    display: flex;
    align-items: center;
    justify-content: center;
    font-size: 22px;
    font-weight: 600;
    color: var(--el-color-white);
    user-select: none;
    background: var(--theme-color);
  }

  .uc-force-pwd-alert {
    /* 页面是定高的纵向 flex 容器：不写的话内容超高时提示条会被压扁，文字被裁掉 */
    flex-shrink: 0;
    margin-bottom: 16px;
  }

  .uc-force-pwd-alert :deep(.el-alert__title),
  .uc-force-pwd-alert :deep(.el-alert__description) {
    color: var(--el-color-warning);
  }

  .uc-inline-block {
    display: inline-block;
  }

  /* 强制改密：禁用态必须一眼灰、不可点（含 primary） */
  .uc-force-lock-wrap :deep(.el-button.is-disabled),
  .uc-force-lock-wrap :deep(.el-button.is-force-locked),
  .is-force-locked.el-button.is-disabled {
    color: var(--el-disabled-text-color, var(--el-text-color-placeholder)) !important;
    pointer-events: none;
    cursor: not-allowed !important;
    background-color: var(--el-disabled-bg-color, var(--art-surface-subtle)) !important;
    border-color: var(--el-disabled-border-color, var(--default-border)) !important;
    box-shadow: none !important;
    opacity: 1;
  }

  .uc-social {
    display: flex;
    flex-wrap: wrap;
    gap: 12px;
    align-items: center;
    justify-content: space-between;
  }

  .uc-social-name {
    font-size: 13px;
    color: var(--el-text-color-regular);
  }

  .uc-social-actions {
    display: inline-flex;
    gap: 8px;
    align-items: center;
  }

  .uc-social-actions :deep(.el-button + .el-button) {
    margin-left: 0;
  }

  .uc-force-lock-wrap {
    cursor: not-allowed;
  }

  @media (width <= 991px) {
    .uc-row {
      grid-template-columns: minmax(0, 1fr);
    }
  }

  /* 强制改密 + ≤767：改密卡排到个人信息上面（display:contents 拆开 forms 列） */
  @media (width <= 767px) {
    .uc-row.is-force-pwd {
      display: flex;
      flex-direction: column;
    }

    .uc-row.is-force-pwd .uc-col-forms {
      display: contents;
    }

    .uc-row.is-force-pwd .uc-pwd-card {
      order: 1;
    }

    .uc-row.is-force-pwd .uc-col-info {
      order: 2;
    }

    .uc-row.is-force-pwd .uc-nickname-card {
      order: 3;
    }
  }
</style>
