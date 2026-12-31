<!-- 动态建表 / 规则建模：元数据 → 物理表 DDL，按格式描述 → 人工确认 → 建表 -->
<template>
  <div class="art-full-height">
    <ElCard class="art-table-card">
      <ElTabs v-model="activeTab">
        <ElTabPane :label="$t('pages.system.genModeling.tabModeling')" name="ai">
          <div class="modeling-pane">
            <div class="modeling-composer" :inert="drafting || confirming">
              <ElInput
                v-model="nl"
                type="textarea"
                :rows="3"
                :placeholder="$t('pages.system.genModeling.nlPlaceholder')"
              />
              <div class="modeling-actions">
                <ElButton
                  data-gate-action="edit"
                  type="primary"
                  :loading="drafting"
                  @click="genDraft"
                  ><ArtSvgIcon icon="ri:magic-line" class="btn-icon" />{{
                    $t('pages.system.genModeling.genDraft')
                  }}</ElButton
                >
                <ElButton data-gate-action="edit" @click="startBlank"
                  ><ArtSvgIcon icon="ri:add-line" class="btn-icon" />{{
                    $t('pages.system.genModeling.startBlank')
                  }}</ElButton
                >
                <span class="modeling-tip">{{ $t('pages.system.genModeling.ruleTip') }}</span>
              </div>
            </div>

            <div v-if="stages.draft.status === 'failed'" class="stage-error" role="alert">
              <span>{{ t('c5LowcodeGen.stage.draft') }} · {{ stages.draft.error }}</span>
              <ElButton data-gate-action="special" size="small" @click="retryStage('draft')">{{
                t('c5LowcodeGen.ddl.retry')
              }}</ElButton>
            </div>
            <div
              v-if="candidate"
              class="candidate-box"
              :inert="drafting || confirming || ddlVisible"
            >
              <div class="candidate-head">
                <span class="candidate-badge">
                  <ArtSvgIcon icon="ri:table-line" />
                </span>
                <ElForm
                  ref="candidateFormRef"
                  :model="candidate.table"
                  :rules="candidateRules"
                  inline
                  class="candidate-form"
                >
                  <ElFormItem :label="$t('pages.system.genModeling.tableName')" prop="tableName">
                    <ElInput v-model="candidate.table.tableName" style="width: 200px" />
                  </ElFormItem>
                  <ElFormItem
                    :label="$t('pages.system.genModeling.tableComment')"
                    prop="tableComment"
                  >
                    <ElInput v-model="candidate.table.tableComment" style="width: 220px" />
                  </ElFormItem>
                </ElForm>
              </div>
              <ModelColumnEditor
                :columns="candidate.columns"
                border
                @move="(index, step) => shiftColumn(candidate, index, step)"
              >
                <template #remove="{ index: $index }">
                  <ElButton
                    data-gate-action="delete"
                    link
                    type="danger"
                    size="small"
                    @click="candidate.columns.splice($index, 1)"
                    ><ArtSvgIcon icon="ri:delete-bin-line" class="btn-icon" />{{
                      $t('pages.system.genModeling.removeShort')
                    }}</ElButton
                  >
                </template></ModelColumnEditor
              >
              <div v-if="stages.build.status === 'failed'" class="stage-error" role="alert">
                <span>{{ t('c5LowcodeGen.stage.build') }} · {{ stages.build.error }}</span>
                <ElButton data-gate-action="special" size="small" @click="retryStage('build')">{{
                  t('c5LowcodeGen.ddl.retry')
                }}</ElButton>
              </div>
              <div class="candidate-footer">
                <ElButton
                  data-gate-ignore="shell"
                  :disabled="confirming || colSaving"
                  @click="applyAuditTemplate(candidate)"
                  >{{ t('c5LowcodeGen.ddl.audit') }}</ElButton
                >
                <ElButton data-gate-action="edit" @click="addCol"
                  ><ArtSvgIcon icon="ri:add-line" class="btn-icon" />{{
                    $t('pages.system.genModeling.addColumn')
                  }}</ElButton
                >
                <div class="candidate-footer-right">
                  <ElButton
                    data-gate-action="edit"
                    v-perm="'sys:gen:ddl'"
                    :loading="confirming"
                    @click="confirmBuild(false)"
                    ><ArtSvgIcon icon="ri:save-line" class="btn-icon" />{{
                      $t('pages.system.genModeling.saveOnly')
                    }}</ElButton
                  >
                  <ElButton
                    data-gate-action="edit"
                    v-perm="'sys:gen:ddl'"
                    type="success"
                    :loading="confirming"
                    @click="confirmBuild(true)"
                    ><ArtSvgIcon icon="ri:check-line" class="btn-icon" />{{
                      $t('pages.system.genModeling.confirmBuild')
                    }}</ElButton
                  >
                </div>
              </div>
            </div>

            <div v-else class="modeling-empty-stage">
              <ArtEmptyState
                scene="empty-data"
                :title="$t('pages.system.genModeling.tabModeling')"
                :description="$t('pages.system.genModeling.emptyManage')"
              >
                <template #actions>
                  <ElButton data-gate-action="edit" type="primary" plain @click="startBlank"
                    ><ArtSvgIcon icon="ri:add-line" class="btn-icon" />{{
                      $t('pages.system.genModeling.startBlank')
                    }}</ElButton
                  >
                </template>
              </ArtEmptyState>
            </div>
          </div>
        </ElTabPane>

        <ElTabPane :label="$t('pages.system.genModeling.tabManage')" name="manage">
          <div class="manage-pane">
            <div class="art-page-toolbar">
              <div class="art-page-toolbar__left">
                <ElButton data-gate-action="query" :loading="loading" @click="loadTables"
                  ><ArtSvgIcon icon="ri:refresh-line" class="btn-icon" />{{
                    $t('pages.system.genModeling.refresh')
                  }}</ElButton
                >
              </div>
            </div>
            <template v-for="stage in managementStages" :key="stage">
              <div v-if="stages[stage].status === 'failed'" class="stage-error" role="alert">
                <span>{{ t('c5LowcodeGen.stage.' + stage) }} · {{ stages[stage].error }}</span>
                <ElButton data-gate-action="query" size="small" @click="retryStage(stage)">{{
                  t('c5LowcodeGen.ddl.retry')
                }}</ElButton>
              </div>
            </template>
            <div class="manage-table-wrap">
              <ElTable :data="tables" height="100%" v-loading="loading">
                <template #empty>
                  <ArtEmptyState
                    v-if="!loading"
                    scene="empty-data"
                    size="compact"
                    :description="$t('pages.system.genModeling.emptyManage')"
                  />
                </template>
                <ElTableColumn
                  type="index"
                  :label="$t('table.column.index')"
                  width="64"
                  :fixed="fixedLeft"
                />
                <ElTableColumn
                  prop="tableName"
                  :label="$t('pages.system.genModeling.tableName')"
                  min-width="180"
                  class-name="font-mono-code"
                  show-overflow-tooltip
                  :fixed="fixedLeft"
                />
                <ElTableColumn
                  prop="functionName"
                  :label="$t('pages.system.genModeling.colFunction')"
                  min-width="140"
                  show-overflow-tooltip
                />
                <ElTableColumn
                  :label="$t('pages.system.genModeling.colOperation')"
                  width="268"
                  :fixed="fixedRight"
                >
                  <template #default="{ row }">
                    <div class="op-actions">
                      <ElButton
                        data-gate-action="edit"
                        link
                        type="primary"
                        size="small"
                        @click="openColumns(row as Target)"
                        ><ArtSvgIcon icon="ri:settings-3-line" class="btn-icon" />{{
                          $t('pages.system.genModeling.columnsConfig')
                        }}</ElButton
                      >
                      <ElButton
                        data-gate-action="query"
                        v-perm="'sys:gen:preview'"
                        link
                        type="primary"
                        size="small"
                        @click="preview(row as Target)"
                        ><ArtSvgIcon icon="ri:eye-line" class="btn-icon" />{{
                          $t('pages.system.genModeling.previewDdl')
                        }}</ElButton
                      >
                      <ArtButtonMore
                        :list="manageMoreActions"
                        :text="$t('common.more')"
                        @click="(item) => handleManageMore(item, row as Target)"
                      />
                    </div>
                  </template>
                </ElTableColumn>
              </ElTable>
            </div>
          </div>
        </ElTabPane>
      </ElTabs>

      <DdlPlanDialog
        v-model="ddlVisible"
        :plan="plan"
        :summary="summary"
        :plan-title="planTitle"
        :ddl-text="ddlText"
        :applying="applying"
        :can-apply="!!pendingAction"
        :apply-state="stages.apply"
        @apply="applyDdlPlan"
      />

      <ElDialog
        v-if="colVisible && editing"
        v-model="colVisible"
        :before-close="beforeClose"
        :title="
          $t('pages.system.genModeling.columnsConfigTitle', {
            name: editing?.table?.tableName || ''
          })
        "
        width="min(1024px, 94vw)"
        align-center
        destroy-on-close
        :close-on-click-modal="false"
      >
        <div v-if="stages.save.status === 'failed'" class="stage-error" role="alert">
          <span>{{ t('c5LowcodeGen.stage.save') }} · {{ stages.save.error }}</span>
          <ElButton data-gate-action="special" size="small" @click="retryStage('save')">{{
            t('c5LowcodeGen.ddl.retry')
          }}</ElButton> </div
        ><div class="modeling-tip">{{ $t('pages.system.genModeling.columnsTip') }}</div>
        <ModelColumnEditor
          :columns="editing.columns"
          :inert="colSaving || ddlVisible"
          max-height="420"
          style="margin-top: 10px"
          @move="(index, step) => shiftColumn(editing, index, step)"
        >
          <template #remove="{ index: $index }">
            <ElButton
              data-gate-action="delete"
              link
              type="danger"
              size="small"
              @click="editing.columns.splice($index, 1)"
              ><ArtSvgIcon icon="ri:delete-bin-line" class="btn-icon" />{{
                $t('pages.system.genModeling.removeShort')
              }}</ElButton
            >
          </template></ModelColumnEditor
        >
        <template #footer>
          <ElButton data-gate-ignore="shell" @click="handleCancel">{{
            $t('common.cancel')
          }}</ElButton>
          <ElButton
            data-gate-ignore="shell"
            :disabled="confirming || colSaving"
            @click="applyAuditTemplate(editing)"
            >{{ t('c5LowcodeGen.ddl.audit') }}</ElButton
          >
          <ElButton data-gate-action="edit" :disabled="colSaving || ddlVisible" @click="addEditCol"
            ><ArtSvgIcon icon="ri:add-line" class="btn-icon" />{{
              $t('pages.system.genModeling.addColumn')
            }}</ElButton
          >
          <ElButton
            data-gate-action="edit"
            v-perm="'sys:gen:edit'"
            type="primary"
            :loading="colSaving"
            @click="saveColumns(false)"
            ><ArtSvgIcon icon="ri:save-line" class="btn-icon" />{{
              $t('pages.system.genModeling.saveConfig')
            }}</ElButton
          >
          <ElButton
            data-gate-action="edit"
            v-perm="'sys:gen:ddl'"
            type="warning"
            :loading="colSaving"
            @click="saveColumns(true)"
            ><ArtSvgIcon icon="ri:check-line" class="btn-icon" />{{
              $t('pages.system.genModeling.saveAndSync')
            }}</ElButton
          >
        </template>
      </ElDialog>
    </ElCard>
  </div>
