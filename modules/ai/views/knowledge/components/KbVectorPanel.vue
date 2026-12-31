<template>
  <div class="vec-stats" v-loading="loading">
    <div class="stat"
      ><b>{{ stats.total }}</b
      ><span>{{ $t('aiKbDetail.statTotal') }}</span></div
    >
    <div class="stat ok"
      ><b>{{ stats.success }}</b
      ><span>{{ $t('aiKbDetail.statSuccess') }}</span></div
    >
    <div class="stat warn"
      ><b>{{ stats.pending }}</b
      ><span>{{ $t('aiKbDetail.statPending') }}</span></div
    >
    <div class="stat err"
      ><b>{{ stats.failed }}</b
      ><span>{{ $t('aiKbDetail.statFailed') }}</span></div
    >
  </div>
  <div class="toolbar">
    <ElButton
      data-gate-action="special"
      :disabled="!!acting || loading"
      type="primary"
      :loading="acting === 'start'"
      @click="emit('run', 'start')"
      ><ArtSvgIcon icon="ri:refresh-line" class="btn-icon" />
      {{ $t('aiKbDetail.vecStart') }}
    </ElButton>
    <ElButton
      data-gate-action="special"
      :disabled="!!acting || loading"
      type="warning"
      :loading="acting === 'rebuild'"
      @click="emit('run', 'rebuild')"
      ><ArtSvgIcon icon="ri:flashlight-line" class="btn-icon" />
      {{ $t('aiKbDetail.vecRebuild') }}
    </ElButton>
    <ElButton
      data-gate-action="query"
      :loading="loading"
      :disabled="!!acting"
      @click="emit('refresh')"
      ><ArtSvgIcon icon="ri:refresh-line" class="btn-icon" />{{
        $t('aiKbDetail.refreshStats')
      }}</ElButton
    >
  </div>
  <ElAlert type="info" :closable="false" :title="$t('aiKbDetail.vecTip')" />
</template>

<script setup lang="ts">
  import ArtSvgIcon from '@/components/core/base/art-svg-icon/index.vue'
  defineProps<{
    stats: { total: number; success: number; pending: number; failed: number }
    loading: boolean
    acting: 'start' | 'rebuild' | ''
  }>()
  const emit = defineEmits<{ run: [action: 'start' | 'rebuild']; refresh: [] }>()
</script>

<style scoped>
  .vec-stats {
    display: grid;
    grid-template-columns: repeat(4, minmax(0, 1fr));
    gap: 10px;
    margin-bottom: 12px;
  }

  .stat {
    padding: 12px;
    text-align: center;
    overflow-wrap: anywhere;
    border: 1px solid var(--el-border-color-lighter);
    border-radius: 8px;
  }

  .stat b {
    display: block;
    font-size: 20px;
  }

  .stat span {
    font-size: 12px;
    color: var(--el-text-color-secondary);
  }

  .stat.ok b {
    color: var(--el-color-success);
  }

  .stat.warn b {
    color: var(--el-color-warning);
  }

  .stat.err b {
    color: var(--el-color-danger);
  }

  .toolbar {
    display: flex;
    flex-wrap: wrap;
    gap: 8px;
    margin-bottom: 12px;
  }

  .toolbar :deep(.el-button) {
    margin-left: 0;
  }

  @media (width <= 640px) {
    .vec-stats {
      grid-template-columns: repeat(2, minmax(0, 1fr));
    }

    .toolbar :deep(.el-button) {
      width: 100%;
      height: auto;
      min-height: 32px;
      white-space: normal;
    }
  }
</style>
