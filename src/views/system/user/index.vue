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
      <ArtTableHeader
        v-model:columns="columnChecks"
        table-key="system-user"
        :loading="loading"
        @refresh="refreshData"
        @reset-columns="handleResetColumns"
      >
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
          <ElButton data-gate-action="query" @click="handleResetColumns" v-ripple>
            <ArtSvgIcon icon="ri:refresh-line" class="btn-icon" />{{
              $t('pages.system.user.resetColumns')
            }}</ElButton
          >
          <ElButton v-perm="'sys:user:edit'" data-gate-action="edit" @click="openLocks" v-ripple>
            <ArtSvgIcon icon="ri:lock-line" class="btn-icon" />{{
              $t('pages.system.user.lockList')
            }}</ElButton
          >
        </template>
      </ArtTableHeader>

      <ArtBulkActionBar :selected-count="selectedRows.length" @clear="clearSelection">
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

      <ArtTable
        ref="tableRef"
        :loading="loading"
        :error-message="error?.message || ''"
        :has-active-filters="filtering"
        :data="data as any[]"
        :columns="columns"
        :pagination="pagination"
        :empty-text="emptyText"
        @retry="refreshData"
        @reset-filters="handleResetSearch"
        @selection-change="onSelectionChange"
        @header-dragend="onHeaderDragend"
        @pagination:size-change="handleSizeChange"
        @pagination:current-change="handleCurrentChange"
      >
      </ArtTable>

      <UserDialog
        v-model:visible="dialogVisible"
        :type="dialogType"
        :user-data="currentUserData"
        :saving="dialogSaving"
        @submit="handleDialogSubmit"
      />

      <UserRoleDialog
        v-model:visible="userRoleVisible"
        :user-data="currentRoleUser"
        @success="refreshData"
      />

      <UserImportDialog v-model:visible="importVisible" @success="refreshData" />

      <ElDialog
        v-model="lockVisible"
        :title="$t('pages.system.user.lockTitle')"
        width="min(440px, 94vw)"
        :close-on-click-modal="false"
      >
        <ElForm
          ref="lockFormRef"
          :model="lockForm"
          :rules="lockRules"
          label-width="96px"
          autocomplete="off"
        >
          <ElFormItem :label="$t('pages.system.user.fields.username')">
            <ElInput :model-value="lockForm.username" disabled />
          </ElFormItem>
          <ElFormItem :label="$t('pages.system.user.lockReason')" prop="reason">
            <ElInput
              v-model="lockForm.reason"
              type="textarea"
              :rows="3"
              maxlength="200"
              show-word-limit
              :placeholder="$t('pages.system.user.lockReasonPlaceholder')"
            />
          </ElFormItem>
          <ElFormItem :label="$t('pages.system.user.lockMinutes')" prop="minutes">
            <ElInputNumber
              v-model="lockForm.minutes"
              :min="1"
              :max="43200"
              :placeholder="$t('pages.system.user.lockMinutesPlaceholder')"
              controls-position="right"
              style="width: 100%"
            />
          </ElFormItem>
        </ElForm>
        <template #footer>
          <ElButton data-gate-ignore="shell" @click="lockVisible = false">{{
            $t('common.cancel')
          }}</ElButton>
          <ElButton
            data-gate-action="toggle"
            type="primary"
            :loading="lockSaving"
            @click="submitLock"
            ><ArtSvgIcon icon="ri:lock-2-line" class="btn-icon" />{{
              $t('common.confirm')
            }}</ElButton
          >
        </template>
      </ElDialog>

      <ElDrawer
        v-model="locksVisible"
        :title="$t('pages.system.user.lockList')"
        size="min(560px, 100vw)"
      >
        <ElTable :data="lockRows">
          <ElTableColumn
            prop="username"
            :label="$t('pages.system.user.fields.username')"
            min-width="120"
            show-overflow-tooltip
          />
          <ElTableColumn
            prop="reason"
            :label="$t('pages.system.user.lockReason')"
            min-width="150"
            show-overflow-tooltip
          />
          <ElTableColumn :label="$t('pages.system.user.lockRemain')" width="110">
            <template #default="{ row }">
              {{
                row.permanent
                  ? $t('pages.system.user.lockUntilUnlock')
                  : $t('pages.system.user.lockRemainMinutes', { minutes: row.remainMinutes })
              }}
            </template>
          </ElTableColumn>
          <ElTableColumn :label="$t('pages.system.user.fields.operation')" width="112">
            <template #default="{ row }">
              <ElButton link type="primary" data-gate-action="toggle" @click="unlockRow(row)"
                ><ArtSvgIcon icon="ri:shield-keyhole-line" class="btn-icon" />{{
                  $t('pages.system.user.unlock')
                }}</ElButton
              >
            </template>
          </ElTableColumn>
        </ElTable>
      </ElDrawer>
    </ElCard>
  </div>
