<!-- 登录日志页面（只读 + 账号解锁入口，含成功/失败） -->
<template>
  <div class="login-log-page art-full-height">
    <!-- 查询栏：账号/IP/状态，条件实时生效、重置回默认 -->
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
            filename="login-log"
            permission="sys:login-log:list"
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
    </ElCard>

    <ElDialog
      v-model="detailVisible"
      @close="closeDetail"
      :title="$t('pages.system.loginLog.detailTitle')"
      width="min(520px, 94vw)"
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
      <ElDescriptions v-else-if="detail" :column="1" border label-width="96px" class="ll-desc">
        <ElDescriptionsItem :label="$t('pages.system.loginLog.username')">
          <span class="ll-username">{{ detail.username }}</span>
        </ElDescriptionsItem>
        <ElDescriptionsItem :label="$t('pages.system.loginLog.grantType')">
          <ElTag type="info" size="small">{{ grantLabel(detail.grantType) }}</ElTag>
        </ElDescriptionsItem>
        <ElDescriptionsItem :label="$t('pages.system.loginLog.client')">{{
          detail.device || '—'
        }}</ElDescriptionsItem>
        <ElDescriptionsItem label="IP">
          <code class="ll-code">{{ detail.ip || '—' }}</code>
        </ElDescriptionsItem>
        <ElDescriptionsItem :label="$t('pages.system.loginLog.location')">{{
          detail.loginLocation || '—'
        }}</ElDescriptionsItem>
        <ElDescriptionsItem :label="$t('pages.system.loginLog.browser')">{{
          detail.browser || '—'
        }}</ElDescriptionsItem>
        <ElDescriptionsItem :label="$t('pages.system.loginLog.os')">{{
          detail.os || '—'
        }}</ElDescriptionsItem>
        <ElDescriptionsItem :label="$t('pages.system.loginLog.result')">
          <ArtStatusTag :code="DICT_CODE.LOGIN_RESULT" :value="detail.status" />
        </ElDescriptionsItem>
        <ElDescriptionsItem :label="$t('pages.system.loginLog.msg')">{{
          detail.msg || '—'
        }}</ElDescriptionsItem>
        <ElDescriptionsItem :label="$t('pages.system.loginLog.loginTime')">
          <span class="tabular-nums">{{ formatTableTime(detail.loginTime) }}</span>
        </ElDescriptionsItem>
        <ElDescriptionsItem :label="$t('pages.system.loginLog.userAgent')">
          <LogPayloadViewer
            kind="text"
            :value="detail.userAgent"
            :empty-text="$t('pages.system.loginLog.userAgentEmpty')"
          />
        </ElDescriptionsItem>
      </ElDescriptions>
    </ElDialog>
  </div>
</template>

