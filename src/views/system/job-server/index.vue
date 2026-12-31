<!-- 任务服务：登记多套调度地址，保存时尝试同步，口令不回显 -->
<template>
  <div class="job-server-page art-full-height">
    <ElCard class="art-table-card">
      <ArtTableHeader
        v-model:columns="columnChecks"
        :loading="loading"
        layout="refresh,size,fullscreen,columns,settings"
        @refresh="refreshData"
      >
        <template #left>
          <div class="toolbar">
            <div class="toolbar-filters">
              <ElInput
                type="search"
                v-model="name"
                clearable
                class="name-input"
                :placeholder="$t('pages.system.jobServer.namePlaceholder')"
                @keyup.enter="search"
                @clear="resetSearch"
              />
              <ElButton data-gate-action="query" type="primary" plain @click="search"
                ><ArtSvgIcon icon="ri:search-line" class="btn-icon" />{{
                  $t('pages.system.jobServer.search')
                }}</ElButton
              >
              <ElButton data-gate-action="query" @click="resetSearch">{{
                $t('pages.system.jobServer.reset')
              }}</ElButton>
            </div>
            <div class="toolbar-actions">
              <ElButton
                data-gate-action="create"
                v-perm="'sys:job-server:save'"
                type="primary"
                @click="openCreate"
                ><ArtSvgIcon icon="ri:add-line" class="btn-icon" />{{
                  $t('pages.system.jobServer.create')
                }}</ElButton
              >
              <ElButton data-gate-action="edit" v-perm="'sys:job-server:sync'" @click="syncAll"
                ><ArtSvgIcon icon="ri:refresh-line" class="btn-icon" />{{
                  $t('pages.system.jobServer.syncAll')
                }}</ElButton
              >
              <ElButton
                data-gate-action="delete"
                v-perm="'sys:job-server:remove'"
                type="danger"
                :disabled="!selected.length"
                plain
                @click="removeSelected"
                ><ArtSvgIcon icon="ri:delete-bin-line" class="btn-icon" />{{
                  $t('pages.system.jobServer.removeBatch')
                }}</ElButton
              >
            </div>
          </div>
        </template>
      </ArtTableHeader>
      <div class="js-table-scroll">
        <ArtTable
          :data="rows as CrudRow[]"
          :loading="loading"
          :columns="columns"
          :show-table-header="false"
          :pagination="paginationMobile"
          :pagination-options="
            paginationMobile.small ? { layout: 'prev, pager, next', pagerCount: 5 } : {}
          "
          :empty-text="$t('pages.system.jobServer.empty')"
          :has-active-filters="filtering"
          @reset-filters="resetSearch"
          :error-message="error?.message"
          @retry="refreshData"
          @pagination:size-change="handleSizeChange"
          @pagination:current-change="handleCurrentChange"
          @selection-change="handleSelectionChange"
        >
          <template #syncStatus="{ row }">
            <ElTag
              :type="row.syncStatus === 1 ? 'success' : row.syncStatus === 0 ? 'danger' : 'info'"
            >
              {{ syncLabel(row.syncStatus) }}
            </ElTag>
          </template>
          <template #operation="{ row }">
            <div class="js-row-ops">
              <ElButton
                data-gate-action="edit"
                v-perm="'sys:job-server:sync'"
                link
                type="primary"
                @click="syncOne(row)"
                ><ArtSvgIcon icon="ri:refresh-line" class="btn-icon" />{{
                  $t('pages.system.jobServer.sync')
                }}</ElButton
              >
              <ElButton
                data-gate-action="edit"
                v-perm="'sys:job-server:save'"
                link
                type="primary"
                @click="openEdit(row)"
                ><ArtSvgIcon icon="ri:edit-line" class="btn-icon" />{{
                  $t('common.edit')
                }}</ElButton
              >
              <ArtButtonMore
                :list="getServerMoreItems()"
                @click="(item) => handleServerMore(item, row)"
              />
            </div>
          </template>
        </ArtTable>
      </div>
    </ElCard>

    <ElDialog
      v-model="visible"
      :before-close="beforeClose"
      :title="form.id ? $t('pages.system.jobServer.edit') : $t('pages.system.jobServer.create')"
      width="min(480px, 94vw)"
      align-center
      destroy-on-close
      :close-on-click-modal="false"
    >
      <ElForm ref="formRef" :model="form" :rules="rules" label-width="auto" autocomplete="off">
        <ElFormItem :label="$t('pages.system.jobServer.name')" prop="serverName">
          <ElInput
            v-model="form.serverName"
            :placeholder="$t('pages.system.jobServer.namePlaceholder')"
          />
        </ElFormItem>
        <ElFormItem :label="$t('pages.system.jobServer.url')" prop="serverUrl">
          <ElInput
            v-model="form.serverUrl"
            :placeholder="$t('pages.system.jobServer.urlPlaceholder')"
          />
        </ElFormItem>
        <ElFormItem :label="$t('pages.system.jobServer.appName')" prop="appName">
          <ElInput
            v-model="form.appName"
            :placeholder="$t('pages.system.jobServer.appPlaceholder')"
          />
        </ElFormItem>
        <ElFormItem
          :label="$t('pages.system.jobServer.password')"
          prop="password"
          :required="!form.id"
        >
          <ElInput
            v-model="form.password"
            type="password"
            autocomplete="new-password"
            show-password
            :placeholder="
              form.id
                ? $t('pages.system.jobServer.passwordKeep')
                : $t('pages.system.jobServer.passwordPlaceholder')
            "
          />
        </ElFormItem>
        <ElFormItem :label="$t('pages.system.jobServer.remark')">
          <ElInput
            v-model="form.remark"
            :placeholder="$t('pages.system.jobServer.remarkPlaceholder')"
          />
        </ElFormItem>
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
  import { useFormDirtyGuard } from '@/hooks/core/useFormDirtyGuard'
  import { useCrud, type CrudRow } from '@/hooks/core/useCrud'
  import ArtTable from '@/components/core/tables/art-table/index.vue'
  import ArtTableHeader from '@/components/core/tables/art-table-header/index.vue'
  import { computed, onDeactivated, reactive, ref, watch } from 'vue'
  import { useWindowSize } from '@vueuse/core'
  import type { FormInstance, FormRules } from 'element-plus'
  import { ElMessage, ElMessageBox } from 'element-plus'
  import {
    fetchJobServerPage,
    fetchRemoveJobServer,
    fetchSaveJobServer,
    fetchSyncJobServer
  } from '@/api/system-manage'
  import { hasPerm } from '@/utils/permission'
  import ArtButtonMore, {
    type ButtonMoreItem
  } from '@/components/core/forms/art-button-more/index.vue'
  import { useI18n } from 'vue-i18n'

  defineOptions({ name: 'JobServer' })

  const { t } = useI18n()
  const { width: viewportWidth } = useWindowSize()
  const narrow = computed(() => viewportWidth.value <= 768)
  const name = ref('')
  const visible = ref(false)
  const saving = ref(false)
  const formRef = ref<FormInstance>()
  const form = reactive({
    id: '' as string,
    serverName: '',
    serverUrl: '',
    appName: '',
    password: '',
    remark: ''
  })

  const rules = computed<FormRules>(() => ({
    serverName: [
      {
        required: true,
        whitespace: true,
        message: t('pages.system.jobServer.nameRequired'),
        trigger: 'blur'
      }
    ],
    serverUrl: [
      {
        required: true,
        whitespace: true,
        message: t('pages.system.jobServer.serverUrlRequired'),
        trigger: 'blur'
      }
    ],
    appName: [
      {
        required: true,
        whitespace: true,
        message: t('pages.system.jobServer.appNameRequired'),
        trigger: 'blur'
      }
    ],
    password: [
      {
        validator: (_rule, value, callback) => {
          if (!form.id && (!value || !String(value).trim())) {
            callback(new Error(t('pages.system.jobServer.passwordRequired')))
          } else {
            callback()
          }
        },
        trigger: 'blur'
      }
    ]
  }))

  function syncLabel(status?: number) {
    if (status === 1) return t('pages.system.jobServer.synced')
    if (status === 0) return t('pages.system.jobServer.failed')
    return t('pages.system.jobServer.pending')
  }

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
      const page = await fetchJobServerPage({ pageNum, pageSize, name })
      return { pageNumber: pageNum, ...page }
    },
    apiParams: { pageNum: 1, pageSize: 10 },
    urlSync: true,
    persistKey: 'sys:job-server',
    shortcuts: true,
    columnsFactory: () => [
      { type: 'selection', width: 48, fixed: narrow.value ? false : 'left' },
      {
        type: 'index',
        label: t('table.column.index'),
        width: 64,
        fixed: narrow.value ? false : 'left'
      },
      {
        prop: 'serverName',
        label: t('pages.system.jobServer.name'),
        minWidth: 136,
        fixed: narrow.value ? false : 'left',
        showOverflowTooltip: true
      },
      {
        prop: 'serverUrl',
        label: t('pages.system.jobServer.url'),
        minWidth: 200,
        className: 'font-mono-code',
        showOverflowTooltip: true
      },
      {
        prop: 'appName',
        label: t('pages.system.jobServer.appName'),
        minWidth: 120,
        className: 'font-mono-code',
        showOverflowTooltip: true
      },
      {
        prop: 'syncStatus',
        label: t('pages.system.jobServer.syncStatus'),
        width: 96,
        useSlot: true
      },
      {
        prop: 'operation',
        label: t('table.column.operation'),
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
      serverName: '',
      serverUrl: '',
      appName: '',
      password: '',
      remark: ''
    })
    markClean()
    visible.value = true
  }

  function openEdit(row: any) {
    Object.assign(form, {
      id: String(row.id),
      serverName: row.serverName,
      serverUrl: row.serverUrl,
      appName: row.appName,
      password: '',
      remark: row.remark || ''
    })
    markClean()
    visible.value = true
  }

  async function submit() {
    if (!formRef.value || saving.value) return
    await formRef.value.validate(async (valid) => {
      if (!valid) return
      saving.value = true
      try {
        const result = await fetchSaveJobServer({ ...form, id: form.id || undefined })
        visible.value = false
        if (result?.synced) ElMessage.success(t('pages.system.jobServer.savedSynced'))
        else ElMessage.warning(result?.message || t('pages.system.jobServer.failed'))
        await (!form.id ? refreshCreate() : refreshUpdate())
      } catch {
        /* http 拦截器已弹错 */
      } finally {
        saving.value = false
      }
    })
  }

  function showSync(result?: { fail: number; message: string }) {
    if (result && result.fail > 0) ElMessage.warning(result.message)
    else ElMessage.success(result?.message || t('pages.system.jobServer.synced'))
  }

  async function syncOne(row: any) {
    try {
      const result = await fetchSyncJobServer(String(row.id))
      showSync(result)
      await refreshData()
    } catch {
      /* http 拦截器已弹错 */
    }
  }

  async function syncAll() {
    try {
      const result = await fetchSyncJobServer()
      showSync(result)
      await refreshData()
    } catch {
      /* http 拦截器已弹错 */
    }
  }

  function openUrl(row: any) {
    const url = String(row.serverUrl || '')
    if (url.startsWith('http://') || url.startsWith('https://'))
      window.open(url, '_blank', 'noopener,noreferrer')
  }

  async function removeIds(ids: string[]) {
    try {
      await ElMessageBox.confirm(
        t('pages.system.jobServer.removeConfirm', { count: ids.length }),
        t('pages.system.jobServer.removeTitle'),
        { type: 'warning' }
      )
    } catch {
      return
    }
    try {
      await fetchRemoveJobServer(ids)
    } catch {
      return
    }
    await refreshRemove()
  }

  function removeOne(row: any) {
    removeIds([String(row.id)])
  }

  function getServerMoreItems(): ButtonMoreItem[] {
    const items: ButtonMoreItem[] = [
      {
        key: 'open',
        label: t('pages.system.jobServer.open'),
        icon: 'ri:external-link-line'
      }
    ]
    if (hasPerm('sys:job-server:remove')) {
      items.push({
        key: 'remove',
        label: t('pages.system.jobServer.remove'),
        icon: 'ri:delete-bin-line',
        color: 'var(--el-color-danger)'
      })
    }
    return items
  }

  function handleServerMore(item: ButtonMoreItem, row: any) {
    if (item.key === 'open') openUrl(row)
    else if (item.key === 'remove') removeOne(row)
  }

  function removeSelected() {
    if (!selected.value.length) {
      ElMessage.warning(t('pages.system.jobServer.selectDelete'))
      return
    }
    removeIds(selected.value.map((row) => String(row.id)))
  }

  onDeactivated(() => {
    visible.value = false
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
    gap: 8px 12px;
    align-items: center;
    justify-content: space-between;
    margin-bottom: 12px;
  }

  .toolbar-filters,
  .toolbar-actions {
    display: flex;
    flex-wrap: wrap;
    gap: 8px;
    align-items: center;
  }

  .toolbar :deep(.el-button + .el-button) {
    margin-left: 0;
  }

  .js-row-ops {
    display: inline-flex;
    flex-wrap: nowrap;
    gap: 6px;
    align-items: center;
    white-space: nowrap;
  }

  .js-row-ops :deep(.el-button + .el-button) {
    margin-left: 0;
  }

  .js-table-scroll {
    flex: 1;
    min-height: 0;
    overflow-y: auto;
  }

  .name-input {
    width: 220px;
  }

  .art-table-card :deep(.el-alert) {
    margin-bottom: 12px;
  }
</style>
