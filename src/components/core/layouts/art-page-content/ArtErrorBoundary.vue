<!-- 路由级局部错误边界：捕获子路由渲染/生命周期异常，防止单页崩溃拖垮整体外壳 -->
<template>
  <div v-if="capturedError" key="error-fallback" class="art-error-boundary" role="alert">
    <div class="art-error-boundary__card">
      <div class="art-error-boundary__icon" aria-hidden="true">
        <ArtSvgIcon icon="ri:error-warning-line" />
      </div>
      <h2 class="art-error-boundary__title">
        {{ $t('errorBoundary.title') }}
      </h2>
      <p class="art-error-boundary__desc">
        {{ errorMessage }}
      </p>
      <div class="art-error-boundary__meta">
        <span class="art-error-boundary__label">{{ $t('errorBoundary.pathLabel') }}</span>
        <code class="art-error-boundary__path">{{ currentPath }}</code>
      </div>
      <div class="art-error-boundary__actions">
        <ElButton type="primary" data-testid="error-boundary-reload" @click="reloadPage">
          {{ $t('errorBoundary.reload') }}
        </ElButton>
        <ElButton data-testid="error-boundary-copy" @click="copyDiagnostics">
          {{ $t('errorBoundary.copyDiagnostics') }}
        </ElButton>
      </div>
    </div>
  </div>
  <div v-else :key="`content-${resetKey}`" class="contents">
    <slot />
  </div>
</template>

<script setup lang="ts">
  import { computed, onErrorCaptured, ref, watch } from 'vue'
  import { useRoute } from 'vue-router'
  import { ElButton, ElMessage } from 'element-plus'
  import ArtSvgIcon from '@/components/core/base/art-svg-icon/index.vue'
  import { $t } from '@/locales'
  import { copyText } from '@/utils/clipboard'
  import { isCanceledError, pushGateError } from '@/utils/sys/error-handle'

  defineOptions({ name: 'ArtErrorBoundary' })

  interface ErrorReportPayload {
    kind: string
    path: string
    error: Error
    info: string
    time: string
  }

  const route = useRoute()

  const capturedError = ref<Error | null>(null)
  const errorMessage = ref('')
  const errorTime = ref('')
  const resetKey = ref(0)

  const currentPath = computed(() => route.fullPath || route.path || '/')

  const clearError = () => {
    capturedError.value = null
    errorMessage.value = ''
    errorTime.value = ''
  }

  const reloadPage = () => {
    resetKey.value += 1
    clearError()
  }

  const copyDiagnostics = async () => {
    if (!capturedError.value) return
    const lines = [
      `Path: ${currentPath.value}`,
      `Time: ${errorTime.value}`,
      `Error: ${capturedError.value.name}: ${errorMessage.value}`
    ]
    if (capturedError.value.stack) {
      lines.push(`Stack: ${capturedError.value.stack.split('\n').slice(0, 6).join('\n')}`)
    }
    const ok = await copyText(lines.join('\n'))
    if (ok) {
      ElMessage.success($t('errorBoundary.copySuccess'))
    } else {
      ElMessage.error($t('errorBoundary.copyFailed'))
    }
  }

  const reportError = (payload: ErrorReportPayload) => {
    pushGateError('boundary', payload.error)
    if (typeof window !== 'undefined') {
      const win = window as unknown as {
        __MUGSUN_REPORT_ERROR__?: (data: ErrorReportPayload) => void
      }
      if (typeof win.__MUGSUN_REPORT_ERROR__ === 'function') {
        try {
          win.__MUGSUN_REPORT_ERROR__(payload)
        } catch {
          // 上报异常不影响降级界面展示
        }
      }
    }
  }

  onErrorCaptured((err, _instance, info) => {
    if (isCanceledError(err)) {
      return false
    }
    const normalized = err instanceof Error ? err : new Error(String(err))
    capturedError.value = normalized
    errorMessage.value = normalized.message || $t('errorBoundary.unknownError')
    errorTime.value = new Date().toISOString()
    reportError({
      kind: 'boundary',
      path: currentPath.value,
      error: normalized,
      info,
      time: errorTime.value
    })
    console.error('[ErrorBoundary]', {
      path: currentPath.value,
      info,
      error: normalized
    })
    return false
  })

  watch(
    () => route.path,
    () => {
      if (capturedError.value) {
        clearError()
      }
    }
  )
</script>

<style lang="scss" scoped>
  .art-error-boundary {
    display: flex;
    align-items: center;
    justify-content: center;
    min-height: 360px;
    padding: 32px 16px;
  }

  .art-error-boundary__card {
    box-sizing: border-box;
    display: flex;
    flex-direction: column;
    align-items: center;
    width: 100%;
    max-width: 480px;
    padding: 32px 28px;
    text-align: center;
    background-color: var(--default-box-color, #fff);
    border: 1px solid var(--art-card-border, rgb(15 23 42 / 8%));
    border-radius: 12px;
    box-shadow: 0 8px 24px -16px rgb(15 23 42 / 14%);
  }

  .art-error-boundary__icon {
    display: inline-flex;
    align-items: center;
    justify-content: center;
    width: 52px;
    height: 52px;
    margin-bottom: 16px;
    font-size: 26px;
    color: var(--el-color-danger, #f56c6c);
    background-color: var(--el-color-danger-light-9, #fef0f0);
    border-radius: 50%;
  }

  .art-error-boundary__title {
    margin: 0 0 8px;
    font-size: 18px;
    font-weight: 600;
    color: var(--art-gray-900, #0f172a);
  }

  .art-error-boundary__desc {
    max-width: 100%;
    margin: 0 0 16px;
    font-size: 14px;
    line-height: 1.6;
    color: var(--art-gray-600, #64748b);
    overflow-wrap: break-word;
  }

  .art-error-boundary__meta {
    display: inline-flex;
    gap: 6px;
    align-items: center;
    max-width: 100%;
    padding: 6px 10px;
    margin-bottom: 22px;
    font-size: 12px;
    color: var(--art-gray-600, #64748b);
    background-color: var(--art-gray-100, #f1f5f9);
    border-radius: 6px;
  }

  .art-error-boundary__label {
    flex-shrink: 0;
  }

  .art-error-boundary__path {
    overflow: hidden;
    text-overflow: ellipsis;
    font-family: ui-monospace, SFMono-Regular, Menlo, Monaco, Consolas, monospace;
    white-space: nowrap;
  }

  .art-error-boundary__actions {
    display: flex;
    flex-wrap: wrap;
    gap: 10px;
    justify-content: center;
  }
</style>
