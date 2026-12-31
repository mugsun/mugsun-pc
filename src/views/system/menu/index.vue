<!-- 菜单管理页面（树形 CRUD） -->
<template>
  <div class="menu-page art-full-height">
    <!-- 查询栏：菜单名称模糊 + 是否隐藏（sys_menu 无 status 字段，状态过滤对应隐藏位） -->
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
        :loading="loading"
        layout="refresh,size,fullscreen,settings"
        class="menu-header"
        @refresh="loadData"
      >
        <template #left>
          <ElButton
            data-gate-action="create"
            type="primary"
            v-perm="'sys:menu:save'"
            @click="showDialog('add')"
            v-ripple
            ><ArtSvgIcon icon="ri:add-line" class="btn-icon" />{{
              $t('pages.system.menu.addMenu')
            }}</ElButton
          >
          <ElButton
            data-gate-action="delete"
            v-perm="'sys:menu:remove'"
            type="danger"
            :disabled="!selectedRows.length"
            plain
            @click="deleteSelected"
            ><ArtSvgIcon icon="ri:delete-bin-line" class="btn-icon" />{{
              $t('pages.system.menu.deleteSelectedBtn')
            }}</ElButton
          >
          <ElButton data-gate-action="query" @click="toggleExpandAll"
            ><ArtSvgIcon icon="ri:arrow-up-down-fill" class="btn-icon" />{{
              expandAll ? $t('pages.system.menu.collapseAll') : $t('pages.system.menu.expandAll')
            }}</ElButton
          >
        </template>
      </ArtTableHeader>
      <div class="menu-audit" data-testid="menu-perm-audit-bar">
        <ElInput
          v-model="quickSearch"
          class="menu-quick-search"
          clearable
          :placeholder="t('c5RbacTenant.menu.search')"
          :aria-label="t('c5RbacTenant.menu.search')"
        />
        <span role="status">{{ t('c5RbacTenant.menu.matches', { count: filtered.count }) }}</span>
        <ElTag :type="audit.duplicates.size ? 'warning' : 'success'">
          {{ t('c5RbacTenant.menu.duplicates', { count: audit.duplicates.size }) }}
        </ElTag>
        <ElTag :type="audit.missing.size ? 'warning' : 'success'">
          {{ t('c5RbacTenant.menu.missing', { count: audit.missing.size }) }}
        </ElTag>
        <ElButton
          v-if="audit.issues.size || auditOnly"
          size="small"
          data-gate-action="toggle"
          :aria-pressed="auditOnly"
          :type="auditOnly ? 'warning' : 'default'"
          @click="toggleAuditOnly"
          >{{ t('c5RbacTenant.menu.only') }}</ElButton
        >
      </div>

      <!-- 树表为自由增长内容：art-table-card 卡片体是 height:100%+overflow:hidden 裁剪，
           内部须自备滚动，否则矮视口下深层节点被切断且不可达（同 track/user 修法） -->
      <div v-loading="loading" class="menu-table-wrap">
        <ElTable
          ref="tableRef"
          :key="tableKey"
          :data="visibleTree"
          height="100%"
          row-key="id"
          :default-expand-all="expandAll"
          :border="isBorder"
          :stripe="isZebra"
          :size="tableSize"
          :header-cell-style="headerCellStyle"
          @selection-change="onSelectionChange"
        >
          <template #empty>
            <span v-if="!loading">{{ emptyText }}</span>
            <span v-else aria-hidden="true"></span>
          </template>
          <ElTableColumn type="selection" width="48" :fixed="narrow ? false : 'left'" />
          <ElTableColumn
            prop="menuName"
            :label="$t('pages.system.menu.fields.menuName')"
            min-width="220"
            :fixed="narrow ? false : 'left'"
            show-overflow-tooltip
          />
          <ElTableColumn :label="$t('pages.system.menu.fields.icon')" width="68" align="center">
            <template #default="{ row }">
              <span v-if="row.icon" class="menu-icon" :data-icon="row.icon">
                <ArtSvgIcon :icon="row.icon" class="text-lg" />
              </span>
              <span v-else>—</span>
            </template>
          </ElTableColumn>
          <ElTableColumn :label="$t('pages.system.menu.fields.type')" width="84">
            <template #default="{ row }">{{ TYPE_LABELS[row.menuType] ?? row.menuType }}</template>
          </ElTableColumn>
          <ElTableColumn
            prop="path"
            :label="$t('pages.system.menu.fields.path')"
            min-width="200"
            class-name="font-mono-code"
            show-overflow-tooltip
          />
          <ElTableColumn
            prop="permission"
            :label="$t('pages.system.menu.fields.permission')"
            min-width="200"
            class-name="font-mono-code"
            show-overflow-tooltip
          >
            <template #default="{ row }">
              {{ permissionCode(row) }}
              <ElTag v-if="audit.duplicateIds.has(String(row.id))" size="small" type="warning">
                {{ t('c5RbacTenant.menu.duplicate') }}
              </ElTag>
              <ElTag v-else-if="audit.missing.has(String(row.id))" size="small" type="danger">
                {{ t('c5RbacTenant.menu.empty') }}
              </ElTag>
            </template>
          </ElTableColumn>
          <ElTableColumn
            prop="sort"
            :label="$t('pages.system.menu.fields.sort')"
            width="76"
            align="center"
          />
          <ElTableColumn :label="$t('pages.system.menu.fields.isHide')" width="92" align="center">
            <template #default="{ row }">
              <ElTag :type="row.isHide === 1 ? 'danger' : 'success'">
                {{
                  row.isHide === 1
                    ? $t('pages.system.menu.hideStatus.hide')
                    : $t('pages.system.menu.hideStatus.show')
                }}
              </ElTag>
            </template>
          </ElTableColumn>
          <ElTableColumn
            :label="$t('pages.system.menu.fields.isKeepAlive')"
            width="88"
            align="center"
          >
            <template #default="{ row }">
              <ElTag :type="row.isKeepAlive === 1 ? 'success' : 'info'">
                {{
                  row.isKeepAlive === 1 ? $t('pages.system.menu.yes') : $t('pages.system.menu.no')
                }}
              </ElTag>
            </template>
          </ElTableColumn>
          <ElTableColumn
            :label="$t('pages.system.menu.fields.isExternal')"
            width="88"
            align="center"
          >
            <template #default="{ row }">
              <ElTag :type="row.isExternal === 1 ? 'warning' : 'info'">
                {{
                  row.isExternal === 1 ? $t('pages.system.menu.yes') : $t('pages.system.menu.no')
                }}
              </ElTag>
            </template>
          </ElTableColumn>
          <ElTableColumn
            :label="$t('pages.system.menu.fields.operation')"
            width="248"
            :fixed="narrow ? false : 'right'"
          >
            <template #default="{ row }">
              <ElButton
                data-gate-action="create"
                v-perm="'sys:menu:save'"
                link
                type="primary"
                @click="showDialog('add', row)"
                ><ArtSvgIcon icon="ri:add-line" class="btn-icon" />{{
                  $t('pages.system.menu.addChild')
                }}</ElButton
              >
              <ElButton
                data-gate-action="edit"
                v-perm="'sys:menu:save'"
                link
                type="primary"
                @click="showDialog('edit', row)"
                ><ArtSvgIcon icon="ri:edit-line" class="btn-icon" />{{
                  $t('pages.system.menu.edit')
                }}</ElButton
              >
              <ElButton
                data-gate-action="delete"
                v-perm="'sys:menu:remove'"
                link
                type="danger"
                @click="deleteRow(row)"
                ><ArtSvgIcon icon="ri:delete-bin-line" class="btn-icon" />{{
                  $t('pages.system.menu.delete')
                }}</ElButton
              >
            </template>
          </ElTableColumn>
        </ElTable>
      </div>

      <MenuDialog
        v-model:visible="dialogVisible"
        :type="dialogType"
        :menu-data="currentData"
        :menu-tree="fullTreeData"
        :saving="dialogSaving"
        @submit="handleDialogSubmit"
      />
    </ElCard>
  </div>
