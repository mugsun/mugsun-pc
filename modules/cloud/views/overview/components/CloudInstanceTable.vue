<template>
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
        min-width="198"
      >
        <template #default="{ row }">
          <div class="cloud-svc-cell">
            <span class="cloud-mono font-semibold">{{ row.serviceId }}</span>
            <ElTag
              size="small"
              :type="isCoreService(row.serviceId) ? 'primary' : 'info'"
              effect="plain"
            >
              {{
                isCoreService(row.serviceId)
                  ? $t('pages.cloud.overview.tierCore')
                  : $t('pages.cloud.overview.tierOptional')
              }}
            </ElTag>
          </div>
        </template>
      </ElTableColumn>
      <ElTableColumn
        prop="instanceId"
        :label="$t('pages.cloud.overview.colInstance')"
        min-width="118"
        show-overflow-tooltip
      >
        <template #default="{ row }">
          <span class="cloud-mono">{{ row.instanceId }}</span>
        </template>
      </ElTableColumn>
      <ElTableColumn :label="$t('pages.cloud.overview.colEndpoint')" min-width="144">
        <template #default="{ row }">
          <span class="cloud-mono cloud-nowrap">{{ row.host }}:{{ row.port }}</span>
        </template>
      </ElTableColumn>
      <ElTableColumn prop="lane" :label="$t('pages.cloud.overview.colLane')" width="68">
        <template #default="{ row }">
          <ElTag size="small" :type="row.lane === 'base' ? 'info' : 'warning'" effect="light">
            {{ row.lane }}
          </ElTag>
        </template>
      </ElTableColumn>
      <ElTableColumn :label="$t('pages.cloud.overview.colHealth')" width="84">
        <template #default="{ row }">
          <ElTooltip
            v-if="row.error || hasComponents(row as InstanceRow)"
            placement="top"
            :show-after="150"
          >
            <template #content>
              <div v-if="row.error">{{ row.error }}</div>
              <div v-if="hasComponents(row as InstanceRow)" class="cloud-comp-tooltip">
                <div class="font-semibold mb-1">{{
                  $t('pages.cloud.overview.componentsLabel')
                }}</div>
                <div v-for="(val, key) in row.components" :key="key"> {{ key }}: {{ val }} </div>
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
      <ElTableColumn :label="$t('c5CloudOpen.health.grade')" min-width="150">
        <template #default="{ row }">
          <ServiceGradeBadge :grade="gradeServiceHealth(row as InstanceRow)" />
          <ElButton
            v-if="extractTraceId(row)"
            type="primary"
            link
            data-gate-action="query"
            class="trace-link"
            @click="traceId = extractTraceId(row)"
            >{{ extractTraceId(row) }}</ElButton
          >
        </template>
      </ElTableColumn>
      <ElTableColumn :label="$t('pages.cloud.overview.colCpu')" width="68" align="right">
        <template #default="{ row }">
          <span class="cloud-num">{{
            formatRatioPercent(row.metrics?.['process.cpu.usage'])
          }}</span>
        </template>
      </ElTableColumn>
      <ElTableColumn :label="$t('pages.cloud.overview.colHeap')" min-width="148" align="right">
        <template #default="{ row }">
          <span class="cloud-num cloud-nowrap">
            {{ formatBytes(row.metrics?.['jvm.memory.used']) }} /
            {{ formatBytes(row.metrics?.['jvm.memory.max']) }}
          </span>
        </template>
      </ElTableColumn>
      <ElTableColumn :label="$t('pages.cloud.overview.colThreads')" width="60" align="right">
        <template #default="{ row }">
          <span class="cloud-num">{{ formatMetricInt(row.metrics?.['jvm.threads.live']) }}</span>
        </template>
      </ElTableColumn>
      <ElTableColumn :label="$t('pages.cloud.overview.colPool')" width="70" align="right">
        <template #default="{ row }">
          <span class="cloud-num cloud-nowrap">
            {{ formatMetricInt(row.metrics?.['hikaricp.connections.active']) }} /
            {{ formatMetricInt(row.metrics?.['hikaricp.connections.max']) }}
          </span>
        </template>
      </ElTableColumn>
      <ElTableColumn :label="$t('pages.cloud.overview.colUptime')" width="78" align="right">
        <template #default="{ row }">
          <span class="cloud-num cloud-nowrap">{{
            formatUptime(row.metrics?.['process.uptime'])
          }}</span>
        </template>
      </ElTableColumn>
      <ElTableColumn
        prop="operation"
        :label="$t('pages.cloud.overview.colActions')"
        width="96"
        align="center"
      >
        <template #default="{ row }">
          <ElTooltip
            :disabled="canManageLoggers(row as InstanceRow)"
            placement="top"
            :show-after="150"
            :content="$t('pages.cloud.overview.loggersUnsupportedAdmin')"
          >
            <span>
              <ElButton
                link
                type="primary"
                data-gate-action="query"
                :disabled="!canManageLoggers(row as InstanceRow) || !row.reachable || stale"
                @click="emit('open', row as InstanceRow)"
              >
                <ArtSvgIcon icon="ri:terminal-box-line" class="mr-1" />
                {{ $t('pages.cloud.overview.loggersBtn') }}
              </ElButton>
            </span>
          </ElTooltip>
        </template>
      </ElTableColumn>
    </ElTable>
  </ElCard>
  <CloudTraceTimeline v-model:trace-id="traceId" />
</template>

<script setup lang="ts">
  import CloudTraceTimeline from './CloudTraceTimeline.vue'
  import ServiceGradeBadge from './ServiceGradeBadge.vue'
  import { extractTraceId } from '../composables/traceLookup'
  import { gradeServiceHealth } from '../composables/serviceHealthGrading'
  import ArtSvgIcon from '@/components/core/base/art-svg-icon/index.vue'

  import { computed, ref, toRef } from 'vue'
  import type { CloudOverview } from '@/api/cloud'
  import { formatBytes, formatRatioPercent, formatUptime, healthTagType } from '../../../utils'
  import {
    canManageLoggers,
    isCoreService,
    type InstanceRow
  } from '../composables/useCloudTopology'

  const props = defineProps<{ overview: CloudOverview; instances: InstanceRow[]; stale: boolean }>()
  const emit = defineEmits<{ open: [row: InstanceRow] }>()
  const allInstances = toRef(props, 'instances')
  const filterService = ref('')
  const filterStatus = ref('')
  const filterKeyword = ref('')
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
  function formatMetricInt(val: number | undefined): string {
    if (typeof val !== 'number' || !Number.isFinite(val)) return '—'
    return String(Math.round(val))
  }
  function hasComponents(row: InstanceRow): boolean {
    return Boolean(row.components && Object.keys(row.components).length > 0)
  }
  const traceId = ref('')
</script>

<style scoped lang="scss">
  @use '../styles/panel';
  @use '../styles/table';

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

  .cloud-comp-tooltip {
    font-size: 12px;
    line-height: 1.5;
  }

  .cloud-svc-cell {
    display: inline-flex;
    flex-wrap: wrap;
    gap: 6px;
    align-items: center;
    max-width: 100%;
    overflow-wrap: anywhere;
    white-space: normal;
  }

  .cloud-nowrap {
    white-space: nowrap;
  }

  @media (width <= 560px) {
    .cloud-filter-bar {
      width: 100%;
      min-width: 0;
    }

    .cloud-filter-select,
    .cloud-filter-input {
      flex: 1 1 150px;
      width: auto;
      min-width: 0;
    }
  }

  .trace-link {
    display: block;
    width: 100%;
    overflow: hidden;
    text-overflow: ellipsis;
    text-align: left;
  }
</style>
