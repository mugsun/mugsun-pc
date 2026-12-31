<!-- 审批中心：待办/我发起/已办/抄送我的 + 通用审批抽屉（表单渲染·流程图进度·时间轴·下一节点预测·buttonList 动作） -->
<template>
  <div class="flow-center-page art-full-height">
    <ApprovalTaskTabs
      v-model="tab"
      :rows="rows"
      :loading="loading"
      @change="onTabChange"
      @load="load"
      @claim="claim"
      @detail="openDetail"
      @revoke="revoke"
    />

    <!-- 通用审批抽屉 -->
    <ElDrawer
      v-model="detailVisible"
      :title="detailTitle"
      @close="detailVisible = false"
      size="min(620px, 94vw)"
      :destroy-on-close="true"
    >
      <ElAlert
        v-if="detailFailed"
        type="error"
        :closable="false"
        :title="invalidForm ? $t('common.session.invalidForm') : $t('common.session.loadFailed')"
      >
        <ElButton data-gate-action="query" type="primary" link @click="retryDetail">{{
          $t('common.session.retry')
        }}</ElButton>
      </ElAlert>
      <ElSkeleton v-else-if="detailLoading" animated :rows="6" />
      <div v-else-if="detailReady" class="fc-detail" :key="detailSeq" :inert="submitting">
        <ElDivider content-position="left">{{
          $t('pages.system.flowCenter.progressDivider')
        }}</ElDivider>
        <FlowProgress :nodes="progress" />

        <ElDivider content-position="left">{{
          $t('pages.system.flowCenter.formDivider')
        }}</ElDivider>
        <ApprovalForm
          v-if="form.schema"
          :key="detailSeq"
          :generation="detailSeq"
          @invalid="onInvalidForm"
          ref="formRef"
          :schema="form.schema"
          :option-json="form.option"
          :data="form.data"
          :perms="form.fieldPerms"
          :readonly="mode !== 'todo'"
        />
        <ElDescriptions v-else-if="form.data?.startTime" :column="1" border size="small">
          <ElDescriptionsItem :label="$t('pages.system.flowCenter.leaveStart')">{{
            form.data.startTime
          }}</ElDescriptionsItem>
          <ElDescriptionsItem :label="$t('pages.system.flowCenter.leaveEnd')">{{
            form.data.endTime
          }}</ElDescriptionsItem>
          <ElDescriptionsItem :label="$t('pages.system.flowCenter.leaveReason')">{{
            form.data.reason
          }}</ElDescriptionsItem>
        </ElDescriptions>
        <ArtEmptyState
          scene="empty-flow"
          size="compact"
          v-else
          :description="$t('pages.system.flowCenter.noForm')"
        />

        <template v-if="aiWritebackVars.length">
          <ElDivider content-position="left">{{
            $t('pages.system.flowCenter.aiVarsDivider')
          }}</ElDivider>
          <ElDescriptions :column="1" border size="small">
            <ElDescriptionsItem v-for="item in aiWritebackVars" :key="item.key" :label="item.label">
              {{ item.value }}
            </ElDescriptionsItem>
          </ElDescriptions>
        </template>

        <template v-if="mode === 'todo'">
          <ElDivider content-position="left">{{
            $t('pages.system.flowCenter.nextApproverDivider')
          }}</ElDivider>
          <div v-if="nextApprovers.length" class="fc-next">
            <div v-for="na in nextApprovers" :key="na.nodeCode" class="fc-next-node">
              <span class="fc-next-name">{{ na.nodeName }}</span>
              <template v-if="na.end"
                ><ElTag size="small" type="info">{{
                  $t('pages.system.flowCenter.flowEnd')
                }}</ElTag></template
              >
              <template v-else>
                <ElTag v-for="a in na.approvers" :key="a.id" size="small" class="fc-next-tag">{{
                  a.name
                }}</ElTag>
                <span v-if="!na.approvers.length" class="fc-next-empty">{{
                  $t('pages.system.flowCenter.noneText')
                }}</span>
              </template>
            </div>
          </div>
          <ArtEmptyState
            scene="empty-flow"
            size="compact"
            v-else
            :description="$t('pages.system.flowCenter.noNextNode')"
          />

          <ElDivider content-position="left">{{
            $t('pages.system.flowCenter.opinionDivider')
          }}</ElDivider>
          <ElInput
            v-model="opinion"
            type="textarea"
            :rows="2"
            :placeholder="$t('pages.system.flowCenter.optional')"
          />
        </template>

        <ApprovalHistory :history="history" />
      </div>

      <template v-if="canHandle" #footer>
        <ApprovalActions
          :buttons="buttonList"
          :submitting="submitting"
          @pass="doPass"
          @operation="openOp"
        />
      </template>
    </ElDrawer>

    <!-- 二级动作对话框（退回/转办/委派/加减签/抄送/作废） -->
    <ApprovalOperationDialog
      v-model="opVisible"
      v-model:node-code="opForm.nodeCode"
      v-model:message="opForm.message"
      v-model:handlers="opForm.handlers"
      :op-title="opTitle"
      :op-kind="opKind"
      :op-action="opAction"
      :op-errors="opErrors"
      :users="users"
      :user-load-error="userLoadError"
      :user-searching="userSearching"
      :search-users="searchUsers"
      :back-nodes="backNodes"
      :history="history"
      :current-code="current?.nodeCode"
      :submitting="submitting"
      :can-handle="canHandle"
      @selection="syncSelected"
      @submit="submitOp"
    />
  </div>
