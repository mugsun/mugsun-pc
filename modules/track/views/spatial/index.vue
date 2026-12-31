<!-- 空间行为：agg 热力(weight) / points 点选跳回放或用户画像；读 sys:track-spatial:list。
     DEV 仅 VITE_TRACK_SPATIAL_MOCK=true 走本地 mock（仿 ask）；菜单种子随后端，勿半成品上线。
     地图按需加载 GisSpatialMap；不上 Cesium、不做网页热力图。 -->
<template>
  <div class="track-spatial-page art-full-height">
    <div class="track-toolbar">
      <ElSelect
        v-model="appKey"
        :loading="appsLoading"
        :placeholder="$t('pages.track.shared.appPlaceholder')"
        class="track-app-select"
      >
        <ElOption v-for="o in appOptions" :key="o.value" :label="o.label" :value="o.value" />
      </ElSelect>
      <ElRadioGroup v-model="days">
        <ElRadioButton :value="1">{{ $t('pages.track.shared.today') }}</ElRadioButton>
        <ElRadioButton :value="7">{{ $t('pages.track.shared.last7Days') }}</ElRadioButton>
        <ElRadioButton :value="30">{{ $t('pages.track.shared.last30Days') }}</ElRadioButton>
      </ElRadioGroup>
      <ElRadioGroup v-model="mode">
        <ElRadioButton value="agg">{{ $t('pages.track.spatial.modeAgg') }}</ElRadioButton>
        <ElRadioButton value="points">{{ $t('pages.track.spatial.modePoints') }}</ElRadioButton>
      </ElRadioGroup>
      <ElSelect
        v-model="eventNames"
        multiple
        filterable
        allow-create
        default-first-option
        clearable
        collapse-tags
        collapse-tags-tooltip
        :placeholder="$t('pages.track.spatial.eventNamesPlaceholder')"
        class="track-event-names"
      >
        <ElOption v-for="name in eventNameOptions" :key="name" :label="name" :value="name" />
      </ElSelect>
      <ElPopover
        v-model:visible="funnelFilterOpen"
        trigger="click"
        placement="bottom-end"
        :width="300"
      >
        <template #reference>
          <ElButton
            data-gate-action="query"
            :type="hasFunnelFilter ? 'primary' : undefined"
            :plain="hasFunnelFilter"
            :disabled="!canList || !mapAvailable"
            class="track-funnel-trigger"
          >
            <ArtSvgIcon icon="ri:filter-3-line" class="btn-icon" />
            {{ $t('pages.track.ask.intentFunnel') }}
            <span v-if="funnelFilterCount" class="track-funnel-badge">{{ funnelFilterCount }}</span>
          </ElButton>
        </template>
        <div class="track-spatial-funnel-popover">
          <ElInput
            v-model="funnelId"
            clearable
            :placeholder="$t('pages.track.spatial.funnelIdPlaceholder')"
          />
          <ElInput
            v-model="funnelStepsText"
            clearable
            :placeholder="$t('pages.track.spatial.funnelStepsPlaceholder')"
          />
          <ElSelect v-model="windowHours" style="width: 100%">
            <ElOption :value="1" :label="$t('pages.track.funnel.window1h')" />
            <ElOption :value="24" :label="$t('pages.track.funnel.window24h')" />
            <ElOption :value="168" :label="$t('pages.track.funnel.window7d')" />
          </ElSelect>
          <div class="track-spatial-funnel-popover__actions">
            <ElButton data-gate-action="query" size="small" @click="resetFunnelFilter">
              <ArtSvgIcon icon="ri:refresh-line" class="btn-icon" />{{ $t('common.reset') }}
            </ElButton>
            <ElButton
              data-gate-action="query"
              size="small"
              type="primary"
              :disabled="!canList || !mapAvailable"
              @click="applyFunnelFilter"
            >
              <ArtSvgIcon icon="ri:search-line" class="btn-icon" />{{
                $t('pages.track.shared.search')
              }}
            </ElButton>
          </div>
        </div>
      </ElPopover>
      <ElButton
        data-gate-action="query"
        type="primary"
        :loading="loading"
        :disabled="!canList || !mapAvailable"
        @click="search"
        ><ArtSvgIcon icon="ri:search-line" class="btn-icon" />{{
          $t('pages.track.shared.search')
        }}</ElButton
      >
      <ElButton
        data-gate-action="query"
        :disabled="!canList || !mapAvailable || !appKey"
        @click="copyShareLink"
      >
        <ArtSvgIcon icon="ri:file-copy-line" class="btn-icon" />{{ t('c5TrackDeep.share.action') }}
      </ElButton>
    </div>

    <ElAlert
      v-if="usingMock"
      type="info"
      show-icon
      :closable="false"
      class="track-mock-hint"
      :title="$t('pages.track.spatial.mockHint')"
    />
    <ElAlert
      v-if="!canList"
      type="warning"
      show-icon
      :closable="false"
      class="track-no-perm"
      :title="$t('pages.track.spatial.noPerm')"
    />
    <ElAlert
      v-if="result?.truncated"
      type="warning"
      show-icon
      :closable="false"
      class="track-truncated"
      :title="$t('pages.track.spatial.truncated')"
    />

    <div class="track-spatial-body">
      <ElCard class="track-spatial-map-card art-card" shadow="never">
        <div class="track-spatial-map-head">
          <span class="track-spatial-card-title">{{ $t('pages.track.spatial.mapTitle') }}</span>
          <span v-if="searched && result" class="track-spatial-geo-count">
            {{ $t('pages.track.spatial.geoCount', { n: result.geoCount ?? 0 }) }}
          </span>
        </div>
        <small v-if="source" class="map-source">{{
          $t('reliability.mapSource', {
            app: source.query.appKey,
            days: source.query.days,
            time: source.time,
            range: source.query.bbox || $t('reliability.fullMap')
          })
        }}</small>
        <div v-loading="loading" class="track-spatial-map-wrap">
          <ArtEmptyState
            scene="empty-chart"
            v-if="!mapAvailable"
            :description="$t('pages.track.spatial.mapUnavailable')"
          />
          <ElAlert v-else-if="queryError" type="error" :closable="false">
            {{ $t('pages.track.shared.loadFailed') }}
            <ElButton data-gate-action="query" @click="search">{{
              $t('common.session.retry')
            }}</ElButton>
          </ElAlert>
          <ArtEmptyState
            scene="empty-chart"
            v-else-if="!loading && !searched"
            :description="$t('pages.track.spatial.emptyIdle')"
          />
          <ArtEmptyState
            scene="empty-chart"
            v-else-if="!loading && emptyResult"
            :description="emptyNoDataText"
          />
          <GisSpatialMap
            v-else-if="result && !emptyResult"
            :mode="normalizeSpatialMode(result.mode)"
            :cells="result.cells"
            :points="result.points"
            :truncated="result.truncated"
            @update:viewport="onViewport"
            @select-point="onSelectPoint"
          />
        </div>
      </ElCard>

      <ElCard class="track-spatial-side art-card" shadow="never">
        <p class="track-spatial-card-title">{{ $t('pages.track.spatial.sideTitle') }}</p>
        <ArtEmptyState
          scene="empty-chart"
          v-if="!selected"
          :description="$t('pages.track.spatial.sideEmpty')"
        />
        <template v-else>
          <div class="track-spatial-kv">
            <span class="k">{{ $t('pages.track.shared.eventName') }}</span>
            <span>{{ selected.eventName || '-' }}</span>
          </div>
          <div class="track-spatial-kv">
            <span class="k">{{ $t('pages.track.spatial.coords') }}</span>
            <span>{{ selected.lon.toFixed(5) }}, {{ selected.lat.toFixed(5) }}</span>
          </div>
          <div class="track-spatial-kv">
            <span class="k">{{ $t('pages.track.shared.page') }}</span>
            <span>{{ selected.urlPath || '-' }}</span>
          </div>
          <div class="track-spatial-kv">
            <span class="k">{{ $t('pages.track.spatial.time') }}</span>
            <span>{{ fmtTrackTime(selected.ts ?? undefined) }}</span>
          </div>
          <div class="track-spatial-actions">
            <ElButton
              data-gate-action="query"
              type="primary"
              :disabled="!canGoReplay"
              @click="goReplay"
            >
              <ArtSvgIcon icon="ri:play-circle-line" class="btn-icon" />
              {{ $t('pages.track.spatial.openReplay') }}
            </ElButton>
            <ElButton data-gate-action="edit" :disabled="!canGoUser" @click="goUser">
              <ArtSvgIcon icon="ri:user-search-line" class="btn-icon" />
              {{ $t('pages.track.spatial.openUser') }}
            </ElButton>
          </div>
          <p v-if="jumpHint" class="track-spatial-jump-hint">{{ jumpHint }}</p>
        </template>
      </ElCard>
    </div>
  </div>
