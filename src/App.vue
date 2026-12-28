<template>
  <ElConfigProvider
    size="default"
    :locale="currentElementLocale"
    :z-index="ELEMENT_Z_INDEX"
    :card="{
      shadow: 'never'
    }"
  >
    <ArtNetworkBanner />
    <ArtSessionIdleModal />
    <RouterView></RouterView>
  </ElConfigProvider>
</template>

<script setup lang="ts">
  import { useUserStore } from './store/modules/user'
  import { systemUpgrade } from './utils/sys'
  import { toggleTransition } from './utils/ui/animation'
  import { checkStorageCompatibility } from './utils/storage'
  import { ELEMENT_Z_INDEX, elementLocale, loadElementLocale } from './locales/element'
  import { initializeTheme } from './hooks/core/useTheme'
  import { installElementPlusA11yObserver } from './utils/sys/a11y'
  import { startVersionCheck, stopVersionCheck } from './utils/sys/version-check'
  import ArtNetworkBanner from './components/core/layouts/art-network-banner/index.vue'
  import ArtSessionIdleModal from './components/core/layouts/art-session-idle-modal/index.vue'

  const userStore = useUserStore()
  const { language } = storeToRefs(userStore)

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
