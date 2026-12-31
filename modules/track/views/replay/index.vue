<!-- 会话回放：回放会话列表（开始时间/时长/页面/事件/大小/错误标/入口页/访客）+ 播放器抽屉 -->
<template>
  <div class="track-replay-page art-full-height rr-block" data-track-mask>
    <!-- 工具栏：应用选择（看板共享选中态）+ 错误会话筛选 -->
    <div class="track-toolbar">
      <ElSelect
        v-model="appKey"
        :loading="appsLoading"
        :placeholder="$t('pages.track.shared.appPlaceholder')"
        class="track-app-select"
      >
        <ElOption v-for="o in appOptions" :key="o.value" :label="o.label" :value="o.value" />
      </ElSelect>
      <ElRadioGroup v-model="hasError">
        <ElRadioButton value="all">{{ $t('pages.track.shared.all') }}</ElRadioButton>
        <ElRadioButton value="1">{{ $t('pages.track.replay.onlyError') }}</ElRadioButton>
      </ElRadioGroup>
    </div>

    <ElCard class="art-table-card">
      <ArtTableHeader v-model:columns="columnChecks" :loading="loading" @refresh="refreshReplays" />

      <ArtTable
        :loading="loading"
        :data="data"
        :columns="displayColumns"
        :pagination="pagination"
        :empty-text="emptyText"
        @pagination:size-change="handleSizeChange"
        @pagination:current-change="handleCurrentChange"
      >
      </ArtTable>
    </ElCard>

    <ReplayDiagnosticsDrawer
      :offset="offset"
      :segment="segment"
      v-model:visible="playerVisible"
      :session-id="currentSessionId"
      :app-key="currentAppKey"
    />
  </div>
</template>

