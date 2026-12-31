<template>
  <GenLayout type="svg" :starters="QUICK_STARTERS.svg" :title="$t('aiGen.pageSvg')" />
</template>
<script setup lang="ts">
  import GenLayout from './GenLayout.vue'
  import { QUICK_STARTERS } from './genPrompt'
  defineOptions({ name: 'AiGenSvg' })
</script>