<script setup lang="ts">
  import ArtSvgIcon from '@/components/core/base/art-svg-icon/index.vue'
  import { computed, h, onDeactivated, ref } from 'vue'
  import ArtStatusTag from '@/components/core/base/art-status-tag/index.vue'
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
  import { fetchLoginLogDetail, fetchLoginLogPage } from '@/api/system-manage'
  import { unlockLoginAccount } from '@/api/log'
  import { ElButton, ElMessageBox, ElMessage } from 'element-plus'
  import { DICT_CODE } from '@/utils/constants'
  import { hasPerm } from '@/utils/permission'
  import { formatTableTime } from '@/utils/date'
  import { useI18n } from 'vue-i18n'

  defineOptions({ name: 'LoginLog' })

  const { t } = useI18n()
  interface LogDetail {
    id: string | number
    username: string
    locked?: boolean
    grantType?: string
    device?: string
    ip?: string
    loginLocation?: string
    browser?: string
    os?: string
    status?: number
    msg?: string
    loginTime?: string
    userAgent?: string
  }
  const filterFields = ['username', 'ip', 'status', 'grantType']
  const {
    timeItem,
    detailVisible,
    detail,
    openDetail,
    detailLoading,
    detailFailed,
    closeDetail,
    retryDetail
  } = useLogPage<LogDetail>(fetchLoginLogDetail)

  function grantLabel(value?: string) {
    if (value === 'password') return t('pages.system.loginLog.grantPassword')
    if (value === 'sms') return t('pages.system.loginLog.grantSms')
    if (value === 'social') return t('pages.system.loginLog.grantSocial')
    if (value === 'refresh_token') return t('pages.system.loginLog.grantRefresh')
    return t('pages.system.loginLog.grantUnknown')
  }

  // ===== 查询栏（URL Query 同步由 useTable syncUrl 统一托管）=====
  const searchForm = ref({
    timeRange: undefined as string[] | undefined,
    username: '',
    ip: '',
    status: undefined as number | undefined,
    grantType: ''
  })

  const toOptionalNumber = (val: unknown): number | undefined => {
    if (val === undefined || val === null || val === '') return undefined
    const n = Number(val)
    return Number.isFinite(n) ? n : undefined
  }

  const syncSearchFormFromUrl = (params: Record<string, unknown>): void => {
    searchForm.value = {
      timeRange: readLogRange(params),
      username: typeof params.username === 'string' ? params.username : '',
      ip: typeof params.ip === 'string' ? params.ip : '',
      status: toOptionalNumber(params.status),
      grantType: typeof params.grantType === 'string' ? params.grantType : ''
    }
  }

  const hasActiveFilters = computed(
    () =>
      !!(
        searchForm.value.timeRange?.length ||
        searchForm.value.username ||
        searchForm.value.ip ||
        searchForm.value.status !== undefined ||
        searchForm.value.grantType
      )
  )
  const searchItems = computed(() => [
    timeItem.value,
    {
      key: 'username',
      label: t('pages.system.loginLog.username'),
      type: 'input',
      props: { placeholder: t('pages.system.loginLog.usernamePlaceholder'), clearable: true }
    },
    {
      key: 'ip',
      label: 'IP',
      type: 'input',
      props: { placeholder: t('pages.system.loginLog.ipPlaceholder'), clearable: true }
    },
    {
      key: 'status',
      label: t('pages.system.loginLog.status'),
      type: 'select',
      props: {
        placeholder: t('pages.system.loginLog.statusPlaceholder'),
        clearable: true,
        options: [
          { label: t('pages.system.loginLog.statusSuccess'), value: 1 },
          { label: t('pages.system.loginLog.statusFail'), value: 0 }
        ]
      }
    },
    {
      key: 'grantType',
      label: t('pages.system.loginLog.grantType'),
      type: 'select',
      props: {
        placeholder: t('pages.system.loginLog.grantPlaceholder'),
        clearable: true,
        options: [
          { label: t('pages.system.loginLog.grantPassword'), value: 'password' },
          { label: t('pages.system.loginLog.grantSms'), value: 'sms' },
          { label: t('pages.system.loginLog.grantSocial'), value: 'social' },
          { label: t('pages.system.loginLog.grantRefresh'), value: 'refresh_token' }
        ]
      }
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
    listApi: fetchLoginLogPage,
    ...logListOptions('sys-login-log', filterFields),
    columnsFactory: () => [
      { type: 'index', width: 56, fixed: 'left', label: t('table.column.index') },
      {
        prop: 'username',
        label: t('pages.system.loginLog.username'),
        width: 108,
        fixed: 'left',
        showOverflowTooltip: true
      },
      {
        prop: 'grantType',
        label: t('pages.system.loginLog.grantType'),
        width: 88,
        showOverflowTooltip: true,
        formatter: (row: LogDetail) => grantLabel(row.grantType)
      },
      {
        prop: 'device',
        label: t('pages.system.loginLog.client'),
        width: 88,
        checked: false,
        showOverflowTooltip: true,
        formatter: (row: LogDetail) => row.device || '—'
      },
      {
        prop: 'ip',
        label: 'IP',
        width: 128,
        className: 'font-mono-code',
        showOverflowTooltip: true,
        formatter: (row: LogDetail) => row.ip || '—'
      },
      {
        prop: 'loginLocation',
        label: t('pages.system.loginLog.location'),
        width: 112,
        checked: false,
        showOverflowTooltip: true,
        // ip2region 关闭/内网/未命中时为空，统一占位
        formatter: (row: LogDetail) => row.loginLocation || '—'
      },
      {
        prop: 'browser',
        label: t('pages.system.loginLog.browser'),
        width: 120,
        checked: false,
        showOverflowTooltip: true,
        formatter: (row: LogDetail) => row.browser || '—'
      },
      {
        prop: 'os',
        label: t('pages.system.loginLog.os'),
        width: 120,
        checked: false,
        showOverflowTooltip: true,
        formatter: (row: LogDetail) => row.os || '—'
      },
      {
        prop: 'status',
        label: t('pages.system.loginLog.result'),
        width: 82,
        showOverflowTooltip: false,
        // 字典运行时驱动（login_result：1 成功 / 0 失败）
        formatter: (row: LogDetail) =>
          h(ArtStatusTag, { code: DICT_CODE.LOGIN_RESULT, value: row.status })
      },
      {
        prop: 'msg',
        label: t('pages.system.loginLog.msg'),
        minWidth: 144,
        showOverflowTooltip: true,
        formatter: (row: LogDetail) => row.msg || '—'
      },
      {
        prop: 'loginTime',
        label: t('pages.system.loginLog.loginTime'),
        width: 168,
        className: 'login-log-time tabular-nums',
        formatter: (row: LogDetail) => formatTableTime(row.loginTime)
      },
      {
        prop: 'operation',
        label: t('pages.system.loginLog.colOperation'),
        width: 132,
        fixed: 'right',
        formatter: (row: LogDetail) =>
          h('div', [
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
                t('pages.system.loginLog.detail')
              ]
            ),
            hasPerm('sys:login-log:unlock') && row.locked
              ? h(
                  ElButton,
                  {
                    'data-gate-action': 'delete',
                    link: true,
                    type: 'warning',
                    size: 'small',
                    onClick: () => unlock(row)
                  },
                  () => [
                    h(ArtSvgIcon, { icon: 'ri:shield-keyhole-line', class: 'btn-icon' }),
                    t('pages.system.loginLog.unlock')
                  ]
                )
              : null
          ])
      }
    ]
  })
  bindLogFilters(searchParams, filterFields, syncSearchFormFromUrl)

  /** 解锁账号：清除该日志行 租户+账号 维度的登录失败锁定 */
  const unlock = (row: LogDetail): void => {
    ElMessageBox.confirm(
      t('pages.system.loginLog.unlockConfirm', { username: row.username }),
      t('pages.system.loginLog.unlockTitle'),
      {
        confirmButtonText: t('common.confirm'),
        cancelButtonText: t('common.cancel'),
        type: 'warning'
      }
    )
      .then(async () => {
        await unlockLoginAccount(row.id)
        ElMessage.success(t('pages.system.loginLog.unlockSuccess'))
        // 解锁后刷新行级锁定标记（按钮随之隐藏）
        refreshData()
      })
      .catch(() => {})
  }

  onDeactivated(() => {
    ElMessageBox.close()
  })

  // ===== 查询栏联动 =====
  const handleSearch = async (params: Record<string, unknown>): Promise<void> => {
    // 替换全部查询参数（防旧条件残留），回到第一页
    replaceSearchParams({ ...rangeQuery(params), pageNum: 1, pageSize: pagination.size || 20 })
    await fetchData()
  }

  const handleResetSearch = async (): Promise<void> => {
    searchForm.value = {
      timeRange: undefined,
      username: '',
      ip: '',
      status: undefined,
      grantType: ''
    }
    await resetSearchParams()
  }
</script>

<style scoped>
  :deep(.login-log-time .cell) {
    white-space: nowrap;
  }

  .ll-desc :deep(.el-descriptions__label) {
    white-space: nowrap;
  }

  .ll-desc :deep(.el-descriptions__content) {
    overflow-wrap: break-word;
  }

  .ll-username {
    font-weight: 500;
  }

  .ll-code {
    font-family: var(--art-font-mono);
    font-size: 12px;
    word-break: break-all;
  }
</style>
