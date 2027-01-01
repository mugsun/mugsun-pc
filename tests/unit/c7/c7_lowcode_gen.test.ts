import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import {
  createApp,
  defineComponent,
  h,
  KeepAlive,
  nextTick,
  ref,
  type Component,
  type UnwrapNestedRefs
} from 'vue'
import { createMemoryHistory, createRouter, RouterView } from 'vue-router'
import { createI18n } from 'vue-i18n'
import { createPinia } from 'pinia'
import ElementPlus, { ElMessageBox } from 'element-plus'
import Gen from '@/views/system/gen/index.vue'
import Modeling from '@/views/system/gen-modeling/index.vue'
import Designer from '@/views/system/form-designer/index.vue'
import Online from '@/views/system/online-form/index.vue'
import { hasGlobalDirtyForm } from '@/hooks/core/useFormDirtyGuard'
import type { useGenPreview } from '@/views/system/gen/useGenPreview'
import type { useGenConfig } from '@/views/system/gen/useGenConfig'
import type { useGenSources } from '@/views/system/gen/useGenSources'
import type { useModelingPlan } from '@/views/system/gen-modeling/useModelingPlan'

const api = vi.hoisted(() => ({
  fetchGenDatasource: vi.fn(),
  fetchGenDatasourceOptions: vi.fn(),
  fetchEnabledGenScheme: vi.fn(),
  fetchGenTables: vi.fn(),
  fetchGenList: vi.fn(),
  fetchGenMeta: vi.fn(),
  fetchSaveGenMeta: vi.fn(),
  fetchGenPreviewMeta: vi.fn(),
  fetchDdlPreview: vi.fn(),
  fetchDdlSync: vi.fn(),
  copyText: vi.fn(),
  fetchFormPage: vi.fn(),
  fetchFormDetail: vi.fn(),
  fetchFormData: vi.fn(),
  fetchRemoveForm: vi.fn(),
  fetchOnlineForms: vi.fn(),
  fetchOnlineMeta: vi.fn(),
  fetchOnlineData: vi.fn(),
  fetchOnlineDetail: vi.fn(),
  fetchOnlineSave: vi.fn()
}))

vi.mock('@/api/system-manage', () => api)
vi.mock('@/api/form', () => api)
vi.mock('@/store/modules/user', () => ({
  useUserStore: () => ({ verifiedOwner: { tenantId: null, userId: '1' } })
}))
vi.mock('@/utils/clipboard', () => ({ copyText: api.copyText }))
vi.mock('@/utils/permission', () => ({ hasPerm: () => true }))
vi.mock('@/locales', () => ({ default: { global: { te: () => false } }, $t: (key: string) => key }))
vi.mock('@/store/modules/dict', () => ({
  useDictStore: () => ({ ensure: vi.fn(), getItems: () => [] })
}))
vi.mock('@/plugins/form-create', () => ({ useFcDesigner: vi.fn() }))
vi.mock('@form-create/element-ui', () => ({ default: { parseJson: JSON.parse } }))
vi.mock('@/components/core/forms/art-button-more/index.vue', () => ({ default: () => null }))
vi.mock('@/components/core/others/art-empty-state/index.vue', () => ({
  default: defineComponent({
    props: { error: Boolean },
    setup:
      (props, { slots }) =>
      () =>
        h(
          'span',
          props.error ? { 'data-c7-error': '' } : { 'data-c7-empty': '' },
          slots.actions?.()
        )
  })
}))

const confirmed = 'confirm' as Awaited<ReturnType<typeof ElMessageBox.confirm>>
const a = { id: 'r1', tableName: 't1' }
const b = { id: 'r2', tableName: 't2' }
const target = { id: 'r1', formKey: 'k1', name: 'v1' }
const draftKey = 'mugsun:form-designer:draft:v2:[null,"1","r1","k1"]'
let schema = '[]'
let dispose: (() => void) | undefined

