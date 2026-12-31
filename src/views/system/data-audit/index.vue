<!-- 数据变更记录：字段级 diff 时间轴 + 原始快照前后对比高亮 -->
<template>
  <div class="data-audit-page art-full-height">
    <ArtSearchBar
      v-model="searchForm"
      :items="searchItems"
      :span="6"
      @search="handleSearch"
      @reset="handleResetSearch"
    />
    <ElCard class="art-table-card">
      <ArtTableHeader v-model:columns="columnChecks" :loading="loading" @refresh="refreshData" />
      <ElAlert
        v-if="!loading && !error && data.length === 0"
        class="data-audit-empty"
        type="info"
        :closable="false"
        :title="
          hasFilter ? $t('pages.system.dataAudit.emptySearch') : $t('pages.system.dataAudit.empty')
        "
      />

      <ArtTable
        :loading="loading"
        :data="data as CrudRow[]"
        :error-message="error?.message || ''"
        @retry="refreshData"
        :columns="columns"
        :pagination="pagination"
        @pagination:size-change="handleSizeChange"
        @pagination:current-change="handleCurrentChange"
      >
      </ArtTable>

      <ElDialog
        v-model="detailVisible"
        @close="closeDetail"
        :title="$t('pages.system.dataAudit.detailTitle')"
        width="min(820px, 94vw)"
        align-center
        destroy-on-close
        :close-on-click-modal="false"
      >
        <ElSkeleton v-if="detailLoading" :rows="4" animated />
        <ElAlert
          v-else-if="detailFailed"
          type="error"
          :closable="false"
          :title="t('common.session.loadFailed')"
        >
          <ElButton data-gate-action="query" @click="retryDetail">{{
            t('common.session.retry')
          }}</ElButton>
        </ElAlert>
        <template v-else-if="current">
          <ElDescriptions
            :column="narrow ? 1 : 2"
            border
            size="small"
            label-width="88px"
            class="da-desc"
          >
            <ElDescriptionsItem :label="$t('pages.system.dataAudit.bizObject')">
              <ElTag type="info" size="small">{{ bizLabel(current.bizTable) }}</ElTag>
            </ElDescriptionsItem>
            <ElDescriptionsItem :label="$t('pages.system.dataAudit.bizId')">
              <code class="da-code">{{ current.bizId || '—' }}</code>
            </ElDescriptionsItem>
            <ElDescriptionsItem :label="$t('pages.system.dataAudit.operator')">{{
              current.operatorName || current.operator || '—'
            }}</ElDescriptionsItem>
            <ElDescriptionsItem :label="$t('pages.system.dataAudit.time')">
              <span class="tabular-nums">{{ formatTableTime(current.createTime) }}</span>
            </ElDescriptionsItem>
            <ElDescriptionsItem :label="$t('pages.system.dataAudit.action')">
              <ElTag :type="actionTagType(current.action)" size="small">
                {{ actionLabel(current.action) }}
              </ElTag>
            </ElDescriptionsItem>
            <ElDescriptionsItem :label="$t('pages.system.dataAudit.httpMethod')">
              <ArtHttpMethodTag v-if="current.httpMethod" :method="current.httpMethod" />
              <span v-else>—</span>
            </ElDescriptionsItem>
            <ElDescriptionsItem :label="$t('pages.system.dataAudit.requestPath')">
              <code class="da-code">{{ current.requestPath || '—' }}</code>
            </ElDescriptionsItem>
            <ElDescriptionsItem :label="$t('pages.system.dataAudit.clientIp')">
              <code class="da-code">{{ current.clientIp || '—' }}</code>
            </ElDescriptionsItem>
          </ElDescriptions>

          <div class="audit-diff-filter">
            <ElSwitch
              v-model="changedOnly"
              :active-text="t('c5OpsNotify.audit.changedOnly')"
              :aria-label="t('c5OpsNotify.audit.changedOnly')"
            />
            <ElTag size="small" type="info">
              {{ t('c5OpsNotify.audit.count', counts) }}
            </ElTag>
          </div>
          <ElDivider content-position="left">{{
            $t('pages.system.dataAudit.fieldChanges')
          }}</ElDivider>
          <ElTimeline v-if="changes.length" class="da-timeline">
            <ElTimelineItem
              v-for="(c, i) in changes"
              :key="i"
              type="primary"
              :hollow="true"
              :timestamp="c.label"
              placement="top"
            >
              <div class="change-line">
                <span class="old">{{ c.old || $t('pages.system.dataAudit.emptyText') }}</span>
                <ArtSvgIcon class="arrow" icon="ri:arrow-right-line" />
                <span class="new">{{ c.new || $t('pages.system.dataAudit.emptyText') }}</span>
              </div>
            </ElTimelineItem>
          </ElTimeline>
          <ArtEmptyState
            scene="empty-data"
            size="compact"
            v-else
            :description="$t('pages.system.dataAudit.noFieldChanges')"
          />

          <ElDivider content-position="left">{{
            $t('pages.system.dataAudit.snapshotDiff')
          }}</ElDivider>
          <ElButton
            data-gate-action="query"
            :aria-expanded="diffOpen"
            @click="diffOpen = !diffOpen"
          >
            {{ t(diffOpen ? 'pages.system.logShared.collapse' : 'pages.system.logShared.compare') }}
          </ElButton>
          <template v-if="diffOpen">
            <div v-if="diffFragment" v-safe-diff="diffFragment" class="diff-view"></div>
            <ElAlert
              v-else
              type="info"
              :closable="false"
              :title="t('pages.system.logShared.noDiff')"
            />
          </template>
          <ArtEmptyState
            v-if="noChanges"
            scene="empty-data"
            size="compact"
            :description="t('c5OpsNotify.audit.noChanges')"
          />
          <template v-else>
            <h4>{{ t('pages.system.logShared.before') }}</h4>
            <LogPayloadViewer :value="visibleSnapshots.before" />
            <h4>{{ t('pages.system.logShared.after') }}</h4>
            <LogPayloadViewer :value="visibleSnapshots.after" />
          </template>
        </template>
      </ElDialog>
    </ElCard>
  </div>
