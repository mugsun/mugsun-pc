<!-- 低代码表单：设计（form-create 设计器）→ 保存 schema → 运行时渲染填报 → 数据落库 -->
<template>
  <div class="form-page art-full-height">
    <FormList
      v-model:keyword="keyword"
      v-model:current="pagination.current"
      v-model:size="pagination.size"
      :total="pagination.total"
      :loading="loading"
      :table-data="tableData"
      :more-actions="moreActions"
      @create="showCreate"
      @design="openDesigner"
      @fill="openFill"
      @more="handleMoreAction"
      @search="handleSearch"
      @reset="handleReset"
      @resize="handleSizeChange"
      @load="loadData"
    />

    <!-- 新建表单 -->
    <ElDialog
      v-model="createOpen"
      :before-close="beforeCreateClose"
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
      :before-close="beforeDesignerClose"
      :title="$t('pages.system.formDesigner.designerTitle', { name: designTarget?.name || '' })"
      fullscreen
      class="fd-designer-dialog"
      :destroy-on-close="true"
      :close-on-click-modal="false"
    >
      <FormDesignerToolbar
        v-if="designReady"
        :draft-state="draftState"
        :pending-draft="pendingDraft"
        :report="report"
        :recovery-diff="recoveryDiff"
        @restore="applyLocalDraft"
        @discard="dismissLocalDraft"
        @locate="jumpToIssue"
      />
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
        ref="designerHost"
        class="fc-designer-scroll"
        v-loading="design.status.value === 'loading' || designSaving"
        :inert="!designReady"
        @keydown.capture="blockPendingDesignerEdit"
      >
        <ElAlert
          v-if="designConflict"
          type="warning"
          :closable="false"
          :title="$t('common.session.changed')"
        />
        <div class="fc-designer-inner" :inert="pendingDraft ? true : undefined">
          <FcDesigner
            v-if="designerVisible"
            :key="design.seq.value"
            ref="designerRef"
            :config="designerConfig"
            height="100%"
          />
        </div>
      </div>
      <template #footer>
        <ElButton data-gate-ignore="shell" @click="cancelDesigner">{{
          $t('common.cancel')
        }}</ElButton>
        <ElButton
          data-gate-action="query"
          :disabled="!designReady || !!pendingDraft"
          @click="runSchemaCheck"
        >
          {{ fdText('check') }}
        </ElButton>
        <ElButton
          data-gate-action="query"
          :disabled="!designReady || !!pendingDraft"
          @click="openSchemaDiff"
        >
          {{ fdText('preview') }}
        </ElButton>
        <ElButton
          data-gate-action="edit"
          type="primary"
          :loading="designSaving"
          :disabled="!designReady || !!pendingDraft"
          @click="saveDesign"
          >{{ $t('pages.system.formDesigner.saveDesign') }}</ElButton
        >
      </template>
    </ElDialog>

    <!-- 填报（运行时渲染） -->
    <ElDialog
      v-model="fillVisible"
      :before-close="beforeFillClose"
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
            @change="fill.data.value.change"
            @submit="fill.data.value.submit"
          />
        </div>
      </template>
    </ElDialog>

    <FormRecordsDialog
      v-model="recordsVisible"
      v-model:current="recordsPagination.current"
      v-model:size="recordsPagination.size"
      :total="recordsPagination.total"
      :name="recordsTarget?.name"
      :failed="recordPage.status.value === 'error'"
      :records-loading="recordsLoading"
      :records="records"
      @load="loadRecords"
      @resize="handleRecordsSizeChange"
    />
    <FormSchemaDiffDrawer v-model="diffVisible" :schema-diff="schemaDiff" />
  </div>
</template>

