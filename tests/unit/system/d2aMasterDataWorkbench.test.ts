import { afterEach, describe, expect, it, vi } from 'vitest'
import { readFileSync, readdirSync } from 'node:fs'
import { resolve } from 'node:path'
import {
  createApp,
  defineComponent,
  h,
  nextTick,
  ref,
  type App,
  type ComponentPublicInstance
} from 'vue'
import { createMemoryHistory, createRouter, RouterView } from 'vue-router'
import { createI18n } from 'vue-i18n'
import ElementPlus, { ElMessageBox } from 'element-plus'
import { parse } from '@vue/compiler-sfc'
import { hasGlobalDirtyForm } from '@/hooks/core/useFormDirtyGuard'
import { useGrantDirtyGuard } from '@/views/system/role/modules/role-permission-dialog.vue'
import { createPinia } from 'pinia'
import ArtTable from '@/components/core/tables/art-table/index.vue'
import ArtTableHeader from '@/components/core/tables/art-table-header/index.vue'
import Customer from '@/views/system/customer/index.vue'
import en from '@/locales/langs/en.json'

const mocks = vi.hoisted(() => ({
  page: vi.fn(async (params: Record<string, unknown>) => ({
    records: [{ id: '1', name: 'Demo' }],
    totalRow: 100,
    pageNumber: params.pageNum,
    pageSize: params.pageSize
  })),
  getColumns: vi.fn(async () => ({
    configJson: JSON.stringify([
      { key: 'phone', visible: false },
      { key: 'remark', visible: true, width: 220 }
    ])
  })),
  save: vi.fn()
}))
vi.mock('@/hooks/core/useCommon', () => ({ useCommon: () => ({ scrollToTop: vi.fn() }) }))
vi.mock('@/api/datasource', () => ({
  fetchCustomerPage: mocks.page,
  fetchSubmitCustomer: mocks.save,
  fetchRemoveCustomer: vi.fn()
}))
vi.mock('@/api/table-column', () => ({
  fetchGetTableColumn: mocks.getColumns,
  fetchSaveTableColumn: vi.fn(async () => undefined),
  fetchResetTableColumn: vi.fn(async () => undefined)
}))
vi.mock('@/api/system-manage', () => ({ fetchMenuTree: vi.fn() }))
vi.mock('@/api/role', () => ({ fetchRoleMenuIds: vi.fn(), grantRole: vi.fn() }))
vi.mock('@/locales', () => ({ default: { global: { te: () => false } }, $t: (key: string) => key }))
vi.mock('@/components/core/base/art-svg-icon/index.vue', () => ({ default: () => null }))

const root = resolve(process.cwd(), 'src/views/system')
const read = (file: string) => readFileSync(resolve(root, file), 'utf8')
const paged = [
  'param',
  'post',
  'customer',
  'serial-number',
  'tenant-package',
  'tenant-datasource',
  'data-scope',
  'api-scope',
  'top-menu'
]
const pages = [...paged, 'user', 'role', 'tenant', 'dict', 'dept', 'menu', 'region', 'holiday']
const source = (dir: string) =>
  read(dir === 'dict' ? 'dict/components/DictTreeView.vue' : dir + '/index.vue')

