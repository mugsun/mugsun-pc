<!-- 在线（低代码）运行时表单：元数据驱动渲染，改配置即时生效、不生成代码 -->
<template>
  <div class="art-full-height">
    <ElCard class="art-table-card">
      <div class="art-page-toolbar online-toolbar">
        <div class="art-page-toolbar__left">
          <span class="online-label">{{ $t('pages.system.onlineForm.formLabel') }}</span>
          <ElSelect
            v-model="tableId"
            filterable
            :placeholder="$t('pages.system.onlineForm.formPlaceholder')"
            style="width: min(220px, 100%)"
            :loading="catalog.status.value === 'loading'"
          >
            <ElOption
              v-for="f in forms"
              :key="f.id"
              :label="f.functionName || f.tableName"
              :value="f.id"
            />
          </ElSelect>
          <div v-for="col in queryColumns" :key="col.columnName" class="online-filter">
            <span class="online-label">{{ col.columnComment || col.javaField }}</span>
            <!-- 查询控件按列类型渲染：数值/日期时间/字典下拉/文本 -->
            <ElInputNumber
              v-if="col.htmlType === 'number'"
              :model-value="numberValue(query[col.columnName])"
              @update:model-value="query[col.columnName] = $event"
              :controls="false"
              :placeholder="col.columnComment || col.javaField"
              style="width: 150px"
            />
            <ElDatePicker
              v-else-if="col.htmlType === 'datetime'"
              :model-value="inputValue(query[col.columnName])"
              @update:model-value="query[col.columnName] = $event"
              type="datetime"
              value-format="YYYY-MM-DD HH:mm:ss"
              :placeholder="col.columnComment || col.javaField"
              style="width: 190px"
            />
            <ElSelect
              v-else-if="col.htmlType === 'select' && col.dictType"
              :model-value="optionValue(query[col.columnName])"
              @update:model-value="query[col.columnName] = $event"
              :placeholder="col.columnComment || col.javaField"
              style="width: 150px"
              clearable
            >
              <ElOption
                v-for="opt in dictOptions(col.dictType)"
                :key="opt.value"
                :label="opt.label"
                :value="opt.value"
              />
            </ElSelect>
            <ElInput
              v-else
              :model-value="inputValue(query[col.columnName])"
              @update:model-value="query[col.columnName] = $event"
              :placeholder="col.columnComment || col.javaField"
              style="width: 150px"
              clearable
            />
            <span v-if="queryErrors[col.columnName]" role="alert" class="online-filter-error">
              {{ onlineText(queryErrors[col.columnName]) }}
            </span>
          </div>
          <ElButton
            data-gate-action="query"
            v-if="selected"
            :disabled="!canOperate"
            type="primary"
            plain
            @click="reload"
            ><ArtSvgIcon icon="ri:search-line" class="btn-icon" />{{
              $t('table.searchBar.search')
            }}</ElButton
          >
          <ElButton
            data-gate-action="query"
            v-if="selected"
            :disabled="!canOperate"
            @click="resetQuery"
            >{{ $t('table.searchBar.reset') }}</ElButton
          >
        </div>
        <div v-if="selected" class="art-page-toolbar__right">
          <ElButton
            data-gate-action="export"
            :disabled="!canOperate || rows.length === 0"
            @click="downloadCsvSnapshot"
          >
            <ArtSvgIcon icon="ri:download-line" class="btn-icon" />{{ onlineText('download') }}
          </ElButton>
          <ElButton
            data-gate-action="create"
            v-perm="'sys:online:edit'"
            type="primary"
            :disabled="!canOperate"
            @click="openAdd"
            ><ArtSvgIcon icon="ri:add-line" class="btn-icon" />{{
              $t('pages.system.onlineForm.add')
            }}</ElButton
          >
        </div>
      </div>

      <ElAlert
        v-if="catalog.status.value === 'error'"
        type="error"
        :closable="false"
        :title="$t('common.session.loadFailed')"
      >
        <ElButton data-gate-action="query" type="primary" link @click="loadCatalog">{{
          $t('common.session.retry')
        }}</ElButton>
      </ElAlert>
      <ElAlert
        v-if="table.status.value === 'error'"
        type="error"
        :closable="false"
        :title="$t('common.session.loadFailed')"
      >
        <ElButton data-gate-action="query" type="primary" link @click="retryTable">{{
          $t('common.session.retry')
        }}</ElButton>
      </ElAlert>
      <!-- 未选表单时无列可渲（只剩孤立「#」表头），以居中空态替代表格 -->
      <ArtEmptyState
        scene="empty-data"
        v-else-if="!selected"
        class="online-empty"
        :description="$t('pages.system.onlineForm.emptyDesc')"
      />
      <!-- 表格自由增长：包一层 flex:1 定高壳内部滚动，分页器固定在壳外，防矮视口裁切 -->
      <ElSkeleton v-else-if="loading" animated :rows="5" />
      <div v-else class="online-table-wrap">
        <ElTable :key="table.seq.value" :data="rows" height="100%">
          <template #empty>
            <ArtEmptyState
              v-if="!loading && tableReady"
              :scene="searching ? 'empty-search' : 'empty-data'"
              size="compact"
              :description="
                searching
                  ? $t('pages.system.onlineForm.emptySearch')
                  : $t('pages.system.onlineForm.emptyList')
              "
            />
          </template>
          <ElTableColumn
            type="index"
            :label="$t('table.column.index')"
            width="64"
            :fixed="fixedLeft"
          />
          <ElTableColumn
            v-for="(col, idx) in listColumns"
            :key="col.columnName"
            :prop="col.columnName"
            :label="col.columnComment || col.javaField"
            :min-width="colMinWidth(col)"
            :class-name="colClassName(col)"
            :fixed="idx === 0 ? fixedLeft : false"
            show-overflow-tooltip
          >
            <template #default="{ row }">{{ formatCell(row, col) }}</template>
          </ElTableColumn>
          <ElTableColumn
            v-if="tableReady"
            :label="$t('pages.system.onlineForm.colOperation')"
            width="168"
            :fixed="fixedRight"
          >
            <template #default="{ row }">
              <ElButton
                data-gate-action="edit"
                v-perm="'sys:online:edit'"
                link
                type="primary"
                size="small"
                :disabled="!canOperate"
                @click="openEdit(row)"
                ><ArtSvgIcon icon="ri:edit-line" class="btn-icon" />{{
                  $t('pages.system.onlineForm.edit')
                }}</ElButton
              >
              <ElButton
                data-gate-action="delete"
                v-perm="'sys:online:edit'"
                link
                type="danger"
                size="small"
                :disabled="!canOperate"
                @click="remove(row)"
                ><ArtSvgIcon icon="ri:delete-bin-line" class="btn-icon" />{{
                  $t('pages.system.onlineForm.remove')
                }}</ElButton
              >
            </template>
          </ElTableColumn>
        </ElTable>
      </div>
      <div v-if="tableReady && pagination.total > 0" class="online-pager">
        <ElPagination
          :current-page="pagination.current"
          :page-size="pagination.size"
          background
          :page-sizes="[10, 20, 50, 100]"
          :disabled="!canOperate"
          :layout="viewportWidth < 768 ? 'prev, pager, next' : 'total, sizes, prev, pager, next'"
          :pager-count="viewportWidth < 768 ? 5 : 7"
          :total="pagination.total"
          @current-change="onPage"
          @size-change="onSizeChange"
        />
      </div>

      <ElDialog
        v-if="dialogVisible"
        v-model="dialogVisible"
        :before-close="beforeEditClose"
        :title="
          editId != null ? $t('pages.system.onlineForm.edit') : $t('pages.system.onlineForm.add')
        "
        width="min(560px, 94vw)"
        align-center
        destroy-on-close
        class="online-form-dialog"
        :close-on-click-modal="false"
      >
        <ElAlert
          v-if="edit.status.value === 'error'"
          type="error"
          :closable="false"
          :title="$t('common.session.loadFailed')"
        >
          <ElButton
            v-perm="'sys:online:edit'"
            data-gate-action="query"
            type="primary"
            link
            @click="retryEdit"
            >{{ $t('common.session.retry') }}</ElButton
          >
        </ElAlert>
        <ElSkeleton v-else-if="edit.status.value === 'loading'" animated :rows="4" />
        <ElForm
          v-else-if="editReady"
          :key="edit.seq.value"
          :disabled="submitting"
          ref="formRef"
          :model="form"
          :rules="formRules"
          :label-width="formLabelWidth"
        >
          <ElFormItem
            v-for="col in formColumns"
            :key="col.columnName"
            :label="col.columnComment || col.javaField"
            :prop="col.columnName"
            :required="col.isRequired === 1"
          >
            <ElInput
              v-if="col.htmlType === 'textarea'"
              :model-value="inputValue(form[col.columnName])"
              @update:model-value="form[col.columnName] = $event"
              type="textarea"
              :rows="3"
            />
            <ElInputNumber
              v-else-if="col.htmlType === 'number'"
              :model-value="numberValue(form[col.columnName])"
              @update:model-value="form[col.columnName] = $event"
              :controls="false"
              style="width: 100%"
            />
            <ElDatePicker
              v-else-if="col.htmlType === 'datetime'"
              :model-value="inputValue(form[col.columnName])"
              @update:model-value="form[col.columnName] = $event"
              type="datetime"
              value-format="YYYY-MM-DD HH:mm:ss"
              style="width: 100%"
            />
            <ElSwitch
              v-else-if="col.htmlType === 'switch'"
              :model-value="optionValue(form[col.columnName])"
              @update:model-value="form[col.columnName] = $event"
              :active-value="1"
              :inactive-value="0"
            />
            <ElSelect
              v-else-if="col.htmlType === 'select' && col.dictType"
              :model-value="optionValue(form[col.columnName])"
              @update:model-value="form[col.columnName] = $event"
              style="width: 100%"
            >
              <ElOption
                v-for="opt in dictOptions(col.dictType)"
                :key="opt.value"
                :label="opt.label"
                :value="opt.value"
              />
            </ElSelect>
            <ElInput
              v-else-if="col.htmlType === 'select'"
              :model-value="inputValue(form[col.columnName])"
              @update:model-value="form[col.columnName] = $event"
              :placeholder="
                $t('pages.system.onlineForm.noDictPlaceholder', {
                  name: col.columnComment || col.javaField
                })
              "
            />
            <ElInput
              v-else
              :model-value="inputValue(form[col.columnName])"
              @update:model-value="form[col.columnName] = $event"
            />
          </ElFormItem>
        </ElForm>
        <template #footer>
          <ElButton data-gate-ignore="shell" @click="cancelDialog">{{
            $t('common.cancel')
          }}</ElButton>
          <ElButton
            data-gate-action="edit"
            type="primary"
            :loading="submitting"
            :disabled="!editReady"
            @click="submit"
            >{{ $t('table.form.submit') }}</ElButton
          >
        </template>
      </ElDialog>
    </ElCard>
  </div>
