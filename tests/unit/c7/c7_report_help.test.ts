import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import {
  KeepAlive,
  createApp,
  defineComponent,
  h,
  nextTick,
  ref,
  type App,
  type Component
} from 'vue'
import { createI18n } from 'vue-i18n'
import ElementPlus, { ElMessageBox } from 'element-plus'
import { hasGlobalDirtyForm } from '@/hooks/core/useFormDirtyGuard'
import { useHelpDialogs } from '@/views/system/help-doc/useHelpDialogs'
import { useFeedbackAttachment } from '@/views/system/feedback/useFeedbackAttachment'
import Report from '@/views/system/report/index.vue'
import ReportChart from '@/views/system/report/ReportChart.vue'
import {
  buildOption,
  parseCharts,
  validPoint,
  type PreviewChart
} from '@/views/system/report/reportChart'
import { useReportPreview } from '@/views/system/report/useReportPreview'
import { buildDocOutline } from '@/views/system/help-doc/docOutlineHelper'
import {
  findCatalog,
  useHelpCatalog,
  type DocumentRow
} from '@/views/system/help-doc/useHelpCatalog'
import { useHelpBindings } from '@/views/system/help-doc/useHelpBindings'

const api = vi.hoisted(() => ({
  catalog: vi.fn(),
  saveReport: vi.fn(),
  removeReports: vi.fn(),
  removeCatalog: vi.fn(),
  removeDoc: vi.fn(),
  attachment: vi.fn(),
  list: vi.fn(),
  datasets: vi.fn(),
  preview: vi.fn(),
  bindings: vi.fn(),
  init: vi.fn(),
  dispose: vi.fn(),
  resize: vi.fn(),
  setOption: vi.fn()
}))

vi.mock('@/api/system-manage', () => ({
  fetchReportList: api.list,
  fetchSaveReport: api.saveReport,
  fetchRemoveReports: api.removeReports,
  fetchReportDatasets: api.datasets,
  fetchReportPreviewDataset: api.preview
}))
vi.mock('@/api/feedback', () => ({ fetchFeedbackAttachment: api.attachment }))
vi.mock('@/locales', () => ({ default: { global: { te: () => false } } }))
vi.mock('vue-router', async (original) => ({
  ...(await original<typeof import('vue-router')>()),
  onBeforeRouteLeave: vi.fn()
}))
vi.mock('@/api/help-doc', () => ({
  fetchHelpCatalogTree: api.catalog,
  fetchRemoveHelpCatalog: api.removeCatalog,
  fetchRemoveHelpDoc: api.removeDoc,
  fetchHelpBindingList: api.bindings
}))
vi.mock('@/utils/permission', () => ({ hasPerm: () => false }))
vi.mock('@/utils/http', () => ({ default: { get: vi.fn() } }))
vi.mock('@/plugins/echarts', () => ({ echarts: { init: api.init } }))
vi.mock('@/store/modules/setting', () => ({ useSettingStore: () => ({ isDark: false }) }))
vi.mock('@/components/core/others/art-empty-state/index.vue', () => ({
  default: defineComponent({
    props: { error: Boolean },
    setup: (props) => () => h('span', { 'data-empty': props.error ? 'error' : 'empty' })
  })
}))

let app: App | undefined
function mount(component: Component) {
  const host = document.createElement('div')
  document.body.append(host)
  app = createApp(component)
  app.use(createI18n({ legacy: false, locale: 'en', missingWarn: false, fallbackWarn: false }))
  app.use(ElementPlus)
  app.component('ArtSvgIcon', () => h('i'))
  app.directive('perm', () => {})
  app.mount(host)
  return host
}

function unmount() {
  app?.unmount()
  app = undefined
}

function setup<T>(factory: () => T) {
  let result!: T
  mount(
    defineComponent({
      setup() {
        result = factory()
        return () => h('div')
      }
    })
  )
  return result
}

async function flush() {
  await new Promise((resolve) => setTimeout(resolve, 0))
  await nextTick()
}

