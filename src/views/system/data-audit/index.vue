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
        v-if="!loading && (data as any[]).length === 0"
        class="data-audit-empty"
        type="info"
        :closable="false"
        :title="
          hasFilter ? $t('pages.system.dataAudit.emptySearch') : $t('pages.system.dataAudit.empty')
        "
      />

      <ArtTable
        :loading="loading || detailLoading"
        :data="data as any[]"
        :columns="columns"
        :pagination="pagination"
        @pagination:size-change="handleSizeChange"
        @pagination:current-change="handleCurrentChange"
      >
      </ArtTable>

      <ElDialog
        v-model="detailVisible"
        :title="$t('pages.system.dataAudit.detailTitle')"
        width="min(820px, 94vw)"
        align-center
        destroy-on-close
        :close-on-click-modal="false"
      >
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
        <!-- 已通过 DOMPurify.sanitize(..., { USE_PROFILES: { html: true } }) 净化 -->
        <!-- eslint-disable-next-line vue/no-v-html -->
        <div class="diff-view" v-html="diffHtmlStr"></div>
      </ElDialog>
    </ElCard>
  </div>
</template>

<script setup lang="ts">
  import ArtEmptyState from '@/components/core/others/art-empty-state/index.vue'
  import ArtHttpMethodTag from '@/components/core/tables/art-http-method-tag/index.vue'
  import { h, computed, onDeactivated, ref } from 'vue'
  import { useWindowSize } from '@vueuse/core'
  import ArtButtonTable from '@/components/core/forms/art-button-table/index.vue'
  import { useTable } from '@/hooks/core/useTable'
  import { fetchDataAuditPage, fetchDataAuditDetail } from '@/api/system-manage'
  import { formatTableTime } from '@/utils/date'
  import { ElTag } from 'element-plus'
  import { createTwoFilesPatch } from 'diff'
  import { html as renderDiff } from 'diff2html'
  import DOMPurify from 'dompurify'
  import 'diff2html/bundles/css/diff2html.min.css'
  import { useI18n } from 'vue-i18n'

  defineOptions({ name: 'DataAudit' })

  const { t } = useI18n()
  const { width: viewportWidth } = useWindowSize()
  const narrow = computed(() => viewportWidth.value <= 768)

  interface FieldChange {
    label: string
    old: string
    new: string
  }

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

  const searchForm = ref({ bizTable: '', action: '', requestPath: '' })
  const hasFilter = computed(
    () => !!(searchForm.value.bizTable || searchForm.value.action || searchForm.value.requestPath)
  )
  const searchItems = computed(() => [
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

  const detailVisible = ref(false)
  const detailLoading = ref(false)
  const current = ref<Record<string, any>>({})
  const changes = ref<FieldChange[]>([])

  const parseChanges = (raw: string): FieldChange[] => {
    if (!raw) return []
    try {
      return JSON.parse(raw)
    } catch {
      return []
    }
  }

  const buildDiff = (before: string, after: string, lineByLine: boolean): string => {
    const pretty = (s: string): string => {
      if (!s) return ''
      try {
        return JSON.stringify(JSON.parse(s), null, 2)
      } catch {
        return s
      }
    }
    const patch = createTwoFilesPatch(
      'snapshot.json',
      'snapshot.json',
      pretty(before),
      pretty(after),
      '',
      ''
    )
    const html = renderDiff(patch, {
      drawFileList: false,
      matching: 'lines',
      outputFormat: lineByLine ? 'line-by-line' : 'side-by-side'
    })
    return DOMPurify.sanitize(html, { USE_PROFILES: { html: true } })
  }

  const hasBothSnapshots = (before?: string, after?: string): boolean =>
    Boolean(String(before || '').trim() && String(after || '').trim())

  const diffHtmlStr = computed(() => {
    if (!detailVisible.value) return ''
    const before = current.value.beforeData || ''
    const after = current.value.afterData || ''
    const lineByLine = narrow.value || !hasBothSnapshots(before, after)
    return buildDiff(before, after, lineByLine)
  })

  const closeDetail = (): void => {
    detailVisible.value = false
    current.value = {}
    changes.value = []
  }

  const showDetail = async (row: Record<string, any>): Promise<void> => {
    // 详情需二次请求快照，加载期间给表格遮罩反馈（失败提示由 http 拦截器统一弹出）
    detailLoading.value = true
    try {
      const res: any = await fetchDataAuditDetail({ id: row.id })
      const detail = res ?? row
      current.value = detail
      changes.value = parseChanges(detail.changeContent)
      detailVisible.value = true
    } catch {
      /* http 拦截器已弹错 */
    } finally {
      detailLoading.value = false
    }
  }

  const summary = (row: Record<string, any>): string => {
    const cs = parseChanges(row.changeContent)
    return cs.length ? cs.map((c) => c.label).join(t('pages.system.dataAudit.summarySep')) : '—'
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
    replaceSearchParams,
    resetSearchParams
  } = useTable({
    core: {
      apiFn: fetchDataAuditPage,
      apiParams: { pageNum: 1, pageSize: 20 },
      paginationKey: { current: 'pageNum', size: 'pageSize' },
      columnsFactory: () => [
        { type: 'index', width: 56, fixed: 'left', label: t('table.column.index') },
        {
          prop: 'bizTable',
          label: t('pages.system.dataAudit.bizObject'),
          width: 118,
          fixed: 'left',
          showOverflowTooltip: false,
          formatter: (row: any) =>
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
          formatter: (row: any) => summary(row)
        },
        {
          prop: 'operator',
          label: t('pages.system.dataAudit.operator'),
          width: 84,
          showOverflowTooltip: true,
          formatter: (row: any) => row.operatorName || row.operator || '—'
        },
        {
          prop: 'action',
          label: t('pages.system.dataAudit.action'),
          width: 84,
          showOverflowTooltip: false,
          formatter: (row: any) =>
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
          formatter: (row: any) =>
            row.httpMethod ? `${row.httpMethod} ${row.requestPath || ''}` : row.requestPath || '—'
        },
        {
          prop: 'createTime',
          label: t('pages.system.dataAudit.time'),
          width: 168,
          className: 'tabular-nums',
          formatter: (row: any) => formatTableTime(row.createTime)
        },
        {
          prop: 'operation',
          label: t('pages.system.dataAudit.colOperation'),
          width: 84,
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

  const handleSearch = async (params: Record<string, any>): Promise<void> => {
    replaceSearchParams({ ...params, pageNum: 1, pageSize: pagination.size || 20 })
    await fetchData()
  }

  const handleResetSearch = async (): Promise<void> => {
    searchForm.value = { bizTable: '', action: '', requestPath: '' }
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

  onDeactivated(closeDetail)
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

  /* 暗黑模式 diff2html 完整深色覆盖：杜绝亮色 #fff / #dfd / 绿底绿字渗漏 */
  html.dark .diff-view {
    --d2h-bg-color: #141720;
    --d2h-border-color: rgb(255 255 255 / 8%);
    --d2h-dim-color: #64748b;
    --d2h-line-border-color: rgb(255 255 255 / 8%);
    --d2h-file-header-bg-color: #1b1f2b;
    --d2h-file-header-border-color: rgb(255 255 255 / 8%);
    --d2h-empty-placeholder-bg-color: #11141c;
    --d2h-empty-placeholder-border-color: rgb(255 255 255 / 6%);
    --d2h-ins-bg-color: #0d2b22;
    --d2h-ins-border-color: rgb(255 255 255 / 8%);
    --d2h-ins-highlight-bg-color: rgb(16 185 129 / 28%);
    --d2h-ins-label-color: #a7f3d0;
    --d2h-del-bg-color: #2f141a;
    --d2h-del-border-color: rgb(255 255 255 / 8%);
    --d2h-del-highlight-bg-color: rgb(244 63 94 / 28%);
    --d2h-del-label-color: #fecaca;
    --d2h-change-del-color: #2f141a;
    --d2h-change-ins-color: #0d2b22;
    --d2h-info-bg-color: #1b1f2b;
    --d2h-info-border-color: rgb(255 255 255 / 8%);

    background: #141720;
    border-color: rgb(255 255 255 / 8%);
  }

  html.dark .diff-view :deep(.d2h-wrapper),
  html.dark .diff-view :deep(.d2h-file-wrapper),
  html.dark .diff-view :deep(.d2h-diff-table) {
    color: #cbd5e1;
    background-color: #141720;
    border-color: rgb(255 255 255 / 8%);
  }

  html.dark .diff-view :deep(.d2h-file-header) {
    background-color: #1b1f2b;
    border-bottom-color: rgb(255 255 255 / 8%);
  }

  html.dark .diff-view :deep(.d2h-file-side-diff:first-child) {
    border-right-color: rgb(255 255 255 / 8%);
  }

  html.dark .diff-view :deep(.d2h-cntx),
  html.dark .diff-view :deep(.d2h-diff-tbody tr) {
    color: #cbd5e1;
    background-color: #141720;
    border-color: rgb(255 255 255 / 8%);
  }

  html.dark .diff-view :deep(.d2h-code-linenumber),
  html.dark .diff-view :deep(.d2h-code-side-linenumber) {
    color: #64748b;
    background-color: #141720;
    border-color: rgb(255 255 255 / 8%);
  }

  html.dark .diff-view :deep(.d2h-code-side-emptyplaceholder),
  html.dark .diff-view :deep(.d2h-emptyplaceholder) {
    background-color: #11141c;
    border-color: rgb(255 255 255 / 6%);
  }

  html.dark .diff-view :deep(.d2h-info) {
    color: #94a3b8;
    background-color: #1b1f2b;
    border-color: rgb(255 255 255 / 8%);
  }

  html.dark .diff-view :deep(.d2h-ins),
  html.dark .diff-view :deep(.d2h-file-diff .d2h-ins.d2h-change) {
    color: #a7f3d0;
    background-color: #0d2b22;
    border-color: rgb(255 255 255 / 8%);
  }

  html.dark .diff-view :deep(.d2h-ins .d2h-code-line-ctn),
  html.dark .diff-view :deep(.d2h-ins .d2h-code-line-prefix) {
    color: #a7f3d0;
  }

  html.dark .diff-view :deep(.d2h-code-linenumber.d2h-ins),
  html.dark .diff-view :deep(.d2h-code-side-linenumber.d2h-ins) {
    color: #a7f3d0;
    background-color: #166534;
    border-color: rgb(255 255 255 / 8%);
  }

  html.dark .diff-view :deep(.d2h-del),
  html.dark .diff-view :deep(.d2h-file-diff .d2h-del.d2h-change) {
    color: #fecaca;
    background-color: #2f141a;
    border-color: rgb(255 255 255 / 8%);
  }

  html.dark .diff-view :deep(.d2h-del .d2h-code-line-ctn),
  html.dark .diff-view :deep(.d2h-del .d2h-code-line-prefix) {
    color: #fecaca;
  }

  html.dark .diff-view :deep(.d2h-code-linenumber.d2h-del),
  html.dark .diff-view :deep(.d2h-code-side-linenumber.d2h-del) {
    color: #fecaca;
    background-color: #4c1d24;
    border-color: rgb(255 255 255 / 8%);
  }

  html.dark .diff-view :deep(.d2h-code-line ins),
  html.dark .diff-view :deep(.d2h-code-side-line ins) {
    color: #d1fae5;
    background-color: rgb(16 185 129 / 28%);
  }

  html.dark .diff-view :deep(.d2h-code-line del),
  html.dark .diff-view :deep(.d2h-code-side-line del) {
    color: #ffe4e6;
    background-color: rgb(244 63 94 / 28%);
  }

  .da-desc :deep(.el-descriptions__label) {
    white-space: nowrap;
  }

  .da-desc :deep(.el-descriptions__content) {
    word-break: break-all;
  }
</style>
