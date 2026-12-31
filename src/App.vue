<template>
  <ElConfigProvider
    size="default"
    :locale="currentElementLocale"
    :z-index="ELEMENT_Z_INDEX"
    :card="{
      shadow: 'never'
    }"
  >
    <div v-if="showDemoBanner" class="ms-demo-banner" role="status">
      <span class="ms-demo-banner__text">
        {{ $t('pages.auth.login.demoBannerText') }}
        <a
          class="ms-demo-banner__link"
          href="https://mugsun.com/guide/getting-started"
          target="_blank"
          rel="noopener noreferrer"
        >
          {{ $t('pages.auth.login.demoBannerLink') }}
        </a>
      </span>
      <button
        type="button"
        class="ms-demo-banner__close"
        :aria-label="$t('pages.auth.login.demoBannerClose')"
        @click="dismissDemoBanner"
      >
        ×
      </button>
    </div>
    <ArtNetworkBanner />
    <ArtSessionIdleModal />
    <RouterView></RouterView>
  </ElConfigProvider>
</template>

<script setup lang="ts">
  import { defineAsyncComponent } from 'vue'
  import { useUserStore } from './store/modules/user'
  import { systemUpgrade } from './utils/sys'
  import { toggleTransition } from './utils/ui/animation'
  import { checkStorageCompatibility } from './utils/storage'
  import { ELEMENT_Z_INDEX, elementLocale, loadElementLocale } from './locales/element'
  import { initializeTheme } from './hooks/core/useTheme'
  import { installElementPlusA11yObserver } from './utils/sys/a11y'
  import { startVersionCheck, stopVersionCheck } from './utils/sys/version-check'
  import { getDemoConfig } from './utils/sys/demo'

  const ArtNetworkBanner = defineAsyncComponent(
    () => import('./components/core/layouts/art-network-banner/index.vue')
  )
  const ArtSessionIdleModal = defineAsyncComponent(
    () => import('./components/core/layouts/art-session-idle-modal/index.vue')
  )

  const userStore = useUserStore()
  const { language } = storeToRefs(userStore)

  const { enabled: isDemoMode } = getDemoConfig()
  const demoBannerDismissed = ref(false)
  const showDemoBanner = computed(() => isDemoMode && !demoBannerDismissed.value)
  const dismissDemoBanner = () => {
    demoBannerDismissed.value = true
  }

  const currentElementLocale = computed(() => elementLocale(language.value))

  watch(
    language,
    (lang) => {
      void loadElementLocale(lang)
    },
    { immediate: true }
  )

  watchEffect(() => {
    if (typeof document !== 'undefined') {
      document.documentElement.lang = language.value === 'en' ? 'en' : 'zh-CN'
    }
  })

  onBeforeMount(() => {
    toggleTransition(true)
    initializeTheme()
  })

  onMounted(() => {
    checkStorageCompatibility()
    toggleTransition(false)
    systemUpgrade()
    installElementPlusA11yObserver()
    userStore.initTabSync()
    startVersionCheck()
  })

  onUnmounted(() => {
    stopVersionCheck()
  })
</script>

<style scoped>
  .ms-demo-banner {
    position: fixed;
    right: 16px;
    bottom: 12px;
    z-index: 9999;
    display: flex;
    gap: 10px;
    align-items: center;
    max-width: min(560px, calc(100vw - 32px));
    padding: 6px 12px;
    font-size: 12px;
    line-height: 1.4;
    color: var(--el-text-color-regular);
    background: var(--el-bg-color-overlay);
    border: 1px solid var(--el-color-primary-light-5);
    border-radius: 999px;
    box-shadow: var(--el-box-shadow-light);
  }

  .ms-demo-banner__text {
    overflow: hidden;
    text-overflow: ellipsis;
    white-space: nowrap;
  }

  .ms-demo-banner__link {
    margin-left: 4px;
    font-weight: 500;
    color: var(--el-color-primary);
    text-decoration: none;
  }

  .ms-demo-banner__link:hover {
    text-decoration: underline;
  }

  .ms-demo-banner__close {
    flex-shrink: 0;
    padding: 0 4px;
    font-size: 15px;
    line-height: 1;
    color: var(--el-text-color-secondary);
    cursor: pointer;
    background: transparent;
    border: none;
  }

  .ms-demo-banner__close:hover {
    color: var(--el-text-color-primary);
  }
</style>