</template>

<script setup lang="ts">
  import { useFormDirtyGuard } from '@/hooks/core/useFormDirtyGuard'
  import ArtEmptyState from '@/components/core/others/art-empty-state/index.vue'
  import {
    computed,
    onActivated,
    onBeforeUnmount,
    onDeactivated,
    onMounted,
    ref,
    shallowRef
  } from 'vue'
  import { cloneFormValue } from '@/utils/form/deepClone'
  import {
    compareModels,
    gradeDdl,
    moveColumn,
    withAuditFields,
    type Model,
    type ModelColumn
  } from './ddlRiskGrader'
  import { useWindowSize } from '@vueuse/core'
  import { blankColumn, columnSummary, orderedColumns } from './modelColumns'
  import { useModelingPlan } from './useModelingPlan'
  import ModelColumnEditor from './components/ModelColumnEditor.vue'
  import DdlPlanDialog from './components/DdlPlanDialog.vue'
  import { ElMessage, ElMessageBox, type FormInstance, type FormRules } from 'element-plus'
  import {
    fetchGenList,
    fetchGenMeta,
    fetchSaveGenMeta,
    fetchDdlPreview,
    fetchDdlCreate,
    fetchDdlSync,
    fetchAiDraft,
    fetchAiConfirm
  } from '@/api/system-manage'
  import ArtButtonMore, {
    type ButtonMoreItem
  } from '@/components/core/forms/art-button-more/index.vue'
  import { hasPerm } from '@/utils/permission'
  import { useI18n } from 'vue-i18n'

  defineOptions({ name: 'GenModeling' })

  const { t } = useI18n()

  const { width: viewportWidth } = useWindowSize()
  const fixedLeft = computed(() => (viewportWidth.value >= 768 ? 'left' : false))
  const fixedRight = computed(() => (viewportWidth.value >= 768 ? 'right' : false))

  const manageMoreActions = computed<ButtonMoreItem[]>(() => {
    if (!hasPerm('sys:gen:ddl')) return []
    return [
      {
        key: 'createTable',
        label: t('pages.system.genModeling.createTable'),
        icon: 'ri:table-line'
      },
      {
        key: 'syncIncremental',
        label: t('pages.system.genModeling.syncIncremental'),
        icon: 'ri:refresh-line',
        color: 'var(--el-color-warning)'
      },
      {
        key: 'syncForce',
        label: t('pages.system.genModeling.syncForce'),
        icon: 'ri:delete-bin-line',
        color: 'var(--el-color-danger)'
      }
    ]
  })

  const handleManageMore = (item: ButtonMoreItem, row: ModelRow): void => {
    if (item.key === 'createTable') {
      void doCreate(row)
    } else if (item.key === 'syncIncremental') {
      void doSync(row, false)
    } else if (item.key === 'syncForce') {
      void doSync(row, true)
    }
  }

  const activeTab = ref('ai')
  const nl = ref('')
  const drafting = ref(false)
  const confirming = ref(false)
  const candidate = ref<Model | null>(null)
  const tables = ref<ModelRow[]>([])

  const colVisible = ref(false)
  const colSaving = ref(false)
  const editing = ref<Model | null>(null)
  const baseline = shallowRef<Model | null>(null)
  const managementStages = ['tables', 'columns', 'preview'] as const
  let session = 0
  const {
    stages,
    resetStage,
    resetPlan,
    runStage,
    retryStage,
    ddlVisible,
    ddlText,
    plan,
    summary,
    pendingAction,
    planTitle,
    applying,
    openDdlPlan,
    applyDdlPlan
  } = useModelingPlan(() => session)
  const loading = computed(
    () =>
      stages.tables.status === 'idle' ||
      managementStages.some((key) => stages[key].status === 'loading')
  )
  const applyAuditTemplate = (model: Model | null) => {
    if (!model) return
    const { columns, added, skipped } = withAuditFields(model.columns)
    model.columns = columns
    ElMessage.success(t('c5LowcodeGen.ddl.inserted', { added, skipped }))
  }
  const shiftColumn = (model: Model | null, index: number, step: -1 | 1) => {
    if (model) model.columns = moveColumn(model.columns, index, step)
  }

  const { markClean, beforeClose: guardColumnClose } = useFormDirtyGuard(editing, {
    enabled: colVisible,
    watchRouteLeave: true
  })

  const beforeClose = (done: () => void) => {
    if (!colSaving.value && !ddlVisible.value) return guardColumnClose(done)
  }
  const handleCancel = () =>
    !colSaving.value &&
    beforeClose(() => {
      colVisible.value = false
    })
  const draftGuard = useFormDirtyGuard(() => ({ prompt: nl.value, candidate: candidate.value }), {
    watchRouteLeave: true
  })
  const candidateFormRef = ref<FormInstance>()
  const candidateRules = computed<FormRules>(() => ({
    tableName: [
      {
        required: true,
        whitespace: true,
        message: t('pages.system.genModeling.tableRequired'),
        trigger: 'blur'
      }
    ],
    tableComment: [
      {
        required: true,
        whitespace: true,
        message: t('pages.system.genModeling.tableComment'),
        trigger: 'blur'
      }
    ]
  }))

  const genDraft = async (): Promise<void> => {
    if (drafting.value || confirming.value) return
    if (candidate.value && !(await draftGuard.confirmDiscard())) return
    const current = session
    drafting.value = true
    await runStage(
      'draft',
      async () => {
        const draft = await fetchAiDraft(nl.value)
        if (
          !draft?.table ||
          !Array.isArray(draft.columns) ||
          !draft.columns.every((c) => typeof c?.columnName === 'string')
        )
          throw new Error(t('c5LowcodeGen.ddl.invalid'))
        if (current === session) {
          candidate.value = draft
          resetStage('build')
        }
      },
      genDraft
    )
    if (current === session) drafting.value = false
  }
  const startBlank = async (): Promise<void> => {
    if (drafting.value || confirming.value) return
    if (candidate.value && !(await draftGuard.confirmDiscard())) return
    resetStage('draft')
    resetStage('build')
    candidate.value = {
      table: { tableName: '', tableComment: '' },
      columns: [
        {
          columnName: 'id',
          columnComment: 'ID',
          javaType: 'Long',
          htmlType: 'input',
          isPk: 1,
          isRequired: 1,
          isInsert: 0,
          isEdit: 0,
          isList: 0,
          isQuery: 0,
          queryType: 'EQ'
        }
      ]
    }
  }

  const addCol = (): void => {
    candidate.value?.columns.push(blankColumn())
  }

  const confirmBuild = async (build: boolean): Promise<void> => {
    if (!candidate.value || drafting.value || confirming.value || ddlVisible.value) return
    const formSession = session
    const original = candidate.value
    if (candidateFormRef.value) {
      const ok = await candidateFormRef.value.validate().catch(() => false)
      if (!ok) {
        ElMessage.warning(t('pages.system.genModeling.tableRequired'))
        return
      }
    }
    if (
      session !== formSession ||
      candidate.value !== original ||
      confirming.value ||
      drafting.value ||
      ddlVisible.value
    )
      return
    const tableName = candidate.value?.table?.tableName?.trim() || ''
    if (!tableName) {
      ElMessage.warning(t('pages.system.genModeling.tableRequired'))
      return
    }
    const named = (candidate.value.columns || []).filter(
      (col: ModelColumn) =>
        col.columnName && String(col.columnName).trim() && col.columnName !== 'id'
    )
    if (!named.length) {
      ElMessage.warning(t('pages.system.genModeling.columnRequired'))
      return
    }
    const current = session
    const model = candidate.value
    const payload = cloneFormValue({ table: model.table, columns: orderedColumns(model), build })
    const execute = async () => {
      confirming.value = true
      try {
        await fetchAiConfirm(payload)
        if (current !== session) return
        ElMessage.success(
          build
            ? t('pages.system.genModeling.confirmBuilt')
            : t('pages.system.genModeling.saveOnlySuccess')
        )
        candidate.value = null
        nl.value = ''
        draftGuard.markClean()
        activeTab.value = 'manage'
        void loadTables()
      } finally {
        if (current === session) confirming.value = false
      }
    }
    if (build) {
      openDdlPlan(
        compareModels(null, model),
        t('pages.system.genModeling.createConfirm', { name: tableName }),
        columnSummary(model),
        execute
      )
    } else {
      await runStage('build', execute, () => confirmBuild(false))
    }
  }

  const loadTables = async (): Promise<void> => {
    const current = session
    await runStage(
      'tables',
      async () => {
        const rows = await fetchGenList()
        if (!Array.isArray(rows)) throw new TypeError(t('c5LowcodeGen.ddl.invalid'))
        if (current === session) tables.value = rows
      },
      loadTables
    )
  }

  let previewSeq = 0
  let previewRequest: { id: Target['id']; mode: string } | undefined
  const closeDialogs = (): void => {
    session++
    previewSeq++
    previewRequest = undefined
    resetPlan()
    colVisible.value = false
    colSaving.value = confirming.value = drafting.value = false
  }

  type ModelRow = Awaited<ReturnType<typeof fetchGenList>>[number]
  type Target = { id: string | number; tableName?: string }
  const requestPlan = async (
    row: Target,
    mode: 'preview' | 'create' | 'sync' | 'force'
  ): Promise<void> => {
    if (colVisible.value || ddlVisible.value || stages.columns.status === 'loading') return
    const { id, tableName: name = '' } = row
    if (previewRequest?.id === id && previewRequest.mode === mode) return
    // A newer target owns the preview, including its error and retry action.
    const seq = ++previewSeq
    previewRequest = { id, mode }
    resetStage('preview')
    const current = session
    const force = mode === 'force'
    await runStage(
      'preview',
      async () => {
        const statements = await fetchDdlPreview(id, force)
        if (current !== session || seq !== previewSeq || ddlVisible.value) return
        if (
          !Array.isArray(statements) ||
          !statements.every((sql) => typeof sql === 'string' && sql.trim())
        )
          throw new TypeError(t('c5LowcodeGen.ddl.invalid'))
        const items = gradeDdl(statements)
        if (mode === 'create' && !items.length)
          items.push({ risk: 'safe', subject: name, reason: 'create' })
        const title =
          mode === 'preview'
            ? name
            : t(
                'pages.system.genModeling.' +
                  (mode === 'create'
                    ? 'createConfirm'
                    : force
                      ? 'forceConfirm'
                      : 'incrementalConfirm'),
                { name }
              )
        const execute = async () => {
          if (mode === 'create') {
            await fetchDdlCreate(id)
            if (current !== session) return
            ElMessage.success(t('pages.system.genModeling.createSuccess'))
          } else await fetchDdlSync(id, force, true)
        }
        openDdlPlan(
          items,
          title,
          statements.join(';\n\n'),
          mode === 'preview' || !items.length ? undefined : execute
        )
      },
      () => requestPlan({ id, tableName: name }, mode)
    )
    if (seq === previewSeq) previewRequest = undefined
  }
  const preview = (row: Target) => requestPlan(row, 'preview')
  const doCreate = (row: Target) => requestPlan(row, 'create')
  const doSync = (row: Target, force: boolean) => requestPlan(row, force ? 'force' : 'sync')

  const openColumns = async ({ id }: Target): Promise<void> => {
    if (colVisible.value || ddlVisible.value || stages.preview.status === 'loading') return
    const current = session
    await runStage(
      'columns',
      async () => {
        const meta = await fetchGenMeta(id)
        if (current !== session) return
        if (
          !meta?.table ||
          !Array.isArray(meta.columns) ||
          !meta.columns.every((c) => typeof c?.columnName === 'string')
        )
          throw new TypeError(t('c5LowcodeGen.ddl.invalid'))
        baseline.value = cloneFormValue(meta)
        editing.value = {
          table: meta.table,
          columns: meta.columns.map((c) => ({ ...c, _origName: c.columnName }))
        }
        resetStage('save')
        markClean()
        colVisible.value = true
      },
      () => openColumns({ id })
    )
  }

  const addEditCol = (): void => {
    editing.value?.columns.push(blankColumn())
  }

  const saveColumns = async (sync: boolean): Promise<void> => {
    const model = editing.value
    const id = model?.table.id
    if (!model || id == null || colSaving.value || ddlVisible.value) return
    const current = session
    const payload = cloneFormValue({ table: model.table, columns: orderedColumns(model) })
    let saved = false
    const execute = async () => {
      colSaving.value = true
      try {
        // A failed physical sync must never repeat the successful metadata write.
        if (!saved) {
          await fetchSaveGenMeta(payload)
          if (current !== session) return
          saved = true
          markClean()
        }
        if (sync) await fetchDdlSync(id, false)
        if (current !== session) return
        ElMessage.success(
          sync
            ? t('pages.system.genModeling.saveAndSyncSuccess')
            : t('pages.system.genModeling.configSaved')
        )
        colVisible.value = false
      } finally {
        if (current === session) colSaving.value = false
      }
    }
    if (sync) {
      openDdlPlan(
        compareModels(baseline.value, model),
        t('pages.system.genModeling.incrementalConfirm', { name: model.table.tableName }),
        columnSummary(model),
        execute
      )
    } else {
      await runStage('save', execute, () => saveColumns(false))
    }
  }

  onBeforeUnmount(closeDialogs)
  onMounted(loadTables)
  onActivated(() => {
    if (stages.tables.status === 'idle') void loadTables()
  })
  onDeactivated(() => {
    closeDialogs()
    ElMessageBox.close()
  })
</script>

<style scoped lang="scss">
  @use './modeling';
</style>
