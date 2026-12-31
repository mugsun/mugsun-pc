<!-- 角色管理页面 -->
<template>
  <div class="role-page art-full-height">
    <!-- 查询栏：条件实时生效、重置回默认 -->
    <ArtSearchBar
      v-model="searchForm"
      :items="searchItems"
      :span="6"
      :button-left-limit="0"
      @search="handleSearch"
      @reset="handleResetSearch"
    />
    <ElCard class="art-table-card">
      <ArtTableHeader v-model:columns="columnChecks" :loading="loading" @refresh="refreshData">
        <template #left>
          <ElButton
            data-gate-action="create"
            type="primary"
            v-perm="'sys:role:save'"
            @click="showDialog('add')"
            v-ripple
            ><ArtSvgIcon icon="ri:add-line" class="btn-icon" />{{
              $t('pages.system.role.addRole')
            }}</ElButton
          >
          <ElButton
            data-gate-action="delete"
            v-perm="'sys:role:remove'"
            type="danger"
            :disabled="!selectedRows.length"
            plain
            @click="deleteSelected"
            ><ArtSvgIcon icon="ri:delete-bin-line" class="btn-icon" />{{
              $t('pages.system.role.deleteSelectedBtn')
            }}</ElButton
          >
        </template>
      </ArtTableHeader>

      <ArtBulkActionBar :selected-count="selectedRows.length" @clear="clearSelection">
        <ElButton
          data-gate-action="delete"
          v-perm="'sys:role:remove'"
          type="danger"
          size="small"
          @click="deleteSelected"
          ><ArtSvgIcon icon="ri:delete-bin-line" class="btn-icon" />{{
            $t('pages.system.role.deleteSelectedBtn')
          }}</ElButton
        >
      </ArtBulkActionBar>

      <ArtTable
        ref="tableRef"
        :loading="loading"
        :error-message="error?.message || ''"
        :has-active-filters="filtering"
        :data="data as CrudRow[]"
        :columns="columns"
        :pagination="paginationMobile"
        :empty-text="emptyText"
        @retry="refreshData"
        @reset-filters="handleResetSearch"
        @selection-change="onSelectionChange"
        @pagination:size-change="handleSizeChange"
        @pagination:current-change="handleCurrentChange"
      >
      </ArtTable>

      <RoleDialog
        v-model:visible="dialogVisible"
        :type="dialogType"
        :role-data="currentData"
        :saving="dialogSaving"
        @submit="handleDialogSubmit"
      />

      <RolePermissionDialog
        v-model:visible="permissionVisible"
        :role-data="currentPermRole"
        @success="refreshData"
      />
    </ElCard>
  </div>
</template>

