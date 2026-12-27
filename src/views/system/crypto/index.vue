<!-- 接口国密加解密演示：请求 SM4 加密、响应 SM4 解密（与后端 @ApiDecrypt/@ApiEncrypt 对接） -->
<template>
  <div class="crypto-demo">
    <ElCard shadow="never">
      <template #header>
        <span>{{ $t('pages.system.crypto.cardTitle') }}</span>
      </template>
      <ElAlert
        type="info"
        :closable="false"
        :title="$t('pages.system.crypto.alertText')"
        class="mb-4"
      />
      <div
        v-if="keyErrorKey"
        :id="KEY_ERROR_ID"
        class="key-error"
        aria-live="polite"
        data-testid="crypto-key-error"
      >
        <ElAlert
          v-if="keyErrorShown"
          type="error"
          role="none"
          :closable="false"
          show-icon
          :title="$t('pages.system.crypto.keyErrorTitle')"
        >
          <i18n-t :keypath="keyErrorKey" tag="span">
            <template #envKey><code>VITE_CRYPTO_API_KEY</code></template>
          </i18n-t>
        </ElAlert>
      </div>
      <ElInput
        v-model="inputText"
        type="textarea"
        :rows="3"
        :placeholder="$t('pages.system.crypto.inputPlaceholder')"
      />
      <div class="mt-3 flex flex-wrap items-center gap-2">
        <ElButton
          data-gate-action="edit"
          type="primary"
          :loading="loading"
          :disabled="!!keyErrorKey || !keyReady"
          :aria-describedby="keyErrorKey ? KEY_ERROR_ID : undefined"
          @click="handleSend"
        >
          <ArtSvgIcon icon="ri:shield-keyhole-line" class="btn-icon" />{{
            $t('pages.system.crypto.sendBtn')
          }}
        </ElButton>
        <ElButton data-gate-ignore="shell" @click="fillSampleJson">填充 JSON 示例</ElButton>
        <ElButton data-gate-ignore="shell" @click="clearInput">清空结果</ElButton>
        <ElButton data-gate-ignore="shell" @click="specVisible = true">加密协议说明</ElButton>
      </div>

      <ElDialog
        v-model="specVisible"
        title="国密 SM4-GCM 传输加解密协议说明"
        width="min(520px, 92vw)"
        align-center
        :close-on-click-modal="false"
      >
        <p style="line-height: 1.7">
          前端登录建立会话后通过服务端安全通道下发会话传输密钥，敏感业务请求采用 SM4-GCM
          认证加密（含随机 IV 与 128-bit
          认证标签），响应密文由前端自动验签解密回显，防止中间人窃听与篡改。
        </p>
        <template #footer>
          <ElButton data-gate-ignore="shell" type="primary" @click="specVisible = false">{{
            $t('common.confirm')
          }}</ElButton>
        </template>
      </ElDialog>

      <div v-if="requestCipher" class="result mt-4">
        <ElDescriptions :column="1" border label-width="112px" class="crypto-desc">
          <ElDescriptionsItem :label="$t('pages.system.crypto.labelPlain')">
            <pre class="art-code-pre crypto-code-pre">{{ inputText }}</pre>
          </ElDescriptionsItem>
          <ElDescriptionsItem :label="$t('pages.system.crypto.labelRequestCipher')">
            <div class="crypto-code-block">
              <pre class="art-code-pre crypto-code-pre cipher has-copy">{{ requestCipher }}</pre>
              <ElButton
                data-gate-action="query"
                link
                type="primary"
                size="small"
                class="crypto-copy-btn"
                @click="copyPayload(requestCipher)"
                ><ArtSvgIcon icon="ri:file-copy-line" class="btn-icon" />{{
                  $t('common.copy')
                }}</ElButton
              >
            </div>
          </ElDescriptionsItem>
          <ElDescriptionsItem :label="$t('pages.system.crypto.labelResponseCipher')">
            <div class="crypto-code-block">
              <pre
                class="art-code-pre crypto-code-pre cipher"
                :class="{ 'has-copy': !!responseCipher }"
                >{{ responseCipher || '—' }}</pre
              >
              <ElButton
                v-if="responseCipher"
                data-gate-action="query"
                link
                type="primary"
                size="small"
                class="crypto-copy-btn"
                @click="copyPayload(responseCipher)"
                ><ArtSvgIcon icon="ri:file-copy-line" class="btn-icon" />{{
                  $t('common.copy')
                }}</ElButton
              >
            </div>
          </ElDescriptionsItem>
          <ElDescriptionsItem :label="$t('pages.system.crypto.labelDecrypted')">
            <div class="crypto-code-block">
              <pre
                class="art-code-pre crypto-code-pre plain"
                :class="{ 'has-copy': !!decrypted }"
                >{{ decrypted || '—' }}</pre
              >
              <ElButton
                v-if="decrypted"
                data-gate-action="query"
                link
                type="primary"
                size="small"
                class="crypto-copy-btn"
                @click="copyPayload(decrypted)"
                ><ArtSvgIcon icon="ri:file-copy-line" class="btn-icon" />{{
                  $t('common.copy')
                }}</ElButton
              >
            </div>
          </ElDescriptionsItem>
        </ElDescriptions>
      </div>
    </ElCard>
  </div>
</template>

