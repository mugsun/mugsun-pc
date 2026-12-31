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
            @current-change="onCatalogSelect"
          >
            <template #empty
              ><span v-if="!catalogLoading">{{ t('pages.system.helpDoc.emptyCatalog') }}</span
              ><span v-else aria-hidden="true"></span
            ></template>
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
                    @click.stop="showCatalogDialog('edit', row as Catalog)"
                    ><ArtSvgIcon icon="ri:edit-line" class="btn-icon" />{{
                      $t('pages.system.helpDoc.edit')
                    }}</ElButton
                  >
                  <ArtButtonMore
                    :list="getCatalogMoreItems()"
                    @click="(item) => handleCatalogMore(item, row as Catalog)"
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
                    @click="deleteSelected(selectedDocs.map((row) => row.id as RecordId))"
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
            <template #title="{ row }">
              <ElButton
                data-gate-action="query"
                link
                type="primary"
                class="doc-title"
                :title="String(row.title || '')"
                @click="openDocument(row as DocumentRow)"
              >
                <span
                  ><template
                    v-for="(part, i) in splitHighlightSegments(String(row.title || ''), keyword)"
                    :key="i"
                  >
                    <mark v-if="part.match" class="help-search-mark">{{ part.text }}</mark><template
                      v-else
                      >{{ part.text }}</template
                    >
                  </template></span
                >
              </ElButton>
            </template>
            <template #operation="{ row }">
              <div class="help-row-ops">
                <ElButton
                  data-gate-action="edit"
                  v-perm="'sys:help:manage'"
                  link
                  type="primary"
                  size="small"
                  @click="showDocDialog('edit', row as DocumentRow)"
                  ><ArtSvgIcon icon="ri:edit-line" class="btn-icon" />{{
                    $t('pages.system.helpDoc.edit')
                  }}</ElButton
                >
                <ArtButtonMore
                  :list="getDocMoreItems()"
                  @click="(item) => handleDocMore(item, row as DocumentRow)"
                />
              </div>
            </template>
          </ArtTable>
        </ElCard>
      </ElCol>
    </ElRow>

    <HelpPreview
      ref="viewer"
      v-model="viewVisible"
      v-model:heading="activeHeading"
      :view-title="viewTitle"
      :view-loading="viewLoading"
      :view-failed="viewFailed"
      :outline="outline"
      @retry="retryView"
    />
    <!-- 目录弹窗 -->
    <ElDialog
      v-model="catalogDialog"
      :before-close="beforeCatalogClose"
      :title="
        catalogForm.id != null
          ? $t('pages.system.helpDoc.editCatalog')
          : $t('pages.system.helpDoc.addCatalog')
      "
      width="min(460px, 94vw)"
      align-center
      destroy-on-close
      :close-on-click-modal="false"
    >
      <template #header>
        <div class="help-header">
          <strong>{{
            t('pages.system.helpDoc.' + (catalogForm.id != null ? 'editCatalog' : 'addCatalog'))
          }}</strong>
          <ElTag v-if="catalogDirty" type="warning" role="status">{{
            t('c5LowcodeGen.help.dirty')
          }}</ElTag>
        </div>
      </template>
      <ElForm :disabled="submitting" ref="catalogFormRef" :model="catalogForm" label-width="auto">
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
      :title="
        docForm.id != null ? $t('pages.system.helpDoc.editDoc') : $t('pages.system.helpDoc.addDoc')
      "
      width="min(780px, 94vw)"
      align-center
      destroy-on-close
      :close-on-click-modal="false"
    >
      <template #header>
        <div class="help-header">
          <strong>{{
            t('pages.system.helpDoc.' + (docForm.id != null ? 'editDoc' : 'addDoc'))
          }}</strong>
          <ElTag v-if="docDirty" type="warning" role="status">{{
            t('c5LowcodeGen.help.dirty')
          }}</ElTag>
        </div>
      </template>
      <ElForm :disabled="submitting" ref="docFormRef" :model="docForm" :label-width="docLabelWidth">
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
          <ArtWangEditor
            v-if="docDialog"
            :key="editorKey"
            :inert="submitting"
            v-model="docForm.content"
            height="260px"
          />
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
      <ElTable :data="bindingList" v-loading="bindingLoading" style="margin-top: 12px">
        <template v-if="bindingLoading" #empty><span aria-hidden="true"></span></template>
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
  import { computed, ref, watch } from 'vue'
  import { splitHighlightSegments } from './docOutlineHelper'
  import HelpPreview from './HelpPreview.vue'
  import { useHelpCatalog, type Catalog, type DocumentRow, type RecordId } from './useHelpCatalog'
  import { useHelpDialogs } from './useHelpDialogs'
  import { useFormDirtyGuard } from '@/hooks/core/useFormDirtyGuard'
  import { useCrud, type CrudRow } from '@/hooks/core/useCrud'
  import ArtTable from '@/components/core/tables/art-table/index.vue'
  import ArtTableHeader from '@/components/core/tables/art-table-header/index.vue'
  import { useWindowSize } from '@vueuse/core'
  import ArtWangEditor from '@/components/core/forms/art-wang-editor/index.vue'
  import ArtButtonMore from '@/components/core/forms/art-button-more/index.vue'
  import { fetchHelpDocDetail, fetchSaveHelpBinding } from '@/api/help-doc'
  import { useHelpBindings } from './useHelpBindings'
  import { useI18n } from 'vue-i18n'

  defineOptions({ name: 'HelpDoc' })

  const { t, locale } = useI18n()
  const docLabelWidth = computed(() => (locale.value === 'en' ? '88px' : '64px'))
  const { width: viewportWidth } = useWindowSize()
  const narrow = computed(() => viewportWidth.value <= 768)

  const bindingDialog = ref(false)
  const newRoutePath = ref('')

  const {
    markClean: markBindingClean,
    beforeClose: beforeBindingClose,
    confirmDiscard: discardBinding
  } = useFormDirtyGuard(newRoutePath, {
    enabled: bindingDialog,
    watchRouteLeave: true
  })

  const {
    listDocuments,
    catalogTableRef,
    catalogTree,
    catalogLoading,
    selectedCatalog,
    loadCatalogTree,
    deleteSelected,
    getCatalogMoreItems,
    getDocMoreItems,
    handleCatalogMore,
    handleDocMore
  } = useHelpCatalog({
    clearSelection: () => clearSelection(),
    resetSearch,
    refreshRemove: () => refreshRemove(),
    showCatalogDialog: (mode, row) => showCatalogDialog(mode, row),
    showBindingDialog: (row) => showBindingDialog(row)
  })
  const viewer = ref<InstanceType<typeof HelpPreview>>()
  const jumpToHeading = (id: string) => viewer.value?.jumpToHeading(id)
  defineExpose({ jumpToHeading })
  const {
    beginDialog,
    isCurrent,
    submitting,
    editorKey,
    catalogDialog,
    catalogFormRef,
    catalogForm,
    catalogDirty,
    beforeCatalogClose,
    cancelCatalog,
    showCatalogDialog,
    submitCatalog,
    viewVisible,
    viewTitle,
    viewLoading,
    viewFailed,
    outline,
    activeHeading,
    openDocument,
    retryView,
    docDialog,
    docFormRef,
    docForm,
    docDirty,
    beforeDocClose,
    cancelDoc,
    showDocDialog,
    submitDoc
  } = useHelpDialogs({
    selectedCatalog,
    bindingDialog,
    discardBinding,
    detail: (id) => fetchHelpDocDetail(id),
    reloadCatalogs: async () => {
      if ((await loadCatalogTree()) && !selectedCatalog.value) await resetSearch()
    },
    saved: (created) => void (created ? refreshCreate() : refreshUpdate())
  })

  let selectionSeq = 0
  const onCatalogSelect = async (row: Catalog | null) => {
    if (!row) return
    const request = ++selectionSeq
    if (row.id === selectedCatalog.value?.id) return
    const current = () => request === selectionSeq
    const seq = await beginDialog(current)
    if (!current()) return
    if (seq == null || !isCurrent(seq)) {
      if (selectedCatalog.value) catalogTableRef.value?.setCurrentRow(selectedCatalog.value)
      return
    }
    selectedCatalog.value = row
    clearSelection()
    resetSearch()
  }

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
    listApi: listDocuments,
    apiParams: { pageNum: 1, pageSize: 10 },
    urlSync: true,
    persistKey: 'sys-help-doc',
    shortcuts: true,
    columnsFactory: () => [
      { type: 'selection', width: 44, fixed: narrow.value ? false : 'left' },
      {
        prop: 'title',
        useSlot: true,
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

  const { bindingList, bindingLoading, showBindingDialog, addBinding, removeBinding } =
    useHelpBindings({
      bindingDialog,
      newRoutePath,
      submitting,
      beginDialog,
      isCurrent,
      markBindingClean: () => markBindingClean(''),
      save: (data) => fetchSaveHelpBinding(data)
    })
</script>

<style scoped lang="scss" src="./helpDoc.scss"></style>
