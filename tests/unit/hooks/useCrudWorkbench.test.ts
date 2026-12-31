import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { createApp, defineComponent, h, KeepAlive, nextTick, ref, type App, type VNode } from 'vue'
import { createRouter, createMemoryHistory } from 'vue-router'
import { createI18n } from 'vue-i18n'
import { createPinia } from 'pinia'
import { useTableStore } from '@/store/modules/table'
import {
  ElButton,
  ElTable,
  ElTableColumn,
  ElPagination,
  ElDropdown,
  ElDropdownMenu,
  ElDropdownItem,
  ElPopover,
  ElCheckbox,
  type TableInstance
} from 'element-plus'
import ArtTableHeader from '@/components/core/tables/art-table-header/index.vue'
import en from '@/locales/langs/en.json'
import { useCrud, type CrudRow, type UseCrudOptions } from '@/hooks/core/useCrud'
import { listShortcuts } from '@/hooks/core/useShortcutRegistry'
import { hasGlobalDirtyForm } from '@/hooks/core/useFormDirtyGuard'
import {
  createSmartDebounce,
  DebouncedCanceledError,
  isDebouncedCanceledError
} from '@/utils/table/tableUtils'
import ArtTable from '@/components/core/tables/art-table/index.vue'
import ArtBulkActionBar from '@/components/core/tables/art-bulk-action-bar/index.vue'
import ArtLineChart from '@/components/core/charts/art-line-chart/index.vue'
import ArtCutterImg from '@/components/core/media/art-cutter-img/index.vue'
import { withSetup } from '../helpers/withSetup'

const mocks = vi.hoisted(() => ({
  load: vi.fn(),
  save: vi.fn(),
  reset: vi.fn(),
  confirm: vi.fn(),
  warning: vi.fn(),
  success: vi.fn(),
  initChart: vi.fn(),
  openImage: vi.fn(),
  danger: vi.fn()
}))
vi.mock('@/api/table-column', () => ({
  fetchGetTableColumn: mocks.load,
  fetchSaveTableColumn: mocks.save,
  fetchResetTableColumn: mocks.reset
}))
vi.mock('@/utils/ui/confirmDanger', () => ({ confirmDangerAction: mocks.danger }))
vi.mock('element-plus', async (original) => ({
  ...(await original<typeof import('element-plus')>()),
  ElMessageBox: { confirm: mocks.confirm },
  ElMessage: { success: mocks.success, warning: mocks.warning }
}))
vi.mock('@/locales', () => ({
  default: { global: { te: () => false } },
  $t: (key: string, values?: CrudRow) => (values ? [key, ...Object.values(values)].join('|') : key)
}))
vi.mock('@/hooks/core/useCommon', () => ({ useCommon: () => ({ scrollToTop: vi.fn() }) }))
vi.mock('@/components/core/base/art-svg-icon/index.vue', () => ({
  default: { render: () => null }
}))
vi.mock('@/plugins/echarts', () => ({ graphic: {} }))
vi.mock('@/utils/ui', () => ({ getCssVar: () => '', hexToRgba: vi.fn() }))
vi.mock('@/hooks/core/useChart', async () => {
  const { computed, ref } = await import('vue')
  const style = () => ({})
  return {
    useChartOps: () => ({ chartHeight: '240px', colors: ['blue'] }),
    useChartComponent: ({
      props,
      checkEmpty
    }: {
      props: { isEmpty: boolean }
      checkEmpty: () => boolean
    }) => ({
      chartRef: ref(),
      isEmpty: computed(() => props.isEmpty || checkEmpty()),
      initChart: mocks.initChart,
      getGridWithLegend: style,
      getTooltipStyle: style,
      getAxisTickStyle: style,
      getAxisLineStyle: style,
      getAxisLabelStyle: style,
      getSplitLineStyle: style
    })
  }
})
vi.mock('vue-img-cutter', async () => {
  const { defineComponent, h } = await import('vue')
  return {
    default: defineComponent({
      setup(_, { expose, emit }) {
        expose({ handleOpen: mocks.openImage })
        return () =>
          h('button', {
            class: 'print-preview',
            onClick: () => emit('onPrintImg', { dataURL: 'draft.png' })
          })
      }
    })
  }
})

