<!-- 全局组件 -->
<template>
  <component
    v-for="componentConfig in enabledComponents"
    :key="componentConfig.key"
    :is="componentConfig.component"
  />
  <ArtShortcutDialog />
</template>

<script setup lang="ts">
  import { defineAsyncComponent } from 'vue'
  import { getEnabledGlobalComponents } from '@/config/modules/component'
  const ArtShortcutDialog = defineAsyncComponent(
    () => import('@/components/core/layouts/art-shortcut-dialog/index.vue')
  )
  defineOptions({ name: 'ArtGlobalComponent' })
  const enabledComponents = computed(() => getEnabledGlobalComponents())
</script>