<script setup lang="ts">
  import { useClipboard } from '@vueuse/core'
  import { ElMessage } from 'element-plus'
  import request from '@/utils/http'
  import { HttpError, isHttpError } from '@/utils/http/error'
  import { useI18n } from 'vue-i18n'
  import { useUserStore } from '@/store/modules/user'
  import { decryptSm4Gcm, encryptSm4Gcm } from '@/utils/crypto/sm4Gcm'
  import {
    ensureTransportKey,
    getTransportKeyBytes,
    isTransportEncryptionEnabled,
    refreshTransportKeyOnce
  } from '@/utils/crypto/transportKey'

  defineOptions({ name: 'CryptoDemo' })

  const { t } = useI18n()
  const { copy } = useClipboard({ legacy: true })
  const userStore = useUserStore()

  const copyPayload = async (val: string): Promise<void> => {
    if (!val) return
    try {
      await copy(val)
      ElMessage.success(t('common.copied'))
    } catch {
      ElMessage.warning(t('common.copyFailed'))
    }
  }

  const KEY_ERROR_ID = 'crypto-key-error'
  const keyErrorKey = ref('')
  const keyErrorShown = ref(false)
  const keyReady = ref(false)

  const inputText = ref(t('pages.system.crypto.defaultText'))
  const requestCipher = ref('')
  const responseCipher = ref('')
  const decrypted = ref('')
  const loading = ref(false)
  const specVisible = ref(false)

  const fillSampleJson = () => {
    inputText.value = '{"orderNo":"ORD-2026-SM4","amount":12800,"currency":"CNY"}'
  }

  const clearInput = () => {
    requestCipher.value = ''
    responseCipher.value = ''
    decrypted.value = ''
  }

  const syncKeyState = async () => {
    keyErrorKey.value = ''
    keyReady.value = false
    const ok = await ensureTransportKey(!!userStore.isLogin, { silent: true })
    if (!ok || !isTransportEncryptionEnabled()) {
      keyErrorKey.value = 'pages.system.crypto.keyRuntimeUnavailable'
      keyErrorShown.value = true
      return
    }
    keyReady.value = true
  }

  onMounted(() => {
    void syncKeyState()
  })

  const sendOnce = async (apiKey: number[]) => {
    const plainJson = JSON.stringify({ text: inputText.value })
    const encryptData = encryptSm4Gcm(plainJson, apiKey)
    requestCipher.value = encryptData
    responseCipher.value = ''
    decrypted.value = ''

    const json = await request.post<{
      code?: number
      success?: boolean
      msg?: string
      dataType?: string
      data?: unknown
    }>({
      url: '/api/system/crypto/echo',
      data: { encryptData },
      skipEnvelope: true
    })
    if (json?.success === false || (typeof json?.code === 'number' && json.code !== 200)) {
      throw new HttpError(json?.msg || t('pages.system.crypto.cryptoFailed'), json?.code ?? 500)
    }
    if (json.dataType === 'ENCRYPT' && typeof json.data === 'string') {
      responseCipher.value = json.data
      const plain = decryptSm4Gcm(json.data, apiKey)
      try {
        decrypted.value = JSON.stringify(JSON.parse(plain), null, 2)
      } catch {
        decrypted.value = plain
      }
    } else {
      decrypted.value =
        json.data != null
          ? JSON.stringify(json.data, null, 2)
          : t('pages.system.crypto.noEncryptData')
    }
  }

  const isCipherInvalid = (e: unknown): boolean => {
    if (!isHttpError(e)) return false
    const msg = String((e as { message?: string }).message || '')
    return (
      msg.includes('接口密文无效') ||
      msg.includes('加密报文解密失败') ||
      /invalid\s*cipher|ciphertext|decrypt/i.test(msg)
    )
  }

  const handleSend = async () => {
    if (!inputText.value) {
      ElMessage.warning(t('pages.system.crypto.inputRequired'))
      return
    }
    loading.value = true
    try {
      if (!isTransportEncryptionEnabled()) {
        await syncKeyState()
      }
      const bytes = getTransportKeyBytes()
      if (!bytes) return
      try {
        await sendOnce(bytes)
      } catch (e) {
        if (isCipherInvalid(e)) {
          const refreshed = await refreshTransportKeyOnce(!!userStore.isLogin)
          const again = getTransportKeyBytes()
          if (refreshed && again) {
            await sendOnce(again)
            return
          }
        }
        throw e
      }
    } catch (e) {
      // skipEnvelope 模式下后端业务错不会自动弹提示，统一在此向用户展示清晰错误
      const msg = isHttpError(e) && e.message ? e.message : t('pages.system.crypto.cryptoFailed')
      ElMessage.error(msg)
    } finally {
      loading.value = false
    }
  }
</script>

<style scoped lang="scss">
  .crypto-demo {
    padding: 16px;

    .key-error {
      margin: 12px 0;

      code {
        font-family: var(--art-font-mono);
        font-size: 0.95em;
        white-space: nowrap;
      }
    }

    .crypto-desc :deep(.el-descriptions__label) {
      white-space: nowrap;
    }

    .crypto-code-block {
      position: relative;
      width: 100%;
    }

    .crypto-code-pre {
      max-height: 180px;
      word-break: break-all;
    }

    .crypto-code-pre.has-copy {
      padding-right: 72px;
    }

    .crypto-copy-btn {
      position: absolute;
      top: 8px;
      right: 8px;
      padding: 3px 8px;
      color: var(--art-primary-text, var(--el-color-primary));
      background: var(--el-bg-color-overlay, var(--default-box-color));
      border: 1px solid var(--default-border);
      border-radius: 5px;
    }

    .cipher {
      color: var(--el-color-danger);
    }

    .plain {
      font-weight: 500;
      color: var(--el-color-success);
    }
  }
</style>
