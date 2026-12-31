<!-- API 密钥管理页（对接 /system/api-key） -->
<template>
  <div class="apikey-page art-full-height">
    <ElCard class="art-table-card">
      <ArtTableHeader
        v-model:columns="columnChecks"
        :loading="loading"
        layout="refresh,size,fullscreen,columns,settings"
        @refresh="refreshData"
      >
        <template #left>
          <div class="apikey-toolbar">
            <div class="apikey-filters">
              <ElInput
                type="search"
                v-model="keyword"
                clearable
                class="apikey-search"
                :placeholder="$t('pages.system.apiKey.searchPlaceholder')"
                @keyup.enter="search"
                @clear="resetSearch"
              />
              <ElButton data-gate-action="query" type="primary" plain @click="search"
                ><ArtSvgIcon icon="ri:search-line" class="btn-icon" />{{
                  $t('pages.system.apiKey.search')
                }}</ElButton
              >
              <ElButton data-gate-action="query" @click="resetSearch">{{
                $t('pages.system.apiKey.reset')
              }}</ElButton>
            </div>
            <div class="apikey-actions">
              <ElButton
                data-gate-action="create"
                v-perm="'sys:api-key:generate'"
                type="primary"
                @click="showDialog"
                ><ArtSvgIcon icon="ri:key-2-line" class="btn-icon" />{{
                  $t('pages.system.apiKey.generateBtn')
                }}</ElButton
              >
              <ElButton
                data-gate-action="delete"
                v-perm="'sys:api-key:remove'"
                type="danger"
                :disabled="!selectedRows.length"
                plain
                @click="removeSelected"
                ><ArtSvgIcon icon="ri:delete-bin-line" class="btn-icon" />{{
                  $t('pages.system.apiKey.deleteSelected')
                }}</ElButton
              >
            </div>
            <div class="apikey-health">
              <span>{{ t('c5CloudOpen.keys.page') }}</span>
              <ElTag
                v-for="state in summaryStates"
                :key="state"
                :type="keyTone[state]"
                size="small"
                effect="plain"
              >
                {{ t('c5CloudOpen.keys.' + state) }} {{ healthCounts[state] }}
              </ElTag>
            </div>
          </div>
        </template>
      </ArtTableHeader>

      <div class="apikey-table-scroll">
        <ArtTable
          :data="tableData as CrudRow[]"
          :loading="loading"
          :columns="columns"
          class="apikey-table"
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
          <template #secretKey="{ row }">
            <ArtSensitiveText :value="row.secretKey" type="secret" />
          </template>
          <template #scope="{ row }">{{ row.scope || '—' }}</template>
          <template #apiPath="{ row }">{{ row.apiPath || '—' }}</template>
          <template #expireTime="{ row }">
            <template v-for="health in [apiKeyHealth(row.expireTime, clock)]" :key="health?.state">
              <div v-if="health && health.state !== 'permanent'">{{
                formatTableTime(row.expireTime)
              }}</div>
              <ElTag v-if="health" size="small" :type="health.type" class="expiry-chip">
                {{ t('c5CloudOpen.keys.' + health.state) }} {{ health.countdown }}
              </ElTag>
              <span v-else>{{ t('c5CloudOpen.keys.invalid') }}</span>
            </template>
          </template>
          <template #status="{ row }">
            <ElTag :type="row.status === 1 ? 'success' : 'info'">
              {{
                row.status === 1
                  ? $t('pages.system.apiKey.statusEnabled')
                  : $t('pages.system.apiKey.statusDisabled')
              }}
            </ElTag>
          </template>
          <template #operation="{ row }">
            <div class="apikey-op-actions">
              <!-- 语义配色：启用用主题色，停用才用 warning -->
              <ElButton
                data-gate-action="edit"
                v-perm="'sys:api-key:edit'"
                link
                :type="row.status === 1 ? 'warning' : 'primary'"
                @click="toggle(row)"
                ><ArtSvgIcon
                  :icon="row.status === 1 ? 'ri:close-circle-line' : 'ri:check-line'"
                  class="btn-icon"
                />{{
                  row.status === 1
                    ? $t('pages.system.apiKey.statusDisabled')
                    : $t('pages.system.apiKey.statusEnabled')
                }}</ElButton
              >
              <ArtButtonMore
                :list="moreActions"
                :text="$t('common.more')"
                @click="(item) => handleMoreAction(item, row)"
              />
            </div>
          </template>
        </ArtTable>
      </div>
    </ElCard>

    <!-- 生成 -->
    <ElDialog
      v-model="dialogVisible"
      :before-close="beforeClose"
      :show-close="!submitting"
      :close-on-press-escape="!submitting"
      :title="$t('pages.system.apiKey.generateBtn')"
      width="min(500px, 94vw)"
      align-center
      destroy-on-close
      :close-on-click-modal="false"
    >
      <ElForm ref="formRef" :model="form" :rules="rules" :disabled="submitting" label-width="auto">
        <ElFormItem :label="$t('pages.system.apiKey.colName')" prop="name">
          <ElInput v-model="form.name" :placeholder="$t('pages.system.apiKey.namePlaceholder')" />
        </ElFormItem>
        <ElFormItem :label="$t('pages.system.apiKey.colScope')" prop="scope">
          <ElInput
            v-model="form.scope"
            maxlength="255"
            :placeholder="$t('pages.system.apiKey.scopePlaceholder')"
          />
        </ElFormItem>
        <ElFormItem :label="$t('pages.system.apiKey.colPath')" prop="apiPath">
          <ElInput
            v-model="form.apiPath"
            maxlength="255"
            :placeholder="$t('pages.system.apiKey.pathPlaceholder')"
          />
        </ElFormItem>
        <ElFormItem :label="$t('pages.system.apiKey.colExpire')">
          <ElDatePicker
            v-model="form.expireTime"
            type="datetime"
            value-format="YYYY-MM-DD HH:mm:ss"
            :placeholder="$t('pages.system.apiKey.expirePlaceholder')"
            style="width: 100%"
          />
        </ElFormItem>
        <ElFormItem :label="$t('pages.system.apiKey.remarkLabel')" prop="remark">
          <ElInput
            v-model="form.remark"
            type="textarea"
            maxlength="255"
            show-word-limit
            :placeholder="$t('pages.system.apiKey.remarkLabel')"
          />
        </ElFormItem>
      </ElForm>
      <template #footer>
        <ElButton data-gate-action="special" :disabled="submitting" @click="handleCancel">{{
          $t('common.cancel')
        }}</ElButton>
        <ElButton data-gate-action="edit" type="primary" :loading="submitting" @click="submit">{{
          $t('pages.system.apiKey.generateSubmitBtn')
        }}</ElButton>
      </template>
    </ElDialog>

    <ApiKeyLogsDrawer ref="logs" :narrow="narrow" :load-detail="loadDetail" />
  </div>
