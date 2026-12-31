<!-- 短信平台配置页面（对接后端 /system/sms，启用渠道运行时切换） -->
<template>
  <div class="sms-page art-full-height">
    <ElCard class="art-table-card">
      <ArtTableHeader
        v-model:columns="columnChecks"
        :loading="loading"
        layout="refresh,size,fullscreen,columns,settings"
        @refresh="refreshData"
      >
        <template #left>
          <div class="art-page-toolbar">
            <div class="art-page-toolbar__left">
              <ElInput
                type="search"
                v-model="keyword"
                clearable
                class="sms-search-input"
                :placeholder="$t('pages.system.sms.colName')"
                @keyup.enter="search"
                @clear="search"
              />
              <ElButton data-gate-action="query" type="primary" plain @click="search"
                ><ArtSvgIcon icon="ri:search-line" class="btn-icon" />{{
                  $t('table.searchBar.search')
                }}</ElButton
              >
              <ElButton data-gate-action="query" @click="resetSearch">{{
                $t('common.reset')
              }}</ElButton>
            </div>
            <div class="art-page-toolbar__right">
              <ElButton
                data-gate-action="create"
                type="primary"
                v-perm="'sys:sms:save'"
                @click="showDialog('add')"
                v-ripple
                ><ArtSvgIcon icon="ri:add-line" class="btn-icon" />{{
                  $t('pages.system.sms.addBtn')
                }}</ElButton
              >
            </div>
          </div>
        </template>
      </ArtTableHeader>

      <div class="sms-table-scroll">
        <ArtTable
          :data="tableData as CrudRow[]"
          :loading="loading"
          :columns="columns"
          :show-table-header="false"
          :pagination="paginationMobile"
          :pagination-options="
            paginationMobile.small ? { layout: 'prev, pager, next', pagerCount: 5 } : {}
          "
          :empty-text="$t('pages.system.sms.empty')"
          :has-active-filters="filtering"
          @reset-filters="resetSearch"
          :error-message="error?.message"
          @retry="refreshData"
          @pagination:size-change="handleSizeChange"
          @pagination:current-change="handleCurrentChange"
        >
          <template v-if="!error && !filtering" #empty-actions>
            <ElButton
              data-gate-action="create"
              v-perm="'sys:sms:save'"
              type="primary"
              size="small"
              @click="showDialog('add')"
              ><ArtSvgIcon icon="ri:add-line" class="btn-icon" />{{
                $t('pages.system.sms.addBtn')
              }}</ElButton
            >
          </template>
          <template #category="{ row }">
            <ElTag :type="categoryTagType(row.category)" size="small">
              {{ categoryLabel(row.category) }}
            </ElTag>
          </template>
          <template #inspection="{ row }">
            <SmsConfigBadge :row="row" />
          </template>
          <template #status="{ row }">
            <ElTag :type="row.status === 1 ? 'success' : 'info'">
              {{
                row.status === 1
                  ? $t('pages.system.sms.statusEnabled')
                  : $t('pages.system.sms.statusDisabled')
              }}
            </ElTag>
          </template>
          <template #operation="{ row }">
            <div class="sms-row-ops">
              <ElButton
                data-gate-action="edit"
                v-perm="'sys:sms:edit'"
                link
                type="primary"
                @click="openDebug(row)"
                ><ArtSvgIcon icon="ri:send-plane-line" class="btn-icon" />{{
                  $t('pages.system.sms.debugBtn')
                }}</ElButton
              >
              <ElButton
                data-gate-action="edit"
                v-perm="'sys:sms:save'"
                link
                type="primary"
                @click="showDialog('edit', row)"
                ><ArtSvgIcon icon="ri:edit-line" class="btn-icon" />{{
                  $t('pages.system.sms.editBtn')
                }}</ElButton
              >
              <ArtButtonMore
                :list="getSmsMoreItems(row)"
                @click="(item) => handleSmsMore(item, row)"
              />
            </div>
          </template>
        </ArtTable>
      </div>

      <ElDialog
        v-model="debugVisible"
        :before-close="beforeClose"
        :title="$t('pages.system.sms.debugTitle')"
        width="min(420px, 94vw)"
        align-center
        destroy-on-close
        :close-on-click-modal="false"
      >
        <ElForm
          ref="debugFormRef"
          :model="{ phone: debugPhone }"
          label-width="auto"
          @submit.prevent="submitDebug"
        >
          <ElFormItem
            :label="$t('pages.system.sms.debugPhone')"
            prop="phone"
            :rules="[
              {
                required: true,
                pattern: /^1\d{10}$/,
                message: t('pages.system.sms.debugPhonePlaceholder'),
                trigger: 'blur'
              }
            ]"
          >
            <ElInput
              v-model.trim="debugPhone"
              class="rr-block"
              data-track-mask
              maxlength="11"
              :placeholder="$t('pages.system.sms.debugPhonePlaceholder')"
            />
          </ElFormItem>
        </ElForm>
        <template #footer>
          <ElButton data-gate-ignore="shell" @click="handleCancel">{{
            $t('common.cancel')
          }}</ElButton>
          <ElButton
            data-gate-action="edit"
            type="primary"
            :loading="debugSending"
            @click="submitDebug"
            ><ArtSvgIcon icon="ri:send-plane-line" class="btn-icon" />{{
              $t('pages.system.sms.debugBtn')
            }}</ElButton
          >
        </template>
      </ElDialog>

      <SmsDialog
        v-if="dialogVisible"
        v-model:visible="dialogVisible"
        :type="dialogType"
        :sms-data="currentData"
        :saving="dialogSaving"
        @submit="handleDialogSubmit"
      />
    </ElCard>
  </div>
