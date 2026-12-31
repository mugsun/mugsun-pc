<template>
  <section class="cloud-fleet" :aria-label="$t('c6CloudCi.fleet.title')">
    <strong>{{ $t('c6CloudCi.fleet.title') }}</strong>
    <ElTag round type="success">
      {{ $t('c6CloudCi.fleet.healthy', { count: fleet.healthy }) }}
    </ElTag>
    <ElTag round :type="fleet.offline ? 'danger' : 'info'">
      {{ $t('c6CloudCi.fleet.offline', { count: fleet.offline }) }}
    </ElTag>
    <ElTag round :type="fleet.degraded ? 'warning' : 'info'">
      {{ $t('c6CloudCi.fleet.degraded', { count: fleet.degraded }) }}
    </ElTag>
    <ElTag round :type="fleet.alerts ? 'warning' : 'info'">
      {{ $t('c6CloudCi.fleet.alerts', { count: fleet.alerts }) }}
    </ElTag>
  </section>
  <div class="cloud-kpi-grid">
    <div class="cloud-kpi-card">
      <div class="cloud-kpi-card__head">
        <span class="cloud-kpi-card__label">{{ $t('pages.cloud.overview.kpiServices') }}</span>
        <span class="cloud-kpi-card__icon is-primary">
          <ArtSvgIcon icon="ri:server-line" />
        </span>
      </div>
      <div class="cloud-kpi-card__value">{{ overview.serviceCount }}</div>
      <div class="cloud-kpi-card__hint">
        {{
          $t('pages.cloud.overview.kpiTopologyHint', {
            core: topologyCounts.core,
            optional: topologyCounts.optional
          })
        }}
      </div>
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
</template>

<script setup lang="ts">
  import ArtSvgIcon from '@/components/core/base/art-svg-icon/index.vue'

  import { computed, toRef } from 'vue'
  import type { CloudOverview } from '@/api/cloud'
  import type { InstanceRow } from '../composables/useCloudTopology'
  import { gradeServiceHealth } from '../composables/serviceHealthGrading'
  import { formatBytes } from '../../../utils'

  const props = defineProps<{
    overview: CloudOverview
    instances: InstanceRow[]
    topologyCounts: { core: number; optional: number }
  }>()
  const allInstances = toRef(props, 'instances')
  const fleet = computed(() => {
    const counts = { healthy: 0, offline: 0, degraded: 0, alerts: 0 }
    // 可用性按服务互斥计数，指标告警按实例和指标单独累计。
    for (const service of props.overview.services || []) {
      const instances = service.instances || []
      let online = 0
      let healthy = 0
      for (const instance of instances) {
        const status = instance.healthStatus?.trim().toUpperCase()
        if (instance.reachable && status !== 'UNREACHABLE') {
          online++
          if (status === 'UP' || status === 'HEALTHY') healthy++
        }
        for (const { signal } of gradeServiceHealth(instance).reasons) {
          if (signal !== 'unreachable' && signal !== 'status') counts.alerts++
        }
      }
      if (!online) counts.offline++
      else if (healthy === instances.length) counts.healthy++
      else counts.degraded++
    }
    return counts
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
</script>

<style scoped lang="scss">
  .cloud-fleet {
    display: flex;
    flex-wrap: wrap;
    gap: 8px;
    align-items: center;
    font-size: 13px;
    font-variant-numeric: tabular-nums;
    color: var(--el-text-color-primary);

    :deep(.el-tag) {
      max-width: 100%;
      height: auto;
      min-height: 24px;
      white-space: normal;
    }
  }

  .cloud-kpi-grid {
    display: grid;
    grid-template-columns: repeat(auto-fit, minmax(min(210px, 100%), 1fr));
    gap: 14px;
  }

  .cloud-kpi-card {
    display: flex;
    flex-direction: column;
    gap: 8px;
    min-width: 0;
    padding: 16px;
    overflow-wrap: anywhere;
    background: var(--el-bg-color);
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

  .cloud-baseline-tags :deep(.el-tag) {
    max-width: 100%;
    height: auto;
    white-space: normal;
  }
</style>
