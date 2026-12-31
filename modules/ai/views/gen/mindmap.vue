<template>
  <GenLayout type="mindmap" :starters="QUICK_STARTERS.mindmap" :title="$t('aiGen.pageMindmap')" />
</template>
<script setup lang="ts">
  import GenLayout from './GenLayout.vue'
  import { QUICK_STARTERS } from './genPrompt'
  defineOptions({ name: 'AiGenMindmap' })
</script>
