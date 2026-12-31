<template>
  <ElRow :gutter="14" v-loading="loading">
    <ElCol v-for="c in statCards" :key="c.key" :xs="12" :sm="8" :lg="4">
      <div class="art-card track-stat-card">
        <div class="track-stat-top">
          <span class="track-stat-label">{{ c.label }}</span>
          <ArtKpiIcon :name="c.icon" :tint="c.color" class="track-kpi-badge" />
        </div>
        <div class="track-stat-count tabular-nums">{{ c.value }}</div>
      </div>
    </ElCol>
  </ElRow>
</template>

<script setup lang="ts">
  import { computed } from 'vue'
  import ArtKpiIcon, { type KpiIconName } from '@/components/core/base/art-kpi-icon/index.vue'
  import { useI18n } from 'vue-i18n'
  import { fmtAvgSessionDuration, fmtBounceRate } from '@/views/track/shared/settledCards'
  import { fmtTrackDuration } from '../shared/useTrackApp'
  import type { overviewCards } from './metrics'

  const props = defineProps<{ cards: ReturnType<typeof overviewCards>; loading: boolean }>()
  const { t } = useI18n()
  const statCards = computed<
    Array<{ key: string; label: string; value: string; color: string; icon: KpiIconName }>
  >(() => [
    {
      key: 'pv',
      label: t('pages.track.overview.pvLabel'),
      value: Number(props.cards.pv || 0).toLocaleString(),
      color: 'var(--el-color-primary)',
      icon: 'pv'
    },
    {
      key: 'uv',
      label: t('pages.track.overview.uvLabel'),
      value: Number(props.cards.uv || 0).toLocaleString(),
      color: 'var(--el-color-success)',
      icon: 'uv'
    },
    {
      key: 'sessionCount',
      label: t('pages.track.shared.sessionCount'),
      value: Number(props.cards.sessionCount || 0).toLocaleString(),
      color: 'var(--art-gray-600)',
      icon: 'session'
    },
    {
      key: 'eventCount',
      label: t('pages.track.shared.eventCount'),
      value: Number(props.cards.eventCount || 0).toLocaleString(),
      color: 'var(--el-color-primary)',
      icon: 'event'
    },
    {
      key: 'avgSessionDurationMs',
      label: t('pages.track.overview.avgSessionDuration'),
      value: fmtAvgSessionDuration(props.cards, fmtTrackDuration),
      color: 'var(--el-color-warning)',
      icon: 'duration'
    },
    {
      key: 'bounceRate',
      label: t('pages.track.overview.bounceRate'),
      value: fmtBounceRate(props.cards),
      color: 'var(--el-color-danger)',
      icon: 'bounce'
    }
  ])
</script>

<style scoped lang="scss">
  // 1366 宽带滚动条时 6 列每卡约 162px：上置单行标签 + 右上 30px 双色矢量徽章 + 底部大数字，确保永不折行
  .track-stat-card {
    box-sizing: border-box;
    display: flex;
    flex-direction: column;
    gap: 10px;
    justify-content: space-between;
    height: 100%;
    padding: 13px 14px;
    transition:
      transform 0.2s cubic-bezier(0.16, 1, 0.3, 1),
      border-color 0.2s ease,
      box-shadow 0.2s ease;

    &:hover {
      border-color: color-mix(
        in srgb,
        var(--el-color-primary) 26%,
        var(--art-card-border)
      ) !important;
      box-shadow: var(--art-card-shadow-hover) !important;
      transform: translateY(-1px);

      :deep(.art-kpi-icon) {
        transform: scale(1.05);
      }
    }
  }

  .track-stat-top {
    display: flex;
    gap: 6px;
    align-items: center;
    justify-content: space-between;
  }

  .track-kpi-badge {
    width: 30px;
    height: 30px;
    border-radius: 7px;

    :deep(.art-kpi-icon__svg) {
      width: 17px;
      height: 17px;
    }
  }

  .track-stat-count {
    font-size: 24px;
    font-weight: 600;
    line-height: 1.15;
    color: var(--art-gray-900);
    letter-spacing: -0.02em;
  }

  .track-stat-label {
    margin-top: 2px;
    overflow: hidden;
    text-overflow: ellipsis;
    font-size: 12px;
    color: var(--el-text-color-secondary);
    white-space: nowrap;
  }
</style>