const apps: App[] = []
const listApi = vi.fn(async () => [{ id: 1 }, { id: 2 }])
const setup = (options: Partial<UseCrudOptions> = {}) => {
  const { app, result } = withSetup(() => useCrud({ listApi, ...options }))
  apps.push(app)
  return result
}

function mount(render: () => VNode, configure?: (app: App) => void) {
  const host = document.createElement('div')
  document.body.appendChild(host)
  const app = createApp({ render })
  apps.push(app)
  app.use(createPinia()).use(createI18n({ legacy: false, locale: 'en', messages: { en } }))
  app.component('ElButton', ElButton)
  app.directive('loading', {})
  app.directive('ripple', {})
  configure?.(app)
  app.mount(host)
  return host
}

function deferred<T>() {
  let resolve!: (value: T) => void
  const promise = new Promise<T>((done) => {
    resolve = done
  })
  return { promise, resolve }
}

beforeEach(() => {
  mocks.load.mockResolvedValue(null)
  mocks.reset.mockResolvedValue(undefined)
  mocks.save.mockResolvedValue(undefined)
  mocks.confirm.mockResolvedValue('confirm')
  mocks.danger.mockResolvedValue(true)
})
afterEach(() => {
  while (apps.length) apps.pop()?.unmount()
  document.body.replaceChildren()
  vi.unstubAllGlobals()
  vi.useRealTimers()
})