beforeEach(() => {
  vi.resetAllMocks()
  api.init.mockReturnValue({ dispose: api.dispose, resize: api.resize, setOption: api.setOption })
})

afterEach(() => {
  unmount()
  document.body.replaceChildren()
  vi.unstubAllGlobals()
  vi.restoreAllMocks()
  expect(hasGlobalDirtyForm()).toBe(false)
})

const row = { reportName: 'r1', reportKey: 's1' }
const point = { name: 'v1', value: 0 }

describe('报表配置与图表数据', () => {
  it('只有未配置多图的旧报表可回退，坏配置不能静默覆盖', () => {
    expect(parseCharts(row)).toEqual([{ title: 'r1', dataset: 's1', chartType: 'bar' }])
    for (const charts of [
      '{',
      '{}',
      '[null]',
      '[]',
      '[{"title":"v1","dataset":" ","chartType":"bar"}]'
    ]) {
      expect(parseCharts({ ...row, charts })).toBeNull()
    }
  })

  it('区分零值、空值与非有限数', () => {
    expect(validPoint(point)).toBe(true)
    expect(validPoint({ ...point, value: '0' })).toBe(true)
    for (const value of [null, false, '', ' ', 'v1', Infinity, NaN]) {
      expect(validPoint({ ...point, value })).toBe(false)
    }
  })

  it.each(['bar', 'line', 'pie'])('%s 图表提示不把数据集标签作为 HTML 渲染', (type) => {
    const option = buildOption(type, [{ name: '<b>v1</b>', value: '0' }], 'currentColor')
    expect(option.tooltip).toMatchObject({ renderMode: 'richText' })
    expect(option.series).toMatchObject([{ type }])
  })
})

