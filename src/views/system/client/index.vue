<!-- 登录客户端差异化策略：验证码开关 / 并发在线数 / 令牌有效期，一 client 一套 -->
<template>
  <div class="client-page art-full-height">
    <ArtSearchBar
      v-model="searchForm"
      :items="searchItems"
      :span="6"
      :button-left-limit="0"
      @search="search"
      @reset="resetSearch"
    />
    <ElCard class="art-table-card">
      <ArtTableHeader
        v-model:columns="columnChecks"
        :loading="loading"
        layout="refresh,size,fullscreen,columns,settings"
        class="client-header"
        @refresh="refreshData"
      >
        <template #left>
          <ElButton
            data-gate-action="create"
            v-perm="'sys:client:save'"
            type="primary"
            @click="openCreate"
            ><ArtSvgIcon icon="ri:add-line" class="btn-icon" />{{
              $t('pages.system.client.addBtn')
            }}</ElButton
          >
          <ElButton
            data-gate-action="delete"
            v-perm="'sys:client:remove'"
            type="danger"
            :disabled="!selectedRows.length"
            plain
            @click="removeSelected"
            ><ArtSvgIcon icon="ri:delete-bin-line" class="btn-icon" />{{
              $t('pages.system.client.deleteSelected')
            }}</ElButton
          >
        </template>
      </ArtTableHeader>

      <div class="client-table-scroll">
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
          <template #captchaEnabled="{ row }">
            <ElTag :type="row.captchaEnabled === 1 ? 'success' : 'info'" size="small">
              {{
                row.captchaEnabled === 1
                  ? $t('pages.system.client.captchaOn')
                  : $t('pages.system.client.captchaOff')
              }}
            </ElTag>
          </template>
          <template #tokenTimeout="{ row }">{{ formatSecondsDuration(row.tokenTimeout) }}</template>
          <template #status="{ row }">
            <ElTag :type="row.status === 1 ? 'success' : 'danger'" size="small">
              {{
                row.status === 1
                  ? $t('pages.system.client.statusEnabled')
                  : $t('pages.system.client.statusDisabled')
              }}
            </ElTag>
          </template>
          <template #operation="{ row }">
            <div class="client-row-ops">
              <ElButton
                data-gate-action="edit"
                v-perm="'sys:client:save'"
                link
                type="primary"
                @click="openEdit(row)"
                ><ArtSvgIcon icon="ri:edit-line" class="btn-icon" />{{
                  $t('pages.system.client.editBtn')
                }}</ElButton
              >
              <ArtButtonMore
                v-if="!isBuiltin(row)"
                :list="getClientMoreItems(row)"
                @click="(item) => handleClientMore(item, row)"
              />
            </div>
          </template>
        </ArtTable>
      </div>
    </ElCard>

    <ElDialog
      v-model="dialogVisible"
      :before-close="beforeClose"
      :title="
        dialogType === 'add'
          ? $t('pages.system.client.addBtn')
          : $t('pages.system.client.editTitle')
      "
      width="min(480px, 94vw)"
      align-center
      destroy-on-close
      :close-on-click-modal="false"
    >
      <ElForm
        ref="formRef"
        :model="form"
        :rules="rules"
        label-width="auto"
        :disabled="submitLoading"
      >
        <ElFormItem :label="$t('pages.system.client.colClientId')" prop="clientId">
          <ElInput
            v-model="form.clientId"
            :disabled="dialogType === 'edit'"
            :placeholder="$t('pages.system.client.clientIdPlaceholder')"
          />
        </ElFormItem>
        <ElFormItem :label="$t('pages.system.client.colName')" prop="clientName">
          <ElInput v-model="form.clientName" />
        </ElFormItem>
        <ElFormItem :label="$t('pages.system.client.colCaptcha')">
          <div class="flex flex-col gap-1">
            <ElSwitch v-model="form.captchaEnabled" :active-value="1" :inactive-value="0" />
            <span class="text-xs text-g-500">{{ $t('pages.system.client.captchaHint') }}</span>
          </div>
        </ElFormItem>
        <ElFormItem :label="$t('pages.system.client.colMaxOnline')">
          <ElInputNumber v-model="form.maxOnline" :min="0" class="w-full" style="width: 100%" />
        </ElFormItem>
        <ElFormItem :label="$t('pages.system.client.formTokenTimeout')">
          <ElInputNumber
            v-model="form.tokenTimeout"
            :min="60"
            :step="600"
            class="w-full"
            style="width: 100%"
          />
        </ElFormItem>
      </ElForm>
      <template #footer>
        <div class="dialog-footer">
          <ElButton data-gate-ignore="shell" @click="handleCancel">{{
            $t('common.cancel')
          }}</ElButton>
          <ElButton
            data-gate-action="edit"
            type="primary"
            :loading="submitLoading"
            @click="submit"
            >{{ $t('pages.system.client.saveBtn') }}</ElButton
          >
        </div>
      </template>
    </ElDialog>
  </div>
