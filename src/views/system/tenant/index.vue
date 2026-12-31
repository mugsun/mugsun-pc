<!-- 租户管理页面 -->
<template>
  <div class="tenant-page art-full-height">
    <!-- 查询栏：条件实时生效、重置回默认 -->
    <ArtSearchBar
      v-model="searchForm"
      :items="searchItems"
      :span="6"
      label-width="auto"
      @search="handleSearch"
      @reset="handleResetSearch"
    />
    <ElCard class="art-table-card">
      <ArtTableHeader v-model:columns="columnChecks" :loading="loading" @refresh="refreshData">
        <template #left>
          <ElButton
            data-gate-action="create"
            v-perm="'sys:tenant:save'"
            type="primary"
            @click="openCreate"
            v-ripple
            ><ArtSvgIcon icon="ri:add-line" class="btn-icon" />{{
              $t('pages.system.tenant.create')
            }}</ElButton
          >
          <ElButton
            data-gate-action="delete"
            v-perm="'sys:tenant:remove'"
            type="danger"
            :disabled="!selectedRows.length"
            plain
            @click="deleteSelected"
            ><ArtSvgIcon icon="ri:delete-bin-line" class="btn-icon" />{{
              $t('pages.system.tenant.deleteSelected')
            }}</ElButton
          >
        </template>
      </ArtTableHeader>

      <ArtBulkActionBar :selected-count="selectedRows.length" @clear="clearSelection">
        <ElButton
          data-gate-action="delete"
          v-perm="'sys:tenant:remove'"
          type="danger"
          size="small"
          @click="deleteSelected"
          ><ArtSvgIcon icon="ri:delete-bin-line" class="btn-icon" />{{
            $t('pages.system.tenant.deleteSelected')
          }}</ElButton
        >
      </ArtBulkActionBar>

      <div v-if="!loading" class="tenant-health" role="status">
        {{ t('c5RbacTenant.tenant.page') }}
        <ElTag size="small" :type="overview.expiring ? 'warning' : 'success'">
          {{ t('c5RbacTenant.tenant.soon', { count: overview.expiring }) }}
        </ElTag>
        <ElTag size="small" :type="overview.expired ? 'danger' : 'success'">
          {{ t('c5RbacTenant.tenant.overdue', { count: overview.expired }) }}
        </ElTag>
      </div>
      <ArtTable
        ref="tableRef"
        :loading="loading"
        :error-message="error?.message"
        :has-active-filters="filtering"
        :data="tableData"
        :columns="columns"
        :empty-text="emptyText"
        class="tenant-table"
        @retry="refreshData"
        @reset-filters="handleResetSearch"
        @selection-change="onSelectionChange"
      >
        <template #packageId="{ row }">
          <ElTag v-if="row.packageId" type="success">{{ packageName(row.packageId) }}</ElTag>
          <ElTag v-else type="info">{{ $t('pages.system.tenant.noLimitFeature') }}</ElTag>
        </template>
        <template #contactUser="{ row }">{{ row.contactUser || '—' }}</template>
        <template #contactPhone="{ row }">{{ row.contactPhone || '—' }}</template>
        <template #accountCount="{ row }">
          <TenantQuota :row="row" />
        </template>
        <template #status="{ row }">
          <ElTag v-if="row.status === 0" type="danger">{{
            $t('pages.system.tenant.disabled')
          }}</ElTag>
          <ElTag v-else type="success">{{ $t('pages.system.tenant.normal') }}</ElTag>
        </template>
        <template #expireTime="{ row }">
          <div v-if="row.expireTime">{{ formatTableDate(row.expireTime) }}</div>
          <ElTag
            size="small"
            class="expiry-tag"
            :type="expiryColors[expiryHealth(row.expireTime, now).status]"
            >{{ expiryLabel(row.expireTime) }}</ElTag
          >
        </template>
        <template #operation="{ row }">
          <div class="tenant-op-actions">
            <ElButton
              data-gate-action="edit"
              v-perm="'sys:tenant:save'"
              link
              type="primary"
              @click="openEdit(row)"
              ><ArtSvgIcon icon="ri:edit-line" class="btn-icon" />{{
                $t('pages.system.tenant.edit')
              }}</ElButton
            >
            <ElButton
              data-gate-action="edit"
              v-perm="'sys:tenant:save'"
              link
              type="primary"
              data-testid="tenant-captcha"
              @click="openCaptcha(row)"
              ><ArtSvgIcon icon="ri:shield-keyhole-line" class="btn-icon" />{{
                $t('pages.system.tenant.captcha')
              }}</ElButton
            >
            <ElButton
              data-gate-action="delete"
              v-if="row.tenantCode !== '000000'"
              v-perm="'sys:tenant:remove'"
              link
              type="danger"
              @click="deleteRow(row)"
              ><ArtSvgIcon icon="ri:delete-bin-line" class="btn-icon" />{{
                $t('pages.system.tenant.delete')
              }}</ElButton
            >
          </div>
        </template>
      </ArtTable>

      <TenantDialog
        v-model:visible="dialogVisible"
        :row="current"
        :packages="packages"
        :saving="dialogSaving"
        @submit="handleSubmit"
      />
      <TenantCaptchaDialog
        v-model:visible="captchaVisible"
        :row="captchaRow"
        @saved="refreshData()"
      />
    </ElCard>
  </div>
