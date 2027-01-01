import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import {
  createApp,
  defineComponent,
  h,
  KeepAlive,
  nextTick,
  onMounted,
  ref,
  shallowRef,
  type App,
  type Component,
  type ComponentPublicInstance
} from 'vue'
import { createI18n } from 'vue-i18n'
import ElementPlus, { ElMessageBox } from 'element-plus'
import zh from '@/locales/langs/zh.json'
import en from '@/locales/langs/en.json'
import TopMenu from '@/views/system/top-menu/index.vue'
import ApiScope from '@/views/system/api-scope/index.vue'
import UserRole from '@/views/system/user/modules/user-role-dialog.vue'
import RolePermission from '@/views/system/role/modules/role-permission-dialog.vue'
import RoleDialog from '@/views/system/role/modules/role-dialog.vue'
import FlowCenter from '@/views/system/flow-center/index.vue'
import FormDesigner from '@/views/system/form-designer/index.vue'
import { transitionSessionScope } from '@/utils/sessionScope'
import OnlineForm from '@/views/system/online-form/index.vue'

const api = vi.hoisted(() => ({
  fetchTopMenuPage: vi.fn(),
  fetchTopMenuGrant: vi.fn(),
  fetchGrantTopMenu: vi.fn(),
  fetchApiScopePage: vi.fn(),
  fetchApiScopeRoles: vi.fn(),
  fetchGrantApiScope: vi.fn(),
  fetchRoleSelect: vi.fn(),
  fetchUserRoleIds: vi.fn(),
  grantUser: vi.fn(),
  fetchMenuTree: vi.fn(),
  fetchRoleMenuIds: vi.fn(),
  grantRole: vi.fn(),
  fetchDeptOptions: vi.fn(),
  fetchRoleDeptIds: vi.fn(),
  fetchFlowMyTodo: vi.fn(),
  fetchFlowClaimList: vi.fn(),
  fetchFlowMyStarted: vi.fn(),
  fetchFlowMyDone: vi.fn(),
  fetchFlowMyCopy: vi.fn(),
  fetchFlowTaskForm: vi.fn(),
  fetchFlowInstanceForm: vi.fn(),
  fetchFlowHistory: vi.fn(),
  fetchFlowProgress: vi.fn(),
  fetchFlowTaskButtons: vi.fn(),
  fetchFlowNextApprovers: vi.fn(),
  fetchFlowHandle: vi.fn(),
  fetchFlowReject: vi.fn(),
  fetchFlowBackNodes: vi.fn(),
  fetchFlowRejectNode: vi.fn(),
  fetchFlowTaskUserSelect: vi.fn(),
  fetchFormDetail: vi.fn(),
  fetchFormData: vi.fn(),
  fetchFormPage: vi.fn(),
  fetchSubmitForm: vi.fn(),
  fetchSubmitFormData: vi.fn(),
  fetchOnlineForms: vi.fn(),
  fetchOnlineMeta: vi.fn(),
  fetchOnlineData: vi.fn(),
  fetchOnlineDetail: vi.fn(),
  fetchOnlineSave: vi.fn(),
  fetchOnlineRemove: vi.fn()
}))
vi.mock('@/api/top-menu', () => api)
vi.mock('@/api/api-scope', () => api)
vi.mock('@/api/system-manage', () => api)
vi.mock('@/api/user', () => api)
vi.mock('@/api/role', () => api)
vi.mock('@/api/form', () => api)
vi.mock('@/api/message', () => ({ fetchUserSelect: vi.fn() }))
vi.mock('@/api/table-column', () => ({
  fetchGetTableColumn: vi.fn(async () => null),
  fetchSaveTableColumn: vi.fn(async () => undefined),
  fetchResetTableColumn: vi.fn(async () => undefined)
}))
vi.mock('@/store/modules/table', () => ({
  useTableStore: () => ({
    isHeaderBackground: ref(false),
    isBorder: ref(false),
    isZebra: ref(false),
    tableSize: ref('default')
  })
}))
vi.mock('@/store/modules/topMenu', () => ({ useTopMenuStore: () => ({ load: vi.fn() }) }))
vi.mock('@/store/modules/user', () => ({
  useUserStore: () => ({ verifiedOwner: { tenantId: null, userId: '1' } })
}))
vi.mock('@/store/modules/dict', () => ({
  useDictStore: () => ({ ensure: vi.fn(), getItems: () => [] })
}))
vi.mock('@/utils/permission', () => ({ hasPerm: vi.fn() }))
vi.mock('@/utils/date', () => ({ formatTableTime: String }))
vi.mock('@/utils/http/error', () => ({ isNoAnswerYet: () => false }))
vi.mock('@/hooks/core/useFormDirtyGuard', () => ({
  useFormDirtyGuard: () => ({
    markClean: vi.fn(),
    resetGuard: vi.fn(),
    beforeClose: (done: () => void) => done()
  })
}))
vi.mock('@/components/core/base/art-svg-icon/index.vue', () => ({ default: () => null }))
vi.mock('@/components/core/others/art-empty-state/index.vue', () => ({ default: () => null }))
vi.mock('@/views/system/menu/modules/icon-selector.vue', () => ({ default: () => null }))
vi.mock('@/components/core/tables/art-table-header/index.vue', () => ({ default: () => null }))
vi.mock('@/components/core/forms/art-button-more/index.vue', () => ({ default: () => null }))
vi.mock('@/plugins/form-create', () => ({ useFcDesigner: vi.fn(), useFormCreate: vi.fn() }))
vi.mock('@form-create/element-ui', () => ({ default: { parseJson: JSON.parse } }))

