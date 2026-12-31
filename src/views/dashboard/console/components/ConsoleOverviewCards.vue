<template>
  <div class="kpi-grid" data-test="console-kpi-grid">
    <div
      v-for="s in statTiles"
      :key="s.key"
      class="art-card stat-tile"
      :class="{ 'stat-tile--alert': s.alert }"
      :data-test="`kpi-tile-${s.key}`"
      @click="s.path && emit('open', s.path)"
    >
      <div class="stat-top">
        <span class="stat-label">{{ s.label }}</span>
        <ArtKpiIcon :name="s.icon" :tint="s.color" class="stat-icon" />
      </div>

      <div class="stat-bottom">
        <div class="stat-count tabular-nums">
          <ElSkeleton v-if="overviewLoading" :rows="1" animated class="stat-skeleton" />
          <ArtCountTo v-else-if="s.count != null" :target="s.count" :duration="520" />
          <span v-else>—</span>
        </div>
        <ConsoleDeltaBadge :delta="deltas[s.key]" />
        <ArtSvgIcon v-if="s.path" icon="ri:arrow-right-s-line" class="stat-arrow" />
      </div>

      <div class="stat-footer">
        <template v-if="overviewLoading">
          <div class="stat-footer-placeholder" aria-hidden="true"></div>
        </template>
        <template v-else>
          <div class="stat-footer-row">
            <span class="stat-sub" :class="s.subClass">{{ s.subText }}</span>
            <span v-if="s.rateText" class="stat-rate tabular-nums">{{ s.rateText }}</span>
          </div>
          <div v-if="s.progress !== undefined" class="stat-progress" aria-hidden="true">
            <span class="stat-progress__bar" :style="{ width: `${s.progress}%` }"></span>
          </div>
        </template>
      </div>
    </div>
  </div>
</template>

<script setup lang="ts">
  import ConsoleDeltaBadge from './ConsoleDeltaBadge.vue'
  import type { OverviewDeltas } from '../composables/consoleMetrics'
  import ArtCountTo from '@/components/core/text-effect/art-count-to/index.vue'
  import ArtKpiIcon, { type KpiIconName } from '@/components/core/base/art-kpi-icon/index.vue'

  import { computed } from 'vue'
  import { useI18n } from 'vue-i18n'
  import {
    calcAvgUsersPerDept,
    type NormalizedUserStatus,
    type workbenchSummary
  } from '../workbenchUtils'

  const props = defineProps<{
    overview: ReturnType<typeof workbenchSummary>
    overviewLoading: boolean
    deltas: OverviewDeltas
    userStatusNorm: NormalizedUserStatus
  }>()
  const emit = defineEmits<{ open: [path: string] }>()
  const { t } = useI18n()
  const statTiles = computed<
    Array<{
      key: keyof OverviewDeltas
      label: string
      count: number | null
      path: string
      color: string
      icon: KpiIconName
      subText: string
      subClass?: string
      rateText?: string
      progress?: number
      alert?: boolean
    }>
  >(() => {
    const todoNum = props.overview.todoCount
    const hasTodo = todoNum != null && todoNum > 0
    const avgDept = calcAvgUsersPerDept(props.overview.userCount, props.overview.deptCount)
    const { activeRate, total } = props.userStatusNorm
    const hasStatus = total != null && total > 0 && activeRate != null
    return [
      {
        key: 'user',
        label: t('pages.dashboard.console.statUserCount'),
        count: props.overview.userCount,
        path: '/system/user',
        color: 'var(--el-color-primary)',
        icon: 'users',
        subText: hasStatus
          ? t('pages.dashboard.console.kpiUserSummary', {
              enabled: props.userStatusNorm.enabled,
              disabled: props.userStatusNorm.disabled
            })
          : '',
        rateText: hasStatus ? `${activeRate}%` : undefined,
        progress: hasStatus ? activeRate : undefined
      },
      {
        key: 'dept',
        label: t('pages.dashboard.console.statDeptCount'),
        count: props.overview.deptCount,
        path: '/system/dept',
        color: 'var(--el-color-success)',
        icon: 'dept',
        subText: avgDept
          ? t('pages.dashboard.console.kpiDeptAvg', { avg: avgDept })
          : t('pages.dashboard.console.kpiOrgStructure')
      },
      {
        key: 'role',
        label: t('pages.dashboard.console.statRoleCount'),
        count: props.overview.roleCount,
        path: '/system/role',
        color: 'var(--art-primary-text)',
        icon: 'role',
        subText:
          props.overview.todayOperCount != null
            ? t('pages.dashboard.console.kpiTodayOper', { count: props.overview.todayOperCount })
            : t('pages.dashboard.console.kpiRolePerm')
      },
      {
        key: 'todo',
        label: t('pages.dashboard.console.myTodo'),
        count: todoNum,
        path: '/system/flow-todo',
        color: !hasTodo
          ? 'var(--art-gray-500)'
          : todoNum >= 10
            ? 'var(--el-color-danger)'
            : 'var(--el-color-warning)',
        icon: 'todo',
        subText:
          todoNum == null
            ? ''
            : hasTodo
              ? t('pages.dashboard.console.kpiTodoPending')
              : t('pages.dashboard.console.kpiTodoCalm'),
        subClass: hasTodo ? 'stat-sub--alert' : 'stat-sub--calm',
        alert: hasTodo
      }
    ]
  })
