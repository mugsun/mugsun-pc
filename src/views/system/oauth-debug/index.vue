<!-- 开放平台接口调试：换取令牌 → 调用开放接口，直观演示 scope 放行/拒绝 -->
<template>
  <div class="oauth-debug-page art-full-height">
    <ElCard class="art-table-card">
      <!-- 卡片体为定高裁剪（全局 overflow:hidden），长响应内容须自备内部滚动，防矮视口裁切 -->
      <div class="oauth-debug-scroll">
        <ElAlert
          type="info"
          :closable="false"
          :title="$t('pages.system.oauthDebug.alertTip')"
          style="margin-bottom: 16px"
        />

        <ElForm :model="form" label-width="auto" autocomplete="off" class="oauth-debug-form">
          <ElDivider content-position="left">{{ $t('pages.system.oauthDebug.step1') }}</ElDivider>
          <ElRow :gutter="16">
            <ElCol :span="24">
              <ElFormItem :label="$t('pages.system.oauthDebug.grantType')">
                <ElRadioGroup v-model="form.grantType">
                  <ElRadio value="client_credentials">{{
                    $t('pages.system.oauthDebug.grantClientCredentials')
                  }}</ElRadio>
                  <ElRadio value="authorization_code">{{
                    $t('pages.system.oauthDebug.grantAuthorizationCode')
                  }}</ElRadio>
                </ElRadioGroup>
              </ElFormItem>
            </ElCol>
            <ElCol :xs="24" :md="12">
              <ElFormItem label="ClientId">
                <ElInput v-model="form.clientId" placeholder="mc_xxxx" />
              </ElFormItem>
            </ElCol>
            <ElCol :xs="24" :md="12">
              <ElFormItem label="ClientSecret">
                <ElInput
                  v-model="form.clientSecret"
                  type="password"
                  show-password
                  autocomplete="new-password"
                  :placeholder="$t('pages.system.oauthDebug.secretPlaceholder')"
                />
              </ElFormItem>
            </ElCol>
            <ElCol :xs="24" :md="12">
              <ElFormItem label="scope">
                <ElInput
                  v-model="form.scope"
                  :placeholder="$t('pages.system.oauthDebug.scopePlaceholder')"
                />
              </ElFormItem>
            </ElCol>
            <ElCol v-if="form.grantType === 'authorization_code'" :span="24">
              <ElFormItem label="PKCE">
                <div class="pkce-block">
                  <div class="pkce-tools">
                    <ElButton
                      data-gate-action="query"
                      :loading="generating"
                      :disabled="authorizing || tokenLoading"
                      @click="preparePkce"
                    >
                      <ArtSvgIcon icon="ri:key-2-line" class="btn-icon" />
                      {{ t('c6LogsSec.pkce.generate') }}
                    </ElButton>
                    <span>{{ t('c6LogsSec.pkce.hint') }}</span>
                  </div>
                  <ElAlert v-if="pkceError" type="error" :title="pkceError" :closable="false" />
                  <template v-if="pkce">
                    <label for="pkce-verifier">{{ t('c6LogsSec.pkce.verifier') }}</label>
                    <ElInput id="pkce-verifier" :model-value="pkce.verifier" readonly>
                      <template #append>
                        <ElButton
                          data-gate-action="query"
                          :aria-label="t('common.copy') + ' code_verifier'"
                          @click="copyOutput(pkce.verifier)"
                        >
                          <ArtSvgIcon icon="ri:file-copy-line" />
                        </ElButton>
                      </template>
                    </ElInput>
                    <label for="pkce-challenge">{{ t('c6LogsSec.pkce.challenge') }}</label>
                    <ElInput id="pkce-challenge" :model-value="pkce.challenge" readonly>
                      <template #append>
                        <ElButton
                          data-gate-action="query"
                          :aria-label="t('common.copy') + ' code_challenge'"
                          @click="copyOutput(pkce.challenge)"
                        >
                          <ArtSvgIcon icon="ri:file-copy-line" />
                        </ElButton>
                      </template>
                    </ElInput>
                  </template>
                </div>
              </ElFormItem>
            </ElCol>
            <ElCol v-if="form.grantType === 'authorization_code'" :span="24">
              <ElFormItem :label="$t('pages.system.oauthDebug.codeLabel')">
                <ElInput
                  v-model="form.code"
                  :placeholder="$t('pages.system.oauthDebug.codePlaceholder')"
                >
                  <template #append>
                    <ElButton
                      data-gate-action="edit"
                      @click="doAuthorize"
                      :loading="authorizing"
                      :disabled="generating || tokenLoading"
                      ><ArtSvgIcon icon="ri:external-link-line" class="btn-icon" />{{
                        $t('pages.system.oauthDebug.browserAuth')
                      }}</ElButton
                    >
                  </template>
                </ElInput>
              </ElFormItem>
            </ElCol>
            <ElCol :span="24">
              <ElFormItem>
                <ElButton
                  data-gate-action="edit"
                  type="primary"
                  @click="doToken"
                  :loading="tokenLoading"
                  :disabled="authorizing || generating"
                  ><ArtSvgIcon icon="ri:key-2-line" class="btn-icon" />{{
                    $t('pages.system.oauthDebug.getToken')
                  }}</ElButton
                >
                <span v-if="token" class="oauth-token-tip">{{
                  $t('pages.system.oauthDebug.tokenTip')
                }}</span>
              </ElFormItem>
            </ElCol>
            <ElCol v-if="tokenResult" :span="24">
              <ElFormItem :label="$t('pages.system.oauthDebug.tokenResult')">
                <div class="oauth-code-block">
                  <pre class="art-code-pre oauth-out has-copy">{{ tokenResult }}</pre>
                  <ElButton
                    data-gate-action="query"
                    link
                    type="primary"
                    size="small"
                    class="oauth-copy-btn"
                    @click="copyOutput(tokenResult)"
                    ><ArtSvgIcon icon="ri:file-copy-line" class="btn-icon" />{{
                      $t('common.copy')
                    }}</ElButton
                  >
                </div>
              </ElFormItem>
            </ElCol>
          </ElRow>

          <ElDivider content-position="left">{{ $t('pages.system.oauthDebug.step2') }}</ElDivider>
          <ElRow :gutter="16">
            <ElCol :xs="24" :md="16">
              <ElFormItem :label="$t('pages.system.oauthDebug.apiLabel')">
                <ElSelect v-model="apiPath" style="width: 100%">
                  <ElOption :label="$t('pages.system.oauthDebug.apiPing')" value="GET /open/ping" />
                  <ElOption
                    :label="$t('pages.system.oauthDebug.apiUserList')"
                    value="GET /open/user/list"
                  />
                  <ElOption
                    :label="$t('pages.system.oauthDebug.apiUserCount')"
                    value="GET /open/user/count"
                  />
                  <ElOption
                    :label="$t('pages.system.oauthDebug.apiEcho')"
                    value="POST /open/echo"
                  />
                </ElSelect>
              </ElFormItem>
            </ElCol>
            <ElCol :xs="24" :md="8">
              <ElFormItem label-width="0">
                <ElButton
                  data-gate-action="edit"
                  type="primary"
                  @click="callApi"
                  :loading="apiLoading"
                  :disabled="!token"
                  ><ArtSvgIcon icon="ri:send-plane-line" class="btn-icon" />{{
                    $t('pages.system.oauthDebug.callApi')
                  }}</ElButton
                >
              </ElFormItem>
            </ElCol>
            <ElCol v-if="apiResult" :span="24">
              <ElFormItem :label="$t('pages.system.oauthDebug.apiResult')">
                <div class="oauth-result-wrap">
                  <ElTag :type="apiStatus === 200 ? 'success' : 'danger'" class="oauth-status-tag">
                    HTTP {{ apiStatus }} ·
                    {{
                      apiStatus === 200
                        ? $t('pages.system.oauthDebug.passed')
                        : $t('pages.system.oauthDebug.rejected')
                    }}
                  </ElTag>
                  <div class="oauth-code-block">
                    <pre
                      class="art-code-pre oauth-out has-copy"
                      :class="{ 'art-code-pre--error': apiStatus >= 400 }"
                      >{{ apiResult }}</pre>
                    <ElButton
                      data-gate-action="query"
                      link
                      type="primary"
                      size="small"
                      class="oauth-copy-btn"
                      @click="copyOutput(apiResult)"
                      ><ArtSvgIcon icon="ri:file-copy-line" class="btn-icon" />{{
                        $t('common.copy')
                      }}</ElButton
                    >
                  </div>
                </div>
              </ElFormItem>
            </ElCol>
          </ElRow>
        </ElForm>
      </div>
    </ElCard>
  </div>
