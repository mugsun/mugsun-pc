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
        </template>
      </ArtTableHeader>

      <ArtTable
        :loading="loading"
        :error-message="error?.message || ''"
        :has-active-filters="hasActiveFilters"
        :data="data as any[]"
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
        @closed="current = {}"
        :close-on-click-modal="false"
      >
        <ElDescriptions :column="1" border label-width="96px" class="al-desc">
          <ElDescriptionsItem :label="$t('pages.system.apiLog.traceId')">
            <code class="api-log-code">{{ current.traceId || '—' }}</code>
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
            <ElTag :type="statusTagType(current.status)" size="small">
              {{ current.status ?? '—' }}
            </ElTag>
          </ElDescriptionsItem>
          <ElDescriptionsItem :label="$t('pages.system.apiLog.duration')">
            <div class="api-log-req-line">
              <span class="tabular-nums">{{
                current.duration != null ? `${current.duration} ms` : '—'
              }}</span>
              <ElTag v-if="current.slow === 1" type="danger" size="small">
                {{ $t('pages.system.apiLog.slowTag') }}
              </ElTag>
            </div>
          </ElDescriptionsItem>
          <ElDescriptionsItem :label="$t('pages.system.apiLog.colTime')">
            <span class="tabular-nums">{{ formatTableTime(current.createTime) }}</span>
          </ElDescriptionsItem>
          <ElDescriptionsItem :label="$t('pages.system.apiLog.params')">
            <div class="api-log-code-block">
              <pre
                class="art-code-pre api-log-code-pre"
                :class="{ 'has-copy': !!current.params }"
                >{{ formatJsonBlock(current.params) }}</pre
              >
              <ElButton
                v-if="current.params"
                data-gate-action="query"
                link
                type="primary"
                size="small"
                class="api-log-copy-btn"
                @click="copyPayload(current.params)"
                ><ArtSvgIcon icon="ri:file-copy-line" class="btn-icon" />{{
                  $t('common.copy')
                }}</ElButton
              >
            </div>
          </ElDescriptionsItem>
          <ElDescriptionsItem
            v-if="current.errorMsg"
            :label="$t('pages.system.apiLog.errorSummary')"
          >
            <div class="api-log-code-block">
              <pre class="art-code-pre art-code-pre--error api-log-code-pre has-copy">{{
                current.errorMsg
              }}</pre>
              <ElButton
                data-gate-action="query"
                link
                type="primary"
                size="small"
                class="api-log-copy-btn"
                @click="copyPayload(current.errorMsg)"
                ><ArtSvgIcon icon="ri:file-copy-line" class="btn-icon" />{{
                  $t('common.copy')
                }}</ElButton
              >
            </div>
          </ElDescriptionsItem>
        </ElDescriptions>
      </ElDialog>
    </ElCard>
  </div>
</template>