</script>

<style lang="scss" scoped>
  .console-page {
    .stat-footer-placeholder {
      height: 16px;
    }

    // ===== Row 1: 4 语义上下文 KPI 瓦片 =====
    .kpi-grid {
      display: grid;
      grid-template-columns: repeat(4, minmax(0, 1fr));
      gap: 14px;

      @media (width < 768px) {
        grid-template-columns: repeat(2, minmax(0, 1fr));
        gap: 12px;
      }
    }

    .stat-tile {
      display: flex;
      flex-direction: column;
      justify-content: space-between;
      min-width: 0;
      padding: 15px 16px 13px;
      cursor: pointer;
      border-radius: 10px !important;
      transition:
        transform 0.2s cubic-bezier(0.16, 1, 0.3, 1),
        border-color 0.2s ease,
        box-shadow 0.2s ease;

      &--alert {
        border-color: color-mix(
          in srgb,
          var(--el-color-warning) 36%,
          var(--art-card-border)
        ) !important;
      }

      &:hover {
        border-color: color-mix(
          in srgb,
          var(--el-color-primary) 36%,
          var(--art-gray-400)
        ) !important;
        box-shadow: var(--art-card-shadow-hover) !important;
        transform: translateY(-1px);

        :deep(.art-kpi-icon) {
          transform: scale(1.04);
        }

        .stat-arrow {
          color: var(--art-primary-text);
          opacity: 1;
          transform: translateX(3px);
        }
      }

      .stat-top {
        display: flex;
        gap: 8px;
        align-items: center;
        justify-content: space-between;
      }

      .stat-icon {
        width: 34px;
        height: 34px;

        :deep(.art-kpi-icon__svg) {
          width: 18px;
          height: 18px;
        }
      }

      .stat-label {
        font-size: 13px;
        font-weight: 500;
        color: var(--art-gray-500);
      }

      .stat-bottom {
        display: flex;
        flex-wrap: wrap;
        gap: 8px;
        align-items: center;
        justify-content: space-between;
        margin-top: 8px;
      }

      .stat-count {
        margin-right: auto;
        font-size: 28px;
        font-weight: 700;
        font-variant-numeric: tabular-nums;
        line-height: 1.15;
        color: var(--art-gray-900);
        letter-spacing: -0.025em;
        overflow-wrap: anywhere;
      }

      .stat-skeleton {
        width: 64px;
      }

      .stat-arrow {
        font-size: 16px;
        color: var(--art-gray-500);
        opacity: 0.65;
        transition:
          transform 0.18s cubic-bezier(0.16, 1, 0.3, 1),
          opacity 0.18s ease,
          color 0.18s ease;
      }

      .stat-footer {
        display: flex;
        flex-direction: column;
        gap: 6px;
        padding-top: 10px;
        margin-top: 10px;
        border-top: 1px solid var(--default-border);
      }

      .stat-footer-row {
        display: flex;
        gap: 6px;
        align-items: center;
        justify-content: space-between;
        min-width: 0;
      }

      .stat-sub {
        overflow: hidden;
        text-overflow: ellipsis;
        font-size: 12px;
        font-variant-numeric: tabular-nums;
        line-height: 1.3;
        color: var(--art-gray-500);
        white-space: nowrap;

        &--alert {
          font-weight: 600;
          color: var(--el-color-warning);
        }

        &--calm {
          color: var(--art-gray-500);
        }
      }

      .stat-rate {
        flex-shrink: 0;
        font-size: 11.5px;
        font-weight: 600;
        color: var(--art-primary-text);
      }

      .stat-progress {
        height: 3px;
        overflow: hidden;
        background: var(--art-gray-200);
        border-radius: 999px;

        &__bar {
          display: block;
          height: 100%;
          background: var(--el-color-primary);
          border-radius: 999px;
          transition: width 0.35s ease;
        }
      }
    }
  }

  @media (width <= 640px) {
    .console-page {
      .stat-tile .stat-count {
        font-size: 24px;
      }
    }
  }

  html.dark .console-page {
    .art-card {
      box-shadow:
        var(--art-card-shadow),
        inset 0 1px 0 color-mix(in srgb, var(--el-color-white) 4%, transparent) !important;
    }

    .stat-tile:hover {
      border-color: color-mix(
        in srgb,
        var(--el-color-primary) 38%,
        var(--art-card-border)
      ) !important;
      box-shadow:
        var(--art-card-shadow-hover),
        inset 0 1px 0 color-mix(in srgb, var(--el-color-white) 6%, transparent) !important;
    }

    .stat-tile .stat-progress__bar {
      background: var(--art-primary-text);
    }
  }
</style>
