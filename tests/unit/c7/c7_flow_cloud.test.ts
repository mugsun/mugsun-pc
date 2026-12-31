import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import {
  createApp,
  defineComponent,
  h,
  KeepAlive,
  nextTick,
  reactive,
  ref,
  shallowRef,
  type Component,
  type ComponentPublicInstance
} from 'vue'
import FlowTodo from '@/views/system/flow-todo/index.vue'
import FlowCenter from '@/views/system/flow-center/index.vue'
import FlowRunning from '@/views/system/flow-running/index.vue'
import FlowGraph from '@/views/system/flow-graph/index.vue'
import FlowDef from '@/views/system/flow-def/index.vue'
import { createFlowActionLock } from '@/views/system/flow-center/composables/createFlowActionLock'
import { cardState, loadCard } from '@/views/dashboard/console/composables/consoleCard'
import {
  workbenchCount,
  workbenchRows,
  workbenchSummary
} from '@/views/dashboard/console/workbenchUtils'

const api = vi.hoisted(() => ({
  fetchFlowMyTodo: vi.fn(),
  fetchFlowHistory: vi.fn(),
  fetchFlowProgress: vi.fn(),
  fetchFlowInstanceForm: vi.fn(),
  fetchFlowMyStarted: vi.fn(),
  fetchFlowMyDone: vi.fn(),
  fetchFlowMyCopy: vi.fn(),
  fetchFlowClaimList: vi.fn(),
  fetchFlowClaim: vi.fn(),
  fetchFlowTaskBatchActions: vi.fn(),
  fetchFlowHandle: vi.fn(),
  fetchFlowRevoke: vi.fn(),
  fetchFlowBackNodes: vi.fn(),
  fetchFlowRunning: vi.fn(),
  fetchSuspendRunningFlow: vi.fn(),
  fetchResumeRunningFlow: vi.fn(),
  fetchStopRunningFlow: vi.fn(),
  fetchFlowDefinitions: vi.fn(),
  fetchFlowDesignGraph: vi.fn(),
  fetchFlowDefSuspend: vi.fn(),
  fetchFlowDefActive: vi.fn(),
  fetchFlowDefCopy: vi.fn(),
  fetchFlowDefRemove: vi.fn(),
  fetchRoleCodeSelect: vi.fn(),
  fetchDeptSelect: vi.fn(),
  fetchCloudInstanceLoggers: vi.fn(),
  updateCloudInstanceLogger: vi.fn(),
  fetchCloudOutboxSummary: vi.fn(),
  replayCloudOutboxEvents: vi.fn(),
  confirm: vi.fn(),
  success: vi.fn(),
  error: vi.fn()
}))
vi.mock('@/api/system-manage', () => api)
vi.mock('@/api/role', () => api)
vi.mock('@/api/form', () => ({ fetchFormByKey: vi.fn() }))
vi.mock('@form-create/element-ui', () => ({ default: { parseJson: JSON.parse } }))
vi.mock('@/hooks/core/useFormDirtyGuard', () => ({
  useFormDirtyGuard: () => ({ markClean: vi.fn(), beforeClose: vi.fn() })
}))
vi.mock('@/views/system/flow-def/composables/useFlowDesignOptions', () => ({
  useFlowDesignOptions: () => ({
    roles: ref([]),
    depts: ref([]),
    forms: ref([]),
    loadOptions: vi.fn(),
    invalidateOptions: vi.fn()
  })
}))
vi.mock('@/api/cloud', () => api)
vi.mock('@/utils/date', () => ({ formatTableTime: String }))
vi.mock('@/utils/permission', () => ({ hasPerm: () => false }))
vi.mock('@/utils/http/error', () => ({ isNoAnswerYet: () => false }))
vi.mock('@/locales', () => ({ $t: (key: string) => key }))
vi.mock('vue-i18n', () => ({ useI18n: () => ({ t: (key: string) => key, locale: ref('en') }) }))
vi.mock('vue-router', async (original) => ({
  ...(await original<typeof import('vue-router')>()),
  useRoute: () => route,
  useRouter: () => ({ replace: vi.fn() })
}))
vi.mock('@/config/modules/chartColors', () => ({ resolveChartColor: vi.fn() }))
vi.mock('element-plus', () => ({
  ElMessage: { success: api.success, error: api.error, warning: vi.fn() },
  ElMessageBox: { confirm: api.confirm, close: vi.fn() }
}))
vi.mock('@/store/modules/dict', () => ({
  useDictStore: () => ({ getItems: () => [], ensure: vi.fn() })
}))
vi.mock('@/hooks/core/useUserSelectSearch', () => ({
  useUserSelectSearch: () => ({
    userOptions: ref([]),
    userSearching: ref(false),
    userLoadError: ref(''),
    syncSelected: vi.fn(),
    searchUsers: vi.fn(),
    loadUsers: vi.fn(),
    ensureUsers: vi.fn()
  })
}))
vi.mock('@/hooks', () => import('@/hooks/core/useUserSelectSearch'))
vi.mock('@/components/core/base/art-dict-tag/index.vue', () => ({ default: () => null }))
vi.mock('@/components/core/forms/art-button-more/index.vue', () => ({ default: () => null }))
vi.mock('@/components/core/others/art-empty-state/index.vue', () => ({
  default: () => h('span', 'v1')
}))
vi.mock('@/views/system/flow-center/components/ApprovalForm.vue', () => ({ default: () => null }))
vi.mock('@/views/system/flow-graph/GraphChain.vue', () => ({ default: () => null }))
vi.mock('@/views/system/flow-graph/flow-ai-apps', () => ({ flowAiAppsStore: { clear: vi.fn() } }))