</template>

<script setup lang="ts">
  import { useTrackUrlState } from '../shared/useTrackUrlState'
  import { useTrackQuery } from '../shared/useTrackQuery'
  import ArtEmptyState from '@/components/core/others/art-empty-state/index.vue'
  import ArtSvgIcon from '@/components/core/base/art-svg-icon/index.vue'
  import { computed, ref, onDeactivated, onScopeDispose, watch } from 'vue'
  import { useI18n } from 'vue-i18n'
  import { useRoute, useRouter } from 'vue-router'
  import { ElMessage } from 'element-plus'
  import { fetchTrackEventDefPage, fetchTrackSpatial } from '@/api/track'
  import { GisSpatialMap } from '../shared/optionalMaps'
  import { isGisRuntimeOn } from '@/modules/flags'
  import { useUserStore } from '@/store/modules/user'
  import type { TrackSpatialPoint, TrackSpatialViewport } from '@/modules/trackSpatial'
  import { hasPerm } from '@/utils/permission'
  import { fmtTrackTime, useTrackApp } from '@/views/track/shared/useTrackApp'
  import {
    clampSpatialDays,
    isSpatialEmpty,
    isTrackSpatialMockEnabled,
    joinCsv,
    normalizeSpatialMode,
    normalizeSpatialResult,
    normalizeSpatialUserId,
    parsePositiveIntCsv,
    resolveSpatialPointJump,
    zoomToGridPrecision,
    type TrackSpatialMode,
    type TrackSpatialPointShell,
    type TrackSpatialQuery,
    type TrackSpatialResult
  } from '../../spatial-shape'

  defineOptions({ name: 'TrackSpatial' })

  const { t } = useI18n()
  const router = useRouter()
  const initialLink = typeof useRoute().query.appKey === 'string'
  const userStore = useUserStore()
  const mapAvailable = computed(() => !!GisSpatialMap && isGisRuntimeOn(userStore.info))
  const { appOptions, selectedApp, appKey, days, appsLoading } = useTrackApp()
  const emptyNoDataText = computed(() =>
    selectedApp.value && Number(selectedApp.value.geoEnabled) === 0
      ? t('pages.track.spatial.geoDisabledEmpty')
      : t('pages.track.spatial.emptyNoData')
  )

  /** 读：sys:track-spatial:list（菜单/种子随后端合入） */
  const canList = computed(() => hasPerm('sys:track-spatial:list'))
  const canReplay = computed(() => hasPerm('sys:track-replay:view'))

  /** DEV 仅 VITE_TRACK_SPATIAL_MOCK=true；生产动态 import 分支被消除（仿 ask） */
  const usingMock = isTrackSpatialMockEnabled()

  const mode = ref<TrackSpatialMode>('agg')
  const eventNames = ref<string[]>([])
  const DEFAULT_EVENT_NAMES = ['$pageview', '$click', 'purchase', 'add_cart']
  const eventNameOptions = ref<string[]>([...DEFAULT_EVENT_NAMES])
  const funnelId = ref('')
  /** 漏斗步骤号：正整数逗号分隔，对齐 boot parseFunnelSteps（非事件名） */
  const funnelStepsText = ref('')
  const windowHours = ref(24)
  const events = computed({
    get: () => eventNames.value.join(','),
    set: (value: string) => {
      eventNames.value = value
        .split(',')
        .map((s) => s.trim())
        .filter(Boolean)
    }
  })
  const { copyShareLink, revision } = useTrackUrlState(
    {
      appKey,
      days,
      mode,
      events,
      funnelId,
      funnelSteps: funnelStepsText,
      windowHours
    },
    {
      defaults: { mode: 'agg', events: '', funnelId: '', funnelSteps: '', windowHours: 24 },
      allowed: { mode: ['agg', 'points'], windowHours: [1, 24, 168] },
      validate: {
        funnelId: (value) => /^\d+$/.test(value),
        funnelSteps: (value) => /^\d+(?:\s*,\s*\d+)*$/.test(value)
      }
    }
  )
  const funnelFilterOpen = ref(false)
  const funnelFilterCount = computed(
    () => (funnelId.value.trim() ? 1 : 0) + (funnelStepsText.value.trim() ? 1 : 0)
  )
  const hasFunnelFilter = computed(() => funnelFilterCount.value > 0)

  const resetFunnelFilter = (): void => {
    funnelId.value = ''
    funnelStepsText.value = ''
    windowHours.value = 24
  }

  const applyFunnelFilter = (): void => {
    funnelFilterOpen.value = false
    void search()
  }
  const viewport = ref<Partial<TrackSpatialViewport>>({})

  type Source = { query: TrackSpatialQuery; key: string; time: string }
  const source = ref<Source>()
  const selectionSource = ref<Source>()
  const searched = ref(false)
  const result = ref<TrackSpatialResult | null>(null)
  const selected = ref<TrackSpatialPointShell | null>(null)
  /** 避免首帧 viewport 与手动查询打架 */
  const autoReloadEnabled = ref(false)

  const emptyResult = computed(() => searched.value && isSpatialEmpty(result.value))

  const selectedJump = computed(() => resolveSpatialPointJump(selected.value, canReplay.value))
  const canGoReplay = computed(() => selectedJump.value.kind === 'replay')
  const canGoUser = computed(() => selectedJump.value.kind === 'user')
  const jumpHint = computed(() => {
    const j = selectedJump.value
    if (j.kind === 'none' && j.reason === 'no-replay-perm') {
      return t('pages.track.spatial.noReplayPerm')
    }
    if (j.kind === 'none' && j.reason === 'no-id') {
      return t('pages.track.spatial.noJumpId')
    }
    return ''
  })

  let optionSeq = 0
  /** 事件名候选跟着应用走：接口必须带 appKey，没选应用时不请求；切应用后重拉 */
  watch(
    appKey,
    async (key) => {
      const seq = ++optionSeq
      eventNameOptions.value = [...DEFAULT_EVENT_NAMES]
      if (!key || !mapAvailable.value) return
      try {
        const resp = await fetchTrackEventDefPage({ appKey: key, pageNum: 1, pageSize: 100 })
        if (seq !== optionSeq || key !== appKey.value) return
        const names = (resp?.records ?? [])
          .map((r) => String(r.eventName || '').trim())
          .filter(Boolean)
        eventNameOptions.value = Array.from(new Set([...DEFAULT_EVENT_NAMES, ...names]))
      } catch {
        /* 事件名列表失败不挡主流程 */
      }
    },
    { immediate: true }
  )

  const buildQuery = (): TrackSpatialQuery => {
    const q: TrackSpatialQuery = {
      appKey: appKey.value,
      days: clampSpatialDays(Number(days.value)),
      mode: normalizeSpatialMode(mode.value)
    }
    if (viewport.value.bbox) q.bbox = viewport.value.bbox
    if (viewport.value.zoom != null) {
      q.zoom = viewport.value.zoom
      q.gridPrecision = zoomToGridPrecision(viewport.value.zoom)
    }
    // 与漏斗 steps 一致：多选 join(',')，勿传 string[]（避免 eventNames[]=）
    const eventNamesCsv = joinCsv(eventNames.value)
    if (eventNamesCsv) q.eventNames = eventNamesCsv
    if (funnelId.value.trim()) q.funnelId = funnelId.value.trim()
    const stepNums = parsePositiveIntCsv(funnelStepsText.value)
    const funnelStepsCsv = joinCsv(stepNums)
    if (funnelStepsCsv) q.funnelSteps = funnelStepsCsv
    if (funnelId.value.trim() || funnelStepsCsv) {
      q.windowHours = Number(windowHours.value) || 24
    }
    return q
  }

  let timer: ReturnType<typeof setTimeout> | undefined
  const queryKey = () => JSON.stringify(buildQuery())
  const spatial = useTrackQuery(queryKey, () => {
    clearTimeout(timer)
    selected.value = null
    selectionSource.value = undefined
  })
  const { loading, error: queryError } = spatial
  watch(
    [appKey, days, mode, eventNames, funnelId, funnelStepsText, windowHours],
    () => {
      result.value = null
      source.value = undefined
      searched.value = false
      autoReloadEnabled.value = false
      viewport.value = {}
    },
    { deep: true, flush: 'sync' }
  )
  onDeactivated(() => clearTimeout(timer))
  onScopeDispose(() => clearTimeout(timer))
  const loadSpatial = async (opts?: { fromViewport?: boolean }): Promise<void> => {
    if (!canList.value || !mapAvailable.value) return
    if (!appKey.value) {
      if (!opts?.fromViewport) ElMessage.warning(t('pages.track.spatial.needApp'))
      return
    }
    const rawFunnelId = funnelId.value.trim()
    if (rawFunnelId && !/^\d+$/.test(rawFunnelId)) {
      if (!opts?.fromViewport) ElMessage.warning(t('pages.track.spatial.invalidFunnelId'))
      return
    }
    clearTimeout(timer)
    selected.value = null
    selectionSource.value = undefined
    const query = Object.freeze(buildQuery())
    const key = queryKey()
    await spatial.run(
      async () => {
        if (usingMock) {
          const { buildTrackSpatialMock } = await import('../../spatial-mock')
          return normalizeSpatialResult(buildTrackSpatialMock(query))
        }
        return normalizeSpatialResult(await fetchTrackSpatial(query))
      },
      (data) => {
        result.value = data
        source.value = { key, query, time: new Date().toLocaleTimeString() }
        searched.value = true
        autoReloadEnabled.value = true
      },
      (cause) => {
        result.value = null
        source.value = undefined
        searched.value = true
        const err = cause as { message?: string; msg?: string; code?: number; status?: number }
        ElMessage.error(
          err?.message ||
            err?.msg ||
            (err?.code === 403 || err?.status === 403
              ? t('pages.track.spatial.noPerm')
              : t('pages.track.spatial.loadFailed'))
        )
      }
    )
  }

  const search = (): Promise<void> => loadSpatial()
  if (initialLink && appKey.value) void search()
  watch(revision, () => {
    if (appKey.value) void search()
  })

  const onViewport = (payload: TrackSpatialViewport): void => {
    const bounds = payload.bbox.split(',').map(Number)
    if (bounds.length !== 4 || !bounds.every(Number.isFinite) || !Number.isFinite(payload.zoom))
      return
    const bbox = bounds
      .map((v, i) => {
        const limit = i % 2 ? 90 : 180
        return Number(Math.max(-limit, Math.min(limit, v)).toFixed(5))
      })
      .join(',')
    const zoom = Number(payload.zoom.toFixed(2))
    if (
      !autoReloadEnabled.value ||
      !searched.value ||
      (viewport.value.bbox === bbox && viewport.value.zoom === zoom)
    )
      return
    viewport.value = { bbox, zoom }
    timer = setTimeout(() => void loadSpatial({ fromViewport: true }), 180)
  }

  const onSelectPoint = (point: TrackSpatialPoint): void => {
    if (loading.value || !source.value || source.value.key !== queryKey()) return
    selectionSource.value = source.value
    selected.value = { ...point, userId: normalizeSpatialUserId(point.userId) }
  }

  const goReplay = (): void => {
    const j = selectedJump.value
    if (j.kind !== 'replay' || selectionSource.value?.key !== queryKey()) return
    void router.push({
      path: '/track/replay',
      query: {
        sessionId: j.sessionId,
        appKey: selectionSource.value.query.appKey
      }
    })
  }

  const goUser = (): void => {
    const j = selectedJump.value
    if (j.kind !== 'user' || selectionSource.value?.key !== queryKey()) return
    const query: Record<string, string> = {}
    if (j.userId) query.userId = j.userId
    else if (j.distinctId) query.distinctId = j.distinctId
    else return
    query.appKey = selectionSource.value.query.appKey
    void router.push({ path: '/track/user', query })
  }
