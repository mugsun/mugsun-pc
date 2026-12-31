<!-- 对象存储配置页面（对接后端 /system/oss，启用渠道运行时切换） -->
<template>
  <div class="oss-page art-full-height">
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
                class="oss-search-input"
                :placeholder="$t('pages.system.oss.colName')"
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
                v-perm="'sys:oss:save'"
                @click="showDialog('add')"
                v-ripple
                ><ArtSvgIcon icon="ri:add-line" class="btn-icon" />{{
                  $t('pages.system.oss.addBtn')
                }}</ElButton
              >
            </div>
          </div>
        </template>
      </ArtTableHeader>

      <div class="oss-table-scroll">
        <ArtTable
          :data="tableData as CrudRow[]"
          :loading="loading"
          :columns="columns"
          :show-table-header="false"
          :pagination="paginationMobile"
          :pagination-options="
            paginationMobile.small ? { layout: 'prev, pager, next', pagerCount: 5 } : {}
          "
          :empty-text="$t('pages.system.oss.empty')"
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
              v-perm="'sys:oss:save'"
              type="primary"
              size="small"
              @click="showDialog('add')"
              ><ArtSvgIcon icon="ri:add-line" class="btn-icon" />{{
                $t('pages.system.oss.addBtn')
              }}</ElButton
            >
          </template>
          <template #category="{ row }">
            <ElTag :type="categoryTagType(row.category)" size="small">
              {{ categoryLabel(row.category) }}
            </ElTag>
          </template>
          <template #storagePath="{ row }">
            <div v-if="row.storagePath || !row.ossDomain" class="oss-location">
              <span :title="row.storagePath">{{ row.storagePath || '—' }}</span>
              <CopyUrlButton v-if="isWebPath(row.storagePath)" compact :url="row.storagePath" />
            </div>
            <div v-if="row.ossDomain && row.ossDomain !== row.storagePath" class="oss-location">
              <span :title="row.ossDomain">{{ row.ossDomain }}</span>
              <CopyUrlButton v-if="isSafeUrl(row.ossDomain)" compact :url="row.ossDomain" />
            </div>
          </template>
          <template #status="{ row }">
            <ElTag :type="row.status === 1 ? 'success' : 'info'">
              {{
                row.status === 1
                  ? $t('pages.system.oss.statusEnabled')
                  : $t('pages.system.oss.statusDisabled')
              }}
            </ElTag>
          </template>
          <template #operation="{ row }">
            <div class="oss-row-ops">
              <ElButton
                data-gate-action="edit"
                v-perm="'sys:oss:edit'"
                link
                type="primary"
                @click="probeRow(row)"
                ><ArtSvgIcon icon="ri:flashlight-line" class="btn-icon" />{{
                  $t('pages.system.oss.probeBtn')
                }}</ElButton
              >
              <ElButton
                data-gate-action="edit"
                v-perm="'sys:oss:save'"
                link
                type="primary"
                @click="showDialog('edit', row)"
                ><ArtSvgIcon icon="ri:edit-line" class="btn-icon" />{{
                  $t('pages.system.oss.editBtn')
                }}</ElButton
              >
              <ArtButtonMore
                :list="getOssMoreItems(row)"
                @click="(item) => handleOssMore(item, row)"
              />
            </div>
          </template>
        </ArtTable>
      </div>

      <OssDialog
        v-if="dialogVisible"
        v-model:visible="dialogVisible"
        :type="dialogType"
        :oss-data="currentData"
        :saving="dialogSaving"
        :save-failed="saveFailed"
        @submit="handleDialogSubmit"
      />
    </ElCard>
  </div>
</template>

