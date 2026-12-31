<template>
  <GenLayout type="product" :starters="QUICK_STARTERS.product" :title="$t('aiGen.pageProduct')" />
</template>
<script setup lang="ts">
  import GenLayout from './GenLayout.vue'
  import { QUICK_STARTERS } from './genPrompt'
  defineOptions({ name: 'AiGenProduct' })
</script>
