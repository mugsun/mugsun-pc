<!-- 客户管理（演示业务，对接 /system/customer）：数据按当前租户的独立数据源路由 -->
<template>
  <div class="customer-page art-full-height">
    <ElCard class="art-table-card">
      <ArtTableHeader v-model:columns="columnChecks" :loading="loading" @refresh="refreshData">
        <template #left>
          <div class="customer-filters">
            <ElInput
              v-model="keyword"
              type="search"
              clearable
              :placeholder="$t('pages.system.customer.searchPlaceholder')"
              style="width: 220px"
              @keyup.enter="search"
              @clear="search"
            />
            <ElButton data-gate-action="query" type="primary" plain @click="search"
              ><ArtSvgIcon icon="ri:search-line" class="btn-icon" />{{
                $t('pages.system.customer.search')
              }}</ElButton
            >
            <ElButton data-gate-action="query" @click="resetSearch">{{
              $t('common.reset')
            }}</ElButton>
          </div>
          <div class="customer-actions">
            <ElButton
              data-gate-action="create"
              v-perm="'sys:customer:save'"
              type="primary"
              @click="showCreate"
              ><ArtSvgIcon icon="ri:add-line" class="btn-icon" />{{
                $t('pages.system.customer.create')
              }}</ElButton
            >
          </div>
        </template>
      </ArtTableHeader>

      <ArtTable
        :data="tableData as CrudRow[]"
        :loading="loading"
        :columns="columns"
        :pagination="paginationMobile"
        :empty-text="emptyText"
        :error-message="error?.message"
        :has-active-filters="filtering"
        @retry="refreshData"
        @reset-filters="resetSearch"
        @pagination:size-change="handleSizeChange"
        @pagination:current-change="handleCurrentChange"
      >
        <template #operation="{ row }">
          <ElButton
            data-gate-action="edit"
            v-perm="'sys:customer:save'"
            link
            type="primary"
            @click="showEdit(row)"
            ><ArtSvgIcon icon="ri:edit-line" class="btn-icon" />{{
              $t('pages.system.customer.edit')
            }}</ElButton
          >
          <ElButton
            data-gate-action="delete"
            v-perm="'sys:customer:remove'"
            link
            type="danger"
            @click="remove(row)"
            ><ArtSvgIcon icon="ri:delete-bin-line" class="btn-icon" />{{
              $t('pages.system.customer.delete')
            }}</ElButton
          >
        </template>
      </ArtTable>
    </ElCard>

    <ElDialog
      v-model="dialogVisible"
      :before-close="beforeClose"
      :title="form.id ? $t('pages.system.customer.editTitle') : $t('pages.system.customer.create')"
      width="min(500px, 94vw)"
      align-center
      destroy-on-close
      :close-on-click-modal="false"
    >
      <ElForm
        ref="formRef"
        :model="form"
        :rules="rules"
        :label-width="locale === 'en' ? '128px' : '84px'"
      >
        <ElFormItem :label="$t('pages.system.customer.name')" prop="name" :error="nameError">
          <ElInput v-model="form.name" :placeholder="$t('pages.system.customer.namePlaceholder')" />
        </ElFormItem>
        <ElFormItem :label="$t('pages.system.customer.phone')" prop="phone">
          <ElInput
            v-model="form.phone"
            :placeholder="$t('pages.system.customer.phonePlaceholder')"
          />
        </ElFormItem>
        <ElFormItem :label="$t('pages.system.customer.remark')">
          <ElInput
            v-model="form.remark"
            type="textarea"
            :placeholder="$t('pages.system.customer.remarkPlaceholder')"
          />
        </ElFormItem>
      </ElForm>
      <template #footer>
        <ElButton data-gate-ignore="shell" @click="handleCancel">{{
          $t('common.cancel')
        }}</ElButton>
        <ElButton data-gate-action="edit" type="primary" :loading="dialogSaving" @click="submit">{{
          $t('pages.system.customer.save')
        }}</ElButton>
      </template>
    </ElDialog>
  </div>
</template>

