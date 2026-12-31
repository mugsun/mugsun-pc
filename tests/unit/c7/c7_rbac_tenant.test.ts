import { afterEach, beforeEach, describe, expect, expectTypeOf, it, vi } from 'vitest'
import {
  computed,
  createApp,
  h,
  nextTick,
  onBeforeUnmount,
  reactive,
  ref,
  watch,
  type App,
  type Component,
  type Slots
} from 'vue'
import { createI18n } from 'vue-i18n'
import ElementPlus, { ElMessageBox } from 'element-plus'
import type { RoleForm } from '@/api/role/type'
import Datasource from '@/views/system/tenant-datasource/index.vue'
import Role from '@/views/system/role/index.vue'
import Menu from '@/views/system/menu/index.vue'
import en from '@/locales/langs/en.json'
import { hasGlobalDirtyForm } from '@/hooks/core/useFormDirtyGuard'
import { checkedGrantTree, type RoleDialogForm } from '@/views/system/role/modules/roleGrantDiff'
import type { MenuForm } from '@/views/system/menu/modules/menuWorkbenchUtils'
import type { TenantRow, DatasourceRow } from '@/views/system/tenant/modules/tenantTypes'
import UserDialog from '@/views/system/user/modules/user-dialog.vue'
import UserImportDialog from '@/views/system/user/modules/user-import-dialog.vue'
import UserDeptTree from '@/views/system/user/modules/UserDeptTree.vue'
import PostDialog from '@/views/system/post/modules/post-dialog.vue'
import Tenant from '@/views/system/tenant/index.vue'
import TenantPackage from '@/views/system/tenant-package/index.vue'
import Dept from '@/views/system/dept/index.vue'
import RolePermissionDialog from '@/views/system/role/modules/role-permission-dialog.vue'

const api = vi.hoisted(() => ({
  detail: vi.fn(),
  leaders: vi.fn(),
  leaderInfo: vi.fn(),
  upload: vi.fn(),
  packages: vi.fn(),
  tree: vi.fn(),
  menus: vi.fn(),
  confirm: vi.fn(),
  saveDatasource: vi.fn(),
  removeDatasource: vi.fn(),
  saveRole: vi.fn(),
  removeRole: vi.fn(),
  removeMenu: vi.fn(),
  remove: vi.fn()
}))

