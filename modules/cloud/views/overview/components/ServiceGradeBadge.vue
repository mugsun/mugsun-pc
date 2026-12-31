<template>
  <ElTooltip :disabled="!reasons" :content="reasons" placement="top">
    <ElTag size="small" :type="grade.type" :aria-label="reasons || undefined">
      {{ t('c5CloudOpen.health.' + grade.level) }}
    </ElTag>
  </ElTooltip>
  <span v-if="details && reasons" class="reason">{{ reasons }}</span>
</template>
<script setup lang="ts">
  import { computed } from 'vue'
  import { useI18n } from 'vue-i18n'
  import type { ServiceGrade } from '../composables/serviceHealthGrading'
  const props = defineProps<{ grade: ServiceGrade; details?: boolean }>()
  const { t } = useI18n()
  const reasons = computed(() =>
    props.grade.reasons
      .map(({ signal, value }) => t('c5CloudOpen.health.' + signal, { value }))
      .join(' · ')
  )
</script>
<style scoped>
  .reason {
    margin-inline-start: 8px;
    color: var(--el-text-color-regular);
  }
</style>
