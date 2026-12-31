<template>
  <div class="log-actions">
    <ElButton
      v-for="preset in LOG_TIME_PRESETS"
      :key="preset"
      data-gate-action="query"
      size="small"
      :aria-label="t('c6LogsSec.logs.' + preset)"
      :title="t('c6LogsSec.logs.' + preset)"
      @click="applyPreset(preset)"
      >{{ preset }}</ElButton
    >
    <ElButton
      data-gate-action="export"
      v-perm="permission"
      size="small"
      :disabled="loading || !rows.length || !csvColumns.length"
      @click="exportRowsToCsv(filename, csvColumns, rows)"
    >
      <ArtSvgIcon icon="ri:download-fill" class="btn-icon" />
      {{ t('c6LogsSec.logs.exportPage') }}
    </ElButton>
  </div>
</template>

<script setup lang="ts">
  import { computed } from 'vue'
  import { useI18n } from 'vue-i18n'
  import ArtSvgIcon from '@/components/core/base/art-svg-icon/index.vue'
  import type { ColumnOption } from '@/types/component'
  import {
    LOG_TIME_PRESETS,
    buildTimeRangePreset,
    exportRowsToCsv,
    type LogTimePreset
  } from './logWorkbenchUtils'

  const props = defineProps<{
    filename: string
    permission: string
    columns?: readonly Pick<ColumnOption, 'prop' | 'label' | 'checked' | 'visible' | 'type'>[]
    rows: readonly Record<string, unknown>[]
    loading: boolean
  }>()
  const range = defineModel<string[]>()
  const emit = defineEmits<{ apply: [] }>()
  const { t } = useI18n()
  function applyPreset(preset: LogTimePreset) {
    range.value = buildTimeRangePreset(preset)
    emit('apply')
  }

  // 仅导出当前页可见的数据列，不遍历响应对象中的详情、堆栈或其他隐藏字段。
  const csvColumns = computed(() =>
    (props.columns ?? []).flatMap(({ prop, label, checked, visible, type }) =>
      !type && prop && label && (visible ?? checked ?? true) && prop !== 'operation'
        ? [{ key: prop, label }]
        : []
    )
  )
</script>

<style scoped>
  .log-actions {
    display: flex;
    flex-wrap: wrap;
    gap: 4px;
    align-items: center;
    max-width: 100%;
  }

  .log-actions .el-button {
    min-height: 28px;
    margin: 0;
  }
</style>
