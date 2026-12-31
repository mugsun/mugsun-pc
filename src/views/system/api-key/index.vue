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
          <template #expireTime="{ row }">{{
            row.expireTime ? formatTableTime(row.expireTime) : '—'
          }}</template>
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
        <ElButton data-gate-ignore="shell" :disabled="submitting" @click="handleCancel">{{
          $t('common.cancel')
        }}</ElButton>
        <ElButton data-gate-action="edit" type="primary" :loading="submitting" @click="submit">{{
          $t('pages.system.apiKey.generateSubmitBtn')
        }}</ElButton>
      </template>
    </ElDialog>

    <!-- 生成结果（SK 仅此一次） -->
    <ElDialog
      v-model="resultVisible"
      :title="$t('pages.system.apiKey.resultTitle')"
      width="min(560px, 94vw)"
      align-center
      destroy-on-close
      :close-on-click-modal="false"
    >
      <ElAlert type="warning" :closable="false" :title="$t('pages.system.apiKey.resultWarning')" />
      <ElDescriptions :column="1" border label-width="104px" class="apikey-result">
        <ElDescriptionsItem label="AccessKey">
          <div class="apikey-copy-row">
            <code class="apikey-code">{{ generated.accessKey }}</code>
            <ArtCopyButton
              v-if="generated.accessKey"
              :text="String(generated.accessKey)"
              :label="$t('common.copy')"
              class="apikey-copy-link"
            />
          </div>
        </ElDescriptionsItem>
        <ElDescriptionsItem label="SecretKey">
          <div class="apikey-copy-row">
            <code class="apikey-code">{{ generated.secretKey }}</code>
            <ArtCopyButton
              v-if="generated.secretKey"
              :text="String(generated.secretKey)"
              :label="$t('common.copy')"
              class="apikey-copy-link"
            />
          </div>
        </ElDescriptionsItem>
      </ElDescriptions>
      <template #footer>
        <ElButton data-gate-action="edit" type="primary" @click="resultVisible = false">{{
          $t('pages.system.apiKey.savedBtn')
        }}</ElButton>
      </template>
    </ElDialog>

    <ElDrawer
      v-model="logVisible"
      :title="logTitle"
      size="min(640px, 94vw)"
      append-to-body
      destroy-on-close
    >
      <div class="apikey-log-bar">
        <ElSelect
          v-model="logStatus"
          :placeholder="$t('pages.system.apiKey.resultAll')"
          clearable
          style="width: 140px"
          @change="loadLogs"
        >
          <ElOption :label="$t('pages.system.apiKey.pass')" :value="1" />
          <ElOption :label="$t('pages.system.apiKey.deny')" :value="0" />
        </ElSelect>
        <ElInput
          v-model="logIp"
          :placeholder="$t('pages.system.apiKey.ipPlaceholder')"
          clearable
          style="width: 180px"
          @keyup.enter="loadLogs"
          @clear="loadLogs"
        />
        <ElButton data-gate-action="query" type="primary" @click="loadLogs">{{
          $t('pages.system.apiKey.search')
        }}</ElButton>
        <ElButton data-gate-action="query" @click="resetLogs">{{
          $t('pages.system.apiKey.reset')
        }}</ElButton>
      </div>
      <ElTable :data="logRows" v-loading="logLoading" :empty-text="$t('pages.system.apiKey.empty')">
        <ElTableColumn
          prop="method"
          :label="$t('pages.system.apiKey.method')"
          width="84"
          class-name="font-mono-code"
        />
        <ElTableColumn
          prop="requestUri"
          :label="$t('pages.system.apiKey.path')"
          min-width="180"
          class-name="font-mono-code"
          show-overflow-tooltip
        />
        <ElTableColumn :label="$t('pages.system.apiKey.result')" width="92">
          <template #default="{ row }">
            <ElTag :type="row.status === 1 ? 'success' : 'danger'">
              {{
                row.status === 1 ? $t('pages.system.apiKey.pass') : $t('pages.system.apiKey.deny')
              }}
            </ElTag>
          </template>
        </ElTableColumn>
        <ElTableColumn
          prop="remoteIp"
          label="IP"
          width="140"
          class-name="font-mono-code"
          show-overflow-tooltip
        />
        <ElTableColumn
          :label="$t('pages.system.apiKey.cost')"
          width="88"
          align="right"
          class-name="tabular-nums"
        >
          <template #default="{ row }">{{ row.costMs ?? 0 }} ms</template>
        </ElTableColumn>
        <ElTableColumn
          :label="$t('pages.system.apiKey.colOperation')"
          width="104"
          :fixed="narrow ? false : 'right'"
        >
          <template #default="{ row }">
            <ElButton data-gate-action="query" link type="primary" @click="openLogDetail(row)"
              ><ArtSvgIcon icon="ri:shield-keyhole-line" class="btn-icon" />{{
                $t('pages.system.apiKey.detail')
              }}</ElButton
            >
          </template>
        </ElTableColumn>
      </ElTable>
    </ElDrawer>

    <ArtDetailDrawer
      v-model:visible="logDetailVisible"
      :title="$t('pages.system.apiKey.detailTitle')"
      :subtitle="logDetail?.requestUri || ''"
      :loading="logDetailLoading"
      :has-prev="hasPrevLog"
      :has-next="hasNextLog"
      :position-text="logDetailPositionText"
      :json="logDetail?.params"
      :json-title="$t('pages.system.apiKey.params')"
      @prev="navigateLogDetail(-1)"
      @next="navigateLogDetail(1)"
    >
      <template #meta>
        <ArtHttpMethodTag v-if="logDetail?.method" :method="logDetail.method" />
        <ElTag v-if="logDetail" :type="logDetail.status === 1 ? 'success' : 'danger'" size="small">
          {{
            logDetail.status === 1 ? $t('pages.system.apiKey.pass') : $t('pages.system.apiKey.deny')
          }}
        </ElTag>
        <ElTag v-if="logDetail" type="info" size="small" class="tabular-nums">
          {{ logDetail.costMs ?? 0 }} ms
        </ElTag>
      </template>
      <ElDescriptions v-if="logDetail" :column="1" border label-width="96px" class="apikey-desc">
        <ElDescriptionsItem :label="$t('pages.system.apiKey.path')">
          <code class="apikey-code">{{ logDetail.requestUri || '—' }}</code>
        </ElDescriptionsItem>
        <ElDescriptionsItem :label="$t('pages.system.apiKey.message')">{{
          logDetail.msg || '—'
        }}</ElDescriptionsItem>
        <ElDescriptionsItem label="IP">
          <code class="apikey-code">{{ logDetail.remoteIp || '—' }}</code>
        </ElDescriptionsItem>
        <ElDescriptionsItem :label="$t('pages.system.apiKey.time')">
          <span class="tabular-nums">{{ formatTableTime(logDetail.createTime) }}</span>
        </ElDescriptionsItem>
        <ElDescriptionsItem :label="$t('pages.system.apiKey.userAgent')">
          <pre class="art-code-pre apikey-ua-pre">{{
            logDetail.userAgent || $t('pages.system.apiKey.userAgentEmpty')
          }}</pre>
        </ElDescriptionsItem>
      </ElDescriptions>
    </ArtDetailDrawer>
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
  import { useWindowSize } from '@vueuse/core'
  import { onBeforeRouteLeave } from 'vue-router'
  import type { FormInstance, FormRules } from 'element-plus'
  import ArtHttpMethodTag from '@/components/core/tables/art-http-method-tag/index.vue'
  import ArtButtonMore, {
    type ButtonMoreItem
  } from '@/components/core/forms/art-button-more/index.vue'
  import { hasPerm } from '@/utils/permission'
  import ArtDetailDrawer from '@/components/core/others/art-detail-drawer/index.vue'
  import ArtSensitiveText from '@/components/core/others/art-sensitive-text/index.vue'
  import ArtCopyButton from '@/components/core/others/art-copy-button/index.vue'
  import { confirmDangerAction } from '@/utils/ui/confirmDanger'
  import {
    fetchApiKeyPage,
    fetchGenerateApiKey,
    fetchEnableApiKey,
    fetchDisableApiKey,
    fetchRemoveApiKey,
    fetchRemoveApiKeys,
    fetchApiKeyLogPage,
    fetchApiKeyLogDetail
  } from '@/api/system-manage'
  import { ElMessage, ElMessageBox } from 'element-plus'
  import { useI18n } from 'vue-i18n'
  import { formatTableTime } from '@/utils/date'

  defineOptions({ name: 'ApiKey' })

  const { t } = useI18n()
  const { width: viewportWidth } = useWindowSize()
  const narrow = computed(() => viewportWidth.value <= 768)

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

  const handleMoreAction = (item: ButtonMoreItem, row: any): void => {
    if (item.key === 'logs') openLogs(row)
    else if (item.key === 'remove') void remove(row)
  }
  const keyword = ref('')
  const emptyText = computed(() =>
    filtering.value ? t('pages.system.apiKey.emptySearch') : t('pages.system.apiKey.emptyList')
  )
  const { submitting, dialogVisible, resultVisible, openEditor, closeEditor, run } =
    useCredentialSession()
  const generated = ref<Record<string, any>>({})
  // 只在一次性结果窗口打开期间保留返回值，关闭或离开页面立即清空。
  watch(
    resultVisible,
    (visible) => {
      if (!visible) generated.value = {}
    },
    { flush: 'sync' }
  )
  const formRef = ref<FormInstance>()

  const form = reactive<Record<string, any>>({
    name: '',
    scope: '',
    apiPath: '',
    expireTime: '',
    remark: ''
  })
  const logVisible = ref(false)
  const logLoading = ref(false)
  const logTitle = ref('')
  const logKeyId = ref('')
  const logStatus = ref<number | undefined>()
  const logIp = ref('')
  const logRows = ref<any[]>([])
  const logDetailVisible = ref(false)
  const logDetailLoading = ref(false)
  const logDetailIndex = ref(-1)
  const logDetail = ref<Record<string, any> | null>(null)
  const hasPrevLog = computed(() => logDetailIndex.value > 0)
  const hasNextLog = computed(
    () => logDetailIndex.value >= 0 && logDetailIndex.value < logRows.value.length - 1
  )
  const logDetailPositionText = computed(() =>
    logDetailIndex.value >= 0 && logRows.value.length
      ? `${logDetailIndex.value + 1} / ${logRows.value.length}`
      : ''
  )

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
      minWidth: 96,
      className: 'font-mono-code',
      showOverflowTooltip: true
    },
    {
      prop: 'secretKey',
      label: 'SecretKey',
      minWidth: 116,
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
      minWidth: 88,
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
      width: 160,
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
    refreshCreate,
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
    persistKey: 'sys:api-key',
    shortcuts: true,
    columnsFactory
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

  const submit = async (): Promise<void> => {
    const editor = formRef.value
    if (!editor || !dialogVisible.value) return
    const payload = { ...form }
    await run(async (current) => {
      if (!(await editor.validate()) || !current()) return
      const saved = await fetchGenerateApiKey(payload)
      if (!current()) return
      generated.value = saved || {}
      dialogVisible.value = false
      resultVisible.value = true
      void refreshCreate()
    })
  }

  const toggle = async (row: any): Promise<void> => {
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

  const remove = async (row: any): Promise<void> => {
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

  const openLogs = (row: any): void => {
    logKeyId.value = String(row.id)
    logTitle.value = t('pages.system.apiKey.callLogTitle', { name: row.name || row.accessKey })
    logStatus.value = undefined
    logIp.value = ''
    logRows.value = []
    logVisible.value = true
    loadLogs()
  }

  const loadLogs = async (): Promise<void> => {
    if (!logKeyId.value) return
    logLoading.value = true
    try {
      const resp = await fetchApiKeyLogPage({
        apiKeyId: logKeyId.value,
        pageNum: 1,
        pageSize: 20,
        status: logStatus.value,
        ip: logIp.value || undefined
      })
      logRows.value = resp?.records ?? []
    } catch {
      /* http 拦截器已弹错 */
    } finally {
      logLoading.value = false
    }
  }

  const resetLogs = (): void => {
    logStatus.value = undefined
    logIp.value = ''
    loadLogs()
  }

  const loadLogDetailAt = async (index: number): Promise<void> => {
    const row = logRows.value[index]
    if (!row) return
    logDetailIndex.value = index
    logDetailVisible.value = true
    logDetailLoading.value = true
    try {
      logDetail.value = await fetchApiKeyLogDetail(row.id)
    } catch {
      /* http 拦截器已弹错 */
    } finally {
      logDetailLoading.value = false
    }
  }

  const openLogDetail = async (row: any): Promise<void> => {
    const idx = logRows.value.findIndex((item) => item.id === row.id)
    await loadLogDetailAt(idx >= 0 ? idx : 0)
  }

  const navigateLogDetail = async (delta: -1 | 1): Promise<void> => {
    const nextIdx = logDetailIndex.value + delta
    if (nextIdx < 0 || nextIdx >= logRows.value.length) return
    await loadLogDetailAt(nextIdx)
  }

  const closeOverlays = (): void => {
    dialogVisible.value = false
    resultVisible.value = false
    logVisible.value = false
    logDetailVisible.value = false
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

  .apikey-result {
    margin-top: 14px;
  }

  .apikey-result :deep(.el-descriptions__content) {
    word-break: break-all;
  }

  .apikey-copy-row {
    display: flex;
    gap: 8px;
    align-items: center;
    justify-content: space-between;
  }

  .apikey-code {
    font-family: var(--art-font-mono);
    font-size: 12px;
    word-break: break-all;
  }

  .apikey-copy-link {
    flex-shrink: 0;
    color: var(--art-primary-text, var(--el-color-primary));
  }

  .apikey-desc :deep(.el-descriptions__label) {
    white-space: nowrap;
  }

  .apikey-desc :deep(.el-descriptions__content) {
    overflow-wrap: break-word;
  }

  .apikey-code-block {
    position: relative;
    width: 100%;
  }

  .apikey-code-pre {
    max-height: 220px;
  }

  .apikey-code-pre.has-copy {
    padding-right: 72px;
  }

  .apikey-ua-pre {
    max-height: 120px;
  }

  .apikey-code-copy-btn {
    position: absolute;
    top: 8px;
    right: 8px;
    padding: 3px 8px;
    color: var(--art-primary-text, var(--el-color-primary));
    background: var(--el-bg-color-overlay, var(--default-box-color));
    border: 1px solid var(--default-border);
    border-radius: 5px;
  }

  .apikey-log-bar {
    display: flex;
    flex-wrap: wrap;
    gap: 8px;
    margin-bottom: 12px;
  }

  .apikey-log-bar :deep(.el-button + .el-button) {
    margin-left: 0;
  }
</style>
