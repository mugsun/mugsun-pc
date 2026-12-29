<!-- 操作日志页面（只读，含错误日志按状态区分） -->
<template>
  <div class="log-page art-full-height">
    <!-- 查询栏：模块/操作人/状态/时间范围，条件实时生效、重置回默认 -->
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
          <ElButton
            data-gate-action="query"
            v-perm="'sys:oper-log:verify'"
            :loading="verifyLoading"
            @click="verify"
            v-ripple
            ><ArtSvgIcon icon="ri:shield-keyhole-line" class="btn-icon" />{{
              $t('pages.system.log.verifyBtn')
            }}</ElButton
          >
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
        @reset-filters="handleResetSearch"
        @pagination:size-change="handleSizeChange"
        @pagination:current-change="handleCurrentChange"
      >
      </ArtTable>

      <ElDialog
        v-model="verifyVisible"
        :title="$t('pages.system.log.verifyTitle')"
        width="min(480px, 94vw)"
        align-center
        destroy-on-close
        :close-on-click-modal="false"
      >
        <ElAlert
          :type="verifyResult.valid ? 'success' : 'error'"
          :title="verifyResult.valid ? verifyResult.message : $t('pages.system.log.tampered')"
          :closable="false"
          show-icon
        />
        <ElDescriptions
          v-if="!verifyResult.valid"
          :column="1"
          border
          label-width="100px"
          class="verify-detail"
        >
          <ElDescriptionsItem :label="$t('pages.system.log.tamperedId')">{{
            verifyResult.tamperedId
          }}</ElDescriptionsItem>
          <ElDescriptionsItem :label="$t('pages.system.log.reason')">{{
            verifyResult.reason
          }}</ElDescriptionsItem>
          <ElDescriptionsItem :label="$t('pages.system.log.verifiedBefore')">
            {{ $t('pages.system.log.verifiedCount', { count: verifyResult.verifiedBefore }) }}
          </ElDescriptionsItem>
        </ElDescriptions>
      </ElDialog>

      <ElDialog
        v-model="detailVisible"
        :title="$t('pages.system.log.detailTitle')"
        width="min(640px, 94vw)"
        align-center
        destroy-on-close
        @closed="current = {}"
        :close-on-click-modal="false"
      >
        <ElDescriptions :column="1" border label-width="96px" class="log-desc">
          <ElDescriptionsItem :label="$t('pages.system.log.fieldTitle')">
            {{ current.title || '—' }}
          </ElDescriptionsItem>
          <ElDescriptionsItem :label="$t('pages.system.log.fieldMethod')">
            <code class="log-inline-code">{{ current.method || '—' }}</code>
          </ElDescriptionsItem>
          <ElDescriptionsItem :label="$t('pages.system.log.fieldRequest')">
            <div class="log-req-line">
              <ArtHttpMethodTag v-if="current.requestMethod" :method="current.requestMethod" />
              <code class="log-inline-code">{{ current.requestUri || '—' }}</code>
            </div>
          </ElDescriptionsItem>
          <ElDescriptionsItem :label="$t('pages.system.log.operator')">
            {{ current.operatorName || current.operator || '—' }}
          </ElDescriptionsItem>
          <ElDescriptionsItem label="IP">
            <code class="log-inline-code">{{ current.ip || '—' }}</code>
          </ElDescriptionsItem>
          <ElDescriptionsItem :label="$t('pages.system.log.fieldDuration')">
            <span class="tabular-nums">{{
              current.duration != null ? `${current.duration} ms` : '—'
            }}</span>
          </ElDescriptionsItem>
          <ElDescriptionsItem :label="$t('pages.system.log.status')">
            <ElTag :type="current.status === 1 ? 'success' : 'danger'" size="small">
              {{
                current.status === 1
                  ? $t('pages.system.log.statusSuccess')
                  : $t('pages.system.log.statusFail')
              }}
            </ElTag>
          </ElDescriptionsItem>
          <ElDescriptionsItem :label="$t('pages.system.log.colTime')">
            <span class="tabular-nums">{{ formatTableTime(current.createTime) }}</span>
          </ElDescriptionsItem>
          <ElDescriptionsItem :label="$t('pages.system.log.fieldParams')">
            <div class="log-code-block">
              <pre class="art-code-pre log-code-pre" :class="{ 'has-copy': !!current.params }">{{
                formatJsonBlock(current.params)
              }}</pre>
              <ElButton
                v-if="current.params"
                data-gate-action="query"
                link
                type="primary"
                size="small"
                class="log-copy-btn"
                @click="copyPayload(current.params)"
                ><ArtSvgIcon icon="ri:file-copy-line" class="btn-icon" />{{
                  $t('common.copy')
                }}</ElButton
              >
            </div>
          </ElDescriptionsItem>
          <ElDescriptionsItem v-if="current.errorMsg" :label="$t('pages.system.log.fieldError')">
            <div class="log-code-block">
              <pre class="art-code-pre art-code-pre--error log-code-pre has-copy">{{
                current.errorMsg
              }}</pre>
              <ElButton
                data-gate-action="query"
                link
                type="primary"
                size="small"
                class="log-copy-btn"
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
  import { computed, h, onDeactivated, ref } from 'vue'
  import { useClipboard } from '@vueuse/core'
  import ArtButtonTable from '@/components/core/forms/art-button-table/index.vue'
  import ArtHttpMethodTag from '@/components/core/tables/art-http-method-tag/index.vue'
  import ArtSearchBar from '@/components/core/forms/art-search-bar/index.vue'
  import { useTable } from '@/hooks/core/useTable'
  import { fetchOperLogPage, fetchOperLogVerify } from '@/api/system-manage'
  import { formatTableTime } from '@/utils/date'
  import { ElMessage, ElTag } from 'element-plus'
  import { useI18n } from 'vue-i18n'

  defineOptions({ name: 'OperLog' })

  const { t } = useI18n()
  const { copy } = useClipboard({ legacy: true })

  const detailVisible = ref(false)
  const current = ref<Record<string, any>>({})
  const verifyVisible = ref(false)
  const verifyLoading = ref(false)
  const verifyResult = ref<Record<string, any>>({})

  // ===== 查询栏 =====
  const searchForm = ref({
    title: '',
    operator: '',
    status: undefined as number | undefined,
    timeRange: undefined as string[] | undefined
  })
  const searchItems = computed(() => [
    {
      key: 'title',
      label: t('pages.system.log.searchModule'),
      type: 'input',
      props: { placeholder: t('pages.system.log.searchModulePlaceholder'), clearable: true }
    },
    {
      key: 'operator',
      label: t('pages.system.log.operator'),
      type: 'input',
      props: { placeholder: t('pages.system.log.searchOperatorPlaceholder'), clearable: true }
    },
    {
      key: 'status',
      label: t('pages.system.log.status'),
      type: 'select',
      props: {
        placeholder: t('pages.system.log.searchStatusPlaceholder'),
        clearable: true,
        options: [
          { label: t('pages.system.log.statusSuccess'), value: 1 },
          { label: t('pages.system.log.statusFail'), value: 0 }
        ]
      }
    },
    {
      key: 'timeRange',
      label: t('pages.system.log.searchTimeRange'),
      type: 'datetimerange',
      span: 8,
      props: {
        type: 'datetimerange',
        valueFormat: 'YYYY-MM-DD HH:mm:ss',
        startPlaceholder: t('pages.system.log.startTime'),
        endPlaceholder: t('pages.system.log.endTime'),
        clearable: true
      }
    }
  ])

  const toOptionalNumber = (val: unknown): number | undefined => {
    if (val === undefined || val === null || val === '') return undefined
    const n = Number(val)
    return Number.isFinite(n) ? n : undefined
  }

  const syncSearchFormFromUrl = (params: Record<string, unknown>): void => {
    const beginTime = typeof params.beginTime === 'string' ? params.beginTime : ''
    const endTime = typeof params.endTime === 'string' ? params.endTime : ''
    searchForm.value = {
      title: typeof params.title === 'string' ? params.title : '',
      operator: typeof params.operator === 'string' ? params.operator : '',
      status: toOptionalNumber(params.status),
      timeRange: beginTime && endTime ? [beginTime, endTime] : undefined
    }
  }

  const hasActiveFilters = computed(
    () =>
      !!(
        searchForm.value.title ||
        searchForm.value.operator ||
        searchForm.value.status !== undefined ||
        (Array.isArray(searchForm.value.timeRange) && searchForm.value.timeRange.length === 2)
      )
  )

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
    replaceSearchParams,
    resetSearchParams
  } = useTable({
    core: {
      apiFn: fetchOperLogPage,
      apiParams: { pageNum: 1, pageSize: 20 },
      paginationKey: { current: 'pageNum', size: 'pageSize' },
      columnsFactory: () => [
        { type: 'index', width: 64, fixed: 'left', label: t('table.column.index') },
        {
          prop: 'title',
          label: t('pages.system.log.fieldTitle'),
          minWidth: 144,
          fixed: 'left',
          showOverflowTooltip: true
        },
        {
          prop: 'requestMethod',
          label: t('pages.system.log.colRequestMethod'),
          width: 96,
          showOverflowTooltip: false,
          formatter: (row: any) => h(ArtHttpMethodTag, { method: row.requestMethod })
        },
        {
          prop: 'requestUri',
          label: t('pages.system.log.colRequestUri'),
          minWidth: 200,
          className: 'font-mono-code',
          showOverflowTooltip: true
        },
        {
          prop: 'operator',
          label: t('pages.system.log.operator'),
          width: 112,
          showOverflowTooltip: true,
          // 后端富化 operatorName（昵称/用户名），历史/已删用户回退原 id
          formatter: (row: any) => row.operatorName || row.operator || '—'
        },
        {
          prop: 'duration',
          label: t('pages.system.log.colDuration'),
          width: 100,
          align: 'right',
          className: 'tabular-nums'
        },
        {
          prop: 'status',
          label: t('pages.system.log.status'),
          width: 92,
          showOverflowTooltip: false,
          formatter: (row: any) =>
            row.status === 1
              ? h(ElTag, { type: 'success', size: 'small' }, () =>
                  t('pages.system.log.statusSuccess')
                )
              : h(ElTag, { type: 'danger', size: 'small' }, () => t('pages.system.log.statusFail'))
        },
        {
          prop: 'createTime',
          label: t('pages.system.log.colTime'),
          width: 176,
          className: 'tabular-nums',
          formatter: (row: any) => formatTableTime(row.createTime)
        },
        {
          prop: 'operation',
          label: t('pages.system.log.colOperation'),
          width: 92,
          fixed: 'right',
          formatter: (row: any) =>
            h(ArtButtonTable, { type: 'view', onClick: () => showDetail(row) })
        }
      ]
    },
    syncUrl: true,
    hooks: {
      onUrlSync: syncSearchFormFromUrl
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

  const closeDialogs = (): void => {
    verifyVisible.value = false
    detailVisible.value = false
    current.value = {}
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

  const showDetail = (row: Record<string, any>): void => {
    closeDialogs()
    current.value = row
    detailVisible.value = true
  }

  // ===== 查询栏联动 =====
  const handleSearch = async (params: Record<string, any>): Promise<void> => {
    // 时间范围数组展开为 beginTime/endTime（后端 create_time 区间），其余条件原样透传
    const { timeRange, ...rest } = params
    const query: Record<string, any> = { ...rest, pageNum: 1, pageSize: pagination.size || 20 }
    if (Array.isArray(timeRange) && timeRange.length === 2) {
      query.beginTime = timeRange[0]
      query.endTime = timeRange[1]
    }
    // 替换全部查询参数（防旧条件残留），回到第一页
    replaceSearchParams(query)
    await fetchData()
  }

  const handleResetSearch = async (): Promise<void> => {
    searchForm.value = {
      title: '',
      operator: '',
      status: undefined,
      timeRange: undefined
    }
    await resetSearchParams()
  }

  /** 审计完整性验签：全量校验（不传 limit），检出篡改精确定位首个被篡改记录 */
  const verify = async (): Promise<void> => {
    closeDialogs()
    verifyLoading.value = true
    try {
      verifyResult.value = (await fetchOperLogVerify()) ?? {}
      verifyVisible.value = true
      if (verifyResult.value.valid) {
        ElMessage.success(verifyResult.value.message || t('pages.system.log.verifyChainOk'))
      }
    } catch {
      /* http 拦截器已弹错 */
    } finally {
      verifyLoading.value = false
    }
  }

  onDeactivated(closeDialogs)
</script>

<style scoped>
  .log-desc :deep(.el-descriptions__label) {
    white-space: nowrap;
  }

  .log-desc :deep(.el-descriptions__content) {
    overflow-wrap: break-word;
  }

  .log-inline-code {
    font-family: var(--art-font-mono);
    font-size: 12px;
    word-break: break-all;
  }

  .log-req-line {
    display: inline-flex;
    flex-wrap: wrap;
    gap: 8px;
    align-items: center;
  }

  .log-code-block {
    position: relative;
    width: 100%;
  }

  .log-code-pre {
    max-height: 240px;
  }

  .log-code-pre.has-copy {
    padding-right: 72px;
  }

  .log-copy-btn {
    position: absolute;
    top: 8px;
    right: 8px;
    padding: 3px 8px;
    color: var(--art-primary-text, var(--el-color-primary));
    background: var(--el-bg-color-overlay, var(--default-box-color));
    border: 1px solid var(--default-border);
    border-radius: 5px;
  }

  .verify-detail {
    margin-top: 12px;
  }
</style>
