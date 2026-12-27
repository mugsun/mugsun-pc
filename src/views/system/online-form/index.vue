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
            style="width: 220px"
            @change="onSelect"
          >
            <ElOption
              v-for="f in forms"
              :key="f.id"
              :label="f.functionName || f.tableName"
              :value="f.id"
            />
          </ElSelect>
          <template v-for="col in queryColumns" :key="col.columnName">
            <span class="online-label">{{ col.columnComment || col.javaField }}</span>
            <!-- 查询控件按列类型渲染：数值/日期时间/字典下拉/文本 -->
            <ElInputNumber
              v-if="col.htmlType === 'number'"
              v-model="query[col.columnName]"
              :controls="false"
              :placeholder="col.columnComment || col.javaField"
              style="width: 150px"
            />
            <ElDatePicker
              v-else-if="col.htmlType === 'datetime'"
              v-model="query[col.columnName]"
              type="datetime"
              value-format="YYYY-MM-DD HH:mm:ss"
              :placeholder="col.columnComment || col.javaField"
              style="width: 190px"
            />
            <ElSelect
              v-else-if="col.htmlType === 'select' && col.dictType"
              v-model="query[col.columnName]"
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
              v-model="query[col.columnName]"
              :placeholder="col.columnComment || col.javaField"
              style="width: 150px"
              clearable
            />
          </template>
          <ElButton data-gate-action="query" v-if="tableId" type="primary" plain @click="reload"
            ><ArtSvgIcon icon="ri:search-line" class="btn-icon" />{{
              $t('table.searchBar.search')
            }}</ElButton
          >
          <ElButton data-gate-action="query" v-if="tableId" @click="resetQuery">{{
            $t('table.searchBar.reset')
          }}</ElButton>
        </div>
        <div v-if="tableId" class="art-page-toolbar__right">
          <ElButton
            data-gate-action="create"
            v-perm="'sys:online:edit'"
            type="primary"
            @click="openAdd"
            ><ArtSvgIcon icon="ri:add-line" class="btn-icon" />{{
              $t('pages.system.onlineForm.add')
            }}</ElButton
          >
        </div>
      </div>

      <!-- 未选表单时无列可渲（只剩孤立「#」表头），以居中空态替代表格 -->
      <ArtEmptyState
        scene="empty-data"
        v-if="!tableId"
        class="online-empty"
        :description="$t('pages.system.onlineForm.emptyDesc')"
      />
      <!-- 表格自由增长：包一层 flex:1 定高壳内部滚动，分页器固定在壳外，防矮视口裁切 -->
      <div v-else class="online-table-wrap">
        <ElTable :data="rows" height="100%" v-loading="loading">
          <template #empty>
            <ArtEmptyState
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
            v-if="tableId"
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
                @click="remove(row)"
                ><ArtSvgIcon icon="ri:delete-bin-line" class="btn-icon" />{{
                  $t('pages.system.onlineForm.remove')
                }}</ElButton
              >
            </template>
          </ElTableColumn>
        </ElTable>
      </div>
      <div v-if="tableId && pagination.total > 0" class="online-pager">
        <ElPagination
          v-model:current-page="pagination.current"
          v-model:page-size="pagination.size"
          background
          :page-sizes="[10, 20, 50, 100]"
          layout="total, sizes, prev, pager, next"
          :total="pagination.total"
          @current-change="onPage"
          @size-change="onSizeChange"
        />
      </div>

      <ElDialog
        v-if="dialogVisible"
        v-model="dialogVisible"
        :title="form.id ? $t('pages.system.onlineForm.edit') : $t('pages.system.onlineForm.add')"
        width="min(560px, 94vw)"
        align-center
        destroy-on-close
        class="online-form-dialog"
        @closed="dialogVisible = false"
        :close-on-click-modal="false"
      >
        <ElForm ref="formRef" :model="form" :rules="formRules" :label-width="formLabelWidth">
          <ElFormItem
            v-for="col in formColumns"
            :key="col.columnName"
            :label="col.columnComment || col.javaField"
            :prop="col.columnName"
            :required="col.isRequired === 1"
          >
            <ElInput
              v-if="col.htmlType === 'textarea'"
              v-model="form[col.columnName]"
              type="textarea"
              :rows="3"
            />
            <ElInputNumber
              v-else-if="col.htmlType === 'number'"
              v-model="form[col.columnName]"
              :controls="false"
              style="width: 100%"
            />
            <ElDatePicker
              v-else-if="col.htmlType === 'datetime'"
              v-model="form[col.columnName]"
              type="datetime"
              value-format="YYYY-MM-DD HH:mm:ss"
              style="width: 100%"
            />
            <ElSwitch
              v-else-if="col.htmlType === 'switch'"
              v-model="form[col.columnName]"
              :active-value="1"
              :inactive-value="0"
            />
            <ElSelect
              v-else-if="col.htmlType === 'select' && col.dictType"
              v-model="form[col.columnName]"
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
              v-model="form[col.columnName]"
              :placeholder="
                $t('pages.system.onlineForm.noDictPlaceholder', {
                  name: col.columnComment || col.javaField
                })
              "
            />
            <ElInput v-else v-model="form[col.columnName]" />
          </ElFormItem>
        </ElForm>
        <template #footer>
          <ElButton data-gate-ignore="shell" @click="dialogVisible = false">{{
            $t('common.cancel')
          }}</ElButton>
          <ElButton data-gate-action="edit" type="primary" :loading="submitting" @click="submit">{{
            $t('table.form.submit')
          }}</ElButton>
        </template>
      </ElDialog>
    </ElCard>
  </div>