function deferred<T>() {
  let resolve!: (value: T) => void
  let reject!: (error: Error) => void
  const promise = new Promise<T>((ok, fail) => {
    resolve = ok
    reject = fail
  })
  return { promise, resolve, reject }
}

const cleanup: Array<() => void> = []
// Mount real setup and lifecycle hooks without introducing table layout or animation timers.
function mountPage<T>(page: Component) {
  const child = shallowRef<ComponentPublicInstance>()
  const visible = ref(true)
  const content = Object.assign({}, page, { render: () => null })
  const app = createApp({
    render: () => h(KeepAlive, () => (visible.value ? h(content, { ref: child }) : null))
  })
  app.mount(document.createElement('div'))
  const unmount = () => app.unmount()
  cleanup.push(unmount)
  return {
    vm: (child.value!.$ as unknown as { setupState: T }).setupState,
    async show(value: boolean) {
      visible.value = value
      await nextTick()
    },
    dispose() {
      cleanup.splice(cleanup.indexOf(unmount), 1)
      unmount()
    }
  }
}

function mountHook<T>(hook: () => T) {
  let state!: T
  const page = mountPage(
    defineComponent({
      setup() {
        state = hook()
        return {}
      }
    })
  )
  return { ...page, state }
}

type Row = { taskId: string; instanceId: string }
const route = reactive({ path: '/system/flow-todo', query: { taskId: '' } })
const row = { taskId: 't1', instanceId: 'i1' }
beforeEach(() => {
  vi.resetAllMocks()
  route.query.taskId = ''
  api.fetchFlowMyTodo.mockResolvedValue([row])
  api.fetchFlowTaskBatchActions.mockResolvedValue({ t1: ['pass', 'rejectNode'] })
  api.fetchFlowRunning.mockResolvedValue([])
  api.fetchFlowDefinitions.mockResolvedValue([])
})
afterEach(() => {
  while (cleanup.length) cleanup.pop()?.()
})

interface Todo {
  todo: Row[]
  historyVisible: boolean
  history: unknown[]
  opVisible: boolean
  submitting: boolean
  opAction: string
  nodes: unknown[]
  open: (action: string, item: Row) => Promise<void>
  submitOp: () => Promise<void>
}
async function mountTodo() {
  const page = mountPage<Todo>(FlowTodo)
  await vi.waitFor(() => expect(page.vm.todo).toHaveLength(1))
  return page
}