</template>

<script setup lang="ts">
  import type { ColumnOption } from '@/types/component'
  import { useCredentialSession } from '@/hooks/core/useCredentialSession'
  import { useFormDirtyGuard } from '@/hooks/core/useFormDirtyGuard'
  import { useCrud, type CrudRow } from '@/hooks/core/useCrud'
  import ArtTable from '@/components/core/tables/art-table/index.vue'
  import ArtTableHeader from '@/components/core/tables/art-table-header/index.vue'
  import { ref, reactive, computed, onDeactivated, onBeforeUnmount, watch } from 'vue'
  import { useIntervalFn, useWindowSize } from '@vueuse/core'
  import { onBeforeRouteLeave } from 'vue-router'
  import type { FormInstance, FormRules } from 'element-plus'
  import ArtButtonMore, {
    type ButtonMoreItem
  } from '@/components/core/forms/art-button-more/index.vue'
  import { hasPerm } from '@/utils/permission'
  import ArtSensitiveText from '@/components/core/others/art-sensitive-text/index.vue'
  import ApiKeyLogsDrawer from './ApiKeyLogsDrawer.vue'
  import { apiKeyHealth, keyHealthCounts, keyTone } from './apiKeyHealth'
  import { showOneTimeCredentials } from '@/utils/security/oneTimePassword'
  import { confirmDangerAction } from '@/utils/ui/confirmDanger'
  import {
    fetchApiKeyPage,
    fetchGenerateApiKey,
    fetchEnableApiKey,
    fetchDisableApiKey,
    fetchRemoveApiKey,
    fetchRemoveApiKeys,
    fetchApiKeyLogDetail
  } from '@/api/system-manage'
  import { ElMessage, ElMessageBox } from 'element-plus'
  import { useI18n } from 'vue-i18n'
  import { formatTableTime } from '@/utils/date'

  defineOptions({ name: 'ApiKey' })

  const { t } = useI18n()
  const { width: viewportWidth } = useWindowSize()
  const narrow = computed(() => viewportWidth.value <= 768)

  const logs = ref<InstanceType<typeof ApiKeyLogsDrawer>>()
  const loadDetail = (id: string | number) => fetchApiKeyLogDetail(id)
  const clock = ref(Date.now())
  useIntervalFn(() => {
    clock.value = Date.now()
  }, 30_000)
  const summaryStates = ['expiring', 'expired', 'permanent'] as const
  const moreActions = computed<ButtonMoreItem[]>(() => {
    const items: ButtonMoreItem[] = []
    if (hasPerm('sys:api-key:log')) {
      items.push({
        key: 'logs',
        label: t('pages.system.apiKey.callLog'),
        icon: 'ri:file-list-3-line'
      })
    }
    if (hasPerm('sys:api-key:remove')) {
      items.push({
        key: 'remove',
        label: t('pages.system.apiKey.deleteBtn'),
        icon: 'ri:delete-bin-line',
        color: 'var(--el-color-danger)'
      })
    }
    return items
  })

  const handleMoreAction = (item: ButtonMoreItem, row: KeyRow): void => {
    if (item.key === 'logs') logs.value?.openLogs(row)
    else if (item.key === 'remove') void remove(row)
  }
  const keyword = ref('')
  const emptyText = computed(() =>
    filtering.value ? t('pages.system.apiKey.emptySearch') : t('pages.system.apiKey.emptyList')
  )
  const { submitting, dialogVisible, resultVisible, openEditor, closeEditor, run } =
    useCredentialSession()
  // Keep only the generated record ID in page state. Credentials belong to the masked panel.
  const generated = ref<{ id?: string | number }>({})
  watch(
    resultVisible,
    (visible) => {
      if (!visible) generated.value = {}
    },
    { flush: 'sync' }
  )
  const formRef = ref<FormInstance>()

  const form = reactive({
    name: '',
    scope: '',
    apiPath: '',
    expireTime: '',
    remark: ''
  })
  const rules = computed<FormRules>(() => ({
    name: [
      { required: true, message: t('pages.system.apiKey.namePlaceholder'), trigger: 'blur' },
      { max: 64, message: t('pages.system.apiKey.nameLen'), trigger: 'blur' }
    ]
  }))

  const columnsFactory = (): ColumnOption[] => [
    { type: 'selection', width: 38, fixed: narrow.value ? false : 'left' },
    {
      type: 'index',
      label: t('pages.system.apiKey.colIndex'),
      width: 46,
      fixed: narrow.value ? false : 'left'
    },
    {
      prop: 'name',
      label: t('pages.system.apiKey.colName'),
      minWidth: 84,
      fixed: narrow.value ? false : 'left',
      showOverflowTooltip: true
    },
    {
      prop: 'accessKey',
      label: 'AccessKey',
      minWidth: 88,
      className: 'font-mono-code',
      showOverflowTooltip: true
    },
    {
      prop: 'secretKey',
      label: 'SecretKey',
      minWidth: 108,
      className: 'font-mono-code',
      useSlot: true
    },
    {
      prop: 'scope',
      label: t('pages.system.apiKey.colScope'),
      minWidth: 72,
      className: 'font-mono-code',
      showOverflowTooltip: true,
      useSlot: true
    },
    {
      prop: 'apiPath',
      label: t('pages.system.apiKey.colPath'),
      minWidth: 82,
      className: 'font-mono-code',
      showOverflowTooltip: true,
      useSlot: true
    },
    {
      prop: 'expireTime',
      label: t('pages.system.apiKey.colExpire'),
      width: 148,
      className: 'tabular-nums',
      useSlot: true
    },
    {
      prop: 'status',
      label: t('pages.system.apiKey.colStatus'),
      width: 68,
      align: 'center',
      useSlot: true
    },
    {
      prop: 'operation',
      label: t('pages.system.apiKey.colOperation'),
      width: 188,
      fixed: narrow.value ? false : 'right',
      useSlot: true
    }
  ]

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
    refreshCreate: reload,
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
      const page = await fetchApiKeyPage({ pageNum, pageSize, name })
      return { pageNumber: pageNum, ...page }
    },
    apiParams: { pageNum: 1, pageSize: 10 },
    urlSync: true,
    persistKey: 'sys-api-key',
    shortcuts: true,
    columnsFactory
  })

  const healthCounts = computed(() => keyHealthCounts(tableData.value, clock.value))
  type KeyRow = NonNullable<Awaited<ReturnType<typeof fetchApiKeyPage>>['records']>[number]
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

  const { markClean, confirmDiscard } = useFormDirtyGuard(() => form, {
    enabled: dialogVisible,
    watchRouteLeave: true
  })
  const beforeClose = (done: () => void) => closeEditor(confirmDiscard, done)
  const handleCancel = () =>
    beforeClose(() => {
      dialogVisible.value = false
    })

  const showDialog = (): void => {
    if (!openEditor()) return
    Object.assign(form, { name: '', scope: '', apiPath: '', expireTime: '', remark: '' })
    markClean()
    dialogVisible.value = true
  }

  let presentation = 0
  async function presentCredentials(appKey: string, appSecret: string) {
    const session = ++presentation
    try {
      await showOneTimeCredentials({
        title: t('pages.system.apiKey.resultTitle'),
        tip: t(
          appKey && appSecret ? 'pages.system.apiKey.resultWarning' : 'c5CloudOpen.keys.incomplete'
        ),
        items: [
          { label: 'AccessKey', value: appKey || '—' },
          { label: 'SecretKey', value: appSecret || '—' }
        ]
      })
    } finally {
      if (session === presentation) resultVisible.value = false
      await reload()
    }
  }

  const submit = async (): Promise<void> => {
    const editor = formRef.value
    if (!editor || !dialogVisible.value) return
    const payload = { ...form }
    await run(async (current) => {
      if (!(await editor.validate()) || !current()) return
      const saved = await fetchGenerateApiKey(payload)
      if (!current()) return
      generated.value = { id: saved.id }
      dialogVisible.value = false
      resultVisible.value = true
      const appKey = String(('appKey' in saved ? saved.appKey : undefined) ?? saved.accessKey ?? '')
      const appSecret = String(
        ('appSecret' in saved ? saved.appSecret : undefined) ?? saved.secretKey ?? ''
      )
      // The editor can finish while the separate credential panel owns the result session.
      void presentCredentials(appKey, appSecret).catch((reason) => {
        if (reason !== 'close' && reason !== 'cancel')
          ElMessage.warning(t('c5CloudOpen.keys.incomplete'))
      })
    })
  }

  const toggle = async (row: KeyRow): Promise<void> => {
    // 启用无风险直接执行；停用会立即吊销该密钥的 API 访问，属危险操作须二次确认
    if (row.status !== 1) {
      try {
        await fetchEnableApiKey(row.id)
        refreshData()
      } catch {
        /* http 拦截器已弹错 */
      }
      return
    }
    ElMessageBox.confirm(
      t('pages.system.apiKey.disableConfirm', { name: row.name }),
      t('pages.system.apiKey.disableTitle'),
      {
        confirmButtonText: t('common.confirm'),
        cancelButtonText: t('common.cancel'),
        type: 'warning'
      }
    )
      .then(async () => {
        await fetchDisableApiKey(row.id)
        refreshData()
      })
      .catch(() => {
        /* cancel */
      })
  }

  const remove = async (row: KeyRow): Promise<void> => {
    const expected = String(row.name || row.accessKey || row.id)
    const confirmed = await confirmDangerAction({
      title: t('pages.system.apiKey.deleteTitle'),
      description: t('pages.system.apiKey.deleteConfirm', { name: row.name }),
      expectedText: expected
    })
    if (!confirmed) return
    try {
      await fetchRemoveApiKey(row.id)
      selectedRows.value = []
      await refreshRemove()
    } catch {
      /* http 拦截器已弹错 */
    }
  }

  const removeSelected = async (): Promise<void> => {
    if (!selectedRows.value.length) {
      ElMessage.warning(t('pages.system.apiKey.deleteEmpty'))
      return
    }
    const confirmed = await confirmDangerAction({
      title: t('pages.system.apiKey.deleteTitle'),
      description: t('pages.system.apiKey.deleteBatchConfirm', {
        count: selectedRows.value.length
      }),
      expectedText: 'DELETE'
    })
    if (!confirmed) return
    try {
      await fetchRemoveApiKeys(selectedRows.value.map((row) => row.id as string | number))
      selectedRows.value = []
      await refreshRemove()
    } catch {
      /* http 拦截器已弹错 */
    }
  }

  const closeOverlays = (): void => {
    dialogVisible.value = false
    resultVisible.value = false
    logs.value?.close()
    ElMessageBox.close()
  }

  onDeactivated(closeOverlays)

  onBeforeRouteLeave(() => {
    closeOverlays()
  })

  onBeforeUnmount(closeOverlays)
