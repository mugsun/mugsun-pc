<!-- 版本更新记录：按标题查找，版本号和类型不合法时停在表单里 -->
<template>
  <div class="changelog-page art-full-height">
    <ElCard class="art-table-card">
      <div class="cl-body">
        <ArtTableHeader
          v-model:columns="columnChecks"
          :loading="loading"
          layout="refresh,size,fullscreen,columns,settings"
          @refresh="refreshData"
        >
          <template #left>
            <div class="cl-toolbar">
              <div class="cl-filters">
                <ElInput
                  type="search"
                  v-model="keyword"
                  clearable
                  class="cl-search"
                  :placeholder="$t('pages.system.changelog.searchPlaceholder')"
                  @keyup.enter="search"
                  @clear="resetSearch"
                />
                <ElButton data-gate-action="query" type="primary" plain @click="search"
                  ><ArtSvgIcon icon="ri:search-line" class="btn-icon" />{{
                    $t('pages.system.changelog.search')
                  }}</ElButton
                >
                <ElButton data-gate-action="query" @click="resetSearch">{{
                  $t('pages.system.changelog.reset')
                }}</ElButton>
              </div>
              <div class="cl-actions">
                <ElButton
                  data-gate-action="create"
                  v-perm="'sys:changelog:manage'"
                  type="primary"
                  @click="showDialog('add')"
                  ><ArtSvgIcon icon="ri:add-line" class="btn-icon" />{{
                    $t('pages.system.changelog.addRecord')
                  }}</ElButton
                >
                <ElButton
                  data-gate-action="delete"
                  v-perm="'sys:changelog:manage'"
                  type="danger"
                  :disabled="!selectedRows.length"
                  plain
                  @click="deleteSelected"
                  ><ArtSvgIcon icon="ri:delete-bin-line" class="btn-icon" />{{
                    $t('pages.system.changelog.deleteSelected')
                  }}</ElButton
                >
              </div>
            </div>
          </template>
        </ArtTableHeader>

        <div class="cl-table-wrap">
          <ArtTable
            :data="tableData as CrudRow[]"
            :loading="loading"
            :columns="columns"
            :show-table-header="false"
            :pagination="paginationMobile"
            :pagination-options="
              paginationMobile.small ? { layout: 'prev, pager, next', pagerCount: 5 } : {}
            "
            :empty-text="emptyText"
            :has-active-filters="filtering"
            @reset-filters="resetSearch"
            :error-message="error?.message"
            @retry="refreshData"
            @pagination:size-change="handleSizeChange"
            @pagination:current-change="handleCurrentChange"
            @selection-change="handleSelectionChange"
          >
            <template #type="{ row }">
              <ElTag :type="typeMeta(row.changeType).tag">{{
                typeMeta(row.changeType).label
              }}</ElTag>
            </template>
            <template #publishTime="{ row }">{{ formatPublishTime(row.publishTime) }}</template>
            <template #operation="{ row }">
              <ElButton
                data-gate-action="edit"
                v-perm="'sys:changelog:manage'"
                link
                type="primary"
                @click="showDialog('edit', row)"
                ><ArtSvgIcon icon="ri:edit-line" class="btn-icon" />{{
                  $t('common.edit')
                }}</ElButton
              >
              <ElButton
                data-gate-action="delete"
                v-perm="'sys:changelog:manage'"
                link
                type="danger"
                @click="deleteRow(row)"
                ><ArtSvgIcon icon="ri:delete-bin-line" class="btn-icon" />{{
                  $t('common.delete')
                }}</ElButton
              >
            </template>
          </ArtTable>
        </div>
      </div>
    </ElCard>

    <ElDialog
      v-model="dialogVisible"
      :before-close="beforeClose"
      :title="
        form.id
          ? $t('pages.system.changelog.editRecordTitle')
          : $t('pages.system.changelog.addRecordTitle')
      "
      width="min(780px, 94vw)"
      align-center
      destroy-on-close
      :close-on-click-modal="false"
    >
      <ElForm ref="formRef" :model="form" :rules="rules" :label-width="formLabelWidth">
        <ElRow :gutter="16">
          <ElCol :xs="24" :sm="12">
            <ElFormItem :label="$t('pages.system.changelog.version')" prop="version">
              <ElInput
                v-model="form.version"
                :placeholder="$t('pages.system.changelog.versionPlaceholder')"
              />
            </ElFormItem>
          </ElCol>
          <ElCol :xs="24" :sm="12">
            <ElFormItem :label="$t('pages.system.changelog.type')" prop="changeType">
              <ElSelect v-model="form.changeType" class="w-full" style="width: 100%">
                <ElOption
                  v-for="item in TYPES"
                  :key="item.value"
                  :label="$t(item.label)"
                  :value="item.value"
                />
              </ElSelect>
            </ElFormItem>
          </ElCol>
          <ElCol :xs="24" :sm="12">
            <ElFormItem :label="$t('pages.system.changelog.title')" prop="title">
              <ElInput
                v-model="form.title"
                maxlength="255"
                :placeholder="$t('pages.system.changelog.titlePlaceholder')"
              />
            </ElFormItem>
          </ElCol>
          <ElCol :xs="24" :sm="12">
            <ElFormItem :label="$t('pages.system.changelog.publishTime')">
              <ElDatePicker
                v-model="form.publishTime"
                type="datetime"
                value-format="YYYY-MM-DD HH:mm:ss"
                :placeholder="$t('pages.system.changelog.publishTimePlaceholder')"
                class="w-full"
                style="width: 100%"
              />
            </ElFormItem>
          </ElCol>
        </ElRow>
        <ElFormItem :label="$t('pages.system.changelog.content')">
          <ArtWangEditor
            v-if="dialogVisible"
            :key="editorKey"
            :inert="submitting"
            v-model="form.content"
            height="320px"
          />
        </ElFormItem>
      </ElForm>
      <template #footer>
        <div class="dialog-footer">
          <ElButton data-gate-ignore="shell" :disabled="submitting" @click="handleCancel">{{
            $t('common.cancel')
          }}</ElButton>
          <ElButton data-gate-action="edit" type="primary" :loading="submitting" @click="submit">{{
            $t('pages.system.changelog.submitBtn')
          }}</ElButton>
        </div>
      </template>
    </ElDialog>
  </div>
