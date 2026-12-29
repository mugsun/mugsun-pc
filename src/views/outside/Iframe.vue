<template>
  <div class="iframe-page box-border w-full h-full" v-loading="isLoading">
    <iframe
      v-if="iframeUrl"
      ref="iframeRef"
      :src="iframeUrl"
      frameborder="0"
      class="w-full h-full min-h-[calc(100vh-120px)] border-none"
      @load="handleIframeLoad"
      @error="handleIframeLoad"
    ></iframe>
    <div v-else class="iframe-empty">
      <ArtEmptyState scene="empty-data" :description="$t('pages.outside.emptyLink')">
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
  import ArtEmptyState from '@/components/core/others/art-empty-state/index.vue'
  import { IframeRouteManager } from '@/router/core'

  defineOptions({ name: 'IframeView' })

  const route = useRoute()
  const router = useRouter()
  const isLoading = ref(false)
  const iframeUrl = ref('')
  const iframeRef = ref<HTMLIFrameElement | null>(null)

  const resolveSafeIframeUrl = (raw?: unknown): string => {
    const trimmed = typeof raw === 'string' ? raw.trim() : ''
    if (!trimmed || !/^https?:\/\//i.test(trimmed)) return ''
    return trimmed
  }

  const syncIframeUrl = (): void => {
    const iframeRoute = IframeRouteManager.getInstance().findByPath(route.path)
    const nextUrl = resolveSafeIframeUrl(iframeRoute?.meta?.link || route.meta?.link)
    iframeUrl.value = nextUrl
    isLoading.value = Boolean(nextUrl)
  }

  const handleIframeLoad = (): void => {
    isLoading.value = false
  }

  const goHome = (): void => {
    router.push('/')
  }

  watch(() => route.fullPath, syncIframeUrl, { immediate: true })
</script>

<style lang="scss" scoped>
  .iframe-page {
    display: flex;
    flex-direction: column;
    min-height: calc(100vh - 120px);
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
