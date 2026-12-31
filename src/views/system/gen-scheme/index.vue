<!-- 生成方案：保存一套模块、包名和作者，启用后导入表会自动带上 -->
<template>
  <div class="gen-scheme-page art-full-height">
    <ElCard class="art-table-card">
      <ArtTableHeader
        v-model:columns="columnChecks"
        :loading="loading"
        layout="refresh,size,fullscreen,columns,settings"
        @refresh="refreshData"
      >
        <template #left>
          <div class="toolbar">
            <ElInput
              type="search"
              v-model="name"
              clearable
              class="name-input"
              :placeholder="$t('pages.system.genScheme.namePlaceholder')"
              @keyup.enter="search"
            />
            <ElButton data-gate-action="query" @click="search"
              ><ArtSvgIcon icon="ri:search-line" class="btn-icon" />{{
                $t('pages.system.genScheme.search')
              }}</ElButton
            >
            <ElButton data-gate-action="query" @click="resetSearch">{{
              $t('pages.system.genScheme.reset')
            }}</ElButton>
            <ElButton
              data-gate-action="create"
              v-perm="'sys:gen-scheme:save'"
              type="primary"
              @click="openCreate"
              ><ArtSvgIcon icon="ri:add-line" class="btn-icon" />{{
                $t('pages.system.genScheme.create')
              }}</ElButton
            >
            <ElButton
              data-gate-action="delete"
              v-perm="'sys:gen-scheme:remove'"
              type="danger"
              :disabled="!selected.length"
              plain
              @click="removeSelected"
              ><ArtSvgIcon icon="ri:delete-bin-line" class="btn-icon" />{{
                $t('pages.system.genScheme.removeBatch')
              }}</ElButton
            >
          </div>
        </template>
      </ArtTableHeader>
      <div class="gen-scheme-table-wrap">
        <ArtTable
          :data="rows as CrudRow[]"
          :loading="loading"
          :columns="columns"
          class="gen-scheme-table"
          :show-table-header="false"
          :pagination="paginationMobile"
          :pagination-options="
            paginationMobile.small ? { layout: 'prev, pager, next', pagerCount: 5 } : {}
          "
          :empty-text="$t('pages.system.genScheme.empty')"
          :has-active-filters="filtering"
          @reset-filters="resetSearch"
          :error-message="error?.message"
          @retry="refreshData"
          @pagination:size-change="handleSizeChange"
          @pagination:current-change="handleCurrentChange"
          @selection-change="handleSelectionChange"
        >
          <template #status="{ row }">
            <ElTag :type="row.status === 1 ? 'success' : 'info'">{{
              row.status === 1
                ? $t('pages.system.genScheme.enabled')
                : $t('pages.system.genScheme.disabled')
            }}</ElTag>
          </template>
          <template #operation="{ row }">
            <div class="gen-scheme-op-actions">
              <ElButton
                data-gate-action="edit"
                v-perm="'sys:gen-scheme:save'"
                link
                type="primary"
                @click="openEdit(row)"
                ><ArtSvgIcon icon="ri:edit-line" class="btn-icon" />{{
                  $t('common.edit')
                }}</ElButton
              >
              <ElButton
                data-gate-action="toggle"
                v-if="row.status !== 1"
                v-perm="'sys:gen-scheme:enable'"
                link
                type="primary"
                @click="enableOne(row)"
                ><ArtSvgIcon icon="ri:check-line" class="btn-icon" />{{
                  $t('pages.system.genScheme.enable')
                }}</ElButton
              >
              <ElButton
                data-gate-action="delete"
                v-perm="'sys:gen-scheme:remove'"
                link
                type="danger"
                @click="removeOne(row)"
                ><ArtSvgIcon icon="ri:delete-bin-line" class="btn-icon" />{{
                  $t('pages.system.genScheme.remove')
                }}</ElButton
              >
            </div>
          </template>
        </ArtTable>
      </div>
    </ElCard>

    <ElDialog
      v-model="visible"
      :before-close="beforeClose"
      :title="form.id ? $t('pages.system.genScheme.edit') : $t('pages.system.genScheme.create')"
      width="min(640px, 94vw)"
      align-center
      append-to-body
      destroy-on-close
      :close-on-click-modal="false"
    >
      <ElForm ref="formRef" :model="form" :rules="rules" :label-width="formLabelWidth">
        <ElRow :gutter="16">
          <ElCol :xs="24" :sm="12">
            <ElFormItem
              :label="$t('pages.system.genScheme.name')"
              prop="schemeName"
              :error="submitted ? requiredErrors.schemeName : undefined"
            >
              <ElInput v-model="form.schemeName" maxlength="64" />
            </ElFormItem>
          </ElCol>
          <ElCol :xs="24" :sm="12">
            <ElFormItem
              :label="$t('pages.system.genScheme.code')"
              prop="schemeCode"
              :error="submitted ? requiredErrors.schemeCode : undefined"
            >
              <ElInput v-model="form.schemeCode" maxlength="40" />
            </ElFormItem>
          </ElCol>
          <ElCol :xs="24" :sm="12">
            <ElFormItem
              :label="$t('pages.system.genScheme.module')"
              prop="moduleName"
              :error="submitted ? requiredErrors.moduleName : undefined"
            >
              <ElInput v-model="form.moduleName" maxlength="32" />
            </ElFormItem>
          </ElCol>
          <ElCol :xs="24" :sm="12">
            <ElFormItem
              :label="$t('pages.system.genScheme.basePackage')"
              prop="basePackage"
              :error="submitted ? requiredErrors.basePackage : undefined"
            >
              <ElInput v-model="form.basePackage" maxlength="120" />
            </ElFormItem>
          </ElCol>
          <ElCol :xs="24" :sm="12">
            <ElFormItem :label="$t('pages.system.genScheme.prefix')" prop="tablePrefix">
              <ElInput v-model="form.tablePrefix" maxlength="20" />
            </ElFormItem>
          </ElCol>
          <ElCol :xs="24" :sm="12">
            <ElFormItem
              :label="$t('pages.system.genScheme.author')"
              prop="author"
              :error="submitted ? requiredErrors.author : undefined"
            >
              <ElInput v-model="form.author" maxlength="32" />
            </ElFormItem>
          </ElCol>
          <ElCol :xs="24" :sm="12">
            <ElFormItem :label="$t('pages.system.genScheme.menu')" prop="parentMenuId">
              <ElInput
                v-model="form.parentMenuId"
                :placeholder="$t('pages.system.genScheme.menuPlaceholder')"
              />
            </ElFormItem>
          </ElCol>
          <ElCol :xs="24" :sm="12">
            <ElFormItem :label="$t('pages.system.genScheme.remark')" prop="remark">
              <ElInput v-model="form.remark" maxlength="200" />
            </ElFormItem>
          </ElCol>
        </ElRow>
      </ElForm>
      <template #footer>
        <ElButton data-gate-ignore="shell" @click="handleCancel">{{
          $t('common.cancel')
        }}</ElButton>
        <ElButton data-gate-action="edit" type="primary" :loading="saving" @click="submit">{{
          $t('common.confirm')
        }}</ElButton>
      </template>
    </ElDialog>
  </div>