</template>

<script setup lang="ts">
  import ArtEmptyState from '@/components/core/others/art-empty-state/index.vue'
  import ArtHttpMethodTag from '@/components/core/tables/art-http-method-tag/index.vue'
  import { h, computed, ref, watch, type DirectiveBinding } from 'vue'
  import { useWindowSize } from '@vueuse/core'
  import ArtButtonTable from '@/components/core/forms/art-button-table/index.vue'
  import { useCrud, type CrudRow } from '@/hooks/core/useCrud'
  import {
    useLogPage,
    logListOptions,
    bindLogFilters,
    rangeQuery,
    readLogRange
  } from '../log/shared/useLogPage'
  import LogPayloadViewer from '../log/shared/LogPayloadViewer.vue'
  import { fetchDataAuditPage, fetchDataAuditDetail } from '@/api/system-manage'
  import { formatTableTime } from '@/utils/date'
  import { ElTag } from 'element-plus'
  import {
    buildDiffEntries,
    filteredSnapshot,
    formatBigIntSafeJson,
    hasUnchangedSnapshots,
    parseChanges,
    snapshotText
  } from './snapshots'
  import { createTwoFilesPatch } from 'diff'
  import { html as renderDiff } from 'diff2html'
  import DOMPurify from 'dompurify'
  import 'diff2html/bundles/css/diff2html.min.css'
  import { useI18n } from 'vue-i18n'

  defineOptions({ name: 'DataAudit' })

  const { t } = useI18n()
  interface LogDetail {
    id: string | number
    bizTable: string
    bizId?: string
    operator?: string
    operatorName?: string
    createTime?: string
    action?: string
    httpMethod?: string
    requestPath?: string
    clientIp?: string
    beforeData?: unknown
    afterData?: unknown
    changeContent?: unknown
  }
  const filterFields = ['bizTable', 'action', 'requestPath']
  const {
    timeItem,
    detailVisible,
    detail: current,
    openDetail,
    detailLoading,
    detailFailed,
    closeDetail,
    retryDetail
  } = useLogPage<LogDetail>((id) => fetchDataAuditDetail({ id }))
  const { width: viewportWidth } = useWindowSize()
  const narrow = computed(() => viewportWidth.value <= 768)

  const BIZ_LABEL_KEYS: Record<string, string> = {
    sys_user: 'pages.system.dataAudit.bizSysUser',
    sys_role: 'pages.system.dataAudit.bizSysRole',
    sys_dept: 'pages.system.dataAudit.bizSysDept',
    sys_post: 'pages.system.dataAudit.bizSysPost',
    sys_menu: 'pages.system.dataAudit.bizSysMenu',
    sys_dict: 'pages.system.dataAudit.bizSysDict',
    sys_param: 'pages.system.dataAudit.bizSysParam',
    sys_tenant: 'pages.system.dataAudit.bizSysTenant',
    sys_tenant_package: 'pages.system.dataAudit.bizSysTenantPackage',
    sys_tenant_datasource: 'pages.system.dataAudit.bizSysTenantDatasource',
    sys_api_key: 'pages.system.dataAudit.bizSysApiKey',
    sys_oauth_client: 'pages.system.dataAudit.bizSysOauthClient',
    sys_notice: 'pages.system.dataAudit.bizSysNotice',
    sys_message: 'pages.system.dataAudit.bizSysMessage',
    sys_oss: 'pages.system.dataAudit.bizSysOss',
    sys_sms: 'pages.system.dataAudit.bizSysSms',
    sys_client: 'pages.system.dataAudit.bizSysClient',
    biz_customer: 'pages.system.dataAudit.bizCustomer'
  }
  const bizLabel = (key: string): string => (BIZ_LABEL_KEYS[key] ? t(BIZ_LABEL_KEYS[key]) : key)

  const actionLabel = (value?: string): string => {
    if (value === 'create') return t('pages.system.dataAudit.create')
    if (value === 'update') return t('pages.system.dataAudit.update')
    if (value === 'delete') return t('pages.system.dataAudit.delete')
    return value || '—'
  }

  const actionTagType = (value?: string): 'success' | 'warning' | 'danger' | 'info' => {
    if (value === 'create') return 'success'
    if (value === 'update') return 'warning'
    if (value === 'delete') return 'danger'
    return 'info'
  }

  const searchForm = ref({
    timeRange: undefined as string[] | undefined,
    bizTable: '',
    action: '',
    requestPath: ''
  })
  const hasFilter = computed(
    () =>
      !!(
        searchForm.value.timeRange?.length ||
        searchForm.value.bizTable ||
        searchForm.value.action ||
        searchForm.value.requestPath
      )
  )
  const syncSearchFormFromUrl = (params: Record<string, unknown>) => {
    searchForm.value = {
      timeRange: readLogRange(params),
      bizTable: typeof params.bizTable === 'string' ? params.bizTable : '',
      action: typeof params.action === 'string' ? params.action : '',
      requestPath: typeof params.requestPath === 'string' ? params.requestPath : ''
    }
  }
  const searchItems = computed(() => [
    timeItem.value,
    {
      key: 'bizTable',
      label: t('pages.system.dataAudit.bizObject'),
      type: 'input',
      props: { placeholder: t('pages.system.dataAudit.bizTablePlaceholder'), clearable: true }
    },
    {
      key: 'action',
      label: t('pages.system.dataAudit.action'),
      type: 'select',
      props: {
        placeholder: t('pages.system.dataAudit.actionAll'),
        clearable: true,
        options: [
          { label: t('pages.system.dataAudit.create'), value: 'create' },
          { label: t('pages.system.dataAudit.update'), value: 'update' },
          { label: t('pages.system.dataAudit.delete'), value: 'delete' }
        ]
      }
    },
    {
      key: 'requestPath',
      label: t('pages.system.dataAudit.requestPath'),
      type: 'input',
      props: { placeholder: t('pages.system.dataAudit.requestPathPlaceholder'), clearable: true }
    }
  ])

  const changedOnly = ref(false)
  const entries = computed(() =>
    buildDiffEntries(current.value?.beforeData, current.value?.afterData)
  )
  const fieldChanges = computed(() => {
    const reported = parseChanges(current.value?.changeContent)
    if (reported.length) {
      const byKey = new Map(entries.value.map((entry) => [entry.key, entry.changed]))
      return reported.map((row) => ({
        ...row,
        changed: byKey.get(row.label) ?? row.old !== row.new
      }))
    }
    return entries.value.map((entry) => ({
      label: entry.key,
      old: entry.before,
      new: entry.after,
      changed: entry.changed
    }))
  })
  const changes = computed(() =>
    changedOnly.value ? fieldChanges.value.filter((field) => field.changed) : fieldChanges.value
  )
  const counts = computed(() => {
    const fields = entries.value.length ? entries.value : fieldChanges.value
    return { changed: fields.filter((field) => field.changed).length, total: fields.length }
  })
  const noChanges = computed(
    () =>
      changedOnly.value &&
      hasUnchangedSnapshots(
        current.value?.beforeData,
        current.value?.afterData,
        counts.value.changed
      )
  )
  const visibleSnapshots = computed(() => {
    const detail = current.value
    if (changedOnly.value && entries.value.length) {
      return {
        before: filteredSnapshot(entries.value, 'before'),
        after: filteredSnapshot(entries.value, 'after')
      }
    }
    return {
      before: formatBigIntSafeJson(detail?.beforeData),
      after: formatBigIntSafeJson(detail?.afterData)
    }
  })
  const diffOpen = ref(false)
  watch(
    current,
    () => {
      diffOpen.value = false
      changedOnly.value = false
    },
    { flush: 'sync' }
  )
  function vSafeDiff(el: HTMLElement, binding: DirectiveBinding<DocumentFragment>) {
    if (binding.value !== binding.oldValue) el.replaceChildren(binding.value.cloneNode(true))
  }
  const buildDiff = (before: string, after: string, lineByLine: boolean) => {
    const patch = createTwoFilesPatch('snapshot.json', 'snapshot.json', before, after, '', '')
    const html = renderDiff(patch, {
      drawFileList: false,
      matching: 'lines',
      outputFormat: lineByLine ? 'line-by-line' : 'side-by-side'
    })
    return DOMPurify.sanitize(html, { USE_PROFILES: { html: true }, RETURN_DOM_FRAGMENT: true })
  }

  const hasBothSnapshots = (before?: string, after?: string): boolean =>
    Boolean(String(before || '').trim() && String(after || '').trim())

  const diffFragment = computed(() => {
    if (!diffOpen.value || !detailVisible.value || !current.value) return ''
    const before = snapshotText(visibleSnapshots.value.before)
    const after = snapshotText(visibleSnapshots.value.after)
    if (before === null || after === null || (!before && !after)) return ''
    const lineByLine = narrow.value || !hasBothSnapshots(before, after)
    try {
      return buildDiff(before, after, lineByLine)
    } catch {
      return ''
    }
  })

  const summary = (row: LogDetail): string => {
    const cs = parseChanges(row.changeContent)
    return cs.length ? cs.map((c) => c.label).join(t('pages.system.dataAudit.summarySep')) : '—'
  }

  const {
    columns,
    columnChecks,
    data,
    loading,
    error,
    pagination,
    handleSizeChange,
    handleCurrentChange,
    refreshData,
    fetchData,
    searchParams,
    replaceSearchParams,
    resetSearchParams
  } = useCrud({
    listApi: fetchDataAuditPage,
    ...logListOptions('sys:data-audit', filterFields),
    columnsFactory: () => [
      { type: 'index', width: 56, fixed: 'left', label: t('table.column.index') },
      {
        prop: 'bizTable',
        label: t('pages.system.dataAudit.bizObject'),
        width: 118,
        fixed: 'left',
        showOverflowTooltip: false,
        formatter: (row: LogDetail) =>
          h(ElTag, { type: 'info', size: 'small' }, () => bizLabel(row.bizTable))
      },
      {
        prop: 'bizId',
        label: t('pages.system.dataAudit.bizId'),
        minWidth: 100,
        className: 'font-mono-code tabular-nums',
        showOverflowTooltip: true
      },
      {
        prop: 'summary',
        label: t('pages.system.dataAudit.changedFields'),
        minWidth: 108,
        showOverflowTooltip: true,
        formatter: (row: LogDetail) => summary(row)
      },
      {
        prop: 'operator',
        label: t('pages.system.dataAudit.operator'),
        width: 84,
        showOverflowTooltip: true,
        formatter: (row: LogDetail) => row.operatorName || row.operator || '—'
      },
      {
        prop: 'action',
        label: t('pages.system.dataAudit.action'),
        width: 84,
        showOverflowTooltip: false,
        formatter: (row: LogDetail) =>
          h(ElTag, { type: actionTagType(row.action), size: 'small' }, () =>
            actionLabel(row.action)
          )
      },
      {
        prop: 'requestPath',
        label: t('pages.system.dataAudit.requestPath'),
        minWidth: 128,
        className: 'font-mono-code',
        showOverflowTooltip: true,
        formatter: (row: LogDetail) =>
          row.httpMethod ? `${row.httpMethod} ${row.requestPath || ''}` : row.requestPath || '—'
      },
      {
        prop: 'createTime',
        label: t('pages.system.dataAudit.time'),
        width: 168,
        className: 'tabular-nums',
        formatter: (row: LogDetail) => formatTableTime(row.createTime)
      },
      {
        prop: 'operation',
        label: t('pages.system.dataAudit.colOperation'),
        width: 84,
        fixed: 'right',
        formatter: (row: LogDetail) =>
          h(ArtButtonTable, { type: 'view', onClick: () => openDetail(row) })
      }
    ]
  })
  bindLogFilters(searchParams, filterFields, syncSearchFormFromUrl)

  const handleSearch = async (params: Record<string, unknown>): Promise<void> => {
    replaceSearchParams({ ...rangeQuery(params), pageNum: 1, pageSize: pagination.size || 20 })
    await fetchData()
  }

  const handleResetSearch = async (): Promise<void> => {
    searchForm.value = { timeRange: undefined, bizTable: '', action: '', requestPath: '' }
    await resetSearchParams()
  }

  let seenAudit = false
  onActivated(() => {
    if (!seenAudit) {
      seenAudit = true
      return
    }
    refreshData()
  })
