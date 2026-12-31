<!-- 接入健康：每个应用最近收到事件（相对时间 + 超时告警）+ 近 7 天拒绝原因与修复建议（GET /system/track/app/health[/summary]） -->
<template>
  <div class="track-health" data-testid="track-health">
    <div class="track-app-toolbar">
      <ElButton
        data-gate-action="query"
        :loading="loading"
        @click="load"
        data-testid="track-health-refresh"
        ><ArtSvgIcon icon="ri:refresh-line" class="btn-icon" />
        {{ $t('pages.track.app.healthRefresh') }}
      </ElButton>
    </div>
    <p class="track-health-note" data-testid="track-health-note">
      {{ $t('pages.track.app.healthNote') }}
    </p>

    <div
      v-if="loading && !apps.length"
      v-loading="true"
      class="track-health-loading"
      data-testid="track-health-loading"
    />
    <ElResult
      v-else-if="error"
      icon="error"
      :title="$t('pages.track.app.healthLoadFailed')"
      data-testid="track-health-error"
    >
      <template #extra>
        <ElButton data-gate-action="query" type="primary" @click="load"
          ><ArtSvgIcon icon="ri:refresh-line" class="btn-icon" />{{
            $t('pages.track.app.healthRetry')
          }}</ElButton
        >
      </template>
    </ElResult>
    <ArtEmptyState
      scene="empty-chart"
      v-else-if="apps.length === 0"
      :description="$t('pages.track.app.healthEmpty')"
      data-testid="track-health-empty"
    />
    <div v-else v-loading="loading" class="art-card-grid track-health-list">
      <div
        v-for="a in apps"
        :key="a.appKey"
        class="art-resource-card track-health-card"
        data-testid="track-health-card"
        :data-app-key="a.appKey"
      >
        <div class="art-resource-card__head track-health-head">
          <div
            class="art-resource-card__icon"
            :class="{
              'is-info': !a.enabled,
              'is-danger': a.enabled && a.fail7d > 0,
              'is-warning': a.enabled && a.fail7d === 0 && (a.warn7d > 0 || isStale(a)),
              'is-success': a.enabled && a.fail7d === 0 && a.warn7d === 0 && !isStale(a)
            }"
          >
            <ArtSvgIcon
              :icon="a.fail7d > 0 || isStale(a) ? 'ri:alarm-warning-line' : 'ri:plug-line'"
            />
          </div>
          <div class="art-resource-card__title-wrap">
            <div class="art-resource-card__title track-health-name">{{ a.appName }}</div>
            <code class="art-resource-card__sub track-health-key">{{ a.appKey }}</code>
          </div>
          <div class="art-resource-card__tags track-health-counts">
            <ElTag v-if="!a.enabled" type="info" size="small" effect="light">{{
              $t('pages.track.app.healthDisabled')
            }}</ElTag>
            <ElTag :type="a.fail7d > 0 ? 'danger' : 'info'" size="small" effect="light">
              {{ $t('pages.track.app.healthFail7d') }} {{ a.fail7d }}
            </ElTag>
            <ElTag :type="a.warn7d > 0 ? 'warning' : 'info'" size="small" effect="light">
              {{ $t('pages.track.app.healthWarn7d') }} {{ a.warn7d }}
            </ElTag>
          </div>
        </div>
        <div class="art-resource-card__meta track-health-received">
          <span class="art-resource-card__meta-item">
            <ArtSvgIcon icon="ri:time-line" />
            <span>{{ $t('pages.track.app.healthLastReceived') }}：</span>
            <ElTooltip
              v-if="a.lastReceivedAt"
              :content="fmtTrackTimeAuto(a.lastReceivedAt)"
              placement="top"
            >
              <span data-testid="track-health-last">{{ relative(a.lastReceivedAt) }}</span>
            </ElTooltip>
            <span v-else data-testid="track-health-last">{{
              $t('pages.track.app.healthNever')
            }}</span>
          </span>
          <span
            v-if="a.lastReceivedSource === 'event_def'"
            class="art-resource-card__meta-item track-health-muted"
          >
            {{ $t('pages.track.app.healthSourceEventDef') }}
          </span>
        </div>
        <ElAlert
          v-if="!a.lastReceivedAt && a.enabled"
          type="info"
          :closable="false"
          show-icon
          :title="$t('pages.track.app.healthNeverHint')"
          data-testid="track-health-never"
        />
        <ElAlert
          v-else-if="isStale(a)"
          type="warning"
          :closable="false"
          show-icon
          :title="
            $t('pages.track.app.healthStale', { hours: Math.round(a.staleAfterMs / 3600000) })
          "
          data-testid="track-health-stale"
        />
        <div class="art-resource-card__footer track-health-footer">
          <ElButton
            data-gate-action="query"
            link
            type="primary"
            size="small"
            @click="openDetail(a)"
            data-testid="track-health-detail"
          >
            <ArtSvgIcon icon="ri:eye-line" class="btn-icon" />
            {{ $t('pages.track.app.healthDetail') }}
          </ElButton>
        </div>
      </div>
    </div>

    <ElDrawer
      v-model="detailVisible"
      :title="detailTitle"
      size="60%"
      data-testid="track-health-drawer"
    >
      <div v-loading="detailLoading" class="track-health-drawer-body">
        <ElResult v-if="detailError" icon="error" :title="$t('pages.track.app.healthLoadFailed')">
          <template #extra>
            <ElButton data-gate-action="query" type="primary" @click="loadDetail"
              ><ArtSvgIcon icon="ri:refresh-line" class="btn-icon" />{{
                $t('pages.track.app.healthRetry')
              }}</ElButton
            >
          </template>
        </ElResult>
        <ArtEmptyState
          scene="empty-chart"
          v-else-if="!detailLoading && reasons.length === 0"
          :description="$t('pages.track.app.healthNoReasons')"
          data-testid="track-health-no-reasons"
        />
        <div v-else class="track-health-reasons">
          <div
            v-for="r in reasons"
            :key="r.code"
            class="track-health-reason"
            data-testid="track-health-reason"
          >
            <div class="track-health-reason-head">
              <ElTag :type="r.severity === 'fail' ? 'danger' : 'warning'" size="small">{{
                r.severity
              }}</ElTag>
              <code>{{ r.code }}</code>
              <span>{{ r.description }}</span>
              <span class="track-health-reason-count">
                {{ $t('pages.track.app.healthToday') }} {{ r.today }} ·
                {{ $t('pages.track.app.health7d') }} {{ r.last7d }}
              </span>
            </div>
            <div v-if="r.lastAt" class="track-health-muted">
              {{ $t('pages.track.app.healthLastAt') }}：{{ fmtTrackTimeAuto(r.lastAt) }}
              <template v-if="r.lastMessage">
                · {{ $t('pages.track.app.healthSample') }}：{{ r.lastMessage }}
              </template>
            </div>
            <div class="track-health-fix">
              <b>{{ $t('pages.track.app.healthFix') }}：</b>{{ r.suggestion }}
            </div>
          </div>
        </div>
      </div>
    </ElDrawer>
  </div>