</template>

<script setup lang="ts">
  import { useFormDirtyGuard } from '@/hooks/core/useFormDirtyGuard'
  import { useCrud, type CrudRow } from '@/hooks/core/useCrud'
  import ArtTable from '@/components/core/tables/art-table/index.vue'
  import ArtTableHeader from '@/components/core/tables/art-table-header/index.vue'
  import { computed, ref, onDeactivated, watch } from 'vue'
  import { useWindowSize } from '@vueuse/core'
  import {
    fetchSmsPage,
    fetchSaveSms,
    fetchRemoveSms,
    fetchEnableSms,
    fetchDebugSms
  } from '@/api/system-manage'
  import SmsConfigBadge from './modules/sms-config-badge.vue'
  import type { SmsConfig, SmsRow } from './smsConfigInspect'
  import SmsDialog from './modules/sms-dialog.vue'
  import { hasPerm } from '@/utils/permission'
  import ArtButtonMore, {
    type ButtonMoreItem
  } from '@/components/core/forms/art-button-more/index.vue'
  import { ElMessageBox, ElMessage } from 'element-plus'
  import { DialogType } from '@/types'
  import { useI18n } from 'vue-i18n'

  defineOptions({ name: 'Sms' })

  const { t } = useI18n()
  const { width: viewportWidth } = useWindowSize()
  const narrow = computed(() => viewportWidth.value <= 768)

  const categoryTagType = (category?: string): 'primary' | 'success' | 'warning' | 'info' => {
    switch (category) {
      case 'alibaba':
      case 'huawei':
        return 'warning'
      case 'tencent':
      case 'ctyun':
        return 'primary'
      case 'qiniu':
      case 'yunpian':
        return 'success'
      default:
        return 'info'
    }
  }

  const categoryLabel = (category: string): string => {
    switch (category) {
      case 'alibaba':
        return t('pages.system.sms.categoryAlibaba')
      case 'tencent':
        return t('pages.system.sms.categoryTencent')
      case 'huawei':
        return t('pages.system.sms.categoryHuawei')
      case 'qiniu':
        return t('pages.system.sms.categoryQiniu')
      case 'yunpian':
        return t('pages.system.sms.categoryYunpian')
      case 'ctyun':
        return t('pages.system.sms.categoryCtyun')
      default:
        return category || '-'
    }
  }

  const keyword = ref('')
  const dialogType = ref<DialogType>('add')
  const dialogVisible = ref(false)
  const dialogSaving = ref(false)
  const currentData = ref<SmsConfig>({})
  const debugVisible = ref(false)
  const debugSending = ref(false)
  const debugFormRef = ref<import('element-plus').FormInstance>()
  const debugPhone = ref('')
  const debugRow = ref<Pick<SmsRow, 'id'> | null>(null)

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
    refreshUpdate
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
      const page = await fetchSmsPage({ pageNum, pageSize, name })
      return { pageNumber: pageNum, ...page }
    },
    apiParams: { pageNum: 1, pageSize: 50 },
    urlSync: true,
    persistKey: 'sys-sms',
    shortcuts: true,
    columnsFactory: () => [
      {
        type: 'index',
        label: t('pages.system.sms.colIndex'),
        width: 56,
        fixed: narrow.value ? false : 'left'
      },
      {
        prop: 'name',
        label: t('pages.system.sms.colName'),
        minWidth: 100,
        fixed: narrow.value ? false : 'left',
        showOverflowTooltip: true
      },
      {
        prop: 'smsCode',
        label: t('pages.system.sms.colCode'),
        minWidth: 116,
        className: 'font-mono-code',
        showOverflowTooltip: true
      },
      { prop: 'category', label: t('pages.system.sms.colCategory'), width: 108, useSlot: true },
      {
        prop: 'signature',
        label: t('pages.system.sms.colSignature'),
        minWidth: 96,
        showOverflowTooltip: true
      },
      {
        prop: 'templateId',
        label: t('pages.system.sms.colTemplate'),
        minWidth: 116,
        className: 'font-mono-code',
        showOverflowTooltip: true
      },
      { prop: 'inspection', label: t('c6JobOss.sms.config'), width: 108, useSlot: true },
      { prop: 'status', label: t('pages.system.sms.colStatus'), width: 84, useSlot: true },
      {
        prop: 'operation',
        label: t('pages.system.sms.colOperation'),
        width: 176,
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

  onDeactivated(() => {
    dialogVisible.value = false
    debugVisible.value = false
  })

  const { markClean, beforeClose } = useFormDirtyGuard(debugPhone, {
    enabled: debugVisible,
    watchRouteLeave: true
  })
  const handleCancel = () =>
    beforeClose(() => {
      debugVisible.value = false
    })

  const openDebug = (row: SmsRow): void => {
    if (debugSending.value) return
    debugRow.value = { id: row.id }
    debugPhone.value = ''
    markClean()
    debugVisible.value = true
  }

  const submitDebug = async (): Promise<void> => {
    if (debugSending.value || !debugRow.value) return
    debugSending.value = true
    try {
      if (!(await debugFormRef.value?.validate().catch(() => false)) || !debugVisible.value) return
      const message = await fetchDebugSms({ id: debugRow.value.id, phone: debugPhone.value.trim() })
      ElMessage.success(
        typeof message === 'string' && message ? message : t('pages.system.sms.debugBtn')
      )
      debugVisible.value = false
    } catch {
      /* http 拦截器已弹错 */
    } finally {
      debugSending.value = false
    }
  }

  const showDialog = (type: DialogType, row?: SmsRow): void => {
    dialogType.value = type
    currentData.value = row ? { ...row, secretKey: '' } : {}
    dialogVisible.value = true
  }

  const enableRow = async (row: SmsRow): Promise<void> => {
    try {
      await fetchEnableSms(row.id)
      ElMessage.success(t('pages.system.sms.enableSuccess'))
      refreshData()
    } catch {
      /* http 拦截器已弹错 */
    }
  }

  // 后端无独立禁用端点：submit 按 id 全量更新，置 status=0 即禁用
  // 禁用后短信发送将不可用，属危险操作，须二次确认（启用无风险直接执行）
  const disableRow = (row: SmsRow): void => {
    ElMessageBox.confirm(
      t('pages.system.sms.disableConfirm', { name: row.name }),
      t('pages.system.sms.disableTitle'),
      {
        confirmButtonText: t('common.confirm'),
        cancelButtonText: t('common.cancel'),
        type: 'warning'
      }
    )
      .then(async () => {
        await fetchSaveSms({ ...row, status: 0 })
        ElMessage.success(t('pages.system.sms.disableSuccess'))
        refreshData()
      })
      .catch(() => {})
  }

  const deleteRow = (row: SmsRow): void => {
    ElMessageBox.confirm(
      t('pages.system.sms.deleteConfirm', { name: row.name }),
      t('pages.system.sms.deleteTitle'),
      {
        confirmButtonText: t('common.confirm'),
        cancelButtonText: t('common.cancel'),
        type: 'warning'
      }
    )
      .then(async () => {
        await fetchRemoveSms(row.id)
        ElMessage.success(t('pages.system.sms.deleteSuccess'))
        await refreshRemove()
      })
      .catch(() => {})
  }

  const getSmsMoreItems = (row: SmsRow): ButtonMoreItem[] => {
    const items: ButtonMoreItem[] = []
    if (hasPerm('sys:sms:edit')) {
      items.push({
        key: 'toggle',
        label:
          row.status === 1
            ? t('pages.system.sms.statusDisabled')
            : t('pages.system.sms.statusEnabled'),
        icon: row.status === 1 ? 'ri:close-circle-line' : 'ri:check-line'
      })
    }
    if (hasPerm('sys:sms:remove')) {
      items.push({
        key: 'delete',
        label: t('pages.system.sms.deleteBtn'),
        icon: 'ri:delete-bin-line',
        color: 'var(--el-color-danger)'
      })
    }
    return items
  }

  const handleSmsMore = (item: ButtonMoreItem, row: SmsRow): void => {
    if (item.key === 'toggle') {
      if (row.status === 1) disableRow(row)
      else void enableRow(row)
    } else if (item.key === 'delete') {
      deleteRow(row)
    }
  }

  const handleDialogSubmit = async (form: SmsConfig): Promise<void> => {
    if (dialogSaving.value) return
    dialogSaving.value = true
    try {
      await fetchSaveSms(form)
      dialogVisible.value = false
      ElMessage.success(t('pages.system.sms.saveSuccess'))
      void (dialogType.value === 'add' ? refreshCreate() : refreshUpdate())
    } catch {
      /* http 拦截器已弹错 */
    } finally {
      dialogSaving.value = false
    }
  }
</script>

<style scoped>
  .art-table-card :deep(.el-card__body) {
    display: flex;
    flex-direction: column;
  }

  .sms-search-input {
    width: min(220px, 100%);
  }

  .sms-row-ops {
    display: inline-flex;
    flex-wrap: nowrap;
    gap: 6px;
    align-items: center;
    white-space: nowrap;
  }

  .sms-row-ops :deep(.el-button + .el-button) {
    margin-left: 0;
  }

  .sms-table-scroll {
    flex: 1;
    min-height: 0;
  }
</style>