</script>

<style scoped>
  .data-audit-empty {
    margin-bottom: 12px;
  }

  .da-code {
    font-family: var(--art-font-mono);
    font-size: 12px;
    word-break: break-all;
  }

  .da-timeline {
    padding-left: 4px;
  }

  .audit-diff-filter {
    display: flex;
    flex-wrap: wrap;
    gap: 8px 16px;
    align-items: center;
    justify-content: space-between;
    margin-top: 16px;
  }

  .change-line {
    display: flex;
    flex-wrap: wrap;
    gap: 8px;
    align-items: center;
  }

  .change-line .old,
  .change-line .new {
    display: inline-flex;
    align-items: center;
    padding: 2px 8px;
    font-family: var(--art-font-mono);
    font-size: 12px;
    line-height: 1.5;
    word-break: break-all;
    border-radius: 5px;
  }

  .change-line .old {
    color: var(--el-color-danger);
    text-decoration: line-through;
    background: color-mix(in srgb, var(--el-color-danger) 10%, transparent);
    border: 1px solid color-mix(in srgb, var(--el-color-danger) 24%, transparent);
  }

  .change-line .new {
    font-weight: 600;
    color: var(--el-color-success);
    background: color-mix(in srgb, var(--el-color-success) 10%, transparent);
    border: 1px solid color-mix(in srgb, var(--el-color-success) 26%, transparent);
  }

  .change-line .arrow {
    flex-shrink: 0;
    color: var(--el-text-color-secondary);
  }

  /* position: relative 必须加在滚动容器上，约束 diff2html 行号列 position: absolute 不越界撑爆弹窗 */
  .diff-view {
    position: relative;
    max-height: 44vh;
    overflow: auto;
    background: var(--default-box-color);
    border: 1px solid var(--default-border);
    border-radius: 8px;
  }

  .diff-view :deep(.d2h-file-wrapper) {
    margin-bottom: 0;
    border: none;
    border-radius: 0;
  }

  .diff-view :deep(.d2h-file-header) {
    display: none;
  }

  .diff-view :deep(.d2h-file-diff),
  .diff-view :deep(.d2h-file-side-diff) {
    position: relative;
  }

  .diff-view :deep(.d2h-file-side-diff:first-child) {
    border-right: 1px solid var(--default-border);
  }

  .diff-view :deep(.d2h-diff-table) {
    font-family: var(--art-font-mono);
    font-size: 12.5px;
    line-height: 1.55;
  }

  .diff-view :deep(.d2h-code-linenumber),
  .diff-view :deep(.d2h-code-side-linenumber) {
    font-variant-numeric: tabular-nums;
  }

  /* 跟随当前主题的差异文本及行号配色。 */
  html.dark .diff-view {
    --d2h-bg-color: var(--el-bg-color);
    --d2h-border-color: rgb(255 255 255 / 8%);
    --d2h-dim-color: var(--el-text-color-secondary);
    --d2h-line-border-color: rgb(255 255 255 / 8%);
    --d2h-file-header-bg-color: var(--el-fill-color-light);
    --d2h-file-header-border-color: rgb(255 255 255 / 8%);
    --d2h-empty-placeholder-bg-color: var(--el-fill-color-darker);
    --d2h-empty-placeholder-border-color: rgb(255 255 255 / 6%);
    --d2h-ins-bg-color: var(--el-color-success-light-9);
    --d2h-ins-border-color: rgb(255 255 255 / 8%);
    --d2h-ins-highlight-bg-color: rgb(16 185 129 / 28%);
    --d2h-ins-label-color: var(--el-color-success-light-3);
    --d2h-del-bg-color: var(--el-color-danger-light-9);
    --d2h-del-border-color: rgb(255 255 255 / 8%);
    --d2h-del-highlight-bg-color: rgb(244 63 94 / 28%);
    --d2h-del-label-color: var(--el-color-danger-light-3);
    --d2h-change-del-color: var(--el-color-danger-light-9);
    --d2h-change-ins-color: var(--el-color-success-light-9);
    --d2h-info-bg-color: var(--el-fill-color-light);
    --d2h-info-border-color: rgb(255 255 255 / 8%);

    background: var(--el-bg-color);
    border-color: rgb(255 255 255 / 8%);
  }

  html.dark .diff-view :deep(.d2h-wrapper),
  html.dark .diff-view :deep(.d2h-file-wrapper),
  html.dark .diff-view :deep(.d2h-diff-table) {
    color: var(--el-text-color-primary);
    background-color: var(--el-bg-color);
    border-color: rgb(255 255 255 / 8%);
  }

  html.dark .diff-view :deep(.d2h-file-header) {
    background-color: var(--el-fill-color-light);
    border-bottom-color: rgb(255 255 255 / 8%);
  }

  html.dark .diff-view :deep(.d2h-file-side-diff:first-child) {
    border-right-color: rgb(255 255 255 / 8%);
  }

  html.dark .diff-view :deep(.d2h-cntx),
  html.dark .diff-view :deep(.d2h-diff-tbody tr) {
    color: var(--el-text-color-primary);
    background-color: var(--el-bg-color);
    border-color: rgb(255 255 255 / 8%);
  }

  html.dark .diff-view :deep(.d2h-code-linenumber),
  html.dark .diff-view :deep(.d2h-code-side-linenumber) {
    color: var(--el-text-color-secondary);
    background-color: var(--el-bg-color);
    border-color: rgb(255 255 255 / 8%);
  }

  html.dark .diff-view :deep(.d2h-code-side-emptyplaceholder),
  html.dark .diff-view :deep(.d2h-emptyplaceholder) {
    background-color: var(--el-fill-color-darker);
    border-color: rgb(255 255 255 / 6%);
  }

  html.dark .diff-view :deep(.d2h-info) {
    color: var(--el-text-color-regular);
    background-color: var(--el-fill-color-light);
    border-color: rgb(255 255 255 / 8%);
  }

  html.dark .diff-view :deep(.d2h-ins),
  html.dark .diff-view :deep(.d2h-file-diff .d2h-ins.d2h-change) {
    color: var(--el-color-success-light-3);
    background-color: var(--el-color-success-light-9);
    border-color: rgb(255 255 255 / 8%);
  }

  html.dark .diff-view :deep(.d2h-ins .d2h-code-line-ctn),
  html.dark .diff-view :deep(.d2h-ins .d2h-code-line-prefix) {
    color: var(--el-color-success-light-3);
  }

  html.dark .diff-view :deep(.d2h-code-linenumber.d2h-ins),
  html.dark .diff-view :deep(.d2h-code-side-linenumber.d2h-ins) {
    color: var(--el-color-success-light-3);
    background-color: var(--el-color-success-light-8);
    border-color: rgb(255 255 255 / 8%);
  }

  html.dark .diff-view :deep(.d2h-del),
  html.dark .diff-view :deep(.d2h-file-diff .d2h-del.d2h-change) {
    color: var(--el-color-danger-light-3);
    background-color: var(--el-color-danger-light-9);
    border-color: rgb(255 255 255 / 8%);
  }

  html.dark .diff-view :deep(.d2h-del .d2h-code-line-ctn),
  html.dark .diff-view :deep(.d2h-del .d2h-code-line-prefix) {
    color: var(--el-color-danger-light-3);
  }

  html.dark .diff-view :deep(.d2h-code-linenumber.d2h-del),
  html.dark .diff-view :deep(.d2h-code-side-linenumber.d2h-del) {
    color: var(--el-color-danger-light-3);
    background-color: var(--el-color-danger-light-8);
    border-color: rgb(255 255 255 / 8%);
  }

  html.dark .diff-view :deep(.d2h-code-line ins),
  html.dark .diff-view :deep(.d2h-code-side-line ins) {
    color: var(--el-text-color-primary);
    background-color: rgb(16 185 129 / 28%);
  }

  html.dark .diff-view :deep(.d2h-code-line del),
  html.dark .diff-view :deep(.d2h-code-side-line del) {
    color: var(--el-text-color-primary);
    background-color: rgb(244 63 94 / 28%);
  }

  .da-desc :deep(.el-descriptions__label) {
    white-space: nowrap;
  }

  .da-desc :deep(.el-descriptions__content) {
    word-break: break-all;
  }
</style>
