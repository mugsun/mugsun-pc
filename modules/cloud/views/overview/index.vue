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
        <div class="cloud-poll-status" role="status">
          <ElTag size="small" round :type="pollState === 'running' ? 'success' : 'info'">
            {{ $t('c6CloudCi.poll.' + pollState, { seconds: POLL_INTERVAL / 1000 }) }}
          </ElTag>
          <span class="cloud-meta-time">
            <ArtSvgIcon icon="ri:time-line" />
            {{ $t('c6CloudCi.poll.updated', { time: lastUpdated }) }}
          </span>
        </div>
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
        <ElButton
          data-gate-action="toggle"
          :aria-pressed="manuallyPaused"
          @click="manuallyPaused = !manuallyPaused"
        >
          <ArtSvgIcon
            :icon="manuallyPaused ? 'ri:play-circle-line' : 'ri:timer-line'"
            class="mr-1"
          />
          {{ $t(manuallyPaused ? 'c6CloudCi.poll.resume' : 'c6CloudCi.poll.pause') }}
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
      <ElButton data-gate-action="query" :loading="loading" link @click="loadOverview">
        <ArtSvgIcon icon="ri:refresh-line" class="mr-1" />
        {{ $t('pages.cloud.common.retry') }}
      </ElButton>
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
      <CloudHealthCharts
        :overview="overview"
        :instances="allInstances"
        :error="loadError"
        :loading="loading"
        @retry="loadOverview"
      />
      <CloudInstanceTable
        :overview="overview"
        :instances="allInstances"
        :stale="stale"
        @open="openLoggerDrawer"
      />
      <CloudOutboxPanel :outbox="outbox" />
    </template>
    <CloudLoggerDrawer ref="loggerDrawer" :stale="stale" :last-success="lastSuccess" />
  </div>
</template>

<script setup lang="ts">
  import { useCloudRefresh } from '../useCloudRefresh'
  import ArtSvgIcon from '@/components/core/base/art-svg-icon/index.vue'
  import ArtEmptyState from '@/components/core/others/art-empty-state/index.vue'

  import {
    computed,
    onActivated,
    onDeactivated,
    onMounted,
    onScopeDispose,
    ref,
    shallowRef,
    watch
  } from 'vue'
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
  const loggerDrawer = ref<InstanceType<typeof CloudLoggerDrawer>>()

  function formatTime(iso: string): string {
    const d = new Date(iso)
    return Number.isNaN(d.getTime()) ? iso : d.toLocaleString()
  }
  const POLL_INTERVAL = 30_000
  const manuallyPaused = ref(false)
  function pageHidden() {
    return (
      typeof document !== 'undefined' && (document.hidden || document.visibilityState === 'hidden')
    )
  }
  const hidden = ref(pageHidden())
  const active = ref(true)
  const pollState = computed(() => {
    if (manuallyPaused.value) return 'paused'
    return hidden.value || !active.value ? 'hidden' : 'running'
  })

  async function requestOverview() {
    void outbox.loadOutboxSummary()
    return fetchCloudOverview()
  }

  // useCloudRefresh 在挂载和缓存页重新激活时也会主动刷新。暂停期间延后这次请求，
  // 手动刷新可单次放行，仍由原 composable 统一维护过期、错误和最后成功时间。
  const deferred = shallowRef<{ start: () => void; cancel: () => void }>()
  function fetchWhenRunning(): Promise<CloudOverview> {
    if (pollState.value === 'running') return requestOverview()
    return new Promise((resolve, reject) => {
      deferred.value = {
        start() {
          deferred.value = undefined
          resolve(requestOverview())
        },
        cancel: reject
      }
    })
  }
  const {
    loading: fetching,
    loadError,
    stale,
    lastUpdated,
    lastSuccess,
    refresh
  } = useCloudRefresh(fetchWhenRunning, (data) => {
    overview.value = data
  })
  const loading = computed(() => fetching.value && !deferred.value)

  function loadOverview() {
    if (!fetching.value) void refresh()
    deferred.value?.start()
  }

  // 上次请求结束后才开始计时。切回前台时按快照年龄补齐剩余间隔，失败后避免紧密重试。
  const canPoll = computed(() => pollState.value === 'running')
  watch(
    [canPoll, fetching],
    ([enabled, busy], [wasEnabled], onCleanup) => {
      if (!enabled) return
      if (deferred.value) {
        deferred.value.start()
        return
      }
      if (busy) return
      const age = Math.max(0, Date.now() - (lastSuccess.value ?? 0))
      if (!wasEnabled && (stale.value || lastSuccess.value == null || age >= POLL_INTERVAL)) {
        void refresh()
        return
      }
      const delay = wasEnabled ? POLL_INTERVAL : POLL_INTERVAL - age
      const timer = setTimeout(() => {
        if (canPoll.value && !pageHidden() && !fetching.value) void refresh()
      }, delay)
      onCleanup(() => clearTimeout(timer))
    },
    { flush: 'sync' }
  )

  function syncVisibility() {
    hidden.value = pageHidden()
  }
  onMounted(() => {
    document.addEventListener('visibilitychange', syncVisibility)
    syncVisibility()
  })
  onDeactivated(() => {
    active.value = false
  })
  onActivated(() => {
    syncVisibility()
    active.value = true
  })
  onScopeDispose(() => {
    if (typeof document !== 'undefined')
      document.removeEventListener('visibilitychange', syncVisibility)
    deferred.value?.cancel()
    deferred.value = undefined
  })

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

    :deep(.el-button + .el-button) {
      margin-left: 0;
    }
  }

  .cloud-poll-status {
    display: flex;
    flex-wrap: wrap;
    gap: 4px 8px;
    align-items: center;
    margin-top: 4px;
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