vi.mock('@/locales', () => ({ default: { global: { te: () => false } }, $t: (key: string) => key }))
vi.mock('@/store/modules/user', () => ({ useUserStore: () => ({ getUserInfo: {} }) }))
vi.mock('@/hooks', () => ({ useDict: () => ({ user_sex: [] }) }))
vi.mock('@/api/user', () => ({
  fetchUserDetail: api.detail,
  fetchLeaderList: api.leaders,
  fetchLeaderInfo: api.leaderInfo,
  importUser: api.upload,
  downloadUserImportTemplate: vi.fn()
}))
vi.mock('@/api/system-manage', () => ({
  fetchDeptOptions: async () => [],
  fetchDeptTree: api.tree,
  fetchDeptSelect: async () => [],
  fetchDeptLeaders: async () => [],
  fetchMenuTree: api.menus,
  fetchTenantPackagePage: vi.fn(),
  fetchPostSelect: async () => [],
  fetchTenantPackageList: api.packages,
  fetchTenantList: async () => [],
  fetchRemoveMenu: api.removeMenu,
  fetchRemoveTenant: api.remove
}))
vi.mock('@/api/datasource', () => ({
  fetchTenantDatasourcePage: vi.fn(),
  fetchSubmitTenantDatasource: api.saveDatasource,
  fetchRemoveTenantDatasource: api.removeDatasource
}))
vi.mock('@/api/menu', () => ({ fetchMenuTree: async () => [] }))
vi.mock('@/utils/permission', () => ({ hasPerm: () => false }))
vi.mock('@/api/role', () => ({
  fetchRolePage: vi.fn(),
  fetchRoleSelect: async () => [],
  fetchRoleMenuIds: async () => [],
  saveRole: api.saveRole,
  removeRole: api.removeRole
}))
vi.mock('@/utils', () => ({ formatMenuTitle: (label: string) => label }))
vi.mock('@/router/routes/asyncRoutes', () => ({
  asyncRoutes: ['m1', 'm2'].map((name) => ({ name, meta: { title: name } }))
}))
vi.mock('@/store/modules/table', () => ({
  useTableStore: () =>
    reactive({
      isBorder: ref(false),
      isZebra: ref(false),
      tableSize: ref('default'),
      isHeaderBackground: ref(true)
    })
}))
vi.mock('@/components/core/tables/art-table-header/index.vue', () => ({ default: () => null }))
vi.mock('@/components/core/base/art-svg-icon/index.vue', () => ({ default: () => null }))
vi.mock('@/utils/ui/confirmDanger', () => ({ confirmDangerAction: api.confirm }))
vi.mock('@/utils/security/oneTimePassword', () => ({ showOneTimeCredentials: vi.fn() }))
vi.mock('vue-router', async (original) => ({
  ...(await original<typeof import('vue-router')>()),
  onBeforeRouteLeave: vi.fn()
}))
vi.mock('@/utils/constants', () => ({ DICT_CODE: { USER_SEX: 'v1' } }))
vi.mock('@/utils/date', () => ({ formatTableDate: vi.fn(), formatTableTime: vi.fn() }))
vi.mock('@/utils/csv', () => ({ buildCsvContent: vi.fn() }))
vi.mock('@/views/system/tenant/modules/tenant-captcha-dialog.vue', () => ({ default: () => null }))
vi.mock('@/hooks/core/useCrud', () => ({
  useCrud: ({ columnsFactory }: { columnsFactory: () => unknown[] }) => ({
    data: ref([]),
    columns: columnsFactory(),
    searchParams: {},
    loading: ref(false),
    refreshCreate: vi.fn(),
    refreshUpdate: vi.fn(),
    refreshRemove: vi.fn(),
    refreshData: vi.fn()
  })
}))
vi.mock('@/components/core/forms/art-search-bar/index.vue', () => ({ default: () => null }))
vi.mock('@/components/core/tables/art-bulk-action-bar/index.vue', () => ({ default: () => null }))
vi.mock('@/components/core/tables/art-table/index.vue', () => ({
  default: {
    setup(_: unknown, { slots }: { slots: Slots }) {
      return () =>
        h(
          'div',
          ['000000', 't1'].map((tenantCode, id) =>
            h('section', { 'data-row': tenantCode }, slots.operation?.({ row: { id, tenantCode } }))
          )
        )
    }
  }
}))

function pending<T>() {
  let resolve!: (value: T) => void
  const promise = new Promise<T>((done) => {
    resolve = done
  })
  return { promise, resolve }
}

let app: App | undefined
async function mount<T>(view: Component, props: Record<string, unknown>) {
  const host = document.body.appendChild(document.createElement('div'))
  app = createApp({ render: () => h(view, { ...props }) })
  app.use(ElementPlus).use(createI18n({ legacy: false, locale: 'en', messages: { en } }))
  app.component('ArtSvgIcon', () => null)
  app.component('ArtTableHeader', () => null)
  app.component('ArtTable', () => null)
  app.directive('ripple', {})
  app.directive('perm', (el, binding) => el.setAttribute('data-perm', binding.value))
  const instance = app.mount(host)
  await nextTick()
  await nextTick()
  return (instance.$.subTree.component as unknown as { setupState: T }).setupState
}

beforeEach(() => {
  for (const [key, fn] of Object.entries({
    computed,
    reactive,
    ref,
    watch,
    nextTick,
    onBeforeUnmount
  })) {
    vi.stubGlobal(key, fn)
  }
  api.leaders.mockResolvedValue([])
  api.packages.mockResolvedValue([])
})

afterEach(() => {
  app?.unmount()
  app = undefined
  document.body.replaceChildren()
  vi.unstubAllGlobals()
  vi.restoreAllMocks()
  vi.resetAllMocks()
  expect(hasGlobalDirtyForm()).toBe(false)
})

interface UserState {
  formData: { id: number; nickname: string; phone: string; roleIds: number[] }
  detailLoading: boolean
  detailFailed: boolean
  leaderOptions: Array<{ value: number }>
  handleSubmit(): Promise<void>
  loadDetail(): Promise<void>
}