describe('Native workflow tables', () => {
  it.each([
    ['todo', FlowTodo, api.fetchFlowMyTodo],
    ['running', FlowRunning, api.fetchFlowRunning],
    ['center', FlowCenter, api.fetchFlowMyTodo],
    ['graph', FlowGraph, api.fetchFlowDefinitions],
    ['def', FlowDef, api.fetchFlowDefinitions]
  ] as const)(
    'suppresses native empty fallback until %s finishes loading',
    async (_, page, load) => {
      const { default: elementPlus } =
        await vi.importActual<typeof import('element-plus')>('element-plus')
      const pending = deferred<Row[]>()
      load.mockReturnValueOnce(pending.promise)
      const host = document.createElement('div')
      const app = createApp(page as Component)
      app.use(elementPlus)
      app.component('ArtSvgIcon', () => null)
      app.directive('perm', () => undefined)
      app.directive('auth', () => undefined)
      app.config.globalProperties.$t = (key: string) => key
      cleanup.push(() => app.unmount())
      app.mount(host)
      await nextTick()
      const labels = () => Array.from(host.querySelectorAll('.el-table__empty-text'))
      expect(labels().length).toBeGreaterThan(0)
      for (const label of labels()) {
        expect(label.textContent?.trim()).toBe('')
        expect(label.querySelector('[aria-hidden="true"]')).not.toBeNull()
      }
      pending.resolve([])
      await vi.waitFor(() => expect(labels().some((label) => label.textContent?.trim())).toBe(true))
    }
  )
})

