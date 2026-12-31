<template>
  <template v-for="(part, index) in parts" :key="index">
    <mark v-if="part.match">{{ part.text }}</mark>
    <template v-else>{{ part.text }}</template>
  </template>
</template>

<script setup lang="ts">
  import { computed } from 'vue'
  import { highlightParts } from './timeline-helpers'
  const props = defineProps<{ text: string; keyword: string }>()
  const parts = computed(() => highlightParts(props.text, props.keyword))
</script>

<style scoped>
  mark {
    color: var(--el-text-color-primary);
    background: var(--el-color-warning-light-7);
    border-radius: 2px;
  }
</style>
