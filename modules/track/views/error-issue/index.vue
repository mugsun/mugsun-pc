<!-- 错误问题单：按指纹沉淀的问题闭环（指派/解决/重开）+ release 新增/复发标记；
     列表/详情走 /api/system/track/error-issues*；组内事件仍用 /errors/detail。
     后端未合前 404 → 友好空态「后端未就绪」。不做 warm-flow。 -->
<template>
  <div class="track-error-issue-page art-full-height rr-block" data-track-mask>
    <div class="track-toolbar">
      <ElSelect
        v-model="appKey"
        :loading="appsLoading"
        :placeholder="$t('pages.track.shared.appPlaceholder')"
        class="track-app-select"
      >
        <ElOption v-for="o in appOptions" :key="o.value" :label="o.label" :value="o.value" />
      </ElSelect>
      <ElInput
        v-model="release"
        clearable
        :placeholder="$t('pages.track.errorIssue.releasePlaceholder')"
        class="track-release-input"
        @keyup.enter="loadPage"
        @clear="loadPage"
      />
      <ElSelect
        v-model="statusFilter"
        clearable
        :placeholder="$t('pages.track.errorIssue.statusPlaceholder')"
        class="track-status-select"
        @change="loadPage"
      >
        <ElOption v-for="s in statusOptions" :key="s.value" :label="s.label" :value="s.value" />
      </ElSelect>
      <ElCheckbox v-model="regressedOnly" @change="loadPage">{{
        $t('pages.track.errorIssue.regressedOnly')
      }}</ElCheckbox>
      <ElButton data-gate-action="query" type="primary" :loading="tableLoading" @click="loadPage"
        ><ArtSvgIcon icon="ri:search-line" class="btn-icon" />{{
          $t('pages.track.shared.search')
        }}</ElButton
      >
    </div>

    <ElAlert
      v-if="backendMissing"
      type="info"
      show-icon
      :closable="false"
      class="track-backend-missing"
      :title="$t('pages.track.errorIssue.backendMissing')"
    />

    <ElCard class="art-table-card">
      <ArtTableHeader
        v-model:columns="columnChecks"
        :loading="tableLoading"
        @refresh="refreshData"
      />

      <ArtTable
        :loading="tableLoading"
        :data="data"
        :columns="displayColumns"
        :pagination="pagination"
        @pagination:size-change="handleSizeChange"
        @pagination:current-change="handleCurrentChange"
      >
      </ArtTable>
    </ElCard>

    <!-- 问题单详情抽屉 -->
    <ElDrawer
      v-model="detailVisible"
      size="min(760px, 100vw)"
      class="rr-block"
      data-track-mask
      :title="detailTitle"
      destroy-on-close
    >
      <div v-loading="detailLoading" class="track-issue-detail rr-block" data-track-mask>
        <template v-if="detailError">
          <ArtEmptyState
            v-if="detailError.missing"
            scene="empty-chart"
            :description="$t('pages.track.errorIssue.backendMissing')"
          >
            <template #actions>
              <ElButton data-gate-action="query" @click="retryDetail">
                {{ t('pages.track.errorIssue.reload') }}
              </ElButton>
            </template>
          </ArtEmptyState>
          <ElAlert
            v-else
            type="error"
            :closable="false"
            :title="t('pages.track.errorIssue.detailFailed')"
          >
            <ElButton data-gate-action="query" @click="retryDetail">
              {{ t('pages.track.errorIssue.reload') }}
            </ElButton>
          </ElAlert>
        </template>
        <template v-else-if="detail">
          <ElTag
            v-if="releaseFlagKey(detail.releaseFlag)"
            size="small"
            :type="errorIssueReleaseFlagTagType(detail.releaseFlag)"
            effect="plain"
          >
            {{ releaseFlagLabel(detail.releaseFlag) }}
          </ElTag>
          <IssueDiagnostics :detail="detail" :events="eventsData" :loading="eventsLoading">
            <IssueActions
              v-if="detailVisible"
              :detail="detail"
              :app-key="resolveIssueAppKey(detail)"
              :can-replay="canReplay"
              :can-view-user="canViewUser"
              :has-user="hasIdentity(detail.latestDistinctId, detail.latestUserId)"
              @replay="openReplay(detail.latestSessionId, detail.lastSeenAt, detail.appKey)"
              @user="openUser(detail.latestDistinctId, detail.appKey, detail.latestUserId)"
              @updated="reloadDetail"
            />
          </IssueDiagnostics>
          <ElAlert
            v-if="detail.fingerprint && eventsError"
            type="error"
            :closable="false"
            :title="t('c6TrackRum.issue.eventsFailed')"
          >
            <ElButton data-gate-action="query" @click="fetchEventsData()">{{
              t('pages.track.errorIssue.reload')
            }}</ElButton>
          </ElAlert>
          <!-- 组内最近错误事件（现有 errors/detail） -->
          <div v-if="detail.fingerprint" class="track-issue-events">
            <p class="track-issue-events-title">{{ $t('pages.track.errorIssue.relatedEvents') }}</p>
            <ArtTable
              :loading="eventsLoading"
              :data="eventsData"
              :columns="eventsColumns"
              :pagination="eventsPagination"
              @pagination:size-change="handleEventsSizeChange"
              @pagination:current-change="handleEventsCurrentChange"
            >
            </ArtTable>
          </div>
        </template>
      </div>
    </ElDrawer>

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
  import ArtEmptyState from '@/components/core/others/art-empty-state/index.vue'
  import ArtSvgIcon from '@/components/core/base/art-svg-icon/index.vue'
  import { computed, h, onDeactivated, ref, watch } from 'vue'
  import { useI18n } from 'vue-i18n'
  import { useWindowSize } from '@vueuse/core'
  import { onBeforeRouteLeave } from 'vue-router'
  import ArtButtonTable from '@/components/core/forms/art-button-table/index.vue'
  import { useTable } from '@/hooks/core/useTable'
  import IssueActions from './modules/IssueActions.vue'
  import IssueDiagnostics from './modules/IssueDiagnostics.vue'
  import {
    type TrackErrorDetailRow,
    fetchTrackErrorDetail,
    fetchTrackErrorIssueDetail,
    fetchTrackErrorIssuePage
  } from '@/api/track'
  import { fmtTrackTime, useTrackApp } from '@/views/track/shared/useTrackApp'
  import ReplayPlayerDrawer from '../replay/modules/ReplayDiagnosticsDrawer.vue'
  import { isHttpError } from '@/utils/http/error'
  import {
    errorIssueReleaseFlagKey,
    errorIssueReleaseFlagTagType,
    errorIssueStatusKey,
    errorIssueStatusTagType,
    errorIssueSummary,
    isErrorIssueBackendMissing,
    type ErrorIssueDetail,
    type ErrorIssueRecord,
    type ErrorIssueStatus
  } from '../../error-issue'
  import {
    ElAlert,
    ElButton,
    ElCheckbox,
    ElInput,
    ElMessage,
    ElOption,
    ElSelect,
    ElTag
  } from 'element-plus'

  defineOptions({ name: 'TrackErrorIssue' })

  const { t } = useI18n()

  const { appOptions, appKey, appsLoading } = useTrackApp()

  const release = ref('')
  const statusFilter = ref<ErrorIssueStatus | ''>('')
  const regressedOnly = ref(false)
  const backendMissing = ref(false)
  const initialLoading = ref(true)
  const { width: viewportWidth } = useWindowSize()
  const isNarrow = computed(() => viewportWidth.value <= 640)

  const {
    canReplay,
    canViewUser,
    hasIdentity,
    replayVisible,
    replaySessionId,
    replayAppKey,
    errorTs,
    openReplay,
    openUser,
    eventActions
  } = useErrorLinks(appKey)

  const statusOptions = computed(() =>
    (['OPEN', 'ASSIGNED', 'RESOLVED'] as ErrorIssueStatus[]).map((value) => ({
      value,
      label: t(`pages.track.errorIssue.status.${errorIssueStatusKey(value)}`)
    }))
  )

  const statusLabel = (status?: string | null): string =>
    t(`pages.track.errorIssue.status.${errorIssueStatusKey(status)}`)

  const releaseFlagKey = errorIssueReleaseFlagKey
  const releaseFlagLabel = (flag?: string | null): string => {
    const key = errorIssueReleaseFlagKey(flag)
    return key ? t(`pages.track.errorIssue.releaseFlag.${key}`) : ''
  }

  /** 包装列表 API：404 → 空列表 + backendMissing；其它错误仍抛出 */
  const fetchPage = async (params: Parameters<typeof fetchTrackErrorIssuePage>[0]) => {
    try {
      const resp = await fetchTrackErrorIssuePage(params)
      backendMissing.value = false
      return resp
    } catch (err) {
      if (isErrorIssueBackendMissing(err) || (isHttpError(err) && err.code === 404)) {
        backendMissing.value = true
        return {
          records: [],
          totalRow: 0,
          pageNumber: params.pageNum ?? 1,
          pageSize: params.pageSize ?? 20
        }
      }
      backendMissing.value = false
      throw err
    }
  }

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
      apiFn: fetchPage,
      apiParams: { pageNum: 1, pageSize: 20 },
      immediate: false,
      paginationKey: { current: 'pageNum', size: 'pageSize' },
      columnsFactory: () => [
        { type: 'index', width: 56, fixed: 'left', label: t('pages.track.shared.index') },
        {
          prop: 'summary',
          label: t('pages.track.errorIssue.summary'),
          minWidth: 160,
          fixed: 'left',
          showOverflowTooltip: true,
          formatter: (row: ErrorIssueRecord) => errorIssueSummary(row)
        },
        {
          prop: 'status',
          label: t('pages.track.shared.status'),
          width: 82,
          showOverflowTooltip: false,
          formatter: (row: ErrorIssueRecord) =>
            h(
              ElTag,
              { size: 'small', type: errorIssueStatusTagType(row.status), effect: 'plain' },
              () => statusLabel(row.status)
            )
        },
        {
          prop: 'releaseFlag',
          label: t('pages.track.errorIssue.releaseFlagLabel'),
          width: 96,
          showOverflowTooltip: false,
          formatter: (row: ErrorIssueRecord) => {
            const key = errorIssueReleaseFlagKey(row.releaseFlag)
            if (!key) return row.regressed ? releaseFlagLabel('REGRESSED') : '-'
            return h(
              ElTag,
              {
                size: 'small',
                type: errorIssueReleaseFlagTagType(row.releaseFlag),
                effect: 'plain'
              },
              () => releaseFlagLabel(row.releaseFlag)
            )
          }
        },
        {
          prop: 'lastRelease',
          label: t('c6TrackRum.issue.release'),
          width: 96,
          className: 'font-mono-code',
          showOverflowTooltip: true,
          formatter: (row: ErrorIssueRecord) => row.lastRelease || row.firstRelease || '-'
        },
        {
          prop: 'assigneeName',
          label: t('pages.track.errorIssue.assignee'),
          width: 96,
          showOverflowTooltip: true,
          formatter: (row: ErrorIssueRecord) => row.assigneeName || row.assigneeId || '-'
        },
        {
          prop: 'lastSeenAt',
          label: t('pages.track.shared.lastSeen'),
          width: 152,
          className: 'tabular-nums',
          formatter: (row: ErrorIssueRecord) => fmtTrackTime(row.lastSeenAt ?? undefined)
        },
        {
          prop: 'eventCount',
          label: t('pages.track.shared.count'),
          width: 72,
          align: 'right',
          headerAlign: 'right',
          className: 'tabular-nums'
        },
        {
          prop: 'operation',
          label: t('pages.track.shared.operation'),
          width: 76,
          fixed: 'right',
          formatter: (row: ErrorIssueRecord) =>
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

  const tableLoading = computed(() => loading.value || appsLoading.value || initialLoading.value)

  const displayColumns = computed(() =>
    (columns?.value ?? []).map((col) => {
      if (!isNarrow.value) return col
      if (col.type === 'index') return { ...col, width: 48, fixed: undefined }
      if (col.prop === 'summary') return { ...col, minWidth: 140, fixed: undefined }
      return { ...col, fixed: undefined }
    })
  )

  const loadPage = async (): Promise<void> => {
    if (!appKey.value) {
      if (!appsLoading.value) initialLoading.value = false
      return
    }
    replaceSearchParams({
      appKey: appKey.value,
      release: release.value.trim() || undefined,
      status: statusFilter.value || undefined,
      regressedOnly: regressedOnly.value || undefined,
      pageNum: 1,
      pageSize: pagination.size || 20
    })
    try {
      await fetchData()
    } finally {
      initialLoading.value = false
    }
  }

  watch(appKey, loadPage, { immediate: true })
  watch([appKey, appsLoading], ([key, busy]) => {
    if (!key && !busy) initialLoading.value = false
  })

  // ===== 详情 =====
  const detailVisible = ref(false)
  const detailLoading = ref(false)
  const detailError = ref<{ id: string | number; appKey: string; missing: boolean }>()
  const detail = ref<ErrorIssueDetail | null>(null)
  const detailTitle = computed(() =>
    t('pages.track.errorIssue.detailTitle', {
      msg: detail.value ? errorIssueSummary(detail.value) : '-'
    })
  )

  const resolveIssueAppKey = (row?: { appKey?: string } | null): string => {
    return String(appKey.value || row?.appKey || detail.value?.appKey || '').trim()
  }

  let detailGeneration = 0
  watch(
    detailVisible,
    (visible) => {
      if (visible) return
      ++detailGeneration
      detailLoading.value = false
      detailError.value = undefined
    },
    { flush: 'sync' }
  )
  const retryDetail = () => {
    if (detailVisible.value && detailError.value && !detailLoading.value) {
      void showDetail(detailError.value)
    }
  }
  const showDetail = async (row: {
    id: ErrorIssueRecord['id']
    appKey?: string
  }): Promise<void> => {
    if (row?.id === undefined || row?.id === null || row?.id === '') {
      ElMessage.warning(t('pages.track.errorIssue.needId'))
      return
    }
    const issueAppKey = resolveIssueAppKey(row)
    if (!issueAppKey) {
      ElMessage.warning(t('pages.track.errorIssue.needAppKey'))
      return
    }
    const generation = ++detailGeneration
    const target = { id: row.id, appKey: issueAppKey }
    detailVisible.value = true
    detailLoading.value = true
    detailError.value = undefined
    cancelEvents?.()
    clearEvents?.()
    detail.value = null
    try {
      const resp = await fetchTrackErrorIssueDetail(target)
      if (generation !== detailGeneration) return
      if (!resp || (resp.appKey && resp.appKey !== issueAppKey)) throw new Error()
      detail.value = resp
      if (detail.value?.fingerprint) {
        replaceEventsParams({
          appKey: issueAppKey,
          fingerprint: detail.value.fingerprint,
          pageNum: 1,
          pageSize: 10
        })
        await fetchEventsData()
      }
    } catch (err) {
      // 组内事件有独立的表格状态，不覆盖已成功加载的详情。
      if (generation !== detailGeneration || detail.value) return
      detailError.value = {
        ...target,
        missing: isErrorIssueBackendMissing(err) || (isHttpError(err) && err.code === 404)
      }
    } finally {
      if (generation === detailGeneration) detailLoading.value = false
    }
  }

  // 组内事件（现有 errors/detail）
  const {
    columns: eventsColumns,
    error: eventsError,
    clearData: clearEvents,
    cancelRequest: cancelEvents,
    data: eventsData,
    loading: eventsLoading,
    pagination: eventsPagination,
    handleSizeChange: handleEventsSizeChange,
    handleCurrentChange: handleEventsCurrentChange,
    fetchData: fetchEventsData,
    replaceSearchParams: replaceEventsParams
  } = useTable({
    core: {
      apiFn: fetchTrackErrorDetail,
      apiParams: { pageNum: 1, pageSize: 10 },
      immediate: false,
      paginationKey: { current: 'pageNum', size: 'pageSize' },
      columnsFactory: () => [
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
          fixed: 'left',
          className: 'tabular-nums',
          formatter: (row: TrackErrorDetailRow) => fmtTrackTime(row.time)
        },
        {
          prop: 'message',
          label: t('pages.track.error.message'),
          minWidth: 200,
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

  const reloadDetail = async (): Promise<void> => {
    if (!detail.value?.id) return
    await showDetail({
      id: detail.value.id,
      appKey: resolveIssueAppKey(detail.value)
    })
    await loadPage()
  }

  const closeOverlays = (): void => {
    detailVisible.value = false
    replayVisible.value = false
  }

  watch(appKey, closeOverlays)
  onDeactivated(closeOverlays)
  onBeforeRouteLeave(() => {
    closeOverlays()
  })
</script>

<style lang="scss" scoped>
  .track-error-issue-page {
    .track-toolbar {
      display: flex;
      flex-wrap: wrap;
      gap: 12px;
      align-items: center;
      margin-bottom: 16px;

      .track-app-select {
        width: 220px;
      }

      .track-release-input {
        width: 180px;
      }

      .track-status-select {
        width: 140px;
      }

      @media (width <= 640px) {
        gap: 8px;

        .track-app-select,
        .track-release-input {
          width: 100%;
        }

        .track-status-select {
          flex: 1 1 120px;
          width: auto;
        }
      }
    }

    .track-backend-missing {
      margin-bottom: 12px;
    }

    .track-issue-detail {
      display: flex;
      flex-direction: column;
      min-height: 240px;

      :deep(.art-empty-state) {
        margin: auto;
      }
    }

    .track-issue-events {
      margin-top: 8px;

      .track-issue-events-title {
        margin: 0 0 8px;
        font-size: 14px;
        font-weight: 600;
      }
    }
  }
</style>
