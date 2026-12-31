<template>
  <ElSkeleton v-if="pending && !overviewLoading" :rows="1" animated />
  <div
    v-else-if="
      !overviewLoading &&
      !logUnavailable &&
      (todayOperCount != null || todayLoginCount != null || !activityEmpty)
    "
    class="trend-summary tabular-nums"
  >
    <span class="trend-metric">
      <span class="metric-dot metric-dot--oper" aria-hidden="true"></span>
      <span class="trend-metric__label">{{ $t('pages.dashboard.console.todayOperLabel') }}</span>
      <strong class="trend-metric__val">{{ todayOperCount ?? '—' }}</strong>
      <ConsoleDeltaBadge :delta="deltas.oper" daily />
    </span>
    <span class="trend-metric">
      <span class="metric-dot metric-dot--login" aria-hidden="true"></span>
      <span class="trend-metric__label">{{ $t('pages.dashboard.console.todayLoginLabel') }}</span>
      <strong class="trend-metric__val">{{ todayLoginCount ?? '—' }}</strong>
      <ConsoleDeltaBadge :delta="deltas.login" daily />
    </span>
  </div>
</template>

<script setup lang="ts">
  import ConsoleDeltaBadge from './ConsoleDeltaBadge.vue'
  import type { KpiDelta } from '../composables/consoleMetrics'

  defineProps<{
    deltas: { login: KpiDelta | null; oper: KpiDelta | null }
    pending: boolean
    overviewLoading: boolean
    logUnavailable: boolean
    todayOperCount: number | null
    todayLoginCount: number | null
    activityEmpty: boolean
  }>()
</script>

<style lang="scss" scoped>
  .console-page {
    .trend-summary {
      display: flex;
      flex-wrap: wrap;
      gap: 12px;
      align-items: center;
    }

    .trend-metric {
      display: inline-flex;
      flex-wrap: wrap;
      gap: 5px;
      align-items: center;
      font-size: 12px;

      &__label {
        color: var(--art-gray-500);
      }

      &__val {
        font-weight: 600;
        color: var(--art-gray-900);
      }
    }

    .metric-dot {
      width: 7px;
      height: 7px;
      border-radius: 999px;

      &--oper {
        background: var(--el-color-primary);
      }

      &--login {
        background: var(--el-color-success);
      }
    }
  }
</style>
