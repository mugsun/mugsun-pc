<!-- 低代码表单：设计（form-create 设计器）→ 保存 schema → 运行时渲染填报 → 数据落库 -->
<template>
  <div class="form-page art-full-height">
    <ElCard class="art-table-card">
      <div class="form-toolbar">
        <ElInput
          v-model="keyword"
          clearable
          class="form-keyword"
          :placeholder="$t('pages.system.formDesigner.searchPlaceholder')"
          @keyup.enter="handleSearch"
          @clear="handleSearch"
        />
        <ElButton data-gate-action="query" @click="handleSearch"
          ><ArtSvgIcon icon="ri:search-line" class="btn-icon" />{{
            $t('pages.system.formDesigner.search')
          }}</ElButton
        >
        <ElButton data-gate-action="query" @click="handleReset">{{
          $t('table.searchBar.reset')
        }}</ElButton>
        <ElButton
          data-gate-action="create"
          v-perm="'sys:form:save'"
          type="primary"
          @click="showCreate"
          ><ArtSvgIcon icon="ri:add-line" class="btn-icon" />{{
            $t('pages.system.formDesigner.createForm')
          }}</ElButton
        >
      </div>

      <!-- 表格自由增长：包一层 flex:1 定高壳内部滚动，防矮视口裁切 -->
      <div class="form-table-wrap">
        <ElTable :data="tableData" height="100%" v-loading="loading">
          <template #empty>
            <span v-if="!loading">{{
              keyword.trim()
                ? $t('pages.system.formDesigner.emptySearch')
                : $t('pages.system.formDesigner.emptyList')
            }}</span>
          </template>
          <ElTableColumn
            type="index"
            :label="$t('table.column.index')"
            width="64"
            :fixed="fixedLeft"
          />
          <ElTableColumn
            prop="name"
            :label="$t('pages.system.formDesigner.formName')"
            min-width="150"
            show-overflow-tooltip
            :fixed="fixedLeft"
          />
          <ElTableColumn
            prop="formKey"
            :label="$t('pages.system.formDesigner.formKey')"
            min-width="150"
            class-name="font-mono-code"
            show-overflow-tooltip
          />
          <ElTableColumn :label="$t('pages.system.formDesigner.status')" width="96">
            <template #default="{ row }">
              <ElTag :type="row.status === 1 ? 'success' : 'info'">
                {{
                  row.status === 1
                    ? $t('pages.system.formDesigner.enable')
                    : $t('pages.system.formDesigner.disable')
                }}
              </ElTag>
            </template>
          </ElTableColumn>
          <ElTableColumn
            prop="remark"
            :label="$t('pages.system.formDesigner.remark')"
            min-width="160"
            show-overflow-tooltip
          />
          <ElTableColumn
            :label="$t('pages.system.formDesigner.colOperation')"
            width="216"
            :fixed="fixedRight"
          >
            <template #default="{ row }">
              <div class="op-actions">
                <ElButton
                  data-gate-action="edit"
                  v-perm="'sys:form:save'"
                  link
                  type="primary"
                  @click="openDesigner(row)"
                  ><ArtSvgIcon icon="ri:edit-line" class="btn-icon" />{{
                    $t('pages.system.formDesigner.design')
                  }}</ElButton
                >
                <ElButton data-gate-action="edit" link type="success" @click="openFill(row)"
                  ><ArtSvgIcon icon="ri:draft-line" class="btn-icon" />{{
                    $t('pages.system.formDesigner.fill')
                  }}</ElButton
                >
                <ArtButtonMore
                  :list="moreActions"
                  :text="$t('common.more')"
                  @click="(item) => handleMoreAction(item, row)"
                />
              </div>
            </template>
          </ElTableColumn>
        </ElTable>
      </div>
      <div v-if="pagination.total > 0" class="form-pager">
        <ElPagination
          v-model:current-page="pagination.current"
          v-model:page-size="pagination.size"
          background
          :page-sizes="[10, 20, 50, 100]"
          layout="total, sizes, prev, pager, next"
          :total="pagination.total"
          @current-change="loadData"
          @size-change="handleSizeChange"
        />
      </div>
    </ElCard>

    <!-- 新建表单 -->
    <ElDialog
      v-model="createVisible"
      :title="$t('pages.system.formDesigner.createForm')"
      width="min(500px, 94vw)"
      align-center
      destroy-on-close
      :close-on-click-modal="false"
    >
      <ElForm
        v-if="createVisible"
        ref="createRef"
        :model="createForm"
        :rules="createRules"
        :label-width="createLabelWidth"
      >
        <ElFormItem :label="$t('pages.system.formDesigner.formName')" prop="name">
          <ElInput
            v-model="createForm.name"
            :placeholder="$t('pages.system.formDesigner.formNamePlaceholder')"
          />
        </ElFormItem>
        <ElFormItem :label="$t('pages.system.formDesigner.formKey')" prop="formKey">
          <ElInput
            v-model="createForm.formKey"
            :placeholder="$t('pages.system.formDesigner.formKeyPlaceholder')"
          />
        </ElFormItem>
        <ElFormItem :label="$t('pages.system.formDesigner.remark')">
          <ElInput
            v-model="createForm.remark"
            type="textarea"
            :placeholder="$t('pages.system.formDesigner.remark')"
          />
        </ElFormItem>
      </ElForm>
      <template #footer>
        <ElButton data-gate-ignore="shell" @click="createVisible = false">{{
          $t('common.cancel')
        }}</ElButton>
        <ElButton data-gate-action="create" type="primary" :loading="creating" @click="submitCreate"
          ><ArtSvgIcon icon="ri:add-line" class="btn-icon" />{{
            $t('pages.system.formDesigner.createAndDesign')
          }}</ElButton
        >
      </template>
    </ElDialog>

    <!-- 设计器 -->
    <ElDialog
      v-model="designerVisible"
      :title="$t('pages.system.formDesigner.designerTitle', { name: designTarget?.name || '' })"
      fullscreen
      class="fd-designer-dialog"
      :destroy-on-close="true"
      :close-on-click-modal="false"
    >
      <ElAlert
        v-if="design.status.value === 'error'"
        type="error"
        :closable="false"
        :title="$t('common.session.loadFailed')"
      >
        <ElButton data-gate-action="query" type="primary" link @click="retryDesign">{{
          $t('common.session.retry')
        }}</ElButton>
      </ElAlert>
      <div
        v-else
        class="fc-designer-scroll"
        v-loading="design.status.value === 'loading' || designSaving"
        :inert="!designReady"
      >
        <ElAlert
          v-if="designConflict"
          type="warning"
          :closable="false"
          :title="$t('common.session.changed')"
        />
        <FcDesigner
          v-if="designerVisible"
          :key="design.seq.value"
          ref="designerRef"
          :config="designerConfig"
          class="fc-designer-inner"
          height="100%"
        />
      </div>
      <template #footer>
        <ElButton data-gate-ignore="shell" @click="designerVisible = false">{{
          $t('common.cancel')
        }}</ElButton>
        <ElButton
          data-gate-action="edit"
          type="primary"
          :loading="designSaving"
          :disabled="!designReady"
          @click="saveDesign"
          >{{ $t('pages.system.formDesigner.saveDesign') }}</ElButton
        >
      </template>
    </ElDialog>

    <!-- 填报（运行时渲染） -->
    <ElDialog
      v-model="fillVisible"
      :title="$t('pages.system.formDesigner.fillTitle', { name: fillTarget?.name || '' })"
      width="min(720px, 94vw)"
      align-center
      class="form-fill-dialog"
      :destroy-on-close="true"
      :close-on-click-modal="false"
    >
      <ElAlert
        v-if="fill.status.value === 'error'"
        type="error"
        :closable="false"
        :title="$t('common.session.loadFailed')"
      >
        <ElButton data-gate-action="query" type="primary" link @click="retryFill">{{
          $t('common.session.retry')
        }}</ElButton>
      </ElAlert>
      <ElSkeleton v-else-if="fill.status.value === 'loading'" animated :rows="4" />
      <template v-else-if="fillVisible && fill.data.value">
        <div v-if="!fill.data.value.schema" class="form-empty">{{
          $t('pages.system.formDesigner.fillEmpty')
        }}</div>
        <div v-else v-loading="fillSubmitting" :inert="fillSubmitting">
          <FormCreate
            :key="fill.seq.value"
            :rule="fill.data.value.rule"
            :option="fill.data.value.option"
            @submit="fill.data.value.submit"
          />
        </div>
      </template>
    </ElDialog>

    <!-- 填报记录 -->
    <ElDialog
      v-model="recordsVisible"
      :title="$t('pages.system.formDesigner.recordsTitle', { name: recordsTarget?.name || '' })"
      width="min(720px, 94vw)"
      align-center
      destroy-on-close
      :close-on-click-modal="false"
    >
      <ElAlert
        v-if="recordPage.status.value === 'error'"
        type="error"
        :closable="false"
        :title="$t('common.session.loadFailed')"
      >
        <ElButton data-gate-action="query" type="primary" link @click="loadRecords">{{
          $t('common.session.retry')
        }}</ElButton>
      </ElAlert>
      <ElTable
        v-else-if="recordsVisible"
        v-loading="recordsLoading"
        :data="records"
        max-height="420"
      >
        <template #empty>
          <span>{{ $t('pages.system.formDesigner.emptyRecords') }}</span>
        </template>
        <ElTableColumn type="index" :label="$t('table.column.index')" width="64" />
        <ElTableColumn :label="$t('pages.system.formDesigner.recordData')" min-width="320">
          <template #default="{ row }">
            <pre class="art-code-pre form-data-cell">{{ prettyData(row.formData) }}</pre>
          </template>
        </ElTableColumn>
        <ElTableColumn
          :label="$t('pages.system.formDesigner.submitter')"
          width="140"
          show-overflow-tooltip
        >
          <template #default="{ row }">{{ row.submitterName || row.submitter || '-' }}</template>
        </ElTableColumn>
        <ElTableColumn
          prop="createTime"
          :label="$t('pages.system.formDesigner.time')"
          width="176"
          class-name="tabular-nums"
          :formatter="(_, __, v) => formatTableTime(v)"
        />
      </ElTable>
      <div v-if="recordsPagination.total > 0" class="form-pager">
        <ElPagination
          v-model:current-page="recordsPagination.current"
          v-model:page-size="recordsPagination.size"
          background
          :page-sizes="[10, 20, 50, 100]"
          layout="total, sizes, prev, pager, next"
          :total="recordsPagination.total"
          @current-change="loadRecords"
          @size-change="handleRecordsSizeChange"
        />
      </div>
    </ElDialog>
  </div>