describe('编辑回填与未保存修改', () => {
  it('旧用户详情和主管选项晚到，不能覆盖新用户或清除新草稿', async () => {
    const first = pending<{ id: number; roleIds: number[] }>()
    const leaders = pending<Array<{ value: number; label: string }>>()
    api.leaders.mockReturnValueOnce(leaders.promise)
    api.detail.mockReturnValueOnce(first.promise).mockResolvedValueOnce({ id: 2, roleIds: [3] })
    const props = reactive({ visible: true, type: 'edit', userData: { id: 1, phone: 'v1' } })
    const vm = await mount<UserState>(UserDialog, props)
    expect(vm.detailLoading).toBe(true)
    expect(vm.formData.phone).toBe('')
    props.userData = { id: 2, phone: 'v2' }
    await nextTick()
    await nextTick()
    expect(vm.formData.roleIds).toEqual([3])
    expect(hasGlobalDirtyForm()).toBe(false)
    vm.formData.nickname = 'v3'
    first.resolve({ id: 1, roleIds: [1] })
    leaders.resolve([{ value: 1, label: 'v1' }])
    await nextTick()
    expect(vm.formData).toMatchObject({ id: 2, nickname: 'v3', roleIds: [3] })
    expect(vm.leaderOptions).toEqual([])
    expect(hasGlobalDirtyForm()).toBe(true)
  })

  it('详情失败阻止提交，重试后主管标签返回不吞掉编辑', async () => {
    const info = pending<Array<{ id: number }>>()
    api.detail.mockRejectedValueOnce(new Error('v1')).mockResolvedValueOnce({ id: 1, leaderId: 2 })
    api.leaderInfo.mockReturnValueOnce(info.promise)
    const onSubmit = vi.fn()
    const vm = await mount<UserState>(UserDialog, {
      visible: true,
      type: 'edit',
      userData: { id: 1, username: 'v1' },
      onSubmit
    })
    expect(vm.detailFailed).toBe(true)
    await vm.handleSubmit()
    expect(onSubmit).not.toHaveBeenCalled()
    await vm.loadDetail()
    expect(vm.detailFailed).toBe(false)
    expect(hasGlobalDirtyForm()).toBe(false)
    vm.formData.nickname = 'v2'
    info.resolve([{ id: 2 }])
    await nextTick()
    expect(hasGlobalDirtyForm()).toBe(true)
  })

  it('套餐连续切换只勾选当前菜单，回填不能将同一轮输入标为已保存', async () => {
    const vm = await mount<{
      form: { name: string }
      checkedMenuKeys: string[]
      treeRef: { getCheckedKeys(leafOnly: boolean): string[] }
      showEdit(row: { id: string; name: string; menuKeys: string }): void
    }>(TenantPackage, {})
    vm.showEdit({ id: 'p1', name: 'v1', menuKeys: 'm1' })
    vm.showEdit({ id: 'p2', name: 'v2', menuKeys: 'm2' })
    vm.form.name = 'v3'
    await nextTick()
    await nextTick()
    expect(vm.treeRef.getCheckedKeys(true)).toEqual(['m2'])
    expect(vm.checkedMenuKeys).toEqual(['m2'])
    expect(hasGlobalDirtyForm()).toBe(true)
    vm.form.name = 'v2'
    expect(hasGlobalDirtyForm()).toBe(false)
  })

  it('同一岗位关闭重开，旧校验和旧放弃确认都不能操作新一轮', async () => {
    const onSubmit = vi.fn()
    const props = reactive({ visible: true, type: 'edit', postData: { id: 'p1' }, onSubmit })
    const vm = await mount<{
      formData: { postName: string }
      formRef: { validate: (cb: (valid: boolean) => void) => Promise<void> }
      handleSubmit(): Promise<void>
      dirtyGuard: { confirmDiscard(): Promise<boolean> }
      beforeClose(done: () => void): Promise<void>
    }>(PostDialog, props)
    const valid = pending<boolean>()
    const discard = pending<boolean>()
    vi.spyOn(vm.dirtyGuard, 'confirmDiscard').mockReturnValueOnce(discard.promise)
    vm.formData.postName = 'v1'
    vm.formRef.validate = async (cb) => cb(await valid.promise)
    const saving = vm.handleSubmit()
    const close = vi.fn()
    const closing = vm.beforeClose(close)
    props.visible = false
    await nextTick()
    props.visible = true
    await nextTick()
    expect(hasGlobalDirtyForm()).toBe(false)
    vm.formData.postName = 'v2'
    valid.resolve(true)
    discard.resolve(true)
    await Promise.all([closing, saving])
    expect(close).not.toHaveBeenCalled()
    expect(onSubmit).not.toHaveBeenCalled()
    expect(hasGlobalDirtyForm()).toBe(true)
  })

  it('导入晚到仅通知列表刷新，不回填结果或清掉下次选择', async () => {
    const upload = pending<{ successCount: number }>()
    api.upload.mockReturnValueOnce(upload.promise)
    const props = reactive({ visible: true, onSuccess: vi.fn() })
    const vm = await mount<{
      file: File
      result: unknown
      handleImport(): Promise<void>
    }>(UserImportDialog, props)
    vm.file = new File(['v1'], 'a.xls')
    const request = vm.handleImport()
    props.visible = false
    await nextTick()
    props.visible = true
    await nextTick()
    vm.file = new File(['v2'], 'b.xls')
    upload.resolve({ successCount: 1 })
    await request
    expect(props.onSuccess).toHaveBeenCalledOnce()
    expect(vm.result).toBeNull()
    expect(vm.file.name).toBe('b.xls')
    expect(hasGlobalDirtyForm()).toBe(true)
  })
})

