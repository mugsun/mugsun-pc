<template>
  <div class="track-pills" aria-live="polite">
    <ElTooltip v-if="grades" :content="t('c5TrackDeep.vitals.counts', grades)" placement="bottom">
      <ElButton
        round
        plain
        data-gate-action="query"
        :type="grades.tagType"
        @click="$emit('openPerf')"
      >
        <ArtSvgIcon icon="ri:arrow-right-line" class="btn-icon" />
        {{ t('c5TrackDeep.overview.vitals', grades) }} ·
        {{ t('c5TrackDeep.vitals.grades.' + grades.grade) }}
      </ElButton>
    </ElTooltip>
    <ElTooltip
      v-if="perSession !== null"
      :content="
        t('c5TrackDeep.overview.perSessionHint', {
          events: cards.eventCount,
          sessions: cards.sessionCount
        })
      "
    >
      <ElTag round type="primary" size="large" tabindex="0">
        {{ t('c5TrackDeep.overview.perSession', { count: perSession }) }}
      </ElTag>
    </ElTooltip>
    <ElTooltip v-if="activity" :content="activityHint">
      <ElTag
        round
        :type="
          activity.delta === null || activity.delta === 0
            ? 'info'
            : activity.delta > 0
              ? 'success'
              : 'warning'
        "
        size="large"
        tabindex="0"
      >
        {{ t('c5TrackDeep.overview.activity', { change: activityText }) }}
      </ElTag>
    </ElTooltip>
  </div>
</template>

<script setup lang="ts">
  import { computed } from 'vue'
  import { useI18n } from 'vue-i18n'
  import type { compareActivity, summarizeVitalsGrades } from '../shared/vitalsGrade'
  import { eventsPerSession, type overviewCards } from './metrics'

  const props = defineProps<{
    cards: ReturnType<typeof overviewCards>
    grades?: ReturnType<typeof summarizeVitalsGrades>
    activity: ReturnType<typeof compareActivity>
    days: number
  }>()
  defineEmits<{ openPerf: [] }>()
  const { t } = useI18n()
  const perSession = computed(() => eventsPerSession(props.cards))
  const activityHint = computed(() =>
    props.activity
      ? t('c5TrackDeep.overview.comparison', {
          ...props.activity,
          unit: t(props.days === 1 ? 'c5TrackDeep.overview.hours' : 'c5TrackDeep.overview.days')
        })
      : ''
  )
  const activityText = computed(() => {
    const change = props.activity?.delta
    if (change == null) return t('c5TrackDeep.overview.noBaseline')
    return (change > 0 ? '+' : '') + change.toFixed(1) + '%'
  })
</script>

<style lang="scss" scoped>
  .track-pills {
    :deep(.el-tag__content),
    :deep(.el-button > span) {
      min-width: 0;
      color: var(--el-text-color-primary);
      overflow-wrap: anywhere;
      white-space: normal;
    }

    display: flex;
    flex: none;
    flex-wrap: wrap;
    gap: 8px;
    align-items: center;
    margin-bottom: 12px;

    &:empty {
      display: none;
    }

    :deep(.el-tag),
    :deep(.el-button) {
      max-width: 100%;
      height: auto;
      min-height: 32px;
      line-height: 1.4;
      overflow-wrap: anywhere;
      white-space: normal;
    }
  }
</style>
