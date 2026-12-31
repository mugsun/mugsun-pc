<!-- 邮件模板管理页面（对接后端 /system/mail-template） -->
<template>
  <div class="mail-template-page art-full-height">
    <ElCard class="art-table-card">
      <!-- 列布局容器：工具栏/分页器固定，表格区 flex:1 + height:100% 内部滚动，
           防卡片体 overflow:hidden 裁掉分页器（同全局 .art-table-card 契约） -->
      <div class="mail-template-body">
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
                  :placeholder="$t('pages.system.mailTemplate.searchPlaceholder')"
                  @keyup.enter="search"
                  @clear="resetSearch"
                />
                <ElButton data-gate-action="query" type="primary" plain @click="search"
                  ><ArtSvgIcon icon="ri:search-line" class="btn-icon" />{{
                    $t('pages.system.mailTemplate.search')
                  }}</ElButton
                >
                <ElButton data-gate-action="query" @click="resetSearch">{{
                  $t('pages.system.mailTemplate.reset')
                }}</ElButton>
              </div>
              <div class="mt-actions">
                <ElButton
                  data-gate-action="create"
                  v-perm="'sys:mail-template:save'"
                  type="primary"
                  @click="showDialog('add')"
                  v-ripple
                  ><ArtSvgIcon icon="ri:add-line" class="btn-icon" />{{
                    $t('pages.system.mailTemplate.addBtn')
                  }}</ElButton
                >
                <ElButton
                  data-gate-action="delete"
                  v-perm="'sys:mail-template:remove'"
                  type="danger"
                  :disabled="!selectedRows.length"
                  plain
                  @click="deleteSelected"
                  ><ArtSvgIcon icon="ri:delete-bin-line" class="btn-icon" />{{
                    $t('pages.system.mailTemplate.deleteSelected')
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
            <template #status="{ row }">
              <ElTag :type="row.status === 1 ? 'success' : 'info'">
                {{
                  row.status === 1
                    ? $t('pages.system.mailTemplate.statusEnabled')
                    : $t('pages.system.mailTemplate.statusDisabled')
                }}
              </ElTag>
            </template>
            <template #operation="{ row }">
              <ElButton
                data-gate-action="edit"
                v-perm="'sys:mail-template:save'"
                link
                type="primary"
                @click="showDialog('edit', row)"
                ><ArtSvgIcon icon="ri:edit-line" class="btn-icon" />{{
                  $t('pages.system.mailTemplate.editBtn')
                }}</ElButton
              >
              <ElButton
                data-gate-action="edit"
                v-perm="'sys:mail-template:send'"
                link
                type="success"
                @click="sendTest(row)"
                ><ArtSvgIcon icon="ri:flashlight-line" class="btn-icon" />{{
                  $t('pages.system.mailTemplate.sendTestBtn')
                }}</ElButton
              >
              <ElButton
                data-gate-action="delete"
                v-if="canSelect(row)"
                v-perm="'sys:mail-template:remove'"
                link
                type="danger"
                @click="deleteRow(row)"
                ><ArtSvgIcon icon="ri:delete-bin-line" class="btn-icon" />{{
                  $t('pages.system.mailTemplate.deleteBtn')
                }}</ElButton
              >
            </template>
          </ArtTable>
        </div>
      </div>

      <MailTemplateDialog
        v-model:visible="dialogVisible"
        :type="dialogType"
        :template-data="currentData"
        :saving="dialogSaving"
        @submit="handleDialogSubmit"
      />
    </ElCard>
  </div>
</template>

<script setup lang="ts">
  import { useCrud, type CrudRow } from '@/hooks/core/useCrud'
  import ArtTable from '@/components/core/tables/art-table/index.vue'
  import ArtTableHeader from '@/components/core/tables/art-table-header/index.vue'
  import { ref, computed, watch, onBeforeUnmount, onDeactivated } from 'vue'
  import { useWindowSize } from '@vueuse/core'
  import {
    fetchMailTemplatePage,
    fetchSaveMailTemplate,
    fetchRemoveMailTemplate,
    fetchSendTestMail
  } from '@/api/system-manage'
  import MailTemplateDialog from './modules/mail-template-dialog.vue'
  import { canSelect, hasMailId, mailRows, type MailRow, type MailTemplate } from './mailTemplate'
  import { ElMessageBox, ElMessage } from 'element-plus'
  import { DialogType } from '@/types'
  import { useI18n } from 'vue-i18n'

  defineOptions({ name: 'MailTemplate' })

  const { t } = useI18n()
  const { width: winWidth } = useWindowSize()
  const narrow = computed(() => winWidth.value <= 768)

  const keyword = ref('')
  const emptyText = computed(() =>
    filtering.value
      ? t('pages.system.mailTemplate.emptySearch')
      : t('pages.system.mailTemplate.emptyList')
  )
  const dialogType = ref<DialogType>('add')
  const dialogVisible = ref(false)
  const dialogSaving = ref(false)
  const currentData = ref<MailRow>({})

  const resetDialog = () => {
    dialogVisible.value = false
    dialogSaving.value = false
    currentData.value = {}
  }
  onDeactivated(resetDialog)
  onBeforeUnmount(resetDialog)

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
      const page = await fetchMailTemplatePage({ pageNum, pageSize, name })
      return { pageNumber: pageNum, ...page, records: mailRows(page?.records) }
    },
    apiParams: { pageNum: 1, pageSize: 10 },
    urlSync: true,
    persistKey: 'sys-mail-template',
    shortcuts: true,
    columnsFactory: () => [
      { type: 'selection', width: 48, fixed: narrow.value ? false : 'left', selectable: canSelect },
      {
        type: 'index',
        label: t('pages.system.mailTemplate.colIndex'),
        width: 64,
        fixed: narrow.value ? false : 'left'
      },
      {
        prop: 'code',
        label: t('pages.system.mailTemplate.colCode'),
        minWidth: 148,
        fixed: narrow.value ? false : 'left',
        className: 'font-mono-code',
        showOverflowTooltip: true
      },
      {
        prop: 'name',
        label: t('pages.system.mailTemplate.colName'),
        minWidth: 160,
        showOverflowTooltip: true
      },
      {
        prop: 'subject',
        label: t('pages.system.mailTemplate.colSubject'),
        minWidth: 180,
        showOverflowTooltip: true
      },
      { prop: 'status', label: t('pages.system.mailTemplate.colStatus'), width: 92, useSlot: true },
      {
        prop: 'operation',
        label: t('pages.system.mailTemplate.colOperation'),
        width: 244,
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

  const showDialog = (type: DialogType, row?: MailRow): void => {
    if (dialogSaving.value || (type === 'edit' && !hasMailId(row))) return
    dialogType.value = type
    currentData.value = row ? { ...row } : {}
    dialogVisible.value = true
  }

  const deleteRow = (row: MailRow): void => {
    if (!canSelect(row)) return
    const { id } = row
    ElMessageBox.confirm(
      t('pages.system.mailTemplate.deleteConfirm', { name: row.name }),
      t('pages.system.mailTemplate.deleteTitle'),
      {
        confirmButtonText: t('common.confirm'),
        cancelButtonText: t('common.cancel'),
        type: 'warning'
      }
    )
      .then(async () => {
        await fetchRemoveMailTemplate(id)
        selectedRows.value = []
        await refreshRemove()
      })
      .catch(() => {})
  }

  const deleteSelected = (): void => {
    const ids = selectedRows.value.filter(canSelect).map((row) => row.id)
    if (!ids.length) {
      ElMessage.warning(t('pages.system.mailTemplate.deleteEmpty'))
      return
    }
    ElMessageBox.confirm(
      t('pages.system.mailTemplate.deleteBatchConfirm', { count: ids.length }),
      t('pages.system.mailTemplate.deleteTitle'),
      {
        confirmButtonText: t('common.confirm'),
        cancelButtonText: t('common.cancel'),
        type: 'warning'
      }
    )
      .then(async () => {
        await fetchRemoveMailTemplate(ids)
        selectedRows.value = []
        await refreshRemove()
      })
      .catch(() => {})
  }

  const sendTest = async (row: MailRow): Promise<void> => {
    const code = typeof row?.code === 'string' ? row.code.trim() : ''
    if (!code) return
    let value: string
    try {
      const res = await ElMessageBox.prompt(
        t('pages.system.mailTemplate.sendTestPrompt'),
        t('pages.system.mailTemplate.sendTestBtn'),
        {
          confirmButtonText: t('pages.system.mailTemplate.sendBtn'),
          cancelButtonText: t('common.cancel'),
          inputValue: 'demo@mugsun.local',
          inputPattern: /^[\w.-]+@[\w.-]+\.[a-zA-Z]{2,}$/,
          inputErrorMessage: t('pages.system.mailTemplate.emailInvalid')
        }
      )
      value = res.value
    } catch {
      return
    }
    try {
      const content = await fetchSendTestMail({ code, to: value })
      ElMessageBox.alert(String(content ?? ''), t('pages.system.mailTemplate.sentTitle'), {
        confirmButtonText: t('pages.system.mailTemplate.gotItBtn')
      }).catch(() => {})
    } catch {
      /* 失败提示由请求层展示 */
    }
  }

  const handleDialogSubmit = async (form: MailTemplate): Promise<void> => {
    if (!dialogVisible.value || dialogSaving.value) return
    const target = currentData.value
    dialogSaving.value = true
    try {
      await fetchSaveMailTemplate(form)
      if (target !== currentData.value) return
      dialogVisible.value = false
      void (dialogType.value === 'add' ? refreshCreate() : refreshUpdate())
    } catch {
      /* 失败提示由请求层展示，弹窗保持打开方便修正 */
    } finally {
      if (target === currentData.value) dialogSaving.value = false
    }
  }
</script>

<style lang="scss" scoped>
  .mail-template-body {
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