</template>

<script setup lang="ts">
  import { useFormDirtyGuard } from '@/hooks/core/useFormDirtyGuard'
  import { useDialogSession } from '@/views/system/role/modules/useDialogSession'
  import { useCrud, type CrudRow } from '@/hooks/core/useCrud'
  import ArtTable from '@/components/core/tables/art-table/index.vue'
  import { computed, onDeactivated, reactive, ref, watch } from 'vue'
  import { useWindowSize } from '@vueuse/core'
  import type { FormInstance, FormRules } from 'element-plus'
  import { ElMessage, ElMessageBox } from 'element-plus'
  import ArtSearchBar from '@/components/core/forms/art-search-bar/index.vue'
  import ArtTableHeader from '@/components/core/tables/art-table-header/index.vue'
  import ArtButtonMore, {
    type ButtonMoreItem
  } from '@/components/core/forms/art-button-more/index.vue'
  import { hasPerm } from '@/utils/permission'
  import {
    fetchClientPage,
    fetchSaveClient,
    fetchRemoveClient,
    fetchEnableClient,
    fetchDisableClient
  } from '@/api/client'
  import { formatSecondsDuration } from '@/utils/date'
  import { useI18n } from 'vue-i18n'

  defineOptions({ name: 'Client' })

  type ClientRow = Awaited<ReturnType<typeof fetchClientPage>>['records'][number]
  type ClientForm = Parameters<typeof fetchSaveClient>[0]

  const { t } = useI18n()
  const { width: viewportWidth } = useWindowSize()
  const narrow = computed(() => viewportWidth.value <= 768)
  const searchForm = ref({ clientId: '', clientName: '' })
  const searchItems = computed(() => [
    {
      key: 'clientId',
      label: t('pages.system.client.colClientId'),
      type: 'input',
      props: { placeholder: t('pages.system.client.clientIdPlaceholder'), clearable: true }
    },
    {
      key: 'clientName',
      label: t('pages.system.client.colName'),
      type: 'input',
      props: { placeholder: t('pages.system.client.ruleName'), clearable: true }
    }
  ])
  const emptyText = computed(() =>
    filtering.value ? t('pages.system.client.emptySearch') : t('pages.system.client.empty')
  )
  const isBuiltin = (row: { clientId?: string }): boolean =>
    row.clientId === 'web' || row.clientId === 'app'
  const canSelect = (row: { clientId?: string }): boolean => !isBuiltin(row)

  const dialogVisible = ref(false)
  const dialogType = ref<'add' | 'edit'>('add')
  const submitLoading = ref(false)
  const formRef = ref<FormInstance>()
  const form = reactive<ClientForm>({
    id: undefined,
    clientId: '',
    clientName: '',
    captchaEnabled: 1,
    maxOnline: 0,
    tokenTimeout: 2592000
  })

  const rules = computed<FormRules>(() => ({
    clientId: [{ required: true, message: t('pages.system.client.ruleClientId'), trigger: 'blur' }],
    clientName: [{ required: true, message: t('pages.system.client.ruleName'), trigger: 'blur' }]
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
      clientId,
      clientName
    }: {
      pageNum: number
      pageSize: number
      clientId?: string
      clientName?: string
    }) => {
      const page = await fetchClientPage({ pageNum, pageSize, clientId, clientName })
      return { pageNumber: pageNum, ...page }
    },
    apiParams: { pageNum: 1, pageSize: 10 },
    urlSync: true,
    persistKey: 'sys-client',
    shortcuts: true,
    columnsFactory: () => [
      { type: 'selection', width: 44, fixed: narrow.value ? false : 'left', selectable: canSelect },
      {
        prop: 'clientId',
        label: t('pages.system.client.colClientId'),
        minWidth: 120,
        fixed: narrow.value ? false : 'left',
        className: 'font-mono-code',
        showOverflowTooltip: true
      },
      {
        prop: 'clientName',
        label: t('pages.system.client.colName'),
        minWidth: 130,
        showOverflowTooltip: true
      },
      {
        prop: 'captchaEnabled',
        label: t('pages.system.client.colCaptcha'),
        width: 92,
        align: 'center',
        useSlot: true
      },
      {
        prop: 'maxOnline',
        label: t('pages.system.client.colMaxOnline'),
        width: 128,
        align: 'right',
        className: 'tabular-nums'
      },
      {
        prop: 'tokenTimeout',
        label: t('pages.system.client.colTokenTimeout'),
        width: 108,
        align: 'right',
        className: 'tabular-nums',
        useSlot: true
      },
      {
        prop: 'status',
        label: t('pages.system.client.colStatus'),
        width: 84,
        align: 'center',
        useSlot: true
      },
      {
        prop: 'operation',
        label: t('pages.system.client.colOperation'),
        width: 124,
        fixed: narrow.value ? false : 'right',
        useSlot: true
      }
    ]
  })

  const filtering = computed(() => !!searchParams.clientId || !!searchParams.clientName)
  watch(
    () => [searchParams.clientId, searchParams.clientName] as const,
    ([queryClientId, queryClientName]) => {
      searchForm.value.clientId = queryClientId ?? ''
      searchForm.value.clientName = queryClientName ?? ''
    },
    { immediate: true }
  )
  function search() {
    replaceSearchParams({
      clientId: searchForm.value.clientId || undefined,
      clientName: searchForm.value.clientName || undefined
    })
    return fetchData()
  }
  function resetSearch() {
    searchForm.value.clientId = ''
    searchForm.value.clientName = ''
    return resetSearchParams()
  }

  const dirtyGuard = useFormDirtyGuard(() => form, {
    enabled: dialogVisible,
    watchRouteLeave: true
  })
  const { markClean, beforeClose, beginOpen, captureOpen } = useDialogSession(
    dialogVisible,
    dirtyGuard,
    formRef
  )
  const handleCancel = () =>
    beforeClose(() => {
      dialogVisible.value = false
    })

  const closeDialog = (): void => {
    dialogVisible.value = false
  }

  const openCreate = (): void => {
    dialogType.value = 'add'
    Object.assign(form, {
      id: undefined,
      clientId: '',
      clientName: '',
      captchaEnabled: 1,
      maxOnline: 0,
      tokenTimeout: 2592000
    })
    markClean()
    dialogVisible.value = true
    submitLoading.value = false
    beginOpen()
  }

  const openEdit = (row: ClientRow): void => {
    dialogType.value = 'edit'
    Object.assign(form, row)
    markClean()
    dialogVisible.value = true
    submitLoading.value = false
    beginOpen()
  }

  const submit = async (): Promise<void> => {
    if (!formRef.value || !dialogVisible.value || submitLoading.value) return
    const current = captureOpen()
    await formRef.value.validate(async (valid) => {
      if (!valid || !current() || submitLoading.value) return
      submitLoading.value = true
      try {
        // 提交只带表单字段：编辑时整行带进来的 status/remark/创建时间等不许借道进新建
        // （先编辑一条停用的客户端再新增，会把启停与备注一起带过去）
        const payload: ClientForm = {
          clientId: form.clientId,
          clientName: form.clientName,
          captchaEnabled: form.captchaEnabled,
          maxOnline: form.maxOnline,
          tokenTimeout: form.tokenTimeout
        }
        if (form.id != null) payload.id = form.id
        await fetchSaveClient(payload)
        if (!current()) return
        ElMessage.success(t('pages.system.client.saveSuccess'))
        dialogVisible.value = false
        void (dialogType.value === 'add' ? refreshCreate() : refreshUpdate())
      } catch {
        /* http 拦截器已弹错 */
      } finally {
        if (current()) submitLoading.value = false
      }
    })
  }

  const toggleStatus = async (row: ClientRow): Promise<void> => {
    // 启用无风险直接执行；停用后该客户端将无法登录，属危险操作须二次确认
    if (row.status !== 1) {
      try {
        await fetchEnableClient(row.id)
        ElMessage.success(t('pages.system.client.operateSuccess'))
        refreshData()
      } catch {
        /* http 拦截器已弹错 */
      }
      return
    }
    ElMessageBox.confirm(
      t('pages.system.client.disableConfirm', { name: row.clientName }),
      t('pages.system.client.disableTitle'),
      {
        type: 'warning'
      }
    )
      .then(async () => {
        await fetchDisableClient(row.id)
        ElMessage.success(t('pages.system.client.operateSuccess'))
        refreshData()
      })
      .catch(() => {})
  }

  const confirmRemove = (message: string, ids: Array<number | string>): void => {
    ElMessageBox.confirm(message, t('pages.system.client.deleteTitle'), { type: 'warning' })
      .then(async () => {
        await fetchRemoveClient(ids)
        ElMessage.success(t('pages.system.client.deleteSuccess'))
        void refreshRemove().catch(() => {})
      })
      .catch(() => {})
  }

  const remove = (row: ClientRow): void => {
    confirmRemove(t('pages.system.client.deleteConfirm', { name: row.clientName }), [row.id])
  }

  const removeSelected = (): void => {
    if (!selectedRows.value.length) {
      ElMessage.warning(t('pages.system.client.selectFirst'))
      return
    }
    confirmRemove(
      t('pages.system.client.deleteSelectedConfirm', { count: selectedRows.value.length }),
      selectedRows.value.map((row) => row.id as string | number)
    )
  }

  const getClientMoreItems = (row: ClientRow): ButtonMoreItem[] => {
    const items: ButtonMoreItem[] = []
    if (hasPerm('sys:client:edit')) {
      items.push({
        key: 'toggle',
        label:
          row.status === 1
            ? t('pages.system.client.statusDisabled')
            : t('pages.system.client.statusEnabled'),
        icon: row.status === 1 ? 'ri:close-circle-line' : 'ri:check-line'
      })
    }
    if (hasPerm('sys:client:remove')) {
      items.push({
        key: 'delete',
        label: t('pages.system.client.deleteBtn'),
        icon: 'ri:delete-bin-line',
        color: 'var(--el-color-danger)'
      })
    }
    return items
  }

  const handleClientMore = (item: ButtonMoreItem, row: ClientRow): void => {
    if (item.key === 'toggle') void toggleStatus(row)
    else if (item.key === 'delete') remove(row)
  }

  onDeactivated(() => {
    ElMessageBox.close()
    closeDialog()
  })
</script>

<style scoped>
  /* 表格为自由增长内容：.art-table-card 定高 + .el-card__body 裁剪，
     须自备内部滚动，否则矮视口多行时底部行被切断不可达（范式同 monitor/track-user） */
  .art-table-card :deep(.el-card__body) {
    display: flex;
    flex-direction: column;
  }

  .client-header {
    flex-shrink: 0;
    margin-bottom: 12px;
  }

  .client-table-scroll {
    flex: 1;
    min-height: 0;
    overflow-y: auto;
  }

  .client-row-ops {
    display: inline-flex;
    flex-wrap: nowrap;
    gap: 6px;
    align-items: center;
    white-space: nowrap;
  }

  .client-row-ops :deep(.el-button + .el-button) {
    margin-left: 0;
  }
</style>
