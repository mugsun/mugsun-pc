<!-- 租户套餐管理（对接 /system/tenant-package）：绑定该套餐可用功能菜单 -->
<template>
  <div class="tpkg-page art-full-height">
    <!-- 查询栏：条件实时生效、重置回默认 -->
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
            v-perm="'sys:tenant-package:save'"
            type="primary"
            @click="showCreate"
            ><ArtSvgIcon icon="ri:add-line" class="btn-icon" />{{
              $t('pages.system.tenantPackage.create')
            }}</ElButton
          >
          <ElButton
            data-gate-action="delete"
            v-perm="'sys:tenant-package:remove'"
            type="danger"
            :disabled="!selectedRows.length"
            plain
            @click="removeSelected"
            ><ArtSvgIcon icon="ri:delete-bin-line" class="btn-icon" />{{
              $t('pages.system.tenantPackage.deleteSelected')
            }}</ElButton
          >
        </template>
      </ArtTableHeader>

      <ArtTable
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
        <template #menuKeys="{ row }">{{ keyCount(row.menuKeys) }}</template>
        <template #status="{ row }">
          <ElTag :type="row.status === 1 ? 'success' : 'info'">
            {{
              row.status === 1
                ? $t('pages.system.tenantPackage.enabled')
                : $t('pages.system.tenantPackage.disabled')
            }}
          </ElTag>
        </template>
        <template #operation="{ row }">
          <ElButton
            data-gate-action="edit"
            v-perm="'sys:tenant-package:save'"
            link
            type="primary"
            @click="showEdit(row)"
            ><ArtSvgIcon icon="ri:edit-line" class="btn-icon" />{{
              $t('pages.system.tenantPackage.edit')
            }}</ElButton
          >
          <ElButton
            data-gate-action="delete"
            v-perm="'sys:tenant-package:remove'"
            link
            type="danger"
            @click="remove(row)"
            ><ArtSvgIcon icon="ri:delete-bin-line" class="btn-icon" />{{
              $t('pages.system.tenantPackage.delete')
            }}</ElButton
          >
        </template>
      </ArtTable>
    </ElCard>

    <ElDialog
      v-model="dialogVisible"
      :before-close="beforeClose"
      :title="
        form.id
          ? $t('pages.system.tenantPackage.editTitle')
          : $t('pages.system.tenantPackage.create')
      "
      width="min(640px, 94vw)"
      align-center
      destroy-on-close
      class="tpkg-dialog"
      :close-on-click-modal="false"
    >
      <ElForm
        ref="formRef"
        :model="form"
        :rules="rules"
        :label-width="formLabelWidth"
        :disabled="dialogSaving"
      >
        <ElRow :gutter="16">
          <ElCol :xs="24" :sm="16">
            <ElFormItem :label="$t('pages.system.tenantPackage.name')" prop="name">
              <ElInput
                v-model="form.name"
                :placeholder="$t('pages.system.tenantPackage.namePlaceholder')"
              />
            </ElFormItem>
          </ElCol>
          <ElCol :xs="24" :sm="8">
            <ElFormItem :label="$t('pages.system.tenantPackage.status')">
              <ElSwitch v-model="form.status" :active-value="1" :inactive-value="0" />
            </ElFormItem>
          </ElCol>
        </ElRow>
        <ElFormItem :label="$t('pages.system.tenantPackage.menuLabel')">
          <div class="art-tree-panel tpkg-tree-panel">
            <div class="art-tree-panel__header tpkg-tree-header">
              <ElInput
                v-model="treeFilter"
                size="small"
                clearable
                class="tpkg-tree-filter"
                :placeholder="$t('pages.system.genDatasource.namePlaceholder')"
              >
                <template #prefix>
                  <ArtSvgIcon icon="ri:search-line" class="tpkg-tree-search-icon" />
                </template>
              </ElInput>
              <div class="tpkg-tree-actions">
                <ElButton
                  data-gate-ignore="shell"
                  size="small"
                  link
                  type="primary"
                  @click="selectAllMenus"
                  >{{ $t('pages.system.topMenu.selectAll') }}</ElButton
                >
                <ElButton data-gate-ignore="shell" size="small" link @click="clearAllMenus">{{
                  $t('pages.system.topMenu.clearChecked')
                }}</ElButton>
                <ElButton data-gate-ignore="shell" size="small" link @click="toggleExpandMenus">{{
                  allExpanded
                    ? $t('pages.system.menu.collapseAll')
                    : $t('pages.system.menu.expandAll')
                }}</ElButton>
              </div>
              <span class="art-tree-panel__count">{{ selectedMenuCountText }}</span>
            </div>
            <div class="art-tree-panel__body tpkg-tree-body">
              <ElTree
                v-if="menuTree.length"
                :aria-label="$t('pages.system.menu.fields.menuName')"
                ref="treeRef"
                :data="menuTree"
                show-checkbox
                node-key="value"
                :default-expand-all="true"
                :filter-node-method="filterMenuNode"
                :props="{ label: 'label', children: 'children' }"
                @check="syncCheckedMenuCount"
              />
              <p v-else role="status">{{ $t('common.noData') }}</p>
            </div>
          </div>
        </ElFormItem>
        <section v-if="form.id" class="package-impact" data-testid="tpkg-impact-preview">
          <ElAlert
            v-if="impact.removed.length"
            :title="t('c5RbacTenant.pkg.risk')"
            type="warning"
            show-icon
            :closable="false"
          />
          <div v-for="side in impactSides" :key="side" class="impact-line">
            <strong>{{ t('c5RbacTenant.pkg.' + side) }} {{ impact[side].length }}</strong>
            <ElTag
              v-for="item in impact[side]"
              :key="item.key"
              :title="item.key"
              :type="side === 'added' ? 'success' : 'danger'"
              size="small"
              >{{ item.label }}</ElTag
            >
          </div>
        </section>
        <ElFormItem :label="$t('pages.system.tenantPackage.remark')" prop="remark">
          <ElInput
            v-model="form.remark"
            type="textarea"
            :rows="2"
            :placeholder="$t('pages.system.tenantPackage.remarkPlaceholder')"
          />
        </ElFormItem>
      </ElForm>
      <template #footer>
        <div class="dialog-footer">
          <ElButton data-gate-ignore="shell" @click="handleCancel">{{
            $t('common.cancel')
          }}</ElButton>
          <ElButton
            data-gate-action="edit"
            type="primary"
            :loading="dialogSaving"
            :disabled="!menuTree.length"
            @click="submit"
            >{{ $t('pages.system.tenantPackage.save') }}</ElButton
          >
        </div>
      </template>
    </ElDialog>
  </div>
