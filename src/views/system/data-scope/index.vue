<template>
  <div class="data-scope-page art-full-height">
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
        class="ds-header"
        @refresh="refreshData"
      >
        <template #left>
          <ElButton
            data-gate-action="create"
            v-perm="'sys:data-scope:save'"
            type="primary"
            @click="openEdit()"
            ><ArtSvgIcon icon="ri:add-line" class="btn-icon" />{{
              $t('pages.system.dataScope.add')
            }}</ElButton
          >
          <span class="effective">
            {{ $t('pages.system.dataScope.effective') }}：
            <template v-if="effective.length">
              <ElTag v-for="item in effective" :key="item.table" class="tag">
                {{ item.table }} · {{ scopeLabel(item.scopeType) }}
              </ElTag>
            </template>
            <span v-else>{{ $t('pages.system.dataScope.effectiveEmpty') }}</span>
          </span>
        </template>
      </ArtTableHeader>
      <ArtTable
        :data="rows as CrudRow[]"
        :loading="loading"
        :columns="columns"
        :pagination="paginationMobile"
        :empty-text="$t('pages.system.dataScope.empty')"
        :error-message="error?.message"
        :has-active-filters="!!searchParams.name"
        @retry="refreshData"
        @reset-filters="resetSearch"
        @pagination:size-change="handleSizeChange"
        @pagination:current-change="handleCurrentChange"
      >
        <template #scopeType="{ row }">{{ scopeLabel(row.scopeType) }}</template>
        <template #status="{ row }">
          <ElTag :type="row.status === 1 ? 'success' : 'info'" size="small">
            {{
              row.status === 1
                ? $t('pages.system.dataScope.enabled')
                : $t('pages.system.dataScope.disabled')
            }}
          </ElTag>
        </template>
        <template #operation="{ row }">
          <ElButton
            data-gate-action="edit"
            v-perm="'sys:data-scope:save'"
            link
            type="primary"
            @click="openEdit(row)"
            ><ArtSvgIcon icon="ri:edit-line" class="btn-icon" />{{ $t('common.edit') }}</ElButton
          >
          <ElButton
            data-gate-action="delete"
            v-perm="'sys:data-scope:remove'"
            link
            type="danger"
            @click="removeRow(row)"
            ><ArtSvgIcon icon="ri:delete-bin-line" class="btn-icon" />{{
              $t('pages.system.dataScope.delete')
            }}</ElButton
          >
        </template>
      </ArtTable>
    </ElCard>

    <ElDialog
      v-model="editVisible"
      :before-close="beforeClose"
      :title="form.id ? $t('pages.system.dataScope.edit') : $t('pages.system.dataScope.add')"
      width="min(640px, 94vw)"
      align-center
      destroy-on-close
      :close-on-click-modal="false"
    >
      <p class="hint">{{ $t('pages.system.dataScope.hint') }}</p>
      <ElForm
        :disabled="saving"
        ref="formRef"
        :model="form"
        :label-width="formLabelWidth"
        class="ds-dialog-form"
      >
        <ElRow :gutter="16">
          <ElCol :xs="24" :sm="12">
            <ElFormItem
              :label="$t('pages.system.dataScope.name')"
              prop="scopeName"
              :rules="[
                {
                  required: true,
                  whitespace: true,
                  message: t('pages.system.dataScope.nameRequired'),
                  trigger: 'blur'
                }
              ]"
            >
              <ElInput
                v-model="form.scopeName"
                maxlength="64"
                show-word-limit
                :placeholder="$t('pages.system.dataScope.namePlaceholder')"
              />
            </ElFormItem>
          </ElCol>
          <ElCol :xs="24" :sm="12">
            <ElFormItem
              :label="$t('pages.system.dataScope.code')"
              prop="resourceCode"
              :rules="[
                {
                  required: true,
                  whitespace: true,
                  message: t('pages.system.dataScope.codeRequired'),
                  trigger: 'blur'
                }
              ]"
            >
              <ElInput
                v-model="form.resourceCode"
                maxlength="64"
                :placeholder="$t('pages.system.dataScope.codePlaceholder')"
              />
            </ElFormItem>
          </ElCol>

          <ElCol :xs="24" :sm="12">
            <ElFormItem
              :label="$t('pages.system.dataScope.table')"
              prop="tableName"
              :rules="[
                {
                  required: true,
                  whitespace: true,
                  message: t('pages.system.dataScope.tableNameRequired'),
                  trigger: 'blur'
                }
              ]"
            >
              <ElInput
                v-model="form.tableName"
                :placeholder="$t('pages.system.dataScope.tablePlaceholder')"
              />
            </ElFormItem>
          </ElCol>
          <ElCol :xs="24" :sm="12">
            <ElFormItem :label="$t('pages.system.dataScope.scopeType')">
              <ElSelect v-model="form.scopeType" class="full">
                <ElOption :value="1" :label="$t('pages.system.dataScope.scopeAll')" />
                <ElOption :value="2" :label="$t('pages.system.dataScope.scopeDept')" />
                <ElOption :value="3" :label="$t('pages.system.dataScope.scopeDeptChild')" />
                <ElOption :value="4" :label="$t('pages.system.dataScope.scopeSelf')" />
              </ElSelect>
            </ElFormItem>
          </ElCol>

          <ElCol :xs="24" :sm="12">
            <ElFormItem
              :label="$t('pages.system.dataScope.deptColumn')"
              prop="deptColumn"
              :rules="[
                {
                  required: true,
                  whitespace: true,
                  message: t('pages.system.dataScope.deptColumnRequired'),
                  trigger: 'blur'
                }
              ]"
            >
              <ElInput
                v-model="form.deptColumn"
                :placeholder="$t('pages.system.dataScope.deptPlaceholder')"
              />
            </ElFormItem>
          </ElCol>
          <ElCol :xs="24" :sm="12">
            <ElFormItem
              :label="$t('pages.system.dataScope.userColumn')"
              prop="userColumn"
              :rules="[
                {
                  required: true,
                  whitespace: true,
                  message: t('pages.system.dataScope.userColumnRequired'),
                  trigger: 'blur'
                }
              ]"
            >
              <ElInput
                v-model="form.userColumn"
                :placeholder="$t('pages.system.dataScope.userPlaceholder')"
              />
            </ElFormItem>
          </ElCol>

          <ElCol :xs="24" :sm="12">
            <ElFormItem :label="$t('pages.system.dataScope.status')">
              <ElSwitch v-model="form.status" :active-value="1" :inactive-value="0" />
            </ElFormItem>
          </ElCol>
          <ElCol :xs="24" :sm="12">
            <ElFormItem :label="$t('pages.system.dataScope.remark')">
              <ElInput
                v-model="form.remark"
                maxlength="255"
                :placeholder="$t('pages.system.dataScope.remarkPlaceholder')"
              />
            </ElFormItem>
          </ElCol>
        </ElRow>
      </ElForm>
      <template #footer>
        <ElButton data-gate-ignore="shell" @click="editVisible = false">{{
          $t('common.cancel')
        }}</ElButton>
        <ElButton data-gate-action="edit" type="primary" :loading="saving" @click="save">{{
          $t('common.confirm')
        }}</ElButton>
      </template>
    </ElDialog>
  </div>