function deferred<T>() {
  let resolve!: (value: T) => void
  let reject!: (reason: Error) => void
  const promise = new Promise<T>((yes, no) => {
    resolve = yes
    reject = no
  })
  return { promise, resolve, reject }
}

async function mountPage<T>(component: Component) {
  const router = createRouter({
    history: createMemoryHistory(),
    routes: [
      { path: '/', component },
      { path: '/v2', component: defineComponent(() => () => null) }
    ]
  })
  await router.push('/')
  await router.isReady()
  const shown = ref(true)
  const app = createApp({
    render: () =>
      h(RouterView, null, {
        default: ({ Component: view }: { Component: Component }) =>
          h(KeepAlive, null, { default: () => (shown.value ? h(view) : null) })
      })
  })
  app.use(createPinia()).use(router).use(ElementPlus)
  app.use(createI18n({ legacy: false, locale: 'en', missingWarn: false, fallbackWarn: false }))
  app.directive('perm', {})
  app.component('ArtSvgIcon', () => null)
  app.component('FormCreate', () => null)
  app.component(
    'FcDesigner',
    defineComponent({
      setup(_, { expose }) {
        expose({
          getJson: () => schema,
          getOption: () => ({}),
          setRule: vi.fn(),
          setOption: vi.fn()
        })
        return () => h('div')
      }
    })
  )
  const root = document.body.appendChild(document.createElement('div'))
  app.mount(root)
  dispose = () => {
    app.unmount()
    root.remove()
    dispose = undefined
  }
  await nextTick()
  const instance = router.currentRoute.value.matched[0].instances.default
  const page = (instance as unknown as { $: { setupState: T } }).$.setupState
  return { page, router, root, shown }
}

beforeEach(() => {
  schema = '[]'
  vi.resetAllMocks()
  api.fetchGenList.mockResolvedValue([])
  api.fetchGenTables.mockResolvedValue([])
  api.fetchFormPage.mockResolvedValue({ records: [], totalRow: 0 })
  api.fetchFormDetail.mockResolvedValue({ ...target, formSchema: '[]', formOption: '{}' })
  api.fetchOnlineForms.mockResolvedValue([])
  api.fetchOnlineMeta.mockResolvedValue({ columns: [{ columnName: 'v1', isList: 1, isEdit: 1 }] })
  api.fetchOnlineData.mockResolvedValue({ records: [{ id: 'r1' }], totalRow: 1 })
})

afterEach(() => {
  dispose?.()
  vi.restoreAllMocks()
  localStorage.removeItem(draftKey)
  expect(hasGlobalDirtyForm()).toBe(false)
})

type GenPage = UnwrapNestedRefs<
  ReturnType<typeof useGenPreview> &
    ReturnType<typeof useGenConfig> &
    ReturnType<typeof useGenSources>
> & {
  onSourceChange: () => Promise<void>
  loadList: () => Promise<void>
  listLoading: boolean
  loadError: boolean
  genList: { id: string }[]
}

type ModelPage = UnwrapNestedRefs<ReturnType<typeof useModelingPlan>> & {
  activeTab: string
  preview: (row: typeof a) => Promise<void>
  doSync: (row: typeof a, force: boolean) => Promise<void>
  openColumns: (row: typeof a) => Promise<void>
  loading: boolean
}

