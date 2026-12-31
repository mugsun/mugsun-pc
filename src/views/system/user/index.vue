<!-- 用户管理页面 -->
<template>
  <div class="user-page art-full-height">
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
            v-perm="'sys:user:add'"
            data-gate-action="create"
            type="primary"
            @click="showDialog('add')"
            v-ripple
          >
            <ArtSvgIcon icon="ri:add-line" class="btn-icon" />{{
              $t('pages.system.user.addUser')
            }}</ElButton
          >
          <ElButton
            v-perm="'sys:user:remove'"
            data-gate-action="delete"
            type="danger"
            :disabled="!selectedRows.length"
            plain
            @click="deleteSelected"
          >
            <ArtSvgIcon icon="ri:delete-bin-line" class="btn-icon" />{{
              $t('pages.system.user.deleteSelected')
            }}</ElButton
          >
          <ElButton
            v-perm="'sys:user:export'"
            data-gate-action="export"
            :loading="exporting"
            @click="handleExport"
            v-ripple
          >
            <ArtSvgIcon icon="ri:download-line" class="btn-icon" />{{
              $t('pages.system.user.export')
            }}</ElButton
          >
          <ElButton
            v-perm="'sys:user:import'"
            data-gate-action="import"
            @click="importVisible = true"
            v-ripple
          >
            <ArtSvgIcon icon="ri:upload-line" class="btn-icon" />{{
              $t('pages.system.user.import')
            }}</ElButton
          >
          <ElButton
            v-perm="'sys:user:edit'"
            data-gate-action="edit"
            @click="locks?.openLocks()"
            v-ripple
          >
            <ArtSvgIcon icon="ri:lock-line" class="btn-icon" />{{
              $t('pages.system.user.lockList')
            }}</ElButton
          >
        </template>
      </ArtTableHeader>

      <ArtBulkActionBar
        :selected-count="selectedRows.length"
        :executing="statusBusy"
        @clear="clearSelection"
      >
        <UserBatchActions
          :busy="statusBusy"
          @status="applyStatus(selectedRows, $event)"
          @grant="showUserRole(selectedRows, true)"
        />
        <ElButton
          v-perm="'sys:user:remove'"
          data-gate-action="delete"
          type="danger"
          size="small"
          @click="deleteSelected"
        >
          <ArtSvgIcon icon="ri:delete-bin-line" class="btn-icon" />{{
            $t('pages.system.user.deleteSelected')
          }}</ElButton
        >
      </ArtBulkActionBar>

      <div class="user-workspace">
        <UserDeptTree
          :nodes="deptTreeData"
          :users="data"
          :selected="searchForm.deptId"
          :loading="deptLoading"
          :failed="deptFailed"
          @retry="loadDepartments"
          @select="selectDepartment"
        />
        <div class="user-list">
          <ArtTable
            :show-table-header="false"
            ref="tableRef"
            :loading="loading"
            :error-message="error?.message || ''"
            :has-active-filters="filtering"
            :data="data as CrudRow[]"
            :columns="columns"
            :pagination="pagination"
            :empty-text="emptyText"
            @retry="refreshData"
            @reset-filters="handleResetSearch"
            @selection-change="onSelectionChange"
            @pagination:size-change="handleSizeChange"
            @pagination:current-change="handleCurrentChange"
          >
          </ArtTable>
        </div>
      </div>

      <UserDialog
        v-model:visible="dialogVisible"
        :type="dialogType"
        :user-data="currentUserData"
        :saving="dialogSaving"
        @submit="handleDialogSubmit"
      />

      <EffectivePermissionDrawer v-model="permissionUserId" />
      <UserRoleDialog
        v-model:visible="userRoleVisible"
        :user-data="roleUsers[0]"
        :batch-users="batchGrant ? roleUsers : undefined"
        @success="refreshData"
      />

      <UserImportDialog v-model:visible="importVisible" @success="refreshData" />

      <UserLocks ref="locks" />
    </ElCard>
  </div>
</template>