</template>

<script setup lang="ts">
  import { ref, reactive, onMounted, watch } from 'vue'
  import { useClipboard } from '@vueuse/core'
  import { useI18n } from 'vue-i18n'
  import { useRoute } from 'vue-router'
  import { ElMessage } from 'element-plus'
  import {
    generatePkceCodeVerifier,
    generatePkcePair,
    isValidPkceVerifier,
    type PkcePair
  } from './pkceHelper'
  import { buildOpenApiSignHeaders } from '@/utils/open-api-sign'

  defineOptions({ name: 'OauthDebug' })

  const { t } = useI18n()
  const { copy } = useClipboard({ legacy: true })

  const route = useRoute()

  const form = reactive({
    grantType: 'client_credentials',
    clientId: '',
    clientSecret: '',
    scope: 'user:read',
    code: ''
  })

  const token = ref('')
  const tokenResult = ref('')
  const tokenLoading = ref(false)
  const authorizing = ref(false)
  const apiPath = ref('GET /open/user/list')
  const apiResult = ref('')
  const apiStatus = ref(0)
  const apiLoading = ref(false)

  const pretty = (o: unknown): string => JSON.stringify(o, null, 2)

  const copyOutput = async (text: string): Promise<void> => {
    if (!text) return
    try {
      await copy(text)
      ElMessage.success(t('common.copied'))
    } catch {
      ElMessage.warning(t('common.copyFailed'))
    }
  }

  /** 本页 URL 作 redirect_uri，授权后带 code 回跳此页 */
  const selfRedirect = (): string => `${window.location.origin}/#/open-platform/oauth-debug`

  const pkce = ref<PkcePair>()
  const pkceError = ref('')
  const generating = ref(false)
  const pendingKey = 'oauth-debug.pkce'

  async function preparePkce() {
    if (generating.value) return
    generating.value = true
    pkceError.value = ''
    try {
      pkce.value = await generatePkcePair()
      form.code = ''
    } catch {
      pkce.value = undefined
      pkceError.value = t('c6LogsSec.pkce.unavailable')
    } finally {
      generating.value = false
    }
  }

  // 仅跨本标签页的一次授权跳转保留校验值，不存客户端密钥或访问令牌。
  function applyCallbackQuery() {
    const { code, error, state } = route.query
    if (!code && !error) return
    form.grantType = 'authorization_code'
    form.code = ''
    pkce.value = undefined
    try {
      const pending = JSON.parse(sessionStorage.getItem(pendingKey) || 'null') as {
        pair: PkcePair
        state: string
        clientId: string
        scope: string
        expires: number
      } | null
      if (
        !pending ||
        typeof state !== 'string' ||
        state !== pending.state ||
        !(pending.expires > Date.now()) ||
        !isValidPkceVerifier(pending.pair.verifier) ||
        pending.pair.method !== 'S256'
      ) {
        pkceError.value = t('c6LogsSec.pkce.expired')
        return
      }
      sessionStorage.removeItem(pendingKey)
      pkceError.value = ''
      form.clientId = pending.clientId
      form.scope = pending.scope
      if (error || typeof code !== 'string') {
        ElMessage.warning(t('pages.system.oauthDebug.msgAccessDenied'))
        return
      }
      pkce.value = pending.pair
      form.code = code
      ElMessage.success(t('pages.system.oauthDebug.msgCodeFromCallback'))
    } catch {
      pkceError.value = t('c6LogsSec.pkce.expired')
    }
  }

  onMounted(applyCallbackQuery)
  watch(
    () => [route.query.code, route.query.error, route.query.state],
    () => {
      if (route.name !== 'OauthDebug' && !route.path.endsWith('/oauth-debug')) return
      applyCallbackQuery()
    }
  )

  async function doAuthorize() {
    if (authorizing.value || generating.value) return
    if (!form.clientId.trim()) {
      ElMessage.warning(t('pages.system.oauthDebug.msgClientIdRequired'))
      return
    }
    authorizing.value = true
    try {
      if (!pkce.value || form.code) await preparePkce()
      const pair = pkce.value
      if (!pair) return
      const state = generatePkceCodeVerifier()
      const params = new URLSearchParams({
        response_type: 'code',
        client_id: form.clientId,
        redirect_uri: selfRedirect(),
        scope: form.scope,
        state,
        code_challenge: pair.challenge,
        code_challenge_method: pair.method
      })
      sessionStorage.setItem(
        pendingKey,
        JSON.stringify({
          state,
          pair,
          clientId: form.clientId,
          scope: form.scope,
          expires: Date.now() + 10 * 60_000
        })
      )
      window.location.href = '/api/oauth2/authorize?' + params.toString()
    } catch {
      pkceError.value = t('c6LogsSec.pkce.unavailable')
    } finally {
      authorizing.value = false
    }
  }

  /** 换取访问令牌（form 入参 + 标准原始 JSON 响应） */
  const doToken = async (): Promise<void> => {
    if (!form.clientId.trim()) {
      ElMessage.warning(t('pages.system.oauthDebug.msgClientIdRequired'))
      return
    }
    if (!form.clientSecret.trim()) {
      ElMessage.warning(t('pages.system.oauthDebug.secretPlaceholder'))
      return
    }
    tokenLoading.value = true
    try {
      const body = new URLSearchParams({
        grant_type: form.grantType,
        client_id: form.clientId,
        client_secret: form.clientSecret,
        scope: form.scope || ''
      })
      if (form.grantType === 'authorization_code') {
        if (!form.code.trim()) {
          ElMessage.warning(t('pages.system.oauthDebug.codePlaceholder'))
          return
        }
        body.set('code', form.code)
        if (pkce.value) body.set('code_verifier', pkce.value.verifier)
        body.set('redirect_uri', selfRedirect())
      }
      const resp = await fetch('/api/oauth2/token', {
        method: 'POST',
        headers: { 'Content-Type': 'application/x-www-form-urlencoded' },
        body: body.toString()
      })
      const data = await resp.json()
      tokenResult.value = pretty(data)
      if (resp.status === 200 && data?.access_token) {
        token.value = data.access_token
        if (body.has('code')) {
          form.code = ''
          pkce.value = undefined
        }
        ElMessage.success(t('pages.system.oauthDebug.msgTokenSuccess'))
      } else {
        token.value = ''
        ElMessage.error(
          data?.error_description || data?.error || t('pages.system.oauthDebug.msgTokenFailed')
        )
      }
    } catch {
      // 原生 fetch 不走全局 http 拦截，网络错误需就地提示（防静默失败）
      token.value = ''
      ElMessage.error(t('pages.system.oauthDebug.msgTokenNetworkError'))
    } finally {
      tokenLoading.value = false
    }
  }

  /** 用令牌调用开放接口 */
  const callApi = async (): Promise<void> => {
    if (!form.clientSecret) {
      ElMessage.warning(t('pages.system.oauthDebug.secretPlaceholder'))
      return
    }
    apiLoading.value = true
    try {
      const [method, rawPath] = apiPath.value.split(' ')
      const [pathOnly, query = ''] = rawPath.split('?')
      const bodyStr = method === 'POST' ? JSON.stringify({ demo: 'hello' }) : ''
      const signHeaders = buildOpenApiSignHeaders(
        method,
        pathOnly,
        query,
        bodyStr,
        form.clientSecret
      )
      const options: { method: string; headers: Record<string, string>; body?: string } = {
        method,
        headers: {
          Authorization: `Bearer ${token.value}`,
          'Content-Type': 'application/json',
          ...signHeaders
        }
      }
      if (method === 'POST') options.body = bodyStr
      const resp = await fetch(`/api${rawPath}`, options)
      apiStatus.value = resp.status
      const data = await resp.json()
      apiResult.value = pretty(data)
    } catch {
      // 原生 fetch 不走全局 http 拦截，网络错误需就地提示（防静默失败）
      ElMessage.error(t('pages.system.oauthDebug.msgApiNetworkError'))
    } finally {
      apiLoading.value = false
    }
  }
