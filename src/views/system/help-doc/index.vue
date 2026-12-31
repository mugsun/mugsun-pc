<!-- 帮助文档管理：目录树 + 文档(富文本) + 页面绑定 -->
<template>
  <div class="help-doc-page art-full-height">
    <ElRow :gutter="12" class="help-row">
      <!-- 左：目录树 -->
      <ElCol :xs="24" :md="10">
        <ElCard class="art-table-card" shadow="never">
          <div class="panel-toolbar">
            <span class="panel-title">{{ $t('pages.system.helpDoc.catalogTitle') }}</span>
            <ElButton
              data-gate-action="create"
              type="primary"
              v-perm="'sys:help:manage'"
              @click="showCatalogDialog('add')"
              ><ArtSvgIcon icon="ri:add-line" class="btn-icon" />{{
                $t('pages.system.helpDoc.addCatalog')
              }}</ElButton
            >
          </div>
          <ElTable
            ref="catalogTableRef"
            v-loading="catalogLoading"
            :data="catalogTree"
            row-key="id"
            default-expand-all
            highlight-current-row
            :empty-text="$t('pages.system.helpDoc.emptyCatalog')"
            @current-change="onCatalogSelect"
          >
            <ElTableColumn
              prop="name"
              :label="$t('pages.system.helpDoc.catalogName')"
              min-width="136"
              :fixed="narrow ? false : 'left'"
              show-overflow-tooltip
            />
            <ElTableColumn
              prop="sort"
              :label="$t('pages.system.helpDoc.sort')"
              width="60"
              align="right"
              class-name="tabular-nums"
            />
            <ElTableColumn
              :label="$t('pages.system.helpDoc.colOperation')"
              width="112"
              :fixed="narrow ? false : 'right'"
            >
              <template #default="{ row }">
                <div class="help-row-ops" @click.stop>
                  <ElButton
                    data-gate-action="edit"
                    v-perm="'sys:help:manage'"
                    link
                    type="primary"
                    size="small"
                    @click.stop="showCatalogDialog('edit', row)"
                    ><ArtSvgIcon icon="ri:edit-line" class="btn-icon" />{{
                      $t('pages.system.helpDoc.edit')
                    }}</ElButton
                  >
                  <ArtButtonMore
                    :list="getCatalogMoreItems()"
                    @click="(item) => handleCatalogMore(item, row)"
                  />
                </div>
              </template>
            </ElTableColumn>
          </ElTable>
        </ElCard>
      </ElCol>

      <!-- 右：文档 -->
      <ElCol :xs="24" :md="14">
        <ElCard class="art-table-card" shadow="never">
          <ArtTableHeader
            v-model:columns="columnChecks"
            :loading="loading"
            layout="refresh,size,fullscreen,columns,settings"
            @refresh="refreshData"
          >
            <template #left>
              <div class="panel-toolbar">
                <span class="panel-title">
                  {{
                    selectedCatalog
                      ? $t('pages.system.helpDoc.docListTitle', { name: selectedCatalog.name })
                      : $t('pages.system.helpDoc.docListEmpty')
                  }}
                </span>
                <div class="doc-actions">
                  <ElInput
                    type="search"
                    v-model="keyword"
                    clearable
                    class="doc-search"
                    :disabled="!selectedCatalog"
                    :placeholder="$t('pages.system.helpDoc.searchPlaceholder')"
                    @keyup.enter="search"
                    @clear="resetSearch"
                  />
                  <ElButton
                    data-gate-action="query"
                    type="primary"
                    plain
                    :disabled="!selectedCatalog"
                    @click="search"
                    ><ArtSvgIcon icon="ri:search-line" class="btn-icon" />{{
                      $t('pages.system.helpDoc.search')
                    }}</ElButton
                  >
                  <ElButton
                    data-gate-action="query"
                    :disabled="!selectedCatalog"
                    @click="resetSearch"
                    >{{ $t('common.reset') }}</ElButton
                  >
                  <ElButton
                    data-gate-action="create"
                    v-perm="'sys:help:manage'"
                    type="primary"
                    :disabled="!selectedCatalog"
                    @click="showDocDialog('add')"
                    ><ArtSvgIcon icon="ri:add-line" class="btn-icon" />{{
                      $t('pages.system.helpDoc.addDoc')
                    }}</ElButton
                  >
                  <ElButton
                    data-gate-action="delete"
                    v-perm="'sys:help:manage'"
                    type="danger"
                    plain
                    :disabled="!selectedCatalog || !selectedDocs.length"
                    @click="deleteSelected"
                    ><ArtSvgIcon icon="ri:delete-bin-line" class="btn-icon" />
                    {{ $t('pages.system.helpDoc.deleteSelected') }}
                  </ElButton>
                </div>
              </div>
            </template>
          </ArtTableHeader>
          <ArtTable
            :data="docList as CrudRow[]"
            :loading="loading"
            :columns="columns"
            :pagination="paginationMobile"
            :pagination-options="
              paginationMobile.small ? { layout: 'prev, pager, next', pagerCount: 5 } : {}
            "
            :empty-text="docEmptyText"
            :has-active-filters="filtering"
            @reset-filters="resetSearch"
            :error-message="error?.message"
            @retry="refreshData"
            @pagination:size-change="handleSizeChange"
            @pagination:current-change="handleCurrentChange"
            @selection-change="handleSelectionChange"
          >
            <template #operation="{ row }">
              <div class="help-row-ops">
                <ElButton
                  data-gate-action="edit"
                  v-perm="'sys:help:manage'"
                  link
                  type="primary"
                  size="small"
                  @click="showDocDialog('edit', row)"
                  ><ArtSvgIcon icon="ri:edit-line" class="btn-icon" />{{
                    $t('pages.system.helpDoc.edit')
                  }}</ElButton
                >
                <ArtButtonMore
                  :list="getDocMoreItems()"
                  @click="(item) => handleDocMore(item, row)"
                />
              </div>
            </template>
          </ArtTable>
        </ElCard>
      </ElCol>
    </ElRow>

    <!-- 目录弹窗 -->
    <ElDialog
      v-model="catalogDialog"
      :before-close="beforeCatalogClose"
      :title="
        catalogForm.id
          ? $t('pages.system.helpDoc.editCatalog')
          : $t('pages.system.helpDoc.addCatalog')
      "
      width="min(460px, 94vw)"
      align-center
      destroy-on-close
      :close-on-click-modal="false"
    >
      <ElForm ref="catalogFormRef" :model="catalogForm" label-width="auto">
        <ElFormItem
          :label="$t('pages.system.helpDoc.catalogName')"
          prop="name"
          :rules="[
            {
              required: true,
              whitespace: true,
              message: t('pages.system.helpDoc.catalogNamePlaceholder'),
              trigger: 'blur'
            }
          ]"
        >
          <ElInput
            v-model="catalogForm.name"
            :placeholder="$t('pages.system.helpDoc.catalogNamePlaceholder')"
          />
        </ElFormItem>
        <ElFormItem :label="$t('pages.system.helpDoc.sort')">
          <ElInputNumber v-model="catalogForm.sort" :min="0" class="w-full" style="width: 100%" />
        </ElFormItem>
      </ElForm>
      <template #footer>
        <div class="dialog-footer">
          <ElButton data-gate-ignore="shell" @click="cancelCatalog">{{
            $t('common.cancel')
          }}</ElButton>
          <ElButton
            data-gate-action="edit"
            type="primary"
            :loading="submitting"
            @click="submitCatalog"
            >{{ $t('common.confirm') }}</ElButton
          >
        </div>
      </template>
    </ElDialog>

    <!-- 文档弹窗 -->
    <ElDialog
      v-model="docDialog"
      :before-close="beforeDocClose"
      :title="docForm.id ? $t('pages.system.helpDoc.editDoc') : $t('pages.system.helpDoc.addDoc')"
      width="min(780px, 94vw)"
      align-center
      destroy-on-close
      :close-on-click-modal="false"
    >
      <ElForm ref="docFormRef" :model="docForm" :label-width="docLabelWidth">
        <ElRow :gutter="16">
          <ElCol :xs="24" :sm="16">
            <ElFormItem
              :label="$t('pages.system.helpDoc.title')"
              prop="title"
              :rules="[
                {
                  required: true,
                  whitespace: true,
                  message: t('pages.system.helpDoc.docTitlePlaceholder'),
                  trigger: 'blur'
                }
              ]"
            >
              <ElInput
                v-model="docForm.title"
                :placeholder="$t('pages.system.helpDoc.docTitlePlaceholder')"
              />
            </ElFormItem>
          </ElCol>
          <ElCol :xs="24" :sm="8">
            <ElFormItem :label="$t('pages.system.helpDoc.sort')">
              <ElInputNumber v-model="docForm.sort" :min="0" class="w-full" style="width: 100%" />
            </ElFormItem>
          </ElCol>
        </ElRow>
        <ElFormItem :label="$t('pages.system.helpDoc.content')">
          <ArtWangEditor v-model="docForm.content" height="260px" />
        </ElFormItem>
      </ElForm>
      <template #footer>
        <div class="dialog-footer">
          <ElButton data-gate-ignore="shell" @click="cancelDoc">{{ $t('common.cancel') }}</ElButton>
          <ElButton
            data-gate-action="edit"
            type="primary"
            :loading="submitting"
            @click="submitDoc"
            >{{ $t('common.confirm') }}</ElButton
          >
        </div>
      </template>
    </ElDialog>

    <!-- 绑定弹窗 -->
    <ElDialog
      v-model="bindingDialog"
      :before-close="beforeBindingClose"
      :title="$t('pages.system.helpDoc.bindPage')"
      width="min(560px, 94vw)"
      align-center
      destroy-on-close
      :close-on-click-modal="false"
    >
      <div class="binding-add">
        <ElInput
          v-model="newRoutePath"
          :placeholder="$t('pages.system.helpDoc.routePathPlaceholder')"
          class="binding-input"
        />
        <ElButton
          data-gate-action="create"
          v-perm="'sys:help:manage'"
          type="primary"
          :loading="submitting"
          @click="addBinding"
          ><ArtSvgIcon icon="ri:add-line" class="btn-icon" />{{
            $t('pages.system.helpDoc.addBinding')
          }}</ElButton
        >
      </div>
      <ElTable :data="bindingList" style="margin-top: 12px">
        <ElTableColumn
          prop="routePath"
          :label="$t('pages.system.helpDoc.routePath')"
          min-width="180"
          class-name="font-mono-code"
          show-overflow-tooltip
        />
        <ElTableColumn
          :label="$t('pages.system.helpDoc.colOperation')"
          width="104"
          :fixed="narrow ? false : 'right'"
        >
          <template #default="{ row }">
            <ElButton
              data-gate-action="delete"
              v-perm="'sys:help:manage'"
              link
              type="danger"
              size="small"
              @click="removeBinding(row)"
              ><ArtSvgIcon icon="ri:delete-bin-line" class="btn-icon" />{{
                $t('pages.system.helpDoc.remove')
              }}</ElButton
            >
          </template>
        </ElTableColumn>
      </ElTable>
    </ElDialog>
  </div>