</template>

<script setup lang="ts">
  import ArtEmptyState from '@/components/core/others/art-empty-state/index.vue'
  import ArtSvgIcon from '@/components/core/base/art-svg-icon/index.vue'
  import { computed, ref } from 'vue'
  import { useI18n } from 'vue-i18n'
  import { ElAlert, ElButton, ElDrawer, ElResult, ElTag, ElTooltip } from 'element-plus'
  import { useTrackQuery } from '../../shared/useTrackQuery'
  import {
    fetchTrackAppHealth,
    fetchTrackAppHealthSummary,
    type TrackAppHealthSummary,
    type TrackHealthReason
  } from '@/api/track'
  import { fmtTrackTimeAuto } from '@/views/track/shared/useTrackApp'

  defineOptions({ name: 'TrackAppHealth' })

  const { t, locale } = useI18n()

  const apps = ref<TrackAppHealthSummary[]>([])
  const now = ref(Date.now())
  const summary = useTrackQuery(() => 'summary')
  const { loading, error } = summary
  const load = () =>
    summary.run(fetchTrackAppHealthSummary, (rows) => {
      apps.value = rows ?? []
      now.value = Date.now()
    })
  summary.auto(load)

  const isStale = (a: TrackAppHealthSummary): boolean =>
    !!a.lastReceivedAt && now.value - Number(a.lastReceivedAt) > Number(a.staleAfterMs ?? 86400000)

  const relative = (ts: number): string => {
    const diff = Math.round((Number(ts) - now.value) / 1000)
    const rtf = new Intl.RelativeTimeFormat(
      String(locale.value).startsWith('zh') ? 'zh-CN' : 'en',
      {
        numeric: 'auto'
      }
    )
    const abs = Math.abs(diff)
    if (abs < 60) return rtf.format(diff, 'second')
    if (abs < 3600) return rtf.format(Math.round(diff / 60), 'minute')
    if (abs < 86400) return rtf.format(Math.round(diff / 3600), 'hour')
    return rtf.format(Math.round(diff / 86400), 'day')
  }

  const detailVisible = ref(false)
  const detailApp = ref<TrackAppHealthSummary | null>(null)
  const reasons = ref<TrackHealthReason[]>([])
  const detail = useTrackQuery(
    () => (detailVisible.value ? (detailApp.value?.appKey ?? '') : ''),
    () => {
      reasons.value = []
    }
  )
  const { loading: detailLoading, error: detailError } = detail
  const detailTitle = computed(() =>
    t('pages.track.app.healthReasonsTitle', { app: detailApp.value?.appName ?? '' })
  )

  const loadDetail = async (): Promise<void> => {
    const appKey = detailApp.value?.appKey
    if (!detailVisible.value || !appKey) return
    await detail.run(
      () => fetchTrackAppHealth({ appKey }),
      (resp) => {
        reasons.value = resp?.reasons ?? []
      }
    )
  }
  detail.auto(loadDetail)

  const openDetail = (a: TrackAppHealthSummary): void => {
    detailApp.value = a
    detailVisible.value = true
  }
</script>

<style scoped lang="scss">
  .track-health {
    display: flex;
    flex-direction: column;
    min-height: 280px;

    :deep(.art-empty-state) {
      margin: auto;
    }
  }

  .track-health-note {
    margin: 0 0 12px;
    font-size: 12px;
    color: var(--el-text-color-secondary);
  }

  .track-health-loading {
    min-height: 160px;
  }

  .track-health-list {
    grid-template-columns: repeat(auto-fill, minmax(min(360px, 100%), 1fr));
  }

  .track-health-key,
  .track-health-muted {
    font-size: 12px;
    color: var(--el-text-color-secondary);
  }

  .track-health-footer {
    justify-content: flex-end;
  }

  .track-health-drawer-body {
    display: flex;
    flex-direction: column;
    min-height: 240px;

    :deep(.art-empty-state) {
      margin: auto;
    }
  }

  .track-health-reason {
    padding: 12px 0;
    border-bottom: 1px solid var(--el-border-color-lighter);
  }

  .track-health-reason-head {
    display: flex;
    flex-wrap: wrap;
    gap: 8px;
    align-items: center;
  }

  .track-health-reason-count {
    margin-left: auto;
    font-size: 12px;
  }

  .track-health-fix {
    margin-top: 6px;
  }
</style>
