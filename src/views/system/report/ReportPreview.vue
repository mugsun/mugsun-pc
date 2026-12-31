<template>
  <ElDialog
    v-model="previewVisible"
    :title="$t('pages.system.report.previewTitle', { name: previewName })"
    width="min(880px, 94vw)"
    align-center
    destroy-on-close
    class="report-preview-dialog"
    :close-on-click-modal="false"
  >
    <ArtEmptyState
      v-if="!previewCharts.length"
      error
      size="compact"
      :description="t('pages.system.report.invalidConfig')"
    />
    <template v-else>
      <details class="query-panel" :open="queryFields.length > 2 || !query.valid || undefined">
        <summary>{{ t('c5LowcodeGen.report.filters') }}</summary>
        <div class="query-fields">
          <div v-for="(field, i) in queryFields" :key="i" class="query-item">
            <label v-if="i < 2" :for="'report-' + field.name">{{
              t('c5LowcodeGen.report.' + field.name)
            }}</label>
            <template v-else>
              <ElInput
                v-model="field.name"
                :aria-label="t('c5LowcodeGen.report.name')"
                :placeholder="t('c5LowcodeGen.report.name')"
              />
              <ElSelect v-model="field.type" :aria-label="t('c5LowcodeGen.report.type')">
                <ElOption
                  v-for="kind in fieldTypes"
                  :key="kind"
                  :value="kind"
                  :label="t('c5LowcodeGen.report.' + kind)"
                />
              </ElSelect>
            </template>
            <ElInput
              v-model="field.value"
              :type="field.type === 'date' ? 'date' : 'text'"
              :id="i < 2 ? 'report-' + field.name : undefined"
              :aria-label="field.name || t('c5LowcodeGen.report.value')"
              :placeholder="t('c5LowcodeGen.report.value')"
              @keyup.enter="emit('run')"
            />
            <template v-if="i >= 2">
              <ElCheckbox v-model="field.required">{{
                t('c5LowcodeGen.report.required')
              }}</ElCheckbox>
              <ElButton data-gate-ignore="shell" link @click="omitField(i)">{{
                t('pages.system.report.remove')
              }}</ElButton>
            </template>
            <span v-if="query.errors[i]" class="query-error" role="alert">{{
              t('c5LowcodeGen.query.' + query.errors[i])
            }}</span>
          </div>
        </div>
        <div class="query-actions">
          <ElButton data-gate-ignore="shell" @click="appendField">{{
            t('c5LowcodeGen.report.append')
          }}</ElButton>
          <ElButton data-gate-action="query" @click="emit('reset')">{{
            t('common.reset')
          }}</ElButton>
          <ElButton
            data-gate-action="query"
            type="primary"
            :disabled="!query.valid"
            @click="emit('run')"
            >{{ t('pages.system.report.search') }}</ElButton
          >
        </div>
      </details>
      <p class="dashboard-summary" role="status">
        {{
          t('pages.system.report.completeness', {
            ready: readyCount,
            total: previewCharts.length
          })
        }}
      </p>
      <div class="dashboard-grid">
        <div
          v-for="(c, idx) in previewCharts"
          :key="idx"
          class="dashboard-cell"
          :data-state="c.status"
          :aria-busy="c.status === 'loading'"
        >
          <div class="dashboard-title">
            <span>{{ c.title || c.dataset }}</span>
            <ElTag
              v-if="c.duration != null && (c.status === 'ready' || c.status === 'empty')"
              size="small"
              type="info"
              class="query-stats"
              >{{ t('c5LowcodeGen.report.stats', { rows: c.data.length, ms: c.duration }) }}</ElTag
            >
            <ElButton
              v-if="c.status === 'ready' && c.data.length"
              data-gate-action="export"
              size="small"
              @click="emit('download', idx)"
              >{{ t('c5LowcodeGen.report.csv') }}</ElButton
            >
          </div>
          <ElSkeleton v-if="c.status === 'loading'" animated :rows="4" />
          <ArtEmptyState
            v-else-if="c.status === 'error'"
            error
            size="compact"
            :description="t(c.errorKey)"
          >
            <template #actions>
              <ElButton data-gate-action="query" size="small" @click="emit('retry', idx)">
                {{ t('common.session.retry') }}
              </ElButton>
            </template>
          </ArtEmptyState>
          <ArtEmptyState
            v-else-if="c.status === 'empty'"
            scene="empty-chart"
            size="compact"
            :description="t('pages.system.report.emptyDataset')"
          />
          <ReportChart
            v-else-if="previewVisible && c.status === 'ready'"
            :item="c"
            @failed="emit('failed', idx)"
          />
          <p v-if="c.updatedAt" class="dashboard-updated">
            {{
              t('pages.system.report.updatedAt', {
                time: new Date(c.updatedAt).toLocaleTimeString(locale)
              })
            }}
          </p>
        </div>
      </div>
    </template>
  </ElDialog>