type Row = Record<string, unknown>
type Action = () => Promise<unknown>
function deferred<T = unknown>() {
  let resolve!: (value: T) => void
  let reject!: (reason: unknown) => void
  const promise = new Promise<T>((ok, no) => {
    resolve = ok
    reject = no
  })
  return { promise, resolve, reject }
}
const flush = async () => {
  for (let n = 0; n < 10; n++) {
    await Promise.resolve()
    await nextTick()
  }
}
const editor = {
  setRule: vi.fn(),
  setOption: vi.fn(),
  getJson: vi.fn(() => '[]'),
  getOption: vi.fn(() => ({}))
}
const runtime = {
  coverValue: vi.fn(),
  hidden: vi.fn(),
  disabled: vi.fn(),
  validate: vi.fn(),
  formData: vi.fn(() => ({ x: 2 }))
}
const renderer = defineComponent({
  emits: ['update:api', 'submit'],
  setup(_, { emit }) {
    onMounted(() => emit('update:api', runtime))
    return () => h('div', { class: 'runtime' })
  }
})
const overlay = defineComponent({
  props: { modelValue: Boolean, title: String },
  setup(props, { slots }) {
    return () =>
      props.modelValue
        ? h('aside', [h('h2', props.title), slots.default?.(), h('footer', slots.footer?.())])
        : null
  }
})
let app: App
function mount<T>(component: Component, initial: Row = {}) {
  const host = document.body.appendChild(document.createElement('div'))
  const child = shallowRef<ComponentPublicInstance>()
  const props = ref(initial)
  const active = ref(true)
  app = createApp({
    render: () =>
      h(KeepAlive, null, {
        default: () => (active.value ? h(component, { ...props.value, ref: child }) : null)
      })
  })
  app.use(createI18n({ legacy: false, locale: 'en', messages: { en, zh } }))
  app.use(ElementPlus)
  // 只跳过弹层动画、列表绘制和外部设计器，实际挂载授权树、表单与审批子组件。
  Object.assign(app._context.components, {
    ElDialog: overlay,
    ElDrawer: overlay,
    ElTable: () => null,
    ArtSearchBar: () => null,
    ArtSvgIcon: () => null,
    FcDesigner: defineComponent({
      setup(_, { expose }) {
        expose(editor)
        return () => h('div')
      }
    }),
    FormCreate: renderer
  })
  app.directive('perm', () => {})
  app.mount(host)
  // setupState 由 Vue 自动解包，与模板中的事件处理器共享同一实例。
  const vm = (child.value!.$ as unknown as { setupState: T }).setupState
  return {
    vm,
    set: async (update: Row) => {
      props.value = { ...props.value, ...update }
      await flush()
    },
    leave: async () => {
      active.value = false
      await flush()
    },
    resume: async () => {
      active.value = true
      await flush()
    }
  }
}
const footer = () => document.querySelector<HTMLButtonElement>('aside footer button:last-child')!
const retry = async () => {
  const button = document.querySelector<HTMLButtonElement>('.el-alert button')
  expect(button?.textContent).toContain('Retry')
  button!.click()
  await flush()
}

