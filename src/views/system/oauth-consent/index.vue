<!-- OAuth2 授权同意页：展示客户端与请求范围，用户批准后换取一次性 code 并回跳 redirect_uri（标准授权码流） -->
<template>
  <div class="oauth-consent">
    <ArtAmbientBackdrop />
    <div class="consent-brand">
      <AuthBrandLogo />
    </div>
    <AuthTopBar />

    <ElCard class="consent-card" shadow="never">
      <template #header>
        <span class="consent-title">{{ $t('pages.system.oauthConsent.title') }}</span>
      </template>
      <div v-if="loading" class="consent-loading">{{
        $t('pages.system.oauthConsent.loading')
      }}</div>
      <template v-else-if="info">
        <p class="consent-line">
          {{ $t('pages.system.oauthConsent.appPrefix') }}
          <b>{{ info.clientName || info.clientId }}</b>
          {{ $t('pages.system.oauthConsent.requestSuffix') }}
        </p>
        <ul class="consent-scopes">
          <li v-for="s in info.scopes" :key="s">
            <ElTag size="small">{{ s }}</ElTag>
          </li>
          <li v-if="!info.scopes || info.scopes.length === 0" class="consent-empty">{{
            $t('pages.system.oauthConsent.noScopes')
          }}</li>
        </ul>
        <div v-if="issuedCode" class="consent-code">
          {{ $t('pages.system.oauthConsent.codeLabel') }}<code>{{ issuedCode }}</code>
        </div>
        <div class="consent-actions">
          <ElButton data-gate-action="edit" @click="deny">{{
            $t('pages.system.oauthConsent.deny')
          }}</ElButton>
          <ElButton data-gate-action="edit" type="primary" :loading="submitting" @click="approve">{{
            $t('pages.system.oauthConsent.approve')
          }}</ElButton>
        </div>
      </template>
      <div v-else class="consent-error">
        <ElAlert
          type="warning"
          :closable="false"
          show-icon
          :title="errorMsg || $t('pages.system.oauthConsent.paramError')"
        />
        <div class="consent-error-actions">
          <ElButton data-gate-action="edit" type="primary" @click="goBack">
            {{
              userStore.isLogin
                ? $t('pages.auth.oauthConsent.backToHome')
                : $t('pages.auth.oauthConsent.backToLogin')
            }}
          </ElButton>
        </div>
      </div>
    </ElCard>
  </div>
</template>

