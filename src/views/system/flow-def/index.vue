<!-- 流程定义管理 + 图形流程设计器（对接 /system/flow）：设计→绑定表单/字段权限→部署→发起（带业务数据）走通 -->
<template>
  <div class="flow-def-page art-full-height">
    <ElCard class="art-table-card">
      <div class="flow-toolbar">
        <ElButton
          data-gate-action="edit"
          v-perm="'sys:flow:design'"
          type="primary"
          @click="openDesigner"
          ><ArtSvgIcon icon="ri:add-line" class="btn-icon" />{{
            $t('pages.system.flowDef.designFlow')
          }}</ElButton
        >
        <ElButton data-gate-action="query" :loading="loading" @click="loadData"
          ><ArtSvgIcon icon="ri:refresh-line" class="btn-icon" />{{
            $t('pages.system.flowDef.refresh')
          }}</ElButton
        >
        <ElInput
          v-model="keyword"
          clearable
          class="flow-search"
          :placeholder="defText('search')"
          :aria-label="defText('search')"
        />
        <div class="flow-filters" role="group" :aria-label="t('pages.system.flowDef.status')">
          <ElButton
            v-for="key in filterKeys"
            :key="key"
            round
            size="small"
            data-gate-action="query"
            :type="publishFilter === key ? 'primary' : 'default'"
            :aria-pressed="publishFilter === key"
            @click="publishFilter = key"
            >{{ defText(key) }} · {{ filtered.counts[key] }}</ElButton
          >
        </div>
      </div>
      <ElAlert
        v-if="loadFailed"
        type="error"
        :closable="false"
        :title="t('common.session.loadFailed')"
      >
        <ElButton data-gate-action="query" link @click="loadData">{{
          t('common.session.retry')
        }}</ElButton>
      </ElAlert>

      <!-- 表格自由增长：包一层 flex:1 定高壳内部滚动，防矮视口裁切 -->
      <div class="flow-table-wrap">
        <ElTable v-loading="loading" :data="filteredTableData" height="100%">
          <template #empty>
            <ArtEmptyState
              v-if="!loading"
              scene="empty-flow"
              size="compact"
              :description="
                keyword || publishFilter !== 'all' ? defText('noMatches') : $t('common.noData')
              "
            />
            <span v-else aria-hidden="true" />
          </template>
          <ElTableColumn
            type="index"
            :label="$t('table.column.index')"
            width="64"
            :fixed="fixedLeft"
          />
          <ElTableColumn
            prop="flowCode"
            :label="$t('pages.system.flowDef.flowCode')"
            min-width="150"
            class-name="font-mono-code"
            show-overflow-tooltip
            :fixed="fixedLeft"
          />
          <ElTableColumn
            prop="flowName"
            :label="$t('pages.system.flowDef.flowName')"
            min-width="160"
            show-overflow-tooltip
          />
          <ElTableColumn
            prop="version"
            :label="$t('pages.system.flowDef.version')"
            width="90"
            class-name="tabular-nums"
          />
          <ElTableColumn :label="$t('pages.system.flowDef.status')" width="110">
            <template #default="{ row }">
              <ElTag :type="row.isPublish === 1 ? 'success' : 'info'">
                {{
                  row.isPublish === 1
                    ? $t('pages.system.flowDef.published')
                    : $t('pages.system.flowDef.unpublished')
                }}
              </ElTag>
            </template>
          </ElTableColumn>
          <ElTableColumn
            prop="createTime"
            :label="$t('pages.system.flowDef.createTime')"
            width="176"
            class-name="tabular-nums"
          >
            <template #default="{ row }">{{ formatTableTime(row.createTime) }}</template>
          </ElTableColumn>
          <ElTableColumn
            :label="$t('pages.system.flowDef.actions')"
            width="108"
            :fixed="fixedRight"
          >
            <template #default="{ row }">
              <ElButton
                data-gate-action="edit"
                link
                type="primary"
                @click="start(row as FlowDefinition)"
                ><ArtSvgIcon icon="ri:play-circle-line" class="btn-icon" />{{
                  $t('pages.system.flowDef.start')
                }}</ElButton
              >
            </template>
          </ElTableColumn>
        </ElTable>
      </div>
    </ElCard>

    <!-- 图形流程设计器 -->
    <ElDialog
      v-model="designerVisible"
      :before-close="beforeDesignerClose"
      :title="$t('pages.system.flowDef.designerTitle')"
      width="min(880px, 94vw)"
      align-center
      destroy-on-close
      class="flow-designer-dialog"
      :close-on-click-modal="false"
    >
      <ElForm ref="designFormRef" :model="design" :label-width="designLabelWidth">
        <FlowDefinitionFields
          v-model:flow-code="design.flowCode"
          v-model:flow-name="design.flowName"
          v-model:form-key="design.formKey"
          :forms="forms"
          :invalid-code="
            checked && publishReport.issues.some((item) => item.code === 'codeInvalid')
          "
          @form-change="onFormChange"
        >
          <ElCol :span="24">
            <ElFormItem :label="$t('pages.system.flowDef.approvalNodes')">
              <ElButton data-gate-action="edit" type="primary" @click="addNode"
                ><ArtSvgIcon icon="ri:add-line" class="btn-icon" />{{
                  $t('pages.system.flowDef.addNode')
                }}</ElButton
              >
            </ElFormItem>
          </ElCol>
        </FlowDefinitionFields>
      </ElForm>

      <FlowPublishCheck v-if="checked" :publish-report="publishReport" />
      <FlowNodeEditor
        v-model="design.nodes"
        :roles="roles"
        :depts="depts"
        :users="users"
        :search-users="searchUsers"
        :user-searching="userSearching"
        :checked="checked"
        :issues="publishReport.issues"
      >
        <template #candidateAction="{ node, ci }">
          <ElButton
            data-gate-action="delete"
            v-if="node.candidates.length > 1"
            link
            type="danger"
            @click="node.candidates.splice(ci, 1)"
            :aria-label="t('c6LowcodeSlim.flow.removeCandidate')"
            ><ArtSvgIcon icon="ri:close-line"
          /></ElButton>
        </template>
        <template #nodeActions="{ node, idx }">
          <ElButton data-gate-action="edit" link type="primary" @click="addCandidate(node)">{{
            $t('pages.system.flowDef.addCandidate')
          }}</ElButton>
          <ElButton
            data-gate-action="edit"
            v-if="design.formKey"
            link
            type="warning"
            @click="openPerms(node)"
            >{{ $t('pages.system.flowDef.fieldPerms') }}</ElButton
          >
          <ElButton data-gate-action="delete" link type="danger" @click="removeNode(idx)">{{
            $t('pages.system.flowDef.delete')
          }}</ElButton>
        </template>
      </FlowNodeEditor>

      <template #footer>
        <ElButton data-gate-action="query" @click="runPrePublishCheck">{{
          defText('check')
        }}</ElButton>
        <ElButton data-gate-ignore="shell" @click="cancelDesigner">{{
          $t('common.cancel')
        }}</ElButton>
        <ElButton
          data-gate-action="edit"
          v-perm="'sys:flow:design'"
          type="primary"
          :loading="deploying"
          @click="submitDesign"
          >{{ $t('pages.system.flowDef.deploy') }}</ElButton
        >
      </template>
    </ElDialog>

    <!-- 节点字段权限配置 -->
    <ElDialog
      v-model="permsVisible"
      :before-close="beforePermsClose"
      :title="$t('pages.system.flowDef.fieldPermsTitle')"
      width="min(480px, 94vw)"
      align-center
      destroy-on-close
      :close-on-click-modal="false"
    >
      <FlowFieldPermissions
        :fields="fields"
        :perm-draft="permDraft"
        @change="(field, value) => (permDraft[field] = value)"
      />
      <template #footer>
        <ElButton data-gate-ignore="shell" @click="cancelPerms">{{ $t('common.cancel') }}</ElButton>
        <ElButton data-gate-action="edit" type="primary" @click="savePerms">{{
          $t('pages.system.flowDef.save')
        }}</ElButton>
      </template>
    </ElDialog>

    <!-- 发起：带业务表单填写 -->
    <ElDialog
      v-model="startVisible"
      :before-close="beforeStartClose"
      :title="
        $t('pages.system.flowDef.startTitle', { name: startCtx.flowName || startCtx.flowCode })
      "
      width="min(600px, 94vw)"
      align-center
      destroy-on-close
      :close-on-click-modal="false"
    >
      <FlowStartFields
        v-model:business-id="startBusinessId"
        v-model:start-time="leaveForm.startTime"
        v-model:end-time="leaveForm.endTime"
        v-model:reason="leaveForm.reason"
        :design-label-width="designLabelWidth"
        :leave="startCtx.flowCode === 'leave'"
      />
      <ApprovalForm
        v-if="startForm.schema"
        ref="startFormRef"
        :schema="startForm.schema"
        :option-json="startForm.option"
      />
      <template #footer>
        <ElButton data-gate-ignore="shell" @click="cancelStart">{{ $t('common.cancel') }}</ElButton>
        <ElButton data-gate-action="edit" type="primary" :loading="starting" @click="submitStart">{{
          $t('pages.system.flowDef.start')
        }}</ElButton>
      </template>
    </ElDialog>
  </div>
