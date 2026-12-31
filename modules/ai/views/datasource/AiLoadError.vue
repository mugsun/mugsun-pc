<template>
  <ElAlert type="error" :title="$t('common.session.loadFailed')" :closable="false">
    <ElButton data-gate-action="query" :loading="loading" @click="emit('retry')">
      {{ $t('common.session.retry') }}
    </ElButton>
  </ElAlert>
</template>

<script setup lang="ts">
  defineProps<{ loading: boolean }>()
  const emit = defineEmits<{ retry: [] }>()
</script>