</template>

<script setup lang="ts">
  import { nextTick } from 'vue'
  import { ElMessage } from 'element-plus'
  import {
    buildOnlineCsv,
    isQueryColumn,
    validateOnlineQuery
  } from './composables/useOnlineFormHelpers'
  import ArtEmptyState from '@/components/core/others/art-empty-state/index.vue'
  import {
    ref,
    reactive,
    computed,
    onMounted,
    onDeactivated,
    onActivated,
    watch,
    onBeforeUnmount
  } from 'vue'
  import { onBeforeRouteLeave } from 'vue-router'
  import { useFormDirtyGuard } from '@/hooks/core/useFormDirtyGuard'
  import { useAsyncSession } from '@/hooks/core/useAsyncSession'
  import { cloneFormValue } from '@/utils/form/deepClone'
  import { useWindowSize } from '@vueuse/core'
  import { ElMessageBox, type FormInstance, type FormRules } from 'element-plus'
  import {
    fetchOnlineForms,
    fetchOnlineMeta,
    fetchOnlineData,
    fetchOnlineDetail,
    fetchOnlineSave,
    fetchOnlineRemove
  } from '@/api/system-manage'
  import { useDictStore } from '@/store/modules/dict'
  import { useI18n } from 'vue-i18n'
  import { formatTableTime } from '@/utils/date'

  defineOptions({ name: 'OnlineForm' })

  const { t, locale } = useI18n()
  const { width: viewportWidth } = useWindowSize()
  const fixedLeft = computed(() => (viewportWidth.value >= 768 ? 'left' : false))
  const fixedRight = computed(() => (viewportWidth.value >= 768 ? 'right' : false))
  const formLabelWidth = computed(() => (locale.value === 'en' ? '140px' : '110px'))
  type Id = number | string
  type Row = Record<string, unknown>
  interface Column {
    columnName: string
    columnComment?: string
    javaField?: string
    dictType?: string
    htmlType?: string
    isQuery?: number
    isList?: number
    isEdit?: number
    isRequired?: number
  }
  const dictStore = useDictStore()
  const catalog = useAsyncSession<Awaited<ReturnType<typeof fetchOnlineForms>>>()
  const forms = computed(() => catalog.data.value ?? [])
  const tableId = ref<Id | null>(null)
  const selected = computed(() => tableId.value != null && tableId.value !== '')
  const table = useAsyncSession<{ columns: Column[]; records: Row[]; total: number }, Id>()
  const tableReady = computed(
    () =>
      selected.value && table.status.value === 'ready' && table.targetKey.value === tableId.value
  )
  const columns = computed(() => (tableReady.value ? (table.data.value?.columns ?? []) : []))
  const rows = computed(() => (tableReady.value ? (table.data.value?.records ?? []) : []))
  const loading = computed(() => table.status.value === 'loading')
  const submitting = ref(false)
  const removing = ref(false)
  const canOperate = computed(() => tableReady.value && !submitting.value && !removing.value)
  const query = reactive<Row>({})
  const pagination = reactive({ current: 1, size: 10, total: 0 })
  const dialogVisible = ref(false)
  const form = ref<Row>({})
  const formRef = ref<FormInstance>()

  // Keep the full server row for saving. Only bind values each field can display.
  const inputValue = (value: unknown) =>
    typeof value === 'string' || typeof value === 'number' ? value : undefined
  const numberValue = (value: unknown) => {
    if (typeof value === 'number') return value
    if (typeof value === 'string' && value.trim() && Number.isFinite(Number(value)))
      return Number(value)
    return undefined
  }
  const optionValue = (value: unknown) => (typeof value === 'boolean' ? value : inputValue(value))
  const isOne = (v: unknown): boolean => v === 1
  const queryColumns = computed(() => columns.value.filter(isQueryColumn))
  const onlineText = (key: string) => t(`c5LowcodeFlow.onlineForm.${key}`)
  const queryChecked = ref(false)
  const checkedQuery = computed(() => validateOnlineQuery(query, queryColumns.value))
  const queryErrors = computed<Record<string, string>>(() =>
    queryChecked.value ? checkedQuery.value.errors : {}
  )
  const checkQuery = () => {
    queryChecked.value = true
    return checkedQuery.value.valid
  }
  let exportSeq = 0
  let appliedQuery = '{}'
  const listColumns = computed(() => columns.value.filter((c) => isOne(c.isList)))
  const formColumns = computed(() => columns.value.filter((c) => isOne(c.isEdit)))
  const formRules = computed<FormRules>(() => {
    const r: FormRules = {}
    for (const col of formColumns.value) {
      if (isOne(col.isRequired)) {
        const label = col.columnComment || col.javaField || col.columnName
        r[col.columnName] = [
          {
            required: true,
            message: t('common.session.required', { name: label }),
            trigger: col.htmlType === 'select' || col.htmlType === 'datetime' ? 'change' : 'blur'
          }
        ]
      }
    }
    return r
  })
  const searching = computed(() =>
    Object.values(query).some((v) => v !== undefined && v !== null && String(v).trim() !== '')
  )
  // select 控件字典项（无 dictType 时为空数组，select 无可选项）
  const dictOptions = (dictType?: string) =>
    dictType
      ? dictStore.getItems(dictType).map((it) => ({ label: it.dictValue, value: it.dictKey }))
      : []

  const isDateCol = (col: Column): boolean =>
    col.htmlType === 'datetime' || /(time|date|at)$/i.test(String(col.columnName || ''))

  const isCodeCol = (col: Column): boolean =>
    /(code|key|path|url|uri|id)$/i.test(String(col.columnName || ''))

  const colMinWidth = (col: Column): number => {
    if (isDateCol(col)) return 176
    if (isCodeCol(col)) return 150
    return 140
  }

  const colClassName = (col: Column): string => {
    if (isDateCol(col)) return 'tabular-nums'
    if (isCodeCol(col)) return 'font-mono-code'
    if (col.htmlType === 'number') return 'tabular-nums'
    return ''
  }

  const formatCell = (row: Row, col: Column): string => {
    const v = row[col.columnName]
    if (v == null || v === '') return ''
    if (
      (typeof v === 'string' || typeof v === 'number') &&
      (col.htmlType === 'datetime' || /time$/i.test(col.columnName))
    ) {
      return formatTableTime(v) || String(v)
    }
    return String(v)
  }

  const edit = useAsyncSession<Row, Id>()
  const editId = ref<Id>()
  const editReady = computed(
    () =>
      dialogVisible.value &&
      tableReady.value &&
      edit.status.value === 'ready' &&
      edit.targetKey.value === tableId.value
  )
  const editGuard = useFormDirtyGuard(form, { enabled: editReady })
  const canLeaveEditor = async (done?: () => void) => {
    if (!dialogVisible.value) return true
    const revision = edit.seq.value
    if (submitting.value || !(await editGuard.confirmDiscard())) return false
    if (revision !== edit.seq.value || !dialogVisible.value || submitting.value) return false
    done?.()
    return true
  }
  onBeforeRouteLeave(() => canLeaveEditor())
  const beforeEditClose = (done: () => void) => canLeaveEditor(done)
  const cancelDialog = () =>
    beforeEditClose(() => {
      dialogVisible.value = false
    })

  const resetEdit = () => {
    edit.reset()
    editId.value = undefined
    form.value = {}
    submitting.value = false
  }
  watch(
    dialogVisible,
    (visible) => {
      if (!visible) resetEdit()
    },
    { flush: 'sync' }
  )

  const pendingDownloads = new Map<string, ReturnType<typeof setTimeout>>()
  const revokeDownload = (url: string) => {
    clearTimeout(pendingDownloads.get(url))
    pendingDownloads.delete(url)
    URL.revokeObjectURL(url)
  }

  let confirming = false
  const cancelActions = () => {
    exportSeq++
    pendingDownloads.forEach((_, url) => revokeDownload(url))
    if (dialogVisible.value) dialogVisible.value = false
    else resetEdit()
    if (confirming) ElMessageBox.close()
    confirming = false
    removing.value = false
  }
  const clearQuery = () => {
    queryChecked.value = false
    Object.keys(query).forEach((key) => delete query[key])
  }

  async function downloadCsvSnapshot() {
    if (!tableReady.value || !canOperate.value || !rows.value.length || !checkQuery()) return
    if (JSON.stringify(checkedQuery.value.params) !== appliedQuery) {
      ElMessage.warning(onlineText('applyFirst'))
      return
    }
    const seq = ++exportSeq
    const id = tableId.value
    const current = () => seq === exportSeq && tableId.value === id && canOperate.value
    await nextTick()
    if (!current() || !checkQuery() || JSON.stringify(checkedQuery.value.params) !== appliedQuery)
      return
    try {
      const csv = buildOnlineCsv(listColumns.value, rows.value, formatCell)
      if (!csv) {
        ElMessage.warning(onlineText('noColumns'))
        return
      }
      const url = URL.createObjectURL(new Blob([csv], { type: 'text/csv;charset=utf-8' }))
      try {
        const link = document.createElement('a')
        link.href = url
        link.download = `page-${pagination.current}.csv`
        link.click()
      } finally {
        pendingDownloads.set(
          url,
          setTimeout(() => revokeDownload(url), 0)
        )
      }
    } catch {
      if (current()) ElMessage.error(onlineText('downloadFailed'))
    }
  }

  // 一次代次同时拥有表、列、分页数据以及从该页发起的所有操作。
  const load = async (refreshMeta = false) => {
    const id = tableId.value
    const cached = refreshMeta ? undefined : table.data.value?.columns
    cancelActions()
    pagination.total = 0
    if (id == null || id === '') {
      table.reset()
      return
    }
    const querySnapshot = { ...query }
    const paging = { pageNum: pagination.current, pageSize: pagination.size }
    let applied = '{}'
    await table.run(
      id,
      async (signal) => {
        let fields = cached
        if (!fields) {
          const meta = await fetchOnlineMeta(id)
          if (
            signal.aborted ||
            !Array.isArray(meta?.columns) ||
            (meta.table?.id != null && String(meta.table.id) !== String(id))
          ) {
            throw new Error('Invalid table metadata')
          }
          fields = meta.columns
        }
        const result = validateOnlineQuery(querySnapshot, fields.filter(isQueryColumn))
        if (!result.valid) throw new Error('Invalid query')
        applied = JSON.stringify(result.params)
        const page = await fetchOnlineData(id, { ...result.params, ...paging })
        if (!Array.isArray(page?.records)) throw new Error('Invalid table page')
        return { columns: fields, records: page.records, total: Number(page.totalRow ?? 0) }
      },
      {
        onSuccess: (page) => {
          appliedQuery = applied
          pagination.total = page.total
          const codes = page.columns.flatMap((c) =>
            c.htmlType === 'select' && c.dictType ? [c.dictType] : []
          )
          if (codes.length) void dictStore.ensure(codes)
        }
      }
    )
  }
  watch(
    tableId,
    () => {
      clearQuery()
      appliedQuery = '{}'
      Object.assign(pagination, { current: 1, size: 10, total: 0 })
      void load(true)
    },
    { flush: 'sync' }
  )
  const retryTable = () => load(true)
  const reload = () => {
    if (!canOperate.value || !checkQuery()) return
    pagination.current = 1
    return load()
  }
  const resetQuery = () => {
    if (!canOperate.value) return
    clearQuery()
    return reload()
  }
  const onPage = (page: number) => {
    if (!canOperate.value || !checkQuery()) return
    pagination.current = page
    return load()
  }
  const onSizeChange = (size: number) => {
    if (!canOperate.value || !checkQuery()) return
    pagination.size = size
    return reload()
  }

  const openEditor = (rowId?: Id) => {
    const id = tableId.value
    if (id == null || !canOperate.value) return
    resetEdit()
    editId.value = rowId
    dialogVisible.value = true
    return edit.run(
      id,
      async () => {
        if (rowId == null) return {}
        const record = await fetchOnlineDetail(id, rowId)
        if (
          !record ||
          typeof record !== 'object' ||
          Array.isArray(record) ||
          record.id == null ||
          String(record.id) !== String(rowId)
        )
          throw new Error('Invalid record')
        return cloneFormValue(record)
      },
      {
        onSuccess: (data) => {
          form.value = data
          editGuard.markClean()
        }
      }
    )
  }
  const openAdd = () => openEditor()
  const isCurrentRow = (row: Row): row is Row & { id: Id } =>
    canOperate.value &&
    rows.value.includes(row) &&
    (typeof row.id === 'number' || typeof row.id === 'string')
  const openEdit = (row: Row) => {
    if (isCurrentRow(row)) return openEditor(row.id)
  }
  const retryEdit = () => {
    if (dialogVisible.value && edit.status.value === 'error') return openEditor(editId.value)
  }

  const submit = async () => {
    const id = tableId.value
    const seq = table.seq.value
    const revision = edit.seq.value
    const rowId = editId.value
    const current = () => table.seq.value === seq && edit.seq.value === revision && editReady.value
    if (id == null || !canOperate.value || !current() || !formRef.value) return
    submitting.value = true
    try {
      if (!(await formRef.value.validate()) || !current()) return
      const payload = cloneFormValue(form.value)
      if (rowId != null) payload.id = rowId
      await fetchOnlineSave(id, payload)
      if (current()) await load()
    } catch {
      // 校验或保存失败时保留当前草稿。
    } finally {
      if (current()) submitting.value = false
    }
  }

  const remove = async (row: Row) => {
    const id = tableId.value
    if (id == null || !isCurrentRow(row) || dialogVisible.value) return
    const seq = table.seq.value
    const rowId = row.id
    const nameCol = listColumns.value[0]
    const name = nameCol ? row[nameCol.columnName] : ''
    removing.value = true
    confirming = true
    try {
      await ElMessageBox.confirm(
        name
          ? t('pages.system.onlineForm.removeConfirm', { name })
          : t('pages.system.onlineForm.removeConfirmPlain'),
        t('pages.system.onlineForm.removeTitle'),
        { type: 'warning' }
      )
      if (seq !== table.seq.value || !tableReady.value) return
      confirming = false
      await fetchOnlineRemove(id, [rowId])
      if (seq === table.seq.value) {
        removing.value = false
        await load()
      }
    } catch {
      // 取消或请求失败，当前表不变。
    } finally {
      if (seq === table.seq.value) {
        confirming = false
        removing.value = false
      }
    }
  }

  const loadCatalog = () =>
    catalog.run('forms', async () => {
      const result = await fetchOnlineForms()
      if (!Array.isArray(result)) throw new Error('Invalid forms')
      return result
    })
  onMounted(loadCatalog)
  onActivated(() => {
    if (catalog.status.value === 'idle') void loadCatalog()
    if (selected.value && table.status.value === 'idle') void load(true)
  })
  onDeactivated(() => {
    cancelActions()
    table.reset()
    pagination.total = 0
  })
  onBeforeUnmount(cancelActions)