const tree = [
  { id: 'm1', menuName: 'm1' },
  { id: 'm2', menuName: 'm2' }
]
const roles = [
  { id: 'm1', roleName: 'm1' },
  { id: 'm2', roleName: 'm2' }
]
const task = (id: string) => ({ taskId: id, instanceId: id, businessId: id })
const target = (id: string) => ({ id, name: id, formKey: 'k' + id })
const definition = (id: string) => ({
  ...target(id),
  formSchema: JSON.stringify([{ field: id }]),
  formOption: JSON.stringify({ label: id })
})
const page = (id: string) => ({ records: [{ id: 1, label: id }], totalRow: 1 })
const meta = (id: string) => ({
  table: { id },
  columns: [{ columnName: id, isList: 1, isEdit: 1 }]
})

beforeEach(() => {
  for (const mock of Object.values(api)) mock.mockReset().mockResolvedValue([])
  api.fetchMenuTree.mockResolvedValue(tree)
  api.fetchRoleSelect.mockResolvedValue(roles.map((o) => ({ label: o.id, value: o.id })))
  api.fetchDeptOptions.mockResolvedValue([{ id: 'd1', deptName: 'd1' }])
  api.fetchFlowTaskForm.mockImplementation(async (id) => ({
    hasForm: true,
    schema: '[{"field":"x"}]',
    data: { x: id }
  }))
  api.fetchFlowTaskButtons.mockResolvedValue(['pass', 'reject', 'rejectNode'])
  api.fetchFlowHistory.mockImplementation(async (id) => [{ nodeName: id }])
  api.fetchFormDetail.mockImplementation(async (id) => definition(id))
  api.fetchFormData.mockImplementation(async (key) => page(key))
  api.fetchOnlineMeta.mockImplementation(async (id) => meta(id))
  api.fetchOnlineData.mockImplementation(async (id) => page(id))
  api.fetchOnlineDetail.mockImplementation(async (id) => ({ id: 1, label: id }))
  runtime.validate.mockReset().mockResolvedValue(true)
})
afterEach(() => {
  app?.unmount()
  document.body.replaceChildren()
})