describe('报表加载与组件销毁', () => {
  it('编辑报表保存期间修改图表，保留新稿并以已提交版本判断脏态', async () => {
    api.list.mockResolvedValue([])
    api.datasets.mockResolvedValue([])
    const pending = Promise.withResolvers<void>()
    api.saveReport.mockReturnValueOnce(pending.promise)
    mount({ ...Report, render: () => null })
    const { setupState: vm } = app?._instance as unknown as {
      setupState: {
        showDialog(record: typeof row & { id: string }): void
        formRef: { validate(): Promise<boolean> }
        submit(): Promise<void>
        closeDialog(): Promise<void>
        form: { charts: { title: string }[] }
        dialogVisible: boolean
        saving: boolean
      }
    }
    vm.showDialog({ ...row, id: 'r1' })
    vm.formRef = { validate: async () => true }
    expect(hasGlobalDirtyForm()).toBe(false)
    const chart = vm.form.charts[0]
    chart.title = 'v1'
    const save = vm.submit()
    await vi.waitFor(() => expect(api.saveReport).toHaveBeenCalledOnce())
    chart.title = 'v2'
    pending.resolve()
    await save
    expect(JSON.parse(api.saveReport.mock.calls[0][0].charts)[0].title).toBe('v1')
    expect(vm.saving).toBe(false)
    expect(vm.dialogVisible).toBe(true)
    expect(chart.title).toBe('v2')
    expect(hasGlobalDirtyForm()).toBe(true)
    const confirm = vi.spyOn(ElMessageBox, 'confirm').mockRejectedValueOnce(new Error('v1'))
    await vm.closeDialog()
    expect(confirm).toHaveBeenCalledOnce()
    expect(vm.dialogVisible).toBe(true)
    chart.title = 'v1'
    expect(hasGlobalDirtyForm()).toBe(false)
    chart.title = 'v2'
    await vm.submit()
    expect(JSON.parse(api.saveReport.mock.calls[1][0].charts)[0].title).toBe('v2')
    expect(vm.dialogVisible).toBe(false)
    expect(hasGlobalDirtyForm()).toBe(false)
  })

  it('报表批删确认在卸载后才返回，不发起写入', async () => {
    api.list.mockResolvedValue([])
    api.datasets.mockResolvedValue([])
    const pending = Promise.withResolvers<Awaited<ReturnType<typeof ElMessageBox.confirm>>>()
    const confirm = vi.spyOn(ElMessageBox, 'confirm').mockReturnValueOnce(pending.promise)
    mount({ ...Report, render: () => null })
    const { setupState: vm } = app?._instance as unknown as {
      setupState: { onSelect(rows: { id: ApiId }[]): void; removeSelected(): void }
    }
    vm.onSelect([{ id: 0 }])
    vm.removeSelected()
    expect(confirm).toHaveBeenCalledOnce()
    unmount()
    pending.resolve('confirm' as Awaited<ReturnType<typeof ElMessageBox.confirm>>)
    await flush()
    expect(api.removeReports).not.toHaveBeenCalled()
  })

  it('首屏并发请求，列表在加载、失败重试、真实为空时显示不同状态', async () => {
    const datasets = Promise.withResolvers<unknown[]>()
    const first = Promise.withResolvers<unknown[]>()
    const retry = Promise.withResolvers<unknown[]>()
    api.datasets.mockReturnValueOnce(datasets.promise)
    api.list.mockReturnValueOnce(first.promise).mockReturnValueOnce(retry.promise)
    const host = mount(Report)
    await flush()
    expect(api.list).toHaveBeenCalledTimes(1)
    expect(host.querySelector('[data-empty]')).toBeNull()
    expect(host.querySelector('.el-table__empty-text')?.textContent?.trim()).toBe('')
    first.reject(new Error('v1'))
    await flush()
    expect(host.querySelector('[data-empty="error"]')).not.toBeNull()
    host.querySelector<HTMLButtonElement>('.art-page-toolbar__left button')!.click()
    await nextTick()
    expect(api.list).toHaveBeenCalledTimes(2)
    expect(host.querySelector('[data-empty]')).toBeNull()
    retry.resolve([])
    datasets.resolve([])
    await flush()
    expect(host.querySelector('[data-empty="empty"]')).not.toBeNull()
  })

  it('相同数据集的前次查询和关闭后的迟到响应不能覆盖新状态', async () => {
    const first = Promise.withResolvers<unknown[]>()
    const last = Promise.withResolvers<unknown[]>()
    api.preview
      .mockReturnValueOnce(first.promise)
      .mockResolvedValueOnce([point])
      .mockReturnValueOnce(last.promise)
    const page = setup(useReportPreview)
    const pending = page.preview(row)
    await page.runQuery()
    first.resolve([])
    await pending
    expect(page.previewCharts.value[0]).toMatchObject({ status: 'ready', data: [point] })
    const closed = page.preview(row)
    page.previewVisible.value = false
    last.resolve([point])
    await closed
    expect(page.previewCharts.value[0].data).toEqual([])
  })

  it.each([false, true])('销毁图表并断开观察器，绘制异常为 %s', async (failed) => {
    const disconnect = vi.fn()
    const observe = vi.fn()
    vi.stubGlobal(
      'ResizeObserver',
      class {
        observe = observe
        disconnect = disconnect
      }
    )
    if (failed)
      api.setOption.mockImplementationOnce(() => {
        throw new Error('v1')
      })
    const onFailed = vi.fn()
    const item: PreviewChart = {
      title: 'r1',
      dataset: 's1',
      chartType: 'bar',
      status: 'ready',
      data: [point],
      errorKey: ''
    }
    mount(defineComponent(() => () => h(ReportChart, { item, onFailed })))
    await nextTick()
    expect(observe).toHaveBeenCalledOnce()
    expect(onFailed).toHaveBeenCalledTimes(Number(failed))
    expect(api.dispose).toHaveBeenCalledTimes(Number(failed))
    unmount()
    expect(disconnect).toHaveBeenCalledOnce()
    expect(api.dispose).toHaveBeenCalledOnce()
  })
})

