<!-- 站内信模板：按标题查找，内置欢迎模板不能删 -->
<template>
  <div class="msg-template-page art-full-height">
    <ElCard class="art-table-card">
      <div class="mt-body">
        <ArtTableHeader
          v-model:columns="columnChecks"
          :loading="loading"
          layout="refresh,size,fullscreen,columns,settings"
          @refresh="refreshData"
        >
          <template #left>
            <div class="mt-toolbar">
              <div class="mt-filters">
                <ElInput
                  type="search"
                  v-model="keyword"
                  clearable
                  class="mt-search"
                  :placeholder="$t('pages.system.messageTemplate.searchPlaceholder')"
                  @keyup.enter="search"
                  @clear="resetSearch"
                />
                <ElButton data-gate-action="query" type="primary" plain @click="search"
                  ><ArtSvgIcon icon="ri:search-line" class="btn-icon" />{{
                    $t('pages.system.messageTemplate.search')
                  }}</ElButton
                >
                <ElButton data-gate-action="query" @click="resetSearch">{{
                  $t('pages.system.messageTemplate.reset')
                }}</ElButton>
              </div>
              <div class="mt-actions">
                <ElButton
                  data-gate-action="create"
                  v-perm="'sys:message:manage'"
                  type="primary"
                  @click="showDialog('add')"
                  ><ArtSvgIcon icon="ri:add-line" class="btn-icon" />{{
                    $t('pages.system.messageTemplate.addBtn')
                  }}</ElButton
                >
                <ElButton
                  data-gate-action="delete"
                  v-perm="'sys:message:manage'"
                  type="danger"
                  :disabled="!selectedRows.length"
                  plain
                  @click="deleteSelected"
                  ><ArtSvgIcon icon="ri:delete-bin-line" class="btn-icon" />{{
                    $t('pages.system.messageTemplate.deleteSelected')
                  }}</ElButton
                >
              </div>
            </div>
          </template>
        </ArtTableHeader>

        <div class="mt-table-wrap">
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
            <template #operation="{ row }">
              <ElButton
                data-gate-action="edit"
                v-perm="'sys:message:manage'"
                link
                type="primary"
                @click="showDialog('edit', row)"
                ><ArtSvgIcon icon="ri:edit-line" class="btn-icon" />{{
                  $t('common.edit')
                }}</ElButton
              >
              <ElButton
                data-gate-action="delete"
                v-if="canSelect(row)"
                v-perm="'sys:message:manage'"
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
          ? $t('pages.system.messageTemplate.editTitle')
          : $t('pages.system.messageTemplate.addBtn')
      "
      width="min(560px, 94vw)"
      align-center
      :close-on-click-modal="false"
    >
      <ElForm ref="formRef" :model="form" :rules="rules" label-width="auto">
        <ElFormItem
          :label="$t('pages.system.messageTemplate.codeLabel')"
          prop="code"
          :error="submitted ? requiredErrors.code : undefined"
        >
          <ElInput
            v-model="form.code"
            :disabled="!!form.id"
            :placeholder="$t('pages.system.messageTemplate.codePlaceholder')"
          />
        </ElFormItem>
        <ElFormItem
          :label="$t('pages.system.messageTemplate.titleLabel')"
          prop="title"
          :error="submitted ? requiredErrors.title : undefined"
        >
          <ElInput
            v-model="form.title"
            maxlength="255"
            :placeholder="
              $t('pages.system.messageTemplate.titlePlaceholder', {
                key: '{key}',
                name: '{name}'
              })
            "
          />
        </ElFormItem>
        <ElFormItem :label="$t('pages.system.messageTemplate.contentLabel')" prop="content">
          <ElInput
            v-model="form.content"
            type="textarea"
            :rows="4"
            maxlength="20000"
            :placeholder="
              $t('pages.system.messageTemplate.contentPlaceholder', {
                key: '{key}',
                name: '{name}',
                role: '{role}'
              })
            "
          />
        </ElFormItem>
      </ElForm>
      <TemplateVarPreview
        v-if="dialogVisible"
        :key="form.id ?? 'new'"
        :subject="form.title"
        :content="form.content"
      />
      <template #footer>
        <ElButton data-gate-ignore="shell" :disabled="dialogSaving" @click="handleCancel">{{
          $t('common.cancel')
        }}</ElButton>
        <ElButton data-gate-action="edit" type="primary" :loading="dialogSaving" @click="submit">{{
          $t('pages.system.messageTemplate.submitBtn')
        }}</ElButton>
      </template>
    </ElDialog>
  </div>
</template>

