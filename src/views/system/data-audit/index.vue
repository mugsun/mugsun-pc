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
          <ElDescriptionsItem :label="$t('pages.system.dataAudit.bizObject')">{{
            bizLabel(current.bizTable)
          }}</ElDescriptionsItem>
          <ElDescriptionsItem :label="$t('pages.system.dataAudit.bizId')">{{
            current.bizId
          }}</ElDescriptionsItem>
          <ElDescriptionsItem :label="$t('pages.system.dataAudit.operator')">{{
            current.operatorName || current.operator || '—'
          }}</ElDescriptionsItem>
          <ElDescriptionsItem :label="$t('pages.system.dataAudit.time')">{{
            formatTableTime(current.createTime)
          }}</ElDescriptionsItem>
          <ElDescriptionsItem :label="$t('pages.system.dataAudit.action')">{{
            actionLabel(current.action)
          }}</ElDescriptionsItem>
          <ElDescriptionsItem :label="$t('pages.system.dataAudit.httpMethod')">{{
            current.httpMethod || '—'
          }}</ElDescriptionsItem>
          <ElDescriptionsItem :label="$t('pages.system.dataAudit.requestPath')">{{
            current.requestPath || '—'
          }}</ElDescriptionsItem>
          <ElDescriptionsItem :label="$t('pages.system.dataAudit.clientIp')">{{
            current.clientIp || '—'
          }}</ElDescriptionsItem>
        </ElDescriptions>

        <ElDivider content-position="left">{{
          $t('pages.system.dataAudit.fieldChanges')
        }}</ElDivider>
        <ElTimeline v-if="changes.length">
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
        <!-- eslint-disable-next-line vue/no-v-html -->
        <div class="diff-view" v-html="diffHtmlStr"></div>
      </ElDialog>
    </ElCard>
  </div>
</template>

<script setup lang="ts">
  import ArtEmptyState from '@/components/core/others/art-empty-state/index.vue'
  import { h, computed, onDeactivated, ref } from 'vue'
  import { useWindowSize } from '@vueuse/core'
  import ArtButtonTable from '@/components/core/forms/art-button-table/index.vue'
  import { useTable } from '@/hooks/core/useTable'
  import { fetchDataAuditPage, fetchDataAuditDetail } from '@/api/system-manage'
  import { formatTableTime } from '@/utils/date'
  import { ElTag } from 'element-plus'
  import { createTwoFilesPatch } from 'diff'
  import { html as renderDiff } from 'diff2html'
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

  const BIZ_LABEL_KEYS: Record<string, string> = { sys_user: 'pages.system.dataAudit.bizSysUser' }
  const bizLabel = (key: string): string => (BIZ_LABEL_KEYS[key] ? t(BIZ_LABEL_KEYS[key]) : key)

  const actionLabel = (value?: string): string => {
    if (value === 'create') return t('pages.system.dataAudit.create')
    if (value === 'update') return t('pages.system.dataAudit.update')
    if (value === 'delete') return t('pages.system.dataAudit.delete')
    return value || '—'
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
    return renderDiff(patch, {
      drawFileList: false,
      matching: 'lines',
      outputFormat: lineByLine ? 'line-by-line' : 'side-by-side'
    })
  }

  const diffHtmlStr = computed(() =>
    detailVisible.value
      ? buildDiff(current.value.beforeData || '', current.value.afterData || '', narrow.value)
      : ''
  )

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
        { type: 'index', width: 64, fixed: 'left', label: t('table.column.index') },
        {
          prop: 'bizTable',
          label: t('pages.system.dataAudit.bizObject'),
          width: 140,
          fixed: 'left',
          showOverflowTooltip: false,
          formatter: (row: any) => h(ElTag, { type: 'info' }, () => bizLabel(row.bizTable))
        },
        {
          prop: 'bizId',
          label: t('pages.system.dataAudit.bizId'),
          minWidth: 168,
          className: 'font-mono-code tabular-nums',
          showOverflowTooltip: true
        },
        {
          prop: 'summary',
          label: t('pages.system.dataAudit.changedFields'),
          minWidth: 140,
          showOverflowTooltip: true,
          formatter: (row: any) => summary(row)
        },
        {
          prop: 'operator',
          label: t('pages.system.dataAudit.operator'),
          width: 108,
          showOverflowTooltip: true,
          formatter: (row: any) => row.operatorName || row.operator || '—'
        },
        {
          prop: 'action',
          label: t('pages.system.dataAudit.action'),
          width: 96,
          showOverflowTooltip: false,
          formatter: (row: any) => actionLabel(row.action)
        },
        {
          prop: 'requestPath',
          label: t('pages.system.dataAudit.requestPath'),
          minWidth: 180,
          className: 'font-mono-code',
          showOverflowTooltip: true,
          formatter: (row: any) =>
            row.httpMethod ? `${row.httpMethod} ${row.requestPath || ''}` : row.requestPath || '—'
        },
        {
          prop: 'createTime',
          label: t('pages.system.dataAudit.time'),
          width: 176,
          className: 'tabular-nums',
          formatter: (row: any) => formatTableTime(row.createTime)
        },
        {
          prop: 'operation',
          label: t('pages.system.dataAudit.colOperation'),
          width: 92,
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

  .change-line {
    display: flex;
    gap: 10px;
    align-items: center;
  }

  .change-line .old {
    color: var(--el-color-danger);
    text-decoration: line-through;
  }

  .change-line .new {
    font-weight: 600;
    color: var(--el-color-success);
  }

  .change-line .arrow {
    color: var(--el-text-color-secondary);
  }

  .diff-view {
    max-height: 340px;
    overflow: auto;
  }

  .diff-view :deep(.d2h-file-header) {
    display: none;
  }

  .da-desc :deep(.el-descriptions__label) {
    white-space: nowrap;
  }

  .da-desc :deep(.el-descriptions__content) {
    word-break: break-all;
  }
</style>