describe('generator sessions', () => {
  it('shows only a retry on failure and only a genuine empty state after retry succeeds', async () => {
    const retry = deferred<unknown[]>()
    api.fetchGenList.mockRejectedValueOnce(new Error('v1')).mockReturnValueOnce(retry.promise)
    const { page, root } = await mountPage<GenPage>(Gen)
    const find = (selector: string) => root.querySelector('.el-table ' + selector)
    await vi.waitFor(() => expect(find('[data-c7-error] button')).toBeTruthy())
    expect(page.loadError).toBe(true)
    expect(find('[data-c7-empty]')).toBeNull()
    find('[data-c7-error] button')!.dispatchEvent(new MouseEvent('click'))
    await nextTick()
    expect(api.fetchGenList).toHaveBeenCalledTimes(2)
    expect(page.listLoading).toBe(true)
    expect(find('[data-c7-error]')).toBeNull()
    expect(find('[data-c7-empty]')).toBeNull()
    retry.resolve([])
    await vi.waitFor(() => expect(find('[data-c7-empty]')).toBeTruthy())
    expect(page.loadError).toBe(false)

    const stale = deferred<unknown[]>()
    api.fetchGenList.mockReturnValueOnce(stale.promise).mockResolvedValueOnce([])
    const older = page.loadList()
    await page.loadList()
    stale.reject(new Error('v2'))
    await older
    expect(page.genList).toEqual([])
    expect(page.loadError).toBe(false)
  })

  it('keeps later column edits dirty against the submitted generator snapshot', async () => {
    const save = deferred<void>()
    api.fetchGenMeta.mockResolvedValueOnce({
      table: { ...a, className: 'V1', entityName: 'V2' },
      columns: [{ columnComment: 'v0', isList: 1, isEdit: 1, isQuery: 0 }]
    })
    api.fetchSaveGenMeta.mockReturnValueOnce(save.promise)
    const { page } = await mountPage<GenPage>(Gen)
    await page.openConfig(a)
    page.configColumns[0].columnComment = 'v1'
    const pending = page.saveConfig()
    expect(api.fetchSaveGenMeta).toHaveBeenCalledOnce()
    page.configColumns[0].columnComment = 'v2'
    save.resolve()
    await pending
    expect(api.fetchSaveGenMeta.mock.calls[0][0].columns[0].columnComment).toBe('v1')
    expect(page.configVisible).toBe(true)
    expect(page.configSaving).toBe(false)
    expect(page.configColumns[0].columnComment).toBe('v2')
    expect(hasGlobalDirtyForm()).toBe(true)
    page.configColumns[0].columnComment = 'v1'
    expect(hasGlobalDirtyForm()).toBe(false)
    page.configColumns[0].columnComment = 'v2'
    await page.saveConfig()
    expect(api.fetchSaveGenMeta.mock.calls[1][0].columns[0].columnComment).toBe('v2')
    expect(page.configVisible).toBe(false)
    expect(hasGlobalDirtyForm()).toBe(false)
  })

  it('hides the empty slot until the newest list settles, independently of source metadata', async () => {
    const list = deferred<unknown[]>()
    const refresh = deferred<unknown[]>()
    const info = deferred<object>()
    api.fetchGenDatasource.mockReturnValueOnce(info.promise)
    api.fetchGenList.mockReturnValueOnce(list.promise).mockReturnValueOnce(refresh.promise)
    const { page, root } = await mountPage<GenPage>(Gen)
    const empty = () => root.querySelector('.el-table [data-c7-empty]')
    expect(root.querySelector('.el-table')).toBeTruthy()
    expect(empty()).toBeNull()
    const pending = page.loadList()
    list.resolve([a])
    await nextTick()
    expect(page.listLoading).toBe(true)
    expect(page.genList).toEqual([])
    refresh.resolve([])
    await pending
    await nextTick()
    expect(empty()).toBeTruthy()
    info.resolve({})
  })

  it('discards late source success and failure without restoring an old selection', async () => {
    const primary = deferred<unknown[]>()
    const old = deferred<unknown[]>()
    api.fetchGenTables
      .mockReturnValueOnce(primary.promise)
      .mockReturnValueOnce(old.promise)
      .mockResolvedValueOnce([{ tableName: 't2' }])
    const { page } = await mountPage<GenPage>(Gen)
    page.sourceId = 's1'
    const pending = page.onSourceChange()
    page.importForm.tableName = 't1'
    page.sourceId = 's2'
    await page.onSourceChange()
    expect(page.importForm.tableName).toBe('')
    primary.resolve([{ tableName: 't1' }])
    old.reject(new Error('e1'))
    await pending
    expect(page.tables).toEqual([{ tableName: 't2' }])
  })

  it('never overwrites edited import fields when the enabled scheme arrives late', async () => {
    const scheme = deferred<object>()
    api.fetchEnabledGenScheme.mockReturnValueOnce(scheme.promise)
    const { page } = await mountPage<GenPage>(Gen)
    page.importForm.author = 'v1'
    page.importForm.moduleName = 's1'
    scheme.resolve({ author: 'v2', moduleName: 's2', tablePrefix: 'p1' })
    await vi.waitFor(() => expect(page.importForm.tablePrefix).toBe('p1'))
    expect(page.importForm.author).toBe('v1')
    expect(page.importForm.moduleName).toBe('s1')
  })

  it('does not reuse tables after a failed A-B-A switch and allows a retry', async () => {
    const first = deferred<unknown[]>()
    const second = deferred<unknown[]>()
    api.fetchGenTables
      .mockReturnValueOnce(first.promise)
      .mockReturnValueOnce(second.promise)
      .mockRejectedValueOnce(new Error('e1'))
      .mockResolvedValueOnce([{ tableName: 't2' }])
    const { page } = await mountPage<GenPage>(Gen)
    page.sourceId = 's1'
    const other = page.onSourceChange()
    page.sourceId = 'primary'
    await page.onSourceChange()
    first.resolve([{ tableName: 't1' }])
    second.reject(new Error('e2'))
    await other
    expect(page.tables).toEqual([])
    await page.onSourceChange()
    expect(page.tables).toEqual([{ tableName: 't2' }])
  })

  it('rejects an old preview across a config switch and a second preview of the same row', async () => {
    const old = deferred<object>()
    api.fetchGenPreviewMeta.mockReturnValueOnce(old.promise).mockResolvedValueOnce({ api: 'v2' })
    api.fetchGenMeta.mockResolvedValue({ table: b, columns: [] })
    const { page } = await mountPage<GenPage>(Gen)
    const pending = page.openPreview(a)
    await page.openConfig(b)
    expect(page.configVisible).toBe(true)
    await page.openPreview(a)
    old.resolve({ entity: 'v1' })
    await pending
    expect(page.configVisible).toBe(false)
    expect(page.preview?.activeTab).toBe('api')
    expect(page.lines).toEqual(['v2'])
  })

  it('invalidates clipboard completion and a pending preview on unmount', async () => {
    const copied = deferred<boolean>()
    const late = deferred<object>()
    api.fetchGenPreviewMeta.mockResolvedValueOnce({ api: 'v1' }).mockReturnValueOnce(late.promise)
    api.copyText.mockReturnValueOnce(copied.promise)
    const { page } = await mountPage<GenPage>(Gen)
    await page.openPreview(a)
    const copy = page.copyActiveCode()
    const preview = page.openPreview(b)
    dispose?.()
    copied.resolve(true)
    late.resolve({ api: 'v2' })
    await Promise.all([copy, preview])
    expect(page.copied).toBe(false)
    expect(page.preview).toBeNull()
  })
})