<script setup lang="ts">
  import { onMounted, ref } from 'vue'
  import { useI18n } from 'vue-i18n'
  import { useRoute, useRouter } from 'vue-router'
  import { ElMessage } from 'element-plus'
  import AuthBrandLogo from '@/components/core/views/login/AuthBrandLogo.vue'
  import AuthTopBar from '@/components/core/views/login/AuthTopBar.vue'
  import ArtAmbientBackdrop from '@/components/core/others/art-ambient-backdrop/index.vue'
  import { fetchOauthAuthorizeInfo, fetchOauthAuthorizeConfirm } from '@/api/oauth'
  import { useUserStore } from '@/store/modules/user'

  defineOptions({ name: 'OauthConsent' })

  const { t } = useI18n()

  const route = useRoute()
  const router = useRouter()
  const userStore = useUserStore()

  const loading = ref(true)
  const submitting = ref(false)
  const info = ref<{
    clientId: string
    clientName: string
    scopes: string[]
    redirectUri?: string
  } | null>(null)
  const errorMsg = ref('')
  const issuedCode = ref('')

  const q = () => ({
    clientId: route.query.client_id as string,
    scope: route.query.scope as string,
    redirectUri: route.query.redirect_uri as string,
    state: route.query.state as string,
    codeChallenge: route.query.code_challenge as string,
    codeChallengeMethod: route.query.code_challenge_method as string
  })

  onMounted(async () => {
    if (!userStore.isLogin) {
      // 未登录：跳登录并带回跳
      router.push({ path: '/auth/login', query: { redirect: route.fullPath } })
      return
    }
    const { clientId, scope } = q()
    if (!clientId) {
      errorMsg.value = t('pages.auth.oauthConsent.missingClient')
      loading.value = false
      return
    }
    try {
      info.value = await fetchOauthAuthorizeInfo({ client_id: clientId, scope })
    } catch (e: unknown) {
      errorMsg.value =
        (e instanceof Error && e.message) || t('pages.system.oauthConsent.invalidClient')
    } finally {
      loading.value = false
    }
  })

  /** 跳转协议白名单：仅 http(s)（防 javascript: 伪协议经 location.href 在本源执行脚本） */
  const safeRedirect = (uri: string): string | null => (/^https?:\/\//i.test(uri) ? uri : null)

  /** 确认授权时使用客户端登记范围（与 info 展示一致），避免 URL scope 与客户端不匹配导致 invalid_scope */
  const confirmScope = () => {
    const fromInfo = info.value?.scopes?.filter(Boolean) ?? []
    if (fromInfo.length > 0) return fromInfo.join(' ')
    return q().scope || ''
  }

  const approve = async () => {
    submitting.value = true
    try {
      const p = q()
      const resp = await fetchOauthAuthorizeConfirm({ ...p, scope: confirmScope() })
      const redirect = safeRedirect(p.redirectUri || '')
      if (redirect) {
        const sep = redirect.includes('?') ? '&' : '?'
        const statePart = p.state ? `&state=${encodeURIComponent(p.state)}` : ''
        window.location.href = `${redirect}${sep}code=${encodeURIComponent(resp.code)}${statePart}`
      } else {
        issuedCode.value = resp.code
        ElMessage.success(t('pages.system.oauthConsent.msgSuccess'))
      }
    } catch (e: unknown) {
      ElMessage.error((e instanceof Error && e.message) || t('pages.system.oauthConsent.msgFailed'))
    } finally {
      submitting.value = false
    }
  }

  const deny = () => {
    const { redirectUri, state } = q()
    const safe = safeRedirect(redirectUri || '')
    const registered = info.value?.redirectUri ? safeRedirect(info.value.redirectUri) : null
    if (safe && registered && safe === registered) {
      const sep = safe.includes('?') ? '&' : '?'
      const statePart = state ? `&state=${encodeURIComponent(state)}` : ''
      window.location.href = `${safe}${sep}error=access_denied${statePart}`
    } else {
      router.push('/')
    }
  }

  const goBack = () => {
    router.push(userStore.isLogin ? '/' : '/auth/login')
  }
</script>

<style scoped>
  .oauth-consent {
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

  .consent-brand {
    position: absolute;
    top: 20px;
    left: 24px;
    z-index: 10;
  }

  .consent-card {
    position: relative;
    z-index: 2;
    width: min(440px, 100%);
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

  .dark .consent-card {
    background-color: rgb(17 22 34 / 88%);
    border-color: rgb(255 255 255 / 9%);
    box-shadow:
      0 24px 56px -20px rgb(0 0 0 / 64%),
      inset 0 1px 0 rgb(255 255 255 / 8%);
  }

  .consent-title {
    font-weight: 600;
  }

  .consent-scopes {
    display: flex;
    flex-wrap: wrap;
    gap: 8px;
    padding: 0;
    margin: 12px 0;
    list-style: none;
  }

  .consent-empty {
    color: var(--el-text-color-secondary);
  }

  .consent-code {
    padding: 8px;
    margin: 8px 0;
    word-break: break-all;
    background: var(--el-fill-color-light);
    border-radius: 4px;
  }

  .consent-actions {
    display: flex;
    gap: 12px;
    justify-content: flex-end;
    margin-top: 20px;
  }

  .consent-error-actions {
    display: flex;
    justify-content: flex-end;
    margin-top: 16px;
  }

  /* stylelint-disable-next-line media-feature-range-notation */
  @media (max-width: 1180px) {
    .consent-brand {
      display: none;
    }
  }
</style>
