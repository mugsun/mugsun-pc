<template>
  <ElDrawer
    v-model="visible"
    :title="t('pages.system.job.logsTitle')"
    size="min(760px, 100%)"
    destroy-on-close
  >
    <section v-loading="loading" class="run-history">
      <h3 class="job-name">{{ name }}</h3>
      <ArtEmptyState
        v-if="error"
        error
        size="compact"
        :description="t('common.session.loadFailed')"
      >
        <template #actions>
          <ElButton data-gate-action="query" @click="emit('retry')">
            <ArtSvgIcon icon="ri:refresh-line" class="btn-icon" />{{ t('common.session.retry') }}
          </ElButton>
        </template>
      </ArtEmptyState>
      <template v-else-if="logs.length">
        <figure v-if="chart" class="duration-chart">
          <figcaption>
            <strong>{{ t('c6JobOss.job.trend') }}</strong>
            <span>{{ t('c6JobOss.job.samples', { count: chart.count }) }}</span>
          </figcaption>
          <svg
            :viewBox="`-6 -6 ${chartWidth + 12} ${chartHeight + 12}`"
            role="img"
            :aria-label="t('c6JobOss.job.trend')"
          >
            <line
              v-for="y in [0, chartHeight / 2, chartHeight]"
              :key="y"
              x1="0"
              :y1="y"
              :x2="chartWidth"
              :y2="y"
              stroke="var(--el-border-color)"
              stroke-dasharray="4 4"
            />
            <polyline
              :points="chart.points"
              fill="none"
              stroke="currentColor"
              stroke-width="2.5"
              stroke-linejoin="round"
              vector-effect="non-scaling-stroke"
            />
            <circle
              :cx="chart.count === 1 ? chartWidth / 2 : chartWidth"
              :cy="
                chart.max === chart.min
                  ? chartHeight / 2
                  : chartHeight * ((chart.max - chart.latest) / (chart.max - chart.min))
              "
              r="4"
              fill="currentColor"
            />
          </svg>
          <dl class="tabular-nums">
            <div v-for="key in metrics" :key="key">
              <dt>{{ t('c6JobOss.job.' + key) }}</dt>
              <dd>{{ formatMs(chart[key]) }}</dd>
            </div>
          </dl>
        </figure>
        <p v-else class="no-data">{{ t('c6JobOss.job.noSamples') }}</p>
        <ElTable :data="logs" size="small" max-height="480">
          <ElTableColumn
            prop="instanceId"
            :label="t('pages.system.job.instanceId')"
            min-width="144"
            class-name="font-mono-code tabular-nums"
            show-overflow-tooltip
          />
          <ElTableColumn :label="t('pages.system.job.status')" min-width="140">
            <template v-slot:default="{ row }">
              <ElTag :type="instTagType(row.status)">{{ instStatus(row.status) }}</ElTag>
            </template>
          </ElTableColumn>
          <ElTableColumn
            :label="t('pages.system.job.triggerTime')"
            width="168"
            class-name="tabular-nums"
          >
            <template v-slot:default="{ row }">{{ formatTime(row.actualTriggerTime) }}</template>
          </ElTableColumn>
          <ElTableColumn
            :label="t('c6JobOss.job.duration')"
            width="112"
            class-name="tabular-nums"
            show-overflow-tooltip
          >
            <template v-slot:default="{ row }">{{ formatMs(elapsedMs(row)) }}</template>
          </ElTableColumn>
          <ElTableColumn
            prop="result"
            :label="t('pages.system.job.result')"
            min-width="124"
            show-overflow-tooltip
          />
        </ElTable>
      </template>
      <ArtEmptyState
        v-else-if="!loading"
        size="compact"
        :description="t('pages.system.job.emptyLogs')"
      />
    </section>
  </ElDrawer>
</template>

<script setup lang="ts">
  import { computed } from 'vue'
  import { useI18n } from 'vue-i18n'
  import ArtEmptyState from '@/components/core/others/art-empty-state/index.vue'
  import {
    chartHeight,
    chartWidth,
    durationSparkline,
    elapsedMs,
    type JobLog
  } from '../durationSparkline'

  const visible = defineModel<boolean>({ required: true })
  const props = defineProps<{
    name: string
    logs: JobLog[]
    loading: boolean
    error: boolean
    formatTime: (value?: number) => string
  }>()
  const emit = defineEmits<{ retry: [] }>()
  const { t, locale } = useI18n()
  const metrics = ['min', 'avg', 'max', 'latest'] as const
  const chart = computed(() =>
    durationSparkline(
      [...props.logs]
        .sort((a, b) => (a.actualTriggerTime ?? 0) - (b.actualTriggerTime ?? 0))
        .map(elapsedMs)
        .filter((value): value is number => value !== undefined)
    )
  )
  const formatMs = (value?: number) =>
    value == null
      ? '—'
      : t('c6JobOss.job.ms', {
          value: value.toLocaleString(locale.value, { maximumFractionDigits: 1 })
        })

  const statuses: Record<number, string> = {
    1: 'instWaitingDispatch',
    2: 'instWaitingReceive',
    3: 'instRunning',
    4: 'instFailed',
    5: 'instSuccess',
    9: 'instCanceled',
    10: 'instStopped'
  }
  const instStatus = (s?: number) =>
    s == null ? '—' : statuses[s] ? t('pages.system.job.' + statuses[s]) : String(s)
  const instTagType = (s?: number) => {
    if (s === 5) return 'success'
    if (s === 4) return 'danger'
    if (s === 3) return 'warning'
    return 'info'
  }
</script>

<style scoped>
  .run-history {
    min-height: 160px;
  }

  .job-name {
    margin: 0 0 16px;
    overflow-wrap: anywhere;
  }

  .duration-chart {
    padding: 16px;
    margin: 0 0 20px;
    background: var(--el-fill-color-lighter);
    border: 1px solid var(--el-border-color-lighter);
    border-radius: var(--el-border-radius-base);
  }

  figcaption {
    display: flex;
    flex-wrap: wrap;
    gap: 4px 12px;
    justify-content: space-between;
  }

  figcaption span,
  dt,
  .no-data {
    color: var(--el-text-color-regular);
  }

  svg {
    display: block;
    width: 100%;
    margin: 12px 0;
    color: var(--el-color-primary);
  }

  dl {
    display: grid;
    grid-template-columns: repeat(4, minmax(0, 1fr));
    gap: 12px;
    margin: 0;
  }

  dd {
    margin: 4px 0 0;
    font-weight: 600;
    overflow-wrap: anywhere;
  }

  .no-data {
    margin-bottom: 16px;
  }

  @media (width <= 520px) {
    dl {
      grid-template-columns: repeat(2, minmax(0, 1fr));
    }
  }
</style>