</template>

<script setup lang="ts">
  import { useFormDirtyGuard } from '@/hooks/core/useFormDirtyGuard'
  import { useCrud, type CrudRow } from '@/hooks/core/useCrud'
  import ArtTable from '@/components/core/tables/art-table/index.vue'
  import ArtTableHeader from '@/components/core/tables/art-table-header/index.vue'
  import { computed, nextTick, onBeforeUnmount, onDeactivated, reactive, ref, watch } from 'vue'
  import { useWindowSize } from '@vueuse/core'
  import type { FormInstance, FormRules } from 'element-plus'
  import { ElMessage, ElMessageBox } from 'element-plus'
  import { sanitizeSafeHtml } from '@/directives/business/safeHtml'
  import ArtWangEditor from '@/components/core/forms/art-wang-editor/index.vue'
  import { formatTableTime } from '@/utils/date'
  import { fetchChangelogPage, fetchRemoveChangelog, fetchSaveChangelog } from '@/api/feedback'
  import { useI18n } from 'vue-i18n'

  defineOptions({ name: 'ChangeLog' })

  const { t, locale } = useI18n()
  const formLabelWidth = computed(() => (locale.value === 'en' ? '116px' : '80px'))
  const { width: viewportWidth } = useWindowSize()
  const narrow = computed(() => viewportWidth.value <= 768)
  const TYPES = [
    { label: 'pages.system.changelog.typeFeature', value: 'feature', tag: 'primary' as const },
    { label: 'pages.system.changelog.typeOptimize', value: 'optimize', tag: 'warning' as const },
    { label: 'pages.system.changelog.typeFix', value: 'fix', tag: 'danger' as const }
  ]
  const typeMeta = (value: string) => {
    const hit = TYPES.find((item) => item.value === value)
    return hit ? { label: t(hit.label), tag: hit.tag } : { label: value, tag: 'info' as const }
  }

  const formatPublishTime = (v?: string | number | null): string => formatTableTime(v)

  const keyword = ref('')
  const dialogVisible = ref(false)
  const submitting = ref(false)
  const formRef = ref<FormInstance>()
  type Row = NonNullable<Awaited<ReturnType<typeof fetchChangelogPage>>['records']>[number]
  const form = reactive({
    id: undefined as Row['id'] | undefined,
    version: '',
    changeType: 'feature',
    title: '',
    content: '',
    publishTime: ''
  })

  const emptyText = computed(() =>
    filtering.value
      ? t('pages.system.changelog.emptySearch')
      : t('pages.system.changelog.emptyList')
  )
  const rules = computed<FormRules>(() => ({
    version: [
      { required: true, message: t('pages.system.changelog.ruleVersion'), trigger: 'blur' },
      {
        pattern: /^v?\d{1,4}(\.\d{1,4}){0,3}$/,
        message: t('pages.system.changelog.ruleVersionFormat'),
        trigger: 'blur'
      }
    ],
    changeType: [
      { required: true, message: t('pages.system.changelog.ruleType'), trigger: 'change' }
    ],
    title: [{ required: true, message: t('pages.system.changelog.ruleTitle'), trigger: 'blur' }]
  }))

  const {
    data: tableData,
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
    resetSearchParams,
    fetchData,
    refreshRemove,
    refreshCreate,
    refreshUpdate,
    selectedRows,
    handleSelectionChange
  } = useCrud({
    listApi: async ({
      pageNum,
      pageSize,
      name
    }: {
      pageNum: number
      pageSize: number
      name?: string
    }) => {
      const page = await fetchChangelogPage({ pageNum, pageSize, name })
      return { pageNumber: pageNum, ...page }
    },
    apiParams: { pageNum: 1, pageSize: 10 },
    urlSync: true,
    persistKey: 'sys-changelog',
    shortcuts: true,
    columnsFactory: () => [
      { type: 'selection', width: 48, fixed: narrow.value ? false : 'left' },
      {
        prop: 'version',
        label: t('pages.system.changelog.version'),
        width: 116,
        fixed: narrow.value ? false : 'left',
        className: 'font-mono-code'
      },
      { prop: 'type', label: t('pages.system.changelog.type'), width: 96, useSlot: true },
      {
        prop: 'title',
        label: t('pages.system.changelog.title'),
        minWidth: 200,
        showOverflowTooltip: true
      },
      {
        prop: 'publishTime',
        label: t('pages.system.changelog.publishTime'),
        width: 176,
        className: 'tabular-nums',
        useSlot: true
      },
      {
        prop: 'operation',
        label: t('pages.system.changelog.colOperation'),
        width: 168,
        fixed: narrow.value ? false : 'right',
        useSlot: true
      }
    ]
  })

  const filtering = computed(() => !!searchParams.name)
  watch(
    () => [searchParams.name] as const,
    ([queryName]) => {
      keyword.value = queryName ?? ''
    },
    { immediate: true }
  )
  function search() {
    replaceSearchParams({ name: keyword.value.trim() || undefined })
    return fetchData()
  }
  function resetSearch() {
    keyword.value = ''
    return resetSearchParams()
  }

  const { markClean, beforeClose, isDirty } = useFormDirtyGuard(() => form, {
    enabled: dialogVisible,
    watchRouteLeave: true
  })
  const handleCancel = () =>
    beforeClose(() => {
      dialogVisible.value = false
    })

  const editorKey = ref(0)
  function invalidateEditor() {
    editorKey.value++
    submitting.value = false
  }
  watch(
    dialogVisible,
    (visible) => {
      if (!visible) invalidateEditor()
    },
    { flush: 'sync' }
  )
  onBeforeUnmount(invalidateEditor)

  const showDialog = (...[type, row]: ['add'] | ['edit', Row]) => {
    invalidateEditor()
    Object.assign(form, {
      id: type === 'edit' ? row.id : undefined,
      version: type === 'edit' ? row.version : '',
      changeType: type === 'edit' ? row.changeType : 'feature',
      title: type === 'edit' ? row.title : '',
      content: type === 'edit' ? sanitizeSafeHtml(row.content) : '',
      publishTime: type === 'edit' ? row.publishTime || '' : ''
    })
    markClean()
    dialogVisible.value = true
    nextTick(() => formRef.value?.clearValidate())
  }

  const submit = async () => {
    if (!dialogVisible.value || submitting.value || !formRef.value) return
    const key = editorKey.value
    submitting.value = true
    try {
      const valid = await formRef.value.validate().catch(() => false)
      if (!valid || key !== editorKey.value) return
      const snapshot = { ...form }
      await fetchSaveChangelog({ ...snapshot, publishTime: snapshot.publishTime || null })
      if (key !== editorKey.value) return
      markClean(snapshot)
      if (isDirty.value) return
      dialogVisible.value = false
      await (snapshot.id == null ? refreshCreate() : refreshUpdate())
    } catch {
      /* http 拦截器已弹错 */
    } finally {
      if (key === editorKey.value) submitting.value = false
    }
  }

  const deleteRow = async (row: Row) => {
    try {
      await ElMessageBox.confirm(
        t('pages.system.changelog.removeConfirm', { version: row.version, title: row.title }),
        t('pages.system.changelog.removeTitle'),
        { type: 'warning' }
      )
    } catch {
      return
    }
    try {
      await fetchRemoveChangelog([row.id])
      await refreshRemove()
    } catch {
      /* http 拦截器已弹错 */
    }
  }

  const deleteSelected = async () => {
    if (!selectedRows.value.length) {
      ElMessage.warning(t('pages.system.changelog.deleteEmpty'))
      return
    }
    try {
      await ElMessageBox.confirm(
        t('pages.system.changelog.deleteBatchConfirm', { count: selectedRows.value.length }),
        t('pages.system.changelog.removeTitle'),
        { type: 'warning' }
      )
    } catch {
      return
    }
    try {
      await fetchRemoveChangelog(selectedRows.value.map((row) => row.id as string | number))
      await refreshRemove()
    } catch {
      /* http 拦截器已弹错 */
    }
  }

  onDeactivated(() => {
    dialogVisible.value = false
  })
</script>

<style lang="scss" scoped>
  .cl-body {
    display: flex;
    flex-direction: column;
    height: 100%;
  }

  .cl-table-wrap {
    flex: 1;
    min-height: 0;
  }

  .cl-toolbar {
    display: flex;
    flex-wrap: wrap;
    gap: 8px 12px;
    align-items: center;
    justify-content: space-between;
    margin-bottom: 12px;

    :deep(.el-button + .el-button) {
      margin-left: 0;
    }
  }

  .cl-filters,
  .cl-actions {
    display: flex;
    flex-wrap: wrap;
    gap: 8px;
    align-items: center;
  }

  .cl-search {
    width: 220px;
  }
</style>