describe('useCrud 工作台', () => {
  it('表头失活只退出自己的全屏，恢复滚动与下一页表高，反复激活仅处理一次 Esc', async () => {
    const active = ref('A')
    const page = defineComponent({
      setup() {
        return () =>
          h('section', { class: 'art-page-view' }, [
            h(ArtTableHeader, { layout: 'fullscreen' }),
            h(ArtTable, { columns: [], data: [], emptyHeight: '211px' })
          ])
      }
    })
    const host = mount(
      () => h(KeepAlive, null, { default: () => h(page, { key: active.value }) }),
      (app) => {
        app.component('ArtSvgIcon', () => null)
        app.component('ElTable', ElTable)
        app.component('ElTableColumn', ElTableColumn)
      }
    )
    const store = useTableStore()
    const button = () => host.querySelector<HTMLElement>('.art-table-header .button')!
    const setFull = vi.spyOn(store, 'setIsFullScreen')
    const before = document.body.style.overflow
    document.body.style.overflow = 'scroll'
    try {
      const first = host.querySelector('.art-page-view')!
      for (let i = 0; i < 3; i++) {
        button().click()
        await nextTick()
        expect(first.classList.contains('el-full-screen')).toBe(true)
        expect(document.body.style.overflow).toBe('hidden')
        expect(store.isFullScreen).toBe(true)
        active.value = 'B'
        await nextTick()
        await nextTick()
        expect(first.classList.contains('el-full-screen')).toBe(false)
        expect(document.body.style.overflow).toBe('scroll')
        expect(store.isFullScreen).toBe(false)
        expect(host.querySelector<HTMLElement>('.el-table')?.style.height).toBe('211px')
        const escape = new KeyboardEvent('keydown', { key: 'Escape', cancelable: true })
        document.dispatchEvent(escape)
        expect(escape.defaultPrevented).toBe(false)
        active.value = 'A'
        await nextTick()
      }
      button().click()
      setFull.mockClear()
      const escape = new KeyboardEvent('keydown', { key: 'Escape', cancelable: true })
      document.dispatchEvent(escape)
      expect(escape.defaultPrevented).toBe(true)
      expect(setFull).toHaveBeenCalledExactlyOnceWith(false)
      expect(document.body.style.overflow).toBe('scroll')
    } finally {
      document.body.style.overflow = before
      setFull.mockRestore()
    }
  })

  it('直接卸载全屏表头后清理原元素和全局状态', () => {
    const host = mount(
      () => h('section', { class: 'art-page-view' }, [h(ArtTableHeader, { layout: 'fullscreen' })]),
      (app) => app.component('ArtSvgIcon', () => null)
    )
    const store = useTableStore()
    const target = host.firstElementChild!
    const before = document.body.style.overflow
    host.querySelector<HTMLElement>('.button')!.click()
    expect(store.isFullScreen).toBe(true)
    apps.pop()!.unmount()
    expect(store.isFullScreen).toBe(false)
    expect(target.classList.contains('el-full-screen')).toBe(false)
    expect(document.body.style.overflow).toBe(before)
  })

  it.each([true, { keys: ['q'] }])('urlSync %j 恢复、写回并响应路由切换', async (urlSync) => {
    const router = createRouter({
      history: createMemoryHistory(),
      routes: [{ path: '/items', component: { render: () => null } }]
    })
    await router.push('/items?q=0001&pageNum=3&pageSize=10&tab=list')
    await router.isReady()
    const query = vi.fn(async (params: CrudRow) => ({
      records: [{ id: 1 }],
      totalRow: 100,
      pageNumber: params.pageNum,
      pageSize: params.pageSize
    }))
    const create = () => useCrud({ listApi: query, urlSync })
    let crud!: ReturnType<typeof create>
    const app = createApp({
      setup() {
        crud = create()
        return () => null
      }
    })
    apps.push(app)
    app.use(router).mount(document.createElement('div'))
    expect(query).toHaveBeenCalledWith(
      expect.objectContaining({ q: '0001', pageNum: 3, pageSize: 10 })
    )
    if (urlSync !== true) expect(query.mock.calls[0][0]).not.toHaveProperty('tab')
    await crud.getData({ q: 'new' })
    await vi.waitFor(() =>
      expect(router.currentRoute.value.query).toEqual({ q: 'new', pageSize: '10', tab: 'list' })
    )
    await crud.handleCurrentChange(4)
    expect(query).toHaveBeenLastCalledWith(expect.objectContaining({ pageNum: 4, q: 'new' }))
    await vi.waitFor(() => expect(router.currentRoute.value.query.pageNum).toBe('4'))
    await router.push('/items?q=back&pageNum=2')
    await nextTick()
    expect(query).toHaveBeenLastCalledWith(
      expect.objectContaining({ q: 'back', pageNum: 2, pageSize: 20 })
    )
  })

  it('按 persistKey 恢复列顺序、显隐与宽度，拖拽后防抖保存，远端重置成功才恢复默认', async () => {
    vi.useFakeTimers()
    mocks.load.mockResolvedValueOnce({
      configJson: JSON.stringify([
        { key: 'name', visible: true, width: 180 },
        { key: 'id', visible: false }
      ])
    })
    const crud = setup({
      persistKey: 'items',
      columnsFactory: () => [{ prop: 'id' }, { prop: 'name', width: 80 }]
    })
    await vi.advanceTimersByTimeAsync(0)
    expect(mocks.load).toHaveBeenCalledExactlyOnceWith('items')
    expect(crud.columns.value).toMatchObject([{ prop: 'name', width: 180 }])
    crud.onHeaderDragend?.(210, 180, { property: 'name' })
    await vi.advanceTimersByTimeAsync(601)
    expect(mocks.save).toHaveBeenCalledExactlyOnceWith(
      'items',
      JSON.stringify([
        { key: 'name', visible: true, width: 210 },
        { key: 'id', visible: false }
      ])
    )
    mocks.reset.mockRejectedValueOnce(new Error('offline'))
    await expect(crud.resetColumns?.()).rejects.toThrow('offline')
    expect(crud.columns.value).toHaveLength(1)
    await crud.resetColumns?.()
    expect(mocks.reset).toHaveBeenLastCalledWith('items')
    expect(crud.columns.value).toMatchObject([{ prop: 'id' }, { prop: 'name', width: 80 }])
  })

  it('先冻结确认目标，换选与重复点击不影响执行，跳过无效或重复主键，仅重试失败快照', async () => {
    const prompt = deferred<string>()
    mocks.confirm.mockReturnValueOnce(prompt.promise)
    const removeApi = vi.fn()
    const bulkRemoveApi = vi
      .fn()
      .mockResolvedValueOnce(undefined)
      .mockRejectedValueOnce(new Error('busy'))
      .mockResolvedValue(undefined)
    const crud = setup({ idKey: 'code', label: 'entries', removeApi, bulkRemoveApi })
    const a = { code: 0, name: 'Alpha' }
    const b = { code: 2, name: 'Beta', nested: { v: 1 } }
    crud.handleSelectionChange([a, b, { code: 0 }, {}, { code: [1, 2] }, { code: '  ' }])
    const task = crud.handleBulkDelete()
    expect(crud.bulkExecuting.value).toBe(true)
    expect(mocks.confirm.mock.calls[0][0]).toContain('entries|6|Alpha, Beta')
    b.code = 7
    b.nested.v = 2
    crud.handleSelectionChange([a, { code: 2 }, { code: 99 }])
    await crud.handleBulkDelete()
    expect(mocks.confirm).toHaveBeenCalledTimes(1)
    expect(bulkRemoveApi).not.toHaveBeenCalled()
    prompt.resolve('confirm')
    await task
    expect(bulkRemoveApi.mock.calls).toEqual([[0], [2]])
    expect(removeApi).not.toHaveBeenCalled()
    expect(crud.bulkExecuting.value).toBe(false)
    expect(crud.selectedRows.value).toEqual([{ code: 2 }, { code: 99 }])
    const failed = crud.lastBulkResult.value?.failed[0].item
    expect(failed).toMatchObject({ code: 2, nested: { v: 1 } })
    expect(Object.isFrozen(failed?.nested)).toBe(true)
    expect(mocks.warning).toHaveBeenCalledWith('hooks.crud.bulkSummary|1|1|4')
    expect(listApi).toHaveBeenCalledTimes(2)
    crud.clearSelection()
    crud.handleSelectionChange([{ code: 33 }])
    await crud.retryFailedBulkDelete()
    await crud.retryFailedBulkDelete()
    expect(bulkRemoveApi.mock.calls).toEqual([[0], [2], [2]])
    expect(crud.selectedCount.value).toBe(1)
    expect(crud.lastBulkResult.value?.failed).toEqual([])
    expect(mocks.confirm).toHaveBeenCalledTimes(1)
    expect(listApi).toHaveBeenCalledTimes(3)
  })

  it('复用单删接口，取消或卸载后不执行快照', async () => {
    const removeApi = vi.fn()
    const crud = setup({ removeApi })
    crud.handleSelectionChange([{ id: 1 }])
    mocks.confirm.mockRejectedValueOnce('cancel')
    await crud.handleBulkDelete()
    expect(crud.selectedCount.value).toBe(1)
    const prompt = deferred<string>()
    mocks.confirm.mockReturnValueOnce(prompt.promise)
    const task = crud.handleBulkDelete()
    apps.pop()?.unmount()
    prompt.resolve('confirm')
    await task
    expect(removeApi).not.toHaveBeenCalled()
    expect(listApi).toHaveBeenCalledTimes(1)
  })

  it('执行中失活使余下批次失效，迟到的完成结果不会刷新或提示', async () => {
    const first = deferred<void>()
    const started = deferred<void>()
    const removeApi = vi.fn(() => {
      started.resolve()
      return first.promise
    })
    const active = ref(true)
    const create = () => useCrud({ listApi, removeApi })
    let crud!: ReturnType<typeof create>
    const Page = defineComponent({
      setup() {
        crud = create()
        return () => h('section')
      }
    })
    mount(() => h(KeepAlive, () => (active.value ? h(Page) : null)))
    crud.handleSelectionChange(Array.from({ length: 14 }, (_, id) => ({ id })))
    const task = crud.handleBulkDelete()
    await started.promise
    active.value = false
    await nextTick()
    first.resolve()
    await task
    expect(removeApi).toHaveBeenCalledExactlyOnceWith(0)
    expect(crud.bulkExecuting.value).toBe(false)
    expect(crud.lastBulkResult.value).toBeNull()
    expect(listApi).toHaveBeenCalledTimes(1)
    expect(mocks.success).not.toHaveBeenCalled()
    expect(mocks.warning).not.toHaveBeenCalled()
  })

  it('批量复用高危输入确认，列表刷新失败也不重复删除已成功项', async () => {
    const removeApi = vi.fn()
    const crud = setup({ removeApi, dangerConfirm: { expectedText: (row) => String(row.id) } })
    crud.handleSelectionChange([{ id: 4 }])
    listApi.mockRejectedValueOnce(new Error('offline'))
    await crud.handleBulkDelete()
    await crud.retryFailedBulkDelete()
    expect(mocks.danger).toHaveBeenCalledWith(expect.objectContaining({ expectedText: '4' }))
    expect(removeApi).toHaveBeenCalledExactlyOnceWith(4)
    expect(crud.error.value?.message).toContain('offline')
    expect(crud.selectedCount.value).toBe(0)
  })

  it('编辑详情加载和失败时禁止提交，重试成功建立脏态基线并保护关闭', async () => {
    const failure = new Error('busy')
    const detailApi = vi.fn().mockRejectedValueOnce(failure).mockResolvedValueOnce({ name: 'full' })
    const saveApi = vi.fn()
    const crud = setup({ detailApi, saveApi })
    crud.showDialog('edit', { id: 2, name: 'brief' })
    expect(crud.detailLoading.value).toBe(true)
    await crud.handleSubmit({})
    await vi.waitFor(() => expect(crud.detailError.value).toBe(failure))
    expect(crud.canSubmit.value).toBe(false)
    await crud.handleSubmit({})
    expect(saveApi).not.toHaveBeenCalled()
    await crud.retryDetail()
    expect(crud.currentRow.value).toEqual({ id: 2, name: 'full' })
    expect(crud.canSubmit.value).toBe(true)
    expect(crud.dialogDirty.value).toBe(false)
    crud.currentRow.value.name = 'edited'
    expect(crud.dialogDirty.value).toBe(true)
    expect(hasGlobalDirtyForm()).toBe(true)
    const done = vi.fn()
    mocks.confirm.mockRejectedValueOnce('cancel')
    expect(await crud.requestCloseDialog(done)).toBe(false)
    expect(done).not.toHaveBeenCalled()
    expect(crud.dialogVisible.value).toBe(true)
    await crud.handleSubmit(crud.currentRow.value)
    expect(saveApi).toHaveBeenCalledExactlyOnceWith({ id: 2, name: 'edited' })
    expect(hasGlobalDirtyForm()).toBe(false)
    crud.showDialog('add')
    await nextTick()
    crud.currentRow.value.name = 'new'
    expect(await crud.requestCloseDialog(done)).toBe(true)
    expect(done).toHaveBeenCalledOnce()
    expect(crud.dialogVisible.value).toBe(false)
  })

  it('换行和外部关闭时中止请求，忽略旧详情和过期的放弃确认', async () => {
    const old = deferred<CrudRow>()
    const detailApi = vi
      .fn()
      .mockReturnValueOnce(old.promise)
      .mockResolvedValueOnce({ name: 'fresh' })
    const crud = setup({ detailApi })
    crud.showDialog('edit', { id: 1 })
    crud.showDialog('edit', { id: 2 })
    expect(detailApi.mock.calls[0][1].aborted).toBe(true)
    await vi.waitFor(() => expect(crud.canSubmit.value).toBe(true))
    old.resolve({ id: 1, name: 'stale' })
    await nextTick()
    expect(crud.currentRow.value).toEqual({ id: 2, name: 'fresh' })
    crud.currentRow.value.name = 'dirty'
    const close = crud.requestCloseDialog()
    crud.showDialog('add')
    expect(await close).toBe(false)
    expect(crud.dialogVisible.value).toBe(true)
    const late = deferred<CrudRow>()
    detailApi.mockReturnValueOnce(late.promise)
    crud.showDialog('edit', { id: 3 })
    crud.dialogVisible.value = false
    expect(detailApi.mock.calls[2][1].aborted).toBe(true)
    late.resolve({ name: 'late' })
    await nextTick()
    expect(crud.currentRow.value).toEqual({ id: 3 })
  })
  it('快捷键仅在激活页生效，编辑区、修饰键和弹窗静默，缓存恢复不重复绑定', async () => {
    const active = ref(true)
    const shortcuts = {
      scope: 'Items',
      onCreate: vi.fn(),
      onRefresh: vi.fn(),
      onFocusSearch: vi.fn()
    }
    let crud!: ReturnType<typeof setup>
    const Page = defineComponent({
      setup() {
        crud = useCrud({ listApi, shortcuts })
        return () =>
          h('section', [
            h('input'),
            h('textarea'),
            h('select'),
            h('div', { contenteditable: '' }, h('span'))
          ])
      }
    })
    const host = mount(() => h(KeepAlive, () => (active.value ? h(Page) : null)))
    const key = (value: string, target: EventTarget = window, ctrlKey = false) =>
      target.dispatchEvent(
        new KeyboardEvent('keydown', { key: value, bubbles: true, cancelable: true, ctrlKey })
      )
    const entries = () => listShortcuts().filter(({ group }) => group === 'Items')
    expect(entries().map(({ keys }) => keys[0])).toEqual(['/', 'R', 'N', 'Esc'])
    crud.handleSelectionChange([{ id: 1 }])
    key('/')
    key('n')
    key('r')
    expect(shortcuts.onFocusSearch).toHaveBeenCalledOnce()
    expect(shortcuts.onCreate).toHaveBeenCalledOnce()
    for (const el of host.querySelectorAll('input, textarea, select, span')) {
      key('r', el)
      key('Escape', el)
    }
    key('r', window, true)
    const dialog = document.createElement('div')
    dialog.setAttribute('role', 'dialog')
    document.body.appendChild(dialog)
    key('r')
    dialog.hidden = true
    crud.showDialog('add')
    await nextTick()
    key('r')
    expect(crud.selectedCount.value).toBe(1)
    crud.dialogVisible.value = false
    key('Escape')
    expect(crud.selectedCount.value).toBe(0)
    active.value = false
    await nextTick()
    expect(entries()).toHaveLength(0)
    key('r')
    expect(shortcuts.onRefresh).toHaveBeenCalledOnce()
    active.value = true
    await nextTick()
    key('r')
    expect(shortcuts.onRefresh).toHaveBeenCalledTimes(2)
    apps.pop()?.unmount()
    key('r')
    expect(shortcuts.onRefresh).toHaveBeenCalledTimes(2)
    expect(entries()).toHaveLength(0)
  })

  it('shortcuts: true 聚焦当前页搜索、刷新并遵守新增按钮禁用态', async () => {
    const click = vi.fn()
    const Page = defineComponent({
      setup() {
        useCrud({ listApi, shortcuts: true })
        return () =>
          h('section', { class: 'art-search-bar' }, [
            h('input'),
            h('button', { 'data-gate-action': 'create', onClick: click })
          ])
      }
    })
    const host = mount(() => h(Page))
    const key = (key: string) =>
      window.dispatchEvent(new KeyboardEvent('keydown', { key, cancelable: true }))
    key('n')
    host.querySelector('button')!.disabled = true
    key('n')
    expect(click).toHaveBeenCalledOnce()
    key('r')
    expect(listApi).toHaveBeenCalledTimes(2)
    key('/')
    expect(document.activeElement).toBe(host.querySelector('input'))
  })

  it('防抖取消保留旧消息，并可通过类型、跨窗口名称或取消标志识别', async () => {
    const fn = createSmartDebounce(async () => 1, 100)
    const result = fn().catch((error: unknown) => error)
    fn.cancel()
    const error = await result
    expect(error).toBeInstanceOf(DebouncedCanceledError)
    expect(error).toMatchObject({ name: 'DebouncedCanceledError', message: '请求已取消' })
    expect(isDebouncedCanceledError(error)).toBe(true)
    expect(isDebouncedCanceledError(new Error('请求已取消'))).toBe(true)
    expect(isDebouncedCanceledError({ name: 'DebouncedCanceledError' })).toBe(true)
    expect(isDebouncedCanceledError(new Error('offline'))).toBe(false)
    const crud = setup()
    await nextTick()
    listApi.mockRejectedValueOnce({ canceled: true, message: 'aborted' })
    await crud.fetchData()
    expect(crud.loading.value).toBe(false)
    expect(crud.error.value).toBeNull()
    expect(crud.data.value).toHaveLength(2)
  })
})

