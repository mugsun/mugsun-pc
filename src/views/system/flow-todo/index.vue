<!-- 待办工作台：我的待办（办理/退回/撤回/转办/委派/加减签/作废/抄送）+ 我的抄送 + 进度时间线 -->
<template>
  <div class="flow-todo-page art-full-height">
    <ElCard class="art-table-card">
      <ElTabs v-model="tab" @tab-change="onTabChange">
        <ElTabPane :label="$t('pages.system.flowTodo.tabTodo')" name="todo">
          <div class="flow-toolbar">
            <ElButton data-gate-action="query" :loading="loading" @click="loadTodo()"
              ><ArtSvgIcon icon="ri:refresh-line" class="btn-icon" />{{
                $t('pages.system.flowTodo.refresh')
              }}</ElButton
            >
          </div>
          <ElAlert
            v-if="todo.some((row) => row.actionsFailed)"
            type="warning"
            :closable="false"
            :title="t('pages.system.flowTodo.actionsError')"
          />
          <ElAlert
            v-if="taskMissing"
            type="warning"
            :title="t('pages.system.flowTodo.taskMissing')"
            @close="taskMissing = false"
          />
          <ElAlert v-if="todoError" type="error" :closable="false" :title="todoError">
            <ElButton data-gate-action="query" @click="loadTodo(pendingRetryTaskId)">{{
              t('common.session.retry')
            }}</ElButton>
          </ElAlert>
          <ElTable :data="todo" height="100%" v-loading="loading">
            <template v-if="loading" #empty><span aria-hidden="true" /></template>
            <ElTableColumn
              type="index"
              :label="$t('table.column.index')"
              width="64"
              :fixed="fixedLeft"
            />
            <ElTableColumn
              prop="businessId"
              :label="$t('pages.system.flowTodo.businessId')"
              min-width="160"
              class-name="font-mono-code"
              show-overflow-tooltip
              :fixed="fixedLeft"
            />
            <ElTableColumn
              prop="flowName"
              :label="$t('pages.system.flowTodo.flow')"
              min-width="140"
              show-overflow-tooltip
            />
            <ElTableColumn
              prop="nodeName"
              :label="$t('pages.system.flowTodo.currentNode')"
              min-width="130"
              show-overflow-tooltip
            />
            <ElTableColumn
              prop="createTime"
              :label="$t('pages.system.flowTodo.arriveTime')"
              width="176"
              class-name="tabular-nums"
            >
              <template #default="{ row }">{{ formatTableTime(row.createTime) }}</template>
            </ElTableColumn>
            <ElTableColumn
              :label="$t('pages.system.flowTodo.actions')"
              width="296"
              :fixed="fixedRight"
            >
              <template #default="{ row }">
                <ElButton
                  v-if="row.actionsFailed"
                  data-gate-action="query"
                  type="warning"
                  link
                  :loading="row.retrying"
                  @click="retryActions(row as TodoRow)"
                >
                  <ArtSvgIcon v-if="!row.retrying" icon="ri:refresh-line" class="btn-icon" />
                  {{ t('pages.system.flowTodo.retryActions') }}
                </ElButton>
                <ElButton
                  data-gate-action="edit"
                  v-if="can(row as TodoRow, 'pass')"
                  link
                  type="success"
                  @click="open('pass', row as TodoRow)"
                  ><ArtSvgIcon icon="ri:check-line" class="btn-icon" />{{
                    $t('pages.system.flowTodo.pass')
                  }}</ElButton
                >
                <ElButton
                  data-gate-action="delete"
                  v-if="can(row as TodoRow, 'reject')"
                  link
                  type="warning"
                  @click="open('reject', row as TodoRow)"
                  ><ArtSvgIcon icon="ri:close-circle-line" class="btn-icon" />{{
                    $t('pages.system.flowTodo.reject')
                  }}</ElButton
                >
                <ElButton
                  data-gate-action="edit"
                  link
                  type="primary"
                  @click="showHistory(row as FlowTask)"
                  ><ArtSvgIcon icon="ri:eye-line" class="btn-icon" />{{
                    $t('pages.system.flowTodo.progress')
                  }}</ElButton
                >
                <ElDropdown
                  v-if="hasMore(row as TodoRow)"
                  class="flow-more"
                  @command="(c: string) => open(c, row as TodoRow)"
                >
                  <ElButton data-gate-ignore="shell" link type="info"
                    >{{ $t('pages.system.flowTodo.more') }}<ArtSvgIcon icon="ri:arrow-down-s-line"
                  /></ElButton>
                  <template #dropdown>
                    <ElDropdownMenu>
                      <ElDropdownItem
                        v-if="can(row as TodoRow, 'rejectNode')"
                        command="rejectNode"
                        >{{ $t('pages.system.flowTodo.rejectNode') }}</ElDropdownItem
                      >
                      <ElDropdownItem v-if="can(row as TodoRow, 'transfer')" command="transfer">{{
                        $t('pages.system.flowTodo.transfer')
                      }}</ElDropdownItem>
                      <ElDropdownItem v-if="can(row as TodoRow, 'depute')" command="depute">{{
                        $t('pages.system.flowTodo.depute')
                      }}</ElDropdownItem>
                      <ElDropdownItem
                        v-if="can(row as TodoRow, 'addSignature')"
                        command="addSignature"
                        >{{ $t('pages.system.flowTodo.addSignature') }}</ElDropdownItem
                      >
                      <ElDropdownItem
                        v-if="can(row as TodoRow, 'reductionSignature')"
                        command="reductionSignature"
                        >{{ $t('pages.system.flowTodo.reductionSignature') }}</ElDropdownItem
                      >
                      <ElDropdownItem v-if="can(row as TodoRow, 'copy')" command="copy">{{
                        $t('pages.system.flowTodo.copy')
                      }}</ElDropdownItem>
                      <ElDropdownItem v-if="can(row as TodoRow, 'terminate')" command="terminate">{{
                        $t('pages.system.flowTodo.terminate')
                      }}</ElDropdownItem>
                    </ElDropdownMenu>
                  </template>
                </ElDropdown>
              </template>
            </ElTableColumn>
          </ElTable>
        </ElTabPane>

        <ElTabPane :label="$t('pages.system.flowTodo.tabCopy')" name="copy">
          <div class="flow-toolbar">
            <ElButton data-gate-action="query" :loading="loading" @click="loadCopy"
              ><ArtSvgIcon icon="ri:refresh-line" class="btn-icon" />{{
                $t('pages.system.flowTodo.refresh')
              }}</ElButton
            >
          </div>
          <ElTable :data="copyList" height="100%" v-loading="loading">
            <template v-if="loading" #empty><span aria-hidden="true" /></template>
            <ElTableColumn
              type="index"
              :label="$t('table.column.index')"
              width="64"
              :fixed="fixedLeft"
            />
            <ElTableColumn
              prop="businessId"
              :label="$t('pages.system.flowTodo.businessId')"
              min-width="160"
              class-name="font-mono-code"
              show-overflow-tooltip
              :fixed="fixedLeft"
            />
            <ElTableColumn
              prop="flowName"
              :label="$t('pages.system.flowTodo.flow')"
              min-width="140"
              show-overflow-tooltip
            />
            <ElTableColumn
              prop="flowStatus"
              :label="$t('pages.system.flowTodo.status')"
              width="104"
            >
              <template #default="{ row }">
                <ArtDictTag :code="DICT_CODE.FLOW_STATUS" :value="row.flowStatus" />
              </template>
            </ElTableColumn>
            <ElTableColumn
              prop="createTime"
              :label="$t('pages.system.flowTodo.copyTime')"
              width="176"
              class-name="tabular-nums"
            >
              <template #default="{ row }">{{ formatTableTime(row.createTime) }}</template>
            </ElTableColumn>
            <ElTableColumn
              :label="$t('pages.system.flowTodo.actions')"
              width="108"
              :fixed="fixedRight"
            >
              <template #default="{ row }">
                <ElButton
                  data-gate-action="edit"
                  link
                  type="primary"
                  @click="showHistory(row as FlowTask)"
                  ><ArtSvgIcon icon="ri:file-list-3-line" class="btn-icon" />{{
                    $t('pages.system.flowTodo.progress')
                  }}</ElButton
                >
              </template>
            </ElTableColumn>
          </ElTable>
        </ElTabPane>
      </ElTabs>

      <!-- 统一动作对话框 -->
      <ElDialog
        v-model="opVisible"
        :title="opTitle"
        width="min(480px, 94vw)"
        align-center
        destroy-on-close
        :close-on-click-modal="false"
      >
        <ElForm :label-width="opLabelWidth">
          <ElFormItem v-if="opKind === 'node'" :label="$t('pages.system.flowTodo.rejectNodeLabel')">
            <ElSelect
              v-model="opForm.nodeCode"
              :placeholder="$t('pages.system.flowTodo.selectHistoryNode')"
              style="width: 100%"
            >
              <ElOption
                v-for="n in nodes"
                :key="n.nodeCode"
                :label="n.nodeName"
                :value="n.nodeCode"
              />
            </ElSelect>
          </ElFormItem>
          <ElFormItem
            v-if="opKind === 'user'"
            :label="$t('pages.system.flowTodo.selectUser')"
            :error="userLoadError"
          >
            <ElSelect
              v-model="opForm.handlers"
              multiple
              filterable
              remote
              :remote-method="searchUsers"
              :loading="userSearching"
              :placeholder="$t('pages.system.flowTodo.userSearchPlaceholder')"
              style="width: 100%"
              @change="syncSelected"
            >
              <ElOption v-for="u in users" :key="u.value" :label="u.label" :value="u.value" />
            </ElSelect>
          </ElFormItem>
          <ElFormItem v-if="opAction !== 'copy'" :label="$t('pages.system.flowTodo.opinion')">
            <ElInput
              v-model="opForm.message"
              type="textarea"
              :rows="2"
              :placeholder="$t('pages.system.flowTodo.optional')"
            />
          </ElFormItem>
        </ElForm>
        <template #footer>
          <ElButton data-gate-ignore="shell" @click="opVisible = false">{{
            $t('common.cancel')
          }}</ElButton>
          <ElButton
            data-gate-action="edit"
            type="primary"
            :loading="submitting"
            @click="submitOp"
            >{{ $t('common.confirm') }}</ElButton
          >
        </template>
      </ElDialog>

      <ElDialog
        v-model="historyVisible"
        :title="$t('pages.system.flowTodo.historyTitle')"
        width="min(520px, 94vw)"
        align-center
        destroy-on-close
        class="flow-history-dialog"
        :close-on-click-modal="false"
      >
        <ElSkeleton v-if="historyLoading" animated :rows="3" />
        <ElAlert
          v-else-if="historyError"
          type="error"
          :closable="false"
          :title="t('common.session.loadFailed')"
        >
          <ElButton data-gate-action="query" @click="historyRow && showHistory(historyRow)">{{
            t('common.session.retry')
          }}</ElButton>
        </ElAlert>
        <ArtEmptyState
          v-else-if="!history.length"
          scene="empty-data"
          size="compact"
          :description="t('pages.system.flowTodo.noProgress')"
        />
        <ElTimeline v-else>
          <ElTimelineItem
            v-for="(h, i) in history"
            :key="i"
            :type="timelineType(h)"
            :timestamp="formatTableTime(h.createTime)"
          >
            <div class="flow-his-node">{{ h.nodeName }}</div>
            <div class="flow-his-meta">
              {{ statusText(h) }}
              <span v-if="h.approver">{{
                $t('pages.system.flowTodo.handlerText', { name: h.approver })
              }}</span>
              <span v-if="h.message">· {{ h.message }}</span>
            </div>
          </ElTimelineItem>
        </ElTimeline>
      </ElDialog>
    </ElCard>
  </div>
