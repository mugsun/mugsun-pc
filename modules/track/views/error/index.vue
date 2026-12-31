<!-- 错误监控：按指纹分组的错误列表 + 组内事件分页详情抽屉（堆栈/上下文展开，纯文本渲染防 XSS） -->
<template>
  <div class="track-error-page art-full-height rr-block" data-track-mask>
    <!-- 工具栏：应用选择（5 页共享选中态）+ 统计天数 -->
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
    </div>

    <ElCard class="art-table-card">
      <ArtTableHeader v-model:columns="columnChecks" :loading="loading" @refresh="refreshData" />

      <ArtTable
        :loading="loading"
        :data="data"
        :columns="columns"
        :pagination="pagination"
        @pagination:size-change="handleSizeChange"
        @pagination:current-change="handleCurrentChange"
      >
      </ArtTable>
    </ElCard>

    <!-- 指纹组内错误事件详情抽屉 -->
    <ElDrawer
      v-model="detailVisible"
      class="rr-block"
      data-track-mask
      size="min(760px, 100vw)"
      :title="$t('pages.track.error.detailTitle', { msg: currentMessage })"
      destroy-on-close
    >
      <div class="track-detail-meta">
        <ElTag size="small" type="danger" effect="plain"
          >{{ $t('pages.track.error.fingerprint') }} {{ currentFingerprint }}</ElTag
        >
        <span class="track-detail-count">
          {{
            $t('pages.track.error.detailCount', {
              total: detailPagination.total,
              sessions: current?.sessionCount ?? '-'
            })
          }}
        </span>
      </div>
      <ArtTable
        ref="detailTableRef"
        :loading="detailLoading"
        :data="detailData"
        :columns="detailColumns"
        :pagination="detailPagination"
        @row-click="toggleDetailRow"
        @pagination:size-change="handleDetailSizeChange"
        @pagination:current-change="handleDetailCurrentChange"
      >
      </ArtTable>
    </ElDrawer>

    <!-- 会话回放播放器抽屉（与回放列表页共用组件，嵌套于错误详情之上） -->
    <ReplayPlayerDrawer
      v-model:visible="replayVisible"
      :session-id="replaySessionId"
      :app-key="replayAppKey"
      :error-ts="errorTs"
    />
  </div>
</template>