</template>

<script setup lang="ts">
  import { useCrud, type CrudRow } from '@/hooks/core/useCrud'
  import type { ColumnOption } from '@/types/component'
  import { useFormDirtyGuard } from '@/hooks/core/useFormDirtyGuard'
  import { useDialogSession } from '@/views/system/role/modules/useDialogSession'
  import { computed, ref, reactive, watch, nextTick, onDeactivated, onBeforeUnmount } from 'vue'
  import { useI18n } from 'vue-i18n'
  import { onBeforeRouteLeave } from 'vue-router'
  import type { FormInstance, FormRules } from 'element-plus'
  import { ElMessage, ElMessageBox } from 'element-plus'
  import { packageImpact } from '../tenant/modules/tenantHealthUtils'
  import type { TenantPackageRow, TenantPackageForm } from '../tenant/modules/tenantTypes'
  import ArtSearchBar from '@/components/core/forms/art-search-bar/index.vue'
  import {
    fetchTenantPackagePage,
    fetchSubmitTenantPackage,
    fetchRemoveTenantPackage
  } from '@/api/system-manage'
  import { asyncRoutes } from '@/router/routes/asyncRoutes'
  import { formatMenuTitle } from '@/utils'
  import type { AppRouteRecord } from '@/types/router'

  defineOptions({ name: 'TenantPackage' })

  const { t, locale } = useI18n()
  const formLabelWidth = computed(() => (locale.value === 'en' ? '132px' : '84px'))

  // ===== 查询栏 =====
  const searchForm = ref({
    name: '',
    status: undefined as number | undefined
  })
  const searchItems = computed(() => [
    {
      key: 'name',
      label: t('pages.system.tenantPackage.name'),
      type: 'input',
      props: { placeholder: t('pages.system.tenantPackage.namePlaceholder'), clearable: true }
    },
    {
      key: 'status',
      label: t('pages.system.tenantPackage.status'),
      type: 'select',
      props: {
        placeholder: t('pages.system.tenantPackage.statusPlaceholder'),
        clearable: true,
        options: [
          { label: t('pages.system.tenantPackage.enabled'), value: 1 },
          { label: t('pages.system.tenantPackage.disabled'), value: 0 }
        ]
      }
    }
  ])

  interface TreeNode {
    value: string
    label: string
    children?: TreeNode[]
  }
  interface MenuTreeInstance {
    getCheckedKeys(leafOnly?: boolean): string[]
    setCheckedKeys(keys: string[]): void
    filter(value: string): void
    store?: { nodesMap?: Record<string, { expanded: boolean }> }
  }

  // 由前端路由构建可绑定菜单树（以路由 name 为键）
  const buildTree = (routes: AppRouteRecord[]): TreeNode[] =>
    routes
      .filter((r) => r.name && r.meta?.title)
      .map((r) => {
        const node: TreeNode = { value: String(r.name), label: formatMenuTitle(r.meta!.title) }
        const children = r.children?.length ? buildTree(r.children) : []
        if (children.length) node.children = children
        return node
      })

  const menuTree = computed(() => buildTree(asyncRoutes))

  type SelectedRow = { id: string | number }
  const selectedRows = ref<SelectedRow[]>([])
  const dialogVisible = ref(false)
  const dialogSaving = ref(false)
  const formRef = ref<FormInstance>()
  const treeRef = ref<MenuTreeInstance>()
  const treeFilter = ref('')
  const allExpanded = ref(true)
  const checkedMenuKeys = ref<string[]>([])
  const initialKeys = ref<string[]>([])
  const impactSides = ['added', 'removed'] as const
  const impact = computed(() =>
    packageImpact(initialKeys.value, checkedMenuKeys.value, menuTree.value)
  )
  const checkedMenuCount = computed(() => checkedMenuKeys.value.length)

  const selectedMenuCountText = computed(() =>
    t('common.session.selected', { count: checkedMenuCount.value })
  )

  const syncCheckedMenuCount = (): void => {
    checkedMenuKeys.value = [...(treeRef.value?.getCheckedKeys(true) ?? [])].sort()
  }

  const filterMenuNode = (value: string, data: Record<string, unknown>): boolean => {
    const keyword = value.trim().toLowerCase()
    if (!keyword) return true
    return String(data.label || '')
      .toLowerCase()
      .includes(keyword)
  }

  watch(treeFilter, (val) => {
    treeRef.value?.filter(val)
  })

  const collectTreeValues = (nodes: TreeNode[], out: string[]): void => {
    for (const node of nodes || []) {
      out.push(node.value)
      if (node.children?.length) collectTreeValues(node.children, out)
    }
  }

  const selectAllMenus = (): void => {
    const keys: string[] = []
    collectTreeValues(menuTree.value, keys)
    treeRef.value?.setCheckedKeys(keys)
    syncCheckedMenuCount()
  }

  const clearAllMenus = (): void => {
    treeRef.value?.setCheckedKeys([])
    syncCheckedMenuCount()
  }

  const toggleExpandMenus = (): void => {
    const next = !allExpanded.value
    allExpanded.value = next
    const nodesMap = treeRef.value?.store?.nodesMap || {}
    Object.values(nodesMap).forEach((node) => {
      node.expanded = next
    })
  }

  const form = reactive<TenantPackageForm>({
    id: null,
    name: '',
    status: 1,
    remark: '',
    menuKeys: ''
  })

  const dirtyGuard = useFormDirtyGuard(() => ({ form, menuKeys: checkedMenuKeys.value }), {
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
    name: [
      { required: true, message: t('pages.system.tenantPackage.namePlaceholder'), trigger: 'blur' },
      { max: 64, message: t('pages.system.tenantPackage.nameTooLong'), trigger: 'blur' }
    ],
    remark: [{ max: 255, message: t('pages.system.tenantPackage.remarkTooLong'), trigger: 'blur' }]
  }))

  const keyCount = (keys: string): number => (keys ? keys.split(',').filter(Boolean).length : 0)

  const emptyText = computed(() =>
    filtering.value
      ? t('pages.system.tenantPackage.emptySearch')
      : t('pages.system.tenantPackage.empty')
  )

  const onSelectionChange = (rows: SelectedRow[]): void => {
    selectedRows.value = rows
  }

  const columnsFactory = (): ColumnOption[] => [
    { type: 'selection', width: 48, fixed: 'left' },
    { type: 'index', label: t('table.column.index'), width: 64, fixed: 'left' },
    {
      prop: 'name',
      label: t('pages.system.tenantPackage.name'),
      minWidth: 150,
      fixed: 'left',
      showOverflowTooltip: true
    },
    {
      prop: 'menuKeys',
      label: t('pages.system.tenantPackage.menuCount'),
      width: 110,
      align: 'right',
      className: 'tabular-nums',
      useSlot: true
    },
    { prop: 'status', label: t('pages.system.tenantPackage.status'), width: 92, useSlot: true },
    {
      prop: 'remark',
      label: t('pages.system.tenantPackage.remark'),
      minWidth: 160,
      showOverflowTooltip: true
    },
    {
      prop: 'operation',
      label: t('pages.system.tenantPackage.actions'),
      width: 168,
      fixed: 'right',
      useSlot: true
    }
  ]

  const {
    data: tableData,
    loading,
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
    listApi: fetchTenantPackagePage,
    apiParams: { pageNum: 1, pageSize: 20 },
    urlSync: true,
    persistKey: 'sys-tenant-package',
    shortcuts: true,
    columnsFactory
  })

  const filtering = computed(() => !!searchParams.name || searchParams.status != null)
  watch(
    () => [searchParams.name, searchParams.status],
    ([name, status]) => {
      searchForm.value = {
        name: typeof name === 'string' ? name : '',
        status: status === '0' || status === 0 ? 0 : status === '1' || status === 1 ? 1 : undefined
      }
    },
    { immediate: true }
  )

  const handleSearch = () => {
    const { name, status } = searchForm.value
    replaceSearchParams({ name: name || undefined, status })
    return fetchData()
  }

  const handleResetSearch = () => {
    searchForm.value = { name: '', status: undefined }
    return resetSearchParams()
  }

  const openPackage = (keys: string[]): void => {
    treeFilter.value = ''
    allExpanded.value = true
    initialKeys.value = keys
    checkedMenuKeys.value = [...keys].sort()
    dialogSaving.value = false
    dialogVisible.value = true
    const current = beginOpen()
    const baseline = { ...form }
    markClean()
    nextTick(() => {
      if (!current() || !treeRef.value) return
      treeRef.value.setCheckedKeys(keys)
      syncCheckedMenuCount()
      markClean({ form: baseline, menuKeys: checkedMenuKeys.value })
    })
  }

  const showCreate = (): void => {
    Object.assign(form, { id: null, name: '', status: 1, remark: '' })
    openPackage([])
  }

  const showEdit = (row: TenantPackageRow): void => {
    Object.assign(form, {
      id: row.id,
      name: row.name ?? '',
      status: row.status ?? 1,
      remark: row.remark ?? ''
    })
    openPackage(
      String(row.menuKeys || '')
        .split(',')
        .map((key) => key.trim())
        .filter(Boolean)
    )
  }

  const submit = async (): Promise<void> => {
    if (!formRef.value || !treeRef.value || dialogSaving.value) return
    const current = captureOpen()
    dialogSaving.value = true
    try {
      const valid = await formRef.value.validate().catch(() => false)
      if (!valid || !current()) return
      // 仅收集叶子（勾选）节点名作为菜单标识
      const keys: string[] = treeRef.value?.getCheckedKeys(true) ?? []
      const payload: Parameters<typeof fetchSubmitTenantPackage>[0] = {
        ...(form.id == null ? {} : { id: form.id }),
        name: form.name,
        status: form.status,
        remark: form.remark,
        menuKeys: keys.join(',')
      }
      const delta = packageImpact(initialKeys.value, keys, menuTree.value)
      if (form.id && delta.removed.length) {
        const details = impactSides.map((side) => {
          const names = delta[side].map(({ label, key }) =>
            label === key ? key : label + ' (' + key + ')'
          )
          return (
            t('c5RbacTenant.pkg.' + side) + ' ' + names.length + ' · ' + (names.join(', ') || '—')
          )
        })
        try {
          await ElMessageBox.confirm(
            [form.name, ...details, t('c5RbacTenant.pkg.risk')].join(' — '),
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
        if (!current() || (payload.id ?? null) !== form.id) return
      }
      await fetchSubmitTenantPackage(payload)
      if (!current()) return
      ElMessage.success(t('pages.system.tenantPackage.msgSaved'))
      dialogVisible.value = false
      await (form.id ? refreshUpdate() : refreshCreate())
    } catch {
      /* 失败提示由请求层展示，弹窗保持打开方便修正 */
    } finally {
      if (current()) dialogSaving.value = false
    }
  }

  const confirmRemove = (message: string, ids: (number | string)[]): void => {
    ElMessageBox.confirm(message, t('pages.system.tenantPackage.deleteTitle'), {
      confirmButtonText: t('common.confirm'),
      cancelButtonText: t('common.cancel'),
      type: 'warning'
    })
      .then(async () => {
        await fetchRemoveTenantPackage(ids)
        ElMessage.success(t('pages.system.tenantPackage.msgDeleted'))
        await refreshRemove()
      })
      .catch(() => {
        /* cancel or request error toast */
      })
  }

  const remove = (row: TenantPackageRow): void => {
    confirmRemove(t('pages.system.tenantPackage.confirmDelete', { name: row.name }), [row.id])
  }

  const removeSelected = (): void => {
    if (!selectedRows.value.length) {
      ElMessage.warning(t('pages.system.tenantPackage.selectFirst'))
      return
    }
    confirmRemove(
      t('pages.system.tenantPackage.confirmDeleteSelected', { count: selectedRows.value.length }),
      selectedRows.value.map((row) => row.id)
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
  /* 卡片体改为纵向 flex，表格滚动区占满剩余高度（滚动区见模板注释） */
  .tpkg-page :deep(.art-table-card > .el-card__body) {
    display: flex;
    flex-direction: column;
  }

  .tpkg-tree-panel {
    width: 100%;
  }

  .tpkg-tree-header {
    justify-content: space-between;
  }

  .tpkg-tree-filter {
    flex: 1 1 150px;
    min-width: 132px;
  }

  .tpkg-tree-search-icon {
    font-size: 13px;
    color: var(--el-text-color-placeholder);
  }

  .tpkg-tree-actions {
    display: inline-flex;
    flex-shrink: 0;
    gap: 6px;
    align-items: center;
  }

  .tpkg-tree-actions :deep(.el-button + .el-button) {
    margin-left: 0;
  }

  .tpkg-tree-body {
    max-height: 312px;
    padding-bottom: 14px;
  }

  .package-impact {
    padding: 8px 12px;
    margin-bottom: 16px;
    background: var(--el-fill-color-lighter);
    border-radius: var(--el-border-radius-base);
  }

  .impact-line :deep(.el-tag) {
    max-width: 100%;
    height: auto;
    min-height: 20px;
    line-height: 1.4;
    overflow-wrap: anywhere;
    white-space: normal;
  }

  .impact-line {
    display: flex;
    flex-wrap: wrap;
    gap: 6px;
    max-height: 112px;
    margin-block: 6px;
    overflow: auto;
  }
</style>

<!-- 弹窗内容 teleport 到 body：菜单树+表单项叠加超高时需非 scoped 类限定内部滚动（同 notice-dialog 范式），防矮视口下保存按钮挤出视口 -->
<style>
  .tpkg-dialog .el-dialog__body {
    max-height: 72vh;
    overflow-y: auto;
  }
</style>