</template>

<script setup lang="ts">
  import {
    ref,
    reactive,
    computed,
    onMounted,
    onDeactivated,
    onBeforeUnmount,
    onActivated,
    watch
  } from 'vue'
  import { useRoute, useRouter } from 'vue-router'
  import { createFlowActionLock } from '../flow-center/composables/createFlowActionLock'
  import ArtEmptyState from '@/components/core/others/art-empty-state/index.vue'
  import { useWindowSize } from '@vueuse/core'
  import { useI18n } from 'vue-i18n'
  import type { FlowTask, FlowNode, FlowHistory } from '@/api/system-manage'
  type TodoRow = FlowTask & { buttons: string[]; retrying?: boolean; actionsFailed: boolean }
  import { ElMessage } from 'element-plus'
  import ArtDictTag from '@/components/core/base/art-dict-tag/index.vue'
  import { useDictStore } from '@/store/modules/dict'
  import { DICT_CODE } from '@/utils/constants'
  import { formatTableTime } from '@/utils/date'
  import {
    fetchFlowMyTodo,
    fetchFlowMyCopy,
    fetchFlowHandle,
    fetchFlowReject,
    fetchFlowRejectNode,
    fetchFlowRevoke,
    fetchFlowTerminate,
    fetchFlowOperation,
    fetchFlowCopy,
    fetchFlowBackNodes,
    fetchFlowHistory,
    fetchFlowTaskButtons,
    fetchFlowTaskBatchActions,
    fetchFlowTaskUserSelect
  } from '@/api/system-manage'
  import { useUserSelectSearch } from '@/hooks'
  import { isNoAnswerYet } from '@/utils/http/error'

  defineOptions({ name: 'FlowTodo' })

  const { t, locale } = useI18n()
  const { width: viewportWidth } = useWindowSize()
  const fixedLeft = computed(() => (viewportWidth.value >= 768 ? 'left' : false))
  const fixedRight = computed(() => (viewportWidth.value >= 768 ? 'right' : false))
  const opLabelWidth = computed(() => (locale.value === 'en' ? '132px' : '80px'))
  let loadSeq = 0
  let active = true
  let opSeq = 0
  const lockTask = createFlowActionLock()
  const route = useRoute()
  const router = useRouter()
  const taskQuery = computed(() =>
    route.path === '/system/flow-todo' && typeof route.query.taskId === 'string'
      ? route.query.taskId
      : ''
  )
  const todoError = ref('')
  const pendingRetryTaskId = ref('')
  const taskMissing = ref(false)
  let historySeq = 0
  const historyRow = ref<FlowTask>()
  const historyLoading = ref(false)
  const historyError = ref(false)

  const dictStore = useDictStore()

  const tab = ref('todo')
  const todo = ref<TodoRow[]>([])
  const copyList = ref<FlowTask[]>([])
  const loading = ref(true)
  const historyVisible = ref(false)
  const history = ref<FlowHistory[]>([])

  // 动作对话框
  const opVisible = ref(false)
  const opAction = ref('')
  const opRow = ref<FlowTask | null>(null)
  const nodes = ref<FlowNode[]>([])
  const submitting = ref(false)
  const opForm = reactive<{ message: string; handlers: Array<string | number>; nodeCode: string }>({
    message: '',
    handlers: [],
    nodeCode: ''
  })

  // 目标人员远程搜索（默认 50 条 + 关键字防抖查询）：候选人按弹窗对应的那条待办去取，办理人不需要用户管理的权限；
  // 打开弹窗时才请求，取不到时原因显示在选人框下方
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
      opRow.value ? fetchFlowTaskUserSelect(opRow.value.taskId, keyword) : Promise.resolve([])
  })

  // 动作元数据：kind 决定对话框字段，run 分派 API
  const ACTIONS = computed<
    Record<
      string,
      {
        title: string
        kind: 'message' | 'node' | 'user'
        run: (row: FlowTask) => Promise<string | void>
      }
    >
  >(() => ({
    pass: {
      title: t('pages.system.flowTodo.pass'),
      kind: 'message',
      run: (r) => fetchFlowHandle(r.taskId, opForm.message)
    },
    reject: {
      title: t('pages.system.flowTodo.titleRejectPrev'),
      kind: 'message',
      run: (r) => fetchFlowReject(r.taskId, opForm.message)
    },
    rejectNode: {
      title: t('pages.system.flowTodo.rejectNode'),
      kind: 'node',
      run: (r) => fetchFlowRejectNode(r.taskId, opForm.nodeCode, opForm.message)
    },
    revoke: {
      title: t('pages.system.flowTodo.revoke'),
      kind: 'message',
      run: (r) => fetchFlowRevoke(r.instanceId, opForm.message)
    },
    terminate: {
      title: t('pages.system.flowTodo.terminate'),
      kind: 'message',
      run: (r) => fetchFlowTerminate(r.taskId, opForm.message)
    },
    transfer: {
      title: t('pages.system.flowTodo.transfer'),
      kind: 'user',
      run: (r) => fetchFlowOperation(r.taskId, 'transfer', opForm.handlers, opForm.message)
    },
    depute: {
      title: t('pages.system.flowTodo.depute'),
      kind: 'user',
      run: (r) => fetchFlowOperation(r.taskId, 'depute', opForm.handlers, opForm.message)
    },
    addSignature: {
      title: t('pages.system.flowTodo.addSignature'),
      kind: 'user',
      run: (r) => fetchFlowOperation(r.taskId, 'addSignature', opForm.handlers, opForm.message)
    },
    reductionSignature: {
      title: t('pages.system.flowTodo.reductionSignature'),
      kind: 'user',
      run: (r) =>
        fetchFlowOperation(r.taskId, 'reductionSignature', opForm.handlers, opForm.message)
    },
    copy: {
      title: t('pages.system.flowTodo.copy'),
      kind: 'user',
      run: (r) => fetchFlowCopy(r.taskId, opForm.handlers)
    }
  }))

  const opTitle = computed(
    () => ACTIONS.value[opAction.value]?.title || t('pages.system.flowTodo.opFallback')
  )
  const opKind = computed(() => ACTIONS.value[opAction.value]?.kind)

  function resetOperation() {
    opSeq++
    submitting.value = false
    nodes.value = []
    opRow.value = null
    if (opKind.value === 'user') void loadUsers()
    opAction.value = ''
  }
  watch(
    opVisible,
    (visible) => {
      if (!visible) resetOperation()
    },
    { flush: 'sync' }
  )
  function closeOperation() {
    if (opVisible.value) opVisible.value = false
    else resetOperation()
  }
  const closeDialogs = (): void => {
    closeOperation()
    historyVisible.value = false
  }
  watch(
    historyVisible,
    (visible) => {
      if (!visible) {
        historySeq++
        historyLoading.value = false
      }
    },
    { flush: 'sync' }
  )
  watch(tab, closeDialogs, { flush: 'sync' })

  /** 动作显隐与审批中心共用后端口径（taskButtons）：办理人不是发起人时撤回等动作不出现，点了也不会过 */
  const can = (row: TodoRow, code: string): boolean =>
    Array.isArray(row?.buttons) && row.buttons.includes(code)
  const MORE_ACTIONS = [
    'rejectNode',
    'transfer',
    'depute',
    'addSignature',
    'reductionSignature',
    'copy',
    'terminate'
  ] as const
  const hasMore = (row: TodoRow): boolean => MORE_ACTIONS.some((code) => can(row, code))

  const retryActions = async (row: TodoRow) => {
    if (row.retrying || loading.value || !todo.value.includes(row)) return
    const seq = loadSeq
    row.retrying = true
    try {
      const buttons = await fetchFlowTaskButtons(row.taskId)
      if (seq !== loadSeq) return
      row.buttons = buttons ?? []
      row.actionsFailed = false
    } catch {
      // 保留当前行的失败提示和重试入口。
    } finally {
      row.retrying = false
    }
  }

  function consumeTaskQuery(id: string, seq: number) {
    if (!id || seq !== loadSeq || taskQuery.value !== id) return
    const query = { ...route.query }
    delete query.taskId
    void router.replace({ path: route.path, query, hash: route.hash })
  }

  const loadTodo = (retryId = '') => {
    if (!active) return
    closeOperation()
    return refreshTodo(retryId)
  }

  // 已发出的操作成功后仅刷新列表，保留期间新打开的操作弹窗。
  const refreshTodo = async (retryId = ''): Promise<void> => {
    const seq = ++loadSeq
    const targetTaskId = taskQuery.value
    const id = targetTaskId || retryId
    pendingRetryTaskId.value = ''
    loading.value = true
    todoError.value = ''
    taskMissing.value = false
    todo.value = []
    try {
      const result = await fetchFlowMyTodo()
      if (seq !== loadSeq) return
      const rows = (result ?? []).map((row) => ({
        ...row,
        buttons: [] as string[],
        actionsFailed: false
      }))
      if (id && taskQuery.value === targetTaskId) {
        const target = rows.find((row) => String(row.taskId) === id)
        if (target) void showHistory(target)
        else taskMissing.value = true
        consumeTaskQuery(targetTaskId, seq)
      }
      for (let start = 0; start < rows.length; start += 100) {
        const chunk = rows.slice(start, start + 100)
        try {
          const actions = await fetchFlowTaskBatchActions(chunk.map((row) => row.taskId))
          if (seq !== loadSeq) return
          for (const row of chunk) row.buttons = actions[String(row.taskId)] ?? []
        } catch {
          if (seq !== loadSeq) return
          for (const row of chunk) row.actionsFailed = true
        }
      }
      if (seq === loadSeq) todo.value = rows
    } catch {
      if (seq === loadSeq) {
        todoError.value = t('common.session.loadFailed')
        if (taskQuery.value === targetTaskId) pendingRetryTaskId.value = id
        consumeTaskQuery(targetTaskId, seq)
      }
    } finally {
      if (seq === loadSeq) loading.value = false
    }
  }

  const loadCopy = async (): Promise<void> => {
    if (!active) return
    const seq = ++loadSeq
    loading.value = true
    try {
      const rows = (await fetchFlowMyCopy()) || []
      if (seq === loadSeq) copyList.value = rows
    } catch {
      /* http 拦截器已弹错 */
    } finally {
      if (seq === loadSeq) loading.value = false
    }
  }
  const onTabChange = (name: string | number): void => {
    if (name !== tab.value) return
    if (name === 'copy') loadCopy()
    else loadTodo()
  }

  const open = async (action: string, row: TodoRow): Promise<void> => {
    if (!active || submitting.value || !todo.value.includes(row) || !can(row, action)) return
    closeOperation()
    const seq = opSeq
    historyVisible.value = false
    opAction.value = action
    opRow.value = row
    opForm.message = ''
    opForm.handlers = []
    opForm.nodeCode = ''
    // 无预填值：清空已选缓存，防上次对话框的选择残留进选项（有预填时改为 ensureUsers + syncSelected）
    syncSelected([])
    if (ACTIONS.value[action]?.kind === 'node') {
      try {
        const result = await fetchFlowBackNodes(row.instanceId)
        if (seq !== opSeq) return
        nodes.value = result || []
      } catch {
        return
      }
    }
    if (ACTIONS.value[action]?.kind === 'user') void loadUsers()
    opVisible.value = true
  }

  const submitOp = async (): Promise<void> => {
    const row = opRow.value
    if (!active || !opVisible.value || submitting.value || !row) return
    if (opKind.value === 'user' && !opForm.handlers.length) {
      ElMessage.warning(t('pages.system.flowTodo.selectUserWarn'))
      return
    }
    if (opKind.value === 'node' && !opForm.nodeCode) {
      ElMessage.warning(t('pages.system.flowTodo.selectHistoryNode'))
      return
    }
    const release = lockTask(row.taskId)
    if (!release) return
    const seq = opSeq
    submitting.value = true
    try {
      await ACTIONS.value[opAction.value].run(row)
      if (seq === opSeq) {
        if (opKind.value !== 'user') ElMessage.success(t('pages.system.flowTodo.msgSuccess'))
        opVisible.value = false
      }
      if (!active) interrupted = true
      else if (tab.value === 'todo') void refreshTodo()
    } catch (e) {
      // 只有「通过」会等很久（后面可能是 AI 预审），也只有它带着「还没答复」的专门提示
      if (seq === opSeq && opAction.value === 'pass' && isNoAnswerYet(e)) {
        // 服务端还没答复、多半还在处理（提示已经给过）：关掉窗口，免得留着表单让人再点一次
        opVisible.value = false
        loadTodo()
      }
    } finally {
      release()
      if (seq === opSeq) submitting.value = false
    }
  }

  const showHistory = async (row: FlowTask): Promise<void> => {
    if (!active) return
    const seq = ++historySeq
    closeOperation()
    historyRow.value = row
    history.value = []
    historyError.value = false
    historyLoading.value = true
    historyVisible.value = true
    try {
      const records = await fetchFlowHistory(row.instanceId)
      if (seq === historySeq) history.value = records ?? []
    } catch {
      if (seq === historySeq) historyError.value = true
    } finally {
      if (seq === historySeq) historyLoading.value = false
    }
  }

  // 字典运行时驱动：状态文案取 flow_status 字典（时间线纯文本场景用），不再手写 map
  const statusText = (h: FlowHistory): string =>
    dictStore.getItem(DICT_CODE.FLOW_STATUS, h.flowStatus)?.dictValue ||
    h.skipType ||
    t('pages.system.flowTodo.statusFallback')

  const timelineType = (h: FlowHistory): 'primary' | 'success' | 'warning' | 'danger' => {
    const s = String(h.flowStatus)
    if (s === '9' || s === '11') return 'warning'
    if (s === '4' || s === '5') return 'danger'
    if (s === '2' || s === '8') return 'success'
    return 'primary'
  }

  onMounted(() => {
    dictStore.ensure([DICT_CODE.FLOW_STATUS])
    loadTodo()
  })

  watch(taskQuery, (id) => {
    if (!active || !id) return
    historyVisible.value = false
    tab.value = 'todo'
    void loadTodo()
  })
  let interrupted = false
  onActivated(() => {
    active = true
    if (!loading.value && taskQuery.value) {
      tab.value = 'todo'
      void loadTodo()
    } else if (interrupted && !loading.value) {
      onTabChange(tab.value)
    }
    interrupted = false
  })
  function invalidate() {
    active = false
    interrupted = loading.value || submitting.value
    ++loadSeq
    ++historySeq
    ++opSeq
    loading.value = false
  }
  onBeforeUnmount(invalidate)
  onDeactivated(() => {
    invalidate()
    closeDialogs()
  })