</template>

<script setup lang="ts">
  import ArtEmptyState from '@/components/core/others/art-empty-state/index.vue'
  import { ref, reactive, computed, onMounted, onDeactivated } from 'vue'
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
  let selectSeq = 0
  let loadSeq = 0

  const dictStore = useDictStore()

  const forms = ref<any[]>([])
  const tableId = ref<any>(null)
  const columns = ref<any[]>([])
  const rows = ref<any[]>([])
  const loading = ref(false)
  const query = reactive<Record<string, any>>({})
  const pagination = reactive({ current: 1, size: 10, total: 0 })
  const dialogVisible = ref(false)
  const form = ref<Record<string, any>>({})
  const formRef = ref<FormInstance>()

  const isOne = (v: any): boolean => v === 1
  const queryColumns = computed(() => columns.value.filter((c) => isOne(c.isQuery)))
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
            message: `${label}不能为空`,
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
  const dictOptions = (dictType?: string): Array<{ label: string; value: any }> =>
    dictType
      ? dictStore.getItems(dictType).map((it: any) => ({ label: it.dictValue, value: it.dictKey }))
      : []

  const isDateCol = (col: any): boolean =>
    col.htmlType === 'datetime' || /(time|date|at)$/i.test(String(col.columnName || ''))

  const isCodeCol = (col: any): boolean =>
    /(code|key|path|url|uri|id)$/i.test(String(col.columnName || ''))

  const colMinWidth = (col: any): number => {
    if (isDateCol(col)) return 176
    if (isCodeCol(col)) return 150
    return 140
  }

  const colClassName = (col: any): string => {
    if (isDateCol(col)) return 'tabular-nums'
    if (isCodeCol(col)) return 'font-mono-code'
    if (col.htmlType === 'number') return 'tabular-nums'
    return ''
  }

  const formatCell = (row: Record<string, any>, col: any): string => {
    const v = row[col.columnName]
    if (v == null || v === '') return ''
    if (col.htmlType === 'datetime' || /time$/i.test(col.columnName)) {
      return formatTableTime(v) || String(v)
    }
    return String(v)
  }

  const closeDialogs = (): void => {
    dialogVisible.value = false
    ElMessageBox.close()
  }

  // 切换表单：重取元数据（改配置即时生效、零发布）
  const onSelect = async (): Promise<void> => {
    const seq = ++selectSeq
    try {
      const meta = await fetchOnlineMeta(tableId.value)
      if (seq !== selectSeq) return
      columns.value = meta?.columns || []
      // select 控件按元数据 dictType 拉取字典项（按需加载，store 并发去重）
      const dictCodes = columns.value
        .filter((c) => c.htmlType === 'select' && c.dictType)
        .map((c) => c.dictType)
      if (dictCodes.length) dictStore.ensure(dictCodes)
      Object.keys(query).forEach((k) => delete query[k])
      pagination.current = 1
      await load()
    } catch {
      /* http 拦截器已弹错 */
    }
  }

  const load = async (): Promise<void> => {
    if (!tableId.value) return
    const seq = ++loadSeq
    loading.value = true
    try {
      const res: any = await fetchOnlineData(tableId.value, {
        pageNum: pagination.current,
        pageSize: pagination.size,
        ...query
      })
      if (seq !== loadSeq) return
      rows.value = res?.records || []
      pagination.total = Number(res?.totalRow || 0)
    } catch {
      /* http 拦截器已弹错 */
    } finally {
      if (seq === loadSeq) loading.value = false
    }
  }

  const reload = (): void => {
    pagination.current = 1
    load()
  }
  const resetQuery = (): void => {
    Object.keys(query).forEach((k) => delete query[k])
    pagination.current = 1
    load()
  }
  const onPage = (p: number): void => {
    pagination.current = p
    load()
  }
  const onSizeChange = (): void => {
    pagination.current = 1
    load()
  }

  const openAdd = (): void => {
    form.value = {}
    dialogVisible.value = true
  }

  const openEdit = async (row: any): Promise<void> => {
    try {
      const d: any = await fetchOnlineDetail(tableId.value, row.id)
      form.value = { ...d }
      dialogVisible.value = true
    } catch {
      /* http 拦截器已弹错 */
    }
  }

  const submitting = ref(false)

  const submit = async (): Promise<void> => {
    if (formRef.value) {
      const ok = await formRef.value.validate().catch(() => false)
      if (!ok) return
    }
    submitting.value = true
    try {
      await fetchOnlineSave(tableId.value, form.value)
      dialogVisible.value = false
      await load()
    } catch {
      /* http 拦截器已弹错 */
    } finally {
      submitting.value = false
    }
  }

  const remove = async (row: any): Promise<void> => {
    const nameCol = listColumns.value[0]
    const name = nameCol ? row[nameCol.columnName] : ''
    try {
      await ElMessageBox.confirm(
        name
          ? t('pages.system.onlineForm.removeConfirm', { name })
          : t('pages.system.onlineForm.removeConfirmPlain'),
        t('pages.system.onlineForm.removeTitle'),
        { type: 'warning' }
      )
    } catch {
      return
    }
    try {
      await fetchOnlineRemove(tableId.value, [row.id])
      await load()
    } catch {
      /* http 拦截器已弹错 */
    }
  }

  onMounted(async () => {
    try {
      forms.value = (await fetchOnlineForms()) || []
    } catch {
      /* http 拦截器已弹错 */
    }
  })
  onDeactivated(closeDialogs)
</script>

<style scoped>
  .online-toolbar {
    margin-bottom: 0;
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