</template>

<script setup lang="ts">
  import { useCrud } from '@/hooks/core/useCrud'
  import type { ColumnOption } from '@/types/component'
  import { computed, ref, onMounted, onDeactivated, onBeforeUnmount, watch } from 'vue'
  import { useI18n } from 'vue-i18n'
  import { onBeforeRouteLeave } from 'vue-router'
  import ArtSearchBar from '@/components/core/forms/art-search-bar/index.vue'
  import ArtTable from '@/components/core/tables/art-table/index.vue'
  import ArtBulkActionBar from '@/components/core/tables/art-bulk-action-bar/index.vue'
  import {
    fetchTenantList,
    fetchCreateTenant,
    fetchUpdateTenant,
    fetchRemoveTenant,
    fetchTenantPackageList
  } from '@/api/system-manage'
  import TenantDialog from './modules/tenant-dialog.vue'
  import type { TenantDialogForm, TenantPackage, TenantRow } from './modules/tenantTypes'
  import TenantQuota from './modules/tenant-quota.vue'
  import { expiryHealth, type ExpiryTime } from './modules/tenantHealthUtils'
  import { useIntervalFn } from '@vueuse/core'
  import TenantCaptchaDialog from './modules/tenant-captcha-dialog.vue'
  import { formatTableDate } from '@/utils/date'
  import { ElMessageBox, ElMessage } from 'element-plus'
  import { confirmDangerAction } from '@/utils/ui/confirmDanger'
  import { showOneTimeCredentials } from '@/utils/security/oneTimePassword'

  defineOptions({ name: 'Tenant' })

  const { t } = useI18n()
  const now = ref(Date.now())
  useIntervalFn(() => {
    now.value = Date.now()
  }, 60_000)
  const expiryColors = {
    never: 'info',
    normal: 'success',
    expiring: 'warning',
    expired: 'danger',
    unknown: 'info'
  } as const
  const expiryLabel = (value: ExpiryTime) => {
    const { status, days } = expiryHealth(value, now.value)
    return status === 'never'
      ? t('pages.system.tenant.neverExpire')
      : t('c5RbacTenant.tenant.expiry.' + status, { days })
  }
  const overview = computed(() => {
    const counts = { expired: 0, expiring: 0 }
    for (const row of tableData.value) {
      const { status } = expiryHealth(row.expireTime, now.value)
      if (status === 'expired' || status === 'expiring') counts[status]++
    }
    return counts
  })
  // 窄屏（≤768px，同验证码弹窗）操作列不固定，避免盖住前面的列

  // ===== 查询栏 =====
  const searchForm = ref({
    tenantName: '',
    tenantCode: '',
    status: undefined as number | undefined
  })
  const searchItems = computed(() => [
    {
      key: 'tenantName',
      label: t('pages.system.tenant.tenantName'),
      type: 'input',
      props: { placeholder: t('pages.system.tenant.namePlaceholder'), clearable: true }
    },
    {
      key: 'tenantCode',
      label: t('pages.system.tenant.tenantCode'),
      type: 'input',
      props: { placeholder: t('pages.system.tenant.codePlaceholder'), clearable: true }
    },
    {
      key: 'status',
      label: t('pages.system.tenant.status'),
      type: 'select',
      props: {
        placeholder: t('pages.system.tenant.statusPlaceholder'),
        clearable: true,
        options: [
          { label: t('pages.system.tenant.normal'), value: 1 },
          { label: t('pages.system.tenant.disabled'), value: 0 }
        ]
      }
    }
  ])

  const tableRef = ref<{ elTableRef?: { clearSelection: () => void } }>()
  const selectedRows = ref<TenantRow[]>([])
  const filtering = ref(false)
  const packages = ref<TenantPackage[]>([])
  const dialogVisible = ref(false)
  const dialogSaving = ref(false)
  const current = ref<TenantRow | null>(null)

  const toOptionalNumber = (val: unknown): number | undefined => {
    if (val === undefined || val === null || val === '') return undefined
    const n = Number(val)
    return Number.isFinite(n) ? n : undefined
  }

  const syncSearchFormFromUrl = (params: Record<string, unknown>): void => {
    const next = {
      tenantName: typeof params.tenantName === 'string' ? params.tenantName : '',
      tenantCode: typeof params.tenantCode === 'string' ? params.tenantCode : '',
      status: toOptionalNumber(params.status)
    }
    searchForm.value = next
    filtering.value = Boolean(next.tenantName || next.tenantCode || next.status !== undefined)
  }

  const canSelect = (row: { tenantCode?: string }): boolean => row.tenantCode !== '000000'

  const columnsFactory = (): ColumnOption[] => [
    { type: 'selection', selectable: canSelect, width: 36 },
    { type: 'index', label: t('table.column.index'), width: 50 },
    {
      prop: 'tenantCode',
      label: t('pages.system.tenant.tenantCode'),
      minWidth: 72,
      className: 'font-mono-code',
      showOverflowTooltip: true
    },
    {
      prop: 'tenantName',
      label: t('pages.system.tenant.tenantName'),
      minWidth: 80,
      showOverflowTooltip: true
    },
    { prop: 'packageId', label: t('pages.system.tenant.package'), minWidth: 80, useSlot: true },
    {
      prop: 'contactUser',
      label: t('pages.system.tenant.contactUser'),
      minWidth: 70,
      showOverflowTooltip: true,
      useSlot: true
    },
    {
      prop: 'contactPhone',
      label: t('pages.system.tenant.contactPhone'),
      minWidth: 86,
      className: 'font-mono-code tabular-nums',
      showOverflowTooltip: true,
      useSlot: true
    },
    {
      prop: 'accountCount',
      label: t('pages.system.tenant.accountLimit'),
      width: 82,
      align: 'center',
      className: 'tabular-nums',
      headerAlign: 'center',
      useSlot: true
    },
    {
      prop: 'status',
      label: t('pages.system.tenant.status'),
      width: 62,
      align: 'center',
      headerAlign: 'center',
      useSlot: true
    },
    {
      prop: 'expireTime',
      label: t('pages.system.tenant.expireTime'),
      minWidth: 84,
      className: 'tenant-expire-col tabular-nums',
      useSlot: true
    },
    {
      prop: 'operation',
      label: t('pages.system.tenant.actions'),
      width: 224,
      useSlot: true
    }
  ]

  const {
    data: tableData,
    loading,
    error,
    columns,
    columnChecks,
    searchParams,
    refreshData,
    fetchData,
    replaceSearchParams,
    resetSearchParams
  } = useCrud({
    // 租户是全量列表，仅向 list 端点传递筛选项。
    listApi: ({
      tenantCode,
      tenantName,
      status
    }: {
      tenantCode?: string
      tenantName?: string
      status?: unknown
    }) => fetchTenantList({ tenantCode, tenantName, status: toOptionalNumber(status) }),
    urlSync: { keys: ['tenantCode', 'tenantName', 'status'] },
    persistKey: 'sys-tenant',
    shortcuts: true,
    columnsFactory,
    responseAdapter: (records) => ({
      records,
      total: records.length,
      current: 1,
      size: 20
    })
  })

  watch(
    () => [searchParams.tenantCode, searchParams.tenantName, searchParams.status],
    () => syncSearchFormFromUrl(searchParams),
    { immediate: true }
  )
  watch(tableData, () => {
    selectedRows.value = []
  })

  const emptyText = computed(() =>
    filtering.value ? t('pages.system.tenant.emptySearch') : t('pages.system.tenant.empty')
  )

  const onSelectionChange = (rows: TenantRow[]): void => {
    selectedRows.value = rows.filter(canSelect)
  }

  const clearSelection = (): void => {
    selectedRows.value = []
    tableRef.value?.elTableRef?.clearSelection()
  }

  const packageName = (id: number | string): string =>
    packages.value.find((p) => String(p.id) === String(id))?.name ?? '—'

  let openSeq = 0
  const loadPackages = async (): Promise<boolean> => {
    const seq = ++openSeq
    try {
      const list = await fetchTenantPackageList()
      if (seq !== openSeq) return false
      packages.value = list || []
      return true
    } catch {
      // 请求层已提示错误，禁止用旧套餐列表打开编辑器。
      return false
    }
  }

  onMounted(() => {
    loadPackages()
  })

  // ===== 查询栏联动 =====
  const handleSearch = async (params: Record<string, unknown>): Promise<void> => {
    filtering.value = Boolean(params.tenantName || params.tenantCode || params.status !== undefined)
    replaceSearchParams({ ...params })
    await fetchData()
  }

  const handleResetSearch = async (): Promise<void> => {
    filtering.value = false
    searchForm.value = {
      tenantName: '',
      tenantCode: '',
      status: undefined
    }
    await resetSearchParams()
  }

  const openDialog = async (row: TenantRow | null): Promise<void> => {
    if (!(await loadPackages())) return
    dialogSaving.value = false
    current.value = row
    dialogVisible.value = true
  }

  const openCreate = (): void => {
    void openDialog(null)
  }

  const openEdit = (row: TenantRow): void => {
    void openDialog({ ...row })
  }

  const captchaVisible = ref(false)
  const captchaRow = ref<TenantRow | null>(null)
  const openCaptcha = (row: TenantRow): void => {
    captchaRow.value = { ...row }
    captchaVisible.value = true
  }

  const handleSubmit = async (form: TenantDialogForm): Promise<void> => {
    if (dialogSaving.value) return
    const seq = openSeq
    dialogSaving.value = true
    try {
      if (form.id) {
        const payload: Parameters<typeof fetchUpdateTenant>[0] = {
          id: form.id,
          tenantName: form.tenantName,
          contactUser: form.contactUser,
          contactPhone: form.contactPhone,
          packageId: form.packageId ?? undefined,
          expireTime: form.expireTime,
          accountCount: form.accountCount,
          status: form.status
        }
        await fetchUpdateTenant(payload)
        ElMessage.success(t('pages.system.tenant.msgUpdated'))
        if (seq === openSeq) dialogVisible.value = false
        refreshData()
        return
      }
      const created = await fetchCreateTenant({
        tenantName: form.tenantName,
        contactUser: form.contactUser,
        contactPhone: form.contactPhone,
        packageId: form.packageId ?? undefined,
        expireTime: form.expireTime,
        accountCount: form.accountCount,
        status: form.status
      })
      const code = created?.tenantCode || ''
      const initialPassword = created?.initialPassword || ''
      // 先关新建弹窗再展示口令，避免遮罩叠层挡住运维复制
      if (seq === openSeq) dialogVisible.value = false
      refreshData()
      if (initialPassword) {
        await showOneTimeCredentials({
          title: t('pages.system.tenant.otpTitle'),
          tip: t('pages.system.tenant.otpTip', { code }),
          items: [
            { label: t('pages.system.tenant.tenantCode'), value: code },
            { label: t('pages.system.tenant.adminAccount'), value: 'admin' },
            {
              label: t('pages.system.tenant.initialPassword'),
              value: initialPassword
            }
          ]
        })
      } else {
        ElMessage.success(t('pages.system.tenant.msgCreated', { code }))
      }
    } catch {
      /* 失败提示由请求层展示，弹窗保持打开方便修正 */
    } finally {
      if (seq === openSeq) dialogSaving.value = false
    }
  }

  const confirmRemove = async (
    message: string,
    ids: (number | string)[],
    expectedText: string
  ): Promise<void> => {
    const confirmed = await confirmDangerAction({
      title: t('pages.system.tenant.deleteTitle'),
      description: message,
      expectedText,
      confirmButtonText: t('common.confirm'),
      cancelButtonText: t('common.cancel')
    })
    if (!confirmed) return
    try {
      await fetchRemoveTenant(ids)
      ElMessage.success(t('pages.system.tenant.msgDeleted'))
      clearSelection()
      refreshData()
    } catch {
      /* request error toast handled by interceptor */
    }
  }

  const deleteRow = (row: TenantRow): void => {
    if (row.tenantCode === '000000') return
    void confirmRemove(
      t('pages.system.tenant.confirmDelete', { name: row.tenantName }),
      [row.id],
      String(row.tenantName || row.tenantCode || row.id)
    )
  }

  const deleteSelected = (): void => {
    if (!selectedRows.value.length || !selectedRows.value.every(canSelect)) {
      ElMessage.warning(t('pages.system.tenant.selectFirst'))
      return
    }
    void confirmRemove(
      t('pages.system.tenant.confirmDeleteSelected', { count: selectedRows.value.length }),
      selectedRows.value.map((row) => row.id),
      selectedRows.value.length === 1
        ? String(selectedRows.value[0].tenantName || selectedRows.value[0].id)
        : `DELETE ${selectedRows.value.length}`
    )
  }

  const closeOverlays = (): void => {
    openSeq++
    captchaVisible.value = false
    dialogVisible.value = false
    ElMessageBox.close()
  }

  onDeactivated(closeOverlays)
  onBeforeRouteLeave(() => {
    closeOverlays()
  })
  onBeforeUnmount(closeOverlays)
