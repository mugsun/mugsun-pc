<!-- 错误问题单：按指纹沉淀的问题闭环（指派/解决/重开）+ release 新增/复发标记；
     列表/详情走 /api/system/track/error-issues*；组内事件仍用 /errors/detail。
     后端未合前 404 → 友好空态「后端未就绪」。不做 warm-flow。 -->
<template>
  <div class="track-error-issue-page art-full-height">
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
        :data="data as any[]"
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
      :title="detailTitle"
      destroy-on-close
    >
      <div v-loading="detailLoading" class="track-issue-detail">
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
          <div class="track-detail-meta">
            <ElTag size="small" :type="errorIssueStatusTagType(detail.status)" effect="plain">
              {{ statusLabel(detail.status) }}
            </ElTag>
            <ElTag
              v-if="releaseFlagKey(detail.releaseFlag)"
              size="small"
              :type="errorIssueReleaseFlagTagType(detail.releaseFlag)"
              effect="plain"
            >
              {{ releaseFlagLabel(detail.releaseFlag) }}
            </ElTag>
            <ElTag size="small" type="danger" effect="plain">
              {{ $t('pages.track.error.fingerprint') }} {{ detail.fingerprint || '-' }}
            </ElTag>
          </div>

          <div class="track-issue-kv">
            <span class="track-issue-k">{{ $t('pages.track.errorIssue.summary') }}</span>
            <span>{{ errorIssueSummary(detail) }}</span>
          </div>
          <div class="track-issue-kv">
            <span class="track-issue-k">Release</span>
            <span>
              {{ detail.firstRelease || '-' }}
              <template v-if="detail.lastRelease && detail.lastRelease !== detail.firstRelease">
                → {{ detail.lastRelease }}
              </template>
            </span>
          </div>
          <div class="track-issue-kv">
            <span class="track-issue-k">{{ $t('pages.track.errorIssue.assignee') }}</span>
            <span>{{ detail.assigneeName || detail.assigneeId || '-' }}</span>
          </div>
          <div class="track-issue-kv">
            <span class="track-issue-k">{{ $t('pages.track.shared.count') }}</span>
            <span>
              {{
                $t('pages.track.errorIssue.countLine', {
                  events: detail.eventCount ?? '-',
                  sessions: detail.sessionCount ?? '-',
                  users: detail.userCount ?? '-'
                })
              }}
            </span>
          </div>
          <div class="track-issue-kv">
            <span class="track-issue-k">{{ $t('pages.track.shared.lastSeen') }}</span>
            <span>{{ fmtTrackTime(detail.lastSeenAt as any) }}</span>
          </div>
          <div v-if="detail.latestUrlPath || detail.latestRoutePath" class="track-issue-kv">
            <span class="track-issue-k">{{ $t('pages.track.shared.page') }}</span>
            <span>
              {{ detail.latestUrlPath || '-'
              }}{{ $t('pages.track.error.routeSuffix', { route: detail.latestRoutePath || '-' }) }}
            </span>
          </div>
          <div v-if="detail.latestStack" class="track-issue-kv">
            <span class="track-issue-k">{{ $t('pages.track.error.stack') }}</span>
            <pre class="art-code-pre art-code-pre--error track-issue-pre">{{
              detail.latestStack
            }}</pre>
          </div>
          <div v-if="detail.recentReleases && detail.recentReleases.length" class="track-issue-kv">
            <span class="track-issue-k">{{ $t('pages.track.errorIssue.recentReleases') }}</span>
            <span>{{ detail.recentReleases.join(', ') }}</span>
          </div>

          <div class="track-issue-actions">
            <ElButton data-gate-action="edit" v-if="canEdit" type="primary" @click="openAssign">
              <ArtSvgIcon icon="ri:user-add-line" class="btn-icon" />
              {{ $t('pages.track.errorIssue.assign') }}
            </ElButton>
            <ElButton
              data-gate-action="edit"
              v-if="canEdit && detail.status !== 'RESOLVED'"
              type="success"
              @click="doResolve"
            >
              <ArtSvgIcon icon="ri:check-line" class="btn-icon" />
              {{ $t('pages.track.errorIssue.resolve') }}
            </ElButton>
            <ElButton
              data-gate-action="edit"
              v-if="canEdit && detail.status === 'RESOLVED'"
              @click="doReopen"
            >
              <ArtSvgIcon icon="ri:refresh-line" class="btn-icon" />
              {{ $t('pages.track.errorIssue.reopen') }}
            </ElButton>
            <ElButton
              data-gate-action="query"
              v-if="canReplay && detail.latestSessionId?.trim()"
              type="primary"
              link
              @click="openReplay(detail.latestSessionId, detail.lastSeenAt, detail.appKey)"
            >
              <ArtSvgIcon icon="ri:play-circle-line" class="btn-icon" />
              {{ $t('pages.track.errorIssue.openReplay') }}
            </ElButton>
            <ElTooltip
              v-else-if="canReplay"
              :content="$t('pages.track.errorIssue.noSession')"
              placement="top"
            >
              <span>
                <ElButton data-gate-action="query" type="primary" link disabled
                  ><ArtSvgIcon icon="ri:play-circle-line" class="btn-icon" />{{
                    $t('pages.track.errorIssue.openReplay')
                  }}</ElButton
                >
              </span>
            </ElTooltip>
            <ElButton
              data-gate-action="query"
              v-if="canViewUser && hasIdentity(detail.latestDistinctId, detail.latestUserId)"
              type="primary"
              link
              @click="openUser(detail.latestDistinctId, detail.appKey, detail.latestUserId)"
            >
              <ArtSvgIcon icon="ri:user-search-line" class="btn-icon" />
              {{ $t('pages.track.errorIssue.openUser') }}
            </ElButton>
            <ElTooltip
              v-else-if="canViewUser"
              :content="$t('pages.track.errorIssue.noUser')"
              placement="top"
            >
              <span>
                <ElButton data-gate-action="query" type="primary" link disabled
                  ><ArtSvgIcon icon="ri:user-search-line" class="btn-icon" />{{
                    $t('pages.track.errorIssue.openUser')
                  }}</ElButton
                >
              </span>
            </ElTooltip>
          </div>

          <!-- 组内最近错误事件（现有 errors/detail） -->
          <div v-if="detail.fingerprint" class="track-issue-events">
            <p class="track-issue-events-title">{{ $t('pages.track.errorIssue.relatedEvents') }}</p>
            <ArtTable
              :loading="eventsLoading"
              :data="eventsData as any[]"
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

    <!-- 指派对话框 -->
    <ElDialog
      v-model="assignVisible"
      :title="$t('pages.track.errorIssue.assignTitle')"
      width="min(420px, 94vw)"
      destroy-on-close
      :close-on-click-modal="false"
    >
      <ElSelect
        v-model="assignUserId"
        filterable
        remote
        clearable
        :remote-method="searchAssignees"
        :loading="assignSearching"
        :placeholder="$t('pages.track.errorIssue.assigneePlaceholder')"
        class="track-assign-select"
      >
        <ElOption v-for="u in assignOptions" :key="u.id" :label="u.label" :value="u.id" />
      </ElSelect>
      <p class="track-assign-hint">{{ $t('pages.track.errorIssue.assignClearHint') }}</p>
      <template #footer>
        <ElButton data-gate-ignore="shell" @click="assignVisible = false">{{
          $t('pages.track.errorIssue.cancel')
        }}</ElButton>
        <ElButton
          data-gate-action="edit"
          type="primary"
          :loading="assignSaving"
          @click="doAssign"
          >{{ $t('pages.track.errorIssue.confirmAssign') }}</ElButton
        >
      </template>
    </ElDialog>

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
  import {
    fetchAssignTrackErrorIssue,
    fetchReopenTrackErrorIssue,
    fetchResolveTrackErrorIssue,
    fetchTrackErrorDetail,
    fetchTrackErrorIssueDetail,
    fetchTrackErrorIssuePage
  } from '@/api/track'
  import { fetchUserPage } from '@/api/user'
  import { fmtTrackTime, useTrackApp } from '@/views/track/shared/useTrackApp'
  import ReplayPlayerDrawer from '@/views/track/shared/ReplayPlayerDrawer.vue'
  import { hasPerm } from '@/utils/permission'
  import { isHttpError } from '@/utils/http/error'
  import {
    errorIssueReleaseFlagKey,
    errorIssueReleaseFlagTagType,
    errorIssueStatusKey,
    errorIssueStatusTagType,
    errorIssueSummary,
    isErrorIssueBackendMissing,
    type ErrorIssueDetail,
    type ErrorIssueStatus
  } from '../../error-issue'
  import {
    ElAlert,
    ElButton,
    ElCheckbox,
    ElDialog,
    ElInput,
    ElMessage,
    ElMessageBox,
    ElOption,
    ElSelect,
    ElTag,
    ElTooltip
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

  // 读：登录即可 / 复用 sys:track-error:list；写：sys:track-error-issue:edit（boot 种子未合前超管可测）
  const canEdit = computed(() => hasPerm('sys:track-error-issue:edit'))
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
  const fetchPage = async (params: Record<string, any>) => {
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
          formatter: (row: any) => errorIssueSummary(row)
        },
        {
          prop: 'status',
          label: t('pages.track.shared.status'),
          width: 82,
          showOverflowTooltip: false,
          formatter: (row: any) =>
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
          formatter: (row: any) => {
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
          label: 'Release',
          width: 96,
          className: 'font-mono-code',
          showOverflowTooltip: true,
          formatter: (row: any) => row.lastRelease || row.firstRelease || '-'
        },
        {
          prop: 'assigneeName',
          label: t('pages.track.errorIssue.assignee'),
          width: 96,
          showOverflowTooltip: true,
          formatter: (row: any) => row.assigneeName || row.assigneeId || '-'
        },
        {
          prop: 'lastSeenAt',
          label: t('pages.track.shared.lastSeen'),
          width: 152,
          className: 'tabular-nums',
          formatter: (row: any) => fmtTrackTime(row.lastSeenAt)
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
          formatter: (row: any) =>
            h(ArtButtonTable, { type: 'view', onClick: () => showDetail(row) })
        }
      ]
    },
    transform: {
      responseAdapter: (resp: any) => ({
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

  const resolveIssueAppKey = (row?: Record<string, any> | null): string => {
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
  const showDetail = async (row: Record<string, any>): Promise<void> => {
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
    detail.value = null
    try {
      const resp = await fetchTrackErrorIssueDetail(target)
      if (generation !== detailGeneration) return
      if (!resp) throw new Error()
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
          formatter: (row: any) => fmtTrackTime(row.time)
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
          label: 'Release',
          width: 110,
          className: 'font-mono-code',
          showOverflowTooltip: true
        }
      ]
    },
    transform: {
      responseAdapter: (resp: any) => ({
        records: resp?.records ?? [],
        total: resp?.totalRow ?? 0,
        current: resp?.pageNumber ?? 1,
        size: resp?.pageSize ?? 10
      })
    }
  })

  // ===== 指派 / 解决 / 重开（保持 string 避免 64 位 Snowflake ID 经 Number 丢精度） =====
  const assignVisible = ref(false)
  const assignUserId = ref<string | undefined>(undefined)
  const assignOptions = ref<Array<{ id: string; label: string }>>([])
  const assignSearching = ref(false)
  const assignSaving = ref(false)

  const openAssign = (): void => {
    assignUserId.value =
      detail.value?.assigneeId !== undefined && detail.value?.assigneeId !== null
        ? String(detail.value.assigneeId)
        : undefined
    if (assignUserId.value && detail.value?.assigneeName) {
      assignOptions.value = [{ id: assignUserId.value, label: String(detail.value.assigneeName) }]
    }
    assignVisible.value = true
  }

  const searchAssignees = async (keyword: string): Promise<void> => {
    assignSearching.value = true
    try {
      const resp: any = await fetchUserPage({
        pageNum: 1,
        pageSize: 20,
        username: keyword || undefined
      })
      assignOptions.value = (resp?.records ?? []).map((u: any) => ({
        id: String(u.id),
        label: `${u.nickname || u.username} (@${u.username})`
      }))
    } finally {
      assignSearching.value = false
    }
  }

  const reloadDetail = async (): Promise<void> => {
    if (!detail.value?.id) return
    await showDetail({
      id: detail.value.id,
      appKey: resolveIssueAppKey(detail.value)
    })
    await loadPage()
  }

  const doAssign = async (): Promise<void> => {
    if (!detail.value?.id) return
    const issueAppKey = resolveIssueAppKey(detail.value)
    if (!issueAppKey) {
      ElMessage.warning(t('pages.track.errorIssue.needAppKey'))
      return
    }
    assignSaving.value = true
    try {
      await fetchAssignTrackErrorIssue({
        id: detail.value.id,
        appKey: issueAppKey,
        assigneeId: assignUserId.value ?? null
      })
      assignVisible.value = false
      await reloadDetail()
    } catch (err) {
      if (isErrorIssueBackendMissing(err) || (isHttpError(err) && err.code === 404)) {
        ElMessage.warning(t('pages.track.errorIssue.backendMissing'))
        return
      }
      throw err
    } finally {
      assignSaving.value = false
    }
  }

  const doResolve = async (): Promise<void> => {
    if (!detail.value?.id) return
    const issueAppKey = resolveIssueAppKey(detail.value)
    if (!issueAppKey) {
      ElMessage.warning(t('pages.track.errorIssue.needAppKey'))
      return
    }
    try {
      await ElMessageBox.confirm(
        t('pages.track.errorIssue.resolveConfirm'),
        t('pages.track.errorIssue.resolve'),
        { type: 'warning' }
      )
    } catch {
      return
    }
    try {
      await fetchResolveTrackErrorIssue({
        id: detail.value.id,
        appKey: issueAppKey
      })
      await reloadDetail()
    } catch (err) {
      if (isErrorIssueBackendMissing(err) || (isHttpError(err) && err.code === 404)) {
        ElMessage.warning(t('pages.track.errorIssue.backendMissing'))
        return
      }
      throw err
    }
  }

  const doReopen = async (): Promise<void> => {
    if (!detail.value?.id) return
    const issueAppKey = resolveIssueAppKey(detail.value)
    if (!issueAppKey) {
      ElMessage.warning(t('pages.track.errorIssue.needAppKey'))
      return
    }
    try {
      await ElMessageBox.confirm(
        t('pages.track.errorIssue.reopenConfirm'),
        t('pages.track.errorIssue.reopen'),
        { type: 'warning' }
      )
    } catch {
      return
    }
    try {
      await fetchReopenTrackErrorIssue({
        id: detail.value.id,
        appKey: issueAppKey
      })
      await reloadDetail()
    } catch (err) {
      if (isErrorIssueBackendMissing(err) || (isHttpError(err) && err.code === 404)) {
        ElMessage.warning(t('pages.track.errorIssue.backendMissing'))
        return
      }
      throw err
    }
  }

  const closeOverlays = (): void => {
    detailVisible.value = false
    replayVisible.value = false
    assignVisible.value = false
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

    .track-detail-meta {
      display: flex;
      flex-wrap: wrap;
      gap: 8px;
      align-items: center;
      margin-bottom: 12px;
    }

    .track-issue-kv {
      display: flex;
      gap: 12px;
      margin-bottom: 10px;
      font-size: 13px;

      .track-issue-k {
        flex-shrink: 0;
        width: 72px;
        color: var(--el-text-color-secondary);
      }
    }

    .track-issue-pre {
      flex: 1;
      min-width: 0;
      max-height: 240px;
    }

    .track-issue-actions {
      display: flex;
      flex-wrap: wrap;
      gap: 8px;
      align-items: center;
      margin: 16px 0;
    }

    .track-issue-events {
      margin-top: 8px;

      .track-issue-events-title {
        margin: 0 0 8px;
        font-size: 14px;
        font-weight: 600;
      }
    }

    .track-assign-select {
      width: 100%;
    }

    .track-assign-hint {
      margin: 8px 0 0;
      font-size: 12px;
      color: var(--el-text-color-secondary);
    }
  }
</style>