<script setup lang="ts">
  import type { FormRow, SubmissionRow } from './form-types'
  import {
    computed,
    nextTick,
    onDeactivated,
    onMounted,
    onActivated,
    onBeforeUnmount,
    reactive,
    ref,
    shallowRef,
    watch
  } from 'vue'
  import {
    validateFormSchema,
    type SchemaIssue,
    type SchemaValidationReport
  } from './composables/useFormSchemaValidation'
  import {
    diffFormSchema,
    type FormSnapshot,
    type SchemaDiff
  } from './composables/useFormSchemaDiff'
  import {
    clearFormDraft,
    readFormDraft,
    useFormDraftPersistence
  } from './composables/useFormDraftPersistence'
  import { useDesignerSessionGuard } from './composables/useDesignerSessionGuard'
  import { useFormDirtyGuard } from '@/hooks/core/useFormDirtyGuard'
  import { useAsyncSession } from '@/hooks/core/useAsyncSession'
  import { cloneFormValue } from '@/utils/form/deepClone'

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
  import type { ButtonMoreItem } from '@/components/core/forms/art-button-more/index.vue'
  import FormList from './components/FormList.vue'
  import FormDesignerToolbar from './components/FormDesignerToolbar.vue'
  import FormRecordsDialog from './components/FormRecordsDialog.vue'
  import FormSchemaDiffDrawer from './components/FormSchemaDiffDrawer.vue'
  import { hasPerm } from '@/utils/permission'

  import { useI18n } from 'vue-i18n'

  defineOptions({ name: 'FormDesigner' })

  // 按需注册 form-create + FcDesigner（随本路由懒加载）
  useFcDesigner()

  const { t, locale } = useI18n()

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

  const handleMoreAction = (item: ButtonMoreItem, row: FormRow): void => {
    if (item.key === 'records') {
      void openRecords(row)
    } else if (item.key === 'remove') {
      remove(row)
    }
  }

  const tableData = ref<FormRow[]>([])
  const loading = ref(true)
  const keyword = ref('')
  const pagination = reactive({ current: 1, size: 20, total: 0 })
  const designerConfig = { showAi: false }

  // 新建
  const createOpen = ref(false)
  const createRef = ref<FormInstance>()
  const createForm = reactive({ name: '', formKey: '', remark: '' })
  const createGuard = useFormDirtyGuard(createForm, {
    enabled: createOpen,
    watchRouteLeave: true
  })
  const beforeCreateClose = async (done: () => void) => {
    const seq = createSeq
    if (creating.value || !(await createGuard.confirmDiscard())) return
    if (seq === createSeq && !creating.value) done()
  }
  // The footer requests dismissal. Successful writes and teardown close directly.
  const createVisible = computed({
    get: () => createOpen.value,
    set: (visible: boolean) => {
      if (visible) createOpen.value = true
      else
        void beforeCreateClose(() => {
          createOpen.value = false
        })
    }
  })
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

  const fdText = (key: string) => t(`c5LowcodeFlow.formDesigner.${key}`)
  const designerHost = ref<HTMLElement>()
  const report = shallowRef<SchemaValidationReport>()
  const schemaDiff = shallowRef<SchemaDiff>()
  const diffVisible = ref(false)

  function captureDesign(): FormSnapshot | null {
    const editor = designerRef.value
    if (!editor) return null
    const schema = editor.getJson()
    const option = editor.getOption()
    if (
      !Array.isArray(JSON.parse(schema)) ||
      !option ||
      typeof option !== 'object' ||
      Array.isArray(option)
    )
      throw new Error('Invalid definition')
    return { schema, option: JSON.stringify(option) }
  }
  const drafts = useFormDraftPersistence(designReady, captureDesign)
  const { pending: pendingDraft, recoveryDiff, state: draftState } = drafts
  const { beforeDesignerClose, cancelDesigner } = useDesignerSessionGuard({
    visible: designerVisible,
    ready: designReady,
    saving: designSaving,
    conflict: designConflict,
    seq: design.seq,
    drafts,
    save: () => saveDesign()
  })

  function resetTools() {
    drafts.reset()
    report.value = undefined
    schemaDiff.value = undefined
    diffVisible.value = false
  }
  function applyLocalDraft() {
    const draft = pendingDraft.value
    const editor = designerRef.value
    if (!draft || !editor || !designReady.value) return
    try {
      const rules: unknown = formCreate.parseJson(draft.schema)
      if (!Array.isArray(rules)) throw new Error('Invalid draft')
      editor.setRule(rules)
      editor.setOption(JSON.parse(draft.option))
      report.value = undefined
      drafts.restored()
    } catch {
      ElMessage.error(t('common.session.invalidForm'))
    }
  }
  function dismissLocalDraft() {
    if (designReady.value) drafts.dismiss()
  }
  function blockPendingDesignerEdit(event: KeyboardEvent) {
    if (!pendingDraft.value) return
    event.preventDefault()
    event.stopPropagation()
  }
  function runSchemaCheck() {
    if (!designReady.value || pendingDraft.value) return
    try {
      const snapshot = captureDesign()
      if (!snapshot) return
      report.value = validateFormSchema(JSON.parse(snapshot.schema))
      if (report.value.valid) return snapshot
    } catch {
      report.value = undefined
      ElMessage.error(t('common.session.invalidForm'))
    }
  }
  function jumpToIssue(issue: SchemaIssue) {
    const host = designerHost.value
    if (host) {
      const candidates = Array.from(host.querySelectorAll<HTMLElement>('[data-field], [name]'))
      const byField =
        issue.field &&
        candidates.find(
          (el) => el.dataset.field === issue.field || el.getAttribute('name') === issue.field
        )
      const match =
        byField ||
        Array.from(host.querySelectorAll<HTMLElement>('.el-form-item__label')).find(
          (el) => issue.label && el.textContent?.trim() === issue.label
        )
      const target = match?.closest<HTMLElement>('.el-form-item') ?? match
      host.querySelector('.fd-located')?.classList.remove('fd-located')
      target?.classList.add('fd-located')
      target?.scrollIntoView?.({ block: 'center', inline: 'nearest' })
      const selector = 'input, textarea, select, [tabindex]'
      const control = target?.matches(selector)
        ? target
        : target?.querySelector<HTMLElement>(selector)
      control?.focus()
    }
    ElMessage.info(`${fdText('location')} · ${issue.path}`)
  }
  function openSchemaDiff() {
    if (!designReady.value || pendingDraft.value || !drafts.baseline.value) return
    try {
      const snapshot = captureDesign()
      if (!snapshot) return
      schemaDiff.value = diffFormSchema(drafts.baseline.value, snapshot)
      diffVisible.value = true
    } catch {
      ElMessage.error(t('common.session.invalidForm'))
    }
  }
  const fillVisible = ref(false)
  const fillTarget = shallowRef<FormTarget>()
  const fillSubmitting = ref(false)
  const fill = useAsyncSession<
    Definition & { change: () => void; submit: (data: Record<string, unknown>) => Promise<void> },
    FormTarget['id']
  >()

  const fillChanged = ref(false)
  const fillGuard = useFormDirtyGuard(fillChanged, { enabled: fillVisible, watchRouteLeave: true })
  const beforeFillClose = async (done: () => void) => {
    const seq = fill.seq.value
    if (fillSubmitting.value || !(await fillGuard.confirmDiscard())) return
    if (seq === fill.seq.value && !fillSubmitting.value) done()
  }

  const recordsVisible = ref(false)
  const recordsTarget = shallowRef<FormTarget>()
  const recordPage = useAsyncSession<{ records: SubmissionRow[]; total: number }>()
  const recordsLoading = computed(() => recordPage.status.value === 'loading')
  const records = computed(() => recordPage.data.value?.records ?? [])
  const recordsPagination = reactive({ current: 1, size: 20, total: 0 })

  watch(
    designerVisible,
    (visible) => {
      if (visible) return
      drafts.sync(true)
      resetTools()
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
  let pageSeq = 0
  let reloadOnActivate = false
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
  onActivated(() => {
    if (!reloadOnActivate) return
    reloadOnActivate = false
    void loadData()
  })

  const closeDialogs = (): void => {
    createOpen.value = false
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
    createGuard.markClean()
    createOpen.value = true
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
  const invalidatePage = () => {
    pageSeq++
    createSeq++
    listSeq++
  }
  onBeforeUnmount(invalidatePage)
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
      createOpen.value = false
      const row = tableData.value.find((f) => f.formKey === key)
      if (row) void openDesigner(row)
    } catch {
      // 校验和请求错误由表单与请求层展示。
    } finally {
      if (seq === createSeq) creating.value = false
    }
  }

  const openDesigner = (row: Partial<FormTarget>) => {
    createOpen.value = fillVisible.value = recordsVisible.value = false
    const target = snapshot(row)
    drafts.sync()
    resetTools()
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
      await nextTick()
      if (!signal.aborted && editor === designerRef.value) {
        drafts.begin(
          { formId: target.id, formKey: target.formKey },
          {
            schema: definition.schema || '[]',
            option: definition.config || '{}'
          }
        )
      }
      return definition
    })
  }
  const retryDesign = () => {
    if (designTarget.value) void openDesigner(designTarget.value)
  }

  const saveDesign = async (): Promise<void> => {
    const source = design.data.value
    const editor = designerRef.value
    if (!designReady.value || pendingDraft.value || !source || !editor) return
    const snapshot = runSchemaCheck()
    drafts.sync()
    if (!snapshot) return
    const seq = design.seq.value
    const { target } = source
    const { schema: formSchema, option: formOption } = snapshot
    designSaving.value = true
    try {
      // 接口没有版本号，写入前用原始字符串比对，避免覆盖别处已更新的定义。
      const latest = await readDefinition(target)
      if (seq !== design.seq.value || editor !== designerRef.value) return
      if (source.schema !== latest.schema || source.config !== latest.config) {
        designConflict.value = true
        return
      }
      const identity = { formId: target.id, formKey: target.formKey }
      const submittedDraft = readFormDraft(identity)
      await fetchSubmitForm({ ...target, formSchema, formOption, status: target.status ?? 1 })
      if (seq !== design.seq.value) {
        // A late success may clear only the exact draft submitted by this session.
        const stored = readFormDraft(identity)
        if (
          stored &&
          submittedDraft &&
          stored.savedAt === submittedDraft.savedAt &&
          stored.schema === formSchema &&
          stored.option === formOption &&
          submittedDraft.schema === formSchema &&
          submittedDraft.option === formOption
        ) {
          clearFormDraft(identity)
        }
        return
      }
      // Detach before the visibility watcher can flush the editor again.
      drafts.reset()
      if (!clearFormDraft(identity)) ElMessage.warning(fdText('failed'))
      designerVisible.value = false
      void loadData()
    } catch {
      // 保存失败保留设计器和草稿。
    } finally {
      if (seq === design.seq.value) designSaving.value = false
    }
  }

  const openFill = (row: Partial<FormTarget>) => {
    createOpen.value = designerVisible.value = recordsVisible.value = false
    const target = snapshot(row)
    fillChanged.value = false
    fillGuard.markClean(false)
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
      const change = () => {
        if (seq === fill.seq.value && fillVisible.value) fillChanged.value = true
      }
      return { ...definition, change, submit }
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

  const openRecords = async (row: FormRow): Promise<void> => {
    createOpen.value = false
    designerVisible.value = false
    fillVisible.value = false
    recordsTarget.value = snapshot(row)
    recordsPagination.current = 1
    recordsVisible.value = true
    await loadRecords()
  }

  const remove = (row: FormRow): void => {
    const seq = pageSeq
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
        if (seq !== pageSeq) return
        await fetchRemoveForm(row.id)
        if (seq === pageSeq) void loadData()
      })
      .catch(() => {})
  }

  onDeactivated(() => {
    invalidatePage()
    reloadOnActivate = true
    closeDialogs()
  })
</script>

<style scoped lang="scss">
  @use './designer-theme';

  .fc-designer-scroll :deep(.fd-located) {
    outline: 2px solid var(--el-color-danger);
    outline-offset: 2px;
  }

  .fc-designer-scroll {
    position: relative;
    flex: 1;
    width: 100%;
    min-height: 0;
    overflow-x: auto;
  }

  .fc-designer-inner {
    height: 100%;
  }

  @media (width <= 768px) {
    .fc-designer-inner {
      min-width: 960px;
    }
  }
</style>

<!-- ElDialog teleports to body, outside the scoped designer host. -->
<style lang="scss">
  @use './designer-dialogs';
</style>
