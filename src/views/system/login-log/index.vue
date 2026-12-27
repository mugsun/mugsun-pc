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
      <ArtTableHeader v-model:columns="columnChecks" :loading="loading" @refresh="refreshData" />

      <ArtTable
        :loading="loading"
        :data="data as any[]"
        :columns="columns"
        :pagination="pagination"
        @pagination:size-change="handleSizeChange"
        @pagination:current-change="handleCurrentChange"
      >
      </ArtTable>
    </ElCard>

    <ElDialog
      v-model="detailVisible"
      :title="$t('pages.system.loginLog.detailTitle')"
      width="min(520px, 94vw)"
      align-center
      :close-on-click-modal="false"
    >
      <ElDescriptions v-if="detail" :column="1" border label-width="96px" class="ll-desc">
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
          <pre class="art-code-pre ll-ua-pre">{{
            detail.userAgent || $t('pages.system.loginLog.userAgentEmpty')
          }}</pre>
        </ElDescriptionsItem>
      </ElDescriptions>
    </ElDialog>
  </div>
</template>

<script setup lang="ts">
  import ArtSvgIcon from '@/components/core/base/art-svg-icon/index.vue'
  import { computed, h, onDeactivated, ref, watch } from 'vue'
  import { useRoute } from 'vue-router'
  import ArtStatusTag from '@/components/core/base/art-status-tag/index.vue'
  import ArtSearchBar from '@/components/core/forms/art-search-bar/index.vue'
  import { useTable } from '@/hooks/core/useTable'
  import { fetchLoginLogDetail, fetchLoginLogPage } from '@/api/system-manage'
  import { unlockLoginAccount } from '@/api/log'
  import { ElButton, ElMessageBox, ElMessage } from 'element-plus'
  import { DICT_CODE } from '@/utils/constants'
  import { hasPerm } from '@/utils/permission'
  import { formatTableTime } from '@/utils/date'
  import { useI18n } from 'vue-i18n'

  defineOptions({ name: 'LoginLog' })

  const { t } = useI18n()
  const route = useRoute()
  const detailVisible = ref(false)
  const detail = ref<any>(null)

  function grantLabel(value?: string) {
    if (value === 'password') return t('pages.system.loginLog.grantPassword')
    if (value === 'sms') return t('pages.system.loginLog.grantSms')
    if (value === 'social') return t('pages.system.loginLog.grantSocial')
    if (value === 'refresh_token') return t('pages.system.loginLog.grantRefresh')
    return t('pages.system.loginLog.grantUnknown')
  }

  async function openDetail(row: any) {
    try {
      detail.value = await fetchLoginLogDetail(row.id)
      detailVisible.value = true
    } catch {
      /* http 拦截器已弹错 */
    }
  }

  // ===== 查询栏（首屏即读取路由 query，避免先发全量再发筛选双请求）=====
  const initialUsername = typeof route.query.username === 'string' ? route.query.username : ''
  const initialExact = route.query.exact === '1' ? true : undefined
  const searchForm = ref({
    username: initialUsername,
    ip: '',
    status: undefined as number | undefined,
    grantType: ''
  })
  const searchItems = computed(() => [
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
    pagination,
    handleSizeChange,
    handleCurrentChange,
    refreshData,
    fetchData,
    replaceSearchParams
  } = useTable({
    core: {
      apiFn: fetchLoginLogPage,
      apiParams: {
        pageNum: 1,
        pageSize: 20,
        ...(initialUsername ? { username: initialUsername, exact: initialExact } : {})
      },
      // 后端分页参数为 pageNum/pageSize
      paginationKey: { current: 'pageNum', size: 'pageSize' },
      columnsFactory: () => [
        { type: 'index', width: 64, fixed: 'left', label: t('table.column.index') },
        {
          prop: 'username',
          label: t('pages.system.loginLog.username'),
          width: 124,
          fixed: 'left',
          showOverflowTooltip: true
        },
        {
          prop: 'grantType',
          label: t('pages.system.loginLog.grantType'),
          width: 96,
          showOverflowTooltip: true,
          formatter: (row: any) => grantLabel(row.grantType)
        },
        {
          prop: 'device',
          label: t('pages.system.loginLog.client'),
          width: 88,
          showOverflowTooltip: true,
          formatter: (row: any) => row.device || '—'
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
          prop: 'loginLocation',
          label: t('pages.system.loginLog.location'),
          width: 120,
          showOverflowTooltip: true,
          // ip2region 关闭/内网/未命中时为空，统一占位
          formatter: (row: any) => row.loginLocation || '—'
        },
        {
          prop: 'browser',
          label: t('pages.system.loginLog.browser'),
          width: 124,
          showOverflowTooltip: true,
          formatter: (row: any) => row.browser || '—'
        },
        {
          prop: 'os',
          label: t('pages.system.loginLog.os'),
          width: 124,
          showOverflowTooltip: true,
          formatter: (row: any) => row.os || '—'
        },
        {
          prop: 'status',
          label: t('pages.system.loginLog.result'),
          width: 96,
          showOverflowTooltip: false,
          // 字典运行时驱动（login_result：1 成功 / 0 失败）
          formatter: (row: any) =>
            h(ArtStatusTag, { code: DICT_CODE.LOGIN_RESULT, value: row.status })
        },
        {
          prop: 'msg',
          label: t('pages.system.loginLog.msg'),
          minWidth: 168,
          showOverflowTooltip: true,
          formatter: (row: any) => row.msg || '—'
        },
        {
          prop: 'loginTime',
          label: t('pages.system.loginLog.loginTime'),
          width: 176,
          className: 'login-log-time tabular-nums',
          formatter: (row: any) => formatTableTime(row.loginTime)
        },
        {
          prop: 'operation',
          label: t('pages.system.loginLog.colOperation'),
          width: 168,
          fixed: 'right',
          formatter: (row: any) =>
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
    },
    transform: {
      // 适配后端 mybatis-flex Page：records + totalRow
      responseAdapter: (resp: any) => ({
        records: resp?.records ?? [],
        total: resp?.totalRow ?? 0,
        current: resp?.pageNumber ?? 1,
        size: resp?.pageSize ?? 20
      })
    }
  })

  /** 解锁账号：清除该日志行 租户+账号 维度的登录失败锁定 */
  const unlock = (row: any): void => {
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
    detailVisible.value = false
    detail.value = null
  })

  // ===== 查询栏联动 =====
  const handleSearch = async (params: Record<string, any>): Promise<void> => {
    // 替换全部查询参数（防旧条件残留），回到第一页
    replaceSearchParams({ ...params, pageNum: 1, pageSize: pagination.size || 20 })
    await fetchData()
  }

  const handleResetSearch = async (): Promise<void> => {
    searchForm.value = {
      username: '',
      ip: '',
      status: undefined,
      grantType: ''
    }
    replaceSearchParams({ pageNum: 1, pageSize: pagination.size || 20 })
    await fetchData()
  }

  // KeepAlive / :key="route.path" 复用时，query 变更（切换用户或清空 query）同步筛选并刷新
  watch(
    () => [route.query.username, route.query.exact],
    async ([u, exact], [oldU]) => {
      if (route.name !== 'LoginLog' && !route.path.endsWith('/login-log')) return
      const username = typeof u === 'string' ? u : ''
      const prevUsername = typeof oldU === 'string' ? oldU : ''
      if (!username) {
        if (!prevUsername) return
        searchForm.value.username = ''
        replaceSearchParams({
          pageNum: 1,
          pageSize: pagination.size || 20
        })
        await fetchData()
        return
      }
      searchForm.value.username = username
      replaceSearchParams({
        username,
        exact: exact === '1' ? true : undefined,
        pageNum: 1,
        pageSize: pagination.size || 20
      })
      await fetchData()
    }
  )
</script>

<style scoped>
  :deep(.login-log-time .cell) {
    white-space: nowrap;
  }

  .ll-desc :deep(.el-descriptions__label) {
    white-space: nowrap;
  }

  .ll-desc :deep(.el-descriptions__content) {
    word-break: break-word;
  }

  .ll-username {
    font-weight: 500;
  }

  .ll-code {
    font-family: var(--art-font-mono);
    font-size: 12px;
    word-break: break-all;
  }

  .ll-ua-pre {
    max-height: 120px;
  }
</style>