describe('顶部菜单与接口权限', () => {
  interface GrantPage {
    openGrant: (row: Row) => Promise<unknown>
    submitGrant: Action
    saveGrant: Action
    grantVisible: boolean
    canGrant: boolean
    checked?: string[]
    checkedRoles?: string[]
  }
  for (const { name, component, load, save } of [
    { name: 'top', component: TopMenu, load: api.fetchTopMenuGrant, save: api.fetchGrantTopMenu },
    {
      name: 'scope',
      component: ApiScope,
      load: api.fetchApiScopeRoles,
      save: api.fetchGrantApiScope
    }
  ]) {
    const grants = (id: string) => ({ tree, roles, checked: [id] })
    const row = (id: string) => ({ id, name: id, scopeName: id })
    it(name + ' 乱序、关闭重开、失活及写入目标', async () => {
      const { vm, leave } = mount<GrantPage>(component)
      const stale = deferred()
      load.mockReturnValueOnce(stale.promise).mockResolvedValue(grants('m2'))
      const first = vm.openGrant(row('r1'))
      await vm.openGrant(row('r2'))
      stale.resolve(grants('m1'))
      await first
      expect(vm.checked ?? vm.checkedRoles).toEqual(['m2'])
      expect(document.querySelector('h2')?.textContent).toContain('r2')
      await (vm.saveGrant ?? vm.submitGrant)()
      expect(save).toHaveBeenCalledWith('r2', ['m2'])
      const closed = deferred()
      load.mockReturnValueOnce(closed.promise)
      const pending = vm.openGrant(row('r2'))
      vm.grantVisible = false
      await vm.openGrant(row('r2'))
      closed.resolve(grants('m1'))
      await pending
      expect(vm.checked ?? vm.checkedRoles).toEqual(['m2'])
      const late = deferred()
      load.mockReturnValueOnce(late.promise)
      const last = vm.openGrant(row('r1'))
      expect(vm.checked ?? vm.checkedRoles).toEqual([])
      await leave()
      late.resolve(grants('m1'))
      await last
      expect(vm.grantVisible).toBe(false)
      expect(vm.canGrant).toBe(false)
    })
    it(name + ' 保存进行中切换目标，旧成功不关闭新目标', async () => {
      const { vm } = mount<GrantPage>(component)
      load.mockResolvedValueOnce(grants('m1')).mockResolvedValue(grants('m2'))
      const saved = deferred()
      save.mockReturnValueOnce(saved.promise)
      await vm.openGrant(row('r1'))
      const write = vm.saveGrant ?? vm.submitGrant
      const pending = write()
      await flush()
      expect(save).toHaveBeenCalledWith('r1', ['m1'])
      await vm.openGrant(row('r2'))
      saved.resolve(undefined)
      await pending
      expect(vm.grantVisible).toBe(true)
      expect(vm.checked ?? vm.checkedRoles).toEqual(['m2'])
      await write()
      expect(save).toHaveBeenLastCalledWith('r2', ['m2'])
    })
    it(name + ' 不完整回显禁止提交，重试成功后保留失败草稿', async () => {
      const { vm } = mount<GrantPage>(component)
      load.mockResolvedValueOnce({ tree, roles }).mockResolvedValue(grants('m1'))
      await vm.openGrant(row('r1'))
      await flush()
      expect(footer().disabled).toBe(true)
      const write = vm.saveGrant ?? vm.submitGrant
      await write()
      expect(save).not.toHaveBeenCalled()
      await retry()
      save.mockRejectedValueOnce(new Error('offline'))
      await write()
      expect(vm.grantVisible).toBe(true)
      await write()
      expect(save).toHaveBeenLastCalledWith('r1', ['m1'])
    })
  }
})

describe('授权基线', () => {
  for (const { key, component, read, save } of [
    { key: 'userData', component: UserRole, read: api.fetchUserRoleIds, save: api.grantUser },
    { key: 'roleData', component: RolePermission, read: api.fetchRoleMenuIds, save: api.grantRole }
  ]) {
    it(key + ' 失败和未加载不能保存，切换对象后只提交本次真实空集合', async () => {
      read.mockRejectedValueOnce(new Error('offline')).mockResolvedValue(['m1'])
      const { vm, set } = mount<{ handleSubmit: Action; canSave: boolean }>(component, {
        visible: true,
        [key]: { id: 'r1' }
      })
      await flush()
      expect(footer().disabled).toBe(true)
      await vm.handleSubmit()
      expect(save).not.toHaveBeenCalled()
      await retry()
      expect(vm.canSave).toBe(true)
      const old = deferred()
      read.mockReturnValueOnce(old.promise).mockResolvedValue([])
      await set({ [key]: { id: 'r2' } })
      expect(vm.canSave).toBe(false)
      await vm.handleSubmit()
      await set({ visible: false })
      await set({ visible: true, [key]: { id: 'r3' } })
      old.resolve(['m1'])
      await flush()
      await vm.handleSubmit()
      expect(save).toHaveBeenCalledTimes(1)
      expect(save).toHaveBeenCalledWith('r3', [])
    })
  }
  it('清空授权确认期间更换用户，即使确认也不得写入', async () => {
    const confirmation = deferred<'confirm'>()
    vi.spyOn(ElMessageBox, 'confirm').mockReturnValue(confirmation.promise)
    api.fetchUserRoleIds.mockResolvedValue(['m1'])
    const { vm, set } = mount<{ clearAllRoles: () => void; handleSubmit: Action }>(UserRole, {
      visible: true,
      userData: { id: 'r1' }
    })
    await flush()
    vm.clearAllRoles()
    await nextTick()
    expect(document.querySelector('[role=status]')?.textContent).toContain('removed 1')
    const pending = vm.handleSubmit()
    expect(ElMessageBox.confirm).toHaveBeenCalledOnce()
    await set({ userData: { id: 'r2' } })
    confirmation.resolve('confirm')
    await pending
    expect(api.grantUser).not.toHaveBeenCalled()
  })
  it('自定义部门加载失败、重试、晚到及切到新增', async () => {
    const old = deferred()
    const onSubmit = vi.fn()
    const role = (id: string) => ({ id, roleName: id, roleCode: id, dataScope: 5 })
    api.fetchRoleDeptIds
      .mockReturnValueOnce(old.promise)
      .mockRejectedValueOnce(new Error('offline'))
      .mockResolvedValue(['d1'])
    const { vm, set } = mount<{ handleSubmit: Action; formData: { deptIds: string[] } }>(
      RoleDialog,
      { visible: true, type: 'edit', roleData: role('r1'), onSubmit }
    )
    await set({ roleData: role('r2') })
    expect(footer().disabled).toBe(true)
    await vm.handleSubmit()
    expect(onSubmit).not.toHaveBeenCalled()
    await retry()
    old.resolve(['d2'])
    await flush()
    await vm.handleSubmit()
    expect(onSubmit).toHaveBeenCalledWith(expect.objectContaining({ id: 'r2', deptIds: ['d1'] }))
    await set({ type: 'add', roleData: {} })
    expect(vm.formData.deptIds).toEqual([])
  })
})