describe('modeling requests', () => {
  it('matches the native empty slot to list, preview and column loading', async () => {
    const list = deferred<unknown[]>()
    const sql = deferred<string[]>()
    const columns = deferred<object>()
    api.fetchGenList.mockReturnValueOnce(list.promise)
    api.fetchDdlPreview.mockReturnValueOnce(sql.promise)
    api.fetchGenMeta.mockReturnValueOnce(columns.promise)
    const { page, root } = await mountPage<ModelPage>(Modeling)
    page.activeTab = 'manage'
    const empty = () => root.querySelector('.el-table [data-c7-empty]')
    await nextTick()
    expect(empty()).toBeNull()
    list.resolve([])
    await vi.waitFor(() => expect(empty()).toBeTruthy())
    const pending = page.preview(a)
    await nextTick()
    expect(empty()).toBeNull()
    sql.reject(new Error('e1'))
    await pending
    await nextTick()
    expect(empty()).toBeTruthy()
    const opening = page.openColumns(b)
    await nextTick()
    expect(empty()).toBeNull()
    columns.reject(new Error('e2'))
    await opening
    await nextTick()
    expect(empty()).toBeTruthy()
  })

  it.each(['resolve', 'reject'])('keeps the latest DDL plan on stale %s', async (result) => {
    const old = deferred<string[]>()
    api.fetchDdlPreview.mockReturnValueOnce(old.promise).mockResolvedValueOnce(['v2'])
    const { page } = await mountPage<ModelPage>(Modeling)
    const pending = page.preview(a)
    await page.preview(a)
    await page.preview(b)
    expect(api.fetchDdlPreview).toHaveBeenCalledTimes(2)
    if (result === 'resolve') old.resolve(['v1'])
    else old.reject(new Error('e1'))
    await pending
    expect(page.ddlText).toBe('v2')
    expect(page.planTitle).toBe('t2')
    expect(page.stages.preview.status).toBe('done')
    expect(page.stages.preview.retry).toBeUndefined()
  })

  it('keeps the newest retry after A-B-A preview failures and resets it on success', async () => {
    const first = deferred<string[]>()
    const second = deferred<string[]>()
    api.fetchDdlPreview
      .mockReturnValueOnce(first.promise)
      .mockReturnValueOnce(second.promise)
      .mockRejectedValueOnce(new Error('e1'))
      .mockResolvedValueOnce(['v2'])
    const { page } = await mountPage<ModelPage>(Modeling)
    const previous = page.preview(a)
    const middle = page.preview(b)
    await page.doSync(a, true)
    first.resolve(['v1'])
    second.reject(new Error('e2'))
    await Promise.all([previous, middle])
    expect(page.ddlVisible).toBe(false)
    expect(page.stages.preview.error).toBe('e1')
    expect(page.loading).toBe(false)
    await page.retryStage('preview')
    expect(api.fetchDdlPreview).toHaveBeenLastCalledWith('r1', true)
    expect(page.stages.preview).toEqual({ status: 'done', error: '' })
    expect(page.ddlText).toBe('v2')
  })

  it('does not let an obsolete confirmation release a newer apply lock', async () => {
    const first = deferred<typeof confirmed>()
    const second = deferred<typeof confirmed>()
    vi.spyOn(ElMessageBox, 'confirm')
      .mockReturnValueOnce(first.promise)
      .mockReturnValueOnce(second.promise)
    api.fetchDdlPreview.mockResolvedValue(['v1'])
    const { page } = await mountPage<ModelPage>(Modeling)
    await page.doSync(a, false)
    const previous = page.applyDdlPlan()
    page.ddlVisible = false
    await page.doSync(b, false)
    const current = page.applyDdlPlan()
    first.resolve(confirmed)
    await previous
    expect(page.applying).toBe(true)
    expect(api.fetchDdlSync).not.toHaveBeenCalled()
    second.resolve(confirmed)
    await current
    expect(api.fetchDdlSync).toHaveBeenCalledExactlyOnceWith('r2', false, true)
    expect(page.applying).toBe(false)
  })

  it('ignores pending DDL across deactivation and a fresh request for the same row', async () => {
    const old = deferred<string[]>()
    api.fetchDdlPreview.mockReturnValueOnce(old.promise).mockResolvedValueOnce(['v2'])
    const { page, shown } = await mountPage<ModelPage>(Modeling)
    const stale = page.preview(a)
    shown.value = false
    await nextTick()
    expect(page.stages.preview.status).toBe('idle')
    shown.value = true
    await nextTick()
    await page.preview(a)
    old.resolve(['v1'])
    await stale
    expect(page.ddlText).toBe('v2')
    expect(page.stages.preview.status).toBe('done')
    expect(page.loading).toBe(false)
  })

  it('does not resurrect a plan or leave a retry after unmount', async () => {
    const sql = deferred<string[]>()
    api.fetchDdlPreview.mockReturnValueOnce(sql.promise)
    const { page } = await mountPage<ModelPage>(Modeling)
    const pending = page.preview(a)
    dispose?.()
    sql.reject(new Error('e1'))
    await pending
    expect(page.ddlVisible).toBe(false)
    expect(page.stages.preview.status).toBe('idle')
  })
})