<script setup lang="ts">
  import { h, ref, nextTick, computed, watch, onDeactivated, onBeforeUnmount } from 'vue'
  import { useI18n } from 'vue-i18n'
  import { useDeleteConfirmation } from '../shared/useDeleteConfirmation'
  import ArtButtonTable from '@/components/core/forms/art-button-table/index.vue'
  import ArtSearchBar from '@/components/core/forms/art-search-bar/index.vue'
  import ArtBulkActionBar from '@/components/core/tables/art-bulk-action-bar/index.vue'
  import { useCrud, type CrudRow } from '@/hooks/core/useCrud'
  import { fetchRolePage, saveRole, removeRole } from '@/api/role'
  import type { RoleRow, RoleDialogForm } from './modules/roleGrantDiff'
  import RoleDialog from './modules/role-dialog.vue'
  import RolePermissionDialog from './modules/role-permission-dialog.vue'
  import { ElButton, ElMessage } from 'element-plus'
  import { hasPerm } from '@/utils/permission'
  import { DialogType } from '@/types'

  defineOptions({ name: 'Role' })

  const { t } = useI18n()

  // ===== 查询栏 =====
  const tableRef = ref<{ elTableRef?: { clearSelection: () => void } }>()
  const searchForm = ref({
    roleName: '',
    roleCode: ''
  })
  const searchItems = computed(() => [
    {
      key: 'roleName',
      label: t('pages.system.role.fields.roleName'),
      type: 'input',
      props: { placeholder: t('pages.system.role.placeholder.roleName'), clearable: true }
    },
    {
      key: 'roleCode',
      label: t('pages.system.role.fields.roleCode'),
      type: 'input',
      props: { placeholder: t('pages.system.role.placeholder.roleCode'), clearable: true }
    }
  ])

  const scopeLabels = computed<Record<number, string>>(() => ({
    1: t('pages.system.role.scope.all'),
    2: t('pages.system.role.scope.dept'),
    3: t('pages.system.role.scope.deptAndChildren'),
    4: t('pages.system.role.scope.self'),
    5: t('pages.system.role.scope.custom')
  }))

  const filtering = ref(false)
  const selectedRows = ref<RoleRow[]>([])
  const emptyText = computed(() =>
    filtering.value ? t('pages.system.role.emptySearch') : t('pages.system.role.emptyList')
  )

  const dialogType = ref<DialogType>('add')
  const dialogVisible = ref(false)
  const currentData = ref<Partial<RoleRow>>({})
  const dialogSaving = ref(false)
  const permissionVisible = ref(false)
  const currentPermRole = ref<Partial<Pick<RoleRow, 'id' | 'roleName'>>>({})

  const showPermission = (row: RoleRow): void => {
    currentPermRole.value = row
    permissionVisible.value = true
  }

  const syncSearchFormFromUrl = (params: Record<string, unknown>): void => {
    const next = {
      roleName: typeof params.roleName === 'string' ? params.roleName : '',
      roleCode: typeof params.roleCode === 'string' ? params.roleCode : ''
    }
    searchForm.value = next
    filtering.value = !!(next.roleName || next.roleCode)
  }

  const clearSelection = (): void => {
    selectedRows.value = []
    tableRef.value?.elTableRef?.clearSelection()
  }

  const {
    columns,
    columnChecks,
    searchParams,
    data,
    loading,
    error,
    pagination,
    paginationMobile,
    handleSizeChange,
    handleCurrentChange,
    refreshData,
    refreshCreate,
    refreshUpdate,
    refreshRemove,
    fetchData,
    replaceSearchParams,
    resetSearchParams
  } = useCrud({
    urlSync: true,
    persistKey: 'sys-role',
    shortcuts: true,
    listApi: fetchRolePage,
    columnsFactory: () => [
      { type: 'selection', width: 48, fixed: 'left' },
      { type: 'index', width: 64, fixed: 'left', label: t('table.column.index') },
      {
        prop: 'roleName',
        label: t('pages.system.role.fields.roleName'),
        minWidth: 160,
        fixed: 'left',
        showOverflowTooltip: true
      },
      {
        prop: 'roleCode',
        label: t('pages.system.role.fields.roleCode'),
        minWidth: 148,
        className: 'font-mono-code',
        showOverflowTooltip: true
      },
      {
        prop: 'dataScope',
        label: t('pages.system.role.fields.dataScope'),
        minWidth: 150,
        showOverflowTooltip: true,
        formatter: (row: CrudRow) => scopeLabels.value[Number(row.dataScope)] ?? '-'
      },
      { prop: 'sort', label: t('pages.system.role.fields.sort'), width: 96, align: 'right' },
      {
        prop: 'operation',
        label: t('pages.system.role.fields.operation'),
        width: 240,
        fixed: 'right',
        // 操作列由 h() 渲染（指令够不到），用 hasPerm() 函数按真实权限码门控
        formatter: (row: CrudRow) =>
          h('div', [
            hasPerm('sys:role:save')
              ? h(ArtButtonTable, {
                  type: 'edit',
                  ariaLabel: `${t('common.edit')} ${row.roleName || ''}`.trim(),
                  onClick: () => showDialog('edit', row as RoleRow)
                })
              : null,
            hasPerm('sys:role:remove')
              ? h(ArtButtonTable, {
                  type: 'delete',
                  ariaLabel: `${t('common.delete')} ${row.roleName || ''}`.trim(),
                  onClick: () => deleteRow(row as RoleRow)
                })
              : null,
            hasPerm('sys:role:grant')
              ? h(ArtButtonTable, {
                  gateAction: 'edit',
                  icon: 'ri:shield-keyhole-line',
                  text: t('pages.system.role.grant'),
                  ariaLabel: `${t('pages.system.role.grant')} ${row.roleName || ''}`.trim(),
                  onClick: () => showPermission(row as RoleRow)
                })
              : null
          ])
      }
    ]
  })

  watch(
    () => [searchParams.roleName, searchParams.roleCode],
    () => syncSearchFormFromUrl(searchParams),
    { immediate: true }
  )

  // ===== 查询栏联动 =====
  const handleSearch = async (params: Record<string, unknown>): Promise<void> => {
    filtering.value = !!(params.roleName || params.roleCode)
    replaceSearchParams({ ...params, pageNum: 1, pageSize: pagination.size || 20 })
    await fetchData()
  }

  const handleResetSearch = async (): Promise<void> => {
    filtering.value = false
    searchForm.value = {
      roleName: '',
      roleCode: ''
    }
    await resetSearchParams()
  }

  const onSelectionChange = (rows: RoleRow[]): void => {
    selectedRows.value = rows || []
  }

  let editSeq = 0
  const closeEdit = () => {
    editSeq++
    dialogSaving.value = false
    dialogVisible.value = false
  }
  watch(
    dialogVisible,
    (visible) => {
      if (!visible) {
        editSeq++
        dialogSaving.value = false
      }
    },
    { flush: 'sync' }
  )
  onDeactivated(closeEdit)
  onBeforeUnmount(closeEdit)

  const showDialog = (type: DialogType, row?: RoleRow): void => {
    const seq = ++editSeq
    dialogSaving.value = false
    dialogType.value = type
    currentData.value = row ? { ...row } : {}
    nextTick(() => {
      if (seq === editSeq) dialogVisible.value = true
    })
  }

  const confirmRemoval = useDeleteConfirmation('pages.system.role.deleteRole')
  const afterRemove = () => {
    ElMessage.success(t('pages.system.role.deleteSuccess'))
    clearSelection()
    return refreshRemove()
  }

  const deleteRow = ({ id, roleName }: RoleRow): void => {
    if (id == null) return
    void confirmRemoval(
      t('pages.system.role.deleteConfirm', { name: roleName }),
      () => removeRole([id]),
      afterRemove
    )
  }

  const deleteSelected = (): void => {
    const ids = selectedRows.value.map((row) => row.id)
    if (!ids.length) {
      ElMessage.warning(t('pages.system.role.deleteEmpty'))
      return
    }
    void confirmRemoval(
      t('pages.system.role.deleteBatchConfirm', { count: ids.length }),
      () => removeRole(ids),
      afterRemove
    )
  }

  const handleDialogSubmit = async (form: RoleDialogForm): Promise<void> => {
    if (!dialogVisible.value || dialogSaving.value || form.id !== currentData.value.id) return
    const seq = editSeq
    dialogSaving.value = true
    try {
      await saveRole({ ...form, deptIds: [...form.deptIds] })
      if (seq !== editSeq) return
      dialogVisible.value = false
      ElMessage.success(t('pages.system.role.saveSuccess'))
      await (dialogType.value === 'add' ? refreshCreate() : refreshUpdate())
    } catch {
      // 业务冲突或服务异常已由 HTTP 拦截器统一提示，保持弹窗开启不丢稿
    } finally {
      if (seq === editSeq) dialogSaving.value = false
    }
  }
</script>
