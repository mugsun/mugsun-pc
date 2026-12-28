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
      <!-- KPI Row -->
      <div class="cloud-kpi-grid">
        <div class="cloud-kpi-card">
          <div class="cloud-kpi-card__head">
            <span class="cloud-kpi-card__label">{{ $t('pages.cloud.overview.kpiServices') }}</span>
            <span class="cloud-kpi-card__icon is-primary">
              <ArtSvgIcon icon="ri:server-line" />
            </span>
          </div>
          <div class="cloud-kpi-card__value">{{ overview.serviceCount }}</div>
          <div class="cloud-kpi-card__hint">{{ $t('pages.cloud.overview.kpiServicesHint') }}</div>
        </div>

        <div class="cloud-kpi-card">
          <div class="cloud-kpi-card__head">
            <span class="cloud-kpi-card__label">{{ $t('pages.cloud.overview.kpiInstances') }}</span>
            <span
              class="cloud-kpi-card__icon"
              :class="overview.degradedCount > 0 ? 'is-warning' : 'is-success'"
            >
              <ArtSvgIcon icon="ri:dashboard-line" />
            </span>
          </div>
          <div class="cloud-kpi-card__value">
            {{ overview.healthyCount }}
            <span class="cloud-kpi-card__total">/ {{ overview.instanceCount }}</span>
          </div>
          <div class="cloud-kpi-card__hint">
            {{
              $t('pages.cloud.overview.kpiInstancesHint', {
                reachable: overview.reachableCount,
                degraded: overview.degradedCount
              })
            }}
          </div>
        </div>

        <div class="cloud-kpi-card">
          <div class="cloud-kpi-card__head">
            <span class="cloud-kpi-card__label">{{ $t('pages.cloud.overview.kpiHeap') }}</span>
            <span class="cloud-kpi-card__icon is-primary">
              <ArtSvgIcon icon="ri:cpu-line" />
            </span>
          </div>
          <div class="cloud-kpi-card__value">{{ heapPercentText }}</div>
          <ElProgress
            :percentage="heapPercentValue"
            :show-text="false"
            :stroke-width="6"
            :status="heapPercentValue >= 85 ? 'exception' : heapPercentValue >= 70 ? 'warning' : ''"
            class="cloud-kpi-card__bar"
          />
          <div class="cloud-kpi-card__hint">
            {{
              $t('pages.cloud.overview.kpiHeapHint', {
                used: formatBytes(heapTotals.used),
                max: formatBytes(heapTotals.max)
              })
            }}
          </div>
        </div>

        <div class="cloud-kpi-card">
          <div class="cloud-kpi-card__head">
            <span class="cloud-kpi-card__label">{{ $t('pages.cloud.overview.kpiThreads') }}</span>
            <span class="cloud-kpi-card__icon is-info">
              <ArtSvgIcon icon="ri:database-2-line" />
            </span>
          </div>
          <div class="cloud-kpi-card__value">{{ poolTotals.threads }}</div>
          <div class="cloud-kpi-card__hint">
            {{
              $t('pages.cloud.overview.kpiThreadsHint', {
                active: poolTotals.dbActive,
                max: poolTotals.dbMax
              })
            }}
          </div>
        </div>

        <div class="cloud-kpi-card">
          <div class="cloud-kpi-card__head">
            <span class="cloud-kpi-card__label">{{ $t('pages.cloud.overview.kpiSecurity') }}</span>
            <span
              class="cloud-kpi-card__icon"
              :class="overview.security?.innerConfigured ? 'is-success' : 'is-warning'"
            >
              <ArtSvgIcon icon="ri:shield-keyhole-line" />
            </span>
          </div>
          <div class="cloud-baseline-tags">
            <ElTag
              size="small"
              :type="overview.security?.innerConfigured ? 'success' : 'danger'"
              effect="light"
            >
              {{
                overview.security?.innerConfigured
                  ? $t('pages.cloud.overview.innerOn')
                  : $t('pages.cloud.overview.innerOff')
              }}
            </ElTag>
            <ElTag
              size="small"
              :type="overview.security?.strictAllowlist ? 'success' : 'warning'"
              effect="light"
            >
              {{
                overview.security?.strictAllowlist
                  ? $t('pages.cloud.overview.strictOn')
                  : $t('pages.cloud.overview.strictOff')
              }}
            </ElTag>
            <ElTag
              size="small"
              :type="overview.security?.mtlsEnabled ? 'success' : 'info'"
              effect="light"
            >
              {{
                overview.security?.mtlsEnabled
                  ? $t('pages.cloud.overview.mtlsOn')
                  : $t('pages.cloud.overview.mtlsOff')
              }}
            </ElTag>
          </div>
        </div>
      </div>

      <!-- Charts Row -->
      <div class="cloud-chart-grid">
        <ElCard class="cloud-panel-card" shadow="never">
          <template #header>
            <div class="cloud-card-header">
              <span class="cloud-card-header__title">
                <ArtSvgIcon icon="ri:bar-chart-box-line" />
                {{ $t('pages.cloud.overview.chartHeapTitle') }}
              </span>
            </div>
          </template>
          <div v-if="serviceHeapRows.length > 0" ref="heapChartRef" class="cloud-chart-box" />
          <ArtEmptyState
            v-else
            size="compact"
            scene="empty-chart"
            :title="$t('pages.cloud.overview.chartEmpty')"
          />
        </ElCard>

        <ElCard class="cloud-panel-card" shadow="never">
          <template #header>
            <div class="cloud-card-header">
              <span class="cloud-card-header__title">
                <ArtSvgIcon icon="ri:line-chart-line" />
                {{ $t('pages.cloud.overview.chartHealthTitle') }}
              </span>
            </div>
          </template>
          <div v-if="overview.instanceCount > 0" ref="healthChartRef" class="cloud-chart-box" />
          <ArtEmptyState
            v-else
            size="compact"
            scene="empty-chart"
            :title="$t('pages.cloud.overview.chartEmpty')"
          />
        </ElCard>
      </div>

      <!-- Instance Health Table -->
      <ElCard class="cloud-panel-card" shadow="never">
        <template #header>
          <div class="cloud-card-header">
            <span class="cloud-card-header__title">
              <ArtSvgIcon icon="ri:server-line" />
              {{ $t('pages.cloud.overview.tableTitle') }}
              <ElTag size="small" type="info" effect="plain">{{ filteredInstances.length }}</ElTag>
            </span>
            <div class="cloud-filter-bar">
              <ElSelect
                v-model="filterService"
                clearable
                :placeholder="$t('pages.cloud.overview.filterService')"
                class="cloud-filter-select"
              >
                <ElOption
                  v-for="svc in overview.services"
                  :key="svc.serviceId"
                  :label="svc.serviceId"
                  :value="svc.serviceId"
                />
              </ElSelect>
              <ElSelect
                v-model="filterStatus"
                clearable
                :placeholder="$t('pages.cloud.overview.filterStatus')"
                class="cloud-filter-select"
              >
                <ElOption label="UP" value="UP" />
                <ElOption label="DOWN" value="DOWN" />
                <ElOption label="OUT_OF_SERVICE" value="OUT_OF_SERVICE" />
                <ElOption label="UNREACHABLE" value="UNREACHABLE" />
                <ElOption label="UNKNOWN" value="UNKNOWN" />
              </ElSelect>
              <ElInput
                v-model="filterKeyword"
                clearable
                :placeholder="$t('pages.cloud.overview.filterKeyword')"
                class="cloud-filter-input"
              >
                <template #prefix>
                  <ArtSvgIcon icon="ri:search-line" />
                </template>
              </ElInput>
            </div>
          </div>
        </template>

        <ElTable
          :data="filteredInstances"
          row-key="rowKey"
          stripe
          class="cloud-table"
          :empty-text="$t('pages.cloud.overview.emptyInstances')"
        >
          <ElTableColumn
            prop="serviceId"
            :label="$t('pages.cloud.overview.colService')"
            min-width="160"
            fixed="left"
          >
            <template #default="{ row }">
              <span class="cloud-mono font-semibold">{{ row.serviceId }}</span>
            </template>
          </ElTableColumn>
          <ElTableColumn
            prop="instanceId"
            :label="$t('pages.cloud.overview.colInstance')"
            min-width="170"
            show-overflow-tooltip
          >
            <template #default="{ row }">
              <span class="cloud-mono">{{ row.instanceId }}</span>
            </template>
          </ElTableColumn>
          <ElTableColumn :label="$t('pages.cloud.overview.colEndpoint')" min-width="150">
            <template #default="{ row }">
              <span class="cloud-mono">{{ row.host }}:{{ row.port }}</span>
            </template>
          </ElTableColumn>
          <ElTableColumn prop="lane" :label="$t('pages.cloud.overview.colLane')" width="110">
            <template #default="{ row }">
              <ElTag size="small" :type="row.lane === 'base' ? 'info' : 'warning'" effect="light">
                {{ row.lane }}
              </ElTag>
            </template>
          </ElTableColumn>
          <ElTableColumn :label="$t('pages.cloud.overview.colHealth')" width="136">
            <template #default="{ row }">
              <ElTooltip v-if="row.error || hasComponents(row)" placement="top" :show-after="150">
                <template #content>
                  <div v-if="row.error">{{ row.error }}</div>
                  <div v-if="hasComponents(row)" class="cloud-comp-tooltip">
                    <div class="font-semibold mb-1">{{
                      $t('pages.cloud.overview.componentsLabel')
                    }}</div>
                    <div v-for="(val, key) in row.components" :key="key">
                      {{ key }}: {{ val }}
                    </div>
                  </div>
                </template>
                <ElTag :type="healthTagType(row.healthStatus)" size="small" effect="light">
                  {{ row.healthStatus }}
                </ElTag>
              </ElTooltip>
              <ElTag v-else :type="healthTagType(row.healthStatus)" size="small" effect="light">
                {{ row.healthStatus }}
              </ElTag>
            </template>
          </ElTableColumn>
          <ElTableColumn :label="$t('pages.cloud.overview.colCpu')" width="90" align="right">
            <template #default="{ row }">
              <span class="cloud-num">{{
                formatRatioPercent(row.metrics?.['process.cpu.usage'])
              }}</span>
            </template>
          </ElTableColumn>
          <ElTableColumn :label="$t('pages.cloud.overview.colHeap')" min-width="155" align="right">
            <template #default="{ row }">
              <span class="cloud-num">
                {{ formatBytes(row.metrics?.['jvm.memory.used']) }} /
                {{ formatBytes(row.metrics?.['jvm.memory.max']) }}
              </span>
            </template>
          </ElTableColumn>
          <ElTableColumn :label="$t('pages.cloud.overview.colThreads')" width="84" align="right">
            <template #default="{ row }">
              <span class="cloud-num">{{
                formatMetricInt(row.metrics?.['jvm.threads.live'])
              }}</span>
            </template>
          </ElTableColumn>
          <ElTableColumn :label="$t('pages.cloud.overview.colPool')" width="104" align="right">
            <template #default="{ row }">
              <span class="cloud-num">
                {{ formatMetricInt(row.metrics?.['hikaricp.connections.active']) }} /
                {{ formatMetricInt(row.metrics?.['hikaricp.connections.max']) }}
              </span>
            </template>
          </ElTableColumn>
          <ElTableColumn :label="$t('pages.cloud.overview.colUptime')" width="100" align="right">
            <template #default="{ row }">
              <span class="cloud-num">{{ formatUptime(row.metrics?.['process.uptime']) }}</span>
            </template>
          </ElTableColumn>
          <ElTableColumn
            prop="operation"
            :label="$t('pages.cloud.overview.colActions')"
            width="120"
            fixed="right"
            align="center"
          >
            <template #default="{ row }">
              <ElButton
                link
                type="primary"
                data-gate-action="query"
                :disabled="!row.reachable"
                @click="openLoggerDrawer(row)"
              >
                <ArtSvgIcon icon="ri:terminal-box-line" class="mr-1" />
                {{ $t('pages.cloud.overview.loggersBtn') }}
              </ElButton>
            </template>
          </ElTableColumn>
        </ElTable>
      </ElCard>
    </template>

    <!-- Runtime Log Levels Drawer -->
    <ElDrawer v-model="drawerVisible" size="min(760px, 95vw)" destroy-on-close :title="drawerTitle">
      <div class="cloud-drawer-body">
        <ElAlert
          type="info"
          :closable="false"
          show-icon
          :title="$t('pages.cloud.overview.drawerHint')"
          class="mb-3"
        />

        <div class="cloud-drawer-toolbar">
          <ElInput
            v-model="loggerPrefix"
            clearable
            :placeholder="$t('pages.cloud.overview.prefixPlaceholder')"
            class="cloud-drawer-input"
            @keyup.enter="loadLoggers"
          >
            <template #prefix>
              <ArtSvgIcon icon="ri:search-line" />
            </template>
          </ElInput>
          <ElButton
            type="primary"
            data-gate-action="query"
            :loading="loggersLoading"
            @click="loadLoggers"
          >
            <ArtSvgIcon icon="ri:search-line" class="mr-1" />
            {{ $t('pages.cloud.overview.queryLoggers') }}
          </ElButton>
        </div>

        <div v-if="loggerMeta" class="cloud-drawer-meta">
          <span>{{ $t('pages.cloud.overview.currentFilter') }}:</span>
          <ElTag size="small" type="info" effect="plain">{{ loggerMeta.filter }}</ElTag>
          <span class="cloud-drawer-count">{{ loggers.length }}</span>
        </div>

        <ElAlert
          v-if="loggerError"
          type="error"
          :closable="false"
          show-icon
          :title="loggerError"
          class="mb-3"
        />

        <ElSkeleton v-if="loggersLoading && loggers.length === 0" :rows="6" animated />

        <ElTable
          v-else
          :data="loggers"
          row-key="name"
          stripe
          max-height="560"
          :empty-text="$t('pages.cloud.overview.loggerEmpty')"
        >
          <ElTableColumn
            prop="name"
            :label="$t('pages.cloud.overview.colLoggerName')"
            min-width="240"
            show-overflow-tooltip
          >
            <template #default="{ row }">
              <span class="cloud-mono">{{ row.name }}</span>
            </template>
          </ElTableColumn>
          <ElTableColumn
            :label="$t('pages.cloud.overview.colEffectiveLevel')"
            width="102"
            align="center"
          >
            <template #default="{ row }">
              <ElTag size="small" :type="levelTagType(row.effectiveLevel)" effect="light">
                {{ row.effectiveLevel || '—' }}
              </ElTag>
            </template>
          </ElTableColumn>
          <ElTableColumn
            :label="$t('pages.cloud.overview.colConfiguredLevel')"
            width="102"
            align="center"
          >
            <template #default="{ row }">
              <span class="cloud-mono text-xs">{{ row.configuredLevel || '—' }}</span>
            </template>
          </ElTableColumn>
          <ElTableColumn
            prop="operation"
            :label="$t('pages.cloud.overview.colTargetLevel')"
            width="210"
            align="center"
          >
            <template #default="{ row }">
              <div class="cloud-level-editor">
                <ElSelect v-model="draftLevels[row.name]" size="small" class="cloud-level-select">
                  <ElOption v-for="lvl in selectableLevels" :key="lvl" :label="lvl" :value="lvl" />
                  <ElOption
                    :label="$t('pages.cloud.overview.inheritDefault')"
                    :value="INHERIT_SENTINEL"
                  />
                </ElSelect>
                <ElButton
                  v-perm="'sys:cloud:logger'"
                  link
                  type="primary"
                  data-gate-action="edit"
                  :loading="applyingLogger === row.name"
                  @click="applyLoggerLevel(row)"
                >
                  <ArtSvgIcon icon="ri:check-line" class="mr-1" />
                  {{ $t('pages.cloud.overview.apply') }}
                </ElButton>
              </div>
            </template>
          </ElTableColumn>
        </ElTable>
      </div>
    </ElDrawer>
  </div>