<script setup lang="ts">
  import { computed, h, onDeactivated, onMounted, ref, watch } from 'vue'
  import { useI18n } from 'vue-i18n'
  import { useWindowSize } from '@vueuse/core'
  import { onBeforeRouteLeave, useRoute } from 'vue-router'
  import { useTable } from '@/hooks/core/useTable'
  import { fetchTrackReplayPage, type TrackReplayRow } from '@/api/track'
  import {
    fmtTrackDuration,
    fmtTrackSize,
    fmtTrackTime,
    useTrackApp
  } from '@/views/track/shared/useTrackApp'
  import ReplayDiagnosticsDrawer from './modules/ReplayDiagnosticsDrawer.vue'
  import { readOffset } from './modules/replay-helpers'
  import ArtButtonTable from '@/components/core/forms/art-button-table/index.vue'
  import { hasPerm } from '@/utils/permission'
  import { ElMessage, ElOption, ElRadioButton, ElRadioGroup, ElSelect, ElTag } from 'element-plus'

  defineOptions({ name: 'TrackReplay' })

  const { t } = useI18n()

  const { appOptions, selectedApp, appKey, appsLoading } = useTrackApp()
  const route = useRoute()
  const initialRoutePath = route.path
  const initialQueryApp = typeof route.query.appKey === 'string' ? route.query.appKey.trim() : ''
  if (initialQueryApp && initialQueryApp !== appKey.value) {
    appKey.value = initialQueryApp
  }
  /** 错误会话筛选（'all'=全部，'1'=仅含错误） */
  const hasError = ref<'all' | '1'>('all')
  const { width: viewportWidth } = useWindowSize()
  const isNarrow = computed(() => viewportWidth.value <= 640)
  const emptyText = computed(() =>
    selectedApp.value && Number(selectedApp.value.replayEnabled) === 0
      ? t('pages.track.replay.disabledEmptyHint')
      : t('pages.track.shared.noData')
  )

  const {
    columns,
    columnChecks,
    data,
    loading,
    pagination,
    handleSizeChange,
    handleCurrentChange,
    refreshData,
    fetchData,
    replaceSearchParams
  } = useTable({
    core: {
      apiFn: fetchTrackReplayPage,
      apiParams: { pageNum: 1, pageSize: 20 },
      // 首载等 appKey 就绪后手动触发，避免空 appKey 打一次无效请求
      immediate: false,
      paginationKey: { current: 'pageNum', size: 'pageSize' },
      columnsFactory: () => [
        { type: 'index', width: 56, fixed: 'left', label: t('pages.track.shared.index') },
        {
          prop: 'startTime',
          label: t('pages.track.replay.startTime'),
          width: 148,
          fixed: 'left',
          className: 'tabular-nums',
          formatter: (row: TrackReplayRow) => fmtTrackTime(row.startTime ?? undefined)
        },
        {
          prop: 'durationMs',
          label: t('pages.track.shared.duration'),
          width: 76,
          align: 'right',
          headerAlign: 'right',
          className: 'tabular-nums',
          formatter: (row: TrackReplayRow) => fmtTrackDuration(row.durationMs)
        },
        {
          prop: 'pageCount',
          label: t('pages.track.replay.pageCount'),
          width: 74,
          align: 'right',
          headerAlign: 'right',
          className: 'tabular-nums'
        },
        {
          prop: 'rrwebEvents',
          label: t('pages.track.shared.eventCount'),
          width: 74,
          align: 'right',
          headerAlign: 'right',
          className: 'tabular-nums'
        },
        {
          prop: 'sizeBytes',
          label: t('pages.track.shared.size'),
          width: 80,
          align: 'right',
          headerAlign: 'right',
          className: 'tabular-nums',
          formatter: (row: TrackReplayRow) => fmtTrackSize(row.sizeBytes)
        },
        {
          prop: 'hasError',
          label: t('pages.track.replay.errorCol'),
          width: 76,
          align: 'center',
          headerAlign: 'center',
          showOverflowTooltip: false,
          formatter: (row: TrackReplayRow) =>
            row.hasError === 1
              ? h(ElTag, { type: 'danger', size: 'small', effect: 'plain' }, () =>
                  t('pages.track.shared.hasError')
                )
              : h(ElTag, { type: 'info', size: 'small', effect: 'plain' }, () =>
                  t('pages.track.replay.none')
                )
        },
        {
          prop: 'entryPath',
          label: t('pages.track.replay.entryPage'),
          minWidth: 130,
          className: 'font-mono-code',
          showOverflowTooltip: true,
          formatter: (row: TrackReplayRow) => row.entryPath || '-'
        },
        {
          prop: 'distinctId',
          label: t('pages.track.shared.visitor'),
          minWidth: 112,
          className: 'font-mono-code',
          showOverflowTooltip: true,
          formatter: (row: TrackReplayRow) => row.distinctId || '-'
        },
        {
          prop: 'operation',
          label: t('pages.track.shared.operation'),
          width: 72,
          fixed: 'right',
          // 操作列由 h() 渲染（指令够不到），用 hasPerm() 按真实权限码门控
          formatter: (row: TrackReplayRow) =>
            hasPerm('sys:track-replay:view')
              ? h(ArtButtonTable, {
                  gateAction: 'query',
                  icon: 'ri:play-circle-line',
                  iconClass: 'bg-theme/12 text-theme track-replay-play',
                  title: t('pages.track.replay.play'),
                  onClick: () => play(row)
                })
              : null
        }
      ]
    },
    transform: {
      responseAdapter: (resp) => ({
        records: resp?.records ?? [],
        total: resp?.totalRow ?? 0,
        current: resp?.pageNumber ?? 1,
        size: resp?.pageSize ?? 20
      })
    }
  })

  const displayColumns = computed(() =>
    (columns?.value ?? []).map((col) => (isNarrow.value ? { ...col, fixed: undefined } : col))
  )

  const loadPage = async (): Promise<void> => {
    if (!appKey.value) return
    const params: Parameters<typeof fetchTrackReplayPage>[0] = {
      appKey: appKey.value,
      pageNum: 1,
      pageSize: pagination.size || 20
    }
    if (hasError.value === '1') params.hasError = 1
    replaceSearchParams(params)
    await fetchData()
  }

  const refreshReplays = (): void => {
    if (!appKey.value) {
      ElMessage.warning(t('pages.track.replay.needApp'))
      return
    }
    refreshData()
  }

  // 应用变化即重查（首载在 appKey 就绪后触发；没选应用时不打请求）
  watch(appKey, loadPage, { immediate: true })
  watch(hasError, () => {
    if (!appKey.value) {
      ElMessage.warning(t('pages.track.replay.needApp'))
      return
    }
    void loadPage()
  })

  // ===== 播放器抽屉 =====
  const playerVisible = ref(false)
  const currentSessionId = ref('')
  const currentAppKey = ref('')

  const offset = ref<number>()
  const segment = ref<number>()
  const play = (row: TrackReplayRow): void => {
    if (!hasPerm('sys:track-replay:view') || !row.sessionId?.trim()) return
    offset.value = undefined
    segment.value = undefined
    currentAppKey.value = String(row.appKey || appKey.value)
    currentSessionId.value = String(row.sessionId ?? '')
    playerVisible.value = true
  }

  /** 问数据等入口：?sessionId=&appKey= → 对齐应用并打开播放抽屉（KeepAlive + :key="route.path" 复用下仅本页路径响应） */
  const applyReplayQuery = (): void => {
    if (route.path !== initialRoutePath) return
    const qApp = typeof route.query.appKey === 'string' ? route.query.appKey.trim() : ''
    if (qApp && qApp !== appKey.value) appKey.value = qApp
    const sid = typeof route.query.sessionId === 'string' ? route.query.sessionId.trim() : ''
    if (!sid || !hasPerm('sys:track-replay:view')) {
      playerVisible.value = false
      return
    }
    offset.value = readOffset(route.query.t)
    segment.value = readOffset(route.query.segment)
    currentAppKey.value = qApp
    currentSessionId.value = sid
    playerVisible.value = true
  }

  onMounted(applyReplayQuery)
  watch(
    () => [
      route.path,
      route.query.sessionId,
      route.query.appKey,
      route.query.t,
      route.query.segment
    ],
    () => applyReplayQuery()
  )

  const closeOverlays = (): void => {
    playerVisible.value = false
  }

  onDeactivated(closeOverlays)
  onBeforeRouteLeave(() => {
    closeOverlays()
  })
</script>

<style lang="scss" scoped>
  .track-replay-page {
    .track-toolbar {
      display: flex;
      flex-wrap: wrap;
      gap: 12px;
      align-items: center;
      margin-bottom: 16px;

      .track-app-select {
        width: 220px;
      }
    }
  }
</style>