</script>

<style scoped>
  /* 表格为自由增长内容：.art-table-card 定高 + .el-card__body 裁剪，
     须自备内部滚动，否则矮视口多行时底部行被切断不可达（范式同 monitor/track-user） */
  .art-table-card :deep(.el-card__body) {
    display: flex;
    flex-direction: column;
  }

  .apikey-toolbar {
    display: flex;
    flex-shrink: 0;
    flex-wrap: wrap;
    gap: 8px 12px;
    align-items: center;
    justify-content: space-between;
    margin-bottom: 12px;
  }

  .apikey-filters,
  .apikey-actions {
    display: flex;
    flex-wrap: wrap;
    gap: 8px;
    align-items: center;
  }

  .apikey-toolbar :deep(.el-button + .el-button) {
    margin-left: 0;
  }

  .apikey-search {
    width: 220px;
  }

  .apikey-table-scroll {
    flex: 1;
    min-height: 0;
  }

  .apikey-table :deep(.el-table__header .cell) {
    white-space: nowrap;
  }

  .apikey-table :deep(.el-table__cell .cell) {
    padding: 0 8px;
  }

  .apikey-op-actions {
    display: inline-flex;
    gap: 6px;
    align-items: center;
    white-space: nowrap;
  }

  .apikey-op-actions :deep(.el-button + .el-button) {
    margin-left: 0;
  }

  .apikey-health {
    display: flex;
    flex-wrap: wrap;
    gap: 6px;
    align-items: center;
    font-size: 12px;
    color: var(--el-text-color-regular);
  }

  .expiry-chip {
    max-width: 100%;
    height: auto;
    padding-block: 2px;
    line-height: 1.3;
    white-space: normal;
  }
</style>