</template>

<script setup lang="ts">
  import { onActivated, onBeforeUnmount } from 'vue'
  import FlowDefinitionFields from './components/FlowDefinitionFields.vue'
  import FlowNodeEditor from './components/FlowNodeEditor.vue'
  import FlowPublishCheck from './components/FlowPublishCheck.vue'
  import FlowFieldPermissions from './components/FlowFieldPermissions.vue'
  import FlowStartFields from './components/FlowStartFields.vue'
  import { collectFormFields, type DesignNode, type FormField } from './design'
  import type { FlowDefinition } from '@/api/system-manage'
  import {
    candidateToken,
    filterFlowDefinitions,
    validateFlowDefForPublish,
    type PublishFilter
  } from './composables/useFlowDefValidation'
  import { useFormDirtyGuard } from '@/hooks/core/useFormDirtyGuard'
  import ArtEmptyState from '@/components/core/others/art-empty-state/index.vue'
  import type { FormInstance } from 'element-plus'
  import { computed, onDeactivated, onMounted, reactive, ref, watch } from 'vue'
  import { useWindowSize } from '@vueuse/core'
  import { ElMessageBox } from 'element-plus'
  import { useI18n } from 'vue-i18n'
  import formCreate from '@form-create/element-ui'
  import ApprovalForm from '../flow-center/components/ApprovalForm.vue'
  import {
    fetchFlowDefinitions,
    fetchLeaveStart,
    fetchFlowStartBy,
    fetchFlowStartForm,
    fetchFlowDesign
  } from '@/api/system-manage'
  import { useUserSelectSearch } from '@/hooks'
  import { useFlowDesignOptions } from './composables/useFlowDesignOptions'
  import { fetchFormByKey } from '@/api/form'
  import { ElMessage } from 'element-plus'
  import { formatTableTime } from '@/utils/date'
  import { isNoAnswerYet } from '@/utils/http/error'

  defineOptions({ name: 'FlowDef' })

  const { t, locale } = useI18n()
  const { width: viewportWidth } = useWindowSize()
  const fixedLeft = computed(() => (viewportWidth.value >= 768 ? 'left' : false))
  const fixedRight = computed(() => (viewportWidth.value >= 768 ? 'right' : false))
  const designLabelWidth = computed(() => (locale.value === 'en' ? '124px' : '90px'))

  const tableData = ref<FlowDefinition[]>([])
  const keyword = ref('')
  const filterKeys = ['all', 'published', 'unpublished'] as const
  const publishFilter = ref<PublishFilter>('all')
  const filtered = computed(() =>
    filterFlowDefinitions(tableData.value, keyword.value, publishFilter.value)
  )
  const filteredTableData = computed(() => filtered.value.rows)
  const defText = (key: string, params?: Record<string, unknown>) =>
    t(`c5LowcodeFlow.flowDef.${key}`, params ?? {})
  const loadFailed = ref(false)
  const loading = ref(true)
  const { roles, depts, forms, loadOptions, invalidateOptions } = useFlowDesignOptions()
  // 「指定用户」候选人远程搜索：成千账号场景不下全量（默认 50 条 + 关键字防抖查询）
  const {
    userOptions: users,
    userSearching,
    searchUsers,
    syncSelected,
    ensureUsers
  } = useUserSelectSearch()

  const designerVisible = ref(false)
  const deploying = ref(false)
  const design = reactive<{
    flowCode: string
    flowName: string
    formKey: string
    nodes: DesignNode[]
  }>({ flowCode: '', flowName: '', formKey: '', nodes: [] })

  const { markClean: markDesignerClean, beforeClose: beforeDesignerClose } = useFormDirtyGuard(
    () => design,
    {
      enabled: designerVisible,
      watchRouteLeave: true
    }
  )
  const cancelDesigner = () =>
    beforeDesignerClose(() => {
      designerVisible.value = false
    })

  // 同步全部已选用户，防止某一节点搜索后其他节点只显示用户编号。
  const userCandidateIds = computed(() =>
    design.nodes.flatMap((n) =>
      n.candidates.filter((c) => c.type === 'user' && c.value !== '').map((c) => c.value)
    )
  )
  watch(userCandidateIds, (ids) => syncSelected(ids))

  // 字段权限
  const permsVisible = ref(false)
  const fields = ref<FormField[]>([])
  const permDraft = reactive<Record<string, string>>({})
  const { markClean: markPermsClean, beforeClose: beforePermsClose } = useFormDirtyGuard(
    () => permDraft,
    {
      enabled: permsVisible,
      watchRouteLeave: true
    }
  )
  const cancelPerms = () =>
    beforePermsClose(() => {
      permsVisible.value = false
    })

  const permNode = ref<DesignNode | null>(null)

  // 发起表单
  const startVisible = ref(false)
  const starting = ref(false)
  const startBusinessId = ref('')
  const leaveForm = reactive({ startTime: '', endTime: '', reason: '' })
  const startCtx = reactive<{ flowCode: string; flowName: string }>({ flowCode: '', flowName: '' })
  const startForm = reactive<{ schema: string; option: string }>({ schema: '', option: '' })
  const startFormRef = ref<InstanceType<typeof ApprovalForm> | null>(null)

  const startDraft = () => ({
    businessId: startBusinessId.value,
    leave: leaveForm,
    fields: startFormRef.value?.ready ? startFormRef.value.getFormData() : undefined
  })
  const { markClean: markStartClean, beforeClose: beforeStartClose } = useFormDirtyGuard(
    startDraft,
    {
      enabled: startVisible,
      watchRouteLeave: true
    }
  )
  const cancelStart = () =>
    beforeStartClose(() => {
      startVisible.value = false
    })

  // 动态表单异步挂载，字段默认值就绪后再记录基线。
  watch(
    () => startFormRef.value?.ready,
    (ready) => {
      if (ready && startVisible.value) markStartClean()
    }
  )
  let loadSeq = 0
  let startSeq = 0
  let permSeq = 0
  let designerSeq = 0
  let active = true
  watch(
    startVisible,
    (open) => {
      if (!open) {
        startSeq++
        starting.value = false
      }
    },
    { flush: 'sync' }
  )
  watch(
    permsVisible,
    (open) => {
      if (!open) {
        permSeq++
        permNode.value = null
      }
    },
    { flush: 'sync' }
  )
  watch(
    [designerVisible, () => design.formKey],
    () => {
      permSeq++
      permsVisible.value = false
    },
    { flush: 'sync' }
  )
  watch(
    designerVisible,
    () => {
      designerSeq++
      deploying.value = false
    },
    { flush: 'sync' }
  )

  const loadData = async (): Promise<void> => {
    if (!active) return
    const seq = ++loadSeq
    loadFailed.value = false
    loading.value = true
    try {
      const data = await fetchFlowDefinitions()
      if (seq === loadSeq) tableData.value = data || []
    } catch {
      if (seq === loadSeq) loadFailed.value = true
    } finally {
      if (seq === loadSeq) loading.value = false
    }
  }

  const refresh = () => {
    void loadData()
    void loadOptions()
  }
  onMounted(refresh)

  const closeDialogs = (): void => {
    designerVisible.value = false
    permsVisible.value = false
    startVisible.value = false
    ElMessageBox.close()
  }

  // ==================== 发起（带表单） ====================

  const start = async (row: { flowCode: string; flowName?: string }): Promise<void> => {
    if (!active) return
    designerVisible.value = false
    permsVisible.value = false
    startVisible.value = false
    const seq = ++startSeq
    startCtx.flowCode = row.flowCode
    startCtx.flowName = row.flowName || ''
    startBusinessId.value = row.flowCode.toUpperCase() + '-' + Date.now()
    leaveForm.startTime = ''
    leaveForm.endTime = ''
    leaveForm.reason = ''
    startForm.schema = ''
    startForm.option = ''
    if (row.flowCode !== 'leave') {
      try {
        const f = await fetchFlowStartForm(row.flowCode)
        if (seq !== startSeq) return
        if (f?.hasForm) {
          startForm.schema = f.schema
          startForm.option = f.option || ''
        }
      } catch {
        return
      }
    }
    markStartClean()
    startVisible.value = true
  }

  const submitStart = async (): Promise<void> => {
    if (starting.value || !startVisible.value) return
    const seq = startSeq
    if (!startBusinessId.value) {
      ElMessage.warning(t('pages.system.flowDef.msgBusinessIdRequired'))
      return
    }
    if (startCtx.flowCode === 'leave') {
      if (!leaveForm.startTime || !leaveForm.endTime) {
        ElMessage.warning(t('pages.system.flowDef.leaveTimeRequired'))
        return
      }
      if (!leaveForm.reason.trim()) {
        ElMessage.warning(t('pages.system.flowDef.leaveReasonRequired'))
        return
      }
      if (leaveForm.endTime <= leaveForm.startTime) {
        ElMessage.warning(t('pages.system.flowDef.leaveEndAfterStart'))
        return
      }
    }
    starting.value = true
    try {
      if (startCtx.flowCode === 'leave') {
        await fetchLeaveStart({
          businessId: startBusinessId.value,
          startTime: leaveForm.startTime,
          endTime: leaveForm.endTime,
          reason: leaveForm.reason.trim()
        })
      } else {
        let variable: Record<string, unknown> | undefined
        if (startForm.schema) {
          if (!startFormRef.value) return
          try {
            await startFormRef.value.validate()
            if (seq !== startSeq) return
          } catch {
            if (seq !== startSeq) return
            ElMessage.warning(t('pages.system.flowDef.msgFormIncomplete'))
            return
          }
          variable = startFormRef.value.getFormData()
        }
        await fetchFlowStartBy(startCtx.flowCode, startBusinessId.value, { variable })
      }
      if (seq !== startSeq) return
      ElMessage.success(t('pages.system.flowDef.msgStarted'))
      startVisible.value = false
    } catch (e) {
      if (seq === startSeq && isNoAnswerYet(e)) {
        // 服务端还没答复、多半还在处理（提示已经给过）：关掉窗口，免得留着表单让人再点一次
        startVisible.value = false
      }
    } finally {
      if (seq === startSeq) starting.value = false
    }
  }

  // ==================== 设计器 ====================

  const newNode = (name: string): DesignNode => ({
    name,
    candidates: [{ type: 'role', value: 'admin' }],
    fieldPerms: {}
  })

  const openDesigner = (): void => {
    if (!active) return
    startSeq++
    permSeq++
    checked.value = false
    permsVisible.value = false
    startVisible.value = false
    Object.assign(design, {
      flowCode: '',
      flowName: '',
      formKey: '',
      nodes: [newNode(t('pages.system.flowDef.defaultDeptApproval'))]
    })
    // 编辑回显兜底：打开时按 id 精确补拉 user 候选人选项（新建时为空集合，直接跳过）
    void ensureUsers(userCandidateIds.value)
    markDesignerClean()
    designerVisible.value = true
  }

  const addNode = (): void => {
    design.nodes.push(newNode(t('pages.system.flowDef.approvalNodes')))
  }
  const removeNode = (idx: number): void => {
    design.nodes.splice(idx, 1)
  }
  const addCandidate = (node: DesignNode): void => {
    node.candidates.push({ type: 'role', value: '' })
  }
  const onFormChange = (): void => {
    // 换表单后清空各节点已配的字段权限
    design.nodes.forEach((n) => (n.fieldPerms = {}))
  }

  const parseFields = (schema: string): FormField[] => {
    try {
      return collectFormFields(formCreate.parseJson(schema))
    } catch {
      return []
    }
  }

  const openPerms = async (node: DesignNode): Promise<void> => {
    if (!active || !designerVisible.value || !design.formKey || !design.nodes.includes(node)) return
    startVisible.value = false
    permsVisible.value = false
    const seq = ++permSeq
    permNode.value = node
    try {
      const detail = await fetchFormByKey(design.formKey)
      if (seq !== permSeq || !designerVisible.value || !design.nodes.includes(node)) return
      fields.value = parseFields(detail?.formSchema || '')
      Object.keys(permDraft).forEach((k) => delete permDraft[k])
      fields.value.forEach((f) => (permDraft[f.field] = node.fieldPerms[f.field] || 'WRITE'))
      markPermsClean()
      permsVisible.value = true
    } catch {
      /* http 拦截器已弹错 */
    }
  }

  const savePerms = (): void => {
    if (permNode.value) {
      // 仅保存非默认（非 WRITE）权限，减少冗余
      const perms: Record<string, string> = {}
      Object.entries(permDraft).forEach(([f, p]) => {
        if (p && p !== 'WRITE') perms[f] = p
      })
      permNode.value.fieldPerms = perms
    }
    permsVisible.value = false
  }

  const checked = ref(false)
  const publishReport = computed(() => validateFlowDefForPublish(design, tableData.value))

  const runPrePublishCheck = () => {
    checked.value = true
    return publishReport.value
  }
  const designFormRef = ref<FormInstance>()
  const submitDesign = async (): Promise<void> => {
    if (!designerVisible.value || deploying.value) return
    const seq = designerSeq
    deploying.value = true
    try {
      runPrePublishCheck()
      const valid = await designFormRef.value?.validate().catch(() => false)
      if (seq !== designerSeq || !valid || !publishReport.value.valid) return
      const nodes = design.nodes.map((n) => ({
        name: n.name.trim(),
        candidates: n.candidates.map(candidateToken).filter(Boolean),
        fieldPerms: n.fieldPerms
      }))
      await fetchFlowDesign({
        flowCode: design.flowCode.trim(),
        flowName: design.flowName.trim(),
        formKey: design.formKey || null,
        nodes
      })
      if (seq !== designerSeq) return
      ElMessage.success(t('pages.system.flowDef.msgDeployed'))
      designerVisible.value = false
      loadData()
    } catch {
      /* http 拦截器已弹错 */
    } finally {
      if (seq === designerSeq) deploying.value = false
    }
  }

  const invalidate = () => {
    active = false
    invalidateOptions()
    loadSeq++
    startSeq++
    permSeq++
    designerSeq++
  }
  onDeactivated(() => {
    invalidate()
    closeDialogs()
  })
  onActivated(() => {
    if (active) return
    active = true
    refresh()
  })
  onBeforeUnmount(invalidate)
</script>

<style lang="scss" scoped>
  @use './flow-list';
</style>
<style lang="scss">
  @use './flow-dialog';
</style>