describe('工作台组件回归', () => {
  it('真实 ElTable 联动表头、拖拽列宽、选择与 Esc，刷新后保留失败行', async () => {
    vi.stubGlobal(
      'ResizeObserver',
      class {
        observe() {}
        unobserve() {}
        disconnect() {}
      }
    )
    const remove = vi.fn().mockResolvedValueOnce(undefined).mockRejectedValueOnce(new Error('busy'))
    const create = () =>
      useCrud({
        listApi,
        removeApi: remove,
        shortcuts: true,
        persistKey: 'linked',
        columnsFactory: () => [{ type: 'selection' as const }, { prop: 'id', label: 'ID' }]
      })
    let crud!: ReturnType<typeof create>
    const table = ref<{ elTableRef: TableInstance }>()
    const Page = defineComponent({
      setup() {
        crud = create()
        return () =>
          h('section', { class: 'art-page-view' }, [
            h(ArtTableHeader, { columns: crud.columnChecks.value, showSearchBar: true }),
            h(ArtTable, { ref: table, columns: crud.columns.value, data: crud.data.value })
          ])
      }
    })
    const host = mount(
      () => h(Page),
      (app) => {
        for (const widget of [
          ElTable,
          ElTableColumn,
          ElPagination,
          ElDropdown,
          ElDropdownMenu,
          ElDropdownItem,
          ElPopover,
          ElCheckbox
        ]) {
          app.component(widget.name!, widget)
        }
        app.component('ArtSvgIcon', { render: () => null })
      }
    )
    await nextTick()
    await nextTick()
    const buttons = host.querySelectorAll<HTMLElement>('.art-table-header .button')
    expect(buttons).toHaveLength(6)
    for (const button of buttons) expect(button.getAttribute('aria-label')).toBeTruthy()
    expect(buttons[1].getAttribute('aria-label')).toContain('(R)')
    expect(buttons[4].title).toContain('Enter')
    buttons[3].dispatchEvent(new KeyboardEvent('keydown', { key: 'Enter', bubbles: true }))
    await nextTick()
    expect(buttons[3].getAttribute('aria-label')).toContain('Esc')
    const escape = () =>
      buttons[3].dispatchEvent(
        new KeyboardEvent('keydown', { key: 'Escape', bubbles: true, cancelable: true })
      )
    escape()
    await nextTick()
    expect(buttons[3].getAttribute('aria-pressed')).toBe('false')
    const native = table.value!.elTableRef
    native.$emit('header-dragend', 212, 80, { property: 'id' }, new MouseEvent('mouseup'))
    await nextTick()
    expect(crud.columns.value[1].width).toBe(212)
    for (const row of crud.data.value) native.toggleRowSelection(row, true)
    expect(crud.selectedCount.value).toBe(2)
    await crud.handleBulkDelete()
    await nextTick()
    expect(native.getSelectionRows()).toEqual([{ id: 2 }])
    expect(crud.selectedCount.value).toBe(1)
    escape()
    expect(native.getSelectionRows()).toHaveLength(0)
    expect(crud.selectedCount.value).toBe(0)
  })

  it('390px 暗色英文下限制裁剪画布宽度并保留预览比例', async () => {
    vi.stubGlobal('innerWidth', 390)
    document.documentElement.classList.add('dark')
    try {
      const host = mount(() => h(ArtCutterImg, { isModal: true }))
      await nextTick()
      const trigger = host.querySelector<HTMLElement>('.print-preview')!
      expect(Number(trigger.getAttribute('boxWidth'))).toBe(310)
      const preview = host.querySelector<HTMLElement>('.preview-box')!
      expect(parseInt(preview.style.width)).toBeLessThan(310)
      expect(preview.style.aspectRatio).toContain('/')
      expect(host.querySelector('.download-btn')?.textContent).toContain(
        en.components.cutterImg.downloadImage
      )
    } finally {
      document.documentElement.classList.remove('dark')
    }
  })

  it('表格请求失败优先于筛空，清空筛选回到初始空态，加载中展示骨架', async () => {
    const errorMessage = ref('offline')
    const filters = ref(true)
    const loading = ref(false)
    const retry = vi.fn(() => {
      errorMessage.value = ''
    })
    const reset = vi.fn(() => {
      filters.value = false
    })
    const host = mount(
      () =>
        h(ArtTable, {
          data: [],
          errorMessage: errorMessage.value,
          hasActiveFilters: filters.value,
          loading: loading.value,
          onRetry: retry,
          onResetFilters: reset
        }),
      (app) => {
        app.component(
          'ElTable',
          defineComponent({
            setup(_, { slots }) {
              return () => h('div', slots.empty?.())
            }
          })
        )
        app.component('ElTableColumn', { render: () => null })
        app.component('ElPagination', { render: () => null })
      }
    )
    expect(host.textContent).toContain('offline')
    host.querySelector('button')!.click()
    await nextTick()
    expect(retry).toHaveBeenCalledOnce()
    expect(host.textContent).toContain(en.components.artTable.noMatches)
    host.querySelector('button')!.click()
    await nextTick()
    expect(reset).toHaveBeenCalledOnce()
    expect(host.textContent).toContain(en.components.artTable.emptyText)
    expect(host.querySelector('button')).toBeNull()
    loading.value = true
    await nextTick()
    expect(host.querySelector('[aria-busy=true]')).not.toBeNull()
  })

  it('选中项清空后仍能重试失败批次，执行中禁止重复点击', async () => {
    const count = ref(2)
    const busy = ref(false)
    const retry = vi.fn()
    const host = mount(() =>
      h(ArtBulkActionBar, {
        selectedCount: count.value,
        failedCount: 1,
        executing: busy.value,
        onClear: () => {
          count.value = 0
        },
        onRetry: retry
      })
    )
    host.querySelector<HTMLButtonElement>('.art-bulk-action-bar__clear')!.click()
    await nextTick()
    expect(count.value).toBe(0)
    expect(host.textContent).toContain('1 failed')
    host.querySelector('button')!.click()
    busy.value = true
    await nextTick()
    host.querySelector('button')!.click()
    expect(retry).toHaveBeenCalledOnce()
  })

  it.each(['data', 'isEmpty'])(
    '折线图进入空态 (%s) 后清除旧动画，恢复仅渲染新序列',
    async (mode) => {
      vi.useFakeTimers()
      const data = ref([
        { name: 'A', data: [1] },
        { name: 'B', data: [2] }
      ])
      const empty = ref(false)
      mount(() => h(ArtLineChart, { data: data.value, isEmpty: empty.value }))
      expect(vi.getTimerCount()).toBeGreaterThanOrEqual(3)
      if (mode === 'data') data.value = []
      else empty.value = true
      await nextTick()
      expect(vi.getTimerCount()).toBe(0)
      mocks.initChart.mockClear()
      await vi.advanceTimersByTimeAsync(2000)
      expect(mocks.initChart).not.toHaveBeenCalled()
      empty.value = false
      data.value = [{ name: 'C', data: [3] }]
      await nextTick()
      await vi.advanceTimersByTimeAsync(2000)
      expect(mocks.initChart).toHaveBeenCalledTimes(2)
      expect(mocks.initChart.mock.lastCall?.[0].series).toMatchObject([{ name: 'C', data: [3] }])
    }
  )

  it.each(['modelValue', 'imgUrl'])(
    '裁剪器 %s 外部清空移除预览、禁下载并作废预加载',
    async (prop) => {
      const images: Array<{ onload?: () => void }> = []
      vi.stubGlobal(
        'Image',
        class {
          onload?: () => void
          constructor() {
            images.push(this)
          }
        }
      )
      const url = ref('first.png')
      const host = mount(() => h(ArtCutterImg, { [prop]: url.value }))
      expect(host.querySelector('img')?.getAttribute('src')).toBe('first.png')
      host.querySelector<HTMLButtonElement>('.print-preview')!.click()
      await nextTick()
      expect(host.querySelector('img')?.getAttribute('src')).toBe('draft.png')
      url.value = ''
      await nextTick()
      images[0].onload?.()
      await nextTick()
      expect(mocks.openImage).not.toHaveBeenCalled()
      expect(host.querySelector('img')).toBeNull()
      expect(host.querySelector<HTMLButtonElement>('.download-btn')?.disabled).toBe(true)
      url.value = 'new.png'
      await nextTick()
      images[1].onload?.()
      await nextTick()
      expect(mocks.openImage).toHaveBeenCalledExactlyOnceWith(
        expect.objectContaining({ src: 'new.png' })
      )
    }
  )
})
