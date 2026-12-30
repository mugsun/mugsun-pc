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
      <div class="tenant-toolbar">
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
      </div>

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

      <!-- 表格为自由增长内容：art-table-card 卡片体是 height:100%+overflow:hidden 裁剪，
           内部须自备滚动，否则矮视口下底部行被切断且不可达（同 track/user 修法） -->
      <div class="tenant-table-wrap">
        <ArtTable
          ref="tableRef"
          :loading="loading"
          :error-message="error?.message || ''"
          :has-active-filters="filtering"
          :data="tableData as any[]"
          :empty-text="emptyText"
          :show-table-header="false"
          height="100%"
          class="tenant-table"
          @retry="refreshData"
          @reset-filters="handleResetSearch"
          @selection-change="onSelectionChange"
        >
          <ElTableColumn
            type="selection"
            width="36"
            :fixed="narrow ? false : 'left'"
            :selectable="canSelect"
          />
          <ElTableColumn
            type="index"
            :label="$t('table.column.index')"
            width="46"
            :fixed="narrow ? false : 'left'"
          />
          <ElTableColumn
            prop="tenantCode"
            :label="$t('pages.system.tenant.tenantCode')"
            min-width="76"
            :fixed="narrow ? false : 'left'"
            class-name="font-mono-code"
            show-overflow-tooltip
          />
          <ElTableColumn
            prop="tenantName"
            :label="$t('pages.system.tenant.tenantName')"
            min-width="88"
            :fixed="narrow ? false : 'left'"
            show-overflow-tooltip
          />
          <ElTableColumn :label="$t('pages.system.tenant.package')" min-width="78">
            <template #default="{ row }">
              <ElTag v-if="row.packageId" type="success">{{ packageName(row.packageId) }}</ElTag>
              <ElTag v-else type="info">{{ $t('pages.system.tenant.noLimitFeature') }}</ElTag>
            </template>
          </ElTableColumn>
          <ElTableColumn
            :label="$t('pages.system.tenant.contactUser')"
            min-width="62"
            show-overflow-tooltip
          >
            <template #default="{ row }">{{ row.contactUser || '—' }}</template>
          </ElTableColumn>
          <ElTableColumn
            :label="$t('pages.system.tenant.contactPhone')"
            min-width="92"
            class-name="font-mono-code tabular-nums"
            show-overflow-tooltip
          >
            <template #default="{ row }">{{ row.contactPhone || '—' }}</template>
          </ElTableColumn>
          <ElTableColumn
            :label="$t('pages.system.tenant.accountLimit')"
            width="72"
            align="center"
            header-align="center"
            class-name="tabular-nums"
          >
            <template #default="{ row }">
              {{
                row.accountCount == null || row.accountCount < 0
                  ? $t('pages.system.tenant.unlimited')
                  : row.accountCount
              }}
            </template>
          </ElTableColumn>
          <ElTableColumn
            :label="$t('pages.system.tenant.status')"
            width="62"
            align="center"
            header-align="center"
          >
            <template #default="{ row }">
              <ElTag v-if="row.status === 0" type="danger">{{
                $t('pages.system.tenant.disabled')
              }}</ElTag>
              <ElTag v-else type="success">{{ $t('pages.system.tenant.normal') }}</ElTag>
            </template>
          </ElTableColumn>
          <ElTableColumn
            :label="$t('pages.system.tenant.expireTime')"
            min-width="90"
            class-name="tenant-expire-col tabular-nums"
          >
            <template #default="{ row }">
              {{
                row.expireTime
                  ? formatTableDate(row.expireTime)
                  : $t('pages.system.tenant.neverExpire')
              }}
            </template>
          </ElTableColumn>
          <ElTableColumn
            :label="$t('pages.system.tenant.actions')"
            width="216"
            :fixed="narrow ? false : 'right'"
          >
            <template #default="{ row }">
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
          </ElTableColumn>
        </ArtTable>
      </div>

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
  import { computed, ref, onMounted, onDeactivated, onBeforeUnmount } from 'vue'
  import { useWindowSize } from '@vueuse/core'
  import { useI18n } from 'vue-i18n'
  import { onBeforeRouteLeave } from 'vue-router'
  import ArtSearchBar from '@/components/core/forms/art-search-bar/index.vue'
  import ArtTable from '@/components/core/tables/art-table/index.vue'
  import ArtBulkActionBar from '@/components/core/tables/art-bulk-action-bar/index.vue'
  import { useTable } from '@/hooks/core/useTable'
  import {
    fetchTenantList,
    fetchCreateTenant,
    fetchUpdateTenant,
    fetchRemoveTenant,
    fetchTenantPackageList
  } from '@/api/system-manage'
  import TenantDialog from './modules/tenant-dialog.vue'
  import TenantCaptchaDialog from './modules/tenant-captcha-dialog.vue'
  import { formatTableDate } from '@/utils/date'
  import { ElMessageBox, ElMessage } from 'element-plus'
  import { confirmDangerAction } from '@/utils/ui/confirmDanger'
  import { showOneTimeCredentials } from '@/utils/security/oneTimePassword'

  defineOptions({ name: 'Tenant' })

  const { t } = useI18n()
  // 窄屏（≤768px，同验证码弹窗）操作列不固定，避免盖住前面的列
  const { width: winWidth } = useWindowSize()
  const narrow = computed(() => winWidth.value <= 768)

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
  const selectedRows = ref<any[]>([])
  const filtering = ref(false)
  const packages = ref<any[]>([])
  const dialogVisible = ref(false)
  const dialogSaving = ref(false)
  const current = ref<Record<string, any> | null>(null)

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

  const {
    data: tableData,
    loading,
    error,
    refreshData,
    fetchData,
    replaceSearchParams,
    resetSearchParams
  } = useTable({
    core: {
      apiFn: fetchTenantList,
      apiParams: { pageNum: 1, pageSize: 10 },
      excludeParams: ['pageNum', 'pageSize'],
      paginationKey: { current: 'pageNum', size: 'pageSize' }
    },
    syncUrl: true,
    hooks: {
      onUrlSync: syncSearchFormFromUrl,
      onSuccess: () => {
        selectedRows.value = []
      }
    }
  })

  const emptyText = computed(() =>
    filtering.value ? t('pages.system.tenant.emptySearch') : t('pages.system.tenant.empty')
  )

  const canSelect = (row: { tenantCode?: string }): boolean => row.tenantCode !== '000000'

  const onSelectionChange = (rows: any[]): void => {
    selectedRows.value = rows
  }

  const clearSelection = (): void => {
    selectedRows.value = []
    tableRef.value?.elTableRef?.clearSelection()
  }

  const packageName = (id: number | string): string =>
    packages.value.find((p) => String(p.id) === String(id))?.name ?? '—'

  const loadPackages = async (): Promise<void> => {
    packages.value = (await fetchTenantPackageList()) || []
  }

  onMounted(() => {
    loadPackages()
  })

  // ===== 查询栏联动 =====
  const handleSearch = async (params: Record<string, any>): Promise<void> => {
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

  const openDialog = async (row: Record<string, any> | null): Promise<void> => {
    await loadPackages()
    current.value = row
    dialogVisible.value = true
  }

  const openCreate = (): void => {
    void openDialog(null)
  }

  const openEdit = (row: any): void => {
    void openDialog({ ...row })
  }

  const captchaVisible = ref(false)
  const captchaRow = ref<Record<string, any> | null>(null)
  const openCaptcha = (row: any): void => {
    captchaRow.value = { ...row }
    captchaVisible.value = true
  }

  const handleSubmit = async (form: Record<string, any>): Promise<void> => {
    dialogSaving.value = true
    try {
      if (form.id) {
        await fetchUpdateTenant(form)
        ElMessage.success(t('pages.system.tenant.msgUpdated'))
        dialogVisible.value = false
        refreshData()
        return
      }
      const created = await fetchCreateTenant(form)
      const code = created?.tenantCode || ''
      const initialPassword = created?.initialPassword || ''
      // 先关新建弹窗再展示口令，避免遮罩叠层挡住运维复制
      dialogVisible.value = false
      dialogSaving.value = false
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
      dialogSaving.value = false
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

  const deleteRow = (row: any): void => {
    void confirmRemove(
      t('pages.system.tenant.confirmDelete', { name: row.tenantName }),
      [row.id],
      String(row.tenantName || row.tenantCode || row.id)
    )
  }

  const deleteSelected = (): void => {
    if (!selectedRows.value.length) {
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
  /* 表头不折行：列宽已按英文表头留足 min-width，窄屏横向滚动 */
  .tenant-table :deep(.el-table__header .cell) {
    white-space: nowrap;
  }

  /* 列多：表头与单元格左右内边距统一 8px；列宽按英文实测，1440 下不横滚 */
  .tenant-table :deep(.el-table__cell .cell) {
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
  .tenant-table :deep(.tenant-expire-col .cell) {
    white-space: nowrap;
  }

  /* 卡片体改为纵向 flex，表格滚动区占满剩余高度（滚动区见模板注释） */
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

  .tenant-toolbar {
    display: flex;
    flex-shrink: 0;
    flex-wrap: wrap;
    gap: 8px;
    margin-bottom: 12px;
  }

  .tenant-toolbar :deep(.el-button + .el-button) {
    margin-left: 0;
  }

  .tenant-table-wrap {
    flex: 1;
    min-width: 0;
    min-height: 0;
    overflow: auto;
  }
</style>
