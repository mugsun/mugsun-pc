<template>
  <ElDrawer
    v-model="visible"
    size="min(780px, 94vw)"
    :title="t('pages.track.cohort.title')"
    destroy-on-close
  >
    <div class="cohort-header">
      <strong>{{ summary }}</strong>
      <ElRadioGroup
        :disabled="future"
        :model-value="outcome"
        :aria-label="summary"
        @change="switchOutcome"
      >
        <ElRadioButton
          v-for="choice in choices"
          :key="choice"
          :value="choice"
          :disabled="choice === 'dropped' && firstStep"
          :title="choice === 'dropped' && firstStep ? t('pages.track.cohort.firstStep') : undefined"
        >
          {{ t('pages.track.cohort.' + choice) }}
        </ElRadioButton>
      </ElRadioGroup>
    </div>
    <div v-loading="loading" class="cohort-body" :aria-busy="loading">
      <ArtEmptyState v-if="future" :description="t('pages.track.cohort.future')" />
      <ArtEmptyState v-else-if="error" :description="t('pages.track.cohort.failed')">
        <template #actions>
          <ElButton data-gate-action="query" type="primary" @click="load">{{
            t('pages.track.cohort.retry')
          }}</ElButton>
        </template>
      </ArtEmptyState>
      <template v-else-if="result">
        <div class="cohort-count" role="status">
          {{ t('pages.track.cohort.matched', { total: result.totalMatched, limit: result.limit }) }}
          <ElTag v-if="result.truncated" type="warning" effect="plain">{{
            t('pages.track.cohort.truncated')
          }}</ElTag>
        </div>
        <ArtEmptyState v-if="!result.items.length" :description="emptyText" />
        <ul v-else class="cohort-list">
          <li v-for="item in result.items" :key="item.distinctId" class="cohort-row">
            <div class="cohort-identity">
              <strong>{{ String(item.userId ?? '').trim() || item.distinctId }}</strong>
              <span v-if="String(item.userId ?? '').trim()">{{ item.distinctId }}</span>
            </div>
            <div class="cohort-times">
              <span v-if="'lastEventTime' in item"
                >{{ t('pages.track.cohort.lastEvent') }}
                {{ fmtTrackTime(item.lastEventTime) }}</span
              >
              <template v-else>
                <span
                  >{{ t('pages.track.cohort.firstTime') }} {{ fmtTrackTime(item.firstTime) }}</span
                >
                <span
                  >{{ t('pages.track.cohort.returnTime') }}
                  {{ item.returnTime == null ? '—' : fmtTrackTime(item.returnTime) }}</span
                >
              </template>
            </div>
            <ElTag :type="negative ? 'info' : 'success'" size="small" effect="plain">{{
              t('pages.track.cohort.' + result.outcome)
            }}</ElTag>
            <div class="cohort-actions">
              <ElButton
                v-if="
                  hasPerm('sys:track-user:list') &&
                  (item.distinctId?.trim() || String(item.userId ?? '').trim())
                "
                data-gate-action="query"
                link
                type="primary"
                @click="goUser(item)"
              >
                {{ t('pages.track.cohort.timeline') }}
              </ElButton>
              <ElButton
                v-if="hasPerm('sys:track-replay:view') && item.lastSessionId?.trim()"
                data-gate-action="query"
                link
                type="primary"
                @click="sessionId = item.lastSessionId.trim()"
              >
                {{ t('pages.track.shared.replay') }}
              </ElButton>
            </div>
          </li>
        </ul>
      </template>
    </div>
  </ElDrawer>
  <ReplayPlayerDrawer
    :visible="!!sessionId"
    :session-id="sessionId"
    :app-key="query.appKey"
    @update:visible="sessionId = ''"
  />
</template>