<script setup lang="ts">
  import { useCrud, type CrudRow } from '@/hooks/core/useCrud'
  import type { ColumnOption } from '@/types/component'
  import { useFormDirtyGuard } from '@/hooks/core/useFormDirtyGuard'
  import { computed, ref, reactive, onDeactivated, onBeforeUnmount, watch } from 'vue'
  import { useI18n } from 'vue-i18n'
  import { onBeforeRouteLeave } from 'vue-router'
  import type { FormInstance, FormRules } from 'element-plus'
  import { ElMessageBox } from 'element-plus'
  import { fetchCustomerPage, fetchSubmitCustomer, fetchRemoveCustomer } from '@/api/datasource'

  defineOptions({ name: 'Customer' })

  type CustomerRow = Awaited<ReturnType<typeof fetchCustomerPage>>['records'][number]
  type CustomerForm = Parameters<typeof fetchSubmitCustomer>[0]

  const { t, locale } = useI18n()

  const keyword = ref('')
  const emptyText = computed(() =>
    filtering.value ? t('pages.system.customer.emptySearch') : t('pages.system.customer.emptyList')
  )
  const dialogVisible = ref(false)
  const dialogSaving = ref(false)
  const formRef = ref<FormInstance>()

  const form = reactive<CustomerForm>({
    id: undefined,
    name: '',
    phone: '',
    remark: ''
  })

  const { markClean, beforeClose } = useFormDirtyGuard(() => form, {
    enabled: dialogVisible
  })
  const handleCancel = () =>
    beforeClose(() => {
      dialogVisible.value = false
    })

  const nameError = ref('')
  watch(
    () => form.name,
    () => {
      nameError.value = ''
    }
  )

  const rules = computed<FormRules>(() => ({
    name: [
      {
        required: true,
        whitespace: true,
        message: t('pages.system.customer.namePlaceholder'),
        trigger: 'blur'
      },
      { max: 64, message: t('pages.system.customer.nameTooLong'), trigger: 'blur' }
    ],
    phone: [{ max: 32, message: t('pages.system.customer.phoneTooLong'), trigger: 'blur' }]
  }))

  const columnsFactory = (): ColumnOption[] => [
    { type: 'index', label: t('table.column.index'), width: 64, fixed: 'left' },
    {
      prop: 'tenantId',
      label: t('pages.system.customer.tenant'),
      width: 112,
      className: 'font-mono-code',
      fixed: 'left'
    },
    {
      prop: 'name',
      label: t('pages.system.customer.name'),
      minWidth: 160,
      fixed: 'left',
      showOverflowTooltip: true
    },
    {
      prop: 'phone',
      label: t('pages.system.customer.phone'),
      minWidth: 140,
      className: 'font-mono-code tabular-nums',
      showOverflowTooltip: true
    },
    {
      prop: 'remark',
      label: t('pages.system.customer.remark'),
      minWidth: 160,
      showOverflowTooltip: true
    },
    {
      prop: 'operation',
      label: t('pages.system.customer.actions'),
      width: 168,
      fixed: 'right',
      useSlot: true
    }
  ]

  const {
    data: tableData,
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
    listApi: fetchCustomerPage,
    apiParams: { pageNum: 1, pageSize: 10 },
    urlSync: true,
    persistKey: 'sys:customer',
    shortcuts: true,
    columnsFactory
  })

  const filtering = computed(() => !!searchParams.name)
  watch(
    () => searchParams.name,
    (name) => {
      keyword.value = typeof name === 'string' ? name : ''
    },
    { immediate: true }
  )

  const search = () => {
    replaceSearchParams({ name: keyword.value.trim() || undefined })
    return fetchData()
  }

  const resetSearch = () => {
    keyword.value = ''
    return resetSearchParams()
  }

  const showCreate = (): void => {
    Object.assign(form, { id: undefined, name: '', phone: '', remark: '' })
    nameError.value = ''
    markClean()
    dialogVisible.value = true
  }

  const showEdit = (row: CustomerRow): void => {
    Object.assign(form, {
      id: row.id,
      name: row.name,
      phone: row.phone,
      remark: row.remark
    })
    nameError.value = ''
    markClean()
    dialogVisible.value = true
  }

  const submit = async (): Promise<void> => {
    if (dialogSaving.value || !formRef.value) return
    const valid = await formRef.value.validate().catch(() => false)
    if (!form.name?.trim()) {
      nameError.value = t('pages.system.customer.namePlaceholder')
      return
    }
    if (!valid) return
    dialogSaving.value = true
    try {
      await fetchSubmitCustomer({ ...form })
      dialogVisible.value = false
      await (form.id ? refreshUpdate() : refreshCreate())
    } catch {
      /* http 拦截器已弹错，保留草稿 */
    } finally {
      dialogSaving.value = false
    }
  }

  const remove = (row: CustomerRow): void => {
    ElMessageBox.confirm(
      t('pages.system.customer.confirmDelete', { name: row.name }),
      t('pages.system.customer.deleteTitle'),
      {
        confirmButtonText: t('common.confirm'),
        cancelButtonText: t('common.cancel'),
        type: 'warning'
      }
    )
      .then(async () => {
        await fetchRemoveCustomer(row.id)
        await refreshRemove()
      })
      .catch(() => {
        /* cancel */
      })
  }

  const closeOverlays = (): void => {
    dialogVisible.value = false
    ElMessageBox.close()
  }

  onDeactivated(closeOverlays)
  onBeforeRouteLeave(() => {
    closeOverlays()
  })
  onBeforeUnmount(closeOverlays)
</script>

<style scoped>
  /* 卡片体改为纵向 flex，表格滚动区占满剩余高度（滚动区见模板注释） */
  .customer-page :deep(.art-table-card > .el-card__body) {
    display: flex;
    flex-direction: column;
  }

  .customer-filters,
  .customer-actions {
    display: flex;
    flex-wrap: wrap;
    gap: 8px;
    align-items: center;
  }
</style>
