<!-- 动态限流规则与触发日志管理（对接后端 /system/rate-limit） -->
<template>
  <div class="rate-limit-page art-full-height">
    <ElCard class="art-table-card">
      <ElTabs v-model="activeTab" class="rl-tabs" @tab-change="handleTabChange">
        <ElTabPane :label="$t('pages.system.rateLimit.tabRules')" name="rules">
          <ArtTableHeader
            v-model:columns="columnChecks"
            :loading="!mounted || loading"
            layout="refresh,size,fullscreen,columns,settings"
            @refresh="refreshData"
          >
            <template #left>
              <div class="rl-toolbar">
                <div class="rl-filters">
                  <ElInput
                    type="search"
                    v-model="ruleSearch.name"
                    :disabled="activeTab !== 'rules'"
                    clearable
                    class="rl-input"
                    :placeholder="$t('pages.system.rateLimit.searchName')"
                    @keyup.enter="search"
                    @clear="search"
                  />
                  <ElInput
                    v-model="ruleSearch.pathPattern"
                    clearable
                    class="rl-input"
                    :placeholder="$t('pages.system.rateLimit.searchPath')"
                    @keyup.enter="search"
                    @clear="search"
                  />
                  <ElSelect
                    v-model="ruleSearch.status"
                    clearable
                    class="rl-select"
                    :placeholder="$t('pages.system.rateLimit.colStatus')"
                    @change="search"
                  >
                    <ElOption :value="1" :label="$t('pages.system.rateLimit.enabled')" />
                    <ElOption :value="0" :label="$t('pages.system.rateLimit.disabled')" />
                  </ElSelect>
                  <ElButton data-gate-action="query" type="primary" plain @click="search"
                    ><ArtSvgIcon icon="ri:search-line" class="btn-icon" />{{
                      $t('common.search')
                    }}</ElButton
                  >
                  <ElButton data-gate-action="query" @click="resetSearch">{{
                    $t('common.reset')
                  }}</ElButton>
                </div>
                <div class="rl-actions">
                  <ElButton
                    data-gate-action="create"
                    v-perm="'sys:rate-limit:save'"
                    type="primary"
                    :disabled="activeTab !== 'rules'"
                    @click="openEdit()"
                    ><ArtSvgIcon icon="ri:add-line" class="btn-icon" />{{
                      $t('pages.system.rateLimit.addBtn')
                    }}</ElButton
                  >
                </div>
              </div>
            </template>
          </ArtTableHeader>

          <div class="rl-table-scroll">
            <ArtTable
              :data="ruleRows as CrudRow[]"
              :loading="!mounted || loading"
              :columns="columns"
              :show-table-header="false"
              :pagination="paginationMobile"
              :pagination-options="
                paginationMobile.small ? { layout: 'prev, pager, next', pagerCount: 5 } : {}
              "
              :empty-text="$t('pages.system.rateLimit.emptyRules')"
              :has-active-filters="filtering"
              @reset-filters="resetSearch"
              :error-message="error?.message"
              @retry="refreshData"
              @pagination:size-change="handleSizeChange"
              @pagination:current-change="handleCurrentChange"
            >
              <template #httpMethod="{ row }">
                <ElTag size="small" effect="plain" class="nowrap-tag">{{ row.httpMethod }}</ElTag>
              </template>
              <template #limitType="{ row }">
                <ElTag size="small" type="info" class="nowrap-tag">{{
                  dimensionLabel(row.limitType)
                }}</ElTag>
              </template>
              <template #quota="{ row }">
                {{
                  $t('pages.system.rateLimit.quotaText', {
                    count: row.limitCount,
                    seconds: row.windowSeconds
                  })
                }}
              </template>
              <template #status="{ row }">
                <ElTag :type="row.status === 1 ? 'success' : 'info'" class="nowrap-tag">
                  {{
                    row.status === 1
                      ? $t('pages.system.rateLimit.enabled')
                      : $t('pages.system.rateLimit.disabled')
                  }}
                </ElTag>
              </template>
              <template #operation="{ row }">
                <div class="rl-row-ops">
                  <ElButton
                    data-gate-action="edit"
                    v-perm="'sys:rate-limit:save'"
                    link
                    type="primary"
                    @click="openEdit(row)"
                    ><ArtSvgIcon icon="ri:edit-line" class="btn-icon" />{{
                      $t('common.edit')
                    }}</ElButton
                  >
                  <ArtButtonMore
                    :list="getRuleMoreItems(row)"
                    @click="(item) => handleRuleMore(item, row)"
                  />
                </div>
              </template>
            </ArtTable>
          </div>
        </ElTabPane>

        <ElTabPane :label="$t('pages.system.rateLimit.tabLogs')" name="logs">
          <div class="rl-toolbar">
            <div class="rl-filters">
              <ElInput
                type="search"
                v-model="logSearch.ruleCode"
                clearable
                class="rl-input"
                :placeholder="$t('pages.system.rateLimit.colCode')"
                @keyup.enter="loadLogs(1)"
                @clear="loadLogs(1)"
              />
              <ElInput
                v-model="logSearch.requestPath"
                clearable
                class="rl-input"
                :placeholder="$t('pages.system.rateLimit.colRequestPath')"
                @keyup.enter="loadLogs(1)"
                @clear="loadLogs(1)"
              />
              <ElInput
                v-model="logSearch.clientIp"
                clearable
                class="rl-input"
                :placeholder="$t('pages.system.rateLimit.colClientIp')"
                @keyup.enter="loadLogs(1)"
                @clear="loadLogs(1)"
              />
              <ElButton data-gate-action="query" type="primary" plain @click="loadLogs(1)"
                ><ArtSvgIcon icon="ri:search-line" class="btn-icon" />{{
                  $t('common.search')
                }}</ElButton
              >
              <ElButton data-gate-action="query" @click="resetLogSearch">{{
                $t('common.reset')
              }}</ElButton>
            </div>
            <div class="rl-actions">
              <ElButton
                data-gate-action="delete"
                v-perm="'sys:rate-limit:remove'"
                type="danger"
                plain
                @click="clearLogs"
                ><ArtSvgIcon icon="ri:delete-bin-line" class="btn-icon" />{{
                  $t('pages.system.rateLimit.clearLogsBtn')
                }}</ElButton
              >
            </div>
          </div>

          <div class="rl-table-scroll">
            <ElTable v-loading="logLoading" :data="logRows" height="100%">
              <ElTableColumn
                type="index"
                width="56"
                :fixed="narrow ? false : 'left'"
                :label="$t('pages.system.rateLimit.colIndex')"
              />
              <ElTableColumn
                prop="ruleName"
                :label="$t('pages.system.rateLimit.colName')"
                min-width="112"
                :fixed="narrow ? false : 'left'"
                show-overflow-tooltip
              />
              <ElTableColumn
                prop="ruleCode"
                :label="$t('pages.system.rateLimit.colCode')"
                min-width="112"
                class-name="font-mono-code"
                show-overflow-tooltip
              />
              <ElTableColumn
                prop="requestPath"
                :label="$t('pages.system.rateLimit.colRequestPath')"
                min-width="148"
                class-name="font-mono-code"
                show-overflow-tooltip
              />
              <ElTableColumn
                prop="httpMethod"
                :label="$t('pages.system.rateLimit.colMethod')"
                width="72"
                class-name="font-mono-code"
              />
              <ElTableColumn
                prop="limitKey"
                :label="$t('pages.system.rateLimit.colLimitKey')"
                min-width="112"
                class-name="font-mono-code"
                show-overflow-tooltip
              />
              <ElTableColumn
                prop="clientIp"
                :label="$t('pages.system.rateLimit.colClientIp')"
                width="116"
                class-name="font-mono-code"
                show-overflow-tooltip
              />
              <ElTableColumn
                prop="createTime"
                :label="$t('pages.system.rateLimit.colTime')"
                width="152"
                class-name="tabular-nums"
              >
                <template #default="{ row }">{{ formatTime(row.createTime) }}</template>
              </ElTableColumn>
              <template #empty>
                <span>{{ $t('pages.system.rateLimit.emptyLogs') }}</span>
              </template>
            </ElTable>
          </div>

          <div class="rl-pagination">
            <ElPagination
              v-model:current-page="logPage.pageNum"
              v-model:page-size="logPage.pageSize"
              :total="logPage.total"
              :page-sizes="[10, 20, 50]"
              :layout="narrow ? 'total, prev, pager, next' : 'total, sizes, prev, pager, next'"
              @current-change="loadLogs"
              @size-change="() => loadLogs(1)"
            />
          </div>
        </ElTabPane>
      </ElTabs>
    </ElCard>

    <ElDialog
      v-model="dialogVisible"
      :before-close="beforeClose"
      :title="
        form.id ? $t('pages.system.rateLimit.editTitle') : $t('pages.system.rateLimit.addBtn')
      "
      width="min(540px, 94vw)"
      align-center
      destroy-on-close
      :close-on-click-modal="false"
    >
      <p class="rl-hint">{{ $t('pages.system.rateLimit.dialogHint') }}</p>
      <ElForm ref="formRef" :model="form" :rules="formRules" label-width="auto">
        <ElFormItem
          :label="$t('pages.system.rateLimit.colName')"
          prop="ruleName"
          :error="submitted ? requiredErrors.ruleName : undefined"
        >
          <ElInput
            v-model="form.ruleName"
            maxlength="64"
            :placeholder="$t('pages.system.rateLimit.namePlaceholder')"
          />
        </ElFormItem>
        <ElFormItem
          :label="$t('pages.system.rateLimit.colCode')"
          prop="ruleCode"
          :error="submitted ? requiredErrors.ruleCode : undefined"
        >
          <ElInput
            v-model="form.ruleCode"
            maxlength="64"
            :placeholder="$t('pages.system.rateLimit.codePlaceholder')"
          />
        </ElFormItem>
        <ElFormItem
          :label="$t('pages.system.rateLimit.colPath')"
          prop="pathPattern"
          :error="submitted ? requiredErrors.pathPattern : undefined"
        >
          <ElInput
            v-model="form.pathPattern"
            maxlength="128"
            :placeholder="$t('pages.system.rateLimit.pathPlaceholder')"
          />
        </ElFormItem>
        <ElRow :gutter="12">
          <ElCol :xs="24" :sm="12">
            <ElFormItem :label="$t('pages.system.rateLimit.colMethod')" prop="httpMethod">
              <ElSelect v-model="form.httpMethod" style="width: 100%">
                <ElOption value="ALL" label="ALL" />
                <ElOption value="GET" label="GET" />
                <ElOption value="POST" label="POST" />
                <ElOption value="PUT" label="PUT" />
                <ElOption value="DELETE" label="DELETE" />
                <ElOption value="PATCH" label="PATCH" />
              </ElSelect>
            </ElFormItem>
          </ElCol>
          <ElCol :xs="24" :sm="12">
            <ElFormItem :label="$t('pages.system.rateLimit.colDimension')" prop="limitType">
              <ElSelect v-model="form.limitType" style="width: 100%">
                <ElOption value="IP" :label="$t('pages.system.rateLimit.typeIp')" />
                <ElOption value="USER" :label="$t('pages.system.rateLimit.typeUser')" />
                <ElOption value="TENANT" :label="$t('pages.system.rateLimit.typeTenant')" />
                <ElOption value="GLOBAL" :label="$t('pages.system.rateLimit.typeGlobal')" />
              </ElSelect>
            </ElFormItem>
          </ElCol>
        </ElRow>
        <ElRow :gutter="12">
          <ElCol :xs="24" :sm="12">
            <ElFormItem
              :label="$t('pages.system.rateLimit.limitCount')"
              prop="limitCount"
              :error="submitted ? requiredErrors.limitCount : undefined"
            >
              <ElInputNumber
                v-model="form.limitCount"
                :min="1"
                :max="1000000"
                style="width: 100%"
              />
            </ElFormItem>
          </ElCol>
          <ElCol :xs="24" :sm="12">
            <ElFormItem
              :label="$t('pages.system.rateLimit.windowSeconds')"
              prop="windowSeconds"
              :error="submitted ? requiredErrors.windowSeconds : undefined"
            >
              <ElInputNumber
                v-model="form.windowSeconds"
                :min="1"
                :max="86400"
                style="width: 100%"
              />
            </ElFormItem>
          </ElCol>
        </ElRow>
        <ElFormItem :label="$t('pages.system.rateLimit.colStatus')">
          <ElSwitch v-model="form.status" :active-value="1" :inactive-value="0" />
        </ElFormItem>
        <ElFormItem :label="$t('pages.system.rateLimit.remarkLabel')">
          <ElInput
            v-model="form.remark"
            type="textarea"
            :rows="2"
            maxlength="255"
            :placeholder="$t('pages.system.rateLimit.remarkPlaceholder')"
          />
        </ElFormItem>
      </ElForm>
      <template #footer>
        <ElButton data-gate-ignore="shell" :disabled="saving" @click="handleCancel">{{
          $t('common.cancel')
        }}</ElButton>
        <ElButton data-gate-action="edit" type="primary" :loading="saving" @click="saveRule">{{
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
  import type { FormInstance, FormRules } from 'element-plus'
  import { ElMessageBox } from 'element-plus'
  import { computed, nextTick, onDeactivated, onMounted, reactive, ref, watch } from 'vue'
  import { useWindowSize } from '@vueuse/core'
  import { useI18n } from 'vue-i18n'
  import { hasPerm } from '@/utils/permission'
  import ArtButtonMore, {
    type ButtonMoreItem
  } from '@/components/core/forms/art-button-more/index.vue'
  import {
    fetchClearRateLimitLogs,
    fetchDisableRateLimit,
    fetchEnableRateLimit,
    fetchRateLimitLogPage,
    fetchRateLimitPage,
    fetchRemoveRateLimit,
    fetchSaveRateLimit
  } from '@/api/rate-limit'

  defineOptions({ name: 'RateLimit' })

  const { t } = useI18n()
  const { width: viewportWidth } = useWindowSize()
  const narrow = computed(() => viewportWidth.value <= 768)

  const activeTab = ref<'rules' | 'logs'>('rules')
  const logLoading = ref(false)
  const saving = ref(false)
  const dialogVisible = ref(false)
  const submitted = ref(false)
  const formRef = ref<FormInstance>()

  const ruleSearch = reactive<{ name: string; pathPattern: string; status: number | undefined }>({
    name: '',
    pathPattern: '',
    status: undefined
  })

  const logRows = ref<any[]>([])
  const logPage = reactive({ pageNum: 1, pageSize: 20, total: 0 })
  const logSearch = reactive({ ruleCode: '', requestPath: '', clientIp: '' })

  const form = reactive({
    id: undefined as number | string | undefined,
    ruleName: '',
    ruleCode: '',
    pathPattern: '',
    httpMethod: 'ALL',
    limitType: 'IP',
    limitCount: 60,
    windowSeconds: 60,
    status: 1,
    remark: ''
  })

  const formRules = computed<FormRules>(() => ({
    ruleName: [
      {
        required: true,
        whitespace: true,
        message: t('pages.system.rateLimit.nameRequired'),
        trigger: 'blur'
      }
    ],
    ruleCode: [
      {
        required: true,
        whitespace: true,
        message: t('pages.system.rateLimit.codeRequired'),
        trigger: 'blur'
      }
    ],
    pathPattern: [
      {
        required: true,
        whitespace: true,
        message: t('pages.system.rateLimit.pathRequired'),
        trigger: 'blur'
      }
    ],
    limitCount: [
      { required: true, message: t('pages.system.rateLimit.quotaRequired'), trigger: 'change' }
    ],
    windowSeconds: [
      { required: true, message: t('pages.system.rateLimit.windowRequired'), trigger: 'change' }
    ]
  }))

  const dimensionLabel = (type: string): string => {
    switch (type) {
      case 'GLOBAL':
        return t('pages.system.rateLimit.typeGlobal')
      case 'USER':
        return t('pages.system.rateLimit.typeUser')
      case 'TENANT':
        return t('pages.system.rateLimit.typeTenant')
      default:
        return t('pages.system.rateLimit.typeIp')
    }
  }

  const formatTime = (val?: string): string => {
    if (!val) return '-'
    return val.replace('T', ' ').replace(/\.\d+$/, '')
  }

  const binaryFilter = (value: unknown) => {
    if (value === '0' || value === 0) return 0
    if (value === '1' || value === 1) return 1
    return undefined
  }

  const {
    data: ruleRows,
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
      name,
      pathPattern,
      status
    }: {
      pageNum: number
      pageSize: number
      name?: string
      pathPattern?: string
      status?: number | string
    }) => {
      const page = await fetchRateLimitPage({
        pageNum,
        pageSize,
        name,
        pathPattern,
        status: binaryFilter(status)
      })
      return { pageNumber: pageNum, ...page }
    },
    apiParams: { pageNum: 1, pageSize: 20 },
    urlSync: true,
    persistKey: 'sys:rate-limit',
    shortcuts: true,
    columnsFactory: () => [
      {
        type: 'index',
        width: 56,
        fixed: narrow.value ? false : 'left',
        label: t('pages.system.rateLimit.colIndex')
      },
      {
        prop: 'ruleName',
        label: t('pages.system.rateLimit.colName'),
        minWidth: 120,
        fixed: narrow.value ? false : 'left',
        showOverflowTooltip: true
      },
      {
        prop: 'ruleCode',
        label: t('pages.system.rateLimit.colCode'),
        minWidth: 116,
        className: 'font-mono-code',
        showOverflowTooltip: true
      },
      {
        prop: 'pathPattern',
        label: t('pages.system.rateLimit.colPath'),
        minWidth: 150,
        className: 'font-mono-code',
        showOverflowTooltip: true
      },
      {
        prop: 'httpMethod',
        label: t('pages.system.rateLimit.colMethod'),
        width: 76,
        useSlot: true
      },
      {
        prop: 'limitType',
        label: t('pages.system.rateLimit.colDimension'),
        width: 88,
        useSlot: true
      },
      {
        prop: 'quota',
        label: t('pages.system.rateLimit.colQuota'),
        width: 112,
        className: 'tabular-nums',
        useSlot: true
      },
      { prop: 'status', label: t('pages.system.rateLimit.colStatus'), width: 76, useSlot: true },
      {
        prop: 'operation',
        label: t('pages.system.rateLimit.colOperation'),
        width: 120,
        fixed: narrow.value ? false : 'right',
        useSlot: true
      }
    ]
  })

  // useCrud 在挂载时启动请求，首次渲染也应展示骨架屏。
  const mounted = ref(false)
  onMounted(() => {
    mounted.value = true
  })

  const filtering = computed(
    () =>
      !!searchParams.name ||
      !!searchParams.pathPattern ||
      binaryFilter(searchParams.status) !== undefined
  )
  watch(
    () => [searchParams.name, searchParams.pathPattern, searchParams.status] as const,
    ([queryName, queryPathPattern, queryStatus]) => {
      ruleSearch.name = queryName ?? ''
      ruleSearch.pathPattern = queryPathPattern ?? ''
      ruleSearch.status = binaryFilter(queryStatus)
    },
    { immediate: true }
  )
  function search() {
    replaceSearchParams({
      name: ruleSearch.name.trim() || undefined,
      pathPattern: ruleSearch.pathPattern.trim() || undefined,
      status: ruleSearch.status
    })
    return fetchData()
  }
  function resetSearch() {
    ruleSearch.name = ''
    ruleSearch.pathPattern = ''
    ruleSearch.status = undefined
    return resetSearchParams()
  }

  const loadLogs = async (pageNum?: number): Promise<void> => {
    if (typeof pageNum === 'number') logPage.pageNum = pageNum
    logLoading.value = true
    try {
      const resp = await fetchRateLimitLogPage({
        pageNum: logPage.pageNum,
        pageSize: logPage.pageSize,
        ruleCode: logSearch.ruleCode || undefined,
        requestPath: logSearch.requestPath || undefined,
        clientIp: logSearch.clientIp || undefined
      })
      logRows.value = resp?.records ?? []
      logPage.total = Number(resp?.totalRow ?? resp?.total ?? 0)
    } catch {
      /* http 拦截器已弹错 */
    } finally {
      logLoading.value = false
    }
  }

  const handleTabChange = (tab: string | number): void => {
    if (tab === 'logs') {
      loadLogs(1)
    } else {
      refreshData()
    }
  }

  const resetLogSearch = (): void => {
    logSearch.ruleCode = ''
    logSearch.requestPath = ''
    logSearch.clientIp = ''
    loadLogs(1)
  }

  const requiredErrors = computed(() => ({
    ruleName: !form.ruleName?.trim() ? t('pages.system.rateLimit.nameRequired') : '',
    ruleCode: !form.ruleCode?.trim() ? t('pages.system.rateLimit.codeRequired') : '',
    pathPattern: !form.pathPattern?.trim() ? t('pages.system.rateLimit.pathRequired') : '',
    limitCount: !form.limitCount ? t('pages.system.rateLimit.quotaRequired') : '',
    windowSeconds: !form.windowSeconds ? t('pages.system.rateLimit.windowRequired') : ''
  }))

  const { markClean, beforeClose } = useFormDirtyGuard(() => form, {
    enabled: dialogVisible,
    watchRouteLeave: true
  })
  const handleCancel = () =>
    beforeClose(() => {
      dialogVisible.value = false
    })

  const openEdit = (row?: any): void => {
    form.id = row?.id
    form.ruleName = row?.ruleName ?? ''
    form.ruleCode = row?.ruleCode ?? ''
    form.pathPattern = row?.pathPattern ?? ''
    form.httpMethod = row?.httpMethod ?? 'ALL'
    form.limitType = row?.limitType ?? 'IP'
    form.limitCount = row?.limitCount ?? 60
    form.windowSeconds = row?.windowSeconds ?? 60
    form.status = row?.status ?? 1
    form.remark = row?.remark ?? ''
    submitted.value = false
    markClean()
    dialogVisible.value = true
    nextTick(() => formRef.value?.clearValidate())
  }

  const saveRule = async (): Promise<void> => {
    if (saving.value) return
    submitted.value = true
    if (Object.values(requiredErrors.value).some(Boolean)) return
    const valid = await formRef.value?.validate().catch(() => false)
    if (!valid) return
    saving.value = true
    try {
      await fetchSaveRateLimit({
        id: form.id,
        ruleName: form.ruleName.trim(),
        ruleCode: form.ruleCode.trim(),
        pathPattern: form.pathPattern.trim(),
        httpMethod: form.httpMethod,
        limitType: form.limitType,
        limitCount: form.limitCount,
        windowSeconds: form.windowSeconds,
        status: form.status,
        remark: form.remark.trim()
      })
      dialogVisible.value = false
      await (!form.id ? refreshCreate() : refreshUpdate())
    } catch {
      /* http 拦截器已弹错 */
    } finally {
      saving.value = false
    }
  }

  const toggleStatus = async (row: any, nextStatus: number): Promise<void> => {
    try {
      if (nextStatus === 1) {
        await fetchEnableRateLimit(row.id)
      } else {
        await fetchDisableRateLimit(row.id)
      }
      await refreshData()
    } catch {
      /* http 拦截器已弹错 */
    }
  }

  const removeRule = (row: any): void => {
    ElMessageBox.confirm(
      t('pages.system.rateLimit.deleteConfirm', { name: row.ruleName }),
      t('pages.system.rateLimit.deleteTitle'),
      {
        confirmButtonText: t('common.confirm'),
        cancelButtonText: t('common.cancel'),
        type: 'warning'
      }
    )
      .then(async () => {
        await fetchRemoveRateLimit([row.id])
        await refreshRemove()
      })
      .catch(() => {})
  }

  const getRuleMoreItems = (row: any): ButtonMoreItem[] => {
    const items: ButtonMoreItem[] = []
    if (hasPerm('sys:rate-limit:edit')) {
      items.push({
        key: 'toggle',
        label:
          row.status === 1
            ? t('pages.system.rateLimit.disableBtn')
            : t('pages.system.rateLimit.enableBtn'),
        icon: row.status === 1 ? 'ri:close-circle-line' : 'ri:check-line'
      })
    }
    if (hasPerm('sys:rate-limit:remove')) {
      items.push({
        key: 'remove',
        label: t('common.delete'),
        icon: 'ri:delete-bin-line',
        color: 'var(--el-color-danger)'
      })
    }
    return items
  }

  const handleRuleMore = (item: ButtonMoreItem, row: any): void => {
    if (item.key === 'toggle') void toggleStatus(row, row.status === 1 ? 0 : 1)
    else if (item.key === 'remove') removeRule(row)
  }

  const clearLogs = (): void => {
    ElMessageBox.confirm(
      t('pages.system.rateLimit.clearConfirm'),
      t('pages.system.rateLimit.clearLogsBtn'),
      {
        confirmButtonText: t('common.confirm'),
        cancelButtonText: t('common.cancel'),
        type: 'warning'
      }
    )
      .then(async () => {
        await fetchClearRateLimitLogs()
        await loadLogs(1)
      })
      .catch(() => {})
  }

  onDeactivated(() => {
    dialogVisible.value = false
  })
