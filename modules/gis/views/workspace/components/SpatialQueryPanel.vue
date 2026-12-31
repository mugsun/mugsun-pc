<template>
  <div class="gis-feats-head">{{ $t('pages.gis.wsSideQuery') }}</div>
  <ElSelect
    v-model="queryLayerId"
    size="small"
    clearable
    :placeholder="$t('pages.gis.wsQueryLayer')"
    data-test="gis-query-layer"
  >
    <ElOption
      v-for="row in queryableLayers"
      :key="String(row.id)"
      :label="`${row.name} (${row.featureCount})`"
      :value="String(row.id)"
    />
  </ElSelect>
  <div class="gis-query-row">
    <ElButton
      data-gate-action="query"
      size="small"
      :loading="queryBusy"
      data-test="gis-query-bbox"
      @click="runQueryBbox"
    >
      {{ $t('pages.gis.wsQueryView') }}
    </ElButton>
    <ElButton
      data-gate-action="query"
      size="small"
      :loading="queryBusy"
      data-test="gis-query-nearest"
      @click="runQueryNearest"
    >
      {{ $t('pages.gis.wsQueryNearest') }}
    </ElButton>
  </div>
  <div class="gis-query-row">
    <ElInputNumber
      v-model="queryMeters"
      size="small"
      :min="10"
      :max="200000"
      :step="500"
      controls-position="right"
      data-test="gis-query-meters"
    />
    <ElButton
      data-gate-action="query"
      size="small"
      :loading="queryBusy"
      data-test="gis-query-radius"
      @click="runQueryRadius"
    >
      {{ $t('pages.gis.wsQueryRadius') }}
    </ElButton>
  </div>
  <p v-if="queryHint" class="gis-query-hint" data-test="gis-query-hint">
    {{ queryHint }}
  </p>
  <GisSkippedHint :count="querySkipped" />
</template>

<script setup lang="ts">
  import GisSkippedHint from '../../../components/GisSkippedHint.vue'
  import type { useSpatialQuery } from '../composables/useSpatialQuery'
  const props = defineProps<{ query: ReturnType<typeof useSpatialQuery> }>()
  const {
    queryLayerId,
    queryMeters,
    queryBusy,
    queryHint,
    querySkipped,
    queryableLayers,
    runQueryBbox,
    runQueryNearest,
    runQueryRadius
  } = props.query
</script>

<style scoped lang="scss">
  .gis-feats-head {
    display: flex;
    flex-shrink: 0;
    flex-wrap: wrap;
    gap: 8px;
    align-items: center;
    justify-content: space-between;
    margin-bottom: 8px;
    font-size: 13px;
    font-weight: 600;
  }

  .gis-query-row {
    display: flex;
    flex-wrap: wrap;
    gap: 6px;
    align-items: center;

    .el-input-number {
      width: 108px;
    }
  }

  .gis-query-hint {
    margin: 0;
    font-size: 12px;
    line-height: 1.5;
    color: var(--el-text-color-secondary);
  }

  .gis-query-row :deep(.el-button) {
    max-width: 100%;
    height: auto;
    margin-left: 0;
    white-space: normal;
  }

  .gis-query-hint {
    overflow-wrap: anywhere;
  }
</style>
