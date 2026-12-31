<template>
  <div class="api-scope-page art-full-height">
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
        class="as-header"
        @refresh="refreshData"
      >
        <template #left>
          <ElButton
            data-gate-action="create"
            v-perm="'sys:api-scope:save'"
            type="primary"
            @click="openEdit()"
            ><ArtSvgIcon icon="ri:add-line" class="btn-icon" />{{
              $t('pages.system.apiScope.add')
            }}</ElButton
          >
        </template>
      </ArtTableHeader>
      <ArtTable
        :data="rows as CrudRow[]"
        :loading="loading"
        :columns="columns"
        :pagination="paginationMobile"
        :empty-text="$t('pages.system.apiScope.empty')"
        :error-message="error?.message"
        :has-active-filters="!!searchParams.name"
        @retry="refreshData"
        @reset-filters="resetSearch"
        @pagination:size-change="handleSizeChange"
        @pagination:current-change="handleCurrentChange"
      >
        <template #scopeType="{ row }">{{
          row.scopeType === 2
            ? $t('pages.system.apiScope.typeBiz')
            : $t('pages.system.apiScope.typeSystem')
        }}</template>
        <template #status="{ row }">
          <ElTag :type="row.status === 1 ? 'success' : 'info'" size="small">
            {{
              row.status === 1
                ? $t('pages.system.apiScope.enabled')
                : $t('pages.system.apiScope.disabled')
            }}
          </ElTag>
        </template>
        <template #grantCount="{ row }">{{ row.grantCount || 0 }}</template>
        <template #operation="{ row }">
          <ElButton
            data-gate-action="edit"
            v-perm="'sys:api-scope:grant'"
            link
            type="primary"
            @click="openGrant(row)"
            ><ArtSvgIcon icon="ri:shield-keyhole-line" class="btn-icon" />{{
              $t('pages.system.apiScope.grant')
            }}</ElButton
          >
          <ElButton
            data-gate-action="edit"
            v-perm="'sys:api-scope:save'"
            link
            type="primary"
            @click="openEdit(row)"
            ><ArtSvgIcon icon="ri:edit-line" class="btn-icon" />{{ $t('common.edit') }}</ElButton
          >
          <ElButton
            data-gate-action="delete"
            v-perm="'sys:api-scope:remove'"
            link
            type="danger"
            @click="removeRow(row)"
            ><ArtSvgIcon icon="ri:delete-bin-line" class="btn-icon" />{{
              $t('pages.system.apiScope.delete')
            }}</ElButton
          >
        </template>
      </ArtTable>
    </ElCard>

    <ElDialog
      v-model="editVisible"
      :before-close="beforeClose"
      :title="form.id ? $t('pages.system.apiScope.edit') : $t('pages.system.apiScope.add')"
      width="min(520px, 94vw)"
      align-center
      destroy-on-close
      :close-on-click-modal="false"
    >
      <p class="hint">{{ $t('pages.system.apiScope.hint') }}</p>
      <ElForm :disabled="saving" ref="formRef" :model="form" label-width="auto">
        <ElFormItem
          :label="$t('pages.system.apiScope.name')"
          prop="scopeName"
          :rules="[
            {
              required: true,
              whitespace: true,
              message: t('pages.system.apiScope.nameRequired'),
              trigger: 'blur'
            }
          ]"
        >
          <ElInput
            v-model="form.scopeName"
            maxlength="64"
            show-word-limit
            :placeholder="$t('pages.system.apiScope.namePlaceholder')"
          />
        </ElFormItem>
        <ElFormItem
          :label="$t('pages.system.apiScope.code')"
          prop="resourceCode"
          :rules="[
            {
              required: true,
              whitespace: true,
              message: t('pages.system.apiScope.codeRequired'),
              trigger: 'blur'
            }
          ]"
        >
          <ElInput
            v-model="form.resourceCode"
            maxlength="64"
            :placeholder="$t('pages.system.apiScope.codePlaceholder')"
          />
        </ElFormItem>
        <ElFormItem
          :label="$t('pages.system.apiScope.path')"
          prop="scopePath"
          :rules="[
            {
              required: true,
              whitespace: true,
              message: t('pages.system.apiScope.pathRequired'),
              trigger: 'blur'
            }
          ]"
        >
          <ElInput
            v-model="form.scopePath"
            :placeholder="$t('pages.system.apiScope.pathPlaceholder')"
          />
        </ElFormItem>
        <ElFormItem :label="$t('pages.system.apiScope.scopeType')">
          <ElSelect v-model="form.scopeType" class="full">
            <ElOption :value="1" :label="$t('pages.system.apiScope.typeSystem')" />
            <ElOption :value="2" :label="$t('pages.system.apiScope.typeBiz')" />
          </ElSelect>
        </ElFormItem>
        <ElFormItem :label="$t('pages.system.apiScope.status')">
          <ElSwitch v-model="form.status" :active-value="1" :inactive-value="0" />
        </ElFormItem>
        <ElFormItem :label="$t('pages.system.apiScope.remark')">
          <ElInput
            v-model="form.remark"
            maxlength="255"
            :placeholder="$t('pages.system.apiScope.remarkPlaceholder')"
          />
        </ElFormItem>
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

    <ElDialog
      v-model="grantVisible"
      :before-close="beforeGrantClose"
      :title="$t('pages.system.apiScope.grantTitle', { name: grantName })"
      width="min(480px, 94vw)"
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
      <div v-if="!failed" v-loading="grantLoading">
        <p class="hint">{{ $t('pages.system.apiScope.grantHint') }}</p>
        <ElCheckboxGroup
          v-if="roleOptions.length"
          v-model="checkedRoles"
          :disabled="!canGrant"
          class="roles"
        >
          <ElCheckbox v-for="role in roleOptions" :key="role.id" :value="role.id">
            {{ role.roleName }}（{{ role.roleCode }}）
          </ElCheckbox>
        </ElCheckboxGroup>
        <p v-else-if="!grantLoading" class="hint" role="status">
          {{ $t('pages.system.apiScope.grantEmpty') }}
        </p>
      </div>
      <template #footer>
        <ElButton data-gate-ignore="shell" @click="cancelGrant">{{ $t('common.cancel') }}</ElButton>
        <ElButton
          data-gate-action="edit"
          type="primary"
          :loading="granting"
          :disabled="!canGrant"
          @click="saveGrant"
          >{{ $t('common.confirm') }}</ElButton
        >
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
  import type { FormInstance } from 'element-plus'
  import { computed, watch, onDeactivated, reactive, ref } from 'vue'
  import { useI18n } from 'vue-i18n'
  import { ElMessageBox } from 'element-plus'
  import ArtTableHeader from '@/components/core/tables/art-table-header/index.vue'
  import {
    fetchApiScopePage,
    fetchApiScopeRoles,
    fetchGrantApiScope,
    fetchRemoveApiScope,
    fetchSaveApiScope
  } from '@/api/api-scope'

  defineOptions({ name: 'ApiScope' })

  type ApiScopeRow = Awaited<ReturnType<typeof fetchApiScopePage>>['records'][number]

  const { t } = useI18n()
  const saving = ref(false)
  const editOpen = ref(false)
  const grantVisible = ref(false)
  const grantName = ref('')
  type RoleOption = Awaited<ReturnType<typeof fetchApiScopeRoles>>['roles'][number]
  const {
    options: roleOptions,
    checked: checkedRoles,
    loading: grantLoading,
    failed,
    saving: granting,
    canSave: canGrant,
    changes,
    generation,
    open,
    retry,
    close,
    submit: submitGrant
  } = useGrantEditor<RoleOption, string>(async (id) => {
    const { roles, checked } = await fetchApiScopeRoles(id)
    return { options: roles, checked }
  })
  const { beforeGrantClose, cancelGrant } = useGrantDirtyGuard(grantVisible, changes, generation)
  watch(
    grantVisible,
    (visible) => {
      if (!visible) close()
    },
    { flush: 'sync' }
  )
  const searchForm = ref({ name: '' })
  const formRef = ref<FormInstance>()
  const form = reactive({
    id: '' as string | number | '',
    scopeName: '',
    resourceCode: '',
    scopePath: '',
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
      label: t('pages.system.apiScope.searchName'),
      type: 'input',
      props: { placeholder: t('pages.system.apiScope.namePlaceholder'), clearable: true }
    }
  ])

  const columnsFactory = (): ColumnOption[] => [
    { type: 'index', label: t('table.column.index'), width: 64, fixed: 'left' },
    {
      prop: 'scopeName',
      label: t('pages.system.apiScope.name'),
      minWidth: 132,
      fixed: 'left',
      showOverflowTooltip: true
    },
    {
      prop: 'resourceCode',
      label: t('pages.system.apiScope.code'),
      minWidth: 128,
      className: 'font-mono-code',
      showOverflowTooltip: true
    },
    {
      prop: 'scopePath',
      label: t('pages.system.apiScope.path'),
      minWidth: 160,
      className: 'font-mono-code',
      showOverflowTooltip: true
    },
    { prop: 'scopeType', label: t('pages.system.apiScope.scopeType'), width: 92, useSlot: true },
    {
      prop: 'status',
      label: t('pages.system.apiScope.status'),
      width: 76,
      align: 'center',
      useSlot: true
    },
    {
      prop: 'grantCount',
      label: t('pages.system.apiScope.granted'),
      width: 76,
      align: 'right',
      className: 'tabular-nums',
      useSlot: true
    },
    {
      prop: 'operation',
      label: t('table.column.operation'),
      width: 220,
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
    listApi: fetchApiScopePage,
    apiParams: { pageNum: 1, pageSize: 10 },
    urlSync: true,
    persistKey: 'sys-api-scope',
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

  const load = refreshData

  function openEdit(row?: ApiScopeRow) {
    form.id = row?.id ?? ''
    form.scopeName = row?.scopeName ?? ''
    form.resourceCode = row?.resourceCode ?? ''
    form.scopePath = row?.scopePath ?? ''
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
    if (saving.value) return
    saving.value = true
    try {
      await fetchSaveApiScope({
        id: form.id || undefined,
        scopeName: form.scopeName.trim(),
        resourceCode: form.resourceCode.trim(),
        scopePath: form.scopePath.trim(),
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

  function openGrant(row: { id?: string | number; scopeName?: string }) {
    if (row.id == null || row.id === '') return
    grantName.value = row.scopeName || String(row.id)
    grantVisible.value = true
    return open(row.id)
  }

  async function saveGrant() {
    if (!grantVisible.value) return
    if (await submitGrant(grantName.value, (id, ids) => fetchGrantApiScope(String(id), ids))) {
      grantVisible.value = false
      await load()
    }
  }

  async function removeRow(row: ApiScopeRow) {
    try {
      await ElMessageBox.confirm(
        t('pages.system.apiScope.deleteConfirm', { name: row.scopeName }),
        t('pages.system.apiScope.deleteTitle'),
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
      await fetchRemoveApiScope([row.id])
      await refreshRemove()
    } catch {
      /* http 拦截器已弹错 */
    }
  }

  onDeactivated(() => {
    editOpen.value = false
    grantVisible.value = false
  })
</script>

<style scoped>
  .art-table-card :deep(.el-card__body) {
    display: flex;
    flex-direction: column;
  }

  .as-header {
    flex-shrink: 0;
    margin-bottom: 12px;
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

  .roles {
    display: flex;
    flex-direction: column;
    gap: 8px;
    align-items: flex-start;
    max-height: 280px;
    overflow: auto;
  }
</style>
