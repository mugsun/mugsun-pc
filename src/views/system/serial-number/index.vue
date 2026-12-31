<!-- 单号规则：维护格式并生成编号 -->
<template>
  <div class="serial-number-page art-full-height">
    <ElCard class="art-table-card">
      <div class="sn-body">
        <ArtTableHeader
          v-model:columns="columnChecks"
          :loading="loading"
          layout="refresh,size,fullscreen,columns,settings"
          class="sn-header"
          @refresh="refreshData"
        >
          <template #left>
            <ElInput
              v-model="keyword"
              type="search"
              clearable
              class="sn-search"
              :placeholder="$t('pages.system.serialNumber.searchPlaceholder')"
              @keyup.enter="search"
              @clear="resetSearch"
            />
            <ElButton data-gate-action="query" type="primary" plain @click="search"
              ><ArtSvgIcon icon="ri:search-line" class="btn-icon" />{{
                $t('pages.system.serialNumber.search')
              }}</ElButton
            >
            <ElButton data-gate-action="query" @click="resetSearch">{{
              $t('pages.system.serialNumber.reset')
            }}</ElButton>
            <ElButton
              data-gate-action="create"
              v-perm="'sys:serial:save'"
              type="primary"
              @click="showDialog('add')"
              ><ArtSvgIcon icon="ri:add-line" class="btn-icon" />{{
                $t('pages.system.serialNumber.addBtn')
              }}</ElButton
            >
            <ElButton
              data-gate-action="delete"
              v-perm="'sys:serial:remove'"
              type="danger"
              :disabled="!selectedRows.length"
              plain
              @click="deleteSelected"
              ><ArtSvgIcon icon="ri:delete-bin-line" class="btn-icon" />{{
                $t('pages.system.serialNumber.deleteSelected')
              }}</ElButton
            >
          </template>
        </ArtTableHeader>

        <ArtTable
          @selection-change="onSelectionChange"
          :data="tableData as CrudRow[]"
          :loading="loading"
          :columns="columns"
          :pagination="paginationMobile"
          :empty-text="emptyText"
          :error-message="error?.message"
          :has-active-filters="filtering"
          @retry="refreshData"
          @reset-filters="resetSearch"
          @pagination:size-change="handleSizeChange"
          @pagination:current-change="handleCurrentChange"
        >
          <template #ruleType="{ row }">{{ ruleLabel(row.ruleType) }}</template>
          <template #lastNumber="{ row }">{{ row.lastNumber ?? '—' }}</template>
          <template #operation="{ row }">
            <div class="sn-row-actions">
              <ElButton
                data-gate-action="edit"
                v-perm="'sys:serial:save'"
                link
                type="primary"
                @click="showDialog('edit', row)"
                ><ArtSvgIcon icon="ri:edit-line" class="btn-icon" />{{
                  $t('pages.system.serialNumber.editBtn')
                }}</ElButton
              >
              <ElButton
                data-gate-action="edit"
                v-perm="'sys:serial:generate'"
                link
                type="success"
                @click="generate(row)"
                ><ArtSvgIcon icon="ri:flashlight-line" class="btn-icon" />{{
                  $t('pages.system.serialNumber.generateBtn')
                }}</ElButton
              >
              <ArtButtonMore
                v-if="moreActionItems.length"
                :list="moreActionItems"
                :text="$t('common.more')"
                @click="(item) => handleMoreAction(item, row)"
              />
            </div>
          </template>
        </ArtTable>
      </div>

      <SerialNumberDialog
        v-model:visible="dialogVisible"
        :type="dialogType"
        :rule-data="currentData"
        :saving="dialogSaving"
        @submit="handleDialogSubmit"
      />
    </ElCard>

    <ElDrawer
      v-model="recordVisible"
      :title="recordTitle"
      size="min(420px, 94vw)"
      @closed="clearRecords"
    >
      <ElTable :data="records" :empty-text="$t('pages.system.serialNumber.recordEmpty')">
        <ElTableColumn
          prop="recordDate"
          :label="$t('pages.system.serialNumber.colDate')"
          min-width="120"
          class-name="tabular-nums"
        />
        <ElTableColumn
          :label="$t('pages.system.serialNumber.colCount')"
          width="100"
          align="right"
          class-name="tabular-nums"
        >
          <template v-slot:default="{ row }">{{ row.count ?? row.genCount ?? 0 }}</template>
        </ElTableColumn>
        <ElTableColumn
          prop="lastNumber"
          :label="$t('pages.system.serialNumber.colLast')"
          width="120"
          align="right"
          class-name="tabular-nums"
        />
      </ElTable>
    </ElDrawer>
  </div>
</template>