</script>

<style scoped>
  .online-toolbar {
    margin-bottom: 0;
  }

  @media (width <= 480px) {
    .online-toolbar,
    .online-toolbar .art-page-toolbar__left {
      flex-wrap: wrap;
      min-width: 0;
    }
  }

  .online-filter {
    display: flex;
    flex-wrap: wrap;
    gap: 4px 8px;
    align-items: center;
    max-width: 100%;
  }

  .online-filter-error {
    flex-basis: 100%;
    font-size: 12px;
    color: var(--el-color-danger);
  }

  .online-toolbar .art-page-toolbar__right {
    flex-wrap: wrap;
    gap: 8px;
  }

  .online-toolbar .art-page-toolbar__right :deep(.el-button + .el-button) {
    margin-left: 0;
  }

  .online-label {
    font-size: 13px;
    color: var(--art-gray-600);
  }

  /* 表格自由增长：卡片体改 flex 列布局 + 表格壳 flex:1 定高，
     表格 height="100%" 内部滚动，防矮视口下行与分页器被 .el-card__body 裁切不可达 */
  .art-table-card :deep(.el-card__body) {
    display: flex;
    flex-direction: column;
  }

  .online-empty {
    flex: 1;
  }

  .online-table-wrap {
    flex: 1;
    min-height: 0;
    margin-top: 12px;
  }

  .online-pager {
    flex-shrink: 0;
    margin-top: 12px;
    text-align: right;
  }
</style>

<!-- 编辑弹窗内容 teleport 到 body，字段数不定：非 scoped 类限定滚动（同 track-app-dialog 范式），防矮视口截断 -->
<style>
  .online-form-dialog .el-dialog__body {
    max-height: 72vh;
    overflow-y: auto;
  }
</style>
