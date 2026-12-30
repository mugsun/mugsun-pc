<!-- 错误日志：全局未捕获异常流水，栈顶四元组定位 + 认领处理闭环（已处理/已忽略） -->
<template>
  <div class="error-log-page art-full-height">
    <ElCard class="art-table-card">
      <ArtTableHeader v-model:columns="columnChecks" :loading="loading" @refresh="refreshData">
        <template #left>
          <ElRadioGroup v-model="statusFilter" @change="onStatusFilterChange">
            <ElRadioButton value="">{{ $t('pages.system.errorLog.filterAll') }}</ElRadioButton>
            <ElRadioButton :value="0">{{
              $t('pages.system.errorLog.statusPending')
            }}</ElRadioButton>
            <ElRadioButton :value="1">{{
              $t('pages.system.errorLog.statusHandled')
            }}</ElRadioButton>
            <ElRadioButton :value="2">{{
              $t('pages.system.errorLog.statusIgnored')
            }}</ElRadioButton>
          </ElRadioGroup>
        </template>
      </ArtTableHeader>

      <ArtTable
        :loading="loading"
        :data="data as any[]"
        :columns="columns"
        :pagination="pagination"
        @pagination:size-change="handleSizeChange"
        @pagination:current-change="handleCurrentChange"
      >
      </ArtTable>

      <ElDialog
        v-model="detailVisible"
        :title="$t('pages.system.errorLog.detailTitle')"
        width="min(720px, 94vw)"
        align-center
        destroy-on-close
        @closed="current = {}"
        :close-on-click-modal="false"
      >
        <ElDescriptions :column="1" border label-width="96px" class="el-log-desc">
          <ElDescriptionsItem :label="$t('pages.system.errorLog.traceId')">
            <code class="error-log-code">{{ current.traceId || '—' }}</code>
          </ElDescriptionsItem>
          <ElDescriptionsItem :label="$t('pages.system.errorLog.exceptionClass')">
            <code class="error-log-code">{{ current.exceptionClass || '—' }}</code>
          </ElDescriptionsItem>
          <ElDescriptionsItem :label="$t('pages.system.errorLog.message')">
            {{ current.message || '—' }}
          </ElDescriptionsItem>
          <ElDescriptionsItem :label="$t('pages.system.errorLog.request')">
            <div class="error-log-req-line">
              <ArtHttpMethodTag v-if="current.requestMethod" :method="current.requestMethod" />
              <code class="error-log-code">{{ current.requestUri || '—' }}</code>
            </div>
          </ElDescriptionsItem>
          <ElDescriptionsItem :label="$t('pages.system.errorLog.operator')">
            {{ current.operatorName || current.operator || '—' }}
          </ElDescriptionsItem>
          <ElDescriptionsItem :label="$t('pages.system.errorLog.colStatus')">
            <ArtDictTag :code="DICT_CODE.ERROR_LOG_STATUS" :value="current.status" />
          </ElDescriptionsItem>
          <ElDescriptionsItem :label="$t('pages.system.errorLog.colTime')">
            <span class="tabular-nums">{{ formatTableTime(current.createTime) }}</span>
          </ElDescriptionsItem>
          <ElDescriptionsItem :label="$t('pages.system.errorLog.location')">
            <code class="error-log-code">{{ formatLocation(current) }}</code>
          </ElDescriptionsItem>
          <ElDescriptionsItem :label="$t('pages.system.errorLog.stacktrace')">
            <div class="error-log-code-block">
              <pre
                class="art-code-pre art-code-pre--error error-log-stack"
                :class="{ 'has-copy': !!current.stacktrace }"
                >{{ current.stacktrace || '—' }}</pre>
              <ElButton
                v-if="current.stacktrace"
                data-gate-action="query"
                link
                type="primary"
                size="small"
                class="error-log-copy-btn"
                @click="copyStacktrace(current.stacktrace)"
                ><ArtSvgIcon icon="ri:file-copy-line" class="btn-icon" />{{
                  $t('common.copy')
                }}</ElButton
              >
            </div>
          </ElDescriptionsItem>
          <ElDescriptionsItem
            v-if="current.handleUser"
            :label="$t('pages.system.errorLog.handleInfo')"
          >
            {{
              $t('pages.system.errorLog.handleDetail', {
                user: current.handleUserName || current.handleUser,
                time: formatTableTime(current.handleTime),
                note: current.handleNote || '-'
              })
            }}
          </ElDescriptionsItem>
        </ElDescriptions>
      </ElDialog>

      <ElDialog
        v-model="handleVisible"
        :title="$t('pages.system.errorLog.handleTitle')"
        width="min(480px, 94vw)"
        align-center
        destroy-on-close
        :close-on-click-modal="false"
      >
        <ElForm label-width="auto">
          <ElFormItem :label="$t('pages.system.errorLog.handleStatus')">
            <ElRadioGroup v-model="handleForm.status">
              <ElRadio :value="1">{{ $t('pages.system.errorLog.statusHandled') }}</ElRadio>
              <ElRadio :value="2">{{ $t('pages.system.errorLog.statusIgnored') }}</ElRadio>
            </ElRadioGroup>
          </ElFormItem>
          <ElFormItem :label="$t('pages.system.errorLog.handleNote')">
            <ElInput
              v-model="handleForm.note"
              type="textarea"
              :rows="3"
              maxlength="500"
              show-word-limit
              :placeholder="$t('pages.system.errorLog.handleNotePlaceholder')"
            />
          </ElFormItem>
        </ElForm>
        <template #footer>
          <ElButton data-gate-ignore="shell" @click="handleVisible = false">{{
            $t('common.cancel')
          }}</ElButton>
          <ElButton
            data-gate-action="edit"
            type="primary"
            :loading="handleLoading"
            @click="submitHandle"
            >{{ $t('common.confirm') }}</ElButton
          >
        </template>
      </ElDialog>
    </ElCard>
  </div>
