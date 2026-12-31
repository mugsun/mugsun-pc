<!-- 访问日志：全量请求流水（含 GET 采样），慢接口标红；参数经服务端结构化递归脱敏 -->
<template>
  <div class="api-log-page art-full-height">
    <ElCard class="art-table-card">
      <ArtTableHeader v-model:columns="columnChecks" :loading="loading" @refresh="refreshData">
        <template #left>
          <ElRadioGroup v-model="slowFilter" @change="onFilterChange">
            <ElRadioButton value="">{{ $t('pages.system.apiLog.filterAll') }}</ElRadioButton>
            <ElRadioButton :value="1">{{ $t('pages.system.apiLog.filterSlowOnly') }}</ElRadioButton>
          </ElRadioGroup>
          <ElInput
            v-model.trim="uriFilter"
            class="api-log-filter"
            clearable
            :placeholder="$t('pages.system.apiLog.colRequestUri')"
            @keyup.enter="onFilterChange"
            @clear="onFilterChange"
          />
          <ElInput
            v-model.trim="traceIdFilter"
            class="api-log-filter api-log-filter--trace"
            clearable
            :placeholder="$t('pages.system.apiLog.traceId')"
            @keyup.enter="onFilterChange"
            @clear="onFilterChange"
          />
          <ElButton data-gate-action="query" type="primary" @click="onFilterChange">{{
            $t('common.search')
          }}</ElButton>
          <ElDatePicker
            v-model="timeRange"
            v-bind="timeItem.props"
            style="width: min(360px, 100%); max-width: 100%"
            @change="onFilterChange"
          />
          <LogWorkbenchActions
            v-model="timeRange"
            filename="api-log"
            permission="sys:api-log:list"
            :columns="columns"
            :rows="data as CrudRow[]"
            :loading="loading"
            @apply="onFilterChange"
          />
        </template>
      </ArtTableHeader>

      <ArtTable
        :loading="loading"
        :error-message="error?.message || ''"
        :has-active-filters="hasActiveFilters"
        :data="data as CrudRow[]"
        :columns="columns"
        :pagination="pagination"
        @retry="refreshData"
        @reset-filters="handleResetFilters"
        @pagination:size-change="handleSizeChange"
        @pagination:current-change="handleCurrentChange"
      >
      </ArtTable>

      <ElDialog
        v-model="detailVisible"
        :title="$t('pages.system.apiLog.detailTitle')"
        width="min(680px, 94vw)"
        align-center
        destroy-on-close
        :close-on-click-modal="false"
      >
        <ElDescriptions v-if="current" :column="1" border label-width="96px" class="al-desc">
          <ElDescriptionsItem :label="$t('pages.system.apiLog.traceId')">
            <TraceIdLink :id="current.traceId || current.requestId" @open="openTrace" />
          </ElDescriptionsItem>
          <ElDescriptionsItem :label="$t('pages.system.apiLog.title')">
            {{ current.title || '—' }}
          </ElDescriptionsItem>
          <ElDescriptionsItem :label="$t('pages.system.apiLog.handler')">
            <code class="api-log-code">{{ current.method || '—' }}</code>
          </ElDescriptionsItem>
          <ElDescriptionsItem :label="$t('pages.system.apiLog.request')">
            <div class="api-log-req-line">
              <ArtHttpMethodTag v-if="current.requestMethod" :method="current.requestMethod" />
              <code class="api-log-code">{{ current.requestUri || '—' }}</code>
            </div>
          </ElDescriptionsItem>
          <ElDescriptionsItem :label="$t('pages.system.apiLog.operator')">
            {{ current.operatorName || current.operator || '—' }}
          </ElDescriptionsItem>
          <ElDescriptionsItem label="IP">
            <code class="api-log-code">{{ current.ip || '—' }}</code>
          </ElDescriptionsItem>
          <ElDescriptionsItem :label="$t('pages.system.loginLog.userAgent')">{{
            current.userAgent || '—'
          }}</ElDescriptionsItem>
          <ElDescriptionsItem :label="$t('pages.system.apiLog.statusCode')">
            <ElTag :type="gradeHttpStatus(current.status)" size="small">
              {{ current.status ?? '—' }}
            </ElTag>
          </ElDescriptionsItem>
          <ElDescriptionsItem :label="$t('pages.system.apiLog.duration')">
            <div class="api-log-req-line">
              <ElTag size="small" class="tabular-nums" :type="gradeLatency(current.duration).type">
                {{
                  gradeLatency(current.duration).level === 'unknown'
                    ? '—'
                    : current.duration + ' ms'
                }}
              </ElTag>
              <ElTag v-if="current.slow === 1" type="danger" size="small">
                {{ $t('pages.system.apiLog.slowTag') }}
              </ElTag>
            </div>
          </ElDescriptionsItem>
          <ElDescriptionsItem :label="$t('pages.system.apiLog.colTime')">
            <span class="tabular-nums">{{ formatTableTime(current.createTime) }}</span>
          </ElDescriptionsItem>
          <ElDescriptionsItem :label="$t('pages.system.apiLog.params')">
            <LogPayloadViewer :value="current.params" />
          </ElDescriptionsItem>
          <ElDescriptionsItem
            v-if="current.errorMsg"
            :label="$t('pages.system.apiLog.errorSummary')"
          >
            <LogPayloadViewer :value="current.errorMsg" kind="stack" />
          </ElDescriptionsItem>
        </ElDescriptions>
      </ElDialog>
      <TraceTimelineDrawer v-model="activeTrace" />
    </ElCard>
  </div>