<script setup lang="ts">
  import { computed, onDeactivated, ref, shallowRef } from 'vue'
  import { useRouter } from 'vue-router'
  import { useI18n } from 'vue-i18n'
  import { hasPerm } from '@/utils/permission'
  import ArtEmptyState from '@/components/core/others/art-empty-state/index.vue'
  import {
    fetchTrackFunnelUsers,
    fetchTrackRetentionUsers,
    type TrackFunnelUsersQuery,
    type TrackRetentionUsersQuery,
    type TrackFunnelUsersResult,
    type TrackRetentionUsersResult
  } from '@/api/track'
  import { isFutureRetentionDay } from './retentionDate'
  import { useTrackQuery } from './useTrackQuery'
  import { fmtTrackTime } from './useTrackApp'
  import ReplayPlayerDrawer from './ReplayPlayerDrawer.vue'

  type Sample = TrackFunnelUsersResult | TrackRetentionUsersResult
  const props = defineProps<
    | { mode: 'funnel'; query: TrackFunnelUsersQuery }
    | { mode: 'retention'; query: TrackRetentionUsersQuery; tenantToday?: string }
  >()
  const visible = defineModel<boolean>('visible', { required: true })
  const { t } = useI18n()
  const router = useRouter()
  const result = shallowRef<Sample>()
  const sessionId = ref('')
  const choices = computed(() =>
    props.mode === 'funnel' ? ['converted', 'dropped'] : ['retained', 'churned']
  )
  const firstStep = computed(() => props.mode === 'funnel' && (props.query.stepIndex ?? 0) === 0)
  const future = computed(
    () =>
      props.mode === 'retention' &&
      isFutureRetentionDay(props.query.cohortDate, props.query.dayOffset ?? 1, props.tenantToday)
  )
  const summary = computed(() =>
    props.mode === 'funnel'
      ? props.query.steps.split(',')[props.query.stepIndex ?? 0]
      : `${props.query.cohortDate} · D+${props.query.dayOffset ?? 1}`
  )
  const switched = shallowRef<{ query: typeof props.query; negative: boolean }>()
  const negative = computed(() =>
    switched.value?.query === props.query
      ? switched.value.negative
      : props.query.outcome === 'dropped' || props.query.outcome === 'churned'
  )
  const outcome = computed(() => choices.value[negative.value ? 1 : 0])
  function switchOutcome(value: string | number | boolean | undefined) {
    switched.value = { query: props.query, negative: value === choices.value[1] }
  }
  const emptyText = computed(() => {
    if (firstStep.value && negative.value) return t('pages.track.cohort.firstStep')
    return t('pages.track.cohort.empty')
  })

  // useTrackQuery 以代数和参数快照同时校验结果、异常和 loading 收尾。
  const { loading, error, run, auto } = useTrackQuery(
    () =>
      visible.value && !future.value
        ? JSON.stringify([props.mode, props.query, outcome.value])
        : '',
    () => {
      result.value = undefined
      sessionId.value = ''
    }
  )
  async function load() {
    if (future.value || !visible.value) return
    await run<Sample>(
      () =>
        props.mode === 'funnel'
          ? fetchTrackFunnelUsers({
              ...props.query,
              outcome: negative.value ? 'dropped' : 'converted'
            })
          : fetchTrackRetentionUsers({
              ...props.query,
              outcome: negative.value ? 'churned' : 'retained'
            }),
      (data) => {
        if (!Array.isArray(data?.items)) throw new TypeError('items')
        result.value = data
      }
    )
  }
  auto(load)
  onDeactivated(() => {
    visible.value = false
    sessionId.value = ''
  })

  async function goUser(item: Sample['items'][number]) {
    const uid = String(item.userId ?? '').trim()
    const query = {
      appKey: props.query.appKey,
      distinctId: item.distinctId?.trim(),
      ...(uid ? { userId: uid } : {})
    }
    if (!(await router.push({ path: '/track/user', query }))) visible.value = false
  }
</script>

<style scoped>
  .cohort-header,
  .cohort-count,
  .cohort-actions {
    display: flex;
    flex-wrap: wrap;
    gap: 8px 12px;
    align-items: center;
  }

  .cohort-header {
    justify-content: space-between;
    color: var(--el-text-color-primary);
    overflow-wrap: anywhere;
  }

  .cohort-body {
    min-height: 200px;
    margin-top: 16px;
    font-size: 14px;
    color: var(--el-text-color-regular);
  }

  .cohort-count {
    padding: 12px;
    background: var(--el-fill-color-light);
    border-radius: var(--el-border-radius-base);
  }

  .cohort-list {
    padding: 0;
    margin: 0;
    list-style: none;
  }

  .cohort-row {
    display: grid;
    grid-template-columns: minmax(0, 1fr) minmax(180px, 1.4fr) auto minmax(100px, 0.8fr);
    gap: 12px;
    align-items: center;
    padding: 16px 0;
    border-bottom: 1px solid var(--el-border-color-lighter);
  }

  .cohort-identity,
  .cohort-times {
    display: grid;
    gap: 4px;
    overflow-wrap: anywhere;
  }

  .cohort-identity strong {
    color: var(--el-text-color-primary);
  }

  .cohort-actions {
    justify-content: flex-end;
  }

  .cohort-actions .el-button {
    margin: 0;
  }

  @media (width <= 720px) {
    .cohort-row {
      grid-template-columns: minmax(0, 1fr) auto;
    }

    .cohort-times,
    .cohort-actions {
      grid-column: 1 / -1;
      justify-content: flex-start;
    }

    .cohort-times {
      grid-row: 2;
    }

    .cohort-actions {
      grid-row: 3;
    }
  }
</style>
