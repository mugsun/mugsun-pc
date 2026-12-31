<template>
  <GenLayout type="article" :starters="QUICK_STARTERS.article" :title="$t('aiGen.pageArticle')" />
</template>
<script setup lang="ts">
  import GenLayout from './GenLayout.vue'
  import { QUICK_STARTERS } from './genPrompt'
  defineOptions({ name: 'AiGenArticle' })
</script>