</script>

<style scoped>
  /* 卡片体为定高裁剪（全局 overflow:hidden），内容须自备内部滚动，防矮视口裁切 */
  .oauth-debug-scroll {
    height: 100%;
    min-height: 0;
    overflow-y: auto;
  }

  .oauth-debug-form {
    max-width: 860px;
  }

  .pkce-block {
    display: grid;
    grid-template-columns: minmax(0, 1fr);
    gap: 4px;
    width: 100%;
    color: var(--el-text-color-regular);
  }

  .pkce-tools {
    display: flex;
    flex-wrap: wrap;
    gap: 8px;
    align-items: center;
    font-size: 13px;
    line-height: 1.5;
  }

  @media (width <= 480px) {
    .oauth-debug-form :deep(.el-form-item) {
      display: block;
    }

    .oauth-debug-form :deep(.el-form-item__label) {
      justify-content: flex-start;
    }

    .oauth-debug-form :deep(.el-form-item__content) {
      margin-left: 0 !important;
    }
  }

  .oauth-token-tip {
    margin-left: 12px;
    color: var(--el-color-success);
  }

  .oauth-result-wrap {
    width: 100%;
  }

  .oauth-status-tag {
    margin-bottom: 8px;
  }

  .oauth-code-block {
    position: relative;
    width: 100%;
  }

  .oauth-out {
    width: 100%;
    max-height: 300px;
  }

  .oauth-out.has-copy {
    padding-right: 72px;
  }

  .oauth-copy-btn {
    position: absolute;
    top: 8px;
    right: 8px;
    padding: 3px 8px;
    color: var(--art-primary-text, var(--el-color-primary));
    background: var(--el-bg-color-overlay, var(--default-box-color));
    border: 1px solid var(--default-border);
    border-radius: 5px;
  }
</style>
