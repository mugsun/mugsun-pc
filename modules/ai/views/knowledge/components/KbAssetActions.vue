<template>
  <div class="ops">
    <ElButton data-gate-action="query" link type="primary" size="small" @click="emit('view')">
      <ArtSvgIcon icon="ri:eye-line" class="btn-icon" />{{ $t('aiKbDetail.viewSegs') }}
    </ElButton>
    <ElButton
      data-gate-action="edit"
      link
      type="primary"
      size="small"
      :loading="loading"
      :disabled="busy"
      @click="emit('retry')"
    >
      <ArtSvgIcon icon="ri:refresh-line" class="btn-icon" />{{
        $t(failed ? 'c5AiRagOps.asset.retry' : 'aiKbDetail.reseg')
      }}
    </ElButton>
    <ElButton
      data-gate-action="delete"
      link
      type="danger"
      size="small"
      :disabled="busy"
      @click="emit('remove')"
    >
      <ArtSvgIcon icon="ri:delete-bin-line" class="btn-icon" />{{ $t('aiKbDetail.delete') }}
    </ElButton>
  </div>
</template>
<script setup lang="ts">
  import ArtSvgIcon from '@/components/core/base/art-svg-icon/index.vue'
  defineProps<{ loading: boolean; busy: boolean; failed: boolean }>()
  const emit = defineEmits<{ view: []; retry: []; remove: [] }>()
</script>
<style scoped>
  .ops :deep(.el-button + .el-button) {
    margin-left: 0;
  }

  .ops {
    display: flex;
    flex-wrap: wrap;
    gap: 4px;
    align-items: center;
  }
</style>
