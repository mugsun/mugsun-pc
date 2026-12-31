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
          <LogWorkbenchActions
            v-model="searchForm.timeRange"
            filename="log"
            permission="sys:oper-log:list"
            :columns="columns"
            :rows="data as CrudRow[]"
            :loading="loading"
            @apply="handleSearch(searchForm)"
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
        :close-on-click-modal="false"
      >
        <ElDescriptions v-if="current" :column="1" border label-width="96px" class="log-desc">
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
            <ElTag size="small" class="tabular-nums" :type="gradeLatency(current.duration).type">
              {{
                gradeLatency(current.duration).level === 'unknown' ? '—' : current.duration + ' ms'
              }}
            </ElTag>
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
            <LogPayloadViewer :value="current.params" />
          </ElDescriptionsItem>
          <ElDescriptionsItem v-if="current.errorMsg" :label="$t('pages.system.log.fieldError')">
            <LogPayloadViewer :value="current.errorMsg" kind="stack" />
          </ElDescriptionsItem>
        </ElDescriptions>
      </ElDialog>
    </ElCard>
  </div>
</template>

<script setup lang="ts">
  import { computed, h, onBeforeUnmount, onDeactivated, ref } from 'vue'
  import ArtButtonTable from '@/components/core/forms/art-button-table/index.vue'
  import ArtHttpMethodTag from '@/components/core/tables/art-http-method-tag/index.vue'
  import ArtSearchBar from '@/components/core/forms/art-search-bar/index.vue'
  import { useCrud, type CrudRow } from '@/hooks/core/useCrud'
  import {
    useLogPage,
    logListOptions,
    bindLogFilters,
    rangeQuery,
    readLogRange
  } from './shared/useLogPage'
  import LogWorkbenchActions from './shared/LogWorkbenchActions.vue'
  import { gradeLatency } from './shared/logWorkbenchUtils'
  import LogPayloadViewer from './shared/LogPayloadViewer.vue'
  import { fetchOperLogPage, fetchOperLogVerify } from '@/api/system-manage'
  import { formatTableTime } from '@/utils/date'
  import { ElMessage, ElTag } from 'element-plus'
  import { useI18n } from 'vue-i18n'

  defineOptions({ name: 'OperLog' })

  const { t } = useI18n()
  interface LogDetail {
    id: string | number
    title?: string
    method?: string
    operator?: string
    operatorName?: string
    requestMethod?: string
    requestUri?: string
    ip?: string
    duration?: number
    status?: number
    createTime?: string
    params?: string
    errorMsg?: string
  }
  const filterFields = ['title', 'operator', 'status']
  const { timeItem, detailVisible, detail: current, openDetail } = useLogPage<LogDetail>()

  const verifyVisible = ref(false)
  const verifyLoading = ref(false)
  let verifyGeneration = 0
  const verifyResult = ref<{
    valid?: boolean
    message?: string
    tamperedId?: string | number
    reason?: string
    verifiedBefore?: number
  }>({})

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
    timeItem.value
  ])

  const toOptionalNumber = (val: unknown): number | undefined => {
    if (val === undefined || val === null || val === '') return undefined
    const n = Number(val)
    return Number.isFinite(n) ? n : undefined
  }

  const syncSearchFormFromUrl = (params: Record<string, unknown>): void => {
    searchForm.value = {
      title: typeof params.title === 'string' ? params.title : '',
      operator: typeof params.operator === 'string' ? params.operator : '',
      status: toOptionalNumber(params.status),
      timeRange: readLogRange(params)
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
    searchParams,
    replaceSearchParams,
    resetSearchParams
  } = useCrud({
    listApi: fetchOperLogPage,
    ...logListOptions('sys:log', filterFields),
    columnsFactory: () => [
      { type: 'index', width: 56, fixed: 'left', label: t('table.column.index') },
      {
        prop: 'title',
        label: t('pages.system.log.fieldTitle'),
        minWidth: 112,
        fixed: 'left',
        showOverflowTooltip: true
      },
      {
        prop: 'requestMethod',
        label: t('pages.system.log.colRequestMethod'),
        width: 88,
        showOverflowTooltip: false,
        formatter: (row: LogDetail) => h(ArtHttpMethodTag, { method: row.requestMethod })
      },
      {
        prop: 'requestUri',
        label: t('pages.system.log.colRequestUri'),
        minWidth: 152,
        className: 'font-mono-code',
        showOverflowTooltip: true
      },
      {
        prop: 'operator',
        label: t('pages.system.log.operator'),
        width: 96,
        showOverflowTooltip: true,
        // 后端富化 operatorName（昵称/用户名），历史/已删用户回退原 id
        formatter: (row: LogDetail) => row.operatorName || row.operator || '—'
      },
      {
        prop: 'duration',
        label: t('pages.system.log.colDuration'),
        width: 96,
        align: 'right',
        className: 'tabular-nums',
        formatter: (row: LogDetail) => {
          const grade = gradeLatency(row.duration)
          return h(ElTag, { type: grade.type, size: 'small' }, () =>
            grade.level === 'unknown' ? '—' : String(row.duration)
          )
        }
      },
      {
        prop: 'status',
        label: t('pages.system.log.status'),
        width: 76,
        showOverflowTooltip: false,
        formatter: (row: LogDetail) =>
          row.status === 1
            ? h(ElTag, { type: 'success', size: 'small' }, () =>
                t('pages.system.log.statusSuccess')
              )
            : h(ElTag, { type: 'danger', size: 'small' }, () => t('pages.system.log.statusFail'))
      },
      {
        prop: 'createTime',
        label: t('pages.system.log.colTime'),
        width: 168,
        className: 'tabular-nums',
        formatter: (row: LogDetail) => formatTableTime(row.createTime)
      },
      {
        prop: 'operation',
        label: t('pages.system.log.colOperation'),
        width: 88,
        fixed: 'right',
        formatter: (row: LogDetail) =>
          h(ArtButtonTable, { type: 'view', onClick: () => showDetail(row) })
      }
    ]
  })
  bindLogFilters(searchParams, filterFields, syncSearchFormFromUrl)

  const closeVerification = () => {
    verifyGeneration++
    verifyLoading.value = false
    verifyVisible.value = false
  }

  const closeDialogs = (): void => {
    closeVerification()
    detailVisible.value = false
  }

  const showDetail = (row: LogDetail) => {
    closeVerification()
    void openDetail(row)
  }

  // ===== 查询栏联动 =====
  const handleSearch = async (params: Record<string, unknown>): Promise<void> => {
    replaceSearchParams({ ...rangeQuery(params), pageNum: 1, pageSize: pagination.size })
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
    const mine = verifyGeneration
    verifyLoading.value = true
    try {
      const result = await fetchOperLogVerify()
      if (mine !== verifyGeneration) return
      verifyResult.value = result ?? {}
      verifyVisible.value = true
      if (verifyResult.value.valid) {
        ElMessage.success(verifyResult.value.message || t('pages.system.log.verifyChainOk'))
      }
    } catch {
      /* http 拦截器已弹错 */
    } finally {
      if (mine === verifyGeneration) verifyLoading.value = false
    }
  }

  onDeactivated(closeDialogs)
  onBeforeUnmount(closeDialogs)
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

  .verify-detail {
    margin-top: 12px;
  }
</style>