</template>

<script setup lang="ts">
  import type { GenScheme } from '@/api/system-manage'
  import type { ColumnOption } from '@/types/component'
  import { useFormDirtyGuard } from '@/hooks/core/useFormDirtyGuard'
  import { useCrud, type CrudRow } from '@/hooks/core/useCrud'
  import ArtTable from '@/components/core/tables/art-table/index.vue'
  import ArtTableHeader from '@/components/core/tables/art-table-header/index.vue'
  import { computed, onDeactivated, reactive, ref, watch } from 'vue'
  import { useWindowSize } from '@vueuse/core'
  import { useI18n } from 'vue-i18n'
  import { ElMessage, ElMessageBox, type FormInstance, type FormRules } from 'element-plus'
  import {
    fetchEnableGenScheme,
    fetchGenSchemePage,
    fetchRemoveGenScheme,
    fetchSaveGenScheme
  } from '@/api/system-manage'

  defineOptions({ name: 'GenScheme' })

  const { t, locale } = useI18n()
  const { width: viewportWidth } = useWindowSize()
  const fixedLeft = computed(() => (viewportWidth.value >= 768 ? 'left' : false))
  const fixedRight = computed(() => (viewportWidth.value >= 768 ? 'right' : false))
  const formLabelWidth = computed(() => (locale.value === 'en' ? '122px' : '84px'))
  const name = ref('')
  const visible = ref(false)
  const saving = ref(false)
  const submitted = ref(false)
  const formRef = ref<FormInstance>()
  const form = reactive({
    id: '' as string,
    schemeName: '',
    schemeCode: '',
    moduleName: 'system',
    basePackage: 'com.mugsun.boot',
    tablePrefix: '',
    author: '',
    parentMenuId: '',
    remark: ''
  })

  const rules = computed<FormRules>(() => ({
    schemeName: [
      { required: true, message: t('pages.system.genScheme.nameRequired'), trigger: 'blur' }
    ],
    schemeCode: [
      { required: true, message: t('pages.system.genScheme.codeRequired'), trigger: 'blur' }
    ],
    moduleName: [
      { required: true, message: t('pages.system.genScheme.moduleRequired'), trigger: 'blur' }
    ],
    basePackage: [
      { required: true, message: t('pages.system.genScheme.packageRequired'), trigger: 'blur' }
    ],
    author: [
      { required: true, message: t('pages.system.genScheme.authorRequired'), trigger: 'blur' }
    ]
  }))

  const columnsFactory = (): ColumnOption[] => [
    { type: 'selection', width: 44, fixed: fixedLeft.value },
    { type: 'index', label: t('table.column.index'), width: 52, fixed: fixedLeft.value },
    {
      prop: 'schemeName',
      label: t('pages.system.genScheme.name'),
      minWidth: 108,
      fixed: fixedLeft.value,
      showOverflowTooltip: true
    },
    {
      prop: 'schemeCode',
      label: t('pages.system.genScheme.code'),
      minWidth: 112,
      className: 'font-mono-code',
      showOverflowTooltip: true
    },
    {
      prop: 'moduleName',
      label: t('pages.system.genScheme.module'),
      minWidth: 80,
      className: 'font-mono-code',
      showOverflowTooltip: true
    },
    {
      prop: 'basePackage',
      label: t('pages.system.genScheme.basePackage'),
      minWidth: 140,
      className: 'font-mono-code',
      showOverflowTooltip: true
    },
    {
      prop: 'author',
      label: t('pages.system.genScheme.author'),
      width: 84,
      showOverflowTooltip: true
    },
    { prop: 'status', label: t('pages.system.genScheme.status'), width: 84, useSlot: true },
    {
      prop: 'operation',
      label: t('table.column.operation'),
      width: 196,
      fixed: fixedRight.value,
      useSlot: true
    }
  ]

  const {
    data: rows,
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
    selectedRows: selected,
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
      const page = await fetchGenSchemePage({ pageNum, pageSize, name })
      return { pageNumber: pageNum, ...page }
    },
    apiParams: { pageNum: 1, pageSize: 20 },
    urlSync: true,
    persistKey: 'sys:gen-scheme',
    shortcuts: true,
    columnsFactory
  })

  const filtering = computed(() => !!searchParams.name)
  watch(
    () => [searchParams.name] as const,
    ([queryName]) => {
      name.value = queryName ?? ''
    },
    { immediate: true }
  )
  function search() {
    replaceSearchParams({ name: name.value.trim() || undefined })
    return fetchData()
  }
  function resetSearch() {
    name.value = ''
    return resetSearchParams()
  }

  const requiredErrors = computed(() => ({
    schemeName: !form.schemeName?.trim() ? t('pages.system.genScheme.nameRequired') : '',
    schemeCode: !form.schemeCode?.trim() ? t('pages.system.genScheme.codeRequired') : '',
    moduleName: !form.moduleName?.trim() ? t('pages.system.genScheme.moduleRequired') : '',
    basePackage: !form.basePackage?.trim() ? t('pages.system.genScheme.packageRequired') : '',
    author: !form.author?.trim() ? t('pages.system.genScheme.authorRequired') : ''
  }))

  const { markClean, beforeClose } = useFormDirtyGuard(() => form, {
    enabled: visible,
    watchRouteLeave: true
  })
  const handleCancel = () =>
    beforeClose(() => {
      visible.value = false
    })

  function openCreate() {
    Object.assign(form, {
      id: '',
      schemeName: '',
      schemeCode: '',
      moduleName: 'system',
      basePackage: 'com.mugsun.boot',
      tablePrefix: '',
      author: '',
      parentMenuId: '',
      remark: ''
    })
    submitted.value = false
    markClean()
    visible.value = true
  }

  function openEdit(row: GenScheme) {
    Object.assign(form, {
      id: String(row.id),
      schemeName: row.schemeName,
      schemeCode: row.schemeCode,
      moduleName: row.moduleName,
      basePackage: row.basePackage,
      tablePrefix: row.tablePrefix || '',
      author: row.author,
      parentMenuId: row.parentMenuId ? String(row.parentMenuId) : '',
      remark: row.remark || ''
    })
    submitted.value = false
    markClean()
    visible.value = true
  }

  async function submit() {
    if (!formRef.value || saving.value) return
    submitted.value = true
    if (Object.values(requiredErrors.value).some(Boolean)) return
    await formRef.value.validate(async (valid) => {
      if (!valid) return
      saving.value = true
      try {
        await fetchSaveGenScheme({ ...form, id: form.id || undefined })
        visible.value = false
        ElMessage.success(t('pages.system.genScheme.saved'))
        await (!form.id ? refreshCreate() : refreshUpdate())
      } catch {
        /* http 拦截器已弹错 */
      } finally {
        saving.value = false
      }
    })
  }

  async function enableOne(row: GenScheme) {
    try {
      await fetchEnableGenScheme(String(row.id))
      ElMessage.success(t('pages.system.genScheme.enabledDone', { name: row.schemeName }))
      await refreshData()
    } catch {
      /* http 拦截器已弹错 */
    }
  }

  async function removeIds(ids: string[]) {
    try {
      await ElMessageBox.confirm(
        t('pages.system.genScheme.removeConfirm', { count: ids.length }),
        t('pages.system.genScheme.removeTitle'),
        { type: 'warning' }
      )
    } catch {
      return
    }
    try {
      await fetchRemoveGenScheme(ids)
    } catch {
      return
    }
    await refreshRemove()
  }

  function removeOne(row: GenScheme) {
    removeIds([String(row.id)])
  }

  function removeSelected() {
    if (!selected.value.length) {
      ElMessage.warning(t('pages.system.genScheme.selectDelete'))
      return
    }
    removeIds(selected.value.map((row) => String(row.id)))
  }

  onDeactivated(() => {
    visible.value = false
    ElMessageBox.close()
  })
</script>

<style scoped>
  .art-table-card :deep(.el-card__body) {
    display: flex;
    flex-direction: column;
  }

  .toolbar {
    display: flex;
    flex-shrink: 0;
    flex-wrap: wrap;
    gap: 8px;
    align-items: center;
    margin-bottom: 12px;
  }

  .toolbar :deep(.el-button + .el-button) {
    margin-left: 0;
  }

  .name-input {
    width: min(220px, 100%);
  }

  .gen-scheme-table-wrap {
    flex: 1;
    min-height: 0;
  }

  .gen-scheme-table :deep(.el-table__header .cell) {
    white-space: nowrap;
  }

  .gen-scheme-table :deep(.el-table__cell .cell) {
    padding: 0 8px;
  }

  .gen-scheme-op-actions {
    display: inline-flex;
    gap: 6px;
    align-items: center;
    white-space: nowrap;
  }

  .gen-scheme-op-actions :deep(.el-button + .el-button) {
    margin-left: 0;
  }

  .art-table-card :deep(.el-alert) {
    flex-shrink: 0;
    margin-bottom: 12px;
  }
</style>