</template>

<script setup lang="ts">
  import { computed, nextTick, onBeforeUnmount, onMounted, reactive, ref, watch } from 'vue'
  import { storeToRefs } from 'pinia'
  import { useI18n } from 'vue-i18n'
  import { ElMessage } from 'element-plus'
  import * as echarts from 'echarts/core'
  import { BarChart, PieChart } from 'echarts/charts'
  import { GridComponent, LegendComponent, TooltipComponent } from 'echarts/components'
  import { CanvasRenderer } from 'echarts/renderers'
  import type { ECharts } from 'echarts/core'
  import { useSettingStore } from '@/store/modules/setting'
  import ArtSvgIcon from '@/components/core/base/art-svg-icon/index.vue'
  import ArtEmptyState from '@/components/core/others/art-empty-state/index.vue'
  import {
    fetchCloudInstanceLoggers,
    fetchCloudOverview,
    updateCloudInstanceLogger,
    type CloudLoggerItem,
    type CloudLoggersResponse,
    type CloudOverview,
    type CloudServiceInstance
  } from '@/api/cloud'
  import { formatBytes, formatRatioPercent, formatUptime, healthTagType } from '../../utils'

  defineOptions({ name: 'CloudOverview' })

  echarts.use([
    BarChart,
    PieChart,
    GridComponent,
    LegendComponent,
    TooltipComponent,
    CanvasRenderer
  ])

  const DEFAULT_LEVELS = ['TRACE', 'DEBUG', 'INFO', 'WARN', 'ERROR', 'OFF']
  const INHERIT_SENTINEL = '__INHERIT__'

  interface InstanceRow extends CloudServiceInstance {
    rowKey: string
  }

  const { t } = useI18n()
  const { isDark } = storeToRefs(useSettingStore())

  const loading = ref(false)
  const loadError = ref('')
  const overview = ref<CloudOverview | null>(null)

  const filterService = ref('')
  const filterStatus = ref('')
  const filterKeyword = ref('')

  const heapChartRef = ref<HTMLElement | null>(null)
  const healthChartRef = ref<HTMLElement | null>(null)
  let heapChart: ECharts | null = null
  let healthChart: ECharts | null = null
  let resizeObserver: ResizeObserver | null = null

  // Drawer state
  const drawerVisible = ref(false)
  const activeInstance = ref<InstanceRow | null>(null)
  const loggerPrefix = ref('')
  const loggersLoading = ref(false)
  const loggerError = ref('')
  const loggerMeta = ref<CloudLoggersResponse | null>(null)
  const loggers = ref<CloudLoggerItem[]>([])
  const draftLevels = reactive<Record<string, string>>({})
  const applyingLogger = ref('')

  const allInstances = computed<InstanceRow[]>(() => {
    if (!overview.value?.services) return []
    const rows: InstanceRow[] = []
    for (const svc of overview.value.services) {
      for (const inst of svc.instances || []) {
        rows.push({
          ...inst,
          rowKey: `${inst.serviceId}::${inst.instanceId}`
        })
      }
    }
    return rows
  })

  const filteredInstances = computed<InstanceRow[]>(() => {
    const kw = filterKeyword.value.trim().toLowerCase()
    return allInstances.value.filter((row) => {
      if (filterService.value && row.serviceId !== filterService.value) return false
      if (
        filterStatus.value &&
        (row.healthStatus || '').toUpperCase() !== filterStatus.value.toUpperCase()
      ) {
        return false
      }
      if (kw) {
        const hay =
          `${row.serviceId} ${row.instanceId} ${row.host}:${row.port} ${row.lane}`.toLowerCase()
        if (!hay.includes(kw)) return false
      }
      return true
    })
  })

  const heapTotals = computed(() => {
    let used = 0
    let max = 0
    for (const inst of allInstances.value) {
      const u = inst.metrics?.['jvm.memory.used']
      const m = inst.metrics?.['jvm.memory.max']
      if (typeof u === 'number' && Number.isFinite(u) && u >= 0) used += u
      if (typeof m === 'number' && Number.isFinite(m) && m > 0) max += m
    }
    return { used, max }
  })

  const heapPercentValue = computed(() => {
    if (heapTotals.value.max <= 0) return 0
    return Math.min(100, Math.round((heapTotals.value.used / heapTotals.value.max) * 100))
  })

  const heapPercentText = computed(() => {
    if (heapTotals.value.max <= 0) return '—'
    return `${((heapTotals.value.used / heapTotals.value.max) * 100).toFixed(1)}%`
  })

  const poolTotals = computed(() => {
    let threads = 0
    let dbActive = 0
    let dbMax = 0
    for (const inst of allInstances.value) {
      const th = inst.metrics?.['jvm.threads.live']
      const act = inst.metrics?.['hikaricp.connections.active']
      const mx = inst.metrics?.['hikaricp.connections.max']
      if (typeof th === 'number' && Number.isFinite(th)) threads += Math.round(th)
      if (typeof act === 'number' && Number.isFinite(act)) dbActive += Math.round(act)
      if (typeof mx === 'number' && Number.isFinite(mx)) dbMax += Math.round(mx)
    }
    return { threads, dbActive, dbMax }
  })

  const serviceHeapRows = computed(() => {
    if (!overview.value?.services) return []
    return overview.value.services
      .map((svc) => {
        let usedBytes = 0
        let maxBytes = 0
        for (const inst of svc.instances || []) {
          const u = inst.metrics?.['jvm.memory.used']
          const m = inst.metrics?.['jvm.memory.max']
          if (typeof u === 'number' && Number.isFinite(u)) usedBytes += u
          if (typeof m === 'number' && Number.isFinite(m) && m > 0) maxBytes += m
        }
        return {
          serviceId: svc.serviceId,
          usedMiB: Number((usedBytes / (1024 * 1024)).toFixed(1)),
          maxMiB: Number((maxBytes / (1024 * 1024)).toFixed(1))
        }
      })
      .filter((r) => r.usedMiB > 0 || r.maxMiB > 0)
  })

  const selectableLevels = computed(() => {
    const avail = loggerMeta.value?.availableLevels?.filter((l) =>
      DEFAULT_LEVELS.includes(l.toUpperCase())
    )
    return avail && avail.length > 0 ? avail : DEFAULT_LEVELS
  })

  const drawerTitle = computed(() => {
    if (!activeInstance.value) return t('pages.cloud.overview.drawerTitle')
    return `${t('pages.cloud.overview.drawerTitle')} · ${activeInstance.value.serviceId} (${activeInstance.value.instanceId})`
  })

  function formatMetricInt(val: number | undefined): string {
    if (typeof val !== 'number' || !Number.isFinite(val)) return '—'
    return String(Math.round(val))
  }

  function formatTime(iso: string): string {
    const d = new Date(iso)
    return Number.isNaN(d.getTime()) ? iso : d.toLocaleString()
  }

  function hasComponents(row: InstanceRow): boolean {
    return Boolean(row.components && Object.keys(row.components).length > 0)
  }

  function levelTagType(level: string | null): 'danger' | 'warning' | 'success' | 'info' {
    const u = (level || '').toUpperCase()
    if (u === 'ERROR' || u === 'OFF') return 'danger'
    if (u === 'WARN') return 'warning'
    if (u === 'INFO') return 'success'
    return 'info'
  }

  function renderHeapChart(): void {
    if (!heapChartRef.value || serviceHeapRows.value.length === 0) return
    if (!heapChart) {
      heapChart = echarts.init(heapChartRef.value)
    }
    const dark = isDark.value
    const textColor = dark ? '#94A3B8' : '#5C667A'
    const splitLine = dark ? 'rgba(255, 255, 255, 0.08)' : '#EDF0F5'
    const primary = dark ? '#5B8AF9' : '#2B5AE0'
    const track = dark ? 'rgba(148, 163, 184, 0.25)' : '#CBD5E1'

    heapChart.setOption({
      tooltip: {
        trigger: 'axis',
        axisPointer: { type: 'shadow' },
        backgroundColor: dark ? '#1E2330' : '#FFFFFF',
        borderColor: dark ? 'rgba(255,255,255,0.12)' : '#E5E9F0',
        textStyle: { color: dark ? '#F1F5F9' : '#1D2129', fontSize: 12 }
      },
      legend: {
        top: 0,
        right: 0,
        textStyle: { color: textColor, fontSize: 12 }
      },
      grid: { top: 36, right: 16, bottom: 28, left: 52 },
      xAxis: {
        type: 'category',
        data: serviceHeapRows.value.map((r) => r.serviceId.replace(/^mugsun-/, '')),
        axisLabel: { color: textColor, fontSize: 11, interval: 0 },
        axisLine: { lineStyle: { color: splitLine } }
      },
      yAxis: {
        type: 'value',
        name: 'MiB',
        nameTextStyle: { color: textColor, fontSize: 11 },
        axisLabel: { color: textColor, fontSize: 11 },
        splitLine: { lineStyle: { color: splitLine } }
      },
      series: [
        {
          name: t('pages.cloud.overview.chartHeapUsed'),
          type: 'bar',
          barMaxWidth: 28,
          data: serviceHeapRows.value.map((r) => r.usedMiB),
          itemStyle: { color: primary, borderRadius: [4, 4, 0, 0] }
        },
        {
          name: t('pages.cloud.overview.chartHeapMax'),
          type: 'bar',
          barMaxWidth: 28,
          data: serviceHeapRows.value.map((r) => r.maxMiB),
          itemStyle: { color: track, borderRadius: [4, 4, 0, 0] }
        }
      ]
    })
  }

  function renderHealthChart(): void {
    if (!healthChartRef.value || !overview.value) return
    if (!healthChart) {
      healthChart = echarts.init(healthChartRef.value)
    }
    const counts = { UP: 0, DOWN: 0, OUT_OF_SERVICE: 0, UNREACHABLE: 0, UNKNOWN: 0 }
    for (const inst of allInstances.value) {
      const s = (inst.healthStatus || 'UNKNOWN').toUpperCase()
      if (s === 'UP') counts.UP++
      else if (s === 'DOWN') counts.DOWN++
      else if (s === 'OUT_OF_SERVICE') counts.OUT_OF_SERVICE++
      else if (s === 'UNREACHABLE') counts.UNREACHABLE++
      else counts.UNKNOWN++
    }
    const dark = isDark.value
    const data = [
      {
        name: t('pages.cloud.overview.healthUp'),
        value: counts.UP,
        itemStyle: { color: dark ? '#34D399' : '#0E9F6E' }
      },
      {
        name: t('pages.cloud.overview.healthDown'),
        value: counts.DOWN,
        itemStyle: { color: dark ? '#F87171' : '#DC2626' }
      },
      {
        name: t('pages.cloud.overview.healthOutOfService'),
        value: counts.OUT_OF_SERVICE,
        itemStyle: { color: dark ? '#FBBF24' : '#D97706' }
      },
      {
        name: t('pages.cloud.overview.healthUnreachable'),
        value: counts.UNREACHABLE,
        itemStyle: { color: dark ? '#FB7185' : '#BE123C' }
      },
      {
        name: t('pages.cloud.overview.healthUnknown'),
        value: counts.UNKNOWN,
        itemStyle: { color: dark ? '#64748B' : '#94A3B8' }
      }
    ].filter((item) => item.value > 0)

    healthChart.setOption({
      tooltip: {
        trigger: 'item',
        backgroundColor: dark ? '#1E2330' : '#FFFFFF',
        borderColor: dark ? 'rgba(255,255,255,0.12)' : '#E5E9F0',
        textStyle: { color: dark ? '#F1F5F9' : '#1D2129', fontSize: 12 }
      },
      legend: {
        bottom: 0,
        icon: 'circle',
        itemWidth: 8,
        itemHeight: 8,
        textStyle: { color: dark ? '#94A3B8' : '#5C667A', fontSize: 12 }
      },
      series: [
        {
          type: 'pie',
          radius: ['52%', '74%'],
          center: ['50%', '44%'],
          avoidLabelOverlap: true,
          itemStyle: {
            borderRadius: 4,
            borderColor: dark ? '#141720' : '#FFFFFF',
            borderWidth: 2
          },
          label: {
            show: true,
            formatter: '{c}',
            color: dark ? '#E2E8F0' : '#1D2129',
            fontSize: 12
          },
          data
        }
      ]
    })
  }

  async function syncCharts(): Promise<void> {
    await nextTick()
    renderHeapChart()
    renderHealthChart()
    heapChart?.resize()
    healthChart?.resize()
  }

  async function loadOverview(): Promise<void> {
    loading.value = true
    loadError.value = ''
    try {
      overview.value = await fetchCloudOverview()
      await syncCharts()
    } catch (err: unknown) {
      loadError.value = err instanceof Error ? err.message : t('pages.cloud.common.loadFailedDesc')
    } finally {
      loading.value = false
    }
  }

  async function openLoggerDrawer(row: InstanceRow): Promise<void> {
    activeInstance.value = row
    loggerPrefix.value = ''
    loggerError.value = ''
    loggers.value = []
    loggerMeta.value = null
    drawerVisible.value = true
    await loadLoggers()
  }

  async function loadLoggers(): Promise<void> {
    if (!activeInstance.value) return
    loggersLoading.value = true
    loggerError.value = ''
    try {
      const res = await fetchCloudInstanceLoggers(
        activeInstance.value.serviceId,
        activeInstance.value.instanceId,
        loggerPrefix.value
      )
      loggerMeta.value = res
      loggers.value = res.loggers || []
      for (const item of loggers.value) {
        draftLevels[item.name] = item.configuredLevel || item.effectiveLevel || 'INFO'
      }
    } catch (err: unknown) {
      loggerError.value =
        err instanceof Error ? err.message : t('pages.cloud.overview.loggerLoadFailed')
    } finally {
      loggersLoading.value = false
    }
  }

  async function applyLoggerLevel(row: CloudLoggerItem): Promise<void> {
    if (!activeInstance.value) return
    const selected = draftLevels[row.name]
    const configuredLevel = selected === INHERIT_SENTINEL ? null : selected
    applyingLogger.value = row.name
    try {
      const res = await updateCloudInstanceLogger(
        activeInstance.value.serviceId,
        activeInstance.value.instanceId,
        { loggerName: row.name, configuredLevel }
      )
      if (res.applied) {
        ElMessage.success(
          configuredLevel
            ? t('pages.cloud.overview.loggerApplied', {
                name: res.loggerName,
                level: res.configuredLevel || configuredLevel
              })
            : t('pages.cloud.overview.loggerInherited', { name: res.loggerName })
        )
        await loadLoggers()
      }
    } catch (err: unknown) {
      ElMessage.error(
        err instanceof Error ? err.message : t('pages.cloud.overview.loggerApplyFailed')
      )
    } finally {
      applyingLogger.value = ''
    }
  }

  watch(isDark, () => {
    void syncCharts()
  })

  watch(
    () => [heapChartRef.value, healthChartRef.value],
    () => {
      resizeObserver?.disconnect()
      if (typeof ResizeObserver !== 'undefined') {
        resizeObserver = new ResizeObserver(() => {
          heapChart?.resize()
          healthChart?.resize()
        })
        if (heapChartRef.value) resizeObserver.observe(heapChartRef.value)
        if (healthChartRef.value) resizeObserver.observe(healthChartRef.value)
      }
    }
  )

  onMounted(() => {
    void loadOverview()
  })

  onBeforeUnmount(() => {
    resizeObserver?.disconnect()
    resizeObserver = null
    heapChart?.dispose()
    healthChart?.dispose()
    heapChart = null
    healthChart = null
  })