</template>

<script setup lang="ts">
  import { computed, h, onActivated, ref } from 'vue'
  import ArtButtonTable from '@/components/core/forms/art-button-table/index.vue'
  import ArtHttpMethodTag from '@/components/core/tables/art-http-method-tag/index.vue'
  import { useCrud, type CrudRow } from '@/hooks/core/useCrud'
  import {
    useLogPage,
    logListOptions,
    bindLogFilters,
    rangeQuery,
    readLogRange
  } from '../log/shared/useLogPage'
  import TraceIdLink from '../log/shared/TraceIdLink.vue'
  import TraceTimelineDrawer from '../log/shared/TraceTimelineDrawer.vue'
  import LogWorkbenchActions from '../log/shared/LogWorkbenchActions.vue'
  import { gradeLatency, gradeHttpStatus } from '../log/shared/logWorkbenchUtils'
  import LogPayloadViewer from '../log/shared/LogPayloadViewer.vue'
  import { fetchApiLogPage } from '@/api/system-manage'
  import { formatTableTime } from '@/utils/date'
  import { ElRadioButton, ElRadioGroup, ElTag } from 'element-plus'
  import { useI18n } from 'vue-i18n'

  defineOptions({ name: 'ApiLog' })

  const { t } = useI18n()
  const activeTrace = ref('')
  const openTrace = (id: string) => {
    activeTrace.value = id
  }

  interface LogDetail {
    id: string | number
    traceId?: string
    requestId?: string
    title?: string
    method?: string
    operator?: string
    operatorName?: string
    requestMethod?: string
    requestUri?: string
    ip?: string
    userAgent?: string
    duration?: number
    status: number
    slow?: number
    createTime?: string
    params?: string
    errorMsg?: string
  }
  const filterFields = ['slow', 'uri', 'traceId']
  const { timeItem, detailVisible, detail: current, openDetail } = useLogPage<LogDetail>()
  const timeRange = ref<string[]>()

  const slowFilter = ref<number | ''>('')
  const uriFilter = ref('')
  const traceIdFilter = ref('')

  const hasActiveFilters = computed(
    () =>
      !!timeRange.value?.length ||
      slowFilter.value !== '' ||
      Boolean(uriFilter.value) ||
      Boolean(traceIdFilter.value)
  )

  const syncFiltersFromUrl = (params: Record<string, unknown>): void => {
    timeRange.value = readLogRange(params)
    const rawSlow = params.slow
    slowFilter.value =
      rawSlow === 1 || rawSlow === '1' ? 1 : rawSlow === 0 || rawSlow === '0' ? 0 : ''
    uriFilter.value = typeof params.uri === 'string' ? params.uri : ''
    traceIdFilter.value = typeof params.traceId === 'string' ? params.traceId : ''
  }

  const {
    columns,
    columnChecks,
    data,
    loading,
    error,
    pagination,
    searchParams,
    handleSizeChange,
    handleCurrentChange,
    replaceSearchParams,
    fetchData,
    refreshData,
    resetSearchParams
  } = useCrud({
    listApi: fetchApiLogPage,
    ...logListOptions('sys:api-log', filterFields),
    columnsFactory: () => [
      { type: 'index', width: 56, fixed: 'left', label: t('table.column.index') },
      {
        prop: 'requestMethod',
        label: t('pages.system.apiLog.colMethod'),
        width: 84,
        fixed: 'left',
        showOverflowTooltip: false,
        formatter: (row: LogDetail) => h(ArtHttpMethodTag, { method: row.requestMethod })
      },
      {
        prop: 'requestUri',
        label: t('pages.system.apiLog.colRequestUri'),
        minWidth: 148,
        className: 'font-mono-code',
        showOverflowTooltip: false,
        formatter: (row: LogDetail) =>
          h(TraceIdLink, {
            uri: row.requestUri || '—',
            id: row.traceId || row.requestId,
            onOpen: openTrace
          })
      },
      {
        prop: 'operator',
        label: t('pages.system.apiLog.operator'),
        width: 88,
        showOverflowTooltip: true,
        formatter: (row: LogDetail) => row.operatorName || row.operator || '—'
      },
      {
        prop: 'ip',
        label: 'IP',
        width: 120,
        className: 'font-mono-code',
        showOverflowTooltip: true,
        formatter: (row: LogDetail) => row.ip || '—'
      },
      {
        prop: 'status',
        label: t('pages.system.apiLog.statusCode'),
        width: 78,
        showOverflowTooltip: false,
        formatter: (row: LogDetail) => statusTag(row.status)
      },
      {
        prop: 'duration',
        label: t('pages.system.apiLog.colDuration'),
        width: 100,
        align: 'right',
        className: 'tabular-nums',
        showOverflowTooltip: false,
        formatter: (row: LogDetail) =>
          h('div', { style: 'display:inline-flex;align-items:center;flex-wrap:wrap;gap:4px' }, [
            h(ElTag, { type: gradeLatency(row.duration).type, size: 'small' }, () =>
              gradeLatency(row.duration).level === 'unknown' ? '—' : String(row.duration)
            ),
            row.slow === 1
              ? h(ElTag, { type: 'danger', size: 'small' }, () => t('pages.system.apiLog.slowTag'))
              : null
          ])
      },
      {
        prop: 'createTime',
        label: t('pages.system.apiLog.colTime'),
        width: 168,
        className: 'tabular-nums',
        formatter: (row: LogDetail) => formatTableTime(row.createTime)
      },
      {
        prop: 'operation',
        label: t('pages.system.apiLog.colOperation'),
        width: 88,
        fixed: 'right',
        formatter: (row: LogDetail) =>
          h(ArtButtonTable, { type: 'view', onClick: () => openDetail(row) })
      }
    ]
  })
  bindLogFilters(searchParams, filterFields, syncFiltersFromUrl)

  const statusTag = (status: number) =>
    h(ElTag, { type: gradeHttpStatus(status) }, () => (status == null ? '-' : String(status)))

  const onFilterChange = (): void => {
    replaceSearchParams({
      ...rangeQuery({
        timeRange: timeRange.value,
        slow: slowFilter.value === '' ? undefined : slowFilter.value,
        uri: uriFilter.value || undefined,
        traceId: traceIdFilter.value || undefined
      }),
      pageNum: 1,
      pageSize: pagination.size
    })
    void fetchData()
  }

  const handleResetFilters = async (): Promise<void> => {
    timeRange.value = undefined
    slowFilter.value = ''
    uriFilter.value = ''
    traceIdFilter.value = ''
    await resetSearchParams()
  }

  let seenApiLog = false
  onActivated(() => {
    if (!seenApiLog) {
      seenApiLog = true
      return
    }
    refreshData()
  })
</script>

<style scoped>
  .al-desc :deep(.el-descriptions__label) {
    white-space: nowrap;
  }

  .al-desc :deep(.el-descriptions__content) {
    overflow-wrap: break-word;
  }

  .api-log-filter {
    width: 180px;
  }

  .api-log-filter--trace {
    width: 150px;
  }

  .api-log-code {
    font-family: var(--art-font-mono);
    font-size: 12px;
    word-break: break-all;
  }

  .api-log-req-line {
    display: inline-flex;
    flex-wrap: wrap;
    gap: 8px;
    align-items: center;
  }
</style>