</template>

<script setup lang="ts">
  import { useCrud, type CrudRow } from '@/hooks/core/useCrud'
  import type { ColumnOption } from '@/types/component'
  import { useFormDirtyGuard } from '@/hooks/core/useFormDirtyGuard'
  import { useDialogSession } from '@/views/system/role/modules/useDialogSession'
  import type { FormInstance } from 'element-plus'
  import { computed, onDeactivated, reactive, ref, watch } from 'vue'
  import { useI18n } from 'vue-i18n'
  import { ElMessage, ElMessageBox } from 'element-plus'
  import ArtTableHeader from '@/components/core/tables/art-table-header/index.vue'
  import {
    fetchDataScopeEffective,
    fetchDataScopePage,
    fetchRemoveDataScope,
    fetchSaveDataScope
  } from '@/api/data-scope'

  defineOptions({ name: 'DataScope' })

  type DataScopeRow = Awaited<ReturnType<typeof fetchDataScopePage>>['records'][number]

  const { t, locale } = useI18n()
  const formLabelWidth = computed(() => (locale.value === 'en' ? '114px' : '84px'))
  const saving = ref(false)
  const effective = ref<
    Array<{ table: string; deptColumn: string; userColumn: string; scopeType: number }>
  >([])
  const editOpen = ref(false)
  const searchForm = ref({ name: '' })
  const formRef = ref<FormInstance>()
  const form = reactive({
    id: '' as string | number | '',
    scopeName: '',
    resourceCode: '',
    tableName: '',
    deptColumn: '',
    userColumn: '',
    scopeType: 1,
    status: 1,
    remark: ''
  })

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

  const searchItems = computed(() => [
    {
      key: 'name',
      label: t('pages.system.dataScope.searchName'),
      type: 'input',
      props: { placeholder: t('pages.system.dataScope.namePlaceholder'), clearable: true }
    }
  ])

  function scopeLabel(type: number) {
    if (type === 2) return t('pages.system.dataScope.scopeDept')
    if (type === 3) return t('pages.system.dataScope.scopeDeptChild')
    if (type === 4) return t('pages.system.dataScope.scopeSelf')
    return t('pages.system.dataScope.scopeAll')
  }

  const columnsFactory = (): ColumnOption[] => [
    { type: 'index', label: t('table.column.index'), width: 64, fixed: 'left' },
    {
      prop: 'scopeName',
      label: t('pages.system.dataScope.name'),
      minWidth: 130,
      fixed: 'left',
      showOverflowTooltip: true
    },
    {
      prop: 'resourceCode',
      label: t('pages.system.dataScope.code'),
      minWidth: 124,
      className: 'font-mono-code',
      showOverflowTooltip: true
    },
    {
      prop: 'tableName',
      label: t('pages.system.dataScope.table'),
      minWidth: 108,
      className: 'font-mono-code',
      showOverflowTooltip: true
    },
    {
      prop: 'deptColumn',
      label: t('pages.system.dataScope.deptColumn'),
      minWidth: 92,
      className: 'font-mono-code',
      showOverflowTooltip: true
    },
    {
      prop: 'userColumn',
      label: t('pages.system.dataScope.userColumn'),
      minWidth: 88,
      className: 'font-mono-code',
      showOverflowTooltip: true
    },
    { prop: 'scopeType', label: t('pages.system.dataScope.scopeType'), width: 124, useSlot: true },
    {
      prop: 'status',
      label: t('pages.system.dataScope.status'),
      width: 76,
      align: 'center',
      useSlot: true
    },
    {
      prop: 'operation',
      label: t('table.column.operation'),
      width: 144,
      fixed: 'right',
      useSlot: true
    }
  ]

  // 规则和生效摘要属于同一轮查询，仅采纳最新请求的响应。
  const fetchScopeList = async (params: Record<string, unknown>) => {
    const [result, active] = await Promise.all([
      fetchDataScopePage(params),
      fetchDataScopeEffective().catch(() => null)
    ])
    const page = result?.data ?? result
    return { ...page, active }
  }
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
    listApi: fetchScopeList,
    apiParams: { pageNum: 1, pageSize: 10 },
    urlSync: true,
    persistKey: 'sys-data-scope',
    shortcuts: true,
    columnsFactory,
    responseAdapter: (page) => {
      const active: typeof effective.value | { data?: typeof effective.value } | null = page.active
      effective.value = Array.isArray(active) ? active : (active?.data ?? [])
      return {
        records: page.records ?? [],
        total: Number(page.totalRow ?? page.total ?? 0),
        current: page.pageNumber ?? 1,
        size: page.pageSize ?? 10
      }
    }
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

  function openEdit(row?: DataScopeRow) {
    form.id = row?.id ?? ''
    form.scopeName = row?.scopeName ?? ''
    form.resourceCode = row?.resourceCode ?? ''
    form.tableName = row?.tableName ?? ''
    form.deptColumn = row?.deptColumn ?? ''
    form.userColumn = row?.userColumn ?? ''
    form.scopeType = row?.scopeType ?? 1
    form.status = row?.status ?? 1
    form.remark = row?.remark ?? ''
    markClean()
    editOpen.value = true
    saving.value = false
    beginOpen()
  }

  async function save() {
    if (!editOpen.value || saving.value) return
    const current = captureOpen()
    if (!(await formRef.value?.validate().catch(() => false)) || !current()) return
    if (!form.tableName.trim() || !form.deptColumn.trim() || !form.userColumn.trim()) {
      ElMessage.warning(t('pages.system.dataScope.tableRequired'))
      return
    }
    if (saving.value) return
    saving.value = true
    try {
      await fetchSaveDataScope({
        id: form.id || undefined,
        scopeName: form.scopeName.trim(),
        resourceCode: form.resourceCode.trim(),
        tableName: form.tableName.trim(),
        deptColumn: form.deptColumn.trim(),
        userColumn: form.userColumn.trim(),
        scopeType: form.scopeType,
        status: form.status,
        remark: form.remark.trim()
      })
      if (!current()) return
      editOpen.value = false
      await (form.id ? refreshUpdate() : refreshCreate())
    } catch {
      /* http 拦截器已弹错 */
    } finally {
      if (current()) saving.value = false
    }
  }

  async function removeRow(row: DataScopeRow) {
    try {
      await ElMessageBox.confirm(
        t('pages.system.dataScope.deleteConfirm', { name: row.scopeName }),
        t('pages.system.dataScope.deleteTitle'),
        {
          confirmButtonText: t('common.confirm'),
          cancelButtonText: t('common.cancel'),
          type: 'warning'
        }
      )
    } catch {
      return
    }
    try {
      await fetchRemoveDataScope([row.id])
      await refreshRemove()
    } catch {
      /* http 拦截器已弹错 */
    }
  }

  onDeactivated(() => {
    editOpen.value = false
  })
</script>

<style scoped>
  .art-table-card :deep(.el-card__body) {
    display: flex;
    flex-direction: column;
  }

  .ds-header {
    flex-shrink: 0;
    margin-bottom: 12px;
  }

  .ds-dialog-form :deep(.el-form-item) {
    margin-bottom: 16px;
  }

  .effective {
    font-size: 13px;
    color: var(--el-text-color-secondary);
  }

  .tag {
    margin-left: 6px;
  }

  .hint {
    margin: 0 0 12px;
    font-size: 13px;
    line-height: 1.5;
    color: var(--el-text-color-secondary);
  }

  .full {
    width: 100%;
  }
</style>
