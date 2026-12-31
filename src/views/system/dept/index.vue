<!-- 部门管理页面（树形 CRUD） -->
<template>
  <div class="dept-page art-full-height">
    <!-- 查询栏：按名称过滤（命中节点及其祖先保留），重置回全树 -->
    <ArtSearchBar
      v-model="searchForm"
      :items="searchItems"
      :span="6"
      :button-left-limit="0"
      @search="expandMatches"
      @reset="handleResetSearch"
    />
    <ElCard class="art-table-card">
      <ArtTableHeader
        :loading="loading"
        layout="refresh,size,fullscreen,settings"
        class="dept-header"
        @refresh="reloadAll"
      >
        <template #left>
          <ElButton
            data-gate-action="create"
            type="primary"
            v-perm="'sys:dept:save'"
            @click="showDialog('add')"
            v-ripple
            ><ArtSvgIcon icon="ri:add-line" class="btn-icon" />{{
              $t('pages.system.dept.addDept')
            }}</ElButton
          >
          <ElButton
            data-gate-action="delete"
            v-perm="'sys:dept:remove'"
            type="danger"
            :disabled="!selectedRows.length"
            plain
            @click="deleteSelected"
            v-ripple
            ><ArtSvgIcon icon="ri:delete-bin-line" class="btn-icon" />{{
              $t('pages.system.dept.deleteSelectedBtn')
            }}</ElButton
          >
        </template>
      </ArtTableHeader>

      <div class="dept-controls">
        <span>{{ $t('c6OrgDict.dept.expand') }}</span>
        <ElRadioGroup v-model="expandLevel" size="small" :aria-label="$t('c6OrgDict.dept.expand')">
          <ElRadioButton :value="1">1</ElRadioButton>
          <ElRadioButton :value="2">2</ElRadioButton>
          <ElRadioButton value="all">{{ $t('c6OrgDict.dept.all') }}</ElRadioButton>
        </ElRadioGroup>
        <ElButton
          v-if="searched"
          link
          type="primary"
          data-gate-action="query"
          @click="handleResetSearch"
        >
          <ArtSvgIcon icon="ri:close-line" class="btn-icon" />
          {{ $t('c6OrgDict.dept.reset') }}
        </ElButton>
      </div>
      <ElAlert
        v-if="failed"
        type="error"
        :closable="false"
        :title="$t('common.session.loadFailed')"
      >
        <ElButton link data-gate-action="query" @click="reloadAll">{{
          $t('common.session.retry')
        }}</ElButton>
      </ElAlert>

      <!-- 树表为自由增长内容：art-table-card 卡片体是 height:100%+overflow:hidden 裁剪，
           内部须自备滚动，否则矮视口下深层节点被切断且不可达（同 track/user 修法） -->
      <div v-loading="loading" class="dept-table-wrap">
        <ElTable
          ref="tableRef"
          :data="visibleTree"
          height="100%"
          row-key="id"
          :expand-row-keys="expandedKeys"
          :border="isBorder"
          :stripe="isZebra"
          :size="tableSize"
          :header-cell-style="headerCellStyle"
          @selection-change="onSelectionChange"
        >
          <template #empty>
            <span v-if="!loading && !failed" role="status">{{ emptyText }}</span>
            <span v-else aria-hidden="true"></span>
          </template>
          <ElTableColumn type="selection" width="44" :fixed="narrow ? false : 'left'" />
          <ElTableColumn
            prop="deptName"
            :label="$t('pages.system.dept.fields.deptName')"
            min-width="156"
            :fixed="narrow ? false : 'left'"
            show-overflow-tooltip
          />
          <ElTableColumn
            prop="fullName"
            :label="$t('pages.system.dept.fields.fullName')"
            min-width="124"
            show-overflow-tooltip
          />
          <ElTableColumn :label="$t('pages.system.dept.fields.category')" width="80">
            <template v-slot:default="{ row }">{{ categoryLabel(row.category) }}</template>
          </ElTableColumn>
          <ElTableColumn
            :label="$t('pages.system.dept.fields.leader')"
            min-width="84"
            show-overflow-tooltip
          >
            <template v-slot:default="{ row }">{{ row.leaderName || '—' }}</template>
          </ElTableColumn>
          <ElTableColumn
            prop="sort"
            :label="$t('pages.system.dept.fields.sort')"
            width="64"
            align="right"
          />
          <ElTableColumn
            prop="createTime"
            :label="$t('pages.system.dept.fields.createTime')"
            width="168"
            class-name="tabular-nums"
          >
            <template v-slot:default="{ row }">{{ formatTableTime(row.createTime) }}</template>
          </ElTableColumn>
          <ElTableColumn
            :label="$t('pages.system.dept.fields.operation')"
            width="216"
            :fixed="narrow ? false : 'right'"
          >
            <template v-slot:default="{ row }">
              <ElButton
                data-gate-action="create"
                v-perm="'sys:dept:save'"
                link
                type="primary"
                @click="showDialog('add', row)"
                ><ArtSvgIcon icon="ri:add-line" class="btn-icon" />{{
                  $t('pages.system.dept.addChild')
                }}</ElButton
              >
              <ElButton
                data-gate-action="edit"
                v-perm="'sys:dept:save'"
                link
                type="primary"
                @click="showDialog('edit', row)"
                ><ArtSvgIcon icon="ri:edit-line" class="btn-icon" />{{
                  $t('pages.system.dept.edit')
                }}</ElButton
              >
              <ElButton
                data-gate-action="delete"
                v-perm="'sys:dept:remove'"
                link
                type="danger"
                @click="deleteRow(row)"
                ><ArtSvgIcon icon="ri:delete-bin-line" class="btn-icon" />{{
                  $t('pages.system.dept.delete')
                }}</ElButton
              >
            </template>
          </ElTableColumn>
        </ElTable>
      </div>

      <DeptDialog
        v-model:visible="dialogVisible"
        :type="dialogType"
        :dept-data="currentData"
        :dept-options="deptOptions"
        :leader-options="leaderOptions"
        :saving="dialogSaving"
        @submit="handleDialogSubmit"
      />
    </ElCard>
  </div>
