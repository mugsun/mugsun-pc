<template>
  <div class="top-menu-page art-full-height">
    <ArtSearchBar
      v-model="searchForm"
      :items="searchItems"
      :span="6"
      :button-left-limit="0"
      @search="load"
      @reset="resetSearch"
    />
    <ElCard class="art-table-card">
      <ArtTableHeader
        :loading="loading"
        layout="refresh,size,fullscreen,settings"
        class="tm-header"
        @refresh="load"
      >
        <template #left>
          <ElButton
            data-gate-action="edit"
            v-perm="'sys:top-menu:save'"
            type="primary"
            @click="openEdit()"
            ><ArtSvgIcon icon="ri:add-line" class="btn-icon" />{{
              $t('pages.system.topMenu.add')
            }}</ElButton
          >
        </template>
      </ArtTableHeader>
      <div class="tm-table-wrap">
        <ElTable
          v-loading="loading"
          :data="rows"
          height="100%"
          :border="isBorder"
          :stripe="isZebra"
          :size="tableSize"
          :header-cell-style="headerCellStyle"
        >
          <ElTableColumn
            type="index"
            width="64"
            :fixed="narrow ? false : 'left'"
            :label="$t('table.column.index')"
          />
          <ElTableColumn
            prop="name"
            :label="$t('pages.system.topMenu.name')"
            min-width="150"
            :fixed="narrow ? false : 'left'"
            show-overflow-tooltip
          />
          <ElTableColumn
            prop="code"
            :label="$t('pages.system.topMenu.code')"
            min-width="148"
            class-name="font-mono-code"
            show-overflow-tooltip
          />
          <ElTableColumn
            prop="path"
            :label="$t('pages.system.topMenu.path')"
            min-width="200"
            class-name="font-mono-code"
            show-overflow-tooltip
          >
            <template #default="{ row }">{{ row.path || '—' }}</template>
          </ElTableColumn>
          <ElTableColumn
            prop="sort"
            :label="$t('pages.system.topMenu.sort')"
            width="84"
            align="right"
            class-name="tabular-nums"
          />
          <ElTableColumn :label="$t('pages.system.topMenu.home')" width="96" align="center">
            <template #default="{ row }">
              <ElSwitch
                :model-value="row.isMain === 1"
                :disabled="!canSave"
                :before-change="() => setHome(row)"
              />
            </template>
          </ElTableColumn>
          <ElTableColumn
            :label="$t('table.column.operation')"
            width="248"
            :fixed="narrow ? false : 'right'"
          >
            <template #default="{ row }">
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
                ><ArtSvgIcon icon="ri:edit-line" class="btn-icon" />{{
                  $t('common.edit')
                }}</ElButton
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
          </ElTableColumn>
          <template #empty>
            <span>{{ $t('pages.system.topMenu.empty') }}</span>
          </template>
        </ElTable>
      </div>
    </ElCard>

    <ElDialog
      v-model="editVisible"
      :title="form.id ? $t('pages.system.topMenu.edit') : $t('pages.system.topMenu.add')"
      width="min(480px, 94vw)"
      align-center
      :close-on-click-modal="false"
    >
      <ElForm ref="formRef" :model="form" label-width="auto">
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
            :key="generation"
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
        </div>
      </div>
      <template #footer>
        <div class="dialog-footer">
          <ElButton data-gate-ignore="shell" @click="grantVisible = false">{{
            $t('common.cancel')
          }}</ElButton>
          <ElButton
            data-gate-action="edit"
            type="primary"
            :loading="granting"
            :disabled="!canGrant"
            @click="submitGrant"
            >{{ $t('common.confirm') }}</ElButton
          >
        </div>
      </template>
    </ElDialog>
  </div>
</template>

