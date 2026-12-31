<!-- 接口国密加解密演示：请求 SM4 加密、响应 SM4 解密（与后端 @ApiDecrypt/@ApiEncrypt 对接） -->
<template>
  <div class="crypto-demo art-full-height">
    <ElCard class="art-table-card" shadow="never">
      <div class="art-page-toolbar crypto-header">
        <div class="art-page-toolbar__left crypto-title-wrap">
          <span class="crypto-title-badge">
            <ArtSvgIcon icon="ri:shield-keyhole-line" />
          </span>
          <span class="crypto-title">{{ $t('pages.system.crypto.cardTitle') }}</span>
        </div>
        <div class="art-page-toolbar__right">
          <ElButton data-gate-ignore="shell" @click="specVisible = true"
            ><ArtSvgIcon icon="ri:question-line" class="btn-icon" />{{
              $t('pages.system.crypto.protocolSpecBtn')
            }}</ElButton
          >
        </div>
      </div>

      <div class="crypto-scroll">
        <ElAlert
          type="info"
          show-icon
          :closable="false"
          :title="$t('pages.system.crypto.alertText')"
          class="crypto-alert"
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

        <div class="crypto-composer">
          <div class="sandbox-grid">
            <label>
              {{ t('c6LogsSec.crypto.inputFormat') }}
              <ElSelect
                v-model="inputFormat"
                :disabled="loading"
                :aria-label="t('c6LogsSec.crypto.inputFormat')"
              >
                <ElOption
                  v-for="fmt in inputFormats"
                  :key="fmt"
                  :label="formatName(fmt)"
                  :value="fmt"
                />
              </ElSelect>
            </label>
            <ElCheckbox v-model="checkKey" :disabled="loading">
              {{ t('c6LogsSec.crypto.checkKey') }}
            </ElCheckbox>
          </div>
          <template v-if="checkKey">
            <p class="sandbox-note">{{ t('c6LogsSec.crypto.localOnly') }}</p>
            <div class="sandbox-grid">
              <label>
                {{ t('c6LogsSec.crypto.algorithm') }}
                <ElSelect
                  v-model="algorithm"
                  :disabled="loading"
                  :aria-label="t('c6LogsSec.crypto.algorithm')"
                >
                  <ElOption v-for="item in algorithms" :key="item" :value="item" />
                </ElSelect>
              </label>
              <label v-if="symmetric">
                {{ t('c6LogsSec.crypto.mode') }}
                <ElSelect
                  v-model="mode"
                  :disabled="loading"
                  :aria-label="t('c6LogsSec.crypto.mode')"
                >
                  <ElOption v-for="item in modes" :key="item" :value="item" />
                </ElSelect>
              </label>
              <label>
                {{ t('c6LogsSec.crypto.keyFormat') }}
                <ElSelect
                  v-model="keyFormat"
                  :disabled="loading"
                  :aria-label="t('c6LogsSec.crypto.keyFormat')"
                >
                  <ElOption
                    v-for="fmt in keyFormats"
                    :key="fmt"
                    :label="formatName(fmt)"
                    :value="fmt"
                  />
                </ElSelect>
              </label>
            </div>
            <div class="sandbox-grid">
              <label>
                {{ t('c6LogsSec.crypto.key') }}
                <ElInput
                  v-model="sampleKey"
                  type="password"
                  show-password
                  autocomplete="new-password"
                  :disabled="loading"
                />
                <span v-if="validation" class="sandbox-meter">{{ meter(validation.key) }}</span>
              </label>
              <label v-if="symmetric && mode !== 'ECB'">
                {{ t('c6LogsSec.crypto.iv') }}
                <ElInput v-model="iv" autocomplete="off" :disabled="loading" />
                <span v-if="validation" class="sandbox-meter">{{ meter(validation.iv) }}</span>
              </label>
            </div>
          </template>
          <ElInput
            v-model="inputText"
            :disabled="loading"
            :aria-label="t('pages.system.crypto.labelPlain')"
            type="textarea"
            :rows="3"
            :placeholder="$t('pages.system.crypto.inputPlaceholder')"
          />
          <div aria-live="polite" class="sandbox-feedback">
            <span class="sandbox-meter">{{ meter(payloadInfo) }}</span>
            <ElAlert
              v-for="issue in errors"
              :key="issue"
              type="error"
              show-icon
              :closable="false"
              :title="t('c6LogsSec.crypto.' + issue)"
            />
            <ElAlert
              v-for="issue in validation?.warnings"
              :key="issue"
              type="warning"
              show-icon
              :closable="false"
              :title="t('c6LogsSec.crypto.' + issue)"
            />
          </div>
          <div class="crypto-actions">
            <ElButton
              data-gate-action="edit"
              type="primary"
              :loading="loading"
              :disabled="!!keyErrorKey || !keyReady || errors.length > 0"
              :aria-describedby="keyErrorKey ? KEY_ERROR_ID : undefined"
              @click="handleSend"
            >
              <ArtSvgIcon icon="ri:shield-keyhole-line" class="btn-icon" />{{
                $t('pages.system.crypto.sendBtn')
              }}
            </ElButton>
            <ElButton data-gate-ignore="shell" :disabled="loading" @click="fillSampleJson"
              ><ArtSvgIcon icon="ri:code-box-line" class="btn-icon" />{{
                $t('pages.system.crypto.fillSampleBtn')
              }}</ElButton
            >
            <ElButton
              data-gate-ignore="shell"
              :disabled="loading || !requestCipher"
              @click="clearInput"
              ><ArtSvgIcon icon="ri:close-circle-line" class="btn-icon" />{{
                $t('pages.system.crypto.clearResultBtn')
              }}</ElButton
            >
          </div>
        </div>

        <ElDialog
          v-model="specVisible"
          :title="$t('pages.system.crypto.protocolSpecTitle')"
          width="min(520px, 92vw)"
          align-center
          :close-on-click-modal="false"
        >
          <p class="crypto-spec-body">
            {{ $t('pages.system.crypto.protocolSpecBody') }}
          </p>
          <template #footer>
            <ElButton data-gate-ignore="shell" type="primary" @click="specVisible = false">{{
              $t('common.confirm')
            }}</ElButton>
          </template>
        </ElDialog>

        <div v-if="requestCipher" class="result">
          <ElDescriptions :column="1" border label-width="112px" class="crypto-desc">
            <ElDescriptionsItem :label="$t('pages.system.crypto.labelPlain')">
              <pre class="art-code-pre crypto-code-pre">{{ sentText }}</pre>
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
                  >{{ responseCipher || '—' }}</pre>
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
                  >{{ decrypted || '—' }}</pre>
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
        <div v-else class="crypto-empty-stage">
          <ArtEmptyState
            scene="empty-data"
            size="compact"
            :description="$t('pages.system.crypto.inputPlaceholder')"
          />
        </div>
      </div>
    </ElCard>
  </div>