</template>

<script setup lang="ts">
  import {
    computed,
    nextTick,
    onDeactivated,
    onMounted,
    onBeforeUnmount,
    reactive,
    ref,
    shallowRef,
    watch
  } from 'vue'
  import { useAsyncSession } from '@/hooks/core/useAsyncSession'
  import { cloneFormValue } from '@/utils/form/deepClone'
  import { useWindowSize } from '@vueuse/core'
  import type { FormInstance, FormRules } from 'element-plus'
  import { ElMessage, ElMessageBox } from 'element-plus'
  import formCreate from '@form-create/element-ui'
  import { useFcDesigner } from '@/plugins/form-create'
  import {
    fetchFormPage,
    fetchFormDetail,
    fetchSubmitForm,
    fetchRemoveForm,
    fetchSubmitFormData,
    fetchFormData
  } from '@/api/form'
  import ArtButtonMore, {
    type ButtonMoreItem
  } from '@/components/core/forms/art-button-more/index.vue'
  import { hasPerm } from '@/utils/permission'
  import { formatTableTime } from '@/utils/date'
  import { useI18n } from 'vue-i18n'

  defineOptions({ name: 'FormDesigner' })

  // 按需注册 form-create + FcDesigner（随本路由懒加载）
  useFcDesigner()

  const { t, locale } = useI18n()
  const { width: viewportWidth } = useWindowSize()
  const fixedLeft = computed(() => (viewportWidth.value >= 768 ? 'left' : false))
  const fixedRight = computed(() => (viewportWidth.value >= 768 ? 'right' : false))
  const createLabelWidth = computed(() => (locale.value === 'en' ? '108px' : '90px'))

  const moreActions = computed<ButtonMoreItem[]>(() => {
    const items: ButtonMoreItem[] = [
      {
        key: 'records',
        label: t('pages.system.formDesigner.records'),
        icon: 'ri:file-list-3-line'
      }
    ]
    if (hasPerm('sys:form:remove')) {
      items.push({
        key: 'remove',
        label: t('pages.system.formDesigner.remove'),
        icon: 'ri:delete-bin-line',
        color: 'var(--el-color-danger)'
      })
    }
    return items
  })

  const handleMoreAction = (item: ButtonMoreItem, row: any): void => {
    if (item.key === 'records') {
      void openRecords(row)
    } else if (item.key === 'remove') {
      remove(row)
    }
  }

  const tableData = ref<any[]>([])
  const loading = ref(true)
  const keyword = ref('')
  const pagination = reactive({ current: 1, size: 20, total: 0 })
  const designerConfig = { showAi: false }

  // 新建
  const createVisible = ref(false)
  const createRef = ref<FormInstance>()
  const createForm = reactive<Record<string, any>>({ name: '', formKey: '', remark: '' })
  const createRules = computed<FormRules>(() => ({
    name: [
      {
        required: true,
        message: t('pages.system.formDesigner.formNamePlaceholder'),
        trigger: 'blur'
      }
    ],
    formKey: [
      { required: true, message: t('pages.system.formDesigner.formKeyRequired'), trigger: 'blur' },
      {
        pattern: /^[a-zA-Z][a-zA-Z0-9_]*$/,
        message: t('pages.system.formDesigner.formKeyPattern'),
        trigger: 'blur'
      }
    ]
  }))

  interface FormTarget {
    id: string | number
    name: string
    formKey: string
    status?: number
    remark?: string
  }
  interface DesignerApi {
    setRule(rule: unknown[]): void
    setOption(option: Record<string, unknown>): void
    getJson(): string
    getOption(): Record<string, unknown>
  }
  const snapshot = ({ id = '', name = '', formKey = '', status, remark }: Partial<FormTarget>) =>
    Object.freeze({ id, name, formKey, status, remark })

  const readDefinition = async (target: FormTarget) => {
    if (target.id === '' || !target.formKey) throw new Error('Missing form identity')
    const detail = await fetchFormDetail(target.id)
    if (
      !target.formKey ||
      !detail ||
      typeof detail !== 'object' ||
      Array.isArray(detail) ||
      (detail.id != null && String(detail.id) !== String(target.id)) ||
      (detail.formKey != null && detail.formKey !== target.formKey) ||
      (!('formSchema' in detail) && detail.id == null && !detail.formKey)
    ) {
      throw new Error('Invalid form identity')
    }
    const schema: unknown = detail.formSchema ?? ''
    const config: unknown = detail.formOption ?? ''
    if (typeof schema !== 'string' || typeof config !== 'string')
      throw new Error('Invalid definition')
    return { target, schema, config }
  }
  const parseDefinition = async (target: FormTarget) => {
    const source = await readDefinition(target)
    const { schema, config } = source
    const rule: unknown = schema ? formCreate.parseJson(schema) : []
    const option: unknown = config ? JSON.parse(config) : {}
    if (
      !Array.isArray(rule) ||
      (schema && !Array.isArray(JSON.parse(schema))) ||
      !option ||
      typeof option !== 'object' ||
      Array.isArray(option)
    )
      throw new Error('Invalid form')
    return { ...source, rule, option: option as Record<string, unknown> }
  }
  type Definition = Awaited<ReturnType<typeof parseDefinition>>
  const designerVisible = ref(false)
  const designerRef = shallowRef<DesignerApi>()
  const designTarget = shallowRef<FormTarget>()
  const design = useAsyncSession<Definition, FormTarget['id']>()
  const designSaving = ref(false)
  const designConflict = ref(false)
  const designReady = computed(
    () =>
      designerVisible.value &&
      design.status.value === 'ready' &&
      design.data.value?.target === designTarget.value &&
      !designSaving.value &&
      !designConflict.value
  )

  const fillVisible = ref(false)
  const fillTarget = shallowRef<FormTarget>()
  const fillSubmitting = ref(false)
  const fill = useAsyncSession<
    Definition & { submit: (data: Record<string, unknown>) => Promise<void> },
    FormTarget['id']
  >()

  const recordsVisible = ref(false)
  const recordsTarget = shallowRef<FormTarget>()
  const recordPage = useAsyncSession<{ records: Record<string, unknown>[]; total: number }>()
  const recordsLoading = computed(() => recordPage.status.value === 'loading')
  const records = computed(() => recordPage.data.value?.records ?? [])
  const recordsPagination = reactive({ current: 1, size: 20, total: 0 })

  watch(
    designerVisible,
    (visible) => {
      if (visible) return
      design.reset()
      designTarget.value = undefined
      designSaving.value = designConflict.value = false
    },
    { flush: 'sync' }
  )
  watch(
    fillVisible,
    (visible) => {
      if (visible) return
      fill.reset()
      fillTarget.value = undefined
      fillSubmitting.value = false
    },
    { flush: 'sync' }
  )
  watch(
    recordsVisible,
    (visible) => {
      if (visible) return
      recordPage.reset()
      recordsTarget.value = undefined
      recordsPagination.total = 0
    },
    { flush: 'sync' }
  )
  let createSeq = 0
  let listSeq = 0
  const loadData = async (): Promise<void> => {
    const seq = ++listSeq
    loading.value = true
    try {
      const resp = await fetchFormPage({
        pageNum: pagination.current,
        pageSize: pagination.size,
        name: keyword.value.trim() || undefined
      })
      if (seq !== listSeq) return
      tableData.value = resp?.records ?? []
      pagination.total = Number(resp?.totalRow ?? 0)
    } catch {
      /* http 拦截器已弹错 */
    } finally {
      if (seq === listSeq) loading.value = false
    }
  }

  const handleSearch = (): void => {
    pagination.current = 1
    loadData()
  }

  const handleReset = (): void => {
    keyword.value = ''
    pagination.current = 1
    loadData()
  }

  const handleSizeChange = (): void => {
    pagination.current = 1
    loadData()
  }

  onMounted(loadData)

  const closeDialogs = (): void => {
    createVisible.value = false
    designerVisible.value = false
    fillVisible.value = false
    recordsVisible.value = false
    ElMessageBox.close()
  }

  const showCreate = (): void => {
    designerVisible.value = false
    fillVisible.value = false
    recordsVisible.value = false
    Object.assign(createForm, { name: '', formKey: '', remark: '' })
    createVisible.value = true
  }

  const creating = ref(false)

  watch(
    createVisible,
    () => {
      createSeq++
      creating.value = false
    },
    { flush: 'sync' }
  )
  onBeforeUnmount(() => {
    createSeq++
    listSeq++
  })
  const submitCreate = async (): Promise<void> => {
    if (!createVisible.value || !createRef.value || creating.value) return
    const seq = createSeq
    creating.value = true
    try {
      if (!(await createRef.value.validate()) || seq !== createSeq) return
      const data = { ...createForm, status: 1 }
      const key = createForm.formKey
      await fetchSubmitForm(data)
      if (seq !== createSeq) return
      pagination.current = 1
      await loadData()
      if (seq !== createSeq) return
      createVisible.value = false
      const row = tableData.value.find((f) => f.formKey === key)
      if (row) void openDesigner(row)
    } catch {
      // 校验和请求错误由表单与请求层展示。
    } finally {
      if (seq === createSeq) creating.value = false
    }
  }

  const openDesigner = (row: Partial<FormTarget>) => {
    createVisible.value = fillVisible.value = recordsVisible.value = false
    const target = snapshot(row)
    designTarget.value = target
    designSaving.value = designConflict.value = false
    designerVisible.value = true
    return design.run(target.id, async (signal) => {
      const definition = await parseDefinition(target)
      await nextTick()
      if (signal.aborted) return definition
      const editor = designerRef.value
      if (!editor) throw new Error('Missing designer')
      if (definition.schema) editor.setRule(definition.rule)
      if (definition.config) editor.setOption(definition.option)
      return definition
    })
  }
  const retryDesign = () => {
    if (designTarget.value) void openDesigner(designTarget.value)
  }

  const saveDesign = async (): Promise<void> => {
    const source = design.data.value
    const editor = designerRef.value
    if (!designReady.value || !source || !editor) return
    const seq = design.seq.value
    const { target } = source
    designSaving.value = true
    try {
      const formSchema = editor.getJson()
      const option = editor.getOption()
      let validSchema = false
      try {
        validSchema = Array.isArray(JSON.parse(formSchema))
      } catch {
        // 设计器序列化失败时保留当前内容。
      }
      if (!validSchema || !option || typeof option !== 'object' || Array.isArray(option)) {
        ElMessage.error(t('common.session.invalidForm'))
        return
      }
      const formOption = JSON.stringify(option)
      // 接口没有版本号，写入前用原始字符串比对，避免覆盖别处已更新的定义。
      const latest = await readDefinition(target)
      if (seq !== design.seq.value || editor !== designerRef.value) return
      if (source.schema !== latest.schema || source.config !== latest.config) {
        designConflict.value = true
        return
      }
      await fetchSubmitForm({ ...target, formSchema, formOption, status: target.status ?? 1 })
      if (seq !== design.seq.value) return
      designerVisible.value = false
      void loadData()
    } catch {
      // 保存失败保留设计器和草稿。
    } finally {
      if (seq === design.seq.value) designSaving.value = false
    }
  }

  const openFill = (row: Partial<FormTarget>) => {
    createVisible.value = designerVisible.value = recordsVisible.value = false
    const target = snapshot(row)
    fillTarget.value = target
    fillVisible.value = true
    fillSubmitting.value = false
    return fill.run(target.id, async () => {
      const seq = fill.seq.value
      const definition = await parseDefinition(target)
      definition.option.submitBtn ??= { show: true, innerText: t('table.form.submit') }
      // 事件处理器随规则一起创建，旧组件晚到的 submit 无法使用新表单键。
      const submit = async (data: Record<string, unknown>) => {
        if (
          !fillVisible.value ||
          seq !== fill.seq.value ||
          !definition.schema ||
          fill.status.value !== 'ready' ||
          fillTarget.value !== target ||
          fillSubmitting.value
        )
          return
        fillSubmitting.value = true
        try {
          await fetchSubmitFormData(target.formKey, cloneFormValue(data))
          if (seq === fill.seq.value) fillVisible.value = false
        } catch {
          // 失败后可再次提交当前草稿。
        } finally {
          if (seq === fill.seq.value) fillSubmitting.value = false
        }
      }
      return { ...definition, submit }
    })
  }
  const retryFill = () => {
    if (fillTarget.value) void openFill(fillTarget.value)
  }

  const loadRecords = async (): Promise<void> => {
    const target = recordsTarget.value
    if (!recordsVisible.value || !target) return
    const params = { pageNum: recordsPagination.current, pageSize: recordsPagination.size }
    recordsPagination.total = 0
    await recordPage.run(
      target.formKey,
      async () => {
        const page = await fetchFormData(target.formKey, params)
        if (!Array.isArray(page?.records)) throw new Error('Invalid records')
        return { records: page.records, total: Number(page.totalRow ?? 0) }
      },
      {
        onSuccess: (page) => {
          recordsPagination.total = page.total
        }
      }
    )
  }

  const handleRecordsSizeChange = (): void => {
    recordsPagination.current = 1
    loadRecords()
  }

  const openRecords = async (row: FormTarget): Promise<void> => {
    createVisible.value = false
    designerVisible.value = false
    fillVisible.value = false
    recordsTarget.value = snapshot(row)
    recordsPagination.current = 1
    recordsVisible.value = true
    await loadRecords()
  }

  const prettyData = (data: string): string => {
    try {
      return JSON.stringify(JSON.parse(data), null, 2)
    } catch {
      return data
    }
  }

  const remove = (row: any): void => {
    ElMessageBox.confirm(
      t('pages.system.formDesigner.removeConfirm', { name: row.name }),
      t('pages.system.formDesigner.removeTitle'),
      {
        confirmButtonText: t('common.confirm'),
        cancelButtonText: t('common.cancel'),
        type: 'warning'
      }
    )
      .then(async () => {
        await fetchRemoveForm(row.id)
        loadData()
      })
      .catch(() => {})
  }

  onDeactivated(closeDialogs)