</template>

<script setup lang="ts">
  import { h, onDeactivated, reactive, ref } from 'vue'
  import { useClipboard } from '@vueuse/core'
  import ArtButtonTable from '@/components/core/forms/art-button-table/index.vue'
  import ArtButtonMore, {
    type ButtonMoreItem
  } from '@/components/core/forms/art-button-more/index.vue'
  import ArtDictTag from '@/components/core/base/art-dict-tag/index.vue'
  import ArtHttpMethodTag from '@/components/core/tables/art-http-method-tag/index.vue'
  import { useTable } from '@/hooks/core/useTable'
  import { fetchErrorLogPage, fetchHandleErrorLog, fetchRemoveErrorLog } from '@/api/system-manage'
  import { formatTableTime } from '@/utils/date'
  import { hasPerm } from '@/utils/permission'
  import { DICT_CODE } from '@/utils/constants'
  import { ElMessage, ElMessageBox, ElRadio, ElRadioButton, ElRadioGroup } from 'element-plus'
  import { useI18n } from 'vue-i18n'

  defineOptions({ name: 'ErrorLog' })

  const { t } = useI18n()
  const { copy } = useClipboard({ legacy: true })

  const detailVisible = ref(false)
  const current = ref<Record<string, any>>({})
  const statusFilter = ref<number | ''>('')

  const handleVisible = ref(false)
  const handleLoading = ref(false)
  const handleForm = reactive({ id: '' as string | number, status: 1, note: '' })

  const {
    columns,
    columnChecks,
    data,
    loading,
    pagination,
    searchParams,
    handleSizeChange,
    handleCurrentChange,
    getData,
    refreshData,
    refreshUpdate,
    refreshRemove
  } = useTable({
    core: {
      apiFn: fetchErrorLogPage,
      apiParams: { pageNum: 1, pageSize: 20 },
      paginationKey: { current: 'pageNum', size: 'pageSize' },
      columnsFactory: () => [
        { type: 'index', width: 56, fixed: 'left', label: t('table.column.index') },
        {
          prop: 'exceptionClass',
          label: t('pages.system.errorLog.colException'),
          minWidth: 140,
          fixed: 'left',
          className: 'font-mono-code',
          showOverflowTooltip: true,
          formatter: (row: any) => shortClass(row.exceptionClass)
        },
        {
          prop: 'requestUri',
          label: t('pages.system.errorLog.colRequestUri'),
          minWidth: 150,
          className: 'font-mono-code',
          showOverflowTooltip: true
        },
        {
          prop: 'message',
          label: t('pages.system.errorLog.message'),
          minWidth: 140,
          showOverflowTooltip: true
        },
        {
          prop: 'operator',
          label: t('pages.system.errorLog.operator'),
          width: 84,
          showOverflowTooltip: true,
          formatter: (row: any) => row.operatorName || row.operator || '—'
        },
        {
          prop: 'status',
          label: t('pages.system.errorLog.colStatus'),
          width: 82,
          showOverflowTooltip: false,
          // 字典运行时驱动标签渲染
          formatter: (row: any) =>
            h(ArtDictTag, { code: DICT_CODE.ERROR_LOG_STATUS, value: row.status })
        },
        {
          prop: 'createTime',
          label: t('pages.system.errorLog.colTime'),
          width: 168,
          className: 'tabular-nums',
          formatter: (row: any) => formatTableTime(row.createTime)
        },
        {
          prop: 'operation',
          label: t('pages.system.errorLog.colOperation'),
          width: 116,
          fixed: 'right',
          formatter: (row: any) => {
            const moreItems = getErrorLogMoreItems(row)
            return h('div', { class: 'error-log-row-ops' }, [
              h(ArtButtonTable, { type: 'view', onClick: () => showDetail(row) }),
              moreItems.length
                ? h(ArtButtonMore, {
                    list: moreItems,
                    onClick: (item: ButtonMoreItem) => handleErrorLogMore(item, row)
                  })
                : null
            ])
          }
        }
      ]
    },
    transform: {
      responseAdapter: (resp: any) => ({
        records: resp?.records ?? [],
        total: resp?.totalRow ?? 0,
        current: resp?.pageNumber ?? 1,
        size: resp?.pageSize ?? 20
      })
    }
  })

  const shortClass = (cls: string): string => (cls ? cls.substring(cls.lastIndexOf('.') + 1) : '—')

  const getErrorLogMoreItems = (row: Record<string, any>): ButtonMoreItem[] => {
    const items: ButtonMoreItem[] = []
    if (hasPerm('sys:error-log:handle') && row.status === 0) {
      items.push({
        key: 'handle',
        label: t('pages.system.errorLog.handleTitle'),
        icon: 'ri:edit-line'
      })
    }
    if (hasPerm('sys:error-log:remove')) {
      items.push({
        key: 'remove',
        label: t('common.delete'),
        icon: 'ri:delete-bin-line',
        color: 'var(--el-color-danger)'
      })
    }
    return items
  }

  const handleErrorLogMore = (item: ButtonMoreItem, row: Record<string, any>): void => {
    if (item.key === 'handle') showHandle(row)
    else if (item.key === 'remove') removeRow(row)
  }

  const formatLocation = (row: Record<string, any>): string => {
    if (!row?.locationClass && !row?.locationMethod && !row?.locationFile) return '—'
    const cls = row.locationClass || ''
    const method = row.locationMethod ? `.${row.locationMethod}` : ''
    const file = row.locationFile
      ? `(${row.locationFile}${row.locationLine != null ? `:${row.locationLine}` : ''})`
      : ''
    return `${cls}${method}${file}` || '—'
  }

  const copyStacktrace = async (raw?: string): Promise<void> => {
    if (!raw) return
    try {
      await copy(raw)
      ElMessage.success(t('common.copied'))
    } catch {
      ElMessage.warning(t('common.copyFailed'))
    }
  }

  const onStatusFilterChange = (): void => {
    const params = searchParams as Record<string, unknown>
    if (statusFilter.value === '') {
      delete params.status
    } else {
      params.status = statusFilter.value
    }
    // 筛选变化回到第一页，避免停留在超出结果范围的页码而看到空表
    getData()
  }

  const closeDialogs = (): void => {
    detailVisible.value = false
    handleVisible.value = false
    current.value = {}
  }

  const showDetail = (row: Record<string, any>): void => {
    handleVisible.value = false
    current.value = row
    detailVisible.value = true
  }

  const showHandle = (row: Record<string, any>): void => {
    detailVisible.value = false
    handleForm.id = row.id
    handleForm.status = 1
    handleForm.note = ''
    handleVisible.value = true
  }

  const submitHandle = async (): Promise<void> => {
    handleLoading.value = true
    try {
      try {
        await fetchHandleErrorLog({
          id: handleForm.id,
          status: handleForm.status,
          note: handleForm.note
        })
      } catch {
        return
      }
      handleVisible.value = false
      refreshUpdate()
    } finally {
      handleLoading.value = false
    }
  }

  const removeRow = (row: Record<string, any>): void => {
    ElMessageBox.confirm(
      t('pages.system.errorLog.removeConfirm', {
        target:
          `${row.requestMethod || ''} ${row.requestUri || ''}`.trim() || row.exceptionClass || ''
      }),
      t('pages.system.errorLog.removeTitle'),
      { type: 'warning' }
    )
      .then(async () => {
        try {
          await fetchRemoveErrorLog(row.id)
        } catch {
          return
        }
        refreshRemove()
      })
      .catch(() => {})
  }

  onDeactivated(() => {
    ElMessageBox.close()
    closeDialogs()
  })
</script>

<style scoped>
  .el-log-desc :deep(.el-descriptions__label) {
    white-space: nowrap;
  }

  .el-log-desc :deep(.el-descriptions__content) {
    word-break: break-all;
  }

  .error-log-code {
    font-family: var(--art-font-mono);
    font-size: 12px;
    word-break: break-all;
  }

  .error-log-req-line {
    display: inline-flex;
    flex-wrap: wrap;
    gap: 8px;
    align-items: center;
  }

  .error-log-code-block {
    position: relative;
    width: 100%;
  }

  .error-log-stack {
    max-height: 280px;
  }

  .error-log-stack.has-copy {
    padding-right: 72px;
  }

  .error-log-copy-btn {
    position: absolute;
    top: 8px;
    right: 8px;
    padding: 3px 8px;
    color: var(--art-primary-text, var(--el-color-primary));
    background: var(--el-bg-color-overlay, var(--default-box-color));
    border: 1px solid var(--default-border);
    border-radius: 5px;
  }

  .error-log-row-ops {
    display: inline-flex;
    flex-wrap: nowrap;
    gap: 4px;
    align-items: center;
    white-space: nowrap;
  }
</style>