describe('Workflow action lifetimes', () => {
  it.each([true, false])(
    'discards closed approval drawer responses (success=%s)',
    async (success) => {
      const { vm } = mountPage<{
        openDetail: (item: Row, mode: 'view') => Promise<unknown>
        detailVisible: boolean
        detailLoading: boolean
        detailFailed: boolean
        history: unknown[]
        form: { data: Record<string, unknown> }
      }>(FlowCenter)
      const history = deferred<unknown[]>()
      api.fetchFlowHistory.mockReturnValueOnce(history.promise)
      api.fetchFlowProgress.mockResolvedValueOnce([])
      api.fetchFlowInstanceForm.mockResolvedValueOnce({ hasForm: false, data: { k1: 'v1' } })
      const pending = vm.openDetail(row, 'view')
      expect(vm.detailLoading).toBe(true)
      vm.detailVisible = false
      if (success) history.resolve([{ id: 'r1' }])
      else history.reject(new Error('v1'))
      await pending
      expect(vm.detailVisible).toBe(false)
      expect(vm.detailLoading).toBe(false)
      expect(vm.detailFailed).toBe(false)
      expect(vm.history).toEqual([])
      expect(vm.form.data).toEqual({})
    }
  )

  it('never lets a cancelled owner release the next lock or reacquire after disposal', async () => {
    const { state: lock, show, dispose } = mountHook(createFlowActionLock)
    const stale = lock.prepare('r1', () => true)!
    const sent = lock('r2')!
    await show(false)
    expect(lock('r1')).toBeUndefined()
    await show(true)
    const next = lock.prepare('r1', () => true)!
    expect(stale.begin()).toBe(false)
    stale.release()
    expect(next.begin()).toBe(true)
    expect(lock('r1')).toBeUndefined()
    expect(lock('r2')).toBeUndefined()
    sent()
    const retry = lock('r2')!
    sent()
    expect(lock('r2')).toBeUndefined()
    retry()
    next.release()
    dispose()
    expect(lock('r1')).toBeUndefined()
  })

  it('retries after a synchronous write exception without losing the next in-flight lock', async () => {
    const { vm } = await mountTodo()
    const pending = deferred<void>()
    api.fetchFlowHandle
      .mockImplementationOnce(() => {
        throw new Error('v1')
      })
      .mockReturnValueOnce(pending.promise)
    await vm.open('pass', vm.todo[0])
    await vm.submitOp()
    expect(vm.submitting).toBe(false)
    const retry = vm.submitOp()
    await vm.submitOp()
    expect(api.fetchFlowHandle).toHaveBeenCalledTimes(2)
    pending.resolve()
    await retry
    expect(api.success).toHaveBeenCalledTimes(1)
  })

  it('allows the same instance to retry while validation from the closed dialog is unresolved', async () => {
    const { vm } = mountPage<{
      visible: boolean
      formRef: { validate: () => Promise<boolean> }
      openStop: (r: Row) => void
      stop: () => Promise<void>
    }>(FlowRunning)
    const older = deferred<boolean>()
    const current = deferred<boolean>()
    const validate = vi.fn().mockReturnValueOnce(older.promise).mockReturnValueOnce(current.promise)
    vm.formRef = { validate }
    vm.openStop(row)
    const stale = vm.stop()
    vm.visible = false
    vm.openStop(row)
    const retry = vm.stop()
    expect(validate).toHaveBeenCalledTimes(2)
    older.resolve(true)
    await stale
    expect(api.fetchStopRunningFlow).not.toHaveBeenCalled()
    current.resolve(true)
    await retry
    expect(api.fetchStopRunningFlow).toHaveBeenCalledTimes(1)
  })

  it('consumes a task link on reactivation and ignores history delivered after closing', async () => {
    const { vm, show } = await mountTodo()
    const result = deferred<unknown[]>()
    api.fetchFlowHistory.mockReturnValueOnce(result.promise)
    await show(false)
    route.query.taskId = 't1'
    await nextTick()
    expect(api.fetchFlowMyTodo).toHaveBeenCalledTimes(1)
    await show(true)
    await vi.waitFor(() => expect(vm.historyVisible).toBe(true))
    expect(api.fetchFlowHistory).toHaveBeenCalledWith('i1')
    vm.historyVisible = false
    result.resolve([{ id: 'r1' }])
    await nextTick()
    expect(vm.history).toEqual([])
  })

  it('holds the task lock across a double click and a dialog reopen, then allows retry', async () => {
    const { vm } = await mountTodo()
    const first = deferred<void>()
    api.fetchFlowHandle.mockReturnValueOnce(first.promise).mockResolvedValue(undefined)
    await vm.open('pass', vm.todo[0])
    const submit = vm.submitOp()
    await vm.submitOp()
    expect(vm.submitting).toBe(true)
    vm.opVisible = false
    await vm.open('pass', vm.todo[0])
    await vm.submitOp()
    expect(api.fetchFlowHandle).toHaveBeenCalledTimes(1)
    first.reject(new Error('v1'))
    await submit
    expect(vm.opVisible).toBe(true)
    await vm.submitOp()
    expect(api.fetchFlowHandle).toHaveBeenCalledTimes(2)
    expect(vm.opVisible).toBe(false)
    expect(api.success).toHaveBeenCalledTimes(1)
  })

  it('discards old return nodes after switching actions or leaving the page', async () => {
    const { vm, show } = await mountTodo()
    const older = deferred<unknown[]>()
    const later = deferred<unknown[]>()
    api.fetchFlowBackNodes.mockReturnValueOnce(older.promise).mockReturnValueOnce(later.promise)
    const open = vm.open('rejectNode', vm.todo[0])
    await vm.open('pass', vm.todo[0])
    older.resolve([{ nodeCode: 'n1' }])
    await open
    expect(vm.opAction).toBe('pass')
    expect(vm.nodes).toEqual([])
    const again = vm.open('rejectNode', vm.todo[0])
    await show(false)
    later.resolve([{ nodeCode: 'n2' }])
    await again
    expect(vm.opVisible).toBe(false)
    expect(vm.nodes).toEqual([])
  })

  it('refreshes a completed approval without dismissing the next task dialog', async () => {
    const next = { taskId: 't2', instanceId: 'i2' }
    api.fetchFlowMyTodo.mockResolvedValueOnce([row, next]).mockResolvedValue([next])
    api.fetchFlowTaskBatchActions.mockResolvedValue({ t1: ['pass'], t2: ['reject'] })
    const { vm } = mountPage<Todo>(FlowTodo)
    await vi.waitFor(() => expect(vm.todo).toHaveLength(2))
    const pending = deferred<void>()
    api.fetchFlowHandle.mockReturnValueOnce(pending.promise)
    await vm.open('pass', vm.todo[0])
    const submit = vm.submitOp()
    expect(api.fetchFlowHandle).toHaveBeenCalledOnce()
    vm.opVisible = false
    await vm.open('reject', vm.todo[1])
    pending.resolve()
    await submit
    await vi.waitFor(() => expect(vm.todo.map((item) => item.taskId)).toEqual(['t2']))
    expect(api.fetchFlowMyTodo).toHaveBeenCalledTimes(2)
    expect(vm.opVisible).toBe(true)
    expect(vm.opAction).toBe('reject')
    expect(api.success).not.toHaveBeenCalled()
  })

  it('refreshes a successful termination after cancellation without touching a new dialog', async () => {
    const pending = deferred<void>()
    api.fetchStopRunningFlow.mockReturnValueOnce(pending.promise)
    api.fetchFlowRunning.mockResolvedValueOnce([row]).mockResolvedValue([])
    const { vm } = mountPage<{
      visible: boolean
      currentId: string
      rows: Row[]
      formRef: { validate: () => Promise<boolean> }
      openStop: (r: Row) => void
      stop: () => Promise<void>
    }>(FlowRunning)
    vm.formRef = { validate: async () => true }
    vm.openStop(row)
    const submit = vm.stop()
    await nextTick()
    expect(api.fetchStopRunningFlow).toHaveBeenCalledOnce()
    expect(vm.rows).toEqual([row])
    vm.visible = false
    vm.openStop({ taskId: 't2', instanceId: 'i2' })
    pending.resolve()
    await submit
    expect(api.fetchFlowRunning).toHaveBeenCalledTimes(2)
    expect(vm.rows).toEqual([])
    expect(vm.visible).toBe(true)
    expect(vm.currentId).toBe('i2')
    expect(api.success).not.toHaveBeenCalled()
  })

  it('defers the refresh until activation when a cancelled approval succeeds while cached', async () => {
    const { vm, show } = await mountTodo()
    const pending = deferred<void>()
    api.fetchFlowHandle.mockReturnValueOnce(pending.promise)
    await vm.open('pass', vm.todo[0])
    const submit = vm.submitOp()
    vm.opVisible = false
    await show(false)
    pending.resolve()
    await submit
    expect(api.fetchFlowMyTodo).toHaveBeenCalledOnce()
    expect(api.success).not.toHaveBeenCalled()
    api.fetchFlowMyTodo.mockResolvedValueOnce([])
    await show(true)
    expect(api.fetchFlowMyTodo).toHaveBeenCalledTimes(2)
    expect(vm.todo).toEqual([])
    expect(vm.opVisible).toBe(false)
  })

  it('suppresses a late approval success and refresh after unmount', async () => {
    const { vm, dispose } = await mountTodo()
    const pending = deferred<void>()
    api.fetchFlowHandle.mockReturnValue(pending.promise)
    await vm.open('pass', vm.todo[0])
    const submit = vm.submitOp()
    dispose()
    pending.resolve()
    await submit
    expect(api.success).not.toHaveBeenCalled()
    expect(api.fetchFlowMyTodo).toHaveBeenCalledTimes(1)
  })

  it('locks claims per task and invalidates an outstanding revocation confirmation on tab change', async () => {
    const { vm } = mountPage<{
      tab: string
      rows: Row[]
      claim: (r: Row) => Promise<void>
      revoke: (r: Row) => Promise<void>
    }>(FlowCenter)
    vm.tab = 'claim'
    vm.rows = [row, { taskId: 't2', instanceId: 'i2' }]
    const first = deferred<void>()
    api.fetchFlowClaim.mockReturnValueOnce(first.promise).mockRejectedValueOnce(new Error('v1'))
    const claiming = vm.claim(vm.rows[0])
    await vm.claim(vm.rows[0])
    await vm.claim(vm.rows[1])
    expect(api.fetchFlowClaim.mock.calls).toEqual([['t1'], ['t2']])
    vm.tab = 'started'
    vm.rows = [row]
    first.resolve()
    await claiming
    const confirm = deferred<void>()
    api.confirm.mockReturnValue(confirm.promise)
    const revoking = vm.revoke(vm.rows[0])
    await vm.revoke(vm.rows[0])
    expect(api.confirm).toHaveBeenCalledTimes(1)
    vm.tab = 'todo'
    confirm.resolve()
    await revoking
    expect(api.fetchFlowRevoke).not.toHaveBeenCalled()
    expect(api.success).not.toHaveBeenCalled()
  })

  it('keeps the newest running list and serializes conflicting actions on one instance', async () => {
    const first = deferred<Row[]>()
    api.fetchFlowRunning.mockReturnValueOnce(first.promise).mockResolvedValueOnce([row])
    const { vm } = mountPage<{
      rows: Row[]
      load: () => Promise<void>
      suspend: (r: Row) => Promise<void>
      resume: (r: Row) => Promise<void>
    }>(FlowRunning)
    await vm.load()
    first.resolve([])
    await nextTick()
    expect(vm.rows).toEqual([row])
    const request = deferred<void>()
    api.fetchSuspendRunningFlow.mockReturnValue(request.promise)
    const action = vm.suspend(row)
    await vm.suspend(row)
    await vm.resume(row)
    expect(api.fetchSuspendRunningFlow).toHaveBeenCalledTimes(1)
    expect(api.fetchResumeRunningFlow).not.toHaveBeenCalled()
    request.reject(new Error('v1'))
    await action
    await vm.resume(row)
    expect(api.fetchResumeRunningFlow).toHaveBeenCalledWith('i1')
  })

  it('locks termination before validation and never transfers that validation to another instance', async () => {
    const { vm } = mountPage<{
      visible: boolean
      formRef: { validate: () => Promise<boolean> }
      openStop: (r: Row) => void
      stop: () => Promise<void>
    }>(FlowRunning)
    const old = deferred<boolean>()
    const validate = vi.fn().mockReturnValueOnce(old.promise).mockResolvedValue(true)
    vm.formRef = { validate }
    vm.openStop(row)
    const submit = vm.stop()
    await vm.stop()
    expect(validate).toHaveBeenCalledTimes(1)
    vm.visible = false
    vm.openStop({ taskId: 't2', instanceId: 'i2' })
    old.resolve(true)
    await submit
    expect(api.fetchStopRunningFlow).not.toHaveBeenCalled()
    await vm.stop()
    expect(api.fetchStopRunningFlow).toHaveBeenCalledWith('i2', '')
  })

  it('cancels stale graph validation and a pending definition confirmation when deactivated', async () => {
    const { vm, show } = mountPage<{
      designFormRef: { validate: () => Promise<boolean> }
      openDesigner: () => void
      submitDesign: () => Promise<void>
      act: (key: string, target: { id: string }) => Promise<void>
    }>(FlowGraph)
    const validation = deferred<boolean>()
    const prompt = deferred<void>()
    api.confirm.mockReturnValue(prompt.promise)
    vm.openDesigner()
    const validate = vi.fn(() => validation.promise)
    vm.designFormRef = { validate }
    const submit = vm.submitDesign()
    await vm.submitDesign()
    const action = vm.act('suspend', { id: 'r1' })
    await vm.act('suspend', { id: 'r1' })
    expect(validate).toHaveBeenCalledTimes(1)
    expect(api.confirm).toHaveBeenCalledTimes(1)
    await show(false)
    await show(true)
    validation.resolve(true)
    prompt.resolve()
    await Promise.all([submit, action])
    expect(api.fetchFlowDesignGraph).not.toHaveBeenCalled()
    expect(api.fetchFlowDefSuspend).not.toHaveBeenCalled()
  })
})