</script>

<style lang="scss" scoped>
  .form-toolbar {
    display: flex;
    flex-shrink: 0;
    flex-wrap: wrap;
    gap: 8px;
    align-items: center;
    margin-bottom: 12px;
  }

  .form-toolbar :deep(.el-button + .el-button) {
    margin-left: 0;
  }

  .form-keyword {
    width: min(220px, 100%);
  }

  .form-pager {
    display: flex;
    flex-shrink: 0;
    justify-content: flex-end;
    margin-top: 12px;
  }

  .fc-designer-scroll {
    flex: 1;
    width: 100%;
    min-height: 0;
    overflow-x: auto;
  }

  @media (width <= 768px) {
    .fc-designer-inner {
      min-width: 960px;
    }
  }

  .form-empty {
    padding: 40px 0;
    color: var(--el-text-color-secondary);
    text-align: center;
  }

  .op-actions {
    display: inline-flex;
    gap: 4px;
    align-items: center;
  }

  .op-actions :deep(.el-button + .el-button) {
    margin-left: 0;
  }

  .form-data-cell {
    max-height: 160px;
    padding: 8px 10px;
    font-size: 12px;
  }

  /* 表格自由增长：卡片体改 flex 列布局 + 表格壳 flex:1 定高，
     表格 height="100%" 内部滚动，防矮视口下行被 .el-card__body 裁切不可达 */
  .art-table-card :deep(.el-card__body) {
    display: flex;
    flex-direction: column;
  }

  .form-table-wrap {
    flex: 1;
    min-height: 0;
  }

  /* 暗黑模式 @form-create/designer 完整深色覆盖：杜绝亮白画布与浅灰字渗漏 */
  html.dark .fc-designer-scroll {
    background-color: #0b0d12;
    border: 1px solid rgb(255 255 255 / 9%);
    border-radius: 6px;

    :deep(._fc-designer),
    :deep(.fc-designer) {
      --fc-tool-border-color: rgb(91 138 249 / 55%);

      color: #e2e8f0;
      background-color: #0b0d12;
    }

    :deep(._fc-l),
    :deep(._fc-m),
    :deep(._fc-r),
    :deep(._fc-l-menu) {
      color: #e2e8f0;
      background-color: #141720;
      border-color: rgb(255 255 255 / 9%);
    }

    :deep(._fc-l-menu) {
      border-top-color: rgb(255 255 255 / 9%);
      border-right-color: rgb(255 255 255 / 9%);
    }

    :deep(._fc-l-menu-form) {
      border-bottom-color: rgb(255 255 255 / 9%);
    }

    :deep(._fc-l-menu-item) {
      color: #94a3b8;

      &:hover,
      &.active {
        color: #5b8af9;
      }
    }

    :deep(._fc-l-tabs),
    :deep(._fc-r ._fc-r-tabs) {
      background-color: #141720;
      border-bottom-color: rgb(255 255 255 / 9%);
    }

    :deep(._fc-l-tab),
    :deep(._fc-r ._fc-r-tab) {
      color: #94a3b8;

      &.active {
        color: #5b8af9;
        border-bottom-color: #5b8af9;
      }
    }

    :deep(._fc-l-group) {
      background-color: #141720;
      border-color: rgb(255 255 255 / 9%);
      border-radius: 6px;
    }

    :deep(._fc-l-title) {
      color: #e2e8f0;
    }

    :deep(._fc-l-item) {
      color: #e2e8f0;
      background-color: #141720;

      &:hover {
        color: #fff;
        background-color: #2b5ae0;
      }
    }

    :deep(._fc-m .form-create ._fc-l-item) {
      color: #e2e8f0;
      background-color: #1b1f2b;
      border-color: rgb(255 255 255 / 18%);
    }

    :deep(._fc-l-label) {
      color: #e2e8f0;
    }

    :deep(._fc-l-info) {
      color: #94a3b8;
    }

    :deep(._fc-l-close),
    :deep(._fc-r-close),
    :deep(._fc-l-open),
    :deep(._fc-r-open) {
      color: #94a3b8;
      background-color: #1b1f2b;
      border: 1px solid rgb(255 255 255 / 9%);
    }

    :deep(._fc-m-tools) {
      color: #e2e8f0;
      background-color: #141720;
      border-color: rgb(255 255 255 / 9%);

      .line {
        background-color: rgb(255 255 255 / 12%);
      }

      ._fd-m-extend {
        color: #e2e8f0;
        background-color: #1b1f2b;
        border-color: rgb(255 255 255 / 12%);
      }

      .el-button--danger.is-plain {
        color: #fca5a5;
        background-color: rgb(239 68 68 / 16%);
        border-color: rgb(248 113 113 / 45%);

        &:hover,
        &:focus-visible {
          color: #fff;
          background-color: #dc2626;
          border-color: #dc2626;
        }
      }
    }

    :deep(._fc-m-tools-l .fc-icon) {
      color: #cbd5e1;

      &.active {
        color: #5b8af9;
      }

      &.disabled {
        color: #475569;
      }
    }

    :deep(._fc-m-con) {
      background-color: #0b0d12;
    }

    :deep(._fc-m-con > a[href*='form-create.com']) {
      filter: brightness(0.32);
    }

    :deep(._fc-m-drag),
    :deep(.draggable-drag),
    :deep(._fd-draggable-drag.drag-holder) {
      color: #e2e8f0;
      background-color: #141720;
    }

    :deep(._fd-tableFormColumn-drag.drag-holder),
    :deep(._fd-elTabPane-drag.drag-holder),
    :deep(._fd-group-drag.drag-holder),
    :deep(._fd-subForm-drag.drag-holder),
    :deep(._fd-elCard-drag.drag-holder),
    :deep(._fd-elCollapseItem-drag.drag-holder) {
      background-color: #1b1f2b;
    }

    :deep(._fd-draggable-drag.drag-holder::after),
    :deep(._fc-child-empty::after) {
      color: #64748b;
    }

    :deep(._fc-m-input-handle) {
      background-color: #1b1f2b;
      border: 1px solid rgb(255 255 255 / 9%);
      box-shadow: 0 4px 16px rgb(0 0 0 / 35%);
    }

    :deep(._fc-r) {
      --el-color-primary: #5b8af9;
    }

    :deep(._fc-r .el-tabs__nav-wrap::after) {
      background-color: rgb(255 255 255 / 9%);
    }

    :deep(._fc-l .el-tree) {
      color: #e2e8f0;
      background-color: transparent;
    }

    :deep(._fc-tree-node.active),
    :deep(._fc-tree-node.active .icon-more) {
      color: #93c5fd;
    }

    :deep(._fc-l .el-tree-node.is-current > .el-tree-node__content) {
      color: #93c5fd;
      background-color: rgb(59 130 246 / 14%);
      border-radius: 4px;
    }

    :deep(._fc-l .el-tree-node__content:hover) {
      background-color: rgb(255 255 255 / 6%);
    }

    :deep(._fd-struct .el-button) {
      color: #93c5fd;
      background-color: rgb(59 130 246 / 14%);
      border-color: rgb(96 165 250 / 48%);

      &:hover,
      &:focus-visible {
        color: #bfdbfe;
        background-color: rgb(59 130 246 / 24%);
        border-color: #93c5fd;
      }
    }

    :deep(._fc-r-title),
    :deep(._fc-r .el-form-item__label),
    :deep(._fc-m-drag .el-form-item__label),
    :deep(._fc-l .el-tree-node__label),
    :deep(._fc-l .el-tree-node__content > .el-tree-node__expand-icon),
    :deep(._fd-tree-node__expand),
    :deep(._fd-ci-label),
    :deep(._fc-json-preview),
    :deep(._fd-ai-name) {
      color: #e2e8f0;
    }

    :deep(._fc-r-tools-close),
    :deep(._fc-r-name-input .el-input-group__append),
    :deep(._fd-config-item),
    :deep(.fc-configured),
    :deep(._fd-ai-welcome) {
      color: #94a3b8;
    }

    :deep(._fc-r-sub > ._fd-config-item > ._fd-ci-head::before) {
      background-color: #94a3b8;
    }

    :deep(._fd-ci-append),
    :deep(._fd-validate-title > div > span) {
      color: #e2e8f0;
      background-color: #1b1f2b;
    }

    :deep(._fd-validate-item) {
      border-bottom-color: rgb(255 255 255 / 9%);
    }

    :deep(._fd-table-form) {
      background-color: #141720;
      border-color: rgb(255 255 255 / 9%);
    }

    :deep(._fd-tf-title),
    :deep(._fc-table-form tr > th),
    :deep(._fc-table-form td) {
      border-color: rgb(255 255 255 / 9%);
    }

    :deep(._fd-ai-panel),
    :deep(._fd-ai-header) {
      color: #e2e8f0;
      background-color: #141720;
      border-bottom-color: rgb(255 255 255 / 9%);
    }

    :deep(._fd-ai-content) {
      background-color: #141720;
    }

    :deep(._fd-ai-welcome h3),
    :deep(._fd-ai-suggestions-header span) {
      color: #f1f5f9;
    }

    :deep(._fd-ai-welcome p),
    :deep(._fd-ai-refresh-btn),
    :deep(._fd-ai-action-btn) {
      color: #94a3b8;
    }

    :deep(._fd-ai-refresh-btn:hover),
    :deep(._fd-ai-action-btn:hover) {
      color: #f1f5f9;
      background-color: #1b1f2b;
    }

    :deep(._fd-ai-welcome-icon) {
      background-color: #1b1f2b;
      border: 1px solid rgb(255 255 255 / 10%);
      border-radius: 16px;
    }

    :deep(._fd-ai-suggestion-item) {
      color: #f1f5f9;
      background-color: #1b1f2b;
      border-color: rgb(255 255 255 / 10%);

      &:hover {
        background-color: #242938;
        border-color: #5b8af9;
      }
    }

    :deep(._fd-ai-input) {
      background-color: #141720;
      border-top: 1px solid rgb(255 255 255 / 9%);
    }

    :deep(._fd-ai-input-container) {
      background-color: #1b1f2b;
      border-color: rgb(255 255 255 / 12%);
    }

    :deep(._fd-ai-input-field) {
      color: #f1f5f9;

      &::placeholder {
        color: #94a3b8;
      }
    }

    :deep(.CodeMirror),
    :deep(.CodeMirror.cm-s-default) {
      color: #e2e8f0;
      background-color: #0b0d12;
    }

    :deep(.CodeMirror-scroll) {
      color: #e2e8f0;
      caret-color: #e2e8f0;
      background-color: #0b0d12;
    }

    :deep(.CodeMirror-scrollbar-filler),
    :deep(.CodeMirror-gutter-filler) {
      background-color: #0b0d12;
    }

    :deep(.CodeMirror-gutters) {
      background-color: #141720;
      border-right-color: rgb(255 255 255 / 9%);
    }

    :deep(.CodeMirror-linenumber) {
      color: #64748b;
    }

    :deep(.CodeMirror-cursor) {
      border-left-color: #e2e8f0;
    }

    :deep(.CodeMirror-activeline-background) {
      background: rgb(91 138 249 / 12%);
    }

    :deep(.CodeMirror-selected) {
      background: rgb(91 138 249 / 28%);
    }

    :deep(.cm-s-default .cm-property),
    :deep(.cm-s-default .cm-attribute) {
      color: #79c0ff;
    }

    :deep(.cm-s-default .cm-string),
    :deep(.cm-s-default .cm-string-2) {
      color: #a5d6ff;
    }

    :deep(.cm-s-default .cm-atom),
    :deep(.cm-s-default .cm-number) {
      color: #ffa657;
    }

    :deep(.cm-s-default .cm-keyword),
    :deep(.cm-s-default .cm-builtin) {
      color: #ff7b72;
    }

    :deep(.cm-s-default .cm-def),
    :deep(.cm-s-default .cm-variable-2),
    :deep(.cm-s-default .cm-type),
    :deep(.cm-s-default .cm-variable-3) {
      color: #7ee787;
    }

    :deep(.cm-s-default .cm-comment) {
      color: #8b949e;
    }

    :deep(.cm-s-default .cm-bracket),
    :deep(.cm-s-default .cm-operator) {
      color: #cbd5e1;
    }

    :deep(.el-input__wrapper),
    :deep(.el-textarea__inner),
    :deep(.el-select__wrapper) {
      color: #e2e8f0;
      background-color: #1b1f2b;
      box-shadow: 0 0 0 1px rgb(255 255 255 / 12%) inset;
    }

    :deep(.el-input__inner) {
      color: #e2e8f0;
    }

    :deep(.el-input.is-disabled .el-input__wrapper) {
      background-color: #181c26;
      box-shadow: 0 0 0 1px rgb(255 255 255 / 12%) inset;
    }

    :deep(.el-input.is-disabled .el-input__inner) {
      color: #cbd5e1;
      -webkit-text-fill-color: #cbd5e1;
    }

    :deep(.el-input-number__decrease),
    :deep(.el-input-number__increase) {
      color: #cbd5e1;
      background-color: #141720;
      border-color: rgb(255 255 255 / 12%);
    }

    :deep(.el-radio__label),
    :deep(.el-checkbox__label) {
      color: #cbd5e1;
    }

    :deep(.el-divider__text) {
      color: #94a3b8;
      background-color: #141720;
    }

    :deep(.el-divider--horizontal) {
      border-top-color: rgb(255 255 255 / 9%);
    }
  }
