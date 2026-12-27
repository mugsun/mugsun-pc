<!-- 对象存储配置页面（对接后端 /system/oss，启用渠道运行时切换） -->
<template>
  <div class="oss-page art-full-height">
    <ElCard class="art-table-card">
      <div class="art-page-toolbar">
        <div class="art-page-toolbar__left">
          <ElInput
            v-model="keyword"
            clearable
            class="oss-search-input"
            :placeholder="$t('pages.system.oss.colName')"
            @keyup.enter="loadData"
            @clear="loadData"
          />
          <ElButton data-gate-action="query" type="primary" plain @click="loadData"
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

      <div class="oss-table-scroll">
        <ElTable :data="tableData" height="100%" v-loading="loading">
          <template #empty>
            <ArtEmptyState
              :scene="keyword.trim() ? 'empty-search' : 'empty-data'"
              size="compact"
              :description="$t('pages.system.oss.empty')"
            >
              <template v-if="!keyword.trim()" #actions>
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
            </ArtEmptyState>
          </template>
          <ElTableColumn
            type="index"
            :label="$t('pages.system.oss.colIndex')"
            width="64"
            :fixed="narrow ? false : 'left'"
          />
          <ElTableColumn
            prop="name"
            :label="$t('pages.system.oss.colName')"
            min-width="136"
            :fixed="narrow ? false : 'left'"
            show-overflow-tooltip
          />
          <ElTableColumn
            prop="ossCode"
            :label="$t('pages.system.oss.colCode')"
            min-width="140"
            class-name="font-mono-code"
            show-overflow-tooltip
          />
          <ElTableColumn prop="category" :label="$t('pages.system.oss.colCategory')" width="148">
            <template #default="{ row }">
              <ElTag :type="categoryTagType(row.category)" size="small">
                {{ categoryLabel(row.category) }}
              </ElTag>
            </template>
          </ElTableColumn>
          <ElTableColumn
            prop="storagePath"
            :label="$t('pages.system.oss.colPath')"
            min-width="180"
            class-name="font-mono-code"
            show-overflow-tooltip
          >
            <template #default="{ row }">{{ row.storagePath || row.ossDomain || '-' }}</template>
          </ElTableColumn>
          <ElTableColumn :label="$t('pages.system.oss.colStatus')" width="92">
            <template #default="{ row }">
              <ElTag :type="row.status === 1 ? 'success' : 'info'">
                {{
                  row.status === 1
                    ? $t('pages.system.oss.statusEnabled')
                    : $t('pages.system.oss.statusDisabled')
                }}
              </ElTag>
            </template>
          </ElTableColumn>
          <ElTableColumn
            :label="$t('pages.system.oss.colOperation')"
            width="184"
            :fixed="narrow ? false : 'right'"
          >
            <template #default="{ row }">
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
          </ElTableColumn>
        </ElTable>
      </div>

      <OssDialog
        v-if="dialogVisible"
        v-model:visible="dialogVisible"
        :type="dialogType"
        :oss-data="currentData"
        :saving="dialogSaving"
        @submit="handleDialogSubmit"
      />
    </ElCard>
  </div>
</template>

<script setup lang="ts">
  import ArtEmptyState from '@/components/core/others/art-empty-state/index.vue'
  import { computed, ref, onMounted, onDeactivated } from 'vue'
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
  import { DialogType } from '@/types'
  import { useI18n } from 'vue-i18n'

  defineOptions({ name: 'Oss' })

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

  const categoryLabel = (category: string): string => {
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

  const tableData = ref<any[]>([])
  const keyword = ref('')
  const loading = ref(false)
  const dialogType = ref<DialogType>('add')
  const dialogVisible = ref(false)
  const dialogSaving = ref(false)
  const currentData = ref<Record<string, any>>({})

  const loadData = async (): Promise<void> => {
    loading.value = true
    try {
      const resp = await fetchOssPage({
        pageNum: 1,
        pageSize: 50,
        name: keyword.value.trim() || undefined
      })
      tableData.value = resp?.records ?? []
    } finally {
      loading.value = false
    }
  }

  const resetSearch = (): void => {
    keyword.value = ''
    loadData()
  }

  onMounted(loadData)

  // KeepAlive 切走 Tab 时关闭弹窗，避免 ElDialog teleport 到 body 后遮挡其他页
  onDeactivated(() => {
    dialogVisible.value = false
  })

  const showDialog = (type: DialogType, row?: Record<string, any>): void => {
    dialogType.value = type
    currentData.value = row ? { ...row } : {}
    dialogVisible.value = true
  }

  const probeRow = async (row: any): Promise<void> => {
    try {
      const message = await fetchProbeOss(row.id)
      ElMessage.success(
        typeof message === 'string' && message ? message : t('pages.system.oss.probeBtn')
      )
    } catch {
      /* http 拦截器已弹错 */
    }
  }

  const enableRow = async (row: any): Promise<void> => {
    try {
      await fetchEnableOss(row.id)
      ElMessage.success(t('pages.system.oss.enableSuccess'))
      loadData()
    } catch {
      /* http 拦截器已弹错 */
    }
  }

  // 后端无独立禁用端点：submit 按 id 全量更新，置 status=0 即禁用
  // 禁用后新附件将无法写入该渠道，属危险操作，须二次确认（启用无风险直接执行）
  const disableRow = (row: any): void => {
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
        loadData()
      })
      .catch(() => {})
  }

  const deleteRow = (row: any): void => {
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
        loadData()
      })
      .catch(() => {})
  }

  const getOssMoreItems = (row: any): ButtonMoreItem[] => {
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

  const handleOssMore = (item: ButtonMoreItem, row: any): void => {
    if (item.key === 'toggle') {
      if (row.status === 1) disableRow(row)
      else void enableRow(row)
    } else if (item.key === 'delete') {
      deleteRow(row)
    }
  }

  const handleDialogSubmit = async (form: Record<string, any>): Promise<void> => {
    dialogSaving.value = true
    try {
      await fetchSaveOss(form)
      dialogVisible.value = false
      ElMessage.success(t('pages.system.oss.saveSuccess'))
      loadData()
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

  .oss-search-input {
    width: min(220px, 100%);
  }

  .oss-row-ops {
    display: inline-flex;
    flex-wrap: nowrap;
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
