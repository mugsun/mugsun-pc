<template>
  <div class="iframe-page box-border w-full h-full" v-loading="isLoading">
    <div v-if="failure && iframeUrl" class="iframe-recovery" role="status">
      <span>{{
        failure === 'timeout' ? t('c6DashAuth.iframe.timeout') : t('c6DashAuth.iframe.failed')
      }}</span>
      <ElButton data-gate-action="query" size="small" @click="retryLoad">
        <ArtSvgIcon icon="ri:refresh-line" class="btn-icon" aria-hidden="true" />
        {{ t('c6DashAuth.iframe.retry') }}
      </ElButton>
      <a :href="iframeUrl" target="_blank" rel="noopener noreferrer">
        {{ t('c6DashAuth.iframe.open') }}
        <ArtSvgIcon icon="ri:external-link-line" aria-hidden="true" />
      </a>
    </div>
    <iframe
      v-if="iframeUrl"
      :key="loadId"
      :title="t('c6DashAuth.iframe.title')"
      ref="iframeRef"
      :src="iframeUrl"
      frameborder="0"
      class="w-full h-full min-h-[calc(100vh-120px)] border-none"
      @load="handleIframeLoad"
      @error="handleIframeError"
    ></iframe>
    <div v-else class="iframe-empty">
      <ArtEmptyState scene="empty-data" :description="blockedReason">
        <template #actions>
          <ElButton data-gate-action="query" type="primary" @click="goHome">
            {{ $t('pages.outside.backHome') }}
          </ElButton>
        </template>
      </ArtEmptyState>
    </div>
  </div>
</template>

<script setup lang="ts">
  import { useI18n } from 'vue-i18n'
  import { resolveSafeIframeUrl } from './iframeUrlGuard'
  import ArtEmptyState from '@/components/core/others/art-empty-state/index.vue'
  import { IframeRouteManager } from '@/router/core'

  defineOptions({ name: 'IframeView' })

  const route = useRoute()
  const router = useRouter()
  const isLoading = ref(false)
  const iframeUrl = ref('')
  const iframeRef = ref<HTMLIFrameElement | null>(null)

  const { t } = useI18n()
  const LOAD_TIMEOUT_MS = 15_000
  const loadId = ref(0)
  const failure = ref<'timeout' | 'error' | null>(null)
  const rawUrl = shallowRef<unknown>()
  const blockedReason = computed(() => {
    if (!rawUrl.value) return t('pages.outside.emptyLink')
    return typeof rawUrl.value === 'string' && /^https?:\/\//i.test(rawUrl.value.trim())
      ? t('c6DashAuth.iframe.invalid')
      : t('c6DashAuth.iframe.blocked')
  })
  let timer: ReturnType<typeof setTimeout> | undefined

  const clearTimer = () => {
    clearTimeout(timer)
    timer = undefined
  }

  const retryLoad = () => {
    clearTimer()
    failure.value = null
    loadId.value++
    isLoading.value = Boolean(iframeUrl.value)
    if (!isLoading.value) return
    timer = setTimeout(() => {
      isLoading.value = false
      failure.value = 'timeout'
    }, LOAD_TIMEOUT_MS)
  }

  const syncIframeUrl = () => {
    const iframeRoute = IframeRouteManager.getInstance().findByPath(route.path)
    rawUrl.value = iframeRoute?.meta?.link || route.meta?.link
    iframeUrl.value = resolveSafeIframeUrl(rawUrl.value)
    retryLoad()
  }

  const handleIframeLoad = (event: Event) => {
    if (event.target !== iframeRef.value) return
    clearTimer()
    isLoading.value = false
    failure.value = null
  }

  const handleIframeError = (event: Event) => {
    if (event.target !== iframeRef.value) return
    clearTimer()
    isLoading.value = false
    failure.value = 'error'
  }

  const goHome = (): void => {
    router.push('/')
  }

  let inactive = false
  watch(
    () => route.fullPath,
    () => {
      if (!inactive) syncIframeUrl()
    },
    { immediate: true }
  )
  onDeactivated(() => {
    inactive = true
    clearTimer()
  })
  onActivated(() => {
    if (!inactive) return
    inactive = false
    syncIframeUrl()
  })
  onBeforeUnmount(clearTimer)
</script>

<style lang="scss" scoped>
  .iframe-page {
    display: flex;
    flex-direction: column;
    min-height: calc(100vh - 120px);
  }

  .iframe-recovery {
    display: flex;
    flex-wrap: wrap;
    gap: 8px 12px;
    align-items: center;
    padding: 12px 16px;
    color: var(--el-text-color-primary);
    background: color-mix(in srgb, var(--el-color-warning) 10%, var(--el-bg-color));
    border-radius: var(--art-radius-md);

    a {
      display: inline-flex;
      gap: 4px;
      align-items: center;
      color: var(--art-primary-text);
      text-decoration: underline;
    }
  }

  .iframe-empty {
    display: flex;
    flex: 1;
    align-items: center;
    justify-content: center;
    min-height: calc(100vh - 180px);
    background: var(--default-box-color);
    border: 1px solid var(--default-border);
    border-radius: 10px;
  }
</style>
