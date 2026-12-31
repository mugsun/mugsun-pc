<template>
  <GenLayout type="poster" :starters="QUICK_STARTERS.poster" :title="$t('aiGen.pagePoster')" />
</template>
<script setup lang="ts">
  import GenLayout from './GenLayout.vue'
  import { QUICK_STARTERS } from './genPrompt'
  defineOptions({ name: 'AiGenPoster' })
</script>
