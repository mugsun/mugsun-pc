<template>
  <div class="cloud-page">
    <div class="cloud-hero-bar">
      <div class="cloud-hero-bar__info">
        <div class="cloud-hero-bar__title-row">
          <ArtSvgIcon icon="ri:cloud-line" class="cloud-hero-bar__icon" />
          <h2 class="cloud-hero-bar__title">{{ $t('pages.cloud.overview.title') }}</h2>
          <ElTag
            v-if="overview"
            :type="overview.discoveryAvailable ? 'success' : 'danger'"
            size="small"
            effect="light"
          >
            {{
              overview.discoveryAvailable
                ? $t('pages.cloud.overview.discoveryOn')
                : $t('pages.cloud.overview.discoveryOff')
            }}
          </ElTag>
          <ElTag
            v-if="overview"
            :type="overview.monitorTokenConfigured ? 'success' : 'warning'"
            size="small"
            effect="light"
          >
            {{
              overview.monitorTokenConfigured
                ? $t('pages.cloud.overview.tokenOn')
                : $t('pages.cloud.overview.tokenOff')
            }}
          </ElTag>
        </div>
        <p class="cloud-hero-bar__sub">{{ $t('pages.cloud.overview.subtitle') }}</p>
      </div>
      <div class="cloud-hero-bar__actions">
        <span v-if="overview?.generatedAt" class="cloud-meta-time">
          <ArtSvgIcon icon="ri:time-line" />
          {{ $t('pages.cloud.common.generatedAt') }}: {{ formatTime(overview.generatedAt) }}
        </span>
        <ElButton type="primary" data-gate-action="query" :loading="loading" @click="loadOverview">
          <ArtSvgIcon icon="ri:refresh-line" class="mr-1" />
          {{ $t('pages.cloud.common.refresh') }}
        </ElButton>
      </div>
    </div>

    <ElAlert
      v-if="stale && overview"
      type="warning"
      :closable="false"
      show-icon
      :title="$t('reliability.stale', { time: lastUpdated })"
    >
      <span>{{ loadError || $t('reliability.expired') }}</span>
      <ElButton data-gate-action="query" :loading="loading" link @click="loadOverview">{{
        $t('pages.cloud.common.retry')
      }}</ElButton>
    </ElAlert>
    <ElSkeleton v-if="loading && !overview" :rows="8" animated class="cloud-skeleton-card" />

    <ElCard v-else-if="loadError && !overview" class="art-table-card" shadow="never">
      <ArtEmptyState
        error
        :title="$t('pages.cloud.common.loadFailed')"
        :description="loadError || $t('pages.cloud.common.loadFailedDesc')"
      >
        <template #actions>
          <ElButton type="primary" data-gate-action="query" @click="loadOverview">
            <ArtSvgIcon icon="ri:refresh-line" class="mr-1" />
            {{ $t('pages.cloud.common.retry') }}
          </ElButton>
        </template>
      </ArtEmptyState>
    </ElCard>

    <template v-else-if="overview">
      <CloudHealthCards
        :overview="overview"
        :instances="allInstances"
        :topology-counts="topologyCounts"
      />
      <CloudHealthCharts ref="charts" :overview="overview" :instances="allInstances" />
      <CloudInstanceTable
        :overview="overview"
        :instances="allInstances"
        :stale="stale"
        @open="openLoggerDrawer"
      />
      <CloudOutboxPanel :outbox="outbox" />
    </template>
    <CloudLoggerDrawer ref="loggerDrawer" :stale="stale" />
  </div>
</template>