</template>

<script setup lang="ts">
  import ArtSvgIcon from '@/components/core/base/art-svg-icon/index.vue'
  import { h, ref, nextTick } from 'vue'
  import { useRouter } from 'vue-router'
  import { useI18n } from 'vue-i18n'
  import ArtButtonTable from '@/components/core/forms/art-button-table/index.vue'
  import ArtDictTag from '@/components/core/base/art-dict-tag/index.vue'
  import ArtSearchBar from '@/components/core/forms/art-search-bar/index.vue'
  import ArtBulkActionBar from '@/components/core/tables/art-bulk-action-bar/index.vue'
  import { confirmDangerAction } from '@/utils/ui/confirmDanger'
  import { useTable } from '@/hooks/core/useTable'
  import { useTableColumnPersist } from '@/hooks/core/useTableColumnPersist'
  import {
    fetchUserPage,
    saveUser,
    removeUser,
    exportUser,
    resetUserPassword,
    setUserLeader,
    lockUser,
    unlockUser,
    fetchUserLocks
  } from '@/api/user'
  import { fetchDeptOptions } from '@/api/system-manage'
  import UserDialog from './modules/user-dialog.vue'
  import UserRoleDialog from './modules/user-role-dialog.vue'
  import UserImportDialog from './modules/user-import-dialog.vue'
  import {
    ElButton,
    ElDropdown,
    ElDropdownItem,
    ElDropdownMenu,
    ElMessageBox,
    ElMessage
  } from 'element-plus'
  import type { FormInstance, FormRules } from 'element-plus'
  import { useDict } from '@/hooks'
  import { showOneTimeCredentials } from '@/utils/security/oneTimePassword'
  import { DICT_CODE } from '@/utils/constants'
  import { hasPerm } from '@/utils/permission'
  import { useUserStore } from '@/store/modules/user'
  import { formatTableTime } from '@/utils/date'
  import { DialogType } from '@/types'
  import type { ColumnOption } from '@/types/component'

  defineOptions({ name: 'User' })

  const { t } = useI18n()
  const router = useRouter()
  const userStore = useUserStore()
  const filtering = ref(false)
  const selectedRows = ref<any[]>([])
  const tableRef = ref<{ elTableRef?: { clearSelection: () => void } }>()
  const clearSelection = (): void => {
    selectedRows.value = []
    tableRef.value?.elTableRef?.clearSelection()
  }
  const emptyText = computed(() =>
    filtering.value ? t('pages.system.user.emptySearch') : t('pages.system.user.emptyList')
  )
  const selfId = computed(() => String(userStore.getUserInfo?.userId ?? ''))
  const { user_status: statusDictOptions } = useDict(DICT_CODE.USER_STATUS)

  // ===== 查询栏 =====
  const searchForm = ref({
    username: '',
    nickname: '',
    phone: '',
    status: undefined as number | undefined,
    deptId: undefined as number | undefined
  })
  const deptTreeData = ref<any[]>([])
  const searchItems = computed(() => [
    {
      key: 'username',
      label: t('pages.system.user.fields.username'),
      type: 'input',
      props: { placeholder: t('pages.system.user.placeholder.username'), clearable: true }
    },
    {
      key: 'nickname',
      label: t('pages.system.user.fields.nickname'),
      type: 'input',
      props: { placeholder: t('pages.system.user.placeholder.nickname'), clearable: true }
    },
    {
      key: 'phone',
      label: t('pages.system.user.fields.phone'),
      type: 'input',
      props: { placeholder: t('pages.system.user.placeholder.phone'), clearable: true }
    },
    {
      key: 'status',
      label: t('pages.system.user.fields.status'),
      type: 'select',
      props: {
        placeholder: t('pages.system.user.placeholder.status'),
        clearable: true,
        options:
          statusDictOptions.value.length > 0
            ? statusDictOptions.value.map((opt) => ({
                label: opt.dictValue,
                value: Number(opt.dictKey)
              }))
            : [
                { label: t('pages.system.user.status.enabled'), value: 1 },
                { label: t('pages.system.user.status.disabled'), value: 0 }
              ]
      }
    },
    {
      key: 'deptId',
      label: t('pages.system.user.fields.dept'),
      type: 'treeselect',
      props: {
        data: deptTreeData.value,
        props: { value: 'id', label: 'deptName', children: 'children' },
        checkStrictly: true,
        clearable: true,
        placeholder: t('pages.system.user.placeholder.dept')
      }
    }
  ])

  const dialogType = ref<DialogType>('add')
  const dialogVisible = ref(false)
  const currentUserData = ref<Record<string, any>>({})
  const dialogSaving = ref(false)
  const importVisible = ref(false)
  const userRoleVisible = ref(false)
  const currentRoleUser = ref<Record<string, any>>({})

  const showUserRole = (row: Record<string, any>): void => {
    currentRoleUser.value = row
    userRoleVisible.value = true
  }

  const resetPwd = (row: any): void => {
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

  const toggleLeader = (row: any): void => {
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
      const conditions = { ...(searchParams as Record<string, any>) }
      delete conditions.pageNum
      delete conditions.pageSize
      await exportUser(conditions)
    } finally {
      exporting.value = false
    }
  }

  // 表格列工厂（与列持久化共用同一份出厂默认）
  const columnsFactory = (): ColumnOption[] => [
    {
      type: 'selection',
      width: 48,
      fixed: 'left',
      selectable: (row: any) => String(row.id) !== selfId.value
    },
    { type: 'index', width: 64, fixed: 'left', label: t('table.column.index') },
    {
      prop: 'username',
      label: t('pages.system.user.fields.username'),
      width: 140,
      fixed: 'left',
      showOverflowTooltip: true
    },
    {
      prop: 'realName',
      label: t('pages.system.user.fields.realName'),
      minWidth: 110,
      showOverflowTooltip: true,
      formatter: (row: any) => row.realName || '—'
    },
    {
      prop: 'nickname',
      label: t('pages.system.user.fields.nickname'),
      minWidth: 110,
      showOverflowTooltip: true,
      formatter: (row: any) => row.nickname || '—'
    },
    {
      prop: 'code',
      label: t('pages.system.user.fields.code'),
      minWidth: 140,
      className: 'font-mono-code',
      showOverflowTooltip: true,
      formatter: (row: any) => row.code || '—'
    },
    {
      prop: 'sex',
      label: t('pages.system.user.fields.sex'),
      width: 96,
      align: 'center',
      showOverflowTooltip: false,
      formatter: (row: any) => h(ArtDictTag, { code: DICT_CODE.USER_SEX, value: row.sex })
    },
    {
      prop: 'deptName',
      label: t('pages.system.user.fields.dept'),
      minWidth: 124,
      showOverflowTooltip: true,
      formatter: (row: any) => row.deptName || '—'
    },
    {
      prop: 'postName',
      label: t('pages.system.user.fields.post'),
      minWidth: 116,
      showOverflowTooltip: true,
      formatter: (row: any) => row.postName || '—'
    },
    {
      prop: 'leaderName',
      label: t('pages.system.user.fields.leader'),
      minWidth: 110,
      showOverflowTooltip: true,
      formatter: (row: any) => row.leaderName || '—'
    },
    {
      prop: 'isLeader',
      label: t('pages.system.user.fields.isLeader'),
      width: 84,
      align: 'center',
      formatter: (row: any) => (Number(row.isLeader) === 1 ? '✓' : '—')
    },
    {
      prop: 'roleNames',
      label: t('pages.system.user.fields.role'),
      minWidth: 140,
      showOverflowTooltip: true,
      formatter: (row: any) => row.roleNames || '—'
    },
    {
      prop: 'phone',
      label: t('pages.system.user.fields.phone'),
      width: 132,
      className: 'tabular-nums',
      showOverflowTooltip: true,
      formatter: (row: any) => row.phone || '—'
    },
    {
      prop: 'status',
      label: t('pages.system.user.fields.status'),
      width: 100,
      align: 'center',
      showOverflowTooltip: false,
      // 字典运行时驱动状态标签（状态切换归编辑弹窗）
      formatter: (row: any) => h(ArtDictTag, { code: DICT_CODE.USER_STATUS, value: row.status })
    },
    {
      prop: 'createTime',
      label: t('pages.system.user.fields.createTime'),
      width: 176,
      className: 'tabular-nums',
      formatter: (row: any) => formatTableTime(row.createTime)
    },
    {
      prop: 'operation',
      label: t('pages.system.user.fields.operation'),
      width: 220,
      fixed: 'right',
      // 操作列由 h() 渲染（指令够不到），高频操作外露、低频收进「更多」下拉，释放桌面列宽并避免移动端挤压
      formatter: (row: any) => {
        const isSelf = String(row.id) === selfId.value
        const moreItems: any[] = []
        if (hasPerm('sys:user:grant')) {
          moreItems.push(
            h(ElDropdownItem, { command: 'grant' }, () => t('pages.system.user.grant'))
          )
        }
        if (hasPerm('sys:user:reset')) {
          moreItems.push(
            h(ElDropdownItem, { command: 'resetPwd' }, () => t('pages.system.user.resetPassword'))
          )
        }
        if (hasPerm('sys:user:edit') && !isSelf) {
          moreItems.push(h(ElDropdownItem, { command: 'lock' }, () => t('pages.system.user.lock')))
        }
        if (hasPerm('sys:user:edit')) {
          moreItems.push(
            h(ElDropdownItem, { command: 'toggleLeader' }, () =>
              t(
                row.isLeader === 1 ? 'pages.system.user.unsetLeader' : 'pages.system.user.setLeader'
              )
            )
          )
        }
        if (hasPerm('sys:login-log:list')) {
          moreItems.push(
            h(ElDropdownItem, { command: 'authLog' }, () => t('pages.system.user.authLog'))
          )
        }
        const onMoreCommand = (cmd: string) => {
          if (cmd === 'grant') showUserRole(row)
          else if (cmd === 'resetPwd') resetPwd(row)
          else if (cmd === 'lock') openLock(row)
          else if (cmd === 'toggleLeader') toggleLeader(row)
          else if (cmd === 'authLog') {
            router.push({
              path: '/system/login-log',
              query: { username: row.username, exact: '1' }
            })
          }
        }
        return h('div', { class: 'user-row-actions' }, [
          hasPerm('sys:user:edit')
            ? h(ArtButtonTable, { type: 'edit', onClick: () => showDialog('edit', row) })
            : null,
          hasPerm('sys:user:remove') && !isSelf
            ? h(ArtButtonTable, { type: 'delete', onClick: () => deleteUser(row) })
            : null,
          moreItems.length
            ? h(
                ElDropdown,
                { trigger: 'click', onCommand: onMoreCommand },
                {
                  default: () =>
                    h(
                      ElButton,
                      {
                        link: true,
                        type: 'primary',
                        size: 'small',
                        'data-gate-ignore': 'shell'
                      },
                      () => [
                        t('pages.system.user.more'),
                        h(ArtSvgIcon, { icon: 'ri:arrow-down-s-line', class: 'btn-icon' })
                      ]
                    ),
                  dropdown: () => h(ElDropdownMenu, null, () => moreItems)
                }
              )
            : null
        ])
      }
    }
  ]

  const toOptionalNumber = (val: unknown): number | undefined => {
    if (val === undefined || val === null || val === '') return undefined
    const n = Number(val)
    return Number.isFinite(n) ? n : undefined
  }

  const syncSearchFormFromUrl = (params: Record<string, unknown>): void => {
    const next = {
      username: typeof params.username === 'string' ? params.username : '',
      nickname: typeof params.nickname === 'string' ? params.nickname : '',
      phone: typeof params.phone === 'string' ? params.phone : '',
      status: toOptionalNumber(params.status),
      deptId: toOptionalNumber(params.deptId)
    }
    searchForm.value = next
    filtering.value = !!(
      next.username ||
      next.nickname ||
      next.phone ||
      next.status !== undefined ||
      next.deptId !== undefined
    )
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
    refreshData,
    refreshRemove,
    setColumns,
    resetColumns,
    fetchData,
    replaceSearchParams,
    resetSearchParams
  } = useTable({
    core: {
      apiFn: fetchUserPage,
      apiParams: { pageNum: 1, pageSize: 20 },
      // 后端分页参数为 pageNum/pageSize
      paginationKey: { current: 'pageNum', size: 'pageSize' },
      columnsFactory
    },
    syncUrl: true,
    hooks: {
      onUrlSync: syncSearchFormFromUrl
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

  // 列配置持久化：每用户 + 本表（system-user）
  const { resetToDefault, onHeaderDragend } = useTableColumnPersist({
    tableKey: 'system-user',
    columnChecks,
    columnsFactory,
    setColumns: setColumns!,
    resetColumns: resetColumns!
  })

  // 恢复默认列
  const handleResetColumns = async (): Promise<void> => {
    await resetToDefault()
  }

  // ===== 查询栏联动 =====
  const handleSearch = async (params: Record<string, any>): Promise<void> => {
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

  onMounted(async () => {
    deptTreeData.value = (await fetchDeptOptions()) || []
  })

  const showDialog = (type: DialogType, row?: Record<string, any>): void => {
    dialogType.value = type
    currentUserData.value = row ? { ...row } : {}
    nextTick(() => {
      dialogVisible.value = true
    })
  }

  const lockFormRef = ref<FormInstance>()
  const lockVisible = ref(false)
  const lockSaving = ref(false)
  const locksVisible = ref(false)
  const lockRows = ref<any[]>([])
  const lockForm = ref<{ id: string; username: string; reason: string; minutes?: number }>({
    id: '',
    username: '',
    reason: ''
  })
  const lockRules = computed<FormRules>(() => ({
    reason: [
      {
        required: true,
        validator: (_rule, val, cb) => {
          if (!String(val ?? '').trim()) {
            cb(new Error(t('pages.system.user.lockReasonRequired')))
            return
          }
          cb()
        },
        trigger: ['blur', 'change']
      }
    ]
  }))

  const openLock = (row: any): void => {
    lockForm.value = { id: String(row.id), username: row.username, reason: '', minutes: undefined }
    lockVisible.value = true
    nextTick(() => lockFormRef.value?.clearValidate())
  }

  const submitLock = async (): Promise<void> => {
    const valid = await lockFormRef.value?.validate().catch(() => false)
    if (!valid) return
    lockSaving.value = true
    try {
      await lockUser({
        id: lockForm.value.id,
        reason: lockForm.value.reason.trim(),
        minutes: lockForm.value.minutes
      })
      lockVisible.value = false
      ElMessage.success(t('pages.system.user.lockSuccess'))
    } catch {
      // HTTP 拦截器已弹出错误提示
    } finally {
      lockSaving.value = false
    }
  }

  const openLocks = async (): Promise<void> => {
    try {
      lockRows.value = (await fetchUserLocks()) || []
      locksVisible.value = true
    } catch {
      // HTTP 拦截器已弹出错误提示
    }
  }

  const unlockRow = async (row: any): Promise<void> => {
    try {
      await unlockUser({ lockKey: row.lockKey })
      ElMessage.success(t('pages.system.user.unlockSuccess'))
      lockRows.value = (await fetchUserLocks()) || []
    } catch {
      // HTTP 拦截器已弹出错误提示
    }
  }

  const onSelectionChange = (rows: any[]): void => {
    selectedRows.value = rows || []
  }

  const deleteUser = (row: any): void => {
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
      await removeUser(selectedRows.value.map((row) => row.id))
      selectedRows.value = []
      refreshRemove()
    } catch {
      /* request error toast handled by interceptor */
    }
  }

  const handleDialogSubmit = async (form: Record<string, any>): Promise<void> => {
    dialogSaving.value = true
    try {
      const creating = !form.id
      // 新建可能返回一次性口令：关掉默认 toast，改弹窗展示，避免一闪而过
      const res = await saveUser(form, { showSuccessMessage: !creating })
      dialogVisible.value = false
      dialogSaving.value = false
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
      dialogSaving.value = false
    }
  }
</script>

<style lang="scss" scoped>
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