</template>

<script setup lang="ts">
  import { computed, ref, onMounted, watch } from 'vue'
  import {
    auditPermissions,
    filterMenuTree,
    permissionCode,
    type MenuNode
  } from './modules/menuWorkbenchUtils'
  import { storeToRefs } from 'pinia'
  import { useWindowSize } from '@vueuse/core'
  import { useI18n } from 'vue-i18n'
  import { useDeleteConfirmation } from '../shared/useDeleteConfirmation'
  import ArtSearchBar from '@/components/core/forms/art-search-bar/index.vue'
  import ArtTableHeader from '@/components/core/tables/art-table-header/index.vue'
  import ArtSvgIcon from '@/components/core/base/art-svg-icon/index.vue'
  import { useTableStore } from '@/store/modules/table'
  import { fetchMenuTree, type MenuTreeNode, type MenuTreeQuery } from '@/api/menu'
  import { fetchSaveMenu, fetchRemoveMenu } from '@/api/system-manage'
  import MenuDialog from './modules/menu-dialog.vue'
  import type { MenuForm } from './modules/menuWorkbenchUtils'
  import { ElMessage } from 'element-plus'
  import { DialogType } from '@/types'

  defineOptions({ name: 'Menus' })

  const { t } = useI18n()
  type ManagedMenuNode = Omit<MenuNode, 'children'> & { children?: ManagedMenuNode[] }
  type MenuRowInput = Partial<ManagedMenuNode>
  const { width: winWidth } = useWindowSize()
  const narrow = computed(() => winWidth.value <= 768)
  const { isBorder, isZebra, tableSize, isHeaderBackground } = storeToRefs(useTableStore())
  const headerCellStyle = computed(() => ({
    background: isHeaderBackground.value ? 'var(--art-table-header-bg)' : 'var(--default-box-color)'
  }))

  const TYPE_LABELS = computed<Record<string, string>>(() => ({
    M: t('pages.system.menu.type.directory'),
    C: t('pages.system.menu.type.menu'),
    F: t('pages.system.menu.type.button')
  }))

  // ===== 查询栏 =====
  const searchForm = ref({
    menuName: '',
    isHide: undefined as number | undefined
  })
  const searchItems = computed(() => [
    {
      key: 'menuName',
      label: t('pages.system.menu.fields.menuName'),
      type: 'input',
      props: { placeholder: t('pages.system.menu.placeholder.menuName'), clearable: true }
    },
    {
      key: 'isHide',
      label: t('pages.system.menu.fields.isHideForm'),
      type: 'select',
      props: {
        placeholder: t('pages.system.menu.placeholder.isHide'),
        clearable: true,
        options: [
          { label: t('pages.system.menu.hideStatus.show'), value: 0 },
          { label: t('pages.system.menu.hideStatus.hide'), value: 1 }
        ]
      }
    }
  ])

  const tableRef = ref()
  const expandAll = ref(true)
  const tableKey = ref(0)
  const treeData = ref<ManagedMenuNode[]>([])
  /** 全量未过滤菜单树：供新增/编辑弹窗的上级菜单选择，避免搜索后编辑把 parentId 展示成原始 19 位雪花 ID */
  const fullTreeData = ref<ManagedMenuNode[]>([])
  const loading = ref(true)
  let loadSeq = 0
  const selectedRows = ref<ManagedMenuNode[]>([])
  const filtering = ref(false)
  const quickSearch = ref('')
  const auditOnly = ref(false)
  const toggleAuditOnly = () => {
    auditOnly.value = !auditOnly.value
  }
  const audit = computed(() => auditPermissions(fullTreeData.value))
  const filtered = computed(() =>
    filterMenuTree(
      treeData.value,
      quickSearch.value,
      auditOnly.value ? audit.value.issues : undefined
    )
  )
  const visibleTree = computed(() =>
    quickSearch.value.trim() || auditOnly.value ? filtered.value.nodes : treeData.value
  )
  watch([quickSearch, auditOnly], () => {
    selectedRows.value = []
    if (quickSearch.value.trim() || auditOnly.value) expandAll.value = true
    tableKey.value++
  })
  watch(
    () => audit.value.issues.size,
    (size) => {
      if (!size) auditOnly.value = false
    }
  )
  const emptyText = computed(() =>
    filtering.value || quickSearch.value.trim() || auditOnly.value
      ? t('pages.system.menu.emptySearch')
      : t('pages.system.menu.emptyList')
  )
  const dialogType = ref<DialogType>('add')
  const dialogVisible = ref(false)
  const currentData = ref<Partial<MenuForm>>({})
  const dialogSaving = ref(false)

  const toggleExpandAll = (): void => {
    expandAll.value = !expandAll.value
    tableKey.value += 1
  }

  const loadData = async (refreshFullTree = false): Promise<void> => {
    // 仅携带已填条件（空值不下发，后端按非空拼条件）
    const seq = ++loadSeq
    const params: MenuTreeQuery = {}
    if (searchForm.value.menuName) params.menuName = searchForm.value.menuName
    if (searchForm.value.isHide !== undefined && searchForm.value.isHide !== null) {
      params.isHide = searchForm.value.isHide
    }
    const isUnfiltered = Object.keys(params).length === 0
    loading.value = true
    try {
      const list = (await fetchMenuTree(params)) || []
      if (seq !== loadSeq) return
      const normalize = (nodes: MenuTreeNode[]): ManagedMenuNode[] =>
        nodes.flatMap((node) =>
          node.id == null
            ? []
            : [
                {
                  ...node,
                  id: node.id,
                  children: node.children ? normalize(node.children) : undefined
                }
              ]
        )
      const normalized = normalize(list)
      treeData.value = normalized
      if (isUnfiltered) {
        fullTreeData.value = normalized
      } else if (refreshFullTree || !fullTreeData.value.length) {
        const fullTree = await fetchMenuTree()
        if (seq !== loadSeq) return
        fullTreeData.value = normalize(fullTree || [])
      }
      tableRef.value?.clearSelection?.()
    } finally {
      if (seq === loadSeq) loading.value = false
    }
  }

  onMounted(loadData)

  const handleSearch = (): void => {
    filtering.value = !!(searchForm.value.menuName || searchForm.value.isHide !== undefined)
    loadData()
  }

  const handleResetSearch = (): void => {
    quickSearch.value = ''
    auditOnly.value = false
    filtering.value = false
    searchForm.value = { menuName: '', isHide: undefined }
    loadData()
  }

  const onSelectionChange = (rows: ManagedMenuNode[]): void => {
    selectedRows.value = rows || []
  }

  let editSeq = 0
  const showDialog = (type: DialogType, row?: MenuRowInput): void => {
    editSeq++
    dialogSaving.value = false
    dialogType.value = type
    currentData.value =
      type === 'add' ? { parentId: row?.id ?? 0 } : row ? (row as Partial<MenuForm>) : {}
    dialogVisible.value = true
  }

  const confirmRemoval = useDeleteConfirmation('pages.system.menu.deleteMenu')
  const afterRemove = () => {
    ElMessage.success(t('pages.system.menu.deleteSuccess'))
    selectedRows.value = []
    return loadData(true)
  }

  const deleteRow = ({ id, menuName }: MenuRowInput): void => {
    if (id == null) return
    void confirmRemoval(
      t('pages.system.menu.deleteConfirm', { name: menuName }),
      () => fetchRemoveMenu(id),
      afterRemove
    )
  }

  const deleteSelected = (): void => {
    const ids = selectedRows.value.map((row) => row.id)
    if (!ids.length) {
      ElMessage.warning(t('pages.system.menu.deleteEmpty'))
      return
    }
    void confirmRemoval(
      t('pages.system.menu.deleteBatchConfirm', { count: ids.length }),
      () => fetchRemoveMenu(ids),
      afterRemove
    )
  }

  const handleDialogSubmit = async (form: MenuForm): Promise<void> => {
    if (!dialogVisible.value || dialogSaving.value) return
    const seq = editSeq
    dialogSaving.value = true
    try {
      await fetchSaveMenu(form)
      if (seq !== editSeq) return
      dialogVisible.value = false
      ElMessage.success(t('pages.system.menu.saveSuccess'))
      loadData(true)
    } catch {
      /* 失败提示由请求层展示，弹窗保持打开方便修正 */
    } finally {
      if (seq === editSeq) dialogSaving.value = false
    }
  }
</script>

<style scoped>
  /* 卡片体改为纵向 flex，树表滚动区占满剩余高度（滚动区见模板注释） */
  .menu-page :deep(.art-table-card > .el-card__body) {
    display: flex;
    flex-direction: column;
  }

  .menu-header {
    flex-shrink: 0;
    margin-bottom: 12px;
  }

  .menu-table-wrap {
    flex: 1;
    min-height: 0;
    overflow-y: auto;
  }

  .menu-audit {
    display: flex;
    flex-wrap: wrap;
    gap: 8px;
    align-items: center;
    padding-block: 6px 12px;
    font-size: 13px;
    color: var(--el-text-color-secondary);
  }

  .menu-quick-search {
    flex: 1 1 240px;
    min-width: 0;
    max-width: 400px;
  }
</style>
