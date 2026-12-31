<template>
  <GenLayout
    type="marketing"
    :starters="QUICK_STARTERS.marketing"
    :title="$t('aiGen.pageMarketing')"
  />
</template>
<script setup lang="ts">
  import GenLayout from './GenLayout.vue'
  import { QUICK_STARTERS } from './genPrompt'
  defineOptions({ name: 'AiGenMarketing' })
</script>