</style>

<!-- 填报弹窗与全屏设计器弹窗 teleport 到 body：非 scoped 类限定滚动与全屏 100vh（消除 48px 底部露底） -->
<style>
  .form-fill-dialog .el-dialog__body {
    max-height: 72vh;
    overflow-y: auto;
  }

  .el-dialog.is-fullscreen.fd-designer-dialog {
    display: flex;
    flex-direction: column;
    height: 100vh;
    max-height: 100vh;
    margin: 0;
    border-radius: 0 !important;
  }

  .el-dialog.is-fullscreen.fd-designer-dialog .el-dialog__body {
    display: flex;
    flex: 1;
    flex-direction: column;
    min-height: 0;
    overflow: auto;
  }

  /* 消除 FcDesigner 预览弹窗空标题头在右上角关闭按钮下方残留的 60px 分割线 */
  .el-dialog._fd-preview-dialog .el-dialog__header,
  .el-dialog._fd-preview-dialog .el-dialog__header.show-close {
    padding: 0;
    border-bottom: none;
  }

  .el-dialog._fd-preview-dialog .el-dialog__headerbtn {
    top: 10px;
    right: 12px;
    transform: none;
  }

  .el-dialog._fd-preview-dialog .el-dialog__body {
    padding-top: 12px;
  }

  html.dark .el-dialog._fd-preview-dialog ._fd-preview-code {
    color: #e2e8f0;
    background-color: #0b0d12;
    border: 1px solid rgb(255 255 255 / 10%);
    border-radius: 6px;
  }

  html.dark .el-dialog._fd-preview-dialog ._fd-preview-code .hljs,
  html.dark .el-dialog._fd-preview-dialog ._fd-preview-code code.hljs {
    color: #e2e8f0;
    background-color: #0b0d12;
  }

  html.dark .el-dialog._fd-preview-dialog ._fd-preview-code .hljs-keyword,
  html.dark .el-dialog._fd-preview-dialog ._fd-preview-code .hljs-built_in,
  html.dark .el-dialog._fd-preview-dialog ._fd-preview-code .hljs-literal,
  html.dark .el-dialog._fd-preview-dialog ._fd-preview-code .hljs-type,
  html.dark .el-dialog._fd-preview-dialog ._fd-preview-code .hljs-selector-tag,
  html.dark .el-dialog._fd-preview-dialog ._fd-preview-code .hljs-selector-id,
  html.dark .el-dialog._fd-preview-dialog ._fd-preview-code .hljs-selector-class,
  html.dark .el-dialog._fd-preview-dialog ._fd-preview-code .hljs-selector-attr,
  html.dark .el-dialog._fd-preview-dialog ._fd-preview-code .hljs-selector-pseudo,
  html.dark .el-dialog._fd-preview-dialog ._fd-preview-code .hljs-meta .hljs-keyword {
    color: #ff7b72;
  }

  html.dark .el-dialog._fd-preview-dialog ._fd-preview-code .hljs-name,
  html.dark .el-dialog._fd-preview-dialog ._fd-preview-code .hljs-tag {
    color: #7ee787;
  }

  html.dark .el-dialog._fd-preview-dialog ._fd-preview-code .hljs-attr,
  html.dark .el-dialog._fd-preview-dialog ._fd-preview-code .hljs-attribute,
  html.dark .el-dialog._fd-preview-dialog ._fd-preview-code .hljs-property,
  html.dark .el-dialog._fd-preview-dialog ._fd-preview-code .hljs-section,
  html.dark .el-dialog._fd-preview-dialog ._fd-preview-code .hljs-number,
  html.dark .el-dialog._fd-preview-dialog ._fd-preview-code .hljs-regexp,
  html.dark .el-dialog._fd-preview-dialog ._fd-preview-code .hljs-symbol,
  html.dark .el-dialog._fd-preview-dialog ._fd-preview-code .hljs-template-variable,
  html.dark .el-dialog._fd-preview-dialog ._fd-preview-code .hljs-variable.language_ {
    color: #79c0ff;
  }

  html.dark .el-dialog._fd-preview-dialog ._fd-preview-code .hljs-string,
  html.dark .el-dialog._fd-preview-dialog ._fd-preview-code .hljs-meta .hljs-string {
    color: #a5d6ff;
  }

  html.dark .el-dialog._fd-preview-dialog ._fd-preview-code .hljs-title,
  html.dark .el-dialog._fd-preview-dialog ._fd-preview-code .hljs-title.class_,
  html.dark .el-dialog._fd-preview-dialog ._fd-preview-code .hljs-title.function_,
  html.dark .el-dialog._fd-preview-dialog ._fd-preview-code .hljs-subst {
    color: #ffa657;
  }

  html.dark .el-dialog._fd-preview-dialog ._fd-preview-code .hljs-comment,
  html.dark .el-dialog._fd-preview-dialog ._fd-preview-code .hljs-quote,
  html.dark .el-dialog._fd-preview-dialog ._fd-preview-code .hljs-code {
    color: #8b949e;
  }

  html.dark .el-dialog._fd-preview-dialog ._fd-preview-code .hljs-meta {
    color: #e3b341;
  }

  html.dark .el-dialog._fd-preview-dialog ._fd-preview-code .hljs-link {
    color: #58a6ff;
  }

  html.dark ._fd-struct-con .CodeMirror,
  html.dark ._fd-struct-con .CodeMirror-scroll {
    color: #e2e8f0;
    background-color: #0b0d12;
  }

  html.dark ._fd-struct-con .CodeMirror-gutters {
    background-color: #141720;
    border-right-color: rgb(255 255 255 / 9%);
  }

  html.dark ._fd-struct-con .cm-s-default .cm-property,
  html.dark ._fd-struct-con .cm-s-default .cm-attribute {
    color: #79c0ff;
  }

  html.dark ._fd-struct-con .cm-s-default .cm-string,
  html.dark ._fd-struct-con .cm-s-default .cm-string-2 {
    color: #a5d6ff;
  }

  html.dark ._fd-struct-con .cm-s-default .cm-atom,
  html.dark ._fd-struct-con .cm-s-default .cm-number {
    color: #ffa657;
  }

  html.dark ._fd-struct-con .cm-s-default .cm-keyword {
    color: #ff7b72;
  }
</style>