describe('帮助文档', () => {
  const confirmed = 'confirm' as Awaited<ReturnType<typeof ElMessageBox.confirm>>

  const createCatalog = () =>
    useHelpCatalog({
      clearSelection: vi.fn(),
      resetSearch: vi.fn(),
      refreshRemove: vi.fn(),
      showCatalogDialog: vi.fn(),
      showBindingDialog: vi.fn()
    })
  const setupCatalog = () => setup(createCatalog)

  it('缓存恢复后旧确认不能发请求，也不能释放新确认的锁', async () => {
    const active = ref(true)
    let catalog!: ReturnType<typeof useHelpCatalog>
    const page = defineComponent({
      setup() {
        catalog = createCatalog()
        return () => h('div')
      }
    })
    mount(defineComponent(() => () => h(KeepAlive, () => (active.value ? h(page) : null))))
    const old = Promise.withResolvers<typeof confirmed>()
    const current = Promise.withResolvers<typeof confirmed>()
    const confirm = vi
      .spyOn(ElMessageBox, 'confirm')
      .mockReturnValueOnce(old.promise)
      .mockReturnValueOnce(current.promise)
    const first = catalog.deleteSelected(['r1'])
    active.value = false
    await nextTick()
    active.value = true
    await nextTick()
    const second = catalog.deleteSelected(['r2'])
    old.resolve(confirmed)
    await first
    await catalog.deleteSelected(['r3'])
    expect(confirm).toHaveBeenCalledTimes(2)
    expect(api.removeDoc).not.toHaveBeenCalled()
    current.resolve(confirmed)
    await second
    expect(api.removeDoc).toHaveBeenCalledExactlyOnceWith(['r2'])
  })

  it.each(['目录', '文档', '批量'])('%s删除确认晚于卸载时不发起写入', async (entry) => {
    const pending = Promise.withResolvers<typeof confirmed>()
    const confirm = vi.spyOn(ElMessageBox, 'confirm').mockReturnValueOnce(pending.promise)
    const state = setupCatalog()
    const item = { key: 'remove', label: 'v1' }
    if (entry === '目录') state.handleCatalogMore(item, { id: 'r1', name: 'v1' })
    else if (entry === '文档') state.handleDocMore(item, { id: 'r1', title: 'v1' } as DocumentRow)
    else void state.deleteSelected(['r1'])
    expect(confirm).toHaveBeenCalledOnce()
    unmount()
    pending.resolve(confirmed)
    await flush()
    expect(api.removeCatalog).not.toHaveBeenCalled()
    expect(api.removeDoc).not.toHaveBeenCalled()
  })

  it('确认与删除期间共用执行锁，结束后允许下一次操作', async () => {
    const pending = Promise.withResolvers<void>()
    api.removeDoc.mockReturnValueOnce(pending.promise)
    const confirm = vi.spyOn(ElMessageBox, 'confirm').mockResolvedValue(confirmed)
    const state = setupCatalog()
    const ids = ['r1']
    const first = state.deleteSelected(ids)
    ids[0] = 'r2'
    await state.deleteSelected(ids)
    await state.deleteSelected(ids)
    expect(confirm).toHaveBeenCalledOnce()
    expect(api.removeDoc).toHaveBeenCalledExactlyOnceWith(['r1'])
    pending.resolve()
    await first
    await state.deleteSelected(ids)
    expect(api.removeDoc).toHaveBeenLastCalledWith(['r2'])
  })

  it('保留目录中的零 ID，兼容地址栏字符串和嵌套节点', () => {
    const child = { id: 0, name: 'v1' }
    const rows = [{ id: 1, name: 's1', children: [child] }]
    expect(findCatalog(rows, '0')).toBe(child)
    expect(findCatalog(rows, 'r1')).toBeUndefined()
  })

  it('先清洗富文本再生成目录，拒绝外部指定的锚点和活动内容', () => {
    const { fragment, headings } = buildDocOutline(
      '<h2 id="r1" onclick="v1">v1</h2><h2>v1</h2><a href="javascript:v1">s1</a>' +
        '<p data-toc-id="r1" style="color:currentColor">s1</p><iframe></iframe><svg></svg><script>v1</script>'
    )
    expect(headings.map(({ id }) => id)).toEqual(['help-toc-v1', 'help-toc-v1-2'])
    expect(
      fragment.querySelector('script,svg,iframe,[onclick],[href],[style],p[data-toc-id],#r1')
    ).toBeNull()
  })

  it('同一文档重新打开时隔离旧请求，切换文档失败时不残留旧绑定', async () => {
    let session = 0
    const first = Promise.withResolvers<unknown[]>()
    api.bindings
      .mockReturnValueOnce(first.promise)
      .mockResolvedValueOnce([{ id: 's1' }])
      .mockRejectedValueOnce(new Error('v1'))
    const bindings = setup(() =>
      useHelpBindings({
        bindingDialog: ref(false),
        submitting: ref(false),
        newRoutePath: ref(''),
        beginDialog: async () => ++session,
        isCurrent: (seq) => session === seq,
        markBindingClean: vi.fn(),
        save: vi.fn()
      })
    )
    const doc = { id: 'r1' } as DocumentRow
    const pending = bindings.showBindingDialog(doc)
    await nextTick()
    expect(bindings.bindingLoading.value).toBe(true)
    await bindings.showBindingDialog(doc)
    first.resolve([{ id: 'v1' }])
    await pending
    expect(bindings.bindingList.value).toEqual([{ id: 's1' }])
    await bindings.showBindingDialog({ id: 'r2' } as DocumentRow)
    expect(bindings.bindingList.value).toEqual([])
    expect(bindings.bindingLoading.value).toBe(false)
  })
})