<script setup lang="ts">
  import { computed, h, onActivated, onDeactivated, ref } from 'vue'
  import { useClipboard } from '@vueuse/core'
  import ArtButtonTable from '@/components/core/forms/art-button-table/index.vue'
  import ArtHttpMethodTag from '@/components/core/tables/art-http-method-tag/index.vue'
  import { useTable } from '@/hooks/core/useTable'
  import { fetchApiLogPage } from '@/api/system-manage'
  import { formatTableTime } from '@/utils/date'
  import { ElMessage, ElRadioButton, ElRadioGroup, ElTag } from 'element-plus'
  import { useI18n } from 'vue-i18n'

  defineOptions({ name: 'ApiLog' })

  const { t } = useI18n()
  const { copy } = useClipboard({ legacy: true })

  const detailVisible = ref(false)
  const current = ref<Record<string, any>>({})
  const slowFilter = ref<number | ''>('')
  const uriFilter = ref('')
  const traceIdFilter = ref('')

  const hasActiveFilters = computed(
    () => slowFilter.value !== '' || Boolean(uriFilter.value) || Boolean(traceIdFilter.value)
  )

  const syncFiltersFromUrl = (params: Record<string, unknown>): void => {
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
    getData,
    refreshData,
    resetSearchParams
  } = useTable({
    core: {
      apiFn: fetchApiLogPage,
      apiParams: { pageNum: 1, pageSize: 20 },
      paginationKey: { current: 'pageNum', size: 'pageSize' },
      columnsFactory: () => [
        { type: 'index', width: 64, fixed: 'left', label: t('table.column.index') },
        {
          prop: 'requestMethod',
          label: t('pages.system.apiLog.colMethod'),
          width: 92,
          fixed: 'left',
          showOverflowTooltip: false,
          formatter: (row: any) => h(ArtHttpMethodTag, { method: row.requestMethod })
        },
        {
          prop: 'requestUri',
          label: t('pages.system.apiLog.colRequestUri'),
          minWidth: 200,
          className: 'font-mono-code',
          showOverflowTooltip: true
        },
        {
          prop: 'operator',
          label: t('pages.system.apiLog.operator'),
          width: 112,
          showOverflowTooltip: true,
          formatter: (row: any) => row.operatorName || row.operator || '—'
        },
        {
          prop: 'ip',
          label: 'IP',
          width: 148,
          className: 'font-mono-code',
          showOverflowTooltip: true,
          formatter: (row: any) => row.ip || '—'
        },
        {
          prop: 'status',
          label: t('pages.system.apiLog.statusCode'),
          width: 92,
          showOverflowTooltip: false,
          formatter: (row: any) => statusTag(row.status)
        },
        {
          prop: 'duration',
          label: t('pages.system.apiLog.colDuration'),
          width: 116,
          align: 'right',
          className: 'tabular-nums',
          showOverflowTooltip: false,
          formatter: (row: any) =>
            h('div', { style: 'display:inline-flex;align-items:center;gap:6px' }, [
              h('span', String(row.duration ?? '—')),
              row.slow === 1
                ? h(ElTag, { type: 'danger', size: 'small' }, () =>
                    t('pages.system.apiLog.slowTag')
                  )
                : null
            ])
        },
        {
          prop: 'createTime',
          label: t('pages.system.apiLog.colTime'),
          width: 176,
          className: 'tabular-nums',
          formatter: (row: any) => formatTableTime(row.createTime)
        },
        {
          prop: 'operation',
          label: t('pages.system.apiLog.colOperation'),
          width: 92,
          fixed: 'right',
          formatter: (row: any) =>
            h(ArtButtonTable, { type: 'view', onClick: () => showDetail(row) })
        }
      ]
    },
    syncUrl: true,
    hooks: {
      onUrlSync: syncFiltersFromUrl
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

  const statusTagType = (status?: number | null): 'info' | 'success' | 'warning' | 'danger' => {
    if (status == null) return 'info'
    if (status < 400) return 'success'
    if (status < 500) return 'warning'
    return 'danger'
  }

  const statusTag = (status: number) =>
    h(ElTag, { type: statusTagType(status) }, () => (status == null ? '-' : String(status)))

  const onFilterChange = (): void => {
    const params = searchParams as Record<string, unknown>
    if (slowFilter.value === '') {
      delete params.slow
    } else {
      params.slow = slowFilter.value
    }
    if (uriFilter.value) {
      params.uri = uriFilter.value
    } else {
      delete params.uri
    }
    if (traceIdFilter.value) {
      params.traceId = traceIdFilter.value
    } else {
      delete params.traceId
    }
    // 筛选变化回到第一页，避免停留在超出结果范围的页码而看到空表
    getData()
  }

  const handleResetFilters = async (): Promise<void> => {
    slowFilter.value = ''
    uriFilter.value = ''
    traceIdFilter.value = ''
    await resetSearchParams()
  }

  const formatJsonBlock = (raw?: string): string => {
    if (!raw) return '—'
    try {
      return JSON.stringify(JSON.parse(raw), null, 2)
    } catch {
      return raw
    }
  }

  const copyPayload = async (raw: string): Promise<void> => {
    try {
      await copy(formatJsonBlock(raw))
      ElMessage.success(t('common.copied'))
    } catch {
      ElMessage.warning(t('common.copyFailed'))
    }
  }

  const closeDetail = (): void => {
    detailVisible.value = false
    current.value = {}
  }

  const showDetail = (row: Record<string, any>): void => {
    current.value = row
    detailVisible.value = true
  }

  let seenApiLog = false
  onActivated(() => {
    if (!seenApiLog) {
      seenApiLog = true
      return
    }
    refreshData()
  })

  onDeactivated(closeDetail)
</script>

<style scoped>
  .al-desc :deep(.el-descriptions__label) {
    white-space: nowrap;
  }

  .al-desc :deep(.el-descriptions__content) {
    word-break: break-word;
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

  .api-log-code-block {
    position: relative;
    width: 100%;
  }

  .api-log-code-pre {
    max-height: 240px;
  }

  .api-log-code-pre.has-copy {
    padding-right: 72px;
  }

  .api-log-copy-btn {
    position: absolute;
    top: 8px;
    right: 8px;
    padding: 3px 8px;
    color: var(--art-primary-text, var(--el-color-primary));
    background: var(--el-bg-color-overlay, var(--default-box-color));
    border: 1px solid var(--default-border);
    border-radius: 5px;
  }
</style>