interface Flow {
  openDetail: (row: Row, mode: 'todo' | 'view') => Promise<unknown>
  openOp: (action: string) => Promise<void>
  submitOp: Action
  doPass: Action
  detailVisible: boolean
  opVisible: boolean
  detailFailed: boolean
  canHandle: boolean
  buttonList: string[]
  history: Row[]
  form: { data: Row }
  opinion: string
}
describe('审批快照', () => {
  it.each([
    'fetchFlowHistory',
    'fetchFlowProgress',
    'fetchFlowTaskForm',
    'fetchFlowTaskButtons',
    'fetchFlowNextApprovers'
  ] as const)('%s 失败不显示上一任务或保留操作', async (key) => {
    const { vm } = mount<Flow>(FlowCenter)
    await vm.openDetail(task('t1'), 'todo')
    await flush()
    expect(vm.canHandle).toBe(true)
    vm.opinion = 't1'
    api[key].mockRejectedValueOnce(new Error('offline'))
    const pending = vm.openDetail(task('t2'), 'todo')
    expect(vm.form.data).toEqual({})
    expect(vm.opinion).toBe('')
    await pending
    await flush()
    expect(vm.history).toEqual([])
    expect(vm.buttonList).toEqual([])
    expect(document.querySelector('.runtime')).toBeNull()
    expect(document.querySelector('.fc-actions')).toBeNull()
    await vm.doPass()
    await vm.openOp('reject')
    await vm.submitOp()
    expect(api.fetchFlowHandle).not.toHaveBeenCalled()
    expect(api.fetchFlowReject).not.toHaveBeenCalled()
    await retry()
    expect(vm.form.data).toEqual({ x: 't2' })
    await vm.doPass()
    expect(api.fetchFlowHandle).toHaveBeenCalledWith('t2', '', { x: 2 })
  })
  it('表单解析失败关闭动作，合法无表单任务可办理', async () => {
    const { vm } = mount<Flow>(FlowCenter)
    api.fetchFlowTaskForm
      .mockResolvedValueOnce({ hasForm: true, schema: '{' })
      .mockResolvedValueOnce({ hasForm: false, data: {} })
    await vm.openDetail(task('t1'), 'todo')
    await flush()
    expect(vm.detailFailed).toBe(true)
    await vm.doPass()
    expect(api.fetchFlowHandle).not.toHaveBeenCalled()
    await retry()
    await vm.doPass()
    expect(api.fetchFlowHandle).toHaveBeenCalledWith('t1', '', undefined)
  })
  it('旧任务较晚完成也不能替换新任务的历史及按钮', async () => {
    const { vm } = mount<Flow>(FlowCenter)
    const old = deferred()
    api.fetchFlowTaskButtons.mockReturnValueOnce(old.promise)
    const first = vm.openDetail(task('t1'), 'todo')
    await vm.openDetail(task('t2'), 'todo')
    old.resolve(['reject'])
    await first
    await flush()
    expect(vm.history).toEqual([{ nodeName: 't2' }])
    expect(vm.buttonList).toContain('pass')
    expect(vm.form.data).toEqual({ x: 't2' })
    expect(vm.canHandle).toBe(true)
  })
  it('迟到的校验、节点弹窗和详情不能跨代', async () => {
    const { vm, leave } = mount<Flow>(FlowCenter)
    const validation = deferred()
    runtime.validate.mockReturnValueOnce(validation.promise)
    await vm.openDetail(task('t1'), 'todo')
    await flush()
    const pass = vm.doPass()
    await vm.openDetail(task('t2'), 'todo')
    await flush()
    validation.resolve(true)
    await pass
    expect(api.fetchFlowHandle).not.toHaveBeenCalled()
    const nodes = deferred()
    api.fetchFlowBackNodes.mockReturnValueOnce(nodes.promise)
    const opening = vm.openOp('rejectNode')
    vm.detailVisible = false
    await vm.openDetail(task('t2'), 'todo')
    nodes.resolve([{ nodeCode: 'n1' }])
    await opening
    expect(vm.opVisible).toBe(false)
    const slow = deferred()
    api.fetchFlowHistory.mockReturnValueOnce(slow.promise)
    const request = vm.openDetail(task('t3'), 'todo')
    await leave()
    slow.resolve([{ nodeName: 'n1' }])
    await request
    expect(vm.history).toEqual([])
    expect(vm.canHandle).toBe(false)
  })
})