const cloudFiles = import.meta.glob([
  '../../../modules/cloud/views/overview/useInstanceLoggers.ts',
  '../../../modules/cloud/views/overview/composables/useCloudOutbox.ts'
])
const loggerPath = '../../../modules/cloud/views/overview/useInstanceLoggers.ts'
const outboxPath = '../../../modules/cloud/views/overview/composables/useCloudOutbox.ts'
const target = (instanceId: string) => ({ serviceId: 's1', instanceId })
const snapshot = (id: string, name: string) => ({
  ...target(id),
  loggers: [{ name, configuredLevel: 'v1' }]
})
describe.skipIf(!Object.keys(cloudFiles).length)('Cloud requests', () => {
  async function drawer() {
    const mod = (await cloudFiles[
      loggerPath
    ]()) as typeof import('../../../modules/cloud/views/overview/useInstanceLoggers')
    return mountHook(() => mod.useInstanceLoggers())
  }
  async function outbox() {
    const mod = (await cloudFiles[
      outboxPath
    ]()) as typeof import('../../../modules/cloud/views/overview/composables/useCloudOutbox')
    return mountHook(mod.useCloudOutbox)
  }

  it('blocks drawer opens while inactive and discards the pre-activation reply', async () => {
    const { state, show } = await drawer()
    const old = deferred<unknown>()
    api.fetchCloudInstanceLoggers
      .mockReturnValueOnce(old.promise)
      .mockResolvedValueOnce(snapshot('i2', 'r2'))
    const open = state.open(target('i1'))
    await show(false)
    await state.open(target('i2'))
    expect(state.drawerVisible.value).toBe(false)
    expect(api.fetchCloudInstanceLoggers).toHaveBeenCalledTimes(1)
    await show(true)
    await state.open(target('i2'))
    old.resolve(snapshot('i1', 'r1'))
    await open
    expect(state.loggers.value.map((item) => item.name)).toEqual(['r2'])
  })

  it('drops pre-activation replay confirmations without unlocking a newer operation', async () => {
    const { state, show } = await outbox()
    const event = {
      id: 'r1',
      topic: 't1',
      tag: null,
      aggregateType: null,
      aggregateId: null,
      tenantId: null,
      retryCount: 1,
      lastError: null,
      createdAt: null
    }
    const old = deferred<void>()
    const current = deferred<unknown>()
    api.confirm.mockReturnValueOnce(old.promise)
    api.replayCloudOutboxEvents.mockReturnValueOnce(current.promise)
    const batch = state.replaySelected([event])
    await show(false)
    state.selectEvents([event])
    await state.handleReplayOutbox()
    expect(state.selectedEvents.value).toEqual([])
    expect(api.replayCloudOutboxEvents).not.toHaveBeenCalled()
    await show(true)
    const single = state.handleReplayOutbox(['r2'])
    old.resolve()
    await batch
    expect(state.replayBusy.value).toBe(true)
    expect(api.replayCloudOutboxEvents.mock.calls).toEqual([[['r2']]])
    current.resolve({ replayed: 1 })
    await single
    expect(state.replayBusy.value).toBe(false)
    expect(api.fetchCloudOutboxSummary).toHaveBeenCalledTimes(1)
  })

  it('rejects late successes and errors even when switching back to the first instance', async () => {
    const { state } = await drawer()
    const first = deferred<unknown>()
    const second = deferred<unknown>()
    api.fetchCloudInstanceLoggers
      .mockReturnValueOnce(first.promise)
      .mockReturnValueOnce(second.promise)
      .mockResolvedValueOnce(snapshot('i1', 'r3'))
    const a = state.open(target('i1'))
    const b = state.open(target('i2'))
    await state.open(target('i1'))
    second.reject(new Error('v2'))
    first.resolve(snapshot('i1', 'r1'))
    await Promise.all([a, b])
    expect(state.loggers.value.map((item) => item.name)).toEqual(['r3'])
    expect(state.loggerError.value).toBe('')
    expect(state.loggersLoading.value).toBe(false)
  })

  it('retains the newer spinner, rejects malformed data and supports retry', async () => {
    const { state } = await drawer()
    const first = deferred<unknown>()
    const second = deferred<unknown>()
    api.fetchCloudInstanceLoggers
      .mockReturnValueOnce(first.promise)
      .mockReturnValueOnce(second.promise)
      .mockResolvedValueOnce(snapshot('i2', 'r2'))
    const a = state.open(target('i1'))
    const b = state.open(target('i2'))
    first.resolve(snapshot('i1', 'r1'))
    await a
    expect(state.loggersLoading.value).toBe(true)
    second.resolve({ ...target('i2'), loggers: [null] })
    await b
    expect(state.loggerError.value).toBe('pages.cloud.overview.loggerLoadFailed')
    expect(state.loggers.value).toEqual([])
    expect(state.loggerMeta.value).toBeNull()
    await state.loadLoggers()
    expect(state.loggers.value[0].name).toBe('r2')
    expect(state.loggerError.value).toBe('')
  })

  it('invalidates a pending level confirmation on close and ignores post-disposal opens', async () => {
    const { state, dispose } = await drawer()
    api.fetchCloudInstanceLoggers.mockResolvedValue(snapshot('i1', 'r1'))
    await state.open(target('i1'))
    state.draftLevels.value.r1 = 'v2'
    const confirm = deferred<void>()
    api.confirm.mockReturnValue(confirm.promise)
    const write = state.applyLoggerLevel(state.loggers.value[0])
    state.drawerVisible.value = false
    confirm.resolve()
    await write
    expect(api.updateCloudInstanceLogger).not.toHaveBeenCalled()
    dispose()
    await state.open(target('i2'))
    expect(state.drawerVisible.value).toBe(false)
    expect(api.fetchCloudInstanceLoggers).toHaveBeenCalledTimes(1)
  })

  it('never widens an empty selection into a full replay and keeps single and full replays exclusive', async () => {
    const { state } = await outbox()
    const request = deferred<unknown>()
    api.replayCloudOutboxEvents
      .mockReturnValueOnce(request.promise)
      .mockResolvedValueOnce({ replayed: 1 })
    await state.handleReplayOutbox([])
    await state.handleReplayOutbox([''])
    const action = state.handleReplayOutbox(['r1'])
    await state.handleReplayOutbox()
    expect(api.replayCloudOutboxEvents.mock.calls).toEqual([[['r1']]])
    request.reject(new Error())
    await action
    expect(api.error).toHaveBeenCalledWith('pages.cloud.overview.outboxReplayFailed')
    await state.handleReplayOutbox()
    expect(api.replayCloudOutboxEvents).toHaveBeenCalledTimes(2)
    expect(api.fetchCloudOutboxSummary).toHaveBeenCalledTimes(1)
    expect(state.replayBusy.value).toBe(false)
  })

  it('keeps a dispatched batch locked across reactivation and skips its remaining events', async () => {
    const { state, show } = await outbox()
    const event = {
      id: 'r1',
      topic: 't1',
      tag: null,
      aggregateType: null,
      aggregateId: null,
      tenantId: null,
      retryCount: 1,
      lastError: null,
      createdAt: null
    }
    const pending = deferred<unknown>()
    api.confirm.mockResolvedValueOnce(undefined)
    api.replayCloudOutboxEvents.mockReturnValueOnce(pending.promise)
    const action = state.replaySelected([event, { ...event, id: 'r2' }])
    await vi.waitFor(() => expect(api.replayCloudOutboxEvents).toHaveBeenCalledTimes(1))
    await show(false)
    await show(true)
    await state.handleReplayOutbox()
    expect(state.replayBusy.value).toBe(true)
    pending.resolve({ replayed: 1 })
    await action
    expect(api.replayCloudOutboxEvents.mock.calls).toEqual([[['r1']]])
    expect(api.fetchCloudOutboxSummary).not.toHaveBeenCalled()
    expect(state.replayBusy.value).toBe(false)
  })

  it('suppresses stale summary and replay side effects across deactivation', async () => {
    const { state, show } = await outbox()
    const summary = deferred<unknown>()
    const replay = deferred<unknown>()
    api.fetchCloudOutboxSummary.mockReturnValueOnce(summary.promise)
    api.replayCloudOutboxEvents.mockReturnValueOnce(replay.promise)
    const load = state.loadOutboxSummary()
    const action = state.handleReplayOutbox(['r1'])
    await show(false)
    await show(true)
    summary.reject(new Error('v1'))
    replay.resolve({ replayed: 1 })
    await Promise.all([load, action])
    expect(state.outboxError.value).toBe('')
    expect(state.outboxLoading.value).toBe(false)
    expect(api.fetchCloudOutboxSummary).toHaveBeenCalledTimes(1)
    expect(api.success).not.toHaveBeenCalled()
  })
})