</template>

<script setup lang="ts">
  import { computed } from 'vue'
  import { useI18n } from 'vue-i18n'
  import ArtEmptyState from '@/components/core/others/art-empty-state/index.vue'
  import ReportChart from './ReportChart.vue'
  import type { PreviewChart } from './reportChart'
  import type { QueryField, validateQuery } from './reportExportHelper'

  const { t, locale } = useI18n()
  const props = defineProps<{
    previewName: string
    previewCharts: PreviewChart[]
    query: ReturnType<typeof validateQuery>
  }>()
  const emit = defineEmits<{
    run: []
    reset: []
    retry: [index: number]
    download: [index: number]
    failed: [index: number]
  }>()
  const previewVisible = defineModel<boolean>({ required: true })
  const queryFields = defineModel<QueryField[]>('fields', { required: true })
  const readyCount = computed(
    () =>
      props.previewCharts.filter((chart) => chart.status === 'ready' || chart.status === 'empty')
        .length
  )
  const fieldTypes = ['text', 'number', 'date'] as const
  const appendField = () => {
    queryFields.value.push({ name: '', value: '', type: 'text', required: true })
  }
  const omitField = (index: number) => {
    if (index >= 2) queryFields.value.splice(index, 1)
  }
</script>

<style scoped>
  .dashboard-grid {
    display: grid;
    grid-template-columns: repeat(2, 1fr);
    gap: 16px;
  }

  @media (width <= 768px) {
    .dashboard-grid {
      grid-template-columns: 1fr;
    }
  }

  .dashboard-summary,
  .dashboard-updated {
    margin: 8px 0;
    font-size: 13px;
    color: var(--el-text-color-regular);
  }

  .dashboard-cell {
    min-width: 0;
    padding: 8px;
    overflow-wrap: anywhere;
    border: 1px solid var(--el-border-color-light);
    border-radius: 8px;
  }

  .query-panel {
    padding: 12px;
    background: var(--el-fill-color-light);
    border-radius: 8px;
  }

  .query-panel summary {
    font-weight: 600;
    cursor: pointer;
  }

  .query-fields {
    display: grid;
    grid-template-columns: repeat(auto-fit, minmax(min(100%, 280px), 1fr));
    gap: 12px;
    margin: 12px 0;
  }

  .query-item,
  .query-actions,
  .dashboard-title {
    display: flex;
    flex-wrap: wrap;
    gap: 8px;
    align-items: center;
  }

  .query-item > :deep(.el-input),
  .query-item > :deep(.el-select) {
    flex: 1 1 120px;
    min-width: 0;
  }

  .query-error {
    flex-basis: 100%;
    color: var(--el-color-danger);
  }

  .query-actions :deep(.el-button + .el-button) {
    margin-left: 0;
  }

  .dashboard-title {
    justify-content: space-between;
    margin-bottom: 6px;
    font-weight: 600;
    text-align: center;
  }
</style>