</script>

<style scoped>
  .art-table-card :deep(.el-card__body) {
    display: flex;
    flex-direction: column;
    overflow: hidden;
  }

  .rl-tabs {
    display: flex;
    flex: 1;
    flex-direction: column;
    min-height: 0;
  }

  .rl-tabs :deep(.el-tabs__content) {
    display: flex;
    flex: 1;
    flex-direction: column;
    min-height: 0;
    overflow: visible;
  }

  .rl-tabs :deep(.el-tab-pane) {
    display: flex;
    flex: 1;
    flex-direction: column;
    min-height: 0;
  }

  .rl-toolbar {
    display: flex;
    flex-shrink: 0;
    flex-wrap: wrap;
    gap: 10px;
    align-items: center;
    justify-content: space-between;
    margin-bottom: 12px;
  }

  .rl-filters {
    display: flex;
    flex-wrap: wrap;
    gap: 8px;
    align-items: center;
  }

  .rl-filters :deep(.el-button + .el-button) {
    margin-left: 0;
  }

  .rl-actions {
    display: flex;
    gap: 8px;
  }

  .rl-input {
    width: 180px;
  }

  .rl-select {
    width: 124px;
  }

  .rl-table-scroll {
    flex: 1;
    min-height: 0;
    overflow: hidden auto;
  }

  .rl-pagination {
    display: flex;
    flex-shrink: 0;
    justify-content: flex-end;
    margin-top: 12px;
  }

  .rl-hint {
    margin: 0 0 12px;
    font-size: 13px;
    line-height: 1.5;
    color: var(--el-text-color-secondary);
  }

  .nowrap-tag {
    white-space: nowrap;
  }

  .rl-row-ops {
    display: inline-flex;
    flex-wrap: nowrap;
    gap: 10px;
    align-items: center;
    white-space: nowrap;
  }

  .rl-row-ops :deep(.el-button + .el-button) {
    margin-left: 0;
  }

  @media (width <= 640px) {
    .rl-toolbar,
    .rl-filters {
      box-sizing: border-box;
      width: 100%;
      min-width: 0;
    }

    .rl-toolbar {
      padding-inline: 2px;
    }

    .rl-input,
    .rl-select {
      box-sizing: border-box;
      width: 100%;
      min-width: 0;
      max-width: 100%;
    }
  }
</style>