<script setup lang="ts">
  import TemplateVarPreview from '@/views/system/shared/TemplateVarPreview.vue'
  import { useFormDirtyGuard } from '@/hooks/core/useFormDirtyGuard'
  import { useCrud, type CrudRow } from '@/hooks/core/useCrud'
  import ArtTable from '@/components/core/tables/art-table/index.vue'
  import ArtTableHeader from '@/components/core/tables/art-table-header/index.vue'
  import { computed, reactive, ref, watch, nextTick } from 'vue'
  import { useWindowSize } from '@vueuse/core'
  import type { FormInstance, FormRules } from 'element-plus'
  import { ElMessage, ElMessageBox } from 'element-plus'
  import { useI18n } from 'vue-i18n'
  import { fetchMsgTemplatePage, fetchRemoveMsgTemplate, fetchSaveMsgTemplate } from '@/api/message'

  defineOptions({ name: 'MessageTemplate' })

  const { t } = useI18n()
  const { width: winWidth } = useWindowSize()
  const narrow = computed(() => winWidth.value <= 768)
  const BUILTIN = new Set(['welcome'])
  const keyword = ref('')
  const dialogVisible = ref(false)
  const dialogSaving = ref(false)
  const submitted = ref(false)
  const formRef = ref<FormInstance>()
  const form = reactive({ id: undefined as string | undefined, code: '', title: '', content: '' })

  const emptyText = computed(() =>
    filtering.value
      ? t('pages.system.messageTemplate.emptySearch')
      : t('pages.system.messageTemplate.emptyList')
  )
  const canSelect = (row: { code?: string }) => !BUILTIN.has(row.code || '')
  const rules = computed<FormRules>(() => ({
    code: [
      { required: true, message: t('pages.system.messageTemplate.ruleCode'), trigger: 'blur' },
      {
        pattern: /^[a-z][a-z0-9_]{0,63}$/,
        message: t('pages.system.messageTemplate.ruleCodeFormat'),
        trigger: 'blur'
      }
    ],
    title: [
      { required: true, message: t('pages.system.messageTemplate.ruleTitle'), trigger: 'blur' }
    ]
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
      const page = await fetchMsgTemplatePage({ pageNum, pageSize, name })
      return { pageNumber: pageNum, ...page }
    },
    apiParams: { pageNum: 1, pageSize: 10 },
    urlSync: true,
    persistKey: 'sys-message-template',
    shortcuts: true,
    columnsFactory: () => [
      { type: 'selection', width: 48, fixed: narrow.value ? false : 'left', selectable: canSelect },
      {
        prop: 'code',
        label: t('pages.system.messageTemplate.colCode'),
        width: 156,
        fixed: narrow.value ? false : 'left',
        className: 'font-mono-code',
        showOverflowTooltip: true
      },
      {
        prop: 'title',
        label: t('pages.system.messageTemplate.titleLabel'),
        minWidth: 220,
        showOverflowTooltip: true
      },
      {
        prop: 'operation',
        label: t('pages.system.messageTemplate.colOperation'),
        width: 164,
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

  const requiredErrors = computed(() => ({
    code: !form.code?.trim() ? t('pages.system.messageTemplate.ruleCode') : '',
    title: !form.title?.trim() ? t('pages.system.messageTemplate.ruleTitle') : ''
  }))

  const { markClean, beforeClose } = useFormDirtyGuard(() => form, {
    enabled: dialogVisible,
    watchRouteLeave: true
  })
  const handleCancel = () =>
    beforeClose(() => {
      dialogVisible.value = false
    })

  type TemplateRow = Omit<typeof form, 'id'> & { id: string | number }
  const showDialog = (type: 'add' | 'edit', row: Partial<TemplateRow> = {}) => {
    Object.assign(form, {
      id: type === 'edit' ? row.id : undefined,
      code: type === 'edit' ? row.code : '',
      title: type === 'edit' ? row.title : '',
      content: type === 'edit' ? row.content || '' : ''
    })
    submitted.value = false
    markClean()
    dialogVisible.value = true
    nextTick(() => formRef.value?.clearValidate())
  }

  const submit = async () => {
    if (dialogSaving.value) return
    submitted.value = true
    if (Object.values(requiredErrors.value).some(Boolean)) return
    const valid = await formRef.value?.validate().catch(() => false)
    if (!valid) return
    dialogSaving.value = true
    try {
      await fetchSaveMsgTemplate({ ...form })
      dialogVisible.value = false
      await (!form.id ? refreshCreate() : refreshUpdate())
    } catch {
      /* 失败提示由请求层展示，弹窗保持打开方便修正 */
    } finally {
      dialogSaving.value = false
    }
  }

  const deleteRow = async (row: TemplateRow) => {
    try {
      await ElMessageBox.confirm(
        t('pages.system.messageTemplate.deleteConfirm', { name: row.title }),
        t('pages.system.messageTemplate.deleteTitle'),
        { type: 'warning' }
      )
    } catch {
      return
    }
    try {
      await fetchRemoveMsgTemplate([row.id])
      await refreshRemove()
    } catch {
      /* 失败提示由请求层展示 */
    }
  }

  const deleteSelected = async () => {
    if (!selectedRows.value.length) {
      ElMessage.warning(t('pages.system.messageTemplate.deleteEmpty'))
      return
    }
    try {
      await ElMessageBox.confirm(
        t('pages.system.messageTemplate.deleteBatchConfirm', { count: selectedRows.value.length }),
        t('pages.system.messageTemplate.deleteTitle'),
        { type: 'warning' }
      )
    } catch {
      return
    }
    try {
      await fetchRemoveMsgTemplate(selectedRows.value.map((row) => row.id as string | number))
      await refreshRemove()
    } catch {
      /* 失败提示由请求层展示 */
    }
  }
</script>

<style lang="scss" scoped>
  .mt-body {
    display: flex;
    flex-direction: column;
    height: 100%;
  }

  .mt-table-wrap {
    flex: 1;
    min-height: 0;
  }

  .mt-toolbar {
    display: flex;
    flex-wrap: wrap;
    gap: 8px 12px;
    align-items: center;
    justify-content: space-between;
    margin-bottom: 12px;
  }

  .mt-filters,
  .mt-actions {
    display: flex;
    flex-wrap: wrap;
    gap: 8px;
    align-items: center;
  }

  .mt-toolbar :deep(.el-button + .el-button) {
    margin-left: 0;
  }

  .mt-search {
    width: 220px;
  }
</style>