describe('KeepAlive 与异步切换', () => {
  function chartItem(): PreviewChart {
    return {
      title: 'r1',
      dataset: 's1',
      chartType: 'bar',
      status: 'ready',
      data: [point],
      errorKey: ''
    }
  }

  it('原地换图、失活、恢复时每张图只保留一个观察器，旧回调失效', async () => {
    const callbacks: (() => void)[] = []
    const disconnect = vi.fn()
    vi.stubGlobal(
      'ResizeObserver',
      class {
        constructor(callback: () => void) {
          callbacks.push(callback)
        }
        observe = vi.fn()
        disconnect = disconnect
      }
    )
    const active = ref(true)
    const item = ref(chartItem())
    mount(
      defineComponent(
        () => () =>
          h(KeepAlive, null, {
            default: () => (active.value ? h(ReportChart, { item: item.value }) : null)
          })
      )
    )
    await nextTick()
    expect(api.init).toHaveBeenCalledOnce()
    callbacks[0]()
    expect(api.resize).toHaveBeenCalledOnce()
    item.value.chartType = 'pie'
    await nextTick()
    expect(api.setOption).toHaveBeenLastCalledWith(
      expect.objectContaining({
        series: [expect.objectContaining({ type: 'pie' })]
      }),
      true
    )
    expect(api.dispose).toHaveBeenCalledOnce()
    expect(disconnect).toHaveBeenCalledOnce()
    callbacks[0]()
    expect(api.resize).toHaveBeenCalledOnce()
    active.value = false
    await nextTick()
    expect(api.dispose).toHaveBeenCalledTimes(2)
    expect(disconnect).toHaveBeenCalledTimes(2)
    item.value.chartType = 'line'
    await nextTick()
    expect(api.init).toHaveBeenCalledTimes(2)
    active.value = true
    await nextTick()
    expect(api.init).toHaveBeenCalledTimes(3)
    callbacks[1]()
    callbacks[2]()
    expect(api.resize).toHaveBeenCalledTimes(2)
    unmount()
    expect(api.dispose).toHaveBeenCalledTimes(3)
    expect(disconnect).toHaveBeenCalledTimes(3)
  })

  it('没有观察器时复用窗口监听，卸载后停止响应', async () => {
    vi.stubGlobal('ResizeObserver', undefined)
    const item = ref(chartItem())
    mount(defineComponent(() => () => h(ReportChart, { item: item.value })))
    window.dispatchEvent(new Event('resize'))
    item.value.chartType = 'line'
    await nextTick()
    window.dispatchEvent(new Event('resize'))
    unmount()
    window.dispatchEvent(new Event('resize'))
    expect(api.resize).toHaveBeenCalledTimes(2)
    expect(api.dispose).toHaveBeenCalledTimes(2)
  })

  it('缓存中的报表失活后不接收迟到的图表数据', async () => {
    const active = ref(true)
    const late = Promise.withResolvers<unknown[]>()
    api.preview.mockReturnValueOnce(late.promise)
    let page!: ReturnType<typeof useReportPreview>
    const child = defineComponent(() => {
      page = useReportPreview()
      return () => h('div')
    })
    mount(
      defineComponent(
        () => () =>
          h(KeepAlive, null, {
            default: () => (active.value ? h(child) : null)
          })
      )
    )
    const request = page.preview(row)
    active.value = false
    await nextTick()
    late.resolve([point])
    await request
    expect(page.previewVisible.value).toBe(false)
    expect(page.previewCharts.value[0].data).toEqual([])
  })

  it('跨行点击附件时最后一次生效，过期请求不生成 URL，替换和卸载各释放一次', async () => {
    const create = vi.fn().mockReturnValueOnce('blob:v1').mockReturnValueOnce('blob:v2')
    const revoke = vi.fn()
    vi.stubGlobal(
      'URL',
      class extends URL {
        static createObjectURL = create
        static revokeObjectURL = revoke
      }
    )
    const first = Promise.withResolvers<Blob>()
    const image = new Blob(['v1'], { type: 'image/png' })
    api.attachment.mockReturnValueOnce(first.promise).mockResolvedValue(image)
    const viewer = setup(useFeedbackAttachment)
    const a = { id: 'r1', attachName: 'v1.png' }
    const b = { id: 'r2', attachName: 'v2.png' }
    const pending = viewer.openAttachment(a)
    await viewer.openAttachment(a)
    await viewer.openAttachment(b)
    expect(api.attachment).toHaveBeenCalledTimes(2)
    expect(viewer.viewerUrl.value).toBe('blob:v1')
    first.resolve(image)
    await pending
    expect(create).toHaveBeenCalledOnce()
    await viewer.openAttachment(a)
    expect(revoke.mock.calls).toEqual([['blob:v1']])
    unmount()
    expect(revoke.mock.calls).toEqual([['blob:v1'], ['blob:v2']])
  })

  it('图片在离开页面后返回时不再创建 URL', async () => {
    const create = vi.fn()
    vi.stubGlobal(
      'URL',
      class extends URL {
        static createObjectURL = create
      }
    )
    const request = Promise.withResolvers<Blob>()
    api.attachment.mockReturnValueOnce(request.promise)
    const viewer = setup(useFeedbackAttachment)
    const pending = viewer.openAttachment({ id: 'r1', attachName: 'v1.png' })
    unmount()
    request.resolve(new Blob(['v1'], { type: 'image/png' }))
    await pending
    expect(create).not.toHaveBeenCalled()
  })

  it('切回原目录取消等待中的切换，旧详情与错行详情均不得覆盖当前文档', async () => {
    const late = Promise.withResolvers<unknown>()
    const detail = vi
      .fn()
      .mockReturnValueOnce(late.promise)
      .mockResolvedValueOnce({ id: 'r2', title: 'v2', content: '<p>v2</p>' })
      .mockResolvedValue({ id: 'r2', title: 'v2' })
    const dialogs = setup(() =>
      useHelpDialogs({
        selectedCatalog: ref(null),
        bindingDialog: ref(false),
        discardBinding: vi.fn(),
        detail,
        reloadCatalogs: vi.fn(),
        saved: vi.fn()
      })
    )
    const a = { id: 'r1' } as DocumentRow
    const pending = dialogs.openDocument(a)
    await flush()
    await dialogs.openDocument({ id: 'r2' } as DocumentRow)
    late.resolve({ id: 'r1', title: 'v1' })
    await pending
    expect(dialogs.viewTitle.value).toBe('v2')
    let wanted = true
    const switchRequest = dialogs.beginDialog(() => wanted)
    wanted = false
    expect(await switchRequest).toBeUndefined()
    expect(dialogs.viewVisible.value).toBe(true)
    await dialogs.openDocument(a)
    expect(dialogs.viewFailed.value).toBe(true)
    expect(dialogs.outline.value).toBeUndefined()
    await dialogs.showDocDialog('edit', a)
    expect(dialogs.docDialog.value).toBe(false)
  })
})

