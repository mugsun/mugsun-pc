<!-- 租户独立数据源配置（对接 /system/tenant-datasource）：配置后该租户业务数据落独立库 -->
<template>
  <div class="tds-page art-full-height">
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
            data-gate-action="create"
            v-perm="'sys:tenant-datasource:save'"
            type="primary"
            @click="showCreate"
            ><ArtSvgIcon icon="ri:add-line" class="btn-icon" />{{
              $t('pages.system.tenantDatasource.create')
            }}</ElButton
          >
          <ElButton
            data-gate-action="delete"
            v-perm="'sys:tenant-datasource:remove'"
            type="danger"
            :disabled="!selectedRows.length"
            plain
            @click="removeSelected"
            ><ArtSvgIcon icon="ri:delete-bin-line" class="btn-icon" />{{
              $t('pages.system.tenantDatasource.deleteSelected')
            }}</ElButton
          >
        </template>
      </ArtTableHeader>

      <ElAlert
        class="tds-info-banner"
        type="info"
        show-icon
        :closable="false"
        :title="$t('pages.system.tenantDatasource.alertTip')"
      />

      <ArtTable
        class="tds-table"
        @selection-change="onSelectionChange"
        :data="tableData as CrudRow[]"
        :loading="loading"
        :columns="columns"
        :pagination="paginationMobile"
        :empty-text="emptyText"
        :error-message="error?.message"
        :has-active-filters="filtering"
        @retry="refreshData"
        @reset-filters="handleResetSearch"
        @pagination:size-change="handleSizeChange"
        @pagination:current-change="handleCurrentChange"
      >
        <template #dsUrl="{ row }">
          <div class="tds-url-cell">
            <ElTag
              v-if="detectDbDialect(row.dsUrl)"
              :type="detectDbDialect(row.dsUrl)!.type"
              size="small"
              class="tds-dialect-tag"
            >
              {{ detectDbDialect(row.dsUrl)!.label }}
            </ElTag>
            <span class="font-mono-code tds-url-text">{{ row.dsUrl }}</span>
          </div>
        </template>
        <template #isolationType="{ row }">
          <!-- schema 策略展示「Schema + schema 名」，列宽按内容预留，避免溢出被裁 -->
          <ElTag :type="row.isolationType === 2 ? 'warning' : 'primary'">
            {{
              row.isolationType === 2
                ? $t('pages.system.tenantDatasource.schemaTag', { name: row.schemaName || '' })
                : $t('pages.system.tenantDatasource.isolatedDb')
            }}
          </ElTag>
        </template>
        <template #status="{ row }">
          <ElTag :type="row.status === 1 ? 'success' : 'info'">
            {{
              row.status === 1
                ? $t('pages.system.tenantDatasource.enabled')
                : $t('pages.system.tenantDatasource.disabled')
            }}
          </ElTag>
        </template>
        <template #operation="{ row }">
          <div class="tds-op-actions">
            <ElButton
              data-gate-action="query"
              v-perm="'sys:tenant-datasource:save'"
              link
              type="primary"
              @click="testRow(row)"
              ><ArtSvgIcon icon="ri:flashlight-line" class="btn-icon" />{{
                $t('pages.system.tenantDatasource.testConnection')
              }}</ElButton
            >
            <ElButton
              data-gate-action="edit"
              v-perm="'sys:tenant-datasource:save'"
              link
              type="primary"
              @click="showEdit(row)"
              ><ArtSvgIcon icon="ri:edit-line" class="btn-icon" />{{
                $t('pages.system.tenantDatasource.edit')
              }}</ElButton
            >
            <ElButton
              data-gate-action="delete"
              v-perm="'sys:tenant-datasource:remove'"
              link
              type="danger"
              @click="remove(row)"
              ><ArtSvgIcon icon="ri:delete-bin-line" class="btn-icon" />{{
                $t('pages.system.tenantDatasource.delete')
              }}</ElButton
            >
          </div>
        </template>
        <template v-if="!filtering && !error" #empty-actions
          ><ElButton
            data-gate-action="create"
            v-perm="'sys:tenant-datasource:save'"
            type="primary"
            size="small"
            @click="showCreate"
            ><ArtSvgIcon icon="ri:add-line" class="btn-icon" />{{
              $t('pages.system.tenantDatasource.create')
            }}</ElButton
          >
        </template>
      </ArtTable>
    </ElCard>

    <ElDialog
      v-model="dialogVisible"
      :before-close="beforeClose"
      :title="
        editing
          ? $t('pages.system.tenantDatasource.editTitle')
          : $t('pages.system.tenantDatasource.create')
      "
      width="min(680px, 94vw)"
      align-center
      destroy-on-close
      class="tds-dialog"
      :close-on-click-modal="false"
    >
      <ElForm
        :disabled="dialogSaving"
        ref="formRef"
        :model="form"
        :rules="rules"
        :label-width="formLabelWidth"
        class="tds-dialog-form"
        autocomplete="off"
      >
        <ElRow :gutter="16">
          <ElCol :xs="24" :sm="12">
            <ElFormItem :label="$t('pages.system.tenantDatasource.tenantCode')" prop="tenantCode">
              <ElSelect
                v-model="form.tenantCode"
                filterable
                allow-create
                default-first-option
                :placeholder="$t('pages.system.tenantDatasource.tenantCodePlaceholder')"
                :disabled="editing"
                style="width: 100%"
              >
                <ElOption
                  v-for="item in tenantOptions"
                  :key="item.tenantCode"
                  :label="`${item.tenantCode} · ${item.tenantName}`"
                  :value="item.tenantCode"
                />
              </ElSelect>
            </ElFormItem>
          </ElCol>
          <ElCol :xs="24" :sm="12">
            <ElFormItem :label="$t('pages.system.tenantDatasource.isolation')" prop="isolationType">
              <ElSelect v-model="form.isolationType" style="width: 100%">
                <ElOption :label="$t('pages.system.tenantDatasource.isolationDb')" :value="1" />
                <ElOption :label="$t('pages.system.tenantDatasource.isolationSchema')" :value="2" />
              </ElSelect>
            </ElFormItem>
          </ElCol>
          <ElCol v-if="form.isolationType === 2" :span="24">
            <ElFormItem :label="$t('pages.system.tenantDatasource.schemaName')" prop="schemaName">
              <ElInput
                v-model="form.schemaName"
                :placeholder="$t('pages.system.tenantDatasource.schemaNamePlaceholder')"
              />
            </ElFormItem>
          </ElCol>
          <ElCol :span="24">
            <ElFormItem :label="$t('pages.system.tenantDatasource.dsUrl')" prop="dsUrl">
              <ElInput v-model="form.dsUrl" placeholder="jdbc:postgresql://host:5432/db" />
            </ElFormItem>
          </ElCol>
          <ElCol :xs="24" :sm="12">
            <ElFormItem :label="$t('pages.system.tenantDatasource.username')" prop="dsUsername">
              <ElInput
                v-model="form.dsUsername"
                :placeholder="$t('pages.system.tenantDatasource.usernamePlaceholder')"
              />
            </ElFormItem>
          </ElCol>
          <ElCol :xs="24" :sm="12">
            <ElFormItem :label="$t('pages.system.tenantDatasource.password')" prop="dsPassword">
              <ElInput
                v-model="form.dsPassword"
                type="password"
                autocomplete="new-password"
                show-password
                :placeholder="
                  editing
                    ? $t('pages.system.tenantDatasource.passwordEditPlaceholder')
                    : $t('pages.system.tenantDatasource.passwordPlaceholder')
                "
              />
            </ElFormItem>
          </ElCol>
          <ElCol :xs="24" :sm="12">
            <ElFormItem :label="$t('pages.system.tenantDatasource.status')">
              <ElSwitch v-model="form.status" :active-value="1" :inactive-value="0" />
            </ElFormItem>
          </ElCol>
          <ElCol :span="24">
            <ElFormItem :label="$t('pages.system.tenantDatasource.remark')">
              <ElInput
                v-model="form.remark"
                type="textarea"
                :rows="2"
                :placeholder="$t('pages.system.tenantDatasource.remarkPlaceholder')"
              />
            </ElFormItem>
          </ElCol>
        </ElRow>
      </ElForm>
      <template #footer>
        <ElButton data-gate-ignore="shell" @click="handleCancel">{{
          $t('common.cancel')
        }}</ElButton>
        <ElButton data-gate-action="query" :loading="testing" @click="testForm"
          ><ArtSvgIcon icon="ri:flashlight-line" class="btn-icon" />{{
            $t('pages.system.tenantDatasource.testConnection')
          }}</ElButton
        >
        <ElButton data-gate-action="edit" type="primary" :loading="dialogSaving" @click="submit">{{
          $t('pages.system.tenantDatasource.save')
        }}</ElButton>
      </template>
    </ElDialog>
  </div>