<script setup lang="ts">
  import { useGrantEditor } from '@/views/system/role/modules/role-permission-dialog.vue'
  import type { FormInstance } from 'element-plus'
  import { computed, nextTick, onDeactivated, onMounted, reactive, ref, watch } from 'vue'
  import { storeToRefs } from 'pinia'
  import { useWindowSize } from '@vueuse/core'
  import { useI18n } from 'vue-i18n'
  import { ElMessage, ElMessageBox } from 'element-plus'
  import ArtTableHeader from '@/components/core/tables/art-table-header/index.vue'
  import { useTableStore } from '@/store/modules/table'
  import IconSelector from '@/views/system/menu/modules/icon-selector.vue'
  import {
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

  const { t } = useI18n()
  const { width: winWidth } = useWindowSize()
  const narrow = computed(() => winWidth.value <= 768)
  const { isBorder, isZebra, tableSize, isHeaderBackground } = storeToRefs(useTableStore())
  const headerCellStyle = computed(() => ({
    background: isHeaderBackground.value ? 'var(--art-table-header-bg)' : 'var(--default-box-color)'
  }))
  const topMenuStore = useTopMenuStore()
  const canSave = computed(() => hasPerm('sys:top-menu:save'))
  const loading = ref(false)
  const saving = ref(false)
  const rows = ref<any[]>([])
  const searchForm = ref({ name: '' })
  const searchItems = computed(() => [
    {
      key: 'name',
      label: t('pages.system.topMenu.searchName'),
      type: 'input',
      props: { clearable: true, placeholder: t('pages.system.topMenu.namePlaceholder') }
    }
  ])

  const editVisible = ref(false)
  const formRef = ref<FormInstance>()
  const form = reactive({ id: '', name: '', code: '', icon: '', path: '', sort: 0 })
  const grantVisible = ref(false)
  const grantName = ref('')
  const linkNodes = ref(false)
  const treeRef = ref<any>()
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
  } = useGrantEditor<Record<string, unknown>, string>(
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

  const filterGrantNode = (value: string, data: Record<string, any>): boolean => {
    const keyword = value.trim().toLowerCase()
    if (!keyword) return true
    return String(data.menuName || '')
      .toLowerCase()
      .includes(keyword)
  }

  watch(grantFilter, (val) => {
    treeRef.value?.filter(val)
  })

  const load = async () => {
    loading.value = true
    try {
      const page = await fetchTopMenuPage({
        pageNum: 1,
        pageSize: 50,
        name: searchForm.value.name || undefined
      })
      rows.value = page?.records || []
    } finally {
      loading.value = false
    }
  }

  const resetSearch = () => {
    searchForm.value.name = ''
    load()
  }

  const openEdit = (row?: any) => {
    form.id = row?.id ? String(row.id) : ''
    form.name = row?.name || ''
    form.code = row?.code || ''
    form.icon = row?.icon || ''
    form.path = row?.path || ''
    form.sort = row?.sort ?? 0
    editVisible.value = true
    nextTick(() => formRef.value?.clearValidate())
  }

  const submit = async () => {
    if (!(await formRef.value?.validate().catch(() => false))) return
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
      editVisible.value = false
      await load()
      await topMenuStore.load()
    } catch {
      /* 失败提示由请求层展示，弹窗保持打开方便修正 */
    } finally {
      saving.value = false
    }
  }

  const setHome = async (row: any) => {
    if (row.isMain === 1) {
      ElMessage.info(t('pages.system.topMenu.homeHint'))
      return false
    }
    try {
      await fetchTopMenuHome(String(row.id))
      await load()
      await topMenuStore.load()
      return true
    } catch {
      return false
    }
  }

  const removeRow = async (row: any) => {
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
    await load()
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

  const collectIds = (nodes: any[], bucket: string[]) => {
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
    const nodesMap = treeRef.value?.store?.nodesMap || {}
    Object.values(nodesMap).forEach((node: any) => {
      node.expanded = next
    })
  }

  const submitGrant = async () => {
    if (!grantVisible.value || !canGrant.value || !treeRef.value) return
    syncGrantCount()
    if (await writeGrant(grantName.value, fetchGrantTopMenu)) {
      grantVisible.value = false
      await topMenuStore.load()
    }
  }

  onMounted(load)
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

  .tm-table-wrap {
    flex: 1;
    min-height: 0;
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