<script setup lang="ts">
  import { useErrorLinks } from '../shared/useErrorLinks'
  import { computed, h, onDeactivated, ref, watch } from 'vue'
  import { useI18n } from 'vue-i18n'
  import { onBeforeRouteLeave } from 'vue-router'
  import ArtButtonTable from '@/components/core/forms/art-button-table/index.vue'
  import { useTable } from '@/hooks/core/useTable'
  import {
    fetchTrackErrorDetail,
    fetchTrackErrorPage,
    type TrackErrorDetailRow,
    type TrackErrorGroupRow
  } from '@/api/track'
  import { fmtTrackTime, useActiveWatch, useTrackApp } from '@/views/track/shared/useTrackApp'
  import ReplayEntryButton from '@/views/track/shared/ReplayEntryButton.vue'
  import ReplayPlayerDrawer from '../replay/modules/ReplayDiagnosticsDrawer.vue'
  import StackRestore from '@/views/track/error/modules/stack-restore.vue'
  import { hasPerm } from '@/utils/permission'
  import { ElMessage, ElOption, ElRadioButton, ElRadioGroup, ElSelect, ElTag } from 'element-plus'

  defineOptions({ name: 'TrackError' })

  const { t } = useI18n()

  const { appOptions, selectedApp, appKey, days, appsLoading } = useTrackApp()
  const { replayVisible, replaySessionId, replayAppKey, errorTs, openReplay, eventActions } =
    useErrorLinks(appKey)
  const replayEnabled = computed(() => Number(selectedApp.value?.replayEnabled) === 1)

  // ===== 指纹分组列表 =====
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
      apiFn: fetchTrackErrorPage,
      apiParams: { pageNum: 1, pageSize: 20 },
      // 首载等 appKey 就绪后手动触发，避免空 appKey 打一次无效请求
      immediate: false,
      paginationKey: { current: 'pageNum', size: 'pageSize' },
      columnsFactory: () => [
        { type: 'index', width: 64, fixed: 'left', label: t('pages.track.shared.index') },
        {
          prop: 'message',
          label: t('pages.track.error.summary'),
          minWidth: 220,
          fixed: 'left',
          showOverflowTooltip: true
        },
        {
          prop: 'eventCount',
          label: t('pages.track.shared.count'),
          width: 100,
          align: 'right',
          headerAlign: 'right',
          className: 'tabular-nums'
        },
        {
          prop: 'sessionCount',
          label: t('pages.track.error.affectedSessions'),
          width: 100,
          align: 'right',
          headerAlign: 'right',
          className: 'tabular-nums'
        },
        {
          prop: 'firstTime',
          label: t('pages.track.error.firstSeen'),
          width: 176,
          className: 'tabular-nums',
          formatter: (row: TrackErrorGroupRow) => fmtTrackTime(row.firstTime)
        },
        {
          prop: 'lastTime',
          label: t('pages.track.shared.lastSeen'),
          width: 176,
          className: 'tabular-nums',
          formatter: (row: TrackErrorGroupRow) => fmtTrackTime(row.lastTime)
        },
        {
          prop: 'operation',
          label: t('pages.track.shared.operation'),
          width: 92,
          fixed: 'right',
          formatter: (row: TrackErrorGroupRow) =>
            h(ArtButtonTable, { type: 'view', onClick: () => showDetail(row) })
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

  const loadPage = async (): Promise<void> => {
    if (!appKey.value) return
    replaceSearchParams({
      appKey: appKey.value,
      days: days.value,
      pageNum: 1,
      pageSize: pagination.size || 20
    })
    await fetchData()
  }

  // 应用/天数变化即重查（keepAlive 失活时不发后台无效请求，切回时同步）
  useActiveWatch([appKey, days], () => void loadPage(), { immediate: true })

  // ===== 组内事件分页（抽屉内独立 useTable 实例） =====
  const detailVisible = ref(false)
  const detailTableRef = ref<{
    elTableRef?: { toggleRowExpansion: (row: TrackErrorDetailRow) => void }
  } | null>(null)
  const current = ref<TrackErrorGroupRow>()
  const currentFingerprint = ref('')
  const currentMessage = ref('')

  const toggleDetailRow = (row: TrackErrorDetailRow): void => {
    detailTableRef.value?.elTableRef?.toggleRowExpansion(row)
  }

  /** props 为 JSON 字符串（含 breadcrumbs），美化展示；解析失败回退原文。纯文本渲染 */
  const prettyProps = (raw?: string | null): string => {
    if (!raw) return '-'
    try {
      return JSON.stringify(JSON.parse(raw), null, 2)
    } catch {
      return raw
    }
  }

  const expandRow = (row: TrackErrorDetailRow) =>
    h('div', { class: 'track-error-expand rr-block', 'data-track-mask': '' }, [
      h('div', { class: 'track-error-kv' }, [
        h('span', { class: 'track-error-k' }, t('pages.track.shared.page')),
        h(
          'span',
          `${row.urlPath || '-'}${t('pages.track.error.routeSuffix', { route: row.routePath || '-' })}`
        )
      ]),
      h('div', { class: 'track-error-kv' }, [
        h('span', { class: 'track-error-k' }, t('c6TrackRum.issue.release')),
        h('span', row.release || '-')
      ]),
      h('div', { class: 'track-error-kv' }, [
        h('span', { class: 'track-error-k' }, t('pages.track.shared.session')),
        h(
          'span',
          t('pages.track.error.sessionVisitor', {
            session: row.sessionId || '-',
            visitor: row.distinctId || '-'
          })
        )
      ]),
      // 会话回放联动：仅在当前应用已开启回放时探测回放块；未开启或无回放展示柔和占位符
      hasPerm('sys:track-replay:view')
        ? h('div', { class: 'track-error-kv' }, [
            h('span', { class: 'track-error-k' }, t('pages.track.error.sessionReplay')),
            h(ReplayEntryButton, {
              sessionId: row.sessionId,
              enabled: replayEnabled.value,
              onOpen: (id: string) => openReplay(id, row.time, row.appKey)
            })
          ])
        : null,
      h('div', { class: 'track-error-kv' }, [
        h('span', { class: 'track-error-k' }, t('pages.track.error.eventId')),
        h('span', row.eventId || '-')
      ]),
      h('div', { class: 'track-error-kv' }, [
        h('span', { class: 'track-error-k' }, t('pages.track.error.stack')),
        h('pre', { class: 'art-code-pre art-code-pre--error track-error-pre' }, row.stack || '-')
      ]),
      // 堆栈还原：仅带 release 的错误行可定位符号表；组件内自查符号表存在性并给引导
      row.release
        ? h('div', { class: 'track-error-kv' }, [
            h('span', { class: 'track-error-k' }, t('pages.track.error.restore')),
            h(StackRestore, { appKey: appKey.value, release: row.release, stack: row.stack || '' })
          ])
        : null,
      h('div', { class: 'track-error-kv' }, [
        h('span', { class: 'track-error-k' }, t('pages.track.error.context')),
        h('pre', { class: 'art-code-pre track-error-pre' }, prettyProps(row.props))
      ])
    ])

  const {
    columns: detailColumns,
    data: detailData,
    clearData: clearDetail,
    loading: detailLoading,
    pagination: detailPagination,
    handleSizeChange: handleDetailSizeChange,
    handleCurrentChange: handleDetailCurrentChange,
    fetchData: fetchDetailData,
    replaceSearchParams: replaceDetailParams
  } = useTable({
    core: {
      apiFn: fetchTrackErrorDetail,
      apiParams: { pageNum: 1, pageSize: 10 },
      immediate: false,
      paginationKey: { current: 'pageNum', size: 'pageSize' },
      columnsFactory: () => [
        { type: 'expand', formatter: (row: TrackErrorDetailRow) => expandRow(row) },
        {
          prop: 'operation',
          label: t('pages.track.shared.operation'),
          minWidth: 184,
          formatter: eventActions
        },
        {
          prop: 'time',
          label: t('pages.track.shared.time'),
          width: 176,
          className: 'tabular-nums',
          formatter: (row: TrackErrorDetailRow) => fmtTrackTime(row.time)
        },
        {
          prop: 'message',
          label: t('pages.track.error.message'),
          minWidth: 220,
          showOverflowTooltip: true
        },
        {
          prop: 'urlPath',
          label: t('pages.track.shared.page'),
          minWidth: 180,
          className: 'font-mono-code',
          showOverflowTooltip: true
        },
        {
          prop: 'release',
          label: t('c6TrackRum.issue.release'),
          width: 110,
          className: 'font-mono-code',
          showOverflowTooltip: true
        }
      ]
    },
    transform: {
      responseAdapter: (resp) => ({
        records: resp?.records ?? [],
        total: resp?.totalRow ?? 0,
        current: resp?.pageNumber ?? 1,
        size: resp?.pageSize ?? 10
      })
    }
  })

  const showDetail = async (row: TrackErrorGroupRow): Promise<void> => {
    if (!String(row.fingerprint ?? '').trim()) {
      ElMessage.warning(t('pages.track.error.needFingerprint'))
      return
    }
    current.value = row
    currentFingerprint.value = String(row.fingerprint ?? '')
    currentMessage.value = row.message || '-'
    detailVisible.value = true
    clearDetail()
    replaceDetailParams({
      appKey: appKey.value,
      fingerprint: currentFingerprint.value,
      days: days.value,
      pageNum: 1,
      pageSize: 10
    })
    await fetchDetailData()
  }

  const closeOverlays = (): void => {
    detailVisible.value = false
    replayVisible.value = false
  }

  watch([appKey, days], closeOverlays)
  onDeactivated(closeOverlays)
  onBeforeRouteLeave(() => {
    closeOverlays()
  })
</script>

<style lang="scss" scoped>
  .track-error-page {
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

    .track-detail-meta {
      display: flex;
      gap: 12px;
      align-items: center;
      margin-bottom: 12px;

      .track-detail-count {
        font-size: 13px;
        color: var(--el-text-color-secondary);
      }
    }

    // 展开行内容渲染在 ArtTable 内部（无 scoped 属性），用 :deep 命中
    :deep(.track-error-expand) {
      padding: 8px 16px;

      .track-error-kv {
        display: flex;
        gap: 12px;
        margin-bottom: 8px;
        font-size: 13px;

        .track-error-k {
          flex-shrink: 0;
          width: 56px;
          color: var(--el-text-color-secondary);
        }
      }

      .track-error-pre {
        flex: 1;
        min-width: 0;
        max-height: 240px;
      }
    }
  }
</style>