<script setup lang="ts">
  import { useCrud, type CrudRow } from '@/hooks/core/useCrud'
  import ArtTable from '@/components/core/tables/art-table/index.vue'
  import ArtTableHeader from '@/components/core/tables/art-table-header/index.vue'
  import { computed, ref, onDeactivated, watch } from 'vue'
  import { useWindowSize } from '@vueuse/core'
  import {
    fetchOssPage,
    fetchSaveOss,
    fetchRemoveOss,
    fetchEnableOss,
    fetchProbeOss
  } from '@/api/system-manage'
  import OssDialog from './modules/oss-dialog.vue'
  import { hasPerm } from '@/utils/permission'
  import ArtButtonMore, {
    type ButtonMoreItem
  } from '@/components/core/forms/art-button-more/index.vue'
  import { ElMessageBox, ElMessage } from 'element-plus'
  import type { DialogType } from '@/types'
  import CopyUrlButton from '../attach/modules/copy-url-button.vue'
  import { isSafeUrl } from '../attach/filePreflight'
  import { useI18n } from 'vue-i18n'

  defineOptions({ name: 'Oss' })

  type OssRow = Awaited<ReturnType<typeof fetchOssPage>>['records'][number]
  type OssForm = Parameters<typeof fetchSaveOss>[0]
  const isWebPath = (path: unknown) => isSafeUrl(path) && /^https?:\/\//i.test(path)
  const { t } = useI18n()
  const { width: viewportWidth } = useWindowSize()
  const narrow = computed(() => viewportWidth.value <= 768)

  const categoryTagType = (category?: string): 'primary' | 'success' | 'warning' | 'info' => {
    switch (category) {
      case 'minio':
      case 's3':
        return 'primary'
      case 'aliyun':
      case 'huawei':
        return 'warning'
      case 'tencent':
      case 'qiniu':
        return 'success'
      default:
        return 'info'
    }
  }

  const categoryLabel = (category?: string): string => {
    switch (category) {
      case 'local':
        return t('pages.system.oss.categoryLocal')
      case 'minio':
        return 'MinIO'
      case 'aliyun':
        return t('pages.system.oss.categoryAliyun')
      case 'tencent':
        return t('pages.system.oss.categoryTencent')
      case 'huawei':
        return t('pages.system.oss.categoryHuawei')
      case 'qiniu':
        return t('pages.system.oss.categoryQiniu')
      case 's3':
        return t('pages.system.oss.categoryS3')
      default:
        return category || '-'
    }
  }

  const keyword = ref('')
  const dialogType = ref<DialogType>('add')
  const dialogVisible = ref(false)
  const dialogSaving = ref(false)
  const saveFailed = ref(false)
  const currentData = ref<OssForm>({})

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
      const page = await fetchOssPage({ pageNum, pageSize, name })
      return { pageNumber: pageNum, ...page }
    },
    apiParams: { pageNum: 1, pageSize: 50 },
    urlSync: true,
    persistKey: 'sys-oss',
    shortcuts: true,
    columnsFactory: () => [
      {
        type: 'index',
        label: t('pages.system.oss.colIndex'),
        width: 64,
        fixed: narrow.value ? false : 'left'
      },
      {
        prop: 'name',
        label: t('pages.system.oss.colName'),
        minWidth: 136,
        fixed: narrow.value ? false : 'left',
        showOverflowTooltip: true
      },
      {
        prop: 'ossCode',
        label: t('pages.system.oss.colCode'),
        minWidth: 140,
        className: 'font-mono-code',
        showOverflowTooltip: true
      },
      { prop: 'category', label: t('pages.system.oss.colCategory'), width: 148, useSlot: true },
      {
        prop: 'storagePath',
        label: t('pages.system.oss.colPath'),
        minWidth: 180,
        className: 'font-mono-code',
        showOverflowTooltip: true,
        useSlot: true
      },
      { prop: 'status', label: t('pages.system.oss.colStatus'), width: 92, useSlot: true },
      {
        prop: 'operation',
        label: t('pages.system.oss.colOperation'),
        width: 184,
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
  })

  const showDialog = (type: DialogType, row?: OssRow): void => {
    if (dialogSaving.value) return
    dialogType.value = type
    currentData.value = row ? { ...row } : {}
    saveFailed.value = false
    dialogVisible.value = true
  }

  const probeRow = async (row: OssRow): Promise<void> => {
    try {
      const message = await fetchProbeOss(row.id)
      ElMessage.success(
        typeof message === 'string' && message ? message : t('pages.system.oss.probeBtn')
      )
    } catch {
      /* http 拦截器已弹错 */
    }
  }

  const enableRow = async (row: OssRow): Promise<void> => {
    try {
      await fetchEnableOss(row.id)
      ElMessage.success(t('pages.system.oss.enableSuccess'))
      refreshData()
    } catch {
      /* http 拦截器已弹错 */
    }
  }

  // 后端无独立禁用端点：submit 按 id 全量更新，置 status=0 即禁用
  // 禁用后新附件将无法写入该渠道，属危险操作，须二次确认（启用无风险直接执行）
  const disableRow = (row: OssRow): void => {
    ElMessageBox.confirm(
      t('pages.system.oss.disableConfirm', { name: row.name }),
      t('pages.system.oss.disableTitle'),
      {
        confirmButtonText: t('common.confirm'),
        cancelButtonText: t('common.cancel'),
        type: 'warning'
      }
    )
      .then(async () => {
        await fetchSaveOss({ ...row, status: 0 })
        ElMessage.success(t('pages.system.oss.disableSuccess'))
        refreshData()
      })
      .catch(() => {})
  }

  const deleteRow = (row: OssRow): void => {
    ElMessageBox.confirm(
      t('pages.system.oss.deleteConfirm', { name: row.name }),
      t('pages.system.oss.deleteTitle'),
      {
        confirmButtonText: t('common.confirm'),
        cancelButtonText: t('common.cancel'),
        type: 'warning'
      }
    )
      .then(async () => {
        await fetchRemoveOss(row.id)
        ElMessage.success(t('pages.system.oss.deleteSuccess'))
        await refreshRemove()
      })
      .catch(() => {})
  }

  const getOssMoreItems = (row: OssRow): ButtonMoreItem[] => {
    const items: ButtonMoreItem[] = []
    if (hasPerm('sys:oss:edit')) {
      items.push({
        key: 'toggle',
        label:
          row.status === 1
            ? t('pages.system.oss.statusDisabled')
            : t('pages.system.oss.statusEnabled'),
        icon: row.status === 1 ? 'ri:close-circle-line' : 'ri:check-line'
      })
    }
    if (hasPerm('sys:oss:remove')) {
      items.push({
        key: 'delete',
        label: t('pages.system.oss.deleteBtn'),
        icon: 'ri:delete-bin-line',
        color: 'var(--el-color-danger)'
      })
    }
    return items
  }

  const handleOssMore = (item: ButtonMoreItem, row: OssRow): void => {
    if (item.key === 'toggle') {
      if (row.status === 1) disableRow(row)
      else void enableRow(row)
    } else if (item.key === 'delete') {
      deleteRow(row)
    }
  }

  const handleDialogSubmit = async (form: OssForm): Promise<void> => {
    if (dialogSaving.value || !dialogVisible.value) return
    dialogSaving.value = true
    saveFailed.value = false
    try {
      await fetchSaveOss(form)
      dialogVisible.value = false
      ElMessage.success(t('pages.system.oss.saveSuccess'))
      void (dialogType.value === 'add' ? refreshCreate() : refreshUpdate())
    } catch {
      saveFailed.value = true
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

  .oss-search-input {
    width: min(220px, 100%);
  }

  .oss-location {
    display: flex;
    gap: 8px;
    align-items: center;
    min-width: 0;
  }

  .oss-location span {
    overflow: hidden;
    text-overflow: ellipsis;
    white-space: nowrap;
  }

  .oss-row-ops {
    display: inline-flex;
    flex-wrap: wrap;
    gap: 6px;
    align-items: center;
    white-space: nowrap;
  }

  .oss-row-ops :deep(.el-button + .el-button) {
    margin-left: 0;
  }

  .oss-table-scroll {
    flex: 1;
    min-height: 0;
  }
</style>