describe('保存与删除确认', () => {
  const confirmed = 'confirm' as Awaited<ReturnType<typeof ElMessageBox.confirm>>

  it.each([null, 0, 'r1'])('数据源通过校验和二次确认后提交，id = %s', async (id) => {
    const confirm = vi.spyOn(ElMessageBox, 'confirm').mockResolvedValue(confirmed)
    const vm = await mount<{
      form: Record<string, unknown>
      dialogVisible: boolean
      showCreate(): void
      showEdit(row: DatasourceRow): void
      refreshCreate(): void
      refreshUpdate(): void
      submit(): Promise<void>
    }>(Datasource, {})
    const fields = { tenantCode: 't1', dsUrl: 'jdbc:v1', dsUsername: 'v1', status: 1 }
    if (id === null) {
      vm.showCreate()
      Object.assign(vm.form, fields, { dsPassword: 'v1' })
    } else {
      vm.showEdit({ id, ...fields })
    }
    await nextTick()
    await nextTick()
    await vm.submit()
    expect(confirm).toHaveBeenCalledOnce()
    expect(api.saveDatasource).toHaveBeenCalledOnce()
    const payload = api.saveDatasource.mock.calls[0][0]
    expect(payload).toMatchObject(fields)
    if (id === null) {
      expect(payload).not.toHaveProperty('id')
      expect(vm.refreshCreate).toHaveBeenCalledOnce()
      expect(vm.refreshUpdate).not.toHaveBeenCalled()
    } else {
      expect(vm.refreshUpdate).toHaveBeenCalledOnce()
      expect(vm.refreshCreate).not.toHaveBeenCalled()
      expect(payload.id).toBe(id)
      expect(payload).not.toHaveProperty('dsPassword')
    }
    expect(vm.dialogVisible).toBe(false)
  })

  it('数据源二次确认晚于卸载，不再发出删除请求', async () => {
    vi.spyOn(ElMessageBox, 'confirm').mockResolvedValue(confirmed)
    const confirmation = pending<boolean>()
    api.confirm.mockReturnValueOnce(confirmation.promise)
    const vm = await mount<{ remove(row: DatasourceRow): void }>(Datasource, {})
    vm.remove({ id: 'r1', tenantCode: 't1' })
    await nextTick()
    expect(api.confirm).toHaveBeenCalledOnce()
    app?.unmount()
    app = undefined
    confirmation.resolve(true)
    await nextTick()
    expect(api.removeDatasource).not.toHaveBeenCalled()
  })

  it.each(['9007199254740993', 'r1', 0])('角色 %s 与部门标识无损提交', async (id) => {
    expectTypeOf<RoleForm['id']>().toEqualTypeOf<string | number | undefined>()
    expectTypeOf<RoleForm['deptIds']>().toEqualTypeOf<Array<string | number> | undefined>()
    const vm = await mount<{
      showDialog(type: 'edit', row: { id: ApiId }): void
      handleDialogSubmit(form: RoleDialogForm): Promise<void>
    }>({ ...Role, render: () => null }, {})
    vm.showDialog('edit', { id })
    await nextTick()
    const form = {
      id,
      roleName: 'v1',
      roleCode: 'r1',
      sort: 1,
      dataScope: 5,
      deptIds: ['9007199254740993', 'r1', 1]
    }
    await vm.handleDialogSubmit(form)
    expect(api.saveRole).toHaveBeenCalledExactlyOnceWith(form)
  })

  it.each([
    ['角色', Role, api.removeRole],
    ['菜单', Menu, api.removeMenu]
  ] as const)('%s 批删只提交确认前的目标', async (_, view, remove) => {
    const confirmation = pending<typeof confirmed>()
    const confirm = vi.spyOn(ElMessageBox, 'confirm').mockReturnValueOnce(confirmation.promise)
    const vm = await mount<{
      selectedRows: { id: string }[]
      deleteSelected(): void
    }>({ ...view, render: () => null }, {})
    vm.selectedRows = [{ id: 'r1' }]
    vm.deleteSelected()
    expect(confirm).toHaveBeenCalledOnce()
    expect(remove).not.toHaveBeenCalled()
    vm.selectedRows[0].id = 'r2'
    vm.selectedRows = [{ id: 'r3' }]
    confirmation.resolve(confirmed)
    await nextTick()
    expect(remove).toHaveBeenCalledExactlyOnceWith(['r1'])
  })

  it.each([
    ['角色', Role, api.removeRole],
    ['菜单', Menu, api.removeMenu]
  ] as const)('%s 批删确认返回时页面已卸载，取消写入', async (_, view, remove) => {
    const confirmation = pending<typeof confirmed>()
    const confirm = vi.spyOn(ElMessageBox, 'confirm').mockReturnValueOnce(confirmation.promise)
    const vm = await mount<{
      selectedRows: { id: string }[]
      deleteSelected(): void
    }>({ ...view, render: () => null }, {})
    vm.selectedRows = [{ id: 'r1' }]
    vm.deleteSelected()
    expect(confirm).toHaveBeenCalledOnce()
    app?.unmount()
    app = undefined
    confirmation.resolve(confirmed)
    await nextTick()
    expect(remove).not.toHaveBeenCalled()
  })
})

