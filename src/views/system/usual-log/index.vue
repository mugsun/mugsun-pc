<!-- 通用日志：按级别和业务编号查看业务流水 -->
<template>
  <div class="usual-log-page art-full-height">
    <ArtSearchBar
      v-model="searchForm"
      :items="searchItems"
      :span="6"
      @search="handleSearch"
      @reset="handleResetSearch"
    />
    <ElCard class="art-table-card">
      <ArtTableHeader v-model:columns="columnChecks" :loading="loading" @refresh="refreshData">
        <template #left>
          <LogWorkbenchActions
            v-model="searchForm.timeRange"
            filename="usual-log"
            permission="sys:usual-log:list"
            :columns="columns"
            :rows="data as CrudRow[]"
            :loading="loading"
            @apply="handleSearch(searchForm)"
          />
        </template>
      </ArtTableHeader>
      <ArtTable
        :loading="loading"
        :data="data as CrudRow[]"
        :error-message="error?.message || ''"
        @retry="refreshData"
        :columns="columns"
        :pagination="pagination"
        :empty-text="$t('pages.system.usualLog.empty')"
        @pagination:size-change="handleSizeChange"
        @pagination:current-change="handleCurrentChange"
      />
    </ElCard>

    <ElDialog
      v-model="detailVisible"
      @close="closeDetail"
      :title="$t('pages.system.usualLog.detailTitle')"
      width="min(560px, 94vw)"
      align-center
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
      <ElDescriptions v-else-if="detail" :column="1" border label-width="96px" class="ul-desc">
        <ElDescriptionsItem :label="$t('pages.system.usualLog.level')">
          <ElTag :type="levelTagType(detail.logLevel)" size="small">
            {{ levelLabel(detail.logLevel) }}
          </ElTag>
        </ElDescriptionsItem>
        <ElDescriptionsItem :label="$t('pages.system.usualLog.logId')">
          <code class="ul-code">{{ detail.logId || '—' }}</code>
        </ElDescriptionsItem>
        <ElDescriptionsItem :label="$t('pages.system.usualLog.data')">
          <LogPayloadViewer :value="detail.logData" />
        </ElDescriptionsItem>
        <ElDescriptionsItem :label="$t('pages.system.usualLog.method')">
          <ArtHttpMethodTag v-if="detail.method" :method="detail.method" />
          <span v-else>—</span>
        </ElDescriptionsItem>
        <ElDescriptionsItem :label="$t('pages.system.usualLog.uri')">
          <code class="ul-code">{{ detail.requestUri || '—' }}</code>
        </ElDescriptionsItem>
        <ElDescriptionsItem label="IP">
          <code class="ul-code">{{ detail.remoteIp || '—' }}</code>
        </ElDescriptionsItem>
        <ElDescriptionsItem :label="$t('pages.system.usualLog.time')">
          <span class="tabular-nums">{{ formatTableTime(detail.createTime) }}</span>
        </ElDescriptionsItem>
        <ElDescriptionsItem :label="$t('pages.system.usualLog.userAgent')">
          <LogPayloadViewer
            kind="text"
            :value="detail.userAgent"
            :empty-text="$t('pages.system.usualLog.userAgentEmpty')"
          />
        </ElDescriptionsItem>
      </ElDescriptions>
    </ElDialog>
  </div>
</template>