interface Designer {
  openDesigner: (row: Row) => Promise<unknown>
  openRecords: (row: Row) => Promise<unknown>
  openFill: (row: Row) => Promise<unknown>
  saveDesign: Action
  designReady: boolean
  designConflict: boolean
  designerVisible: boolean
  fillVisible: boolean
  records: Row[]
  fill: { data: { value: { rule: Row[]; option: Row; submit: (data: Row) => Promise<void> } } }
}
describe('设计、填报和记录', () => {
  it('设计器加载时切换会话，旧响应不能回填编辑器或重新打开草稿', async () => {
    const { vm } = mount<Designer>(FormDesigner)
    const slow = deferred()
    api.fetchFormDetail.mockReturnValueOnce(slow.promise)
    const opening = vm.openDesigner(target('f1'))
    transitionSessionScope({ reason: 's1' })
    slow.resolve(definition('f1'))
    await opening
    expect(vm.designerVisible).toBe(false)
    expect(vm.designReady).toBe(false)
    expect(editor.setRule).not.toHaveBeenCalled()
  })

  it('设计规则、配置和提交目标同源，保存前对照原始定义', async () => {
    const { vm } = mount<Designer>(FormDesigner)
    const slow = deferred()
    api.fetchFormDetail.mockReturnValueOnce(slow.promise)
    const first = vm.openDesigner(target('f1'))
    await vm.openDesigner(target('f2'))
    slow.resolve(definition('f1'))
    await first
    expect(editor.setRule).toHaveBeenCalledExactlyOnceWith([{ field: 'f2' }])
    expect(editor.setOption).toHaveBeenCalledExactlyOnceWith({ label: 'f2' })
    expect(document.querySelector('h2')?.textContent).toContain('f2')
    await vm.saveDesign()
    expect(api.fetchSubmitForm).toHaveBeenCalledWith(expect.objectContaining(target('f2')))
    await vm.openDesigner(target('f1'))
    api.fetchFormDetail.mockResolvedValueOnce({ ...definition('f1'), formSchema: '[]' })
    await vm.saveDesign()
    expect(vm.designConflict).toBe(true)
    expect(api.fetchSubmitForm).toHaveBeenCalledTimes(1)
  })
  it.each([{ formOption: '{' }, { formSchema: '{}' }, { formKey: 'k2' }, { id: 'f2' }])(
    '损坏或错配的定义不能保存 %j',
    async (bad) => {
      const { vm } = mount<Designer>(FormDesigner)
      api.fetchFormDetail.mockResolvedValueOnce({ ...definition('f1'), ...bad })
      await vm.openDesigner(target('f1'))
      await flush()
      expect(footer().disabled).toBe(true)
      await vm.saveDesign()
      expect(api.fetchSubmitForm).not.toHaveBeenCalled()
      await retry()
      expect(vm.designReady).toBe(true)
    }
  )
  it('填报乱序、配置错误和记录失败后重试，关闭不回弹', async () => {
    const { vm } = mount<Designer>(FormDesigner)
    const old = deferred()
    api.fetchFormDetail.mockReturnValueOnce(old.promise)
    const first = vm.openFill(target('f1'))
    await vm.openFill(target('f2'))
    old.resolve(definition('f1'))
    await first
    await flush()
    expect(vm.fill.data.value.rule).toEqual([{ field: 'f2' }])
    expect(document.querySelector('h2')?.textContent).toContain('f2')
    api.fetchFormDetail.mockResolvedValueOnce({ ...definition('f2'), formOption: '[' })
    await vm.openFill(target('f2'))
    await flush()
    expect(vm.fill.data.value).toBeNull()
    await retry()
    expect(vm.fill.data.value.option.label).toBe('f2')
    const closed = deferred()
    api.fetchFormDetail.mockReturnValueOnce(closed.promise)
    const closing = vm.openFill(target('f3'))
    vm.fillVisible = false
    closed.resolve(definition('f3'))
    await closing
    expect(vm.fillVisible).toBe(false)
    expect(vm.fill.data.value).toBeNull()
    api.fetchFormData.mockRejectedValueOnce(new Error('offline'))
    await vm.openRecords(target('f2'))
    await flush()
    expect(vm.records).toEqual([])
    await retry()
    expect(vm.records).toEqual(page('kf2').records)
  })
  it('迟到的设计、旧填报事件及记录响应相互隔离', async () => {
    const { vm, leave } = mount<Designer>(FormDesigner)
    const slow = deferred()
    api.fetchFormDetail.mockReturnValueOnce(slow.promise)
    const first = vm.openDesigner(target('f1'))
    await vm.openFill(target('f2'))
    slow.resolve(definition('f1'))
    await first
    expect(vm.designerVisible).toBe(false)
    const oldSubmit = vm.fill.data.value.submit
    await vm.openFill(target('f3'))
    expect(vm.fill.data.value.rule).toEqual([{ field: 'f3' }])
    expect(vm.fill.data.value.option.label).toBe('f3')
    await oldSubmit({ x: 1 })
    await vm.fill.data.value.submit({ x: 2 })
    expect(api.fetchSubmitFormData).toHaveBeenCalledExactlyOnceWith('kf3', { x: 2 })
    const pending = deferred()
    api.fetchFormData.mockReturnValueOnce(pending.promise)
    const old = vm.openRecords(target('f1'))
    await vm.openRecords(target('f2'))
    pending.resolve(page('kf1'))
    await old
    expect(vm.records).toEqual(page('kf2').records)
    await leave()
    expect(vm.records).toEqual([])
  })
})