</script>

<style scoped>
  /* 1280px 下长英文表头按单词换行，保持操作列宽度。 */
  :global(.art-table.tenant-table .el-table .el-table__header th.el-table__cell .cell) {
    text-overflow: clip;
    line-height: 1.35;
    word-break: normal;
    overflow-wrap: anywhere;
    white-space: normal;
  }

  /* ArtTable 根节点是 Teleport，表格不带页面的 scoped 属性。 */
  :global(.tenant-table.el-table .el-table__cell .cell) {
    padding: 0 6px;
  }

  .tenant-op-actions {
    display: inline-flex;
    gap: 2px;
    align-items: center;
    white-space: nowrap;
  }

  .tenant-op-actions :deep(.el-button + .el-button) {
    margin-left: 0;
  }

  .tenant-op-actions :deep(.el-button.is-link) {
    padding-right: 4px;
    padding-left: 4px;
  }

  /* 到期时间完整显示，不截断 */
  :global(.tenant-table.el-table .el-table__body .tenant-expire-col .cell) {
    white-space: nowrap;
  }

  .tenant-page {
    min-width: 0;
    max-width: 100%;
    overflow-x: hidden;
  }

  .tenant-page :deep(.art-table-card) {
    min-width: 0;
    max-width: 100%;
  }

  .tenant-page :deep(.art-table-card > .el-card__body) {
    display: flex;
    flex-direction: column;
    min-width: 0;
  }

  .tenant-health {
    display: flex;
    flex-wrap: wrap;
    gap: 6px;
    align-items: center;
    margin-block: 4px 10px;
    font-size: 13px;
    color: var(--el-text-color-secondary);
  }

  .expiry-tag {
    max-width: 100%;
    height: auto;
    padding-block: 3px;
    line-height: 1.3;
    overflow-wrap: anywhere;
    white-space: normal;
  }
</style>