<script setup lang="ts">
  import ArtSvgIcon from '@/components/core/base/art-svg-icon/index.vue'
  import ArtHttpMethodTag from '@/components/core/tables/art-http-method-tag/index.vue'
  import { computed, h, ref } from 'vue'
  import ArtSearchBar from '@/components/core/forms/art-search-bar/index.vue'
  import { useCrud, type CrudRow } from '@/hooks/core/useCrud'
  import {
    useLogPage,
    logListOptions,
    bindLogFilters,
    rangeQuery,
    readLogRange
  } from '../log/shared/useLogPage'
  import LogWorkbenchActions from '../log/shared/LogWorkbenchActions.vue'
  import LogPayloadViewer from '../log/shared/LogPayloadViewer.vue'
  import { fetchUsualLogDetail, fetchUsualLogPage } from '@/api/system-manage'
  import { ElButton, ElTag } from 'element-plus'
  import { formatTableTime } from '@/utils/date'
  import { useI18n } from 'vue-i18n'

  defineOptions({ name: 'UsualLog' })

  const { t } = useI18n()
  interface LogDetail {
    id: string | number
    logLevel?: string
    logId?: string
    logData?: string
    method?: string
    requestUri?: string
    remoteIp?: string
    createTime?: string
    userAgent?: string
  }
  const filterFields = ['level', 'logId', 'uri']
  const {
    timeItem,
    detailVisible,
    detail,
    openDetail,
    detailLoading,
    detailFailed,
    closeDetail,
    retryDetail
  } = useLogPage<LogDetail>(fetchUsualLogDetail)

  function levelLabel(value?: string) {
    if (value === 'info') return t('pages.system.usualLog.info')
    if (value === 'debug') return t('pages.system.usualLog.debug')
    if (value === 'warn') return t('pages.system.usualLog.warn')
    if (value === 'error') return t('pages.system.usualLog.error')
    return value || '—'
  }

  function levelTagType(value?: string): 'info' | 'warning' | 'danger' | 'primary' {
    if (value === 'error') return 'danger'
    if (value === 'warn') return 'warning'
    if (value === 'info') return 'primary'
    return 'info'
  }

  const searchForm = ref({
    timeRange: undefined as string[] | undefined,
    level: '',
    logId: '',
    uri: ''
  })
  const syncSearchFormFromUrl = (params: Record<string, unknown>) => {
    searchForm.value = {
      timeRange: readLogRange(params),
      level: typeof params.level === 'string' ? params.level : '',
      logId: typeof params.logId === 'string' ? params.logId : '',
      uri: typeof params.uri === 'string' ? params.uri : ''
    }
  }
  const searchItems = computed(() => [
    timeItem.value,
    {
      key: 'level',
      label: t('pages.system.usualLog.level'),
      type: 'select',
      props: {
        placeholder: t('pages.system.usualLog.levelAll'),
        clearable: true,
        options: [
          { label: t('pages.system.usualLog.info'), value: 'info' },
          { label: t('pages.system.usualLog.debug'), value: 'debug' },
          { label: t('pages.system.usualLog.warn'), value: 'warn' },
          { label: t('pages.system.usualLog.error'), value: 'error' }
        ]
      }
    },
    {
      key: 'logId',
      label: t('pages.system.usualLog.logId'),
      type: 'input',
      props: { placeholder: t('pages.system.usualLog.logIdPlaceholder'), clearable: true }
    },
    {
      key: 'uri',
      label: t('pages.system.usualLog.uri'),
      type: 'input',
      props: { placeholder: t('pages.system.usualLog.uriPlaceholder'), clearable: true }
    }
  ])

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
    listApi: fetchUsualLogPage,
    ...logListOptions('sys:usual-log', filterFields),
    columnsFactory: () => [
      { type: 'index', width: 56, fixed: 'left', label: t('table.column.index') },
      {
        prop: 'logLevel',
        label: t('pages.system.usualLog.level'),
        width: 78,
        fixed: 'left',
        showOverflowTooltip: false,
        formatter: (row: LogDetail) =>
          h(ElTag, { type: levelTagType(row.logLevel), size: 'small' }, () =>
            levelLabel(row.logLevel)
          )
      },
      {
        prop: 'logId',
        label: t('pages.system.usualLog.logId'),
        minWidth: 108,
        className: 'font-mono-code',
        showOverflowTooltip: true
      },
      {
        prop: 'logData',
        label: t('pages.system.usualLog.data'),
        minWidth: 116,
        showOverflowTooltip: true
      },
      {
        prop: 'method',
        label: t('pages.system.usualLog.method'),
        width: 76,
        className: 'font-mono-code',
        showOverflowTooltip: false
      },
      {
        prop: 'requestUri',
        label: t('pages.system.usualLog.uri'),
        minWidth: 128,
        className: 'font-mono-code',
        showOverflowTooltip: true
      },
      {
        prop: 'remoteIp',
        label: 'IP',
        width: 116,
        className: 'font-mono-code',
        showOverflowTooltip: true
      },
      {
        prop: 'createTime',
        label: t('pages.system.usualLog.time'),
        width: 168,
        className: 'tabular-nums',
        formatter: (row: LogDetail) => formatTableTime(row.createTime)
      },
      {
        prop: 'operation',
        label: t('table.column.operation'),
        width: 84,
        fixed: 'right',
        formatter: (row: LogDetail) =>
          h(
            ElButton,
            {
              'data-gate-action': 'query',
              link: true,
              type: 'primary',
              size: 'small',
              onClick: () => openDetail(row)
            },
            () => [
              h(ArtSvgIcon, { icon: 'ri:eye-line', class: 'btn-icon' }),
              t('pages.system.usualLog.detail')
            ]
          )
      }
    ]
  })
  bindLogFilters(searchParams, filterFields, syncSearchFormFromUrl)

  const handleSearch = async (params: Record<string, unknown>): Promise<void> => {
    replaceSearchParams({ ...rangeQuery(params), pageNum: 1, pageSize: pagination.size || 20 })
    await fetchData()
  }

  const handleResetSearch = async (): Promise<void> => {
    searchForm.value = { timeRange: undefined, level: '', logId: '', uri: '' }
    await resetSearchParams()
  }
</script>

<style scoped>
  .ul-desc :deep(.el-descriptions__label) {
    white-space: nowrap;
  }

  .ul-desc :deep(.el-descriptions__content) {
    overflow-wrap: break-word;
  }

  .ul-code {
    font-family: var(--art-font-mono);
    font-size: 12px;
    word-break: break-all;
  }
</style>