</script>

<style scoped lang="scss">
  .cloud-page {
    display: flex;
    flex-direction: column;
    gap: 14px;
    padding: 4px 0 12px;
  }

  .cloud-hero-bar {
    display: flex;
    flex-wrap: wrap;
    gap: 12px 16px;
    align-items: center;
    justify-content: space-between;
    padding: 16px 18px;
    background: var(--default-box-color);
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
    background: var(--default-box-color);
    border: 1px solid var(--art-card-border);
    border-radius: var(--art-radius-lg, 10px);
  }

  .cloud-kpi-grid {
    display: grid;
    grid-template-columns: repeat(auto-fit, minmax(210px, 1fr));
    gap: 14px;
  }

  .cloud-kpi-card {
    display: flex;
    flex-direction: column;
    gap: 8px;
    padding: 16px;
    background: var(--default-box-color);
    border: 1px solid var(--art-card-border);
    border-radius: var(--art-radius-lg, 10px);
    box-shadow: var(--art-card-shadow);
  }

  .cloud-kpi-card__head {
    display: flex;
    gap: 8px;
    align-items: center;
    justify-content: space-between;
  }

  .cloud-kpi-card__label {
    font-size: 12.5px;
    font-weight: 500;
    color: var(--art-gray-600);
  }

  .cloud-kpi-card__icon {
    display: inline-flex;
    align-items: center;
    justify-content: center;
    width: 30px;
    height: 30px;
    font-size: 16px;
    border-radius: var(--art-radius-md, 8px);

    &.is-primary {
      color: var(--art-primary-text, var(--el-color-primary));
      background: color-mix(in srgb, var(--el-color-primary) 12%, transparent);
    }

    &.is-success {
      color: var(--el-color-success);
      background: color-mix(in srgb, var(--el-color-success) 12%, transparent);
    }

    &.is-warning {
      color: var(--el-color-warning);
      background: color-mix(in srgb, var(--el-color-warning) 12%, transparent);
    }

    &.is-info {
      color: var(--art-gray-600);
      background: var(--art-surface-subtle);
    }
  }

  .cloud-kpi-card__value {
    font-size: 24px;
    font-weight: 700;
    font-variant-numeric: tabular-nums;
    line-height: 1.2;
    color: var(--art-gray-900);
  }

  .cloud-kpi-card__total {
    font-size: 15px;
    font-weight: 500;
    color: var(--art-gray-500);
  }

  .cloud-kpi-card__hint {
    font-size: 12px;
    font-variant-numeric: tabular-nums;
    color: var(--art-gray-500);
  }

  .cloud-kpi-card__bar {
    margin: 2px 0;
  }

  .cloud-baseline-tags {
    display: flex;
    flex-wrap: wrap;
    gap: 6px;
    margin-top: 4px;
  }

  .cloud-chart-grid {
    display: grid;
    grid-template-columns: minmax(0, 1.6fr) minmax(280px, 1fr);
    gap: 14px;

    @media (width <= 960px) {
      grid-template-columns: 1fr;
    }
  }

  .cloud-panel-card {
    border: 1px solid var(--art-card-border);
    border-radius: var(--art-radius-lg, 10px);
  }

  .cloud-card-header {
    display: flex;
    flex-wrap: wrap;
    gap: 10px 14px;
    align-items: center;
    justify-content: space-between;
  }

  .cloud-card-header__title {
    display: inline-flex;
    gap: 6px;
    align-items: center;
    font-size: 14px;
    font-weight: 600;
    color: var(--art-gray-900);
  }

  .cloud-chart-box {
    width: 100%;
    height: 268px;
  }

  .cloud-filter-bar {
    display: flex;
    flex-wrap: wrap;
    gap: 8px;
    align-items: center;
  }

  .cloud-filter-select {
    width: 168px;
  }

  .cloud-filter-input {
    width: 220px;
  }

  .cloud-mono {
    font-family: ui-monospace, SFMono-Regular, Menlo, Monaco, Consolas, monospace;
    font-size: 12.5px;
  }

  .cloud-num {
    font-family: ui-monospace, SFMono-Regular, Menlo, Monaco, Consolas, monospace;
    font-size: 12px;
    font-variant-numeric: tabular-nums;
  }

  .cloud-comp-tooltip {
    font-size: 12px;
    line-height: 1.5;
  }

  .cloud-drawer-body {
    display: flex;
    flex-direction: column;
    gap: 10px;
  }

  .cloud-drawer-toolbar {
    display: flex;
    gap: 8px;
    align-items: center;
  }

  .cloud-drawer-input {
    flex: 1;
  }

  .cloud-drawer-meta {
    display: flex;
    gap: 8px;
    align-items: center;
    font-size: 12px;
    color: var(--art-gray-500);
  }

  .cloud-drawer-count {
    font-weight: 600;
    font-variant-numeric: tabular-nums;
    color: var(--art-gray-700);
  }

  .cloud-level-editor {
    display: inline-flex;
    gap: 6px;
    align-items: center;
  }

  .cloud-level-select {
    width: 112px;
  }
</style>