<script setup lang="ts">
  import { useCloudRefresh } from '../useCloudRefresh'
  import ArtSvgIcon from '@/components/core/base/art-svg-icon/index.vue'
  import ArtEmptyState from '@/components/core/others/art-empty-state/index.vue'

  import { nextTick, ref } from 'vue'
  import { fetchCloudOverview, type CloudOverview } from '@/api/cloud'
  import CloudHealthCards from './components/CloudHealthCards.vue'
  import CloudHealthCharts from './components/CloudHealthCharts.vue'
  import CloudInstanceTable from './components/CloudInstanceTable.vue'
  import CloudOutboxPanel from './components/CloudOutboxPanel.vue'
  import CloudLoggerDrawer from './components/CloudLoggerDrawer.vue'
  import {
    useCloudTopology,
    canManageLoggers,
    type InstanceRow
  } from './composables/useCloudTopology'
  import { useCloudOutbox } from './composables/useCloudOutbox'

  defineOptions({ name: 'CloudOverview' })
  const overview = ref<CloudOverview | null>(null)
  const { allInstances, topologyCounts } = useCloudTopology(overview)
  const outbox = useCloudOutbox()
  const charts = ref<InstanceType<typeof CloudHealthCharts>>()
  const loggerDrawer = ref<InstanceType<typeof CloudLoggerDrawer>>()

  function formatTime(iso: string): string {
    const d = new Date(iso)
    return Number.isNaN(d.getTime()) ? iso : d.toLocaleString()
  }
  const {
    loading,
    loadError,
    stale,
    lastUpdated,
    refresh: loadOverview
  } = useCloudRefresh(
    async () => {
      void outbox.loadOutboxSummary()
      return fetchCloudOverview()
    },
    async (data) => {
      overview.value = data
      // 等待空态切换及旧图表释放。绘制异常仍由同一次刷新标记为过期。
      await nextTick()
      charts.value?.syncCharts()
    }
  )

  async function openLoggerDrawer(row: InstanceRow): Promise<void> {
    if (canManageLoggers(row) && row.reachable && !stale.value) await loggerDrawer.value?.open(row)
  }
</script>

<style scoped lang="scss">
  .cloud-page {
    display: flex;
    flex-direction: column;
    gap: 14px;
    min-width: 0;
    max-width: 100%;
    padding: 4px 0 12px;
    overflow-wrap: anywhere;
  }

  .cloud-hero-bar {
    display: flex;
    flex-wrap: wrap;
    gap: 12px 16px;
    align-items: center;
    justify-content: space-between;
    padding: 16px 18px;
    background: var(--el-bg-color);
    border: 1px solid var(--art-card-border);
    border-radius: var(--art-radius-lg, 10px);
    box-shadow: var(--art-card-shadow);
  }

  .cloud-hero-bar__info {
    display: flex;
    flex-direction: column;
    gap: 4px;
    min-width: 0;
  }

  .cloud-hero-bar__title-row {
    display: flex;
    flex-wrap: wrap;
    gap: 8px;
    align-items: center;
  }

  .cloud-hero-bar__icon {
    font-size: 20px;
    color: var(--art-primary-text, var(--el-color-primary));
  }

  .cloud-hero-bar__title {
    margin: 0;
    font-size: 16px;
    font-weight: 600;
    color: var(--art-gray-900);
  }

  .cloud-hero-bar__sub {
    margin: 0;
    font-size: 12.5px;
    color: var(--art-gray-500);
  }

  .cloud-hero-bar__actions {
    display: flex;
    flex-wrap: wrap;
    gap: 10px;
    align-items: center;
  }

  .cloud-meta-time {
    display: inline-flex;
    gap: 5px;
    align-items: center;
    font-size: 12px;
    font-variant-numeric: tabular-nums;
    color: var(--art-gray-500);
  }

  .cloud-skeleton-card {
    padding: 20px;
    background: var(--el-bg-color);
    border: 1px solid var(--art-card-border);
    border-radius: var(--art-radius-lg, 10px);
  }

  .cloud-hero-bar__actions,
  .cloud-meta-time {
    min-width: 0;
    max-width: 100%;
  }

  @media (width <= 480px) {
    .cloud-hero-bar {
      padding: 12px;
    }

    .cloud-hero-bar__title-row :deep(.el-tag) {
      max-width: 100%;
      height: auto;
      white-space: normal;
    }
  }
</style>