</template>

<script setup lang="ts">
  import { computed, ref, onMounted, watch } from 'vue'
  import { storeToRefs } from 'pinia'
  import { useWindowSize } from '@vueuse/core'
  import { useI18n } from 'vue-i18n'
  import ArtSearchBar from '@/components/core/forms/art-search-bar/index.vue'
  import ArtTableHeader from '@/components/core/tables/art-table-header/index.vue'
  import { useTableStore } from '@/store/modules/table'
  import {
    fetchDeptTree,
    fetchDeptSelect,
    fetchDeptLeaders,
    fetchSaveDept,
    fetchRemoveDept
  } from '@/api/system-manage'
  import DeptDialog from './modules/dept-dialog.vue'
  import { ElMessage, type TableInstance } from 'element-plus'
  import { confirmDangerAction } from '@/utils/ui/confirmDanger'
  import {
    analyzeDeptDeleteImpact,
    collectExpandedKeysByLevel,
    filterDeptTreeWithAncestors,
    selectedDeptRoots,
    type DeptForm,
    type DeptNode,
    type ExpandLevel
  } from './deptTreeUtils'
  import { DialogType } from '@/types'
  import { formatTableTime } from '@/utils/date'

  defineOptions({ name: 'Dept' })

  const { t } = useI18n()
  const { width: winWidth } = useWindowSize()
  const narrow = computed(() => winWidth.value <= 768)
  const { isBorder, isZebra, tableSize, isHeaderBackground } = storeToRefs(useTableStore())
  const headerCellStyle = computed(() => ({
    background: isHeaderBackground.value ? 'var(--art-table-header-bg)' : 'var(--default-box-color)'
  }))

  // ===== 查询栏 =====
  const tableRef = ref<TableInstance>()
  const selectedRows = ref<DeptNode[]>([])
  const searchForm = ref({
    deptName: '',
    fullName: ''
  })
  const categoryOptions = computed(() => [
    { label: t('pages.system.dept.categoryCompany'), value: 'company' },
    { label: t('pages.system.dept.categoryDept'), value: 'dept' },
    { label: t('pages.system.dept.categoryTeam'), value: 'team' }
  ])
  const searchItems = computed(() => [
    {
      key: 'deptName',
      label: t('pages.system.dept.fields.deptName'),
      type: 'input',
      props: { placeholder: t('pages.system.dept.placeholder.deptName'), clearable: true }
    },
    {
      key: 'fullName',
      label: t('pages.system.dept.fields.fullName'),
      type: 'input',
      props: { placeholder: t('pages.system.dept.placeholder.fullName'), clearable: true }
    }
  ])
  const searched = computed(
    () => !!searchForm.value.deptName?.trim() || !!searchForm.value.fullName?.trim()
  )
  const emptyText = computed(() =>
    searched.value ? t('pages.system.dept.emptySearch') : t('pages.system.dept.emptyList')
  )
  const categoryLabel = (value: string) =>
    categoryOptions.value.find((item) => item.value === value)?.label || '—'

  const treeData = ref<DeptNode[]>([])
  const deptOptions = ref<Array<{ label: string; value: string }>>([])
  const leaderOptions = ref<Array<{ label: string; value: string }>>([])
  const loading = ref(true)
  const dialogType = ref<DialogType>('add')
  const dialogVisible = ref(false)
  const currentData = ref<DeptNode>({})
  const dialogSaving = ref(false)

  const failed = ref(false)
  const expandLevel = ref<ExpandLevel>('all')
  const visibleTree = computed(() =>
    filterDeptTreeWithAncestors(
      treeData.value,
      searchForm.value.deptName ?? '',
      searchForm.value.fullName ?? ''
    )
  )
  const expandedKeys = computed(() =>
    collectExpandedKeysByLevel(visibleTree.value, expandLevel.value).map(String)
  )
  const expandMatches = () => {
    if (searched.value) expandLevel.value = 'all'
  }
  watch(visibleTree, () => {
    tableRef.value?.clearSelection()
    selectedRows.value = []
    expandMatches()
  })

  let optionsSeq = 0
  const loadOptions = async (): Promise<void> => {
    const seq = ++optionsSeq
    const [depts, leaders] = await Promise.all([
      fetchDeptSelect().catch(() => []),
      fetchDeptLeaders().catch(() => [])
    ])
    if (seq !== optionsSeq) return
    deptOptions.value = depts || []
    leaderOptions.value = leaders || []
  }

  let loadSeq = 0
  const loadData = async (): Promise<void> => {
    const seq = ++loadSeq
    loading.value = true
    failed.value = false
    try {
      const tree = await fetchDeptTree()
      if (seq === loadSeq) treeData.value = tree || []
    } catch {
      if (seq === loadSeq) failed.value = true
    } finally {
      if (seq === loadSeq) loading.value = false
    }
  }

  const reloadAll = async (): Promise<void> => {
    await Promise.all([loadData(), loadOptions()])
  }

  onMounted(reloadAll)

  const handleResetSearch = () => {
    searchForm.value = { deptName: '', fullName: '' }
  }

  let editSeq = 0
  const showDialog = (type: DialogType, row?: DeptNode): void => {
    editSeq++
    dialogSaving.value = false
    dialogType.value = type
    currentData.value = type === 'add' ? { parentId: row?.id ?? 0 } : { ...row }
    dialogVisible.value = true
  }

  const onSelectionChange = (rows: DeptNode[]): void => {
    selectedRows.value = rows
  }

  const deleteRow = (row: DeptNode) => removeDepts([row])
  const deleteSelected = () => removeDepts(selectedRows.value)
  const removeDepts = async (rows: DeptNode[]) => {
    const ids = rows.flatMap((row) => (row.id == null ? [] : [row.id]))
    if (!ids.length || ids.length !== rows.length) {
      ElMessage.warning(t('pages.system.dept.deleteEmpty'))
      return
    }
    const roots = selectedDeptRoots(treeData.value, new Set(ids.map(String)))
    const impacts = roots.map(analyzeDeptDeleteImpact)
    const descendants = impacts.flatMap((impact) => impact.descendantNames)
    const known = impacts.reduce((sum, impact) => sum + impact.memberCount, 0)
    const unknown = impacts.reduce((sum, impact) => sum + impact.unknownCount, 0)
    const names = rows.map((row) => row.deptName || row.fullName || String(row.id))
    const description = [
      t('c6OrgDict.dept.impact', {
        count: ids.length,
        names: names.join(', '),
        children: descendants.length
      }),
      descendants.length
        ? t('c6OrgDict.dept.children', { names: descendants.slice(0, 5).join(', ') })
        : '',
      t('c6OrgDict.dept.members', { count: known }),
      unknown ? t('c6OrgDict.dept.unknown', { count: unknown }) : ''
    ]
      .filter(Boolean)
      .join(' ')
    if (
      !(await confirmDangerAction({
        title: t('pages.system.dept.deleteDept'),
        description,
        expectedText: ids.length === 1 ? names[0] : `DELETE ${ids.length}`
      }))
    )
      return
    try {
      await fetchRemoveDept(ids)
      ElMessage.success(t('pages.system.dept.deleteSuccess'))
      await reloadAll()
    } catch {
      // The server remains authoritative for dependencies.
    }
  }

  const handleDialogSubmit = async (form: DeptForm): Promise<void> => {
    if (!dialogVisible.value || dialogSaving.value) return
    const seq = editSeq
    dialogSaving.value = true
    try {
      await fetchSaveDept(form)
      if (seq !== editSeq) return
      dialogVisible.value = false
      ElMessage.success(t('pages.system.dept.saveSuccess'))
      reloadAll()
    } catch {
      /* 失败提示由请求层展示，弹窗保持打开方便修正 */
    } finally {
      if (seq === editSeq) dialogSaving.value = false
    }
  }
</script>

<style scoped>
  /* 卡片体改为纵向 flex，树表滚动区占满剩余高度（滚动区见模板注释） */
  .dept-page :deep(.art-table-card > .el-card__body) {
    display: flex;
    flex-direction: column;
  }

  .dept-controls {
    display: flex;
    flex-wrap: wrap;
    gap: 8px;
    align-items: center;
    margin-bottom: 12px;
    color: var(--el-text-color-regular);
  }

  .dept-header {
    flex-shrink: 0;
    margin-bottom: 12px;
  }

  .dept-table-wrap {
    flex: 1;
    min-height: 0;
    overflow-y: auto;
  }
</style>