</template>

<script setup lang="ts">
  import { requiresReason, validateApprovalOp } from './composables/useApprovalTimeline'
  import type { FlowNode, FlowTask } from '@/api/system-manage'
  import ApprovalTaskTabs from './components/ApprovalTaskTabs.vue'
  import ApprovalHistory from './components/ApprovalHistory.vue'
  import ApprovalActions from './components/ApprovalActions.vue'
  import ApprovalOperationDialog from './components/ApprovalOperationDialog.vue'
  import ArtEmptyState from '@/components/core/others/art-empty-state/index.vue'
  import {
    ref,
    shallowRef,
    reactive,
    computed,
    watch,
    onMounted,
    onActivated,
    onBeforeUnmount,
    onDeactivated
  } from 'vue'
  import { useI18n } from 'vue-i18n'
  import { ElMessage, ElMessageBox } from 'element-plus'

  import FlowProgress from './components/FlowProgress.vue'
  import ApprovalForm from './components/ApprovalForm.vue'
  import {
    fetchFlowMyTodo,
    fetchFlowClaimList,
    fetchFlowClaim,
    fetchFlowMyStarted,
    fetchFlowMyDone,
    fetchFlowMyCopy,
    fetchFlowProgress,
    fetchFlowHistory,
    fetchFlowNextApprovers,
    fetchFlowTaskButtons,
    fetchFlowTaskForm,
    fetchFlowInstanceForm,
    fetchFlowHandle,
    fetchFlowReject,
    fetchFlowRejectNode,
    fetchFlowRevoke,
    fetchFlowTerminate,
    fetchFlowOperation,
    fetchFlowCopy,
    fetchFlowBackNodes,
    fetchFlowTaskUserSelect
  } from '@/api/system-manage'
  import { useUserSelectSearch } from '@/hooks/core/useUserSelectSearch'
  import { useAsyncSession } from '@/hooks/core/useAsyncSession'
  import { createFlowActionLock } from './composables/createFlowActionLock'
  import { isNoAnswerYet } from '@/utils/http/error'

  defineOptions({ name: 'FlowCenter' })

  const { t } = useI18n()
  let loadSeq = 0
  let opSeq = 0
  let tabSeq = 0
  let active = true

  const LOADERS: Record<string, () => Promise<FlowTask[]>> = {
    todo: fetchFlowMyTodo,
    claim: fetchFlowClaimList,
    started: fetchFlowMyStarted,
    done: fetchFlowMyDone,
    copy: fetchFlowMyCopy
  }

  const tab = ref('todo')
  const rows = ref<FlowTask[]>([])
  const loading = ref(true)

  // 详情抽屉
  const detailVisible = ref(false)
  type Task = Pick<FlowTask, 'taskId' | 'instanceId' | 'businessId' | 'nodeCode'>
  type Mode = 'todo' | 'view'
  const mode = ref<Mode>('view')
  const current = shallowRef<Readonly<Task>>()
  const loadSnapshot = async (task: Readonly<Task>, action: Mode) => {
    const todo = action === 'todo'
    if (task.instanceId === '' || (todo && task.taskId === '')) throw new Error('Missing task')
    const [progress, history, source, buttons, next] = await Promise.all([
      fetchFlowProgress(task.instanceId),
      fetchFlowHistory(task.instanceId),
      todo ? fetchFlowTaskForm(task.taskId) : fetchFlowInstanceForm(task.instanceId),
      todo ? fetchFlowTaskButtons(task.taskId) : [],
      todo ? fetchFlowNextApprovers(task.taskId) : []
    ])
    if (
      !source ||
      typeof source !== 'object' ||
      Array.isArray(source) ||
      (source.taskId != null && todo && String(source.taskId) !== String(task.taskId)) ||
      (source.instanceId != null && String(source.instanceId) !== String(task.instanceId)) ||
      (source.hasForm == null && !('data' in source)) ||
      (source.hasForm && (!source.schema || typeof source.schema !== 'string')) ||
      ![progress, history, buttons, next].every(Array.isArray)
    ) {
      throw new Error('Incomplete task details')
    }
    return {
      task,
      action,
      progress,
      history,
      buttons,
      next,
      form: {
        schema: source.hasForm ? source.schema : '',
        option: source.option ?? '',
        data: source.data ?? {},
        fieldPerms: source.fieldPerms ?? {}
      }
    }
  }
  const detail = useAsyncSession<Awaited<ReturnType<typeof loadSnapshot>>, string | number>()
  const detailSeq = detail.seq
  const detailLoading = computed(() => detail.status.value === 'loading')
  const invalidForm = ref(false)
  const detailFailed = computed(() => detail.status.value === 'error')
  const detailReady = computed(
    () =>
      detailVisible.value &&
      detail.status.value === 'ready' &&
      detail.data.value?.task === current.value &&
      detail.data.value?.action === mode.value
  )
  const progress = computed(() => detail.data.value?.progress ?? [])
  const history = computed(() => detail.data.value?.history ?? [])

  const nextApprovers = computed(() => detail.data.value?.next ?? [])
  const buttonList = computed(() => detail.data.value?.buttons ?? [])
  const form = computed(
    () => detail.data.value?.form ?? { schema: '', option: '', data: {}, fieldPerms: {} }
  )
  const formRef = ref<InstanceType<typeof ApprovalForm>>()
  const canHandle = computed(
    () =>
      detailReady.value &&
      mode.value === 'todo' &&
      current.value?.taskId === detail.targetKey.value &&
      (!form.value.schema ||
        (!!formRef.value?.ready && formRef.value.generation() === detailSeq.value))
  )
  const onInvalidForm = (seq?: number) => {
    if (seq !== detailSeq.value) return
    invalidForm.value = true
    detail.status.value = 'error'
    detail.data.value = null
  }
  // 目标人员远程搜索（默认 50 条 + 关键字防抖查询）：候选人按当前打开的这条待办去取，办理人不需要用户管理的权限；
  // 打开动作弹窗时才请求，取不到时原因显示在选人框下方
  const {
    userOptions: users,
    userSearching,
    userLoadError,
    searchUsers,
    loadUsers,
    syncSelected
  } = useUserSelectSearch({
    immediate: false,
    fetcher: (keyword) =>
      current.value && canHandle.value && opKind.value === 'user'
        ? fetchFlowTaskUserSelect(current.value.taskId, keyword)
        : Promise.resolve([])
  })
  const opinion = ref('')
  const submitting = ref(false)

  // 二级动作对话框
  const opVisible = ref(false)
  const opAction = ref('')
  const backNodes = ref<FlowNode[]>([])
  const opForm = reactive<{ message: string; handlers: Array<string | number>; nodeCode: string }>({
    message: '',
    handlers: [],
    nodeCode: ''
  })

  const opChecked = ref(false)
  const opValidation = computed(() => validateApprovalOp(opAction.value, opForm, backNodes.value))
  const opErrors = computed(() => (opChecked.value ? opValidation.value.errors : {}))

  // Every asynchronous continuation must still belong to this tab, detail and operation.
  const generation = () => {
    const ticket = { tab: tabSeq, detail: detailSeq.value, op: opSeq }
    return () =>
      active && ticket.tab === tabSeq && ticket.detail === detailSeq.value && ticket.op === opSeq
  }
  const detailTitle = computed(() =>
    mode.value === 'todo'
      ? t('pages.system.flowCenter.titleHandle', { name: current.value?.businessId ?? '' })
      : t('pages.system.flowCenter.titleDetail', { name: current.value?.businessId ?? '' })
  )
  const btn = (code: string): boolean => buttonList.value.includes(code)

  const load = async (): Promise<void> => {
    if (!active) return
    const seq = ++loadSeq
    loading.value = true
    try {
      const data = (await LOADERS[tab.value]()) || []
      if (seq === loadSeq) rows.value = data
    } catch {
      /* http 拦截器已弹错 */
    } finally {
      if (seq === loadSeq) loading.value = false
    }
  }
  const invalidateTab = () => {
    tabSeq++
    loadSeq++
    loading.value = false
    rows.value = []
    closeDialogs()
  }
  watch(tab, invalidateTab, { flush: 'sync' })
  const onTabChange = (name: string | number = tab.value): void => {
    // The synchronous model watcher owns invalidation. Ignore delayed events for an old tab.
    if (!active || name !== tab.value) return
    void load()
  }

  const lockTask = createFlowActionLock()
  const lockInstance = createFlowActionLock()
  const claim = async (row: FlowTask): Promise<void> => {
    const id = row.taskId
    if ((typeof id !== 'number' && typeof id !== 'string') || id === '') return
    if (!active || tab.value !== 'claim' || !rows.value.includes(row)) return
    const release = lockTask(id)
    if (!release) return
    const currentRequest = generation()
    try {
      await fetchFlowClaim(id)
      if (!currentRequest() || !rows.value.includes(row) || row.taskId !== id) return
      ElMessage.success(t('pages.system.flowCenter.claimed'))
      await load()
    } catch {
      /* http 拦截器已弹错 */
    } finally {
      release()
    }
  }

  const resetOp = () => {
    opSeq++
    opChecked.value = false
    opAction.value = ''
    opVisible.value = false
    backNodes.value = []
    Object.assign(opForm, { message: '', handlers: [], nodeCode: '' })
    syncSelected([])
    users.value = []
    // 取消上一轮尚未发出的防抖搜索，并使已发出的候选人请求过期。
    void loadUsers()
  }
  watch(
    opVisible,
    (visible) => {
      if (!visible && opAction.value) resetOp()
    },
    { flush: 'sync' }
  )
  const resetDetail = () => {
    detail.reset()
    invalidForm.value = false
    current.value = undefined
    opinion.value = ''
    submitting.value = false
    resetOp()
  }
  watch(
    detailVisible,
    (visible) => {
      if (!visible) resetDetail()
    },
    { flush: 'sync' }
  )
  const closeDialogs = (): void => {
    detailVisible.value = false
    ElMessageBox.close()
  }

  const openDetail = (row: Partial<Task>, action: Mode) => {
    if (!active) return
    resetDetail()
    const task = Object.freeze({
      taskId: row.taskId ?? '',
      instanceId: row.instanceId ?? '',
      businessId: row.businessId,
      nodeCode: row.nodeCode
    })
    current.value = task
    mode.value = action
    detailVisible.value = true
    return detail.run(action === 'todo' ? task.taskId : task.instanceId, () =>
      loadSnapshot(task, action)
    )
  }
  const retryDetail = () => {
    if (detailFailed.value && current.value) void openDetail(current.value, mode.value)
  }

  const doPass = async (): Promise<void> => {
    const task = current.value
    if (!task || submitting.value || !canHandle.value || !btn('pass')) return
    const seq = detailSeq.value
    const ticket = lockTask.prepare(task.taskId, () => seq === detailSeq.value)
    if (!ticket) return
    const editor = formRef.value
    submitting.value = true
    try {
      let variable: Record<string, unknown> | undefined
      if (form.value.schema) {
        if (!editor) return
        try {
          await editor.validate()
          if (seq !== detailSeq.value || !canHandle.value || editor !== formRef.value) return
          variable = editor.getFormData()
        } catch {
          if (seq === detailSeq.value)
            ElMessage.warning(t('pages.system.flowCenter.msgFormIncomplete'))
          return
        }
      }
      if (!ticket.begin()) return
      await fetchFlowHandle(task.taskId, opinion.value, variable)
      if (seq !== detailSeq.value) return
      ElMessage.success(t('pages.system.flowCenter.approved'))
      detailVisible.value = false
      void load()
    } catch (e) {
      if (seq === detailSeq.value && isNoAnswerYet(e)) {
        detailVisible.value = false
        void load()
      }
    } finally {
      ticket.release()
      if (seq === detailSeq.value) submitting.value = false
    }
  }

  const OP = computed<
    Record<
      string,
      {
        title: string
        kind: 'message' | 'node' | 'user'
        run: (r: Readonly<Task>) => Promise<unknown>
      }
    >
  >(() => ({
    reject: {
      title: t('pages.system.flowCenter.titleRejectPrev'),
      kind: 'message',
      run: (r) => fetchFlowReject(r.taskId, opForm.message)
    },
    rejectNode: {
      title: t('pages.system.flowCenter.rejectNode'),
      kind: 'node',
      run: (r) => fetchFlowRejectNode(r.taskId, opForm.nodeCode, opForm.message)
    },
    terminate: {
      title: t('pages.system.flowCenter.terminate'),
      kind: 'message',
      run: (r) => fetchFlowTerminate(r.taskId, opForm.message)
    },
    transfer: {
      title: t('pages.system.flowCenter.transfer'),
      kind: 'user',
      run: (r) => fetchFlowOperation(r.taskId, 'transfer', opForm.handlers, opForm.message)
    },
    depute: {
      title: t('pages.system.flowCenter.depute'),
      kind: 'user',
      run: (r) => fetchFlowOperation(r.taskId, 'depute', opForm.handlers, opForm.message)
    },
    addSignature: {
      title: t('pages.system.flowCenter.addSignature'),
      kind: 'user',
      run: (r) => fetchFlowOperation(r.taskId, 'addSignature', opForm.handlers, opForm.message)
    },
    reductionSignature: {
      title: t('pages.system.flowCenter.reductionSignature'),
      kind: 'user',
      run: (r) =>
        fetchFlowOperation(r.taskId, 'reductionSignature', opForm.handlers, opForm.message)
    },
    copy: {
      title: t('pages.system.flowCenter.copy'),
      kind: 'user',
      run: (r) => fetchFlowCopy(r.taskId, opForm.handlers)
    }
  }))
  const opTitle = computed(
    () => OP.value[opAction.value]?.title || t('pages.system.flowCenter.opFallback')
  )
  const opKind = computed(() => OP.value[opAction.value]?.kind)

  const openOp = async (action: string): Promise<void> => {
    const task = current.value
    if (
      !active ||
      !task ||
      !canHandle.value ||
      submitting.value ||
      !btn(action) ||
      !OP.value[action]
    )
      return
    resetOp()
    const currentRequest = generation()
    opAction.value = action
    if (requiresReason(action)) opForm.message = opinion.value.trim()
    if (opKind.value === 'node') {
      try {
        const nodes = await fetchFlowBackNodes(task.instanceId)
        if (!currentRequest() || !canHandle.value || submitting.value) return
        backNodes.value = Array.isArray(nodes) ? nodes : []
      } catch {
        return
      }
    }
    if (opKind.value === 'user') void loadUsers()
    opVisible.value = true
  }

  const submitOp = async (): Promise<void> => {
    const task = current.value
    const currentRequest = generation()
    const detailTicket = detailSeq.value
    const operation = OP.value[opAction.value]
    if (
      !active ||
      !task ||
      !opVisible.value ||
      !canHandle.value ||
      submitting.value ||
      !operation ||
      !btn(opAction.value)
    )
      return
    opChecked.value = true
    if (!opValidation.value.valid) return
    const release = lockTask(task.taskId)
    if (!release) return
    opForm.message = opForm.message.trim()
    submitting.value = true
    try {
      await operation.run(task)
      if (!currentRequest()) return
      const serverToast = operation.kind === 'user'
      if (!serverToast) ElMessage.success(t('pages.system.flowCenter.msgSuccess'))
      opVisible.value = false
      detailVisible.value = false
      load()
    } catch {
      /* http 拦截器已弹错 */
    } finally {
      release()
      // Closing the operation invalidates its feedback, but keep the same task locked until it settles.
      if (active && detailTicket === detailSeq.value) submitting.value = false
    }
  }

  const revoke = async (row: FlowTask): Promise<void> => {
    const id = row.instanceId
    if ((typeof id !== 'number' && typeof id !== 'string') || id === '') return
    if (!active || tab.value !== 'started' || !rows.value.includes(row)) return
    const currentRequest = generation()
    const ticket = lockInstance.prepare(id, currentRequest)
    if (!ticket) return
    try {
      await ElMessageBox.confirm(
        t('pages.system.flowCenter.confirmRevoke'),
        t('pages.system.flowCenter.revoke'),
        { type: 'warning' }
      )
      if (!rows.value.includes(row) || row.instanceId !== id || !ticket.begin()) return
      await fetchFlowRevoke(id)
      if (!currentRequest() || !rows.value.includes(row) || row.instanceId !== id) return
      ElMessage.success(t('pages.system.flowCenter.msgRevoked'))
      await load()
    } catch {
      /* 取消确认或请求失败，允许重试 */
    } finally {
      ticket.release()
    }
  }

  const AI_VAR_KEYS: Array<{ key: string; labelKey: string }> = [
    { key: 'ai_summary', labelKey: 'pages.system.flowCenter.aiSummary' },
    { key: 'ai_pass', labelKey: 'pages.system.flowCenter.aiPass' },
    { key: 'ai_reason', labelKey: 'pages.system.flowCenter.aiReason' },
    { key: 'ai_run_id', labelKey: 'pages.system.flowCenter.aiRunId' },
    { key: 'ai_error_code', labelKey: 'pages.system.flowCenter.aiErrorCode' },
    { key: 'ai_error_msg', labelKey: 'pages.system.flowCenter.aiErrorMsg' }
  ]
  const aiWritebackVars = computed(() => {
    const data = form.value.data
    return AI_VAR_KEYS.filter(
      (k) => data[k.key] !== undefined && data[k.key] !== null && data[k.key] !== ''
    ).map((k) => ({
      key: k.key,
      label: t(k.labelKey),
      value: typeof data[k.key] === 'boolean' ? String(data[k.key]) : data[k.key]
    }))
  })

  onMounted(() => {
    load()
  })

  // 页面会被缓存：发起、办理可能发生在别的页面，切回来时重新取当前页签的列表，不然看到的是离开前的旧数据。
  // 第一次进入也会触发 onActivated，那一次由 onMounted 取。
  let shownBefore = false
  onActivated(() => {
    active = true
    if (!shownBefore) {
      shownBefore = true
      return
    }
    load()
  })

  onDeactivated(() => {
    active = false
    invalidateTab()
  })
  onBeforeUnmount(() => {
    active = false
    tabSeq++
    opSeq++
    loadSeq++
  })
</script>

<style scoped>
  .fc-detail {
    padding: 0 4px;
  }

  .fc-detail :deep(.el-descriptions__label) {
    white-space: nowrap;
  }

  .fc-detail :deep(.el-descriptions__content) {
    overflow-wrap: break-word;
  }

  .fc-next-node {
    display: flex;
    flex-wrap: wrap;
    gap: 6px;
    align-items: center;
    margin-bottom: 6px;
  }

  .fc-next-name {
    font-weight: 500;
  }

  .fc-next-tag {
    margin-left: 2px;
  }

  .fc-next-empty {
    font-size: 12px;
    color: var(--el-text-color-secondary);
  }
</style>