describe('D2a 主数据工作台契约', () => {
  it.each([...paged, 'user', 'role', 'tenant'])('%s 的列与数据都连接到本页工作台', (dir) => {
    const src = source(dir)
    const template = parse(src).descriptor.template!.content
    expect(src).toContain('useCrud({')
    expect(src).toContain("persistKey: '" + (dir === 'user' ? 'system-user' : 'sys-' + dir) + "'")
    expect(src).toContain('shortcuts: true')
    expect(src).toContain('columnsFactory')
    expect(src).toContain(dir === 'tenant' ? 'urlSync: { keys:' : 'urlSync: true')
    expect(template).toMatch(/<ArtTableHeader\b[^>]*v-model:columns="columnChecks"/)
    expect(template).toMatch(/<ArtTable\b[^>]*:columns="columns"/)
    expect(template).toContain('@retry="refreshData"')
    expect(template).toMatch(/<ElButton\b(?=[^>]*data-gate-action="create")(?=[^>]*v-perm=)/)
    if (dir !== 'tenant') {
      expect(template).toContain('@pagination:current-change="handleCurrentChange"')
      expect(template).toContain('@pagination:size-change="handleSizeChange"')
    }
  })

  it('逐页锁定权限码与出现次数，包含渲染函数和字典的动态前缀', () => {
    const expected: Record<string, string> = {
      param: 'save remove save remove',
      post: 'save remove save remove',
      customer: 'save save remove',
      'serial-number': 'save remove save generate list remove',
      'tenant-package': 'save remove save remove',
      'tenant-datasource': 'save remove save save remove save',
      'data-scope': 'save save remove',
      'api-scope': 'save grant save remove',
      'top-menu': 'save grant save remove save',
      dict: 'save remove save save remove',
      dept: 'save remove save save remove',
      menu: 'save remove save save remove',
      region: 'save export import import save save remove',
      holiday: 'save save save remove',
      user: 'add remove export import edit remove list grant reset edit edit sys:login-log:list edit remove',
      role: 'save remove remove save remove grant',
      tenant: 'save remove remove save save remove'
    }
    for (const dir of pages) {
      const prefix = 'sys:' + (dir === 'serial-number' ? 'serial' : dir)
      const permissions = [
        ...source(dir).matchAll(
          /(?:v-perm="|v-auth="|hasPerm\(|hasAuth\()(permPrefix \+ )?'([^']+)'/g
        )
      ].map(([, dynamic, code]) => (dynamic ? prefix + code : code))
      const codes = expected[dir]
        .split(' ')
        .map((action) => (action.includes(':') ? action : prefix + ':' + action))
      expect(permissions.sort(), dir).toEqual(codes.sort())
    }
  })

  it('每个编辑、授权、导入弹窗都拦截关闭与取消', () => {
    let dialogs = 0
    for (const dir of pages) {
      const files = readdirSync(resolve(root, dir), { recursive: true, encoding: 'utf8' })
      for (const file of files.filter((name) => name.endsWith('.vue'))) {
        const src = read(dir + '/' + file)
        const html = parse(src).descriptor.template?.content ?? ''
        for (const [dialog] of html.matchAll(/<ElDialog\b[\s\S]*?<\/ElDialog>/g)) {
          dialogs++
          const grant = dialog.includes('beforeGrantClose')
          expect(dialog, file).toContain(
            ':before-close="' + (grant ? 'beforeGrantClose' : 'beforeClose') + '"'
          )
          expect(dialog, file).toContain(':close-on-click-modal="false"')
          expect(src, file).toContain(grant ? 'useGrantDirtyGuard(' : 'useFormDirtyGuard(')
          if (!grant) expect(src, file).toContain('markClean(')
          expect(dialog, file).toMatch(/@click="(?:handleCancel|cancelGrant|editVisible = false)"/)
        }
      }
    }
    expect(dialogs).toBe(24)
  })

  it('字典不下发分页，菜单树、地区懒加载、单号生成和平台租户保护保留', () => {
    const dict = source('dict')
    expect(dict).toContain("persistKey: props.permPrefix.replace(/:/g, '-')")
    expect(dict).toContain("urlSync: { keys: ['dictValue', 'code'] }")
    expect(dict).toContain('props.treeApi(filters)')
    expect(dict).toContain('@header-dragend="onHeaderDragend"')
    for (const dir of ['dict', 'dept', 'menu', 'region', 'tenant']) {
      expect(source(dir)).not.toMatch(/<ElPagination|:pagination="/)
    }
    expect(source('region')).toContain(':load="loadChildren"')
    expect(source('serial-number')).toContain('fetchGenerateSerialNumber(row.code, Number(value))')
    expect(source('serial-number')).toContain('fetchSerialNumberRecords(')
    expect(source('tenant')).toContain('selectable: canSelect')
    expect(source('tenant').match(/row\.tenantCode !== '000000'/g)).toHaveLength(2)
  })
})

let app: App | undefined
afterEach(() => {
  app?.unmount()
  app = undefined
  document.body.replaceChildren()
  vi.restoreAllMocks()
  expect(hasGlobalDirtyForm()).toBe(false)
})

async function flush() {
  await new Promise((resolve) => setTimeout(resolve, 0))
  await nextTick()
}

async function mountCustomer(allowCreate = true, realTable = false) {
  const router = createRouter({
    history: createMemoryHistory(),
    routes: [{ path: '/customer', component: Customer }]
  })
  await router.push('/customer?pageNum=2&pageSize=20&name=Demo')
  const child = ref<ComponentPublicInstance>()
  app = createApp({
    render: () =>
      h(RouterView, null, {
        default: ({ Component }: { Component: typeof Customer }) => h(Component, { ref: child })
      })
  })
  app
    .use(createPinia())
    .use(router)
    .use(createI18n({ legacy: false, locale: 'en', messages: { en } }))
    .use(ElementPlus)
  app.directive('perm', {
    mounted(el, binding) {
      if (!allowCreate && binding.value === 'sys:customer:save') el.remove()
    }
  })
  app.component(
    'ArtTableHeader',
    realTable
      ? ArtTableHeader
      : defineComponent({ setup: (_, ctx) => () => h('header', ctx.slots.left?.()) })
  )
  app.component('ArtTable', realTable ? ArtTable : () => null)
  app.component('ArtSvgIcon', () => null)
  app.mount(document.body.appendChild(document.createElement('div')))
  await flush()
  const vm = (
    child.value!.$ as unknown as {
      setupState: {
        keyword: string
        dialogVisible: boolean
        columns: { prop?: string; width?: number }[]
        form: { name: string }
        showEdit: (row: { id: string; name: string }) => void
        handleCancel: () => Promise<void>
        submit: () => Promise<void>
        formRef: { fields: { prop: string }[] }
        search: () => Promise<void>
        resetSearch: () => Promise<void>
        beforeClose: (done: () => void) => Promise<void>
      }
    }
  ).setupState
  return { vm, router }
}
const key = (key: string) =>
  window.dispatchEvent(new KeyboardEvent('keydown', { key, cancelable: true }))
describe('D2a 真实页面与工作台联动', () => {
  it('URL 初始回填、翻页参数、清除条件、历史恢复和列偏好', async () => {
    const { vm, router } = await mountCustomer()
    expect(mocks.page).toHaveBeenCalledTimes(1)
    expect(mocks.page.mock.calls[0][0]).toMatchObject({ pageNum: 2, pageSize: 20, name: 'Demo' })
    expect(vm.keyword).toBe('Demo')
    expect(mocks.getColumns).toHaveBeenCalledWith('sys-customer')
    expect(vm.columns.some((c) => c.prop === 'phone')).toBe(false)
    expect(vm.columns.find((c) => c.prop === 'remark')?.width).toBe(220)
    vm.keyword = ' Alpha '
    await vm.search()
    await flush()
    expect(router.currentRoute.value.query).toEqual({ name: 'Alpha', pageSize: '20' })
    await vm.resetSearch()
    await flush()
    expect(router.currentRoute.value.query).toEqual({ pageSize: '20' })
    expect(mocks.page).toHaveBeenCalledTimes(3)
    await router.push('/customer?name=Beta')
    await flush()
    expect(vm.keyword).toBe('Beta')
    router.back()
    await flush()
    expect(vm.keyword).toBe('')
  })
  it('快捷键仅触发有权按钮，输入时不抢按键', async () => {
    const { vm } = await mountCustomer(false)
    key('n')
    expect(vm.dialogVisible).toBe(false)
    key('/')
    expect(document.activeElement).toBe(document.querySelector('input[type="search"]'))
    key('r')
    expect(mocks.page).toHaveBeenCalledTimes(1)
    ;(document.activeElement as HTMLElement).blur()
    key('r')
    expect(mocks.page).toHaveBeenCalledTimes(2)
  })
  it('新增、编辑回显为干净基线，取消保留草稿，确认放弃才关闭', async () => {
    const { vm } = await mountCustomer()
    key('n')
    expect(vm.dialogVisible).toBe(true)
    expect(hasGlobalDirtyForm()).toBe(false)
    await vm.handleCancel()
    vm.showEdit({ id: '1', name: 'Demo' })
    expect(hasGlobalDirtyForm()).toBe(false)
    vm.form.name = 'Draft'
    expect(hasGlobalDirtyForm()).toBe(true)
    const confirm = vi
      .spyOn(ElMessageBox, 'confirm')
      .mockRejectedValueOnce('cancel')
      .mockResolvedValueOnce('confirm')
    await vm.handleCancel()
    expect(vm.dialogVisible).toBe(true)
    expect(vm.form.name).toBe('Draft')
    const done = vi.fn()
    await vm.beforeClose(done)
    expect(done).toHaveBeenCalledOnce()
    expect(confirm).toHaveBeenCalledTimes(2)
    expect(hasGlobalDirtyForm()).toBe(false)
  })
  it('真实表格应用用户列设置，英文空提交拦截，失败草稿可重试', async () => {
    const { vm } = await mountCustomer(true, true)
    await flush()
    expect(document.querySelector('.art-table-header')).toBeTruthy()
    const header = document.querySelector('.art-table .el-table__header')?.textContent
    expect(header).toContain(en.pages.system.customer.name)
    expect(header).not.toContain(en.pages.system.customer.phone)
    expect(document.querySelector('.art-table .el-table__body')?.textContent).toContain('Demo')
    key('n')
    await flush()
    await vi.waitFor(() => expect(vm.formRef?.fields.map((field) => field.prop)).toContain('name'))
    expect(mocks.save).not.toHaveBeenCalled()
    await vm.submit()
    await flush()
    expect(mocks.save).not.toHaveBeenCalled()
    await vi.waitFor(() => {
      expect(document.querySelector('.el-form-item__error')?.textContent).toBe(
        en.pages.system.customer.namePlaceholder
      )
    })
    vm.form.name = 'Changes'
    mocks.save.mockRejectedValueOnce(new Error('offline')).mockResolvedValueOnce(undefined)
    await vm.submit()
    await flush()
    expect(vm.dialogVisible).toBe(true)
    expect(hasGlobalDirtyForm()).toBe(true)
    await vm.submit()
    await flush()
    expect(mocks.save).toHaveBeenCalledTimes(2)
    expect(vm.dialogVisible).toBe(false)
    expect(hasGlobalDirtyForm()).toBe(false)
  })

  it('授权会话切换期间的旧放弃确认不会关闭新草稿', async () => {
    const visible = ref(true)
    const generation = ref(1)
    const changes = ref({ added: 0, removed: 0 })
    let cancel!: () => Promise<void>
    app = createApp({
      setup() {
        cancel = useGrantDirtyGuard(visible, changes, generation).cancelGrant
        return () => null
      }
    })
    app.mount(document.createElement('div'))
    changes.value = { added: 1, removed: 1 }
    expect(hasGlobalDirtyForm()).toBe(true)
    let resolveConfirm!: (value: 'confirm') => void
    vi.spyOn(ElMessageBox, 'confirm').mockImplementationOnce(
      () =>
        new Promise((resolve) => {
          resolveConfirm = resolve
        })
    )
    const pending = cancel()
    generation.value++
    changes.value = { added: 2, removed: 0 }
    resolveConfirm('confirm')
    await pending
    expect(visible.value).toBe(true)
    expect(hasGlobalDirtyForm()).toBe(true)
    changes.value = { added: 0, removed: 0 }
    await cancel()
    expect(visible.value).toBe(false)
  })
})