describe('缓存与重复加载', () => {
  it('目录重载只接收最新响应，旧响应不改选中行，也不能结束后续加载', async () => {
    const first = Promise.withResolvers<unknown[]>()
    const next = Promise.withResolvers<unknown[]>()
    api.catalog
      .mockReturnValueOnce(first.promise)
      .mockResolvedValueOnce([{ id: 'r1', name: 'v2' }])
      .mockReturnValueOnce(next.promise)
    const state = setup(() =>
      useHelpCatalog({
        clearSelection: vi.fn(),
        resetSearch: vi.fn(),
        refreshRemove: vi.fn(),
        showCatalogDialog: vi.fn(),
        showBindingDialog: vi.fn()
      })
    )
    state.selectedCatalog.value = { id: 'r1', name: 'v1' }
    const setCurrentRow = vi.fn()
    state.catalogTableRef.value = { setCurrentRow }
    const old = state.loadCatalogTree()
    expect(await state.loadCatalogTree()).toBe(true)
    await nextTick()
    expect(setCurrentRow).toHaveBeenCalledWith({ id: 'r1', name: 'v2' })
    const pending = state.loadCatalogTree()
    first.resolve([{ id: 'r2', name: 'v1' }])
    expect(await old).toBe(false)
    expect(state.catalogLoading.value).toBe(true)
    expect(state.selectedCatalog.value?.name).toBe('v2')
    expect(state.catalogTree.value).toEqual([{ id: 'r1', name: 'v2' }])
    unmount()
    next.resolve([])
    expect(await pending).toBe(false)
    expect(setCurrentRow).toHaveBeenCalledOnce()
  })

  it('附件失活时释放已显示的 URL，重新激活后能再次打开同一行', async () => {
    const create = vi.fn().mockReturnValueOnce('blob:v1').mockReturnValueOnce('blob:v2')
    const revoke = vi.fn()
    vi.stubGlobal(
      'URL',
      class extends URL {
        static createObjectURL = create
        static revokeObjectURL = revoke
      }
    )
    api.attachment.mockResolvedValue(new Blob(['v1'], { type: 'image/png' }))
    let viewer!: ReturnType<typeof useFeedbackAttachment>
    const active = ref(true)
    const child = defineComponent(() => {
      viewer = useFeedbackAttachment()
      return () => h('div')
    })
    mount(
      defineComponent(
        () => () =>
          h(KeepAlive, null, {
            default: () => (active.value ? h(child) : null)
          })
      )
    )
    const row = { id: 'r1', attachName: 'v1.png' }
    await viewer.openAttachment(row)
    active.value = false
    await nextTick()
    expect(revoke.mock.calls).toEqual([['blob:v1']])
    expect(viewer.viewerUrl.value).toBe('')
    active.value = true
    await nextTick()
    await viewer.openAttachment(row)
    expect(viewer.viewerUrl.value).toBe('blob:v2')
    viewer.closeViewer()
    unmount()
    expect(revoke.mock.calls).toEqual([['blob:v1'], ['blob:v2']])
  })
})
