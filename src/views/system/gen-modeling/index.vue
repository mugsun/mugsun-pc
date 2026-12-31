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
              <ElTable :data="candidate.columns" size="small" border>
                <ElTableColumn
                  type="index"
                  :label="$t('table.column.index')"
                  width="64"
                  :fixed="fixedLeft"
                />
                <ElTableColumn
                  :label="$t('pages.system.genModeling.colColumnName')"
                  min-width="150"
                  :fixed="fixedLeft"
                >
                  <template #default="{ row }">
                    <ElInput v-model="row.columnName" size="small" />
                  </template>
                </ElTableColumn>
                <ElTableColumn :label="$t('pages.system.genModeling.colComment')" min-width="150">
                  <template #default="{ row }">
                    <ElInput v-model="row.columnComment" size="small" />
                  </template>
                </ElTableColumn>
                <ElTableColumn :label="$t('pages.system.genModeling.colType')" width="140">
                  <template #default="{ row }">
                    <ElSelect v-model="row.javaType" size="small">
                      <ElOption v-for="t in javaTypes" :key="t" :label="t" :value="t" />
                    </ElSelect>
                  </template>
                </ElTableColumn>
                <ElTableColumn
                  :label="$t('pages.system.genModeling.colList')"
                  width="72"
                  align="center"
                >
                  <template #default="{ row }">
                    <ElCheckbox v-model="row.isList" :true-value="1" :false-value="0" />
                  </template>
                </ElTableColumn>
                <ElTableColumn
                  :label="$t('pages.system.genModeling.colRequired')"
                  width="84"
                  align="center"
                >
                  <template #default="{ row }">
                    <ElCheckbox v-model="row.isRequired" :true-value="1" :false-value="0" />
                  </template>
                </ElTableColumn>
                <ElTableColumn
                  :label="$t('pages.system.genModeling.colQuery')"
                  width="76"
                  align="center"
                >
                  <template #default="{ row }">
                    <ElCheckbox v-model="row.isQuery" :true-value="1" :false-value="0" />
                  </template>
                </ElTableColumn>
                <ElTableColumn
                  :label="$t('pages.system.genModeling.colOperation')"
                  width="172"
                  :fixed="fixedRight"
                >
                  <template #default="{ $index }">
                    <ElButton
                      data-gate-ignore="shell"
                      link
                      size="small"
                      :aria-label="t('c5LowcodeGen.ddl.up')"
                      :title="t('c5LowcodeGen.ddl.up')"
                      :disabled="$index === 0"
                      @click="shiftColumn(candidate, $index, -1)"
                      ><ArtSvgIcon
                        icon="ri:arrow-up-wide-fill"
                        class="text-[14px]"
                        aria-hidden="true"
                    /></ElButton>
                    <ElButton
                      data-gate-ignore="shell"
                      link
                      size="small"
                      :aria-label="t('c5LowcodeGen.ddl.down')"
                      :title="t('c5LowcodeGen.ddl.down')"
                      :disabled="$index === candidate.columns.length - 1"
                      @click="shiftColumn(candidate, $index, 1)"
                      ><ArtSvgIcon
                        icon="ri:arrow-down-wide-fill"
                        class="text-[14px]"
                        aria-hidden="true"
                    /></ElButton>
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
                  </template>
                </ElTableColumn>
              </ElTable>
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
              <ElTable
                :data="tables"
                height="100%"
                v-loading="
                  loading ||
                  stages.preview.status === 'loading' ||
                  stages.columns.status === 'loading'
                "
              >
                <template #empty>
                  <ArtEmptyState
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

      <ElDialog
        v-if="ddlVisible"
        v-model="ddlVisible"
        :title="$t('pages.system.genModeling.ddlPreviewTitle')"
        width="min(820px, 94vw)"
        align-center
        destroy-on-close
        :show-close="!applying"
        :close-on-press-escape="!applying"
        :close-on-click-modal="false"
      >
        <div class="plan-panel">
          <strong>{{ planTitle }}</strong>
          <div v-if="plan.length" class="risk-summary" role="status">
            <ElTag v-for="(count, risk) in summary.counts" :key="risk" :type="riskTypes[risk]"
              >{{ riskLabel(risk) }} · {{ count }}</ElTag
            >
            <strong>{{
              t('c5LowcodeGen.ddl.highest', { risk: riskLabel(summary.highest) })
            }}</strong>
          </div>
          <p v-else>{{ t('pages.system.genModeling.noChanges') }}</p>
          <ol v-if="plan.length" class="plan-items">
            <li v-for="(entry, i) in plan" :key="i">
              <ElTag size="small" :type="riskTypes[entry.risk]">{{ riskLabel(entry.risk) }}</ElTag>
              <span
                >{{ describe(entry) }}<code>{{ entry.subject }}</code></span
              >
            </li>
          </ol>
          <div v-if="ddlText" class="ddl-code-block">
            <pre class="art-code-pre ddl-pre" :class="{ 'has-copy': !!ddlText }">{{ ddlText }}</pre>
            <ElButton
              v-if="ddlText"
              data-gate-action="query"
              link
              type="primary"
              size="small"
              class="ddl-copy-btn"
              @click="copyDdl"
              ><ArtSvgIcon icon="ri:file-copy-line" class="btn-icon" />{{
                $t('common.copy')
              }}</ElButton
            >
          </div>
        </div>
        <template v-if="pendingAction" #footer>
          <div v-if="stages.apply.status === 'failed'" role="alert" class="stage-error"
            >{{ t('c5LowcodeGen.stage.apply') }} · {{ stages.apply.error }}</div
          >
          <ElButton data-gate-ignore="shell" :disabled="applying" @click="ddlVisible = false">{{
            t('common.cancel')
          }}</ElButton>
          <ElButton
            data-gate-action="submit"
            :type="summary.highest === 'high' ? 'danger' : 'primary'"
            :loading="applying"
            @click="applyDdlPlan"
          >
            {{
              t(
                stages.apply.status === 'failed'
                  ? 'c5LowcodeGen.ddl.retry'
                  : 'c5LowcodeGen.ddl.apply'
              )
            }}
          </ElButton>
        </template>
      </ElDialog>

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
        <ElTable
          :data="editing.columns"
          :inert="colSaving || ddlVisible"
          size="small"
          max-height="420"
          style="margin-top: 10px"
        >
          <ElTableColumn
            type="index"
            :label="$t('table.column.index')"
            width="64"
            :fixed="fixedLeft"
          />
          <ElTableColumn
            :label="$t('pages.system.genModeling.colColumnName')"
            min-width="160"
            :fixed="fixedLeft"
          >
            <template #default="{ row }">
              <ElInput v-model="row.columnName" size="small" />
            </template>
          </ElTableColumn>
          <ElTableColumn :label="$t('pages.system.genModeling.colComment')" min-width="150">
            <template #default="{ row }">
              <ElInput v-model="row.columnComment" size="small" />
            </template>
          </ElTableColumn>
          <ElTableColumn :label="$t('pages.system.genModeling.colType')" width="150">
            <template #default="{ row }">
              <ElSelect v-model="row.javaType" size="small">
                <ElOption v-for="t in javaTypes" :key="t" :label="t" :value="t" />
              </ElSelect>
            </template>
          </ElTableColumn>
          <ElTableColumn :label="$t('pages.system.genModeling.colList')" width="72" align="center">
            <template #default="{ row }">
              <ElCheckbox v-model="row.isList" :true-value="1" :false-value="0" />
            </template>
          </ElTableColumn>
          <ElTableColumn
            :label="$t('pages.system.genModeling.colRequired')"
            width="84"
            align="center"
          >
            <template #default="{ row }">
              <ElCheckbox v-model="row.isRequired" :true-value="1" :false-value="0" />
            </template>
          </ElTableColumn>
          <ElTableColumn :label="$t('pages.system.genModeling.colQuery')" width="76" align="center">
            <template #default="{ row }">
              <ElCheckbox v-model="row.isQuery" :true-value="1" :false-value="0" />
            </template>
          </ElTableColumn>
          <ElTableColumn
            :label="$t('pages.system.genModeling.colOperation')"
            width="172"
            :fixed="fixedRight"
          >
            <template #default="{ $index }">
              <ElButton
                data-gate-ignore="shell"
                link
                size="small"
                :aria-label="t('c5LowcodeGen.ddl.up')"
                :title="t('c5LowcodeGen.ddl.up')"
                :disabled="$index === 0"
                @click="shiftColumn(editing, $index, -1)"
                ><ArtSvgIcon icon="ri:arrow-up-wide-fill" class="text-[14px]" aria-hidden="true"
              /></ElButton>
              <ElButton
                data-gate-ignore="shell"
                link
                size="small"
                :aria-label="t('c5LowcodeGen.ddl.down')"
                :title="t('c5LowcodeGen.ddl.down')"
                :disabled="$index === editing.columns.length - 1"
                @click="shiftColumn(editing, $index, 1)"
                ><ArtSvgIcon icon="ri:arrow-down-wide-fill" class="text-[14px]" aria-hidden="true"
              /></ElButton>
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
            </template>
          </ElTableColumn>
        </ElTable>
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
    onBeforeUnmount,
    onDeactivated,
    onMounted,
    reactive,
    ref,
    shallowRef
  } from 'vue'
  import { cloneFormValue } from '@/utils/form/deepClone'
  import {
    columnDefaultValue,
    compareModels,
    gradeDdl,
    moveColumn,
    summarizePlan,
    withAuditFields,
    type Change,
    type Model,
    type ModelColumn,
    type Risk
  } from './ddlRiskGrader'
  import { useClipboard, useWindowSize } from '@vueuse/core'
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
  const { copy } = useClipboard({ legacy: true })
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

  const javaTypes = [
    'String',
    'Integer',
    'Long',
    'BigDecimal',
    'Double',
    'LocalDateTime',
    'LocalDate'
  ]
  const activeTab = ref('ai')
  const nl = ref('')
  const drafting = ref(false)
  const confirming = ref(false)
  const candidate = ref<Model | null>(null)
  const tables = ref<ModelRow[]>([])
  const loading = ref(false)
  const ddlVisible = ref(false)
  const ddlText = ref('')
  const colVisible = ref(false)
  const colSaving = ref(false)
  const editing = ref<Model | null>(null)
  const baseline = shallowRef<Model | null>(null)
  const stageNames = ['draft', 'build', 'tables', 'columns', 'preview', 'save', 'apply'] as const
  type Stage = (typeof stageNames)[number]
  type Work = () => Promise<void>
  type StageState = { status: 'idle' | 'loading' | 'failed' | 'done'; error: string; retry?: Work }
  const stages = reactive(
    Object.fromEntries(stageNames.map((name) => [name, { status: 'idle', error: '' }])) as Record<
      Stage,
      StageState
    >
  )
  const managementStages = ['tables', 'columns', 'preview'] as const
  let session = 0
  const resetStage = (key: Stage) => {
    stages[key] = { status: 'idle', error: '' }
  }
  const runStage = async (key: Stage, work: Work, retry: Work) => {
    if (stages[key].status === 'loading') return
    stages[key] = { status: 'loading', error: '' }
    const state = stages[key]
    try {
      await work()
      state.status = 'done'
    } catch (error) {
      state.error =
        error instanceof Error && error.message ? error.message : t('common.session.loadFailed')
      state.retry = retry
      state.status = 'failed'
    }
  }
  const retryStage = async (key: Stage) => {
    if (stages[key].status === 'failed') await stages[key].retry?.()
  }
  const applyAuditTemplate = (model: Model | null) => {
    if (!model) return
    const { columns, added, skipped } = withAuditFields(model.columns)
    model.columns = columns
    ElMessage.success(t('c5LowcodeGen.ddl.inserted', { added, skipped }))
  }
  const shiftColumn = (model: Model | null, index: number, step: -1 | 1) => {
    if (model) model.columns = moveColumn(model.columns, index, step)
  }
  const orderedColumns = (model: Model) =>
    model.columns.map((column, index) => {
      const { _origName, ...rest } = column
      if (rest.id != null && _origName && _origName !== rest.columnName)
        rest.columnNameOld = _origName
      return { ...rest, sort: index + 1 }
    })

  const riskTypes = { safe: 'success', caution: 'warning', high: 'danger' } as const
  const plan = ref<Change[]>([])
  const summary = computed(() => summarizePlan(plan.value))
  const pendingAction = shallowRef<Work>()
  const planTitle = ref('')
  const applying = ref(false)
  const openDdlPlan = (items: Change[], title: string, text: string, action?: Work) => {
    resetStage('apply')
    plan.value = items
    pendingAction.value = action
    planTitle.value = title
    ddlText.value = text
    ddlVisible.value = true
  }
  const riskLabel = (risk: Risk) => t('c5LowcodeGen.ddl.' + risk)
  const describe = (item: Change) => t('c5LowcodeGen.reason.' + item.reason)
  const applyDdlPlan = async (): Promise<void> => {
    const action = pendingAction.value
    if (!action || applying.value || !ddlVisible.value) return
    const current = session
    applying.value = true
    try {
      const highlights = plan.value.filter((item) => item.risk === summary.value.highest)
      const message = [
        planTitle.value,
        t('c5LowcodeGen.ddl.highest', { risk: riskLabel(summary.value.highest) }),
        ...highlights
          .slice(0, 6)
          .map((item) => describe(item) + ' · ' + item.subject.slice(0, 120)),
        ...(highlights.length > 6 ? [t('c5LowcodeGen.ddl.more', { n: highlights.length - 6 })] : [])
      ].join('\n')
      try {
        await ElMessageBox.confirm(message, t('c5LowcodeGen.ddl.confirm'), {
          type: summary.value.highest === 'high' ? 'error' : 'warning',
          closeOnClickModal: false,
          confirmButtonText: t('c5LowcodeGen.ddl.apply')
        })
      } catch {
        return
      }
      if (current !== session || !ddlVisible.value || pendingAction.value !== action) return
      await runStage(
        'apply',
        async () => {
          await action()
          if (current === session) ddlVisible.value = false
        },
        applyDdlPlan
      )
    } finally {
      applying.value = false
    }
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
    drafting.value = false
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
    candidate.value?.columns.push({
      columnName: '',
      columnComment: '',
      javaType: 'String',
      htmlType: 'input',
      isPk: 0,
      isInsert: 1,
      isEdit: 1,
      isList: 1,
      isQuery: 0,
      queryType: 'LIKE'
    })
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
        confirming.value = false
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
  const columnSummary = (model: Model) =>
    model.columns
      .map((col, i) =>
        [
          i + 1,
          col.columnName,
          col.columnType || col.javaType,
          col.isRequired ? 'NOT NULL' : 'NULL',
          columnDefaultValue(col) !== undefined ? 'DEFAULT ' + col.columnDefault : '',
          col.columnComment
        ]
          .filter(Boolean)
          .join(' ')
      )
      .join('\n')
  const loadTables = async (): Promise<void> => {
    if (loading.value) return
    const current = session
    loading.value = true
    await runStage(
      'tables',
      async () => {
        const rows = await fetchGenList()
        if (!Array.isArray(rows)) throw new TypeError(t('c5LowcodeGen.ddl.invalid'))
        if (current === session) tables.value = rows
      },
      loadTables
    )
    loading.value = false
  }

  const closeDialogs = (): void => {
    session++
    ddlVisible.value = false
    colVisible.value = false
    pendingAction.value = undefined
    ElMessageBox.close()
  }

  const copyDdl = async (): Promise<void> => {
    if (!ddlText.value) return
    try {
      await copy(ddlText.value)
      ElMessage.success(t('common.copied'))
    } catch {
      ElMessage.warning(t('common.copyFailed'))
    }
  }

  type ModelRow = Awaited<ReturnType<typeof fetchGenList>>[number]
  type Target = { id: string | number; tableName?: string }
  const requestPlan = async (
    row: Target,
    mode: 'preview' | 'create' | 'sync' | 'force'
  ): Promise<void> => {
    if (colVisible.value || ddlVisible.value || stages.columns.status === 'loading') return
    const current = session
    const { id, tableName: name = '' } = row
    const force = mode === 'force'
    await runStage(
      'preview',
      async () => {
        const statements = await fetchDdlPreview(id, force)
        if (current !== session) return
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
    editing.value?.columns.push({
      columnName: '',
      columnComment: '',
      javaType: 'String',
      htmlType: 'input',
      isPk: 0,
      isInsert: 1,
      isEdit: 1,
      isList: 1,
      isQuery: 0,
      queryType: 'LIKE'
    })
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
        colSaving.value = false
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

  onBeforeUnmount(() => {
    session++
  })
  onMounted(loadTables)
  onDeactivated(closeDialogs)
</script>

<style scoped>
  .plan-panel {
    max-height: 60vh;
    overflow: auto;
    overflow-wrap: anywhere;
  }

  .risk-summary,
  .stage-error,
  .plan-items li {
    display: flex;
    gap: 8px;
    align-items: center;
    padding: 8px 0;
  }

  .risk-summary,
  .stage-error {
    flex-wrap: wrap;
  }

  .stage-error {
    justify-content: space-between;
    padding: 8px 12px;
    margin: 8px 0;
    color: var(--el-text-color-primary);
    overflow-wrap: anywhere;
    background: var(--el-color-danger-light-9);
    border-inline-start: 3px solid var(--el-color-danger);
  }

  .plan-items {
    padding: 0;
    margin: 8px 0;
  }

  .plan-items li {
    align-items: flex-start;
    border-top: 1px solid var(--el-border-color-lighter);
  }

  .plan-items code {
    display: block;
    color: var(--el-text-color-secondary);
  }

  .modeling-pane {
    display: flex;
    flex: 1;
    flex-direction: column;
    min-height: 100%;
  }

  .modeling-composer {
    flex-shrink: 0;
    padding: 14px 16px;
    background: color-mix(in srgb, var(--el-fill-color-light) 55%, var(--default-box-color));
    border: 1px solid var(--default-border);
    border-radius: 10px;
  }

  .modeling-actions {
    display: flex;
    flex-wrap: wrap;
    gap: 8px;
    align-items: center;
    margin-top: 12px;
  }

  .modeling-actions :deep(.el-button + .el-button) {
    margin-left: 0;
  }

  .modeling-tip {
    font-size: 12px;
    line-height: 1.5;
    color: var(--art-gray-500);
  }

  @media (width <= 768px) {
    .modeling-actions .modeling-tip {
      flex-basis: 100%;
    }
  }

  .modeling-empty-stage {
    display: flex;
    flex: 1;
    align-items: center;
    justify-content: center;
    min-height: 280px;
    padding: 24px;
    margin-top: 16px;
    background: color-mix(in srgb, var(--el-fill-color-light) 35%, transparent);
    border: 1px dashed var(--default-border);
    border-radius: 10px;
  }

  .candidate-box {
    padding: 16px;
    margin-top: 16px;
    background: var(--default-box-color);
    border: 1px solid var(--default-border);
    border-radius: 10px;
  }

  .candidate-head {
    display: flex;
    flex-wrap: wrap;
    gap: 12px;
    align-items: center;
    padding-bottom: 12px;
    margin-bottom: 12px;
    border-bottom: 1px solid var(--el-border-color-lighter);
  }

  .candidate-badge {
    display: inline-flex;
    flex-shrink: 0;
    align-items: center;
    justify-content: center;
    width: 34px;
    height: 34px;
    font-size: 18px;
    color: var(--el-color-primary);
    background: color-mix(in srgb, var(--el-color-primary) 10%, transparent);
    border: 1px solid color-mix(in srgb, var(--el-color-primary) 20%, transparent);
    border-radius: 8px;
  }

  .candidate-form {
    flex: 1;
    min-width: 0;
  }

  .candidate-form :deep(.el-form-item) {
    margin-bottom: 0;
  }

  .candidate-footer {
    display: flex;
    flex-wrap: wrap;
    gap: 8px;
    align-items: center;
    justify-content: space-between;
    padding-top: 14px;
    margin-top: 14px;
    border-top: 1px solid var(--el-border-color-lighter);
  }

  .candidate-footer-right {
    display: flex;
    flex-wrap: wrap;
    gap: 8px;
    align-items: center;
  }

  .candidate-footer :deep(.el-button + .el-button) {
    margin-left: 0;
  }

  .manage-pane {
    display: flex;
    flex: 1;
    flex-direction: column;
    height: 100%;
    min-height: 0;
  }

  .manage-table-wrap {
    flex: 1;
    min-height: 0;
  }

  .op-actions {
    display: inline-flex;
    gap: 4px;
    align-items: center;
  }

  .op-actions :deep(.el-button + .el-button) {
    margin-left: 0;
  }

  .ddl-code-block {
    position: relative;
    width: 100%;
  }

  .ddl-pre {
    max-height: 440px;
  }

  .ddl-pre.has-copy {
    padding-right: 72px;
  }

  .ddl-copy-btn {
    position: absolute;
    top: 8px;
    right: 8px;
    padding: 3px 8px;
    color: var(--art-primary-text, var(--el-color-primary));
    background: var(--el-bg-color-overlay, var(--default-box-color));
    border: 1px solid var(--default-border);
    border-radius: 5px;
  }

  /* 页签内容自由增长（候选表/管理表行数不定）：卡片体与 tabs 改 flex 列布局，
     el-tabs__content 内部滚动，防矮视口下被 .el-card__body 裁切不可达 */
  .art-table-card :deep(.el-card__body) {
    display: flex;
    flex-direction: column;
  }

  .art-table-card :deep(.el-tabs) {
    display: flex;
    flex: 1;
    flex-direction: column;
    min-height: 0;
  }

  .art-table-card :deep(.el-tabs__content) {
    display: flex;
    flex: 1;
    flex-direction: column;
    min-height: 0;
    overflow-y: auto;
  }

  .art-table-card :deep(.el-tab-pane) {
    display: flex;
    flex: 1;
    flex-direction: column;
    min-height: 100%;
  }
</style>
