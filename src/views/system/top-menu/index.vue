<template>
  <div class="top-menu-page art-full-height">
    <ArtSearchBar
      v-model="searchForm"
      :items="searchItems"
      :span="6"
      :button-left-limit="0"
      @search="handleSearch"
      @reset="resetSearch"
    />
    <ElCard class="art-table-card">
      <ArtTableHeader
        v-model:columns="columnChecks"
        :loading="loading"
        layout="refresh,size,fullscreen,columns,settings"
        class="tm-header"
        @refresh="refreshData"
      >
        <template #left>
          <ElButton
            data-gate-action="create"
            v-perm="'sys:top-menu:save'"
            type="primary"
            @click="openEdit()"
            ><ArtSvgIcon icon="ri:add-line" class="btn-icon" />{{
              $t('pages.system.topMenu.add')
            }}</ElButton
          >
        </template>
      </ArtTableHeader>
      <ArtTable
        :data="rows as CrudRow[]"
        :loading="loading"
        :columns="columns"
        :pagination="paginationMobile"
        :empty-text="$t('pages.system.topMenu.empty')"
        :error-message="error?.message"
        :has-active-filters="!!searchParams.name"
        @retry="refreshData"
        @reset-filters="resetSearch"
        @pagination:size-change="handleSizeChange"
        @pagination:current-change="handleCurrentChange"
      >
        <template #path="{ row }">{{ row.path || '—' }}</template>
        <template #isMain="{ row }">
          <ElSwitch
            :model-value="row.isMain === 1"
            :disabled="!canSave"
            :before-change="() => setHome(row)"
          />
        </template>
        <template #operation="{ row }">
          <ElButton
            data-gate-action="edit"
            v-perm="'sys:top-menu:grant'"
            link
            type="primary"
            @click="openGrant(row)"
            ><ArtSvgIcon icon="ri:shield-keyhole-line" class="btn-icon" />{{
              $t('pages.system.topMenu.grant')
            }}</ElButton
          >
          <ElButton
            data-gate-action="edit"
            v-perm="'sys:top-menu:save'"
            link
            type="primary"
            @click="openEdit(row)"
            ><ArtSvgIcon icon="ri:edit-line" class="btn-icon" />{{ $t('common.edit') }}</ElButton
          >
          <ElButton
            data-gate-action="delete"
            v-perm="'sys:top-menu:remove'"
            link
            type="danger"
            @click="removeRow(row)"
            ><ArtSvgIcon icon="ri:delete-bin-line" class="btn-icon" />{{
              $t('pages.system.topMenu.delete')
            }}</ElButton
          >
        </template>
      </ArtTable>
    </ElCard>

    <ElDialog
      v-model="editVisible"
      :before-close="beforeClose"
      :title="form.id ? $t('pages.system.topMenu.edit') : $t('pages.system.topMenu.add')"
      width="min(480px, 94vw)"
      align-center
      :close-on-click-modal="false"
    >
      <ElForm :disabled="saving" ref="formRef" :model="form" label-width="auto">
        <ElFormItem
          :label="$t('pages.system.topMenu.name')"
          prop="name"
          :rules="[
            {
              required: true,
              whitespace: true,
              message: t('pages.system.topMenu.nameRequired'),
              trigger: 'blur'
            }
          ]"
        >
          <ElInput
            v-model="form.name"
            maxlength="64"
            show-word-limit
            :placeholder="$t('pages.system.topMenu.namePlaceholder')"
          />
        </ElFormItem>
        <ElFormItem
          :label="$t('pages.system.topMenu.code')"
          prop="code"
          :rules="[
            {
              required: true,
              whitespace: true,
              message: t('pages.system.topMenu.codeRequired'),
              trigger: 'blur'
            }
          ]"
        >
          <ElInput
            v-model="form.code"
            maxlength="64"
            :placeholder="$t('pages.system.topMenu.codePlaceholder')"
          />
        </ElFormItem>
        <ElFormItem :label="$t('pages.system.topMenu.icon')">
          <IconSelector v-model="form.icon" style="width: 100%" />
        </ElFormItem>
        <ElFormItem :label="$t('pages.system.topMenu.path')">
          <ElInput v-model="form.path" :placeholder="$t('pages.system.topMenu.pathPlaceholder')" />
        </ElFormItem>
        <ElFormItem :label="$t('pages.system.topMenu.sort')">
          <ElInputNumber
            v-model="form.sort"
            :min="0"
            :max="9999"
            class="w-full"
            style="width: 100%"
          />
        </ElFormItem>
      </ElForm>
      <template #footer>
        <ElButton data-gate-ignore="shell" @click="editVisible = false">{{
          $t('common.cancel')
        }}</ElButton>
        <ElButton data-gate-action="edit" type="primary" :loading="saving" @click="submit">{{
          $t('common.confirm')
        }}</ElButton>
      </template>
    </ElDialog>

    <ElDialog
      v-model="grantVisible"
      :before-close="beforeGrantClose"
      :title="grantTitle"
      width="min(560px, 94vw)"
      align-center
      :close-on-click-modal="false"
    >
      <ElAlert
        v-if="failed"
        type="error"
        :closable="false"
        :title="$t('common.session.loadFailed')"
      >
        <ElButton data-gate-action="query" type="primary" link @click="retry">{{
          $t('common.session.retry')
        }}</ElButton>
      </ElAlert>
      <p v-if="changes.added || changes.removed" role="status">{{
        $t('common.session.changes', changes)
      }}</p>
      <div v-if="!failed" v-loading="grantLoading" class="art-tree-panel" :inert="!canGrant">
        <div class="art-tree-panel__header grant-panel-header">
          <ElInput
            v-model="grantFilter"
            size="small"
            clearable
            class="grant-tree-filter"
            :placeholder="$t('pages.system.genDatasource.namePlaceholder')"
          >
            <template #prefix>
              <ArtSvgIcon icon="ri:search-line" class="grant-tree-search-icon" />
            </template>
          </ElInput>
          <div class="grant-panel-actions">
            <ElButton data-gate-action="edit" size="small" link type="primary" @click="checkAll">{{
              $t('pages.system.topMenu.selectAll')
            }}</ElButton>
            <ElButton data-gate-action="edit" size="small" link @click="clearChecked">{{
              $t('pages.system.topMenu.clearChecked')
            }}</ElButton>
            <ElButton data-gate-ignore="shell" size="small" link @click="toggleGrantExpand">{{
              grantAllExpanded
                ? $t('pages.system.menu.collapseAll')
                : $t('pages.system.menu.expandAll')
            }}</ElButton>
          </div>
          <span class="art-tree-panel__count">{{ grantCountText }}</span>
        </div>
        <div class="grant-link-bar">
          <ElSwitch
            v-model="linkNodes"
            size="small"
            :active-text="$t('pages.system.topMenu.linkNodes')"
          />
          <span class="grant-hint">{{ $t('pages.system.topMenu.linkHint') }}</span>
        </div>
        <div class="art-tree-panel__body grant-tree-body">
          <ElTree
            v-if="tree.length"
            :key="generation"
            :aria-label="$t('pages.system.menu.fields.menuName')"
            ref="treeRef"
            class="grant-tree"
            :data="tree"
            node-key="id"
            show-checkbox
            default-expand-all
            :check-strictly="!linkNodes"
            :filter-node-method="filterGrantNode"
            :props="{ label: 'menuName', children: 'children' }"
            @check="syncGrantCount"
          />
          <p v-else-if="!grantLoading" role="status">{{ $t('common.noData') }}</p>
        </div>
      </div>
      <template #footer>
        <div class="dialog-footer">
          <ElButton data-gate-ignore="shell" @click="cancelGrant">{{
            $t('common.cancel')
          }}</ElButton>
          <ElButton
            data-gate-action="edit"
            type="primary"
            :loading="granting"
            :disabled="!canGrant || !tree.length"
            @click="submitGrant"
            >{{ $t('common.confirm') }}</ElButton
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
  import {
    useGrantEditor,
    useGrantDirtyGuard
  } from '@/views/system/role/modules/role-permission-dialog.vue'
  import type { FormInstance, TreeInstance } from 'element-plus'
  import { computed, onDeactivated, reactive, ref, watch } from 'vue'
  import { useI18n } from 'vue-i18n'
  import { ElMessage, ElMessageBox } from 'element-plus'
  import ArtTableHeader from '@/components/core/tables/art-table-header/index.vue'
  import IconSelector from '@/views/system/menu/modules/icon-selector.vue'
  import {
    type MenuGrantNode,
    fetchGrantTopMenu,
    fetchRemoveTopMenu,
    fetchSaveTopMenu,
    fetchTopMenuGrant,
    fetchTopMenuHome,
    fetchTopMenuPage
  } from '@/api/top-menu'
  import { useTopMenuStore } from '@/store/modules/topMenu'
  import { hasPerm } from '@/utils/permission'

  defineOptions({ name: 'TopMenu' })

  type TopMenuRow = Awaited<ReturnType<typeof fetchTopMenuPage>>['records'][number]

  const { t } = useI18n()
  const topMenuStore = useTopMenuStore()
  const canSave = computed(() => hasPerm('sys:top-menu:save'))
  const saving = ref(false)
  const searchForm = ref({ name: '' })
  const searchItems = computed(() => [
    {
      key: 'name',
      label: t('pages.system.topMenu.searchName'),
      type: 'input',
      props: { clearable: true, placeholder: t('pages.system.topMenu.namePlaceholder') }
    }
  ])

  const editOpen = ref(false)
  const formRef = ref<FormInstance>()
  const form = reactive({ id: '', name: '', code: '', icon: '', path: '', sort: 0 })
  const dirtyGuard = useFormDirtyGuard(() => form, {
    enabled: editOpen
  })
  const { markClean, beforeClose, beginOpen, captureOpen } = useDialogSession(
    editOpen,
    dirtyGuard,
    formRef
  )
  // 表单提交由业务逻辑关闭，取消与弹窗关闭按钮共用放弃确认。
  const editVisible = computed({
    get: () => editOpen.value,
    set: (visible) => {
      if (visible) editOpen.value = true
      else
        void beforeClose(() => {
          editOpen.value = false
        })
    }
  })
  const grantVisible = ref(false)
  const grantName = ref('')
  const linkNodes = ref(false)
  const treeRef = ref<TreeInstance>()
  const grantFilter = ref('')
  const grantAllExpanded = ref(true)
  const {
    options: tree,
    checked,
    loading: grantLoading,
    failed,
    saving: granting,
    canSave: canGrant,
    changes,
    open,
    retry,
    close,
    submit: writeGrant,
    generation
  } = useGrantEditor<MenuGrantNode, string>(
    async (id) => {
      const { tree, checked } = await fetchTopMenuGrant(id)
      return { options: tree, checked }
    },
    (ids) => {
      if (!treeRef.value) throw new Error('Missing menu tree')
      treeRef.value.setCheckedKeys(ids, false)
      return treeRef.value.getCheckedKeys(false).map(String)
    }
  )
  const { beforeGrantClose, cancelGrant } = useGrantDirtyGuard(grantVisible, changes, generation)
  watch(
    grantVisible,
    (visible) => {
      if (!visible) close()
    },
    { flush: 'sync' }
  )
  onDeactivated(() => {
    grantVisible.value = false
  })
  const grantTitle = computed(() => t('pages.system.topMenu.grantTitle', { name: grantName.value }))
  const grantCountText = computed(() =>
    t('common.session.selected', { count: checked.value.length })
  )

  const syncGrantCount = (): void => {
    if (!canGrant.value || !treeRef.value) return
    const ids = treeRef.value.getCheckedKeys(false)
    const half = linkNodes.value ? treeRef.value.getHalfCheckedKeys() : []
    checked.value = [...ids, ...half].map(String)
  }
  watch(linkNodes, syncGrantCount, { flush: 'post' })

  const filterGrantNode = (value: string, data: Record<string, unknown>): boolean => {
    const keyword = value.trim().toLowerCase()
    if (!keyword) return true
    return String(data.menuName || '')
      .toLowerCase()
      .includes(keyword)
  }

  watch(grantFilter, (val) => {
    treeRef.value?.filter(val)
  })

  const columnsFactory = (): ColumnOption[] => [
    { type: 'index', label: t('table.column.index'), width: 64, fixed: 'left' },
    {
      prop: 'name',
      label: t('pages.system.topMenu.name'),
      minWidth: 150,
      fixed: 'left',
      showOverflowTooltip: true
    },
    {
      prop: 'code',
      label: t('pages.system.topMenu.code'),
      minWidth: 148,
      className: 'font-mono-code',
      showOverflowTooltip: true
    },
    {
      prop: 'path',
      label: t('pages.system.topMenu.path'),
      minWidth: 200,
      className: 'font-mono-code',
      showOverflowTooltip: true,
      useSlot: true
    },
    {
      prop: 'sort',
      label: t('pages.system.topMenu.sort'),
      width: 84,
      align: 'right',
      className: 'tabular-nums'
    },
    {
      prop: 'isMain',
      label: t('pages.system.topMenu.home'),
      width: 96,
      align: 'center',
      useSlot: true
    },
    {
      prop: 'operation',
      label: t('table.column.operation'),
      width: 248,
      fixed: 'right',
      useSlot: true
    }
  ]

  const {
    data: rows,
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
    listApi: fetchTopMenuPage,
    apiParams: { pageNum: 1, pageSize: 50 },
    urlSync: true,
    persistKey: 'sys-top-menu',
    shortcuts: true,
    columnsFactory
  })

  watch(
    () => searchParams.name,
    (name) => {
      searchForm.value.name = typeof name === 'string' ? name : ''
    },
    { immediate: true }
  )

  function handleSearch() {
    replaceSearchParams({ name: searchForm.value.name || undefined })
    return fetchData()
  }

  function resetSearch() {
    searchForm.value.name = ''
    return resetSearchParams()
  }

  const openEdit = (row?: TopMenuRow) => {
    form.id = row?.id ? String(row.id) : ''
    form.name = row?.name || ''
    form.code = row?.code || ''
    form.icon = row?.icon || ''
    form.path = row?.path || ''
    form.sort = row?.sort ?? 0
    markClean()
    editOpen.value = true
    saving.value = false
    beginOpen()
  }

  const submit = async () => {
    if (!editOpen.value || saving.value) return
    const current = captureOpen()
    if (!(await formRef.value?.validate().catch(() => false)) || !current()) return
    if (saving.value) return
    saving.value = true
    try {
      await fetchSaveTopMenu({
        id: form.id || undefined,
        name: form.name.trim(),
        code: form.code.trim(),
        icon: form.icon.trim(),
        path: form.path.trim(),
        sort: form.sort
      })
      if (!current()) return
      editOpen.value = false
      await (form.id ? refreshUpdate() : refreshCreate())
      await topMenuStore.load()
    } catch {
      /* 失败提示由请求层展示，弹窗保持打开方便修正 */
    } finally {
      if (current()) saving.value = false
    }
  }

  const setHome = async (row: TopMenuRow) => {
    if (row.isMain === 1) {
      ElMessage.info(t('pages.system.topMenu.homeHint'))
      return false
    }
    try {
      await fetchTopMenuHome(String(row.id))
      await refreshData()
      await topMenuStore.load()
      return true
    } catch {
      return false
    }
  }

  const removeRow = async (row: TopMenuRow) => {
    try {
      await ElMessageBox.confirm(
        t('pages.system.topMenu.deleteConfirm', { name: row.name }),
        t('common.tips'),
        { type: 'warning' }
      )
    } catch {
      return
    }
    try {
      await fetchRemoveTopMenu([String(row.id)])
    } catch {
      return
    }
    await refreshRemove().catch(() => undefined)
    await topMenuStore.load()
  }

  const openGrant = (row: { id?: string | number; name?: string }) => {
    if (row.id == null || row.id === '') return
    grantName.value = row.name || String(row.id)
    linkNodes.value = false
    grantFilter.value = ''
    grantAllExpanded.value = true
    grantVisible.value = true
    return open(String(row.id))
  }

  const collectIds = (nodes: readonly MenuGrantNode[], bucket: string[]) => {
    for (const node of nodes || []) {
      if (node.id != null) bucket.push(String(node.id))
      if (node.children?.length) collectIds(node.children, bucket)
    }
  }

  const checkAll = () => {
    const ids: string[] = []
    collectIds(tree.value, ids)
    treeRef.value?.setCheckedKeys(ids, false)
    syncGrantCount()
  }

  const clearChecked = () => {
    treeRef.value?.setCheckedKeys([], false)
    syncGrantCount()
  }

  const toggleGrantExpand = () => {
    const next = !grantAllExpanded.value
    grantAllExpanded.value = next
    const treeInstance = treeRef.value
    if (!treeInstance) return
    const ids: string[] = []
    collectIds(tree.value, ids)
    for (const id of ids) {
      const node = treeInstance.getNode(id)
      if (node) node.expanded = next
    }
  }

  const submitGrant = async () => {
    if (!grantVisible.value || !canGrant.value || !treeRef.value) return
    syncGrantCount()
    if (await writeGrant(grantName.value, fetchGrantTopMenu)) {
      grantVisible.value = false
      await topMenuStore.load()
    }
  }
</script>

<style scoped>
  .top-menu-page :deep(.art-table-card > .el-card__body) {
    display: flex;
    flex-direction: column;
  }

  .tm-header {
    flex-shrink: 0;
    margin-bottom: 12px;
  }

  .grant-panel-header {
    flex-wrap: wrap;
    justify-content: space-between;
  }

  .grant-tree-filter {
    flex: 1 1 150px;
    min-width: 132px;
  }

  .grant-tree-search-icon {
    font-size: 13px;
    color: var(--el-text-color-placeholder);
  }

  .grant-panel-actions {
    display: inline-flex;
    flex-shrink: 0;
    gap: 8px;
    align-items: center;
  }

  .grant-panel-actions :deep(.el-button + .el-button) {
    margin-left: 0;
  }

  .grant-link-bar {
    display: flex;
    flex-wrap: wrap;
    gap: 8px;
    align-items: center;
    justify-content: space-between;
    padding: 6px 12px;
    background-color: var(--art-surface-subtle);
    border-bottom: 1px solid var(--default-border);
  }

  .grant-hint {
    font-size: 12px;
    color: var(--el-text-color-secondary);
  }

  .grant-tree-body {
    max-height: min(380px, 48vh);
    padding-bottom: 14px;
  }
</style>