</template>

<script setup lang="ts">
  import { useFormDirtyGuard } from '@/hooks/core/useFormDirtyGuard'
  import { useCrud, type CrudRow } from '@/hooks/core/useCrud'
  import ArtTable from '@/components/core/tables/art-table/index.vue'
  import ArtTableHeader from '@/components/core/tables/art-table-header/index.vue'
  import type { FormInstance } from 'element-plus'
  import { computed, nextTick, onDeactivated, reactive, ref, watch } from 'vue'
  import { useWindowSize } from '@vueuse/core'
  import { ElMessage, ElMessageBox } from 'element-plus'
  import ArtWangEditor from '@/components/core/forms/art-wang-editor/index.vue'
  import ArtButtonMore, {
    type ButtonMoreItem
  } from '@/components/core/forms/art-button-more/index.vue'
  import { hasPerm } from '@/utils/permission'
  import {
    fetchHelpCatalogTree,
    fetchSaveHelpCatalog,
    fetchRemoveHelpCatalog,
    fetchHelpDocPage,
    fetchHelpDocDetail,
    fetchSaveHelpDoc,
    fetchRemoveHelpDoc,
    fetchHelpBindingList,
    fetchSaveHelpBinding,
    fetchRemoveHelpBinding
  } from '@/api/help-doc'
  import { useI18n } from 'vue-i18n'

  defineOptions({ name: 'HelpDoc' })

  const { t, locale } = useI18n()
  const docLabelWidth = computed(() => (locale.value === 'en' ? '88px' : '64px'))
  const { width: viewportWidth } = useWindowSize()
  const narrow = computed(() => viewportWidth.value <= 768)

  // ---------------- 目录 ----------------
  const catalogTableRef = ref<any>()
  const catalogTree = ref<Catalog[]>([])
  const catalogLoading = ref(false)
  const selectedCatalog = ref<Catalog | null>(null)
  /** 三弹窗互斥，共用一个提交态防重复提交 */
  const submitting = ref(false)

  type Catalog = { id: string | number; name: string; children?: Catalog[] }

  function findCatalog(rows: Catalog[], id?: string | number): Catalog | undefined {
    if (id == null) return
    for (const row of rows) {
      if (String(row.id) === String(id)) return row
      const child = row.children && findCatalog(row.children, id)
      if (child) return child
    }
  }

  const loadCatalogTree = async () => {
    catalogLoading.value = true
    try {
      catalogTree.value = (await fetchHelpCatalogTree()) || []
      const current = findCatalog(catalogTree.value, selectedCatalog.value?.id)
      if (current) {
        selectedCatalog.value = current
        nextTick(() => catalogTableRef.value?.setCurrentRow?.(current))
      }
    } finally {
      catalogLoading.value = false
    }
  }

  const onCatalogSelect = (row: Catalog | null) => {
    if (!row || row.id === selectedCatalog.value?.id) return
    selectedCatalog.value = row
    clearSelection()
    resetSearch()
  }

  const catalogDialog = ref(false)
  const catalogFormRef = ref<FormInstance>()
  const docFormRef = ref<FormInstance>()
  const catalogForm = reactive<any>({ id: undefined, parentId: 0, name: '', sort: 0 })

  const { markClean: markCatalogClean, beforeClose: beforeCatalogClose } = useFormDirtyGuard(
    () => catalogForm,
    {
      enabled: catalogDialog,
      watchRouteLeave: true
    }
  )
  const cancelCatalog = () =>
    beforeCatalogClose(() => {
      catalogDialog.value = false
    })

  const closeDialogs = (): void => {
    catalogDialog.value = false
    docDialog.value = false
    bindingDialog.value = false
  }

  const showCatalogDialog = (type: 'add' | 'edit', row?: any) => {
    docDialog.value = false
    bindingDialog.value = false
    if (type === 'add') {
      Object.assign(catalogForm, { id: undefined, parentId: row?.id ?? 0, name: '', sort: 0 })
    } else {
      Object.assign(catalogForm, {
        id: row.id,
        parentId: row.parentId,
        name: row.name,
        sort: row.sort
      })
    }
    markCatalogClean()
    catalogDialog.value = true
    nextTick(() => catalogFormRef.value?.clearValidate())
  }

  const submitCatalog = async () => {
    if (!(await catalogFormRef.value?.validate().catch(() => false))) return
    submitting.value = true
    try {
      await fetchSaveHelpCatalog({ ...catalogForm })
      catalogDialog.value = false
      await loadCatalogTree()
      if (!selectedCatalog.value) await resetSearch()
    } catch {
      /* http 拦截器已弹错 */
    } finally {
      submitting.value = false
    }
  }

  const removeCatalog = (row: any) => {
    ElMessageBox.confirm(
      t('pages.system.helpDoc.removeCatalogConfirm', { name: row.name }),
      t('pages.system.helpDoc.removeTitle'),
      { type: 'warning' }
    )
      .then(async () => {
        await fetchRemoveHelpCatalog(row.id)
        if (selectedCatalog.value?.id === row.id) {
          selectedCatalog.value = null
          clearSelection()
        }
        await loadCatalogTree()
        if (!selectedCatalog.value) await resetSearch()
      })
      .catch(() => {})
  }

  // ---------------- 文档 ----------------
  const keyword = ref('')

  const docEmptyText = computed(() => {
    if (!selectedCatalog.value) return t('pages.system.helpDoc.docListEmpty')
    return filtering.value
      ? t('pages.system.helpDoc.emptySearch')
      : t('pages.system.helpDoc.emptyDoc')
  })

  const {
    data: docList,
    loading,
    error,
    columns,
    columnChecks,
    refreshData,
    paginationMobile,
    handleSizeChange,
    handleCurrentChange,
    searchParams,
    replaceSearchParams,
    fetchData,
    refreshRemove,
    refreshCreate,
    refreshUpdate,
    selectedRows: selectedDocs,
    handleSelectionChange,
    clearSelection
  } = useCrud({
    listApi: async ({
      pageNum,
      pageSize,
      title,
      catalogId
    }: {
      pageNum: number
      pageSize: number
      title?: string
      catalogId?: number | string
    }) => {
      if (!catalogTree.value.length) await loadCatalogTree()
      const catalog = findCatalog(catalogTree.value, catalogId) ?? catalogTree.value[0]
      if (!catalog) return { records: [], totalRow: 0, pageNumber: 1 }
      if (selectedCatalog.value?.id !== catalog.id) {
        selectedCatalog.value = catalog
        nextTick(() => catalogTableRef.value?.setCurrentRow?.(catalog))
      }
      const page = await fetchHelpDocPage({ pageNum, pageSize, title, catalogId: catalog.id })
      return { pageNumber: pageNum, ...page }
    },
    apiParams: { pageNum: 1, pageSize: 10 },
    urlSync: true,
    persistKey: 'sys:help-doc',
    shortcuts: true,
    columnsFactory: () => [
      { type: 'selection', width: 44, fixed: narrow.value ? false : 'left' },
      {
        prop: 'title',
        label: t('pages.system.helpDoc.title'),
        minWidth: 160,
        fixed: narrow.value ? false : 'left',
        showOverflowTooltip: true
      },
      {
        prop: 'viewCount',
        label: t('pages.system.helpDoc.viewCount'),
        width: 78,
        align: 'right',
        className: 'tabular-nums'
      },
      {
        prop: 'sort',
        label: t('pages.system.helpDoc.sort'),
        width: 62,
        align: 'right',
        className: 'tabular-nums'
      },
      {
        prop: 'operation',
        label: t('pages.system.helpDoc.colOperation'),
        width: 116,
        fixed: narrow.value ? false : 'right',
        useSlot: true
      }
    ]
  })

  const filtering = computed(() => !!searchParams.title)
  watch(
    () => [searchParams.title] as const,
    ([queryTitle]) => {
      keyword.value = queryTitle ?? ''
    },
    { immediate: true }
  )
  function search() {
    replaceSearchParams({
      title: keyword.value.trim() || undefined,
      catalogId: selectedCatalog.value?.id
    })
    return fetchData()
  }
  function resetSearch() {
    keyword.value = ''
    return search()
  }

  const docDialog = ref(false)
  const docForm = reactive<any>({
    id: undefined,
    catalogId: undefined,
    title: '',
    content: '',
    sort: 0
  })

  const { markClean: markDocClean, beforeClose: beforeDocClose } = useFormDirtyGuard(
    () => docForm,
    {
      enabled: docDialog,
      watchRouteLeave: true
    }
  )
  const cancelDoc = () =>
    beforeDocClose(() => {
      docDialog.value = false
    })

  const showDocDialog = async (type: 'add' | 'edit', row?: any) => {
    catalogDialog.value = false
    bindingDialog.value = false
    if (type === 'add') {
      Object.assign(docForm, {
        id: undefined,
        catalogId: selectedCatalog.value?.id,
        title: '',
        content: '',
        sort: 0
      })
    } else {
      // 列表不含 content，编辑需拉详情
      try {
        const detail = await fetchHelpDocDetail(row.id)
        Object.assign(docForm, {
          id: detail.id,
          catalogId: detail.catalogId,
          title: detail.title,
          content: detail.content || '',
          sort: detail.sort
        })
      } catch {
        return
      }
    }
    markDocClean()
    docDialog.value = true
    nextTick(() => docFormRef.value?.clearValidate())
  }

  const submitDoc = async () => {
    if (!(await docFormRef.value?.validate().catch(() => false))) return
    submitting.value = true
    try {
      await fetchSaveHelpDoc({ ...docForm })
      docDialog.value = false
      void (!docForm.id ? refreshCreate() : refreshUpdate())
    } catch {
      /* http 拦截器已弹错 */
    } finally {
      submitting.value = false
    }
  }

  const deleteSelected = async () => {
    if (!selectedDocs.value.length) {
      ElMessage.warning(t('pages.system.helpDoc.deleteEmpty'))
      return
    }
    try {
      await ElMessageBox.confirm(
        t('pages.system.helpDoc.deleteBatchConfirm', { count: selectedDocs.value.length }),
        t('pages.system.helpDoc.removeTitle'),
        { type: 'warning' }
      )
    } catch {
      return
    }
    try {
      await fetchRemoveHelpDoc(selectedDocs.value.map((row) => row.id as string | number))
      await refreshRemove()
    } catch {
      /* http 拦截器已弹错 */
    }
  }

  const removeDoc = (row: any) => {
    ElMessageBox.confirm(
      t('pages.system.helpDoc.removeDocConfirm', { title: row.title }),
      t('pages.system.helpDoc.removeTitle'),
      { type: 'warning' }
    )
      .then(async () => {
        await fetchRemoveHelpDoc([row.id])
        await refreshRemove()
      })
      .catch(() => {})
  }

  // ---------------- 页面绑定 ----------------
  const bindingDialog = ref(false)
  const bindingDocId = ref<any>(null)
  const bindingList = ref<any[]>([])
  const newRoutePath = ref('')

  const { markClean: markBindingClean, beforeClose: beforeBindingClose } = useFormDirtyGuard(
    newRoutePath,
    {
      enabled: bindingDialog,
      watchRouteLeave: true
    }
  )

  const loadBindings = async () => {
    try {
      bindingList.value = (await fetchHelpBindingList(bindingDocId.value)) || []
    } catch {
      /* http 拦截器已弹错 */
    }
  }

  const showBindingDialog = async (row: any) => {
    catalogDialog.value = false
    docDialog.value = false
    bindingDocId.value = row.id
    newRoutePath.value = ''
    await loadBindings()
    markBindingClean()
    bindingDialog.value = true
  }

  const addBinding = async () => {
    const path = newRoutePath.value.trim()
    if (!path) return ElMessage.warning(t('pages.system.helpDoc.routePathRequired'))
    if (!path.startsWith('/')) return ElMessage.warning(t('pages.system.helpDoc.routeFormat'))
    submitting.value = true
    try {
      await fetchSaveHelpBinding({ docId: bindingDocId.value, routePath: path, sort: 0 })
      newRoutePath.value = ''
      markBindingClean()
      loadBindings()
    } catch {
      /* http 拦截器已弹错 */
    } finally {
      submitting.value = false
    }
  }

  const removeBinding = (row: any) => {
    ElMessageBox.confirm(
      t('pages.system.helpDoc.unbindConfirm', { path: row.routePath }),
      t('pages.system.helpDoc.unbindTitle'),
      {
        type: 'warning'
      }
    )
      .then(async () => {
        await fetchRemoveHelpBinding(row.id)
        loadBindings()
      })
      .catch(() => {})
  }

  const getCatalogMoreItems = (): ButtonMoreItem[] => {
    if (!hasPerm('sys:help:manage')) return []
    return [
      {
        key: 'addChild',
        label: t('pages.system.helpDoc.addChild'),
        icon: 'ri:add-line'
      },
      {
        key: 'remove',
        label: t('pages.system.helpDoc.remove'),
        icon: 'ri:delete-bin-line',
        color: 'var(--el-color-danger)'
      }
    ]
  }

  const handleCatalogMore = (item: ButtonMoreItem, row: any) => {
    if (item.key === 'addChild') showCatalogDialog('add', row)
    else if (item.key === 'remove') removeCatalog(row)
  }

  const getDocMoreItems = (): ButtonMoreItem[] => {
    if (!hasPerm('sys:help:manage')) return []
    return [
      {
        key: 'bind',
        label: t('pages.system.helpDoc.bindPage'),
        icon: 'ri:shield-keyhole-line'
      },
      {
        key: 'remove',
        label: t('pages.system.helpDoc.remove'),
        icon: 'ri:delete-bin-line',
        color: 'var(--el-color-danger)'
      }
    ]
  }

  const handleDocMore = (item: ButtonMoreItem, row: any) => {
    if (item.key === 'bind') void showBindingDialog(row)
    else if (item.key === 'remove') removeDoc(row)
  }

  onDeactivated(() => {
    ElMessageBox.close()
    closeDialogs()
  })
</script>

<style lang="scss" scoped>
  .help-doc-page {
    overflow: hidden auto;

    .help-row {
      row-gap: 12px;
    }

    .panel-toolbar {
      display: flex;
      flex-wrap: wrap;
      gap: 8px;
      align-items: center;
      justify-content: space-between;
      margin-bottom: 12px;

      .panel-title {
        font-weight: 500;
      }
    }

    .binding-add {
      display: flex;
      gap: 8px;
      align-items: center;
    }

    .binding-input {
      flex: 1;
      min-width: 0;
    }

    .doc-actions {
      display: flex;
      flex-wrap: wrap;
      gap: 8px;
      align-items: center;

      :deep(.el-button + .el-button) {
        margin-left: 0;
      }
    }

    .doc-search {
      width: 180px;
    }

    .help-row-ops {
      display: inline-flex;
      flex-wrap: nowrap;
      gap: 6px;
      align-items: center;
      white-space: nowrap;

      :deep(.el-button + .el-button) {
        margin-left: 0;
      }
    }
  }
</style>