</template>

<script setup lang="ts">
  import { computed, onDeactivated, onMounted, ref, watch } from 'vue'
  import {
    measurePayloadBytes,
    validateCryptoInputs,
    type CryptoAlgorithm,
    type CipherMode,
    type InputEncoding,
    type KeyEncoding,
    type CryptoIssue
  } from './cryptoSandboxUtils'
  import ArtEmptyState from '@/components/core/others/art-empty-state/index.vue'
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
  const sentText = ref('')
  const algorithms: CryptoAlgorithm[] = ['SM4', 'AES', 'SM2', 'RSA']
  const modes: CipherMode[] = ['CBC', 'ECB', 'CTR', 'CFB', 'OFB', 'GCM']
  const inputFormats: InputEncoding[] = ['utf8', 'hex', 'base64']
  const checkKey = ref(false)
  const algorithm = ref<CryptoAlgorithm>('SM4')
  const mode = ref<CipherMode>('CBC')
  const keyFormat = ref<KeyEncoding>('hex')
  const inputFormat = ref<InputEncoding>('utf8')
  const sampleKey = ref('')
  const iv = ref('')
  const symmetric = computed(() => algorithm.value === 'SM4' || algorithm.value === 'AES')
  const keyFormats = computed<KeyEncoding[]>(() => {
    if (algorithm.value === 'RSA') return ['pem', 'base64']
    if (algorithm.value === 'SM2') return ['hex', 'base64']
    return ['hex', 'base64', 'utf8']
  })
  const clearSamples = () => {
    sampleKey.value = ''
    iv.value = ''
  }
  watch(algorithm, () => {
    if (!keyFormats.value.includes(keyFormat.value)) keyFormat.value = keyFormats.value[0]
    if (!symmetric.value) iv.value = ''
  })
  watch(checkKey, clearSamples)
  onDeactivated(clearSamples)

  const validation = computed(() =>
    checkKey.value
      ? validateCryptoInputs({
          algorithm: algorithm.value,
          mode: mode.value,
          key: sampleKey.value,
          iv: iv.value,
          payload: inputText.value,
          inputFormat: inputFormat.value,
          keyFormat: keyFormat.value
        })
      : undefined
  )
  const payloadInfo = computed(
    () => validation.value?.payload ?? measurePayloadBytes(inputText.value, inputFormat.value)
  )
  const errors = computed<CryptoIssue[]>(() => {
    if (validation.value) return validation.value.errors
    if (!inputText.value) return ['payloadRequired']
    return payloadInfo.value.valid ? [] : ['payloadFormat']
  })
  const formatName = (format: KeyEncoding) => t('c6LogsSec.crypto.' + format)
  const meter = (info: ReturnType<typeof measurePayloadBytes>) =>
    t('c6LogsSec.crypto.meter', {
      format: formatName(info.encoding),
      chars: info.chars,
      bytes: info.valid ? info.bytes : '—'
    })
  const requestCipher = ref('')
  const responseCipher = ref('')
  const decrypted = ref('')
  const loading = ref(false)
  const specVisible = ref(false)

  const fillSampleJson = () => {
    inputFormat.value = 'utf8'
    inputText.value = '{"orderNo":"ORD-2026-SM4","amount":12800,"currency":"CNY"}'
  }

  const clearInput = () => {
    sentText.value = ''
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
    if (errors.value.length) return
    if (apiKey.length !== 16) {
      keyErrorKey.value = 'c6LogsSec.crypto.transportLength'
      keyErrorShown.value = true
      return
    }
    // 沙箱参数只参与本地格式检查。回显协议固定使用协商的 SM4-GCM 密钥和原始文本。
    sentText.value = inputText.value
    const plainJson = JSON.stringify({ text: sentText.value })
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
      skipEnvelope: true,
      showErrorMessage: false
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
    if (loading.value || errors.value.length || keyErrorKey.value || !keyReady.value) return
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
    .art-table-card :deep(.el-card__body) {
      display: flex;
      flex-direction: column;
    }

    .crypto-header {
      margin-bottom: 12px;
    }

    .crypto-title-wrap {
      gap: 10px;
    }

    .crypto-title-badge {
      display: inline-flex;
      flex-shrink: 0;
      align-items: center;
      justify-content: center;
      width: 30px;
      height: 30px;
      font-size: 16px;
      color: var(--el-color-primary);
      background: color-mix(in srgb, var(--el-color-primary) 10%, transparent);
      border: 1px solid color-mix(in srgb, var(--el-color-primary) 20%, transparent);
      border-radius: 8px;
    }

    .crypto-title {
      font-size: 15px;
      font-weight: 600;
      color: var(--art-gray-900);
    }

    .crypto-scroll {
      display: flex;
      flex: 1;
      flex-direction: column;
      min-height: 0;
      overflow-y: auto;
    }

    .crypto-alert {
      flex-shrink: 0;
      margin-bottom: 12px;
    }

    .key-error {
      flex-shrink: 0;
      margin-bottom: 12px;

      code {
        font-family: var(--art-font-mono);
        font-size: 0.95em;
        white-space: nowrap;
      }
    }

    .crypto-composer {
      flex-shrink: 0;
      padding: 14px 16px;
      background: color-mix(in srgb, var(--el-fill-color-light) 55%, var(--default-box-color));
      border: 1px solid var(--default-border);
      border-radius: 10px;
    }

    .sandbox-grid {
      display: grid;
      grid-template-columns: repeat(auto-fit, minmax(min(100%, 180px), 1fr));
      gap: 12px;
      align-items: end;
      margin-bottom: 12px;

      label:not(.el-checkbox) {
        display: grid;
        gap: 4px;
        min-width: 0;
        color: var(--el-text-color-regular);
      }
    }

    .sandbox-note,
    .sandbox-meter {
      font-size: 13px;
      line-height: 1.6;
      color: var(--el-text-color-regular);
      overflow-wrap: anywhere;
    }

    .sandbox-feedback {
      display: grid;
      gap: 8px;
      margin-top: 8px;
    }

    .crypto-actions {
      display: flex;
      flex-wrap: wrap;
      gap: 8px;
      align-items: center;
      margin-top: 12px;

      :deep(.el-button + .el-button) {
        margin-left: 0;
      }
    }

    .crypto-spec-body {
      margin: 0;
      line-height: 1.75;
      color: var(--el-text-color-regular);
    }

    .result {
      margin-top: 16px;
    }

    .crypto-empty-stage {
      display: flex;
      flex: 1;
      align-items: center;
      justify-content: center;
      min-height: 220px;
      padding: 24px;
      margin-top: 16px;
      background: color-mix(in srgb, var(--el-fill-color-light) 35%, transparent);
      border: 1px dashed var(--default-border);
      border-radius: 10px;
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