describe('Workbench degradation', () => {
  it('distinguishes zero from invalid counts and never fabricates activity during an outage', () => {
    for (const value of [
      null,
      '',
      ' ',
      false,
      '0x1',
      -1,
      1.5,
      Infinity,
      Number.MAX_SAFE_INTEGER + 1
    ]) {
      expect(workbenchCount(value)).toBeNull()
    }
    expect(workbenchCount(' 0 ')).toBe(0)
    expect(
      workbenchSummary({
        pendingTodoCount: -1,
        todoCount: 2,
        unreadNoticeCount: 0,
        noticeUnread: 1,
        logAvailable: false,
        todayLoginCount: 1,
        todayOperCount: 0
      })
    ).toMatchObject({ todoCount: 2, noticeUnread: 0, todayLoginCount: null, todayOperCount: null })
  })

  it('removes malformed chart rows without mutating the response', () => {
    const rows = JSON.parse('[null,0,[],{"name":"r1","value":0}]')
    expect(workbenchRows(rows)).toEqual([{ name: 'r1', value: 0 }])
    expect(rows).toHaveLength(4)
    expect(workbenchRows(null)).toEqual([])
  })

  it('keeps the cached observation during a failed refresh and ignores a superseded success', async () => {
    const state = cardState()
    const apply = vi.fn()
    await loadCard(state, async () => 'v1', apply)
    const timestamp = state.lastSuccess
    const older = deferred<string>()
    const pending = loadCard(state, () => older.promise, apply)
    await loadCard(
      state,
      async () => {
        throw new Error('v2')
      },
      apply
    )
    older.resolve('v3')
    await pending
    expect(apply.mock.calls).toEqual([['v1']])
    expect(state).toMatchObject({ failed: true, pending: false, lastSuccess: timestamp })
    await loadCard(state, async () => 'v4', apply)
    expect(state.failed).toBe(false)
    expect(apply).toHaveBeenLastCalledWith('v4')
  })
})