interface Online {
  tableId: string
  rows: Row[]
  columns: Row[]
  dialogVisible: boolean
  form: Row
  query: Row
  openEdit: (row: Row) => Promise<unknown>
  openAdd: () => void
  remove: (row: Row) => Promise<void>
  submit: Action
  formRef: { validate: () => Promise<boolean> }
  tableReady: boolean
}
describe('相同记录 ID 的表交替切换', () => {
  it('元数据及分页期间立即清空并冻结，失败后重试', async () => {
    const { vm } = mount<Online>(OnlineForm)
    vm.tableId = 'f1'
    await flush()
    const row = vm.rows[0]
    await vm.openEdit(row)
    expect(vm.form.label).toBe('f1')
    vm.query.x = 'q'
    const slow = deferred()
    api.fetchOnlineMeta.mockReturnValueOnce(slow.promise)
    vm.tableId = 'f2'
    expect(vm.rows).toEqual([])
    expect(vm.columns).toEqual([])
    expect(vm.form).toEqual({})
    expect(vm.dialogVisible).toBe(false)
    expect(vm.query).toEqual({})
    vm.openAdd()
    await vm.openEdit(row)
    await vm.remove(row)
    await vm.submit()
    expect(vm.dialogVisible).toBe(false)
    expect(api.fetchOnlineSave).not.toHaveBeenCalled()
    expect(api.fetchOnlineRemove).not.toHaveBeenCalled()
    api.fetchOnlineData.mockRejectedValueOnce(new Error('offline'))
    slow.resolve(meta('f2'))
    await flush()
    expect(vm.tableReady).toBe(false)
    await retry()
    expect(vm.rows).toEqual(page('f2').records)
    await vm.openEdit(row)
    expect(api.fetchOnlineDetail).toHaveBeenCalledOnce()
    await vm.openEdit(vm.rows[0])
    await flush()
    await vm.submit()
    expect(api.fetchOnlineSave).toHaveBeenCalledWith('f2', { id: 1, label: 'f2' })
  })
  it('元数据失败或错行的详情均需重试，旧表查询条件不能改变请求表名', async () => {
    const { vm } = mount<Online>(OnlineForm)
    api.fetchOnlineMeta.mockRejectedValueOnce(new Error('offline'))
    vm.tableId = 'f1'
    await flush()
    expect(vm.tableReady).toBe(false)
    expect(api.fetchOnlineData).not.toHaveBeenCalled()
    vm.query.tableId = 'f2'
    await retry()
    expect(api.fetchOnlineData).toHaveBeenLastCalledWith('f1', { pageNum: 1, pageSize: 10 })
    api.fetchOnlineDetail.mockResolvedValueOnce({ id: 2, label: 'f1' })
    await vm.openEdit(vm.rows[0])
    await flush()
    expect(footer().disabled).toBe(true)
    await vm.submit()
    expect(api.fetchOnlineSave).not.toHaveBeenCalled()
    await retry()
    expect(vm.form).toEqual({ id: 1, label: 'f1' })
  })
  it('旧列表、旧详情和已失活的请求迟到', async () => {
    const { vm, leave, resume } = mount<Online>(OnlineForm)
    const late = deferred()
    api.fetchOnlineData.mockReturnValueOnce(late.promise)
    vm.tableId = 'f1'
    await flush()
    vm.tableId = 'f2'
    await flush()
    late.resolve(page('f1'))
    await flush()
    expect(vm.rows).toEqual(page('f2').records)
    const record = deferred()
    api.fetchOnlineDetail.mockReturnValueOnce(record.promise)
    const first = vm.openEdit(vm.rows[0])
    vm.tableId = 'f1'
    await flush()
    await vm.openEdit(vm.rows[0])
    record.resolve({ id: 1, label: 'f2' })
    await first
    expect(vm.form.label).toBe('f1')
    const pending = deferred()
    api.fetchOnlineMeta.mockReturnValueOnce(pending.promise)
    vm.tableId = 'f3'
    await leave()
    pending.resolve(meta('f3'))
    await flush()
    expect(vm.rows).toEqual([])
    await resume()
    expect(vm.rows).toEqual(page('f3').records)
  })
  it('跨表删除确认、表单校验和保存完成均按原代次隔离', async () => {
    const { vm } = mount<Online>(OnlineForm)
    const pending = deferred<'confirm'>()
    vi.spyOn(ElMessageBox, 'confirm').mockReturnValue(pending.promise)
    vm.tableId = 'f1'
    await flush()
    const deletion = vm.remove(vm.rows[0])
    vm.tableId = 'f2'
    await flush()
    pending.resolve('confirm')
    await deletion
    expect(api.fetchOnlineRemove).not.toHaveBeenCalled()
    await vm.openEdit(vm.rows[0])
    await flush()
    const validation = deferred<boolean>()
    vi.spyOn(vm.formRef, 'validate').mockReturnValueOnce(validation.promise)
    const submit = vm.submit()
    vm.tableId = 'f1'
    await flush()
    validation.resolve(true)
    await submit
    expect(api.fetchOnlineSave).not.toHaveBeenCalled()
    const write = deferred()
    api.fetchOnlineSave.mockReturnValueOnce(write.promise)
    await vm.openEdit(vm.rows[0])
    await flush()
    const saving = vm.submit()
    await flush()
    expect(api.fetchOnlineSave).toHaveBeenCalledWith('f1', { id: 1, label: 'f1' })
    vm.tableId = 'f2'
    await flush()
    await vm.openEdit(vm.rows[0])
    write.resolve(undefined)
    await saving
    expect(vm.dialogVisible).toBe(true)
    expect(vm.form.label).toBe('f2')
  })
})