</template>

<script setup lang="ts">
  import { useCrud, type CrudRow } from '@/hooks/core/useCrud'
  import type { ColumnOption } from '@/types/component'
  import { useFormDirtyGuard } from '@/hooks/core/useFormDirtyGuard'
  import { useDialogSession } from '@/views/system/role/modules/useDialogSession'
  import { computed, ref, reactive, onMounted, onDeactivated, onBeforeUnmount, watch } from 'vue'
  import { useI18n } from 'vue-i18n'
  import { onBeforeRouteLeave } from 'vue-router'
  import type { FormInstance, FormRules } from 'element-plus'
  import { ElMessage, ElMessageBox } from 'element-plus'
  import ArtSearchBar from '@/components/core/forms/art-search-bar/index.vue'
  import {
    fetchTenantDatasourcePage,
    fetchSubmitTenantDatasource,
    fetchTestTenantDatasource,
    fetchRemoveTenantDatasource
  } from '@/api/datasource'
  import { fetchTenantList } from '@/api/system-manage'
  import { targetSummary, type TenantTarget } from '../tenant/modules/tenantHealthUtils'
  import type { DatasourceRow } from '../tenant/modules/tenantTypes'
  import { confirmDangerAction } from '@/utils/ui/confirmDanger'

  defineOptions({ name: 'TenantDatasource' })

  const { t, locale } = useI18n()
  const formLabelWidth = computed(() => (locale.value === 'en' ? '132px' : '108px'))

  const searchForm = ref({ tenantCode: '' })
  type SelectedRow = TenantTarget & { id: string | number; tenantCode: string }
  type TenantOption = { tenantCode: string; tenantName?: string }
  type DatasourcePayload = Parameters<typeof fetchSubmitTenantDatasource>[0]
  type DatasourceForm = {
    id: DatasourceRow['id'] | null
    tenantCode: string
    isolationType: number
    schemaName: string
    dsUrl: string
    dsUsername: string
    dsPassword: string
    status: number
    remark: string
  }
  const selectedRows = ref<SelectedRow[]>([])
  const searchItems = computed(() => [
    {
      key: 'tenantCode',
      label: t('pages.system.tenantDatasource.tenantCode'),
      type: 'input',
      props: {
        placeholder: t('pages.system.tenantDatasource.tenantCodePlaceholder'),
        clearable: true
      }
    }
  ])
  type DialectTag = {
    label: string
    type: 'primary' | 'success' | 'warning' | 'danger' | 'info'
  }

  const detectDbDialect = (jdbcUrl?: string): DialectTag | null => {
    const raw = (jdbcUrl || '').trim().toLowerCase()
    if (!raw.startsWith('jdbc:')) return null
    if (raw.startsWith('jdbc:postgresql:')) return { label: 'PostgreSQL', type: 'primary' }
    if (raw.startsWith('jdbc:opengauss:')) return { label: 'openGauss', type: 'primary' }
    if (raw.startsWith('jdbc:kingbase')) return { label: 'KingbaseES', type: 'primary' }
    if (raw.startsWith('jdbc:mysql:') || raw.startsWith('jdbc:mariadb:'))
      return { label: 'MySQL', type: 'success' }
    if (raw.startsWith('jdbc:dm:')) return { label: 'DM8', type: 'warning' }
    if (raw.startsWith('jdbc:oracle:')) return { label: 'Oracle', type: 'danger' }
    if (raw.startsWith('jdbc:sqlserver:')) return { label: 'SQL Server', type: 'warning' }
    if (raw.startsWith('jdbc:h2:') || raw.startsWith('jdbc:sqlite:'))
      return { label: 'H2 / SQLite', type: 'info' }
    const match = /^jdbc:([a-z0-9_-]+):/.exec(raw)
    return match ? { label: match[1].toUpperCase(), type: 'info' } : null
  }

  const emptyText = computed(() =>
    filtering.value
      ? t('pages.system.tenantDatasource.emptySearch')
      : t('pages.system.tenantDatasource.empty')
  )

  const tenantOptions = ref<TenantOption[]>([])
  const dialogVisible = ref(false)
  const dialogSaving = ref(false)
  const testing = ref(false)
  const formRef = ref<FormInstance>()

  const form = reactive<DatasourceForm>({
    id: null,
    tenantCode: '',
    isolationType: 1,
    schemaName: '',
    dsUrl: '',
    dsUsername: '',
    dsPassword: '',
    status: 1,
    remark: ''
  })

  const editing = computed(() => form.id != null)
  const dirtyGuard = useFormDirtyGuard(() => form, {
    enabled: dialogVisible
  })
  const { markClean, beforeClose, beginOpen, captureOpen } = useDialogSession(
    dialogVisible,
    dirtyGuard,
    formRef
  )
  const handleCancel = () =>
    beforeClose(() => {
      dialogVisible.value = false
    })

  const rules = computed<FormRules>(() => ({
    tenantCode: [
      {
        required: true,
        whitespace: true,
        message: t('pages.system.tenantDatasource.tenantCodeRequired'),
        trigger: 'change'
      },
      {
        pattern: /^[0-9A-Za-z]{1,12}$/,
        message: t('pages.system.tenantDatasource.tenantCodeInvalid'),
        trigger: ['blur', 'change']
      }
    ],
    schemaName:
      form.isolationType === 2
        ? [
            {
              required: true,
              whitespace: true,
              message: t('pages.system.tenantDatasource.schemaNameRequired'),
              trigger: 'blur'
            },
            {
              pattern: /^[A-Za-z_][A-Za-z0-9_]{0,63}$/,
              message: t('pages.system.tenantDatasource.schemaNameInvalid'),
              trigger: 'blur'
            }
          ]
        : [],
    dsUrl: [
      {
        required: true,
        whitespace: true,
        message: t('pages.system.tenantDatasource.dsUrlRequired'),
        trigger: 'blur'
      },
      {
        pattern: /^jdbc:/i,
        message: t('pages.system.tenantDatasource.dsUrlInvalid'),
        trigger: 'blur'
      }
    ],
    dsUsername: [
      {
        required: true,
        whitespace: true,
        message: t('pages.system.tenantDatasource.usernameRequired'),
        trigger: 'blur'
      }
    ],
    dsPassword: editing.value
      ? []
      : [
          {
            required: true,
            whitespace: true,
            message: t('pages.system.tenantDatasource.passwordRequired'),
            trigger: 'blur'
          }
        ]
  }))

  const loadTenants = async (): Promise<void> => {
    try {
      const list = (await fetchTenantList({})) || []
      tenantOptions.value = list
        .filter((x) => !!x.tenantCode && x.tenantCode !== '000000')
        .map((x) => ({ tenantCode: x.tenantCode!, tenantName: x.tenantName }))
    } catch {
      tenantOptions.value = []
    }
  }

  onMounted(loadTenants)

  const onSelectionChange = (rows: SelectedRow[]): void => {
    selectedRows.value = rows
  }

  const columnsFactory = (): ColumnOption[] => [
    { type: 'selection', width: 40, fixed: 'left' },
    { type: 'index', label: t('table.column.index'), width: 64, fixed: 'left' },
    {
      prop: 'tenantCode',
      label: t('pages.system.tenantDatasource.tenantCode'),
      width: 84,
      className: 'font-mono-code',
      fixed: 'left'
    },
    {
      prop: 'dsUrl',
      label: t('pages.system.tenantDatasource.dsUrl'),
      minWidth: 180,
      showOverflowTooltip: true,
      useSlot: true
    },
    {
      prop: 'dsUsername',
      label: t('pages.system.tenantDatasource.username'),
      minWidth: 84,
      className: 'font-mono-code',
      showOverflowTooltip: true
    },
    {
      prop: 'isolationType',
      label: t('pages.system.tenantDatasource.isolation'),
      width: 112,
      useSlot: true
    },
    { prop: 'status', label: t('pages.system.tenantDatasource.status'), width: 72, useSlot: true },
    {
      prop: 'remark',
      label: t('pages.system.tenantDatasource.remark'),
      minWidth: 84,
      showOverflowTooltip: true
    },
    {
      prop: 'operation',
      label: t('pages.system.tenantDatasource.actions'),
      width: 204,
      fixed: 'right',
      useSlot: true
    }
  ]

  const {
    data: tableData,
    loading: listLoading,
    error,
    columns,
    columnChecks,
    paginationMobile,
    handleSizeChange,
    handleCurrentChange,
    searchParams,
    replaceSearchParams,
    resetSearchParams,
    fetchData,
    refreshData,
    refreshCreate,
    refreshUpdate,
    refreshRemove
  } = useCrud({
    listApi: fetchTenantDatasourcePage,
    apiParams: { pageNum: 1, pageSize: 20 },
    urlSync: true,
    persistKey: 'sys-tenant-datasource',
    shortcuts: true,
    columnsFactory
  })

  // 首次挂载前也显示骨架，防止空态一闪而过。
  const loading = ref(true)
  watch(
    listLoading,
    (pending) => {
      loading.value = pending
    },
    { flush: 'sync' }
  )

  const filtering = computed(() => !!searchParams.tenantCode)
  watch(
    () => searchParams.tenantCode,
    (code) => {
      searchForm.value.tenantCode = typeof code === 'string' ? code : ''
    },
    { immediate: true }
  )

  const handleSearch = () => {
    replaceSearchParams({ tenantCode: searchForm.value.tenantCode || undefined })
    return fetchData()
  }

  const handleResetSearch = () => {
    searchForm.value.tenantCode = ''
    return resetSearchParams()
  }

  const showCreate = (): void => {
    Object.assign(form, {
      id: null,
      tenantCode: '',
      isolationType: 1,
      schemaName: '',
      dsUrl: '',
      dsUsername: '',
      dsPassword: '',
      status: 1,
      remark: ''
    })
    markClean()
    dialogVisible.value = true
    dialogSaving.value = false
    testing.value = false
    beginOpen()
  }

  const showEdit = (row: DatasourceRow): void => {
    Object.assign(form, {
      id: row.id,
      tenantCode: row.tenantCode,
      isolationType: row.isolationType ?? 1,
      schemaName: row.schemaName ?? '',
      dsUrl: row.dsUrl,
      dsUsername: row.dsUsername,
      dsPassword: '',
      status: row.status,
      remark: row.remark
    })
    markClean()
    dialogVisible.value = true
    dialogSaving.value = false
    testing.value = false
    beginOpen()
  }

  const buildPayload = (): DatasourcePayload => {
    // 编辑时密码留空 = 不改密码：不带这个字段提交，后端按“不传即保留原密码”处理（不把库密码写空）
    const payload: DatasourcePayload = {
      ...(form.id == null ? {} : { id: form.id }),
      tenantCode: form.tenantCode,
      isolationType: form.isolationType,
      schemaName: form.schemaName,
      dsUrl: form.dsUrl,
      dsUsername: form.dsUsername,
      status: form.status,
      remark: form.remark
    }
    if (form.id == null || (form.dsPassword && form.dsPassword !== '******')) {
      payload.dsPassword = form.dsPassword
    }
    return payload
  }

  const testForm = async (): Promise<void> => {
    if (!formRef.value || testing.value) return
    const current = captureOpen()
    const valid = await formRef.value.validate().catch(() => false)
    if (!valid || !current() || testing.value) return
    testing.value = true
    try {
      await fetchTestTenantDatasource(buildPayload())
    } catch {
      /* 失败提示由请求层展示 */
    } finally {
      if (current()) testing.value = false
    }
  }

  const testRow = async (row: DatasourceRow): Promise<void> => {
    try {
      await fetchTestTenantDatasource({ id: row.id })
    } catch {
      /* 失败提示由请求层展示 */
    }
  }

  const describeTarget = (target: TenantTarget, action: string) => {
    const tenant = tenantOptions.value.find((item) => item.tenantCode === target.tenantCode)
    const mode = target.isolationType === 2 ? 'schema' : 'database'
    const status = target.status === 1 ? 'enable' : 'disable'
    const detail = [
      action,
      target.isolationType == null ? '' : t('c5RbacTenant.source.' + mode),
      target.status == null ? '' : t('c5RbacTenant.source.' + status)
    ].filter(Boolean)
    return targetSummary(
      { ...target, tenantName: tenant?.tenantName || target.tenantName },
      detail.join(' · ')
    )
  }

  const submit = async (): Promise<void> => {
    if (!formRef.value || dialogSaving.value) return
    const current = captureOpen()
    dialogSaving.value = true
    try {
      const valid = await formRef.value.validate().catch(() => false)
      if (!valid || !current()) return
      const payload = buildPayload()
      const isEdit = payload.id != null
      const action = t(isEdit ? 'c5RbacTenant.source.change' : 'c5RbacTenant.source.assign')
      const previous = isEdit ? tableData.value.find((item) => item.id === payload.id) : undefined
      const summary = describeTarget(payload, action)
      const before = previous ? describeTarget(previous, '') : ''
      try {
        await ElMessageBox.confirm(
          before ? before + ' → ' + summary : summary,
          t('c5RbacTenant.review'),
          {
            type: 'warning',
            confirmButtonText: t('common.confirm'),
            cancelButtonText: t('common.cancel')
          }
        )
      } catch {
        return
      }
      if (!current() || (payload.id ?? null) !== form.id || payload.tenantCode !== form.tenantCode)
        return
      await fetchSubmitTenantDatasource(payload)
      if (!current()) return
      ElMessage.success(t('pages.system.tenantDatasource.msgSaved'))
      dialogVisible.value = false
      await (isEdit ? refreshUpdate() : refreshCreate())
    } catch {
      /* 失败提示由请求层展示，弹窗保持打开方便修正，避免未捕获 [VueError] HttpError */
    } finally {
      if (current()) dialogSaving.value = false
    }
  }

  let removalSeq = 0
  const confirmRemove = async (
    message: string,
    rows: SelectedRow[],
    expectedText: string
  ): Promise<void> => {
    const seq = ++removalSeq
    const ids = rows.map((row) => row.id)
    const targets = rows.map((row) => describeTarget(row, t('c5RbacTenant.source.remove')))
    try {
      await ElMessageBox.confirm(
        [message, ...targets].join(' · '),
        t('pages.system.tenantDatasource.deleteTitle'),
        {
          type: 'warning',
          confirmButtonText: t('common.confirm'),
          cancelButtonText: t('common.cancel')
        }
      )
    } catch {
      return
    }
    if (seq !== removalSeq) return
    const confirmed = await confirmDangerAction({
      title: t('pages.system.tenantDatasource.deleteTitle'),
      description: message,
      expectedText
    })
    if (!confirmed || seq !== removalSeq) return
    try {
      await fetchRemoveTenantDatasource(ids)
      if (seq !== removalSeq) return
      ElMessage.success(t('pages.system.tenantDatasource.msgDeleted'))
      await refreshRemove()
    } catch {
      /* request error toast */
    }
  }

  const remove = (row: DatasourceRow): void => {
    void confirmRemove(
      t('pages.system.tenantDatasource.confirmDelete', { code: row.tenantCode }),
      [row],
      String(row.tenantCode || row.id)
    )
  }

  const removeSelected = (): void => {
    if (!selectedRows.value.length) {
      ElMessage.warning(t('pages.system.tenantDatasource.selectFirst'))
      return
    }
    const expected =
      selectedRows.value.length === 1
        ? String(selectedRows.value[0].tenantCode || selectedRows.value[0].id)
        : 'DELETE'
    void confirmRemove(
      t('pages.system.tenantDatasource.confirmDeleteSelected', {
        count: selectedRows.value.length
      }),
      [...selectedRows.value],
      expected
    )
  }

  const closeOverlays = (): void => {
    removalSeq++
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
  .tds-page :deep(.art-table-card > .el-card__body) {
    display: flex;
    flex-direction: column;
  }

  .tds-info-banner {
    flex-shrink: 0;
    margin-bottom: 12px;
  }

  :global(.art-table.tds-table .el-table .el-table__header th.el-table__cell .cell) {
    text-overflow: clip;
    line-height: 1.35;
    word-break: normal;
    overflow-wrap: anywhere;
    white-space: normal;
  }

  :global(.tds-table.el-table .el-table__cell .cell) {
    padding: 0 8px;
  }

  .tds-op-actions {
    display: inline-flex;
    gap: 4px;
    align-items: center;
    white-space: nowrap;
  }

  .tds-op-actions :deep(.el-button + .el-button) {
    margin-left: 0;
  }

  .tds-url-cell {
    display: inline-flex;
    gap: 8px;
    align-items: center;
    min-width: 0;
    max-width: 100%;
  }

  .tds-dialect-tag {
    flex-shrink: 0;
  }

  .tds-url-text {
    min-width: 0;
    overflow: hidden;
    text-overflow: ellipsis;
    white-space: nowrap;
  }

  .tds-dialog-form :deep(.el-form-item) {
    margin-bottom: 20px;
  }
</style>

<!-- 弹窗内容 teleport 到 body：选 schema 策略后表单项增多超高时需非 scoped 类限定内部滚动（同 notice-dialog 范式），防矮视口下保存按钮挤出视口 -->
<style>
  .tds-dialog .el-dialog__body {
    max-height: 72vh;
    overflow-y: auto;
  }
</style>