<script setup lang="ts">
  import { useI18n } from 'vue-i18n'
  import ArtSearchBar from '@/components/core/forms/art-search-bar/index.vue'
  import ArtBulkActionBar from '@/components/core/tables/art-bulk-action-bar/index.vue'
  import { confirmDangerAction } from '@/utils/ui/confirmDanger'
  import { useCrud, type CrudRow } from '@/hooks/core/useCrud'
  import {
    fetchUserPage,
    saveUser,
    removeUser,
    exportUser,
    resetUserPassword,
    setUserLeader
  } from '@/api/user'
  import type { UserVO } from '@/api/user/type'
  import EffectivePermissionDrawer from './modules/EffectivePermissionDrawer.vue'
  import UserDialog from './modules/user-dialog.vue'
  import UserRoleDialog from './modules/user-role-dialog.vue'
  import UserImportDialog from './modules/user-import-dialog.vue'
  import UserLocks from './modules/UserLocks.vue'
  import UserDeptTree from './modules/UserDeptTree.vue'
  import UserBatchActions from './modules/UserBatchActions.vue'
  import { useUserSearch } from './useUserSearch'
  import { useUserColumns } from './useUserColumns'
  import { useUserBatchActions } from './useUserBatchActions'
  import type { DeptId } from '../dept/deptTreeUtils'
  import type { UserRow } from './userOrgTreeUtils'
  import { ElMessageBox, ElMessage } from 'element-plus'
  import { showOneTimeCredentials } from '@/utils/security/oneTimePassword'
  import { hasPerm } from '@/utils/permission'
  import { useUserStore } from '@/store/modules/user'
  import { DialogType } from '@/types'

  defineOptions({ name: 'User' })

  const { t } = useI18n()
  const locks = ref<InstanceType<typeof UserLocks>>()
  const userStore = useUserStore()
  const selectedRows = ref<UserRow[]>([])
  const tableRef = ref<{ elTableRef?: { clearSelection: () => void } }>()
  const clearSelection = (): void => {
    selectedRows.value = []
    tableRef.value?.elTableRef?.clearSelection()
  }
  const selfId = computed(() => String(userStore.getUserInfo?.userId ?? ''))
  const {
    filtering,
    emptyText,
    searchForm,
    searchItems,
    syncSearchFormFromUrl,
    deptTreeData,
    deptLoading,
    deptFailed,
    loadDepartments
  } = useUserSearch()
  const { statusBusy, changeStatus, confirmDisable } = useUserBatchActions()

  const permissionUserId = ref<string | number | null>(null)
  const dialogType = ref<DialogType>('add')
  const dialogVisible = ref(false)
  const currentUserData = ref<UserVO>({})
  const dialogSaving = ref(false)
  const importVisible = ref(false)
  const userRoleVisible = ref(false)
  const batchGrant = ref(false)
  const roleUsers = ref<UserRow[]>([])
  const showUserRole = (rows: UserRow[], batch = false): void => {
    batchGrant.value = batch
    roleUsers.value = [...rows]
    userRoleVisible.value = true
  }

  const applyStatus = async (rows: UserRow[], status: 0 | 1) => {
    if (await changeStatus(rows, status)) {
      clearSelection()
      await refreshData()
    }
  }

  const resetPwd = (row: UserRow): void => {
    ElMessageBox.confirm(
      t('pages.system.user.resetPwdConfirm', { name: row.username }),
      t('pages.system.user.resetPassword'),
      {
        confirmButtonText: t('common.confirm'),
        cancelButtonText: t('common.cancel'),
        type: 'warning'
      }
    )
      .then(async () => {
        const issued = (await resetUserPassword([row.id])) || []
        const items = issued.flatMap((item) => {
          const account = item.username || String(row.username || '')
          return [
            { label: t('pages.system.user.account'), value: account },
            { label: t('pages.system.user.initialPassword'), value: item.initialPassword }
          ]
        })
        if (items.length && items.every((i) => i.value)) {
          await showOneTimeCredentials({
            title: t('pages.system.user.otpTitle'),
            tip: t('pages.system.user.otpTip'),
            items
          })
        } else {
          ElMessage.success(t('pages.system.user.resetPwdSuccess'))
        }
      })
      .catch(() => {})
  }

  const toggleLeader = (row: UserRow): void => {
    const isLeader = row.isLeader === 1
    ElMessageBox.confirm(
      t(isLeader ? 'pages.system.user.unsetLeaderConfirm' : 'pages.system.user.setLeaderConfirm', {
        name: row.realName || row.nickname || row.username
      }),
      t(isLeader ? 'pages.system.user.unsetLeader' : 'pages.system.user.setLeader'),
      {
        confirmButtonText: t('common.confirm'),
        cancelButtonText: t('common.cancel'),
        type: 'warning'
      }
    )
      .then(async () => {
        await setUserLeader(row.id)
        ElMessage.success(
          t(
            isLeader ? 'pages.system.user.unsetLeaderSuccess' : 'pages.system.user.setLeaderSuccess'
          )
        )
        refreshData()
      })
      .catch(() => {})
  }

  // 导出用户：按当前生效的查询条件导出（剔除分页参数；空值由后端忽略）
  const exporting = ref(false)
  const handleExport = async (): Promise<void> => {
    exporting.value = true
    try {
      const conditions = { ...searchParams }
      delete conditions.pageNum
      delete conditions.pageSize
      await exportUser(conditions)
    } finally {
      exporting.value = false
    }
  }

  const columnsFactory = useUserColumns(selfId, {
    permissions: () => ({
      view: hasPerm('sys:user:list'),
      grant: hasPerm('sys:user:grant'),
      reset: hasPerm('sys:user:reset'),
      lock: hasPerm('sys:user:edit'),
      manage: hasPerm('sys:user:edit'),
      logs: hasPerm('sys:login-log:list'),
      edit: hasPerm('sys:user:edit'),
      remove: hasPerm('sys:user:remove')
    }),
    showPermissions: (row) => {
      permissionUserId.value = row.id
    },
    showUserRole: (row) => showUserRole([row]),
    resetPwd,
    openLock: (row) => locks.value?.openLock(row),
    toggleLeader,
    toggleStatus: (row) => applyStatus([row], Number(row.status) === 1 ? 0 : 1),
    edit: (row) => showDialog('edit', row),
    remove: (row) => deleteUser(row)
  })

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
    refreshData,
    refreshRemove,
    fetchData,
    replaceSearchParams,
    resetSearchParams
  } = useCrud({
    urlSync: true,
    persistKey: 'system-user',
    shortcuts: true,
    listApi: fetchUserPage,
    columnsFactory
  })

  watch(
    () => [
      searchParams.username,
      searchParams.nickname,
      searchParams.phone,
      searchParams.status,
      searchParams.deptId
    ],
    () => syncSearchFormFromUrl(searchParams),
    { immediate: true }
  )

  // ===== 查询栏联动 =====
  const handleSearch = async (params: Record<string, unknown>): Promise<void> => {
    filtering.value = !!(
      params.username ||
      params.nickname ||
      params.phone ||
      (params.status !== undefined && params.status !== '') ||
      params.deptId
    )
    // 替换全部查询参数（防旧条件残留），回到第一页
    replaceSearchParams({ ...params, pageNum: 1, pageSize: pagination.size || 20 })
    await fetchData()
  }

  const handleResetSearch = async (): Promise<void> => {
    filtering.value = false
    searchForm.value = {
      username: '',
      nickname: '',
      phone: '',
      status: undefined,
      deptId: undefined
    }
    await resetSearchParams()
  }

  const selectDepartment = (deptId?: DeptId) => {
    searchForm.value.deptId = deptId
    return handleSearch(searchForm.value)
  }

  let editSeq = 0
  const showDialog = (type: DialogType, row?: UserRow): void => {
    editSeq++
    dialogSaving.value = false
    dialogType.value = type
    currentUserData.value = row ? { ...row } : {}
    dialogVisible.value = true
  }

  const onSelectionChange = (rows: UserRow[]): void => {
    selectedRows.value = rows || []
  }

  const deleteUser = (row: UserRow): void => {
    ElMessageBox.confirm(
      t('pages.system.user.deleteConfirm', { name: row.username }),
      t('pages.system.user.deleteUser'),
      {
        confirmButtonText: t('common.confirm'),
        cancelButtonText: t('common.cancel'),
        type: 'warning'
      }
    )
      .then(async () => {
        await removeUser([row.id])
        selectedRows.value = []
        refreshRemove()
      })
      .catch(() => {})
  }

  const deleteSelected = async (): Promise<void> => {
    if (!selectedRows.value.length) {
      ElMessage.warning(t('pages.system.user.deleteEmpty'))
      return
    }
    const targets = [...selectedRows.value]
    const expectedText =
      selectedRows.value.length === 1
        ? String(selectedRows.value[0].username || selectedRows.value[0].id)
        : `DELETE ${selectedRows.value.length}`
    const confirmed = await confirmDangerAction({
      title: t('pages.system.user.deleteUser'),
      description: t('pages.system.user.deleteBatchConfirm', { count: selectedRows.value.length }),
      expectedText,
      confirmButtonText: t('common.confirm'),
      cancelButtonText: t('common.cancel')
    })
    if (!confirmed) return
    try {
      await removeUser(targets.map((row) => row.id))
      selectedRows.value = []
      refreshRemove()
    } catch {
      /* request error toast handled by interceptor */
    }
  }

  const handleDialogSubmit = async (form: UserVO): Promise<void> => {
    if (!dialogVisible.value || dialogSaving.value) return
    const seq = editSeq
    dialogSaving.value = true
    try {
      const creating = form.id == null
      if (
        form.id != null &&
        Number(form.status) === 0 &&
        (Number(currentUserData.value.status) !== 0 || String(form.id) === selfId.value)
      ) {
        if (!(await confirmDisable([{ ...form, id: form.id }]))) return
        if (seq !== editSeq || !dialogVisible.value) return
      }
      // 新建可能返回一次性口令：关掉默认 toast，改弹窗展示，避免一闪而过
      const res = await saveUser(form, { showSuccessMessage: !creating })
      if (seq === editSeq) dialogVisible.value = false
      refreshData()
      if (creating && res?.initialPassword) {
        await showOneTimeCredentials({
          title: t('pages.system.user.otpTitle'),
          tip: t('pages.system.user.otpTip'),
          items: [
            {
              label: t('pages.system.user.account'),
              value: form.username || ''
            },
            {
              label: t('pages.system.user.initialPassword'),
              value: res.initialPassword
            }
          ]
        })
      } else if (creating) {
        ElMessage.success(t('pages.system.user.createWithPasswordSuccess'))
      }
    } catch {
      // 错误提示已由 HTTP 拦截器统一 toast，此处吸收避免冒泡为未捕获 [VueError]
    } finally {
      if (seq === editSeq) dialogSaving.value = false
    }
  }
</script>

<style lang="scss" scoped>
  .user-page :deep(.art-table-card > .el-card__body) {
    display: flex;
    flex-direction: column;
  }

  .user-workspace {
    display: grid;
    flex: 1;
    grid-template-columns: clamp(192px, 19%, 280px) minmax(0, 1fr);
    gap: 16px;
    min-height: 0;
  }

  .user-list {
    min-width: 0;
    min-height: 0;
  }

  @media (width <= 900px) {
    .user-workspace {
      grid-template-rows: auto minmax(0, 1fr);
      grid-template-columns: minmax(0, 1fr);
      gap: 8px;
    }
  }

  .user-page {
    :deep(.user-row-actions) {
      display: inline-flex;
      gap: 4px;
      align-items: center;

      .art-table-action,
      .el-button.is-link {
        margin-right: 0;
        margin-left: 0;
      }
    }
  }
</style>