</script>

<style lang="scss" scoped>
  .map-source {
    color: var(--el-text-color-regular);
    overflow-wrap: anywhere;
  }

  .track-spatial-page {
    display: flex;
    flex-direction: column;
    gap: 12px;
    overflow: hidden;

    .track-toolbar {
      display: flex;
      flex-shrink: 0;
      flex-wrap: wrap;
      gap: 8px;
      align-items: center;

      :deep(.el-button) {
        flex-shrink: 0;
      }

      :deep(.el-button + .el-button) {
        margin-left: 0;
      }

      .track-app-select {
        flex-shrink: 0;
        width: 176px;
      }

      .track-event-names {
        flex: 0 1 220px;
        min-width: 176px;
      }

      .track-funnel-badge {
        display: inline-flex;
        align-items: center;
        justify-content: center;
        min-width: 16px;
        height: 16px;
        padding: 0 4px;
        margin-left: 4px;
        font-size: 11px;
        font-variant-numeric: tabular-nums;
        line-height: 1;
        color: var(--el-color-white);
        background: var(--el-color-primary);
        border-radius: 999px;
      }
    }

    .track-mock-hint,
    .track-no-perm,
    .track-truncated {
      flex-shrink: 0;
    }

    .track-spatial-body {
      display: grid;
      flex: 1;
      grid-template-columns: minmax(0, 1fr) 300px;
      gap: 12px;
      min-height: 0;
    }

    .track-spatial-map-card,
    .track-spatial-side {
      display: flex;
      flex-direction: column;
      min-height: 0;
      padding: 16px;

      :deep(.el-card__body) {
        display: flex;
        flex: 1;
        flex-direction: column;
        min-height: 0;
        padding: 0;
      }

      :deep(.art-empty-state) {
        margin: auto;
      }
    }

    .track-spatial-map-head {
      display: flex;
      flex-shrink: 0;
      gap: 12px;
      align-items: baseline;
      margin-bottom: 8px;
    }

    .track-spatial-card-title {
      flex-shrink: 0;
      margin: 0;
      font-size: 16px;
      font-weight: 500;
    }

    .track-spatial-geo-count {
      font-size: 13px;
      color: var(--el-text-color-secondary);
    }

    .track-spatial-map-wrap {
      display: flex;
      flex: 1;
      flex-direction: column;
      min-height: 360px;

      :deep(.gis-spatial-wrap) {
        flex: 1;
      }
    }

    .track-spatial-kv {
      display: flex;
      gap: 8px;
      margin: 8px 0;
      font-size: 13px;

      .k {
        flex-shrink: 0;
        width: 72px;
        color: var(--el-text-color-secondary);
      }
    }

    .track-spatial-actions {
      display: flex;
      flex-wrap: wrap;
      gap: 8px;
      margin-top: 16px;
    }

    .track-spatial-jump-hint {
      margin-top: 8px;
      font-size: 12px;
      color: var(--el-text-color-secondary);
    }
  }

  @media (width <= 960px) {
    .track-spatial-page .track-spatial-body {
      grid-template-columns: 1fr;
    }
  }
</style>
<style lang="scss">
  .track-spatial-funnel-popover {
    display: flex;
    flex-direction: column;
    gap: 10px;
  }

  .track-spatial-funnel-popover__actions {
    display: flex;
    gap: 8px;
    justify-content: flex-end;
    padding-top: 4px;
  }
</style>
