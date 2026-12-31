<template>
  <GenLayout type="layout" :starters="QUICK_STARTERS.layout" :title="$t('aiGen.pageLayout')" />
</template>
<script setup lang="ts">
  import GenLayout from './GenLayout.vue'
  import { QUICK_STARTERS } from './genPrompt'
  defineOptions({ name: 'AiGenLayout' })
</script>