type DesignerPage = {
  showCreate: () => void
  createVisible: boolean
  createForm: { name: string }
  openRecords: (row: typeof target) => Promise<void>
  openFill: (row: typeof target) => Promise<void>
  fill: { data: { value: { change: () => void } } }
  fillVisible: boolean
  openDesigner: (row: typeof target) => Promise<void>
  designerVisible: boolean
  designReady: boolean
  design: { error: { value: unknown } }
  cancelDesigner: () => Promise<boolean>
  remove: (row: typeof target) => void
}
type OnlinePage = {
  tableId: string
  tableReady: boolean
  dialogVisible: boolean
  form: Record<string, unknown>
  rows: { id: string }[]
  openEdit: (row: { id: string }) => Promise<void>
  openAdd: () => Promise<void>
  cancelDialog: () => Promise<boolean>
}

describe('unsaved changes and teardown', () => {
  it('rebuilds a clean fill baseline after a confirmed route leave and KeepAlive return', async () => {
    const confirm = vi
      .spyOn(ElMessageBox, 'confirm')
      .mockResolvedValueOnce(confirmed)
      .mockRejectedValueOnce(new Error('v1'))
    const { page, router } = await mountPage<DesignerPage>(Designer)
    const instance = router.currentRoute.value.matched[0].instances.default
    await page.openFill(target)
    page.fill.data.value.change()
    expect(hasGlobalDirtyForm()).toBe(true)
    await router.push('/v2')
    await nextTick()
    expect(router.currentRoute.value.path).toBe('/v2')
    expect(page.fillVisible).toBe(false)
    expect(hasGlobalDirtyForm()).toBe(false)
    await router.push('/')
    await nextTick()
    expect(router.currentRoute.value.matched[0].instances.default).toBe(instance)
    await page.openFill(target)
    expect(hasGlobalDirtyForm()).toBe(false)
    page.fill.data.value.change()
    expect(hasGlobalDirtyForm()).toBe(true)
    await router.push('/v2')
    expect(confirm).toHaveBeenCalledTimes(2)
    expect(router.currentRoute.value.path).toBe('/')
    expect(page.fillVisible).toBe(true)
    expect(hasGlobalDirtyForm()).toBe(true)
  })

  it('guards a dirty new form and bypasses confirmation after undo', async () => {
    const confirm = vi.spyOn(ElMessageBox, 'confirm').mockRejectedValue(new Error('e1'))
    const { page } = await mountPage<DesignerPage>(Designer)
    page.showCreate()
    page.createForm.name = 'v1'
    page.createVisible = false
    await nextTick()
    expect(confirm).toHaveBeenCalledOnce()
    expect(page.createVisible).toBe(true)
    page.createForm.name = ''
    page.createVisible = false
    await vi.waitFor(() => expect(page.createVisible).toBe(false))
    expect(confirm).toHaveBeenCalledOnce()
  })

  it('ignores a change event from an old fill session with the same key', async () => {
    const { page } = await mountPage<DesignerPage>(Designer)
    await page.openFill(target)
    const stale = page.fill.data.value.change
    page.fillVisible = false
    await page.openFill(target)
    stale()
    expect(hasGlobalDirtyForm()).toBe(false)
    page.fill.data.value.change()
    expect(hasGlobalDirtyForm()).toBe(true)
    page.fillVisible = false
    expect(hasGlobalDirtyForm()).toBe(false)
  })

  it('renders record empty text only after the request settles', async () => {
    const records = deferred<object>()
    api.fetchFormData.mockReturnValueOnce(records.promise)
    const { page } = await mountPage<DesignerPage>(Designer)
    const pending = page.openRecords(target)
    const text = () => document.querySelector('.el-dialog .el-table__empty-text')?.textContent
    await vi.waitFor(() => expect(text()).toBeDefined())
    expect(text()).not.toContain('pages.system.formDesigner.emptyRecords')
    records.resolve({ records: [], totalRow: 0 })
    await pending
    await nextTick()
    expect(text()).toContain('pages.system.formDesigner.emptyRecords')
  })

  it('checks the current designer snapshot on route leave before the draft timer runs', async () => {
    const confirm = vi.spyOn(ElMessageBox, 'confirm').mockRejectedValue(new Error('e1'))
    const { page, router } = await mountPage<DesignerPage>(Designer)
    await page.openDesigner(target)
    expect(page.design.error.value).toBeNull()
    expect(page.designReady).toBe(true)
    schema = '[{"field":"v1","type":"input"}]'
    await router.push('/v2')
    expect(router.currentRoute.value.path).toBe('/')
    expect(confirm).toHaveBeenCalledOnce()
    expect(localStorage.getItem(draftKey)).toContain('v1')
    expect(page.designerVisible).toBe(true)
    schema = '[]'
    await page.cancelDesigner()
    expect(page.designerVisible).toBe(false)
    expect(confirm).toHaveBeenCalledOnce()
  })

  it('does not close a new designer opened while a clean dismissal resumes', async () => {
    const { page } = await mountPage<DesignerPage>(Designer)
    await page.openDesigner(target)
    const closing = page.cancelDesigner()
    await nextTick()
    await page.openDesigner(target)
    await closing
    expect(page.designerVisible).toBe(true)
    expect(page.designReady).toBe(true)
  })

  it('retains the guard after a cancelled route leave and releases it on deactivation', async () => {
    const confirm = vi.spyOn(ElMessageBox, 'confirm').mockRejectedValue(new Error('e1'))
    const { page, router, shown } = await mountPage<DesignerPage>(Designer)
    await page.openDesigner(target)
    schema = '[{"field":"v1","type":"input"}]'
    await router.push('/v2')
    await router.push('/v2')
    expect(confirm).toHaveBeenCalledTimes(2)
    expect(hasGlobalDirtyForm()).toBe(true)
    shown.value = false
    await nextTick()
    expect(page.designerVisible).toBe(false)
    expect(hasGlobalDirtyForm()).toBe(false)
    const key = new KeyboardEvent('keydown', { key: 's', ctrlKey: true, cancelable: true })
    expect(window.dispatchEvent(key)).toBe(true)
    expect(window.dispatchEvent(new Event('beforeunload', { cancelable: true }))).toBe(true)
    shown.value = true
    await nextTick()
    schema = '[]'
    const next = { id: 'r2', formKey: 'k2', name: 'v2' }
    api.fetchFormDetail.mockResolvedValueOnce({ ...next, formSchema: '[]', formOption: '{}' })
    await page.openDesigner(next)
    expect(page.designReady).toBe(true)
    await page.cancelDesigner()
    expect(confirm).toHaveBeenCalledTimes(2)
  })

  it('clears a failed draft check when the editor returns to its clean baseline', async () => {
    const confirm = vi.spyOn(ElMessageBox, 'confirm').mockRejectedValue(new Error('e1'))
    const { page } = await mountPage<DesignerPage>(Designer)
    await page.openDesigner(target)
    schema = '['
    await page.cancelDesigner()
    expect(page.designerVisible).toBe(true)
    expect(hasGlobalDirtyForm()).toBe(true)
    schema = '[]'
    await page.cancelDesigner()
    expect(confirm).toHaveBeenCalledOnce()
    expect(page.designerVisible).toBe(false)
    expect(hasGlobalDirtyForm()).toBe(false)
  })

  it('blocks refresh on an immediate edit and removes its listener on unmount', async () => {
    const { page } = await mountPage<DesignerPage>(Designer)
    await page.openDesigner(target)
    schema = '[{"field":"v1","type":"input"}]'
    const unload = () => window.dispatchEvent(new Event('beforeunload', { cancelable: true }))
    expect(unload()).toBe(false)
    dispose?.()
    expect(unload()).toBe(true)
  })

  it('does not start a form deletion from a late confirmation after disposal', async () => {
    const late = deferred<typeof confirmed>()
    vi.spyOn(ElMessageBox, 'confirm').mockReturnValueOnce(late.promise)
    const { page } = await mountPage<DesignerPage>(Designer)
    page.remove(target)
    dispose?.()
    late.resolve(confirmed)
    await nextTick()
    expect(api.fetchRemoveForm).not.toHaveBeenCalled()
  })

  it('keeps online table empty content out of the loading skeleton', async () => {
    const data = deferred<object>()
    api.fetchOnlineData.mockReturnValueOnce(data.promise)
    const { page, root } = await mountPage<OnlinePage>(Online)
    page.tableId = 't1'
    await nextTick()
    expect(root.querySelector('.el-skeleton')).toBeTruthy()
    expect(root.querySelector('.el-table [data-c7-empty]')).toBeNull()
    data.resolve({ records: [], totalRow: 0 })
    await vi.waitFor(() => expect(root.querySelector('.el-table [data-c7-empty]')).toBeTruthy())
  })

  it('marks fetched values clean and protects changed rows on route leave', async () => {
    const confirm = vi.spyOn(ElMessageBox, 'confirm').mockRejectedValue(new Error('e1'))
    api.fetchOnlineDetail.mockResolvedValue({ id: 'r1', v1: 's1' })
    const { page, router } = await mountPage<OnlinePage>(Online)
    page.tableId = 't1'
    await vi.waitFor(() => expect(page.tableReady).toBe(true))
    await page.openEdit(page.rows[0])
    expect(hasGlobalDirtyForm()).toBe(false)
    page.form.v1 = 's2'
    await router.push('/v2')
    expect(confirm).toHaveBeenCalledOnce()
    expect(page.dialogVisible).toBe(true)
    expect(page.form.v1).toBe('s2')
    page.form.v1 = 's1'
    await page.cancelDialog()
    expect(page.dialogVisible).toBe(false)
    expect(confirm).toHaveBeenCalledOnce()
  })

  it('does not close the next editor when the previous clean close finishes', async () => {
    const { page } = await mountPage<OnlinePage>(Online)
    page.tableId = 't1'
    await vi.waitFor(() => expect(page.tableReady).toBe(true))
    await page.openAdd()
    const closing = page.cancelDialog()
    await nextTick()
    await page.openAdd()
    await closing
    expect(page.dialogVisible).toBe(true)
  })

  it('ignores a late discard decision after changing online tables', async () => {
    const late = deferred<typeof confirmed>()
    vi.spyOn(ElMessageBox, 'confirm').mockReturnValueOnce(late.promise)
    const { page } = await mountPage<OnlinePage>(Online)
    page.tableId = 't1'
    await vi.waitFor(() => expect(page.tableReady).toBe(true))
    await page.openAdd()
    page.form.v1 = 's1'
    const closing = page.cancelDialog()
    page.tableId = 't2'
    await vi.waitFor(() => expect(page.tableReady).toBe(true))
    await page.openAdd()
    page.form.v1 = 's2'
    late.resolve(confirmed)
    await closing
    expect(page.dialogVisible).toBe(true)
    expect(page.form.v1).toBe('s2')
    expect(hasGlobalDirtyForm()).toBe(true)
  })
})