describe('类型、权限与租户边界', () => {
  it('仅标识字段允许字符串和数字，拒绝异常树键和重复授权键', () => {
    expectTypeOf<TenantRow['id']>().toEqualTypeOf<string | number>()
    expectTypeOf<DatasourceRow['tenantCode']>().toEqualTypeOf<string>()
    expectTypeOf<RoleDialogForm['deptIds']>().toEqualTypeOf<Array<string | number>>()
    expectTypeOf<MenuForm['parentId']>().toEqualTypeOf<string | number>()
    expectTypeOf<RoleDialogForm['sort']>().toEqualTypeOf<number>()
    for (const id of [null, undefined, {}, false, NaN, Infinity, ' ']) {
      expect(() => checkedGrantTree([{ id }])).toThrow()
    }
    expect(() => checkedGrantTree([{ id: 0, children: [{ id: '0' }] }])).toThrow()
    expect(checkedGrantTree([{ id: 'v1' }])).toHaveLength(1)
  })

  it('租户行按钮受权限控制，平台行不可选且不会进入单删或批删', async () => {
    const vm = await mount<{
      columns: Array<{
        prop?: string
        type?: string
        width: number
        selectable(row: TenantRow): boolean
      }>
      deleteRow(row: TenantRow): void
      onSelectionChange(rows: TenantRow[]): void
      deleteSelected(): void
      selectedRows: TenantRow[]
    }>(Tenant, {})
    const platform = { id: 't0', tenantCode: '000000' }
    const normal = { id: 't1', tenantCode: 'v1' }
    const selection = vm.columns.find((col) => col.type === 'selection')
    expect(selection?.selectable(platform)).toBe(false)
    expect(selection?.selectable(normal)).toBe(true)
    expect(vm.columns.find((col) => col.prop === 'operation')?.width).toBeGreaterThanOrEqual(212)
    const actions = (code: string) =>
      Array.from(document.querySelectorAll<HTMLElement>('[data-row="' + code + '"] button')).map(
        (button) => button.dataset.perm
      )
    expect(actions('000000')).toEqual(['sys:tenant:save', 'sys:tenant:save'])
    expect(actions('t1')).toEqual(['sys:tenant:save', 'sys:tenant:save', 'sys:tenant:remove'])
    vm.deleteRow(platform)
    expect(api.confirm).not.toHaveBeenCalled()
    vm.onSelectionChange([platform, normal])
    expect(vm.selectedRows).toEqual([normal])
    api.confirm.mockResolvedValueOnce(true)
    vm.deleteSelected()
    await nextTick()
    expect(api.remove).toHaveBeenCalledExactlyOnceWith(['t1'])
  })

  it('套餐列表乱序返回只允许最近选择的租户打开', async () => {
    const vm = await mount<{
      current: TenantRow
      packages: { id: string }[]
      openDialog(row: TenantRow): Promise<void>
    }>(Tenant, {})
    const first = pending<{ id: string }[]>()
    api.packages.mockReturnValueOnce(first.promise).mockResolvedValueOnce([{ id: 'p2' }])
    const opening = vm.openDialog({ id: 't1' })
    await vm.openDialog({ id: 't2' })
    first.resolve([{ id: 'p1' }])
    await opening
    expect(vm.current.id).toBe('t2')
    expect(vm.packages).toEqual([{ id: 'p2' }])
  })

  it('原生部门表只在最新请求成功后显示空态，失败保留重试入口', async () => {
    const first = pending<[]>()
    const second = pending<[]>()
    api.tree.mockReturnValueOnce(first.promise).mockReturnValueOnce(second.promise)
    const vm = await mount<{ loadData(): Promise<void>; loading: boolean }>(Dept, {})
    const emptyText = () => document.querySelector('.el-table__empty-text')?.textContent?.trim()
    expect(emptyText()).toBe('')
    const latest = vm.loadData()
    first.resolve([])
    await nextTick()
    expect(vm.loading).toBe(true)
    expect(emptyText()).toBe('')
    second.resolve([])
    await latest
    await nextTick()
    expect(emptyText()).toBe(en.pages.system.dept.emptyList)
    api.tree.mockRejectedValueOnce(new Error('v1'))
    await vm.loadData()
    await nextTick()
    expect(emptyText()).toBe('')
    expect(document.querySelector('.el-alert button')?.textContent).toContain(
      en.common.session.retry
    )
  })

  it('授权树为空时播报结果并禁用保存，不创建无节点的树', async () => {
    const menus = pending<[]>()
    api.menus.mockReturnValueOnce(menus.promise)
    await mount(RolePermissionDialog, { visible: true, roleData: { id: 'v1' } })
    expect(document.querySelector('.perm-tree-body [role="status"]')).toBeNull()
    menus.resolve([])
    await vi.waitFor(() =>
      expect(document.querySelector('.perm-tree-body [role="status"]')?.textContent).toBe(
        en.common.noData
      )
    )
    expect(document.querySelector('.perm-tree-body [role="tree"]')).toBeNull()
    expect(
      document.querySelector<HTMLButtonElement>('.el-dialog__footer .el-button--primary')?.disabled
    ).toBe(true)
  })

  it('部门加载时不播报空态，空树没有可聚焦的伪节点', async () => {
    const props = reactive({
      nodes: [] as { id: number }[],
      users: [],
      loading: true,
      failed: false
    })
    await mount(UserDeptTree, props)
    const panel = document.querySelector('.dept-browser')!
    expect(panel.getAttribute('aria-busy')).toBe('true')
    expect(panel.querySelector('[role="status"]')).toBeNull()
    props.loading = false
    await nextTick()
    expect(panel.querySelector('[role="tree"]')).toBeNull()
    expect(panel.querySelector('[role="status"]')?.textContent).toContain(
      en.pages.system.dept.emptyList
    )
    props.nodes = [{ id: 1 }]
    await nextTick()
    expect(panel.querySelector('[role="tree"]')?.getAttribute('aria-label')).toBe(
      en.pages.system.user.fields.dept
    )
  })
})