<script setup lang="ts">
  import { useCrud, type CrudRow } from '@/hooks/core/useCrud'
  import type { ColumnOption } from '@/types/component'
  import { computed, onDeactivated, ref, watch } from 'vue'
  import { ElMessage, ElMessageBox } from 'element-plus'
  import { useI18n } from 'vue-i18n'
  import ArtTableHeader from '@/components/core/tables/art-table-header/index.vue'
  import ArtButtonMore, {
    type ButtonMoreItem
  } from '@/components/core/forms/art-button-more/index.vue'
  import { hasPerm } from '@/utils/permission'
  import {
    fetchGenerateSerialNumber,
    fetchRemoveSerialNumber,
    fetchSaveSerialNumber,
    fetchSerialNumberPage,
    fetchSerialNumberRecords
  } from '@/api/system-manage'
  import type { SerialRow, SerialRecord, SerialRule } from './serialPreview'
  import { useWindowSize } from '@vueuse/core'
  import SerialNumberDialog from './modules/serial-number-dialog.vue'

  defineOptions({ name: 'SerialNumber' })

  const { t } = useI18n()
  const { width } = useWindowSize()
  const narrow = computed(() => width.value <= 768)

  const moreActionItems = computed<ButtonMoreItem[]>(() => {
    const items: ButtonMoreItem[] = []
    if (hasPerm('sys:serial:list')) {
      items.push({
        key: 'records',
        label: t('pages.system.serialNumber.recordBtn'),
        icon: 'ri:file-list-3-line'
      })
    }
    if (hasPerm('sys:serial:remove')) {
      items.push({
        key: 'delete',
        label: t('pages.system.serialNumber.deleteBtn'),
        icon: 'ri:delete-bin-line',
        color: 'var(--el-color-danger)'
      })
    }
    return items
  })

  const handleMoreAction = (item: ButtonMoreItem, row: SerialRow) => {
    if (item.key === 'records') void openRecords(row)
    else if (item.key === 'delete') void deleteRow(row)
  }
  const keyword = ref('')
  type SelectedRow = { id: string | number }
  const selectedRows = ref<SelectedRow[]>([])
  const dialogType = ref<'add' | 'edit'>('add')
  const dialogVisible = ref(false)
  const dialogSaving = ref(false)
  const currentData = ref<SerialRule>({})
  const recordVisible = ref(false)
  const recordTitle = ref('')
  const records = ref<SerialRecord[]>([])
  let recordsSeq = 0

  const emptyText = computed(() =>
    filtering.value
      ? t('pages.system.serialNumber.emptySearch')
      : t('pages.system.serialNumber.emptyList')
  )

  const ruleLabel = (type: string) => {
    if (type === 'year') return t('pages.system.serialNumber.ruleYear')
    if (type === 'month') return t('pages.system.serialNumber.ruleMonth')
    if (type === 'day') return t('pages.system.serialNumber.ruleDay')
    return t('pages.system.serialNumber.ruleNone')
  }

  const columnsFactory = (): ColumnOption[] => [
    { type: 'selection', width: 48, fixed: narrow.value ? false : 'left' },
    {
      prop: 'code',
      label: t('pages.system.serialNumber.colCode'),
      minWidth: 148,
      className: 'font-mono-code',
      fixed: narrow.value ? false : 'left',
      showOverflowTooltip: true
    },
    {
      prop: 'businessName',
      label: t('pages.system.serialNumber.colName'),
      minWidth: 160,
      showOverflowTooltip: true
    },
    {
      prop: 'format',
      label: t('pages.system.serialNumber.colFormat'),
      minWidth: 220,
      className: 'font-mono-code',
      showOverflowTooltip: true
    },
    {
      prop: 'ruleType',
      label: t('pages.system.serialNumber.colRule'),
      width: 100,
      align: 'center',
      useSlot: true
    },
    {
      prop: 'lastNumber',
      label: t('pages.system.serialNumber.colLast'),
      width: 112,
      align: 'right',
      className: 'tabular-nums',
      useSlot: true
    },
    {
      prop: 'operation',
      label: t('pages.system.serialNumber.colOperation'),
      width: 212,
      fixed: narrow.value ? false : 'right',
      useSlot: true
    }
  ]

  const {
    data: tableData,
    loading: listLoading,
    error,
    columns,
    columnChecks,
    paginationMobile,
    handleSizeChange,
    handleCurrentChange,
    searchParams,
    replaceSearchParams,
    resetSearchParams,
    fetchData,
    refreshData,
    refreshCreate,
    refreshUpdate,
    refreshRemove
  } = useCrud({
    listApi: fetchSerialNumberPage,
    apiParams: { pageNum: 1, pageSize: 10 },
    urlSync: true,
    persistKey: 'sys-serial-number',
    shortcuts: true,
    columnsFactory
  })

  // 首次挂载前也显示骨架，防止空态一闪而过。
  const loading = ref(true)
  watch(
    listLoading,
    (pending) => {
      loading.value = pending
    },
    { flush: 'sync' }
  )

  const filtering = computed(() => !!searchParams.name)
  watch(
    () => searchParams.name,
    (name) => {
      keyword.value = typeof name === 'string' ? name : ''
    },
    { immediate: true }
  )

  const search = () => {
    replaceSearchParams({ name: keyword.value.trim() || undefined })
    return fetchData()
  }

  const resetSearch = () => {
    keyword.value = ''
    return resetSearchParams()
  }

  const onSelectionChange = (rows: SelectedRow[]) => {
    selectedRows.value = rows
  }

  const showDialog = (type: 'add' | 'edit', row?: SerialRow) => {
    dialogType.value = type
    currentData.value = row ? { ...row } : {}
    dialogVisible.value = true
  }

  const handleDialogSubmit = async (form: SerialRule) => {
    if (dialogSaving.value) return
    dialogSaving.value = true
    try {
      await fetchSaveSerialNumber(form)
      dialogVisible.value = false
      await (dialogType.value === 'add' ? refreshCreate() : refreshUpdate())
    } catch {
      /* http 拦截器已弹错 */
    } finally {
      dialogSaving.value = false
    }
  }

  const deleteRow = async (row: SerialRow) => {
    try {
      await ElMessageBox.confirm(
        t('pages.system.serialNumber.deleteConfirm', { name: row.businessName }),
        t('pages.system.serialNumber.deleteTitle'),
        { type: 'warning' }
      )
    } catch {
      return
    }
    try {
      await fetchRemoveSerialNumber(row.id)
      await refreshRemove()
    } catch {
      /* http 拦截器已弹错 */
    }
  }

  const deleteSelected = async () => {
    if (!selectedRows.value.length) {
      ElMessage.warning(t('pages.system.serialNumber.deleteEmpty'))
      return
    }
    try {
      await ElMessageBox.confirm(
        t('pages.system.serialNumber.deleteBatchConfirm', { count: selectedRows.value.length }),
        t('pages.system.serialNumber.deleteTitle'),
        { type: 'warning' }
      )
    } catch {
      return
    }
    try {
      await fetchRemoveSerialNumber(selectedRows.value.map((row) => row.id))
      await refreshRemove()
    } catch {
      /* http 拦截器已弹错 */
    }
  }

  const generate = async (row: SerialRow) => {
    if (!row.code) return
    let value: string
    try {
      const res = await ElMessageBox.prompt(
        t('pages.system.serialNumber.generatePrompt'),
        t('pages.system.serialNumber.generateTitle'),
        {
          inputValue: '1',
          inputPattern: /^([1-9]\d{0,2}|1000)$/,
          inputErrorMessage: t('pages.system.serialNumber.generateInvalid'),
          confirmButtonText: t('pages.system.serialNumber.generateBtn'),
          cancelButtonText: t('common.cancel')
        }
      )
      value = res.value
    } catch {
      return
    }
    try {
      const numbers = await fetchGenerateSerialNumber(row.code, Number(value))
      await ElMessageBox.alert(
        (numbers || []).join('\n'),
        t('pages.system.serialNumber.generateTitle')
      ).catch(() => {})
      await refreshUpdate()
    } catch {
      /* http 拦截器已弹错 */
    }
  }

  const openRecords = async (row: SerialRow) => {
    if (!row.code) return
    records.value = []
    recordVisible.value = false
    const seq = ++recordsSeq
    try {
      const res = await fetchSerialNumberRecords({ pageNum: 1, pageSize: 20, code: row.code })
      if (seq !== recordsSeq) return
      recordTitle.value = `${t('pages.system.serialNumber.recordTitle')} · ${row.code}`
      records.value = res?.records || []
      recordVisible.value = true
    } catch {
      /* http 拦截器已弹错 */
    }
  }

  const clearRecords = () => {
    recordsSeq++
    recordVisible.value = false
    records.value = []
  }

  watch(
    recordVisible,
    (visible) => {
      if (!visible) {
        recordsSeq++
        records.value = []
      }
    },
    { flush: 'sync' }
  )

  onDeactivated(() => {
    dialogVisible.value = false
    clearRecords()
  })
</script>

<style lang="scss" scoped>
  .sn-body {
    display: flex;
    flex-direction: column;
    height: 100%;
  }

  .sn-header {
    flex-shrink: 0;
    margin-bottom: 12px;
  }

  .sn-row-actions {
    display: inline-flex;
    gap: 2px;
    align-items: center;
    white-space: nowrap;
  }

  .sn-search {
    width: 220px;
  }
</style>