</script>

<style scoped>
  .flow-toolbar {
    display: flex;
    flex-shrink: 0;
    flex-wrap: wrap;
    gap: 8px;
    align-items: center;
    margin-bottom: 12px;
  }

  .flow-toolbar :deep(.el-button + .el-button) {
    margin-left: 0;
  }

  .flow-more {
    margin-left: 4px;
    vertical-align: middle;
  }

  .flow-his-node {
    font-weight: 500;
  }

  .flow-his-meta {
    margin-top: 2px;
    font-size: 12px;
    color: var(--art-gray-600);
  }

  /* 页签内表格自由增长：卡片体与 tabs 改 flex 列布局，el-tabs__content 内部滚动，
     防矮视口下表格行被 .el-card__body（height:100% + overflow:hidden）裁切不可达 */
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
    overflow: hidden;
  }

  .art-table-card :deep(.el-tab-pane) {
    display: flex;
    flex: 1;
    flex-direction: column;
    min-height: 0;
  }

  .art-table-card :deep(.el-tab-pane > .el-table) {
    flex: 1;
    min-height: 0;
  }
</style>

<!-- 进度弹窗内容 teleport 到 body，时间线条目数不定：非 scoped 类限定滚动（同 track-app-dialog 范式），防矮视口截断 -->
<style>
  .flow-history-dialog .el-dialog__body {
    max-height: 72vh;
    overflow-y: auto;
  }
</style>
