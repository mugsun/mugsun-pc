<template>
  <ElConfigProvider
    size="default"
    :locale="locales[language]"
    :z-index="ELEMENT_Z_INDEX"
    :card="{
      shadow: 'never'
    }"
  >
    <RouterView></RouterView>
  </ElConfigProvider>
</template>

<script setup lang="ts">
  import { useUserStore } from './store/modules/user'
  import zh from 'element-plus/es/locale/lang/zh-cn'
  import en from 'element-plus/es/locale/lang/en'
  import { systemUpgrade } from './utils/sys'
  import { toggleTransition } from './utils/ui/animation'
  import { checkStorageCompatibility } from './utils/storage'
  import { ELEMENT_Z_INDEX } from './locales/element'
  import { initializeTheme } from './hooks/core/useTheme'
  import { installElementPlusA11yObserver } from './utils/sys/a11y'

  const userStore = useUserStore()
  const { language } = storeToRefs(userStore)

  const locales = {
    zh: zh,
    en: en
  }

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
  })
</script>
