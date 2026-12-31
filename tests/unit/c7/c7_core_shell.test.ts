import { afterEach, describe, expect, it, vi } from 'vitest'
import {
  computed,
  createApp,
  defineComponent,
  effectScope,
  h,
  nextTick,
  reactive,
  ref,
  type Component
} from 'vue'
import { ComponentLoader } from '@/router/core/ComponentLoader'
import { useCrud } from '@/hooks/core/useCrud'
import { withSetup } from '../helpers/withSetup'
import SettingItem from '@/components/core/layouts/art-settings-panel/widget/SettingItem.vue'
import ArtDragVerify from '@/components/core/forms/art-drag-verify/index.vue'
import ArtHelpDrawer from '@/components/core/layouts/art-help-drawer/index.vue'
import { getGlobalDirtyFormCount, useFormDirtyGuard } from '@/hooks/core/useFormDirtyGuard'
import { mergePersistedColumns, useTableColumnPersist } from '@/hooks/core/useTableColumnPersist'
import { createTabSyncClient } from '@/utils/sys/tab-sync'
import type { ColumnOption } from '@/types/component'

const api = vi.hoisted(() => ({
  on: vi.fn(),
  off: vi.fn(),
  route: vi.fn(),
  docs: vi.fn(),
  detail: vi.fn(),
  confirm: vi.fn(),
  get: vi.fn(),
  save: vi.fn().mockResolvedValue(undefined),
  reset: vi.fn().mockResolvedValue(undefined)
}))

vi.mock('@/api/table-column', () => ({
  fetchGetTableColumn: api.get,
  fetchSaveTableColumn: api.save,
  fetchResetTableColumn: api.reset
}))
vi.mock('@/api/help-doc', () => ({
  fetchHelpPageDocs: api.docs,
  fetchViewHelpDoc: api.detail
}))
vi.mock('@/utils/sys', () => ({ mittBus: { on: api.on, off: api.off } }))
vi.mock('@/components/core/others/art-empty-state/index.vue', () => ({ default: () => null }))
vi.mock('vue-router', async (original) => ({
  ...(await original<typeof import('vue-router')>()),
  useRoute: api.route
}))
vi.mock('element-plus', () => ({
  ElMessage: { success: vi.fn(), error: vi.fn() },
  ElMessageBox: { confirm: api.confirm }
}))
vi.mock('@/locales', () => ({ default: { global: {} }, $t: (key: string) => key }))
vi.mock('vue-i18n', () => ({ useI18n: () => ({ t: (key: string) => key }) }))

const cleanup: Array<() => void> = []
afterEach(() => {
  while (cleanup.length) cleanup.pop()?.()
  vi.useRealTimers()
  vi.restoreAllMocks()
  vi.clearAllMocks()
})

function deferred<T>() {
  let resolve!: (value: T) => void
  const promise = new Promise<T>((done) => {
    resolve = done
  })
  return { promise, resolve }
}

function scopeForTest() {
  const scope = effectScope()
  cleanup.push(() => scope.stop())
  return scope
}

function mount(view: Component, props: Record<string, unknown> = {}) {
  const host = document.createElement('div')
  const app = createApp(() => h(view, props))
  let change!: (value: unknown) => void
  const control = defineComponent({
    emits: ['change'],
    setup(_, { emit, slots }) {
      change = (value) => emit('change', value)
      return () => h('div', slots.default?.())
    }
  })
  for (const name of ['ElInputNumber', 'ElSelect', 'ElSwitch']) app.component(name, control)
  app.component('ElOption', {
    props: { label: String },
    setup: (props: { label?: string }) => () => h('span', props.label)
  })
  app.component('ArtSvgIcon', () => h('i'))
  app.mount(host)
  cleanup.push(() => app.unmount())
  return { host, change }
}

describe('ComponentLoader', () => {
  it('目录、文件及带后缀路径命中同一个懒加载器', () => {
    const loader = new ComponentLoader()
    expect(loader.load('/index')).toBe(loader.load('index/index.vue'))
    expect(loader.load('/index/')).toBe(loader.load('/index/index'))
    expect(loader.load('/outside/Iframe')).toBe(loader.load('outside/Iframe.vue'))
    expect(loader.loadLayout()).toBeTypeOf('function')
    expect(loader.loadIframe()).toBeTypeOf('function')
  })

  it('空路由保持空容器，缺失路由的内容作为普通文本渲染', async () => {
    const loader = new ComponentLoader()
    const error = vi.spyOn(console, 'error').mockImplementation(() => {})
    const empty = await loader.load('')()
    const missing = await loader.load('/<i>v1</i>')()
    expect(mount('default' in empty ? empty.default : empty).host.innerHTML).toBe('<div></div>')
    const { host } = mount('default' in missing ? missing.default : missing)
    expect(host.querySelector('.route-error')?.textContent).toContain('/<i>v1</i>')
    expect(host.querySelector('i')).toBeNull()
    expect(error).toHaveBeenCalledOnce()
  })
})

describe('SettingItem', () => {
  const base = { label: 'v1', key: 'k1', handler: 'h1' }

  it('数字只接受区间内的有限数，保留零值', () => {
    const onChange = vi.fn()
    const { change } = mount(SettingItem, {
      config: { ...base, type: 'input-number', min: 0, max: 2 },
      modelValue: 1,
      onChange
    })
    for (const value of [undefined, null, '', NaN, Infinity, -1, 3, 0, 2]) change(value)
    expect(onChange.mock.calls).toEqual([[0], [2]])
  })

  it('开关不把字符串当成布尔值', () => {
    const onChange = vi.fn()
    const { change } = mount(SettingItem, {
      config: { ...base, type: 'switch' },
      modelValue: true,
      onChange
    })
    change('0')
    change(false)
    expect(onChange.mock.calls).toEqual([[false]])
  })

  it('动态选项刷新后拒绝旧值，允许空字符串选项', async () => {
    const value = ref('v1')
    const options = computed(() => [{ label: 's1', value: value.value }])
    const onChange = vi.fn()
    const { change, host } = mount(SettingItem, {
      config: { ...base, type: 'select', options },
      modelValue: 'v1',
      onChange
    })
    expect(host.textContent).toContain('s1')
    change('v1')
    value.value = ''
    await nextTick()
    change('v1')
    change('')
    expect(onChange.mock.calls).toEqual([['v1'], ['']])
  })
})

describe('useTableColumnPersist', () => {
  it('标识规范化后遵守首字符、字符集和 128 字符上限', () => {
    const longest = 't' + '1'.repeat(127)
    for (const key of ['t', 'T1_s-2', longest, longest + '1', '_s', 's/1', '']) {
      setup(key).scope.stop()
    }
    expect(api.get.mock.calls.map(([key]) => key)).toEqual(['t', 'T1_s-2', longest])
  })

  it('离线保存失败不更新基线，离开时可重试最后一次修改', async () => {
    vi.useFakeTimers()
    const warning = vi.spyOn(console, 'warn').mockImplementation(() => {})
    api.get.mockRejectedValueOnce(new Error('s1'))
    api.save.mockRejectedValueOnce(new Error('s2'))
    const { columns, scope } = setup()
    await nextTick()
    expect(columns.value[0].width).toBe(120)
    columns.value[0].width = 170
    await vi.advanceTimersByTimeAsync(20)
    expect(warning).toHaveBeenCalledTimes(2)
    scope.stop()
    expect(api.save).toHaveBeenCalledTimes(2)
    expect(api.save.mock.calls[1]).toEqual(api.save.mock.calls[0])
  })

  it.each(['卸载', '防抖'])('重置失败后保留待保存列宽并通过%s写回一次', async (mode) => {
    vi.useFakeTimers()
    const { columns, scope, resetToDefault } = setup()
    await nextTick()
    columns.value[0].width = 150
    await vi.advanceTimersByTimeAsync(20)
    expect(api.save).toHaveBeenCalledOnce()
    columns.value[0].width = 190
    await nextTick()
    api.reset.mockRejectedValueOnce(new Error('v1'))
    await expect(resetToDefault()).rejects.toThrow('v1')
    expect(columns.value[0].width).toBe(190)
    expect(api.save).toHaveBeenCalledOnce()
    if (mode === '防抖') await vi.advanceTimersByTimeAsync(20)
    scope.stop()
    await vi.runAllTimersAsync()
    expect(api.save).toHaveBeenCalledTimes(2)
    expect(JSON.parse(api.save.mock.calls[1][1])).toEqual([
      { key: 'k1', visible: true, width: 190 }
    ])
  })

  it.each([true, false])('卸载时仍在重置，仅失败才补存原调整，成功 = %s', async (success) => {
    const pending = Promise.withResolvers<void>()
    api.reset.mockReturnValueOnce(pending.promise)
    const { columns, scope, resetToDefault } = setup()
    await nextTick()
    columns.value[0].width = 190
    const reset = resetToDefault()
    scope.stop()
    expect(api.save).not.toHaveBeenCalled()
    if (success) {
      pending.resolve()
      await reset
      expect(api.save).not.toHaveBeenCalled()
    } else {
      pending.reject(new Error('v1'))
      await expect(reset).rejects.toThrow('v1')
      expect(api.save).toHaveBeenCalledOnce()
      expect(JSON.parse(api.save.mock.calls[0][1])[0].width).toBe(190)
    }
  })

  it('恢复默认必须排在已发出的保存之后，旧写入不能覆盖恢复', async () => {
    vi.useFakeTimers()
    const write = deferred<void>()
    api.save.mockReturnValueOnce(write.promise)
    const { columns, resetToDefault } = setup()
    await nextTick()
    columns.value[0].width = 180
    await vi.advanceTimersByTimeAsync(20)
    expect(api.save).toHaveBeenCalledOnce()
    const reset = resetToDefault()
    expect(api.reset).not.toHaveBeenCalled()
    write.resolve()
    await reset
    expect(api.reset).toHaveBeenCalledOnce()
    expect(columns.value[0].width).toBe(120)
  })

  it('损坏的宽度不进入渲染配置，合法 px 宽度不低于出厂最小值', () => {
    const factory = [{ prop: 'k1', width: 130, minWidth: 120 }]
    for (const width of [NaN, Infinity, 0, -2, '0px', 'v1', '10px', '']) {
      const [col] = mergePersistedColumns([{ key: 'k1', visible: true, width }], factory)
      expect(col.width).toBe(130)
    }
  })
  const factory = (): ColumnOption[] => [{ prop: 'k1', visible: true, width: 120 }]
  function setup(tableKey = 't1') {
    const columns = ref<ColumnOption[]>(factory())
    const scope = scopeForTest()
    const setColumns = vi.fn((next: ColumnOption[]) => {
      columns.value = next
    })
    const result = scope.run(() =>
      useTableColumnPersist({
        tableKey,
        columnChecks: columns,
        columnsFactory: factory,
        setColumns,
        resetColumns: () => setColumns(factory()),
        debounce: 10
      })
    )!
    return { ...result, columns, setColumns, scope }
  }

  it('固定区、重复列、非法宽度及出厂最小宽度', () => {
    const result = mergePersistedColumns(
      [
        { key: 'k2', visible: false, width: -1 },
        { key: 'k2', visible: true, width: 500 },
        { key: 'k1', visible: true, width: '10px' }
      ],
      [...factory(), { prop: 'k2', fixed: 'right', width: 80 }, { prop: 'k3', fixed: true }]
    )
    expect(result.map((col) => col.prop)).toEqual(['k3', 'k1', 'k2'])
    expect(result[1].width).toBe(120)
    expect(result[2]).toMatchObject({ visible: false, checked: false, width: 80 })
  })

  it('加载未返回就离开，仍保存本轮调整一次，迟到的响应无效', async () => {
    const pending = deferred<{ configJson: string }>()
    api.get.mockReturnValueOnce(pending.promise)
    const { columns, scope, setColumns } = setup()
    columns.value[0].width = 180
    scope.stop()
    pending.resolve({ configJson: '[{"key":"k1","visible":false}]' })
    await nextTick()
    expect(setColumns).not.toHaveBeenCalled()
    expect(api.save).toHaveBeenCalledExactlyOnceWith(
      't1',
      JSON.stringify([{ key: 'k1', visible: true, width: 180 }])
    )
  })

  it('跳过损坏的记录，正常列仍能恢复且不回写', async () => {
    api.get.mockResolvedValueOnce({
      configJson: '[null,{"key":"k1","visible":"v1"},{"key":"k1","visible":false}]'
    })
    const { columns, scope } = setup()
    await nextTick()
    expect(columns.value[0].visible).toBe(false)
    scope.stop()
    expect(api.save).not.toHaveBeenCalled()
  })

  it('无效列宽和还原到初始状态均不产生保存请求', async () => {
    vi.useFakeTimers()
    const { onHeaderDragend, setColumns } = setup()
    await nextTick()
    for (const width of [0, -1, NaN, Infinity]) onHeaderDragend(width, 120, { property: 'k1' })
    expect(setColumns).not.toHaveBeenCalled()
    onHeaderDragend(140, 120, { property: 'k1' })
    await nextTick()
    onHeaderDragend(120, 140, { property: 'k1' })
    await vi.advanceTimersByTimeAsync(20)
    expect(api.save).not.toHaveBeenCalled()
  })

  it('不合法的表格标识只允许本地恢复', async () => {
    const { resetToDefault, scope, setColumns } = setup('1s')
    await resetToDefault()
    scope.stop()
    expect(setColumns).toHaveBeenCalledOnce()
    expect(api.get).not.toHaveBeenCalled()
    expect(api.save).not.toHaveBeenCalled()
    expect(api.reset).not.toHaveBeenCalled()
  })
})

describe('useFormDirtyGuard', () => {
  it('停用后重新打开同内容的表单不能继承上次确认', async () => {
    const enabled = ref(true)
    const model = ref('s1')
    const guard = scopeForTest().run(() => useFormDirtyGuard(model, { enabled }))!
    model.value = 's2'
    const pending = deferred<void>()
    api.confirm.mockReturnValueOnce(pending.promise)
    const close = guard.confirmDiscard()
    enabled.value = false
    enabled.value = true
    pending.resolve()
    expect(await close).toBe(false)
    expect(guard.isDirty.value).toBe(true)
  })
  function setup() {
    const scope = scopeForTest()
    const model = ref('s1')
    const guard = scope.run(() => useFormDirtyGuard(model))!
    model.value = 's2'
    return { scope, model, guard }
  }

  it('销毁后不执行等待中的关闭，也不会因迟到的 markClean 重新注册', async () => {
    const remove = vi.spyOn(window, 'removeEventListener')
    const { guard, scope } = setup()
    const pending = deferred<void>()
    api.confirm.mockReturnValueOnce(pending.promise)
    const done = vi.fn()
    const close = guard.beforeClose(done)
    expect(getGlobalDirtyFormCount()).toBe(1)
    scope.stop()
    pending.resolve()
    await close
    guard.markClean('s3')
    expect(done).not.toHaveBeenCalled()
    expect(remove).toHaveBeenCalledWith('beforeunload', expect.any(Function))
    expect(getGlobalDirtyFormCount()).toBe(0)
  })

  it('确认框只打开一次，确认期间继续编辑不会被丢弃', async () => {
    const { guard, model } = setup()
    const pending = deferred<void>()
    api.confirm.mockReturnValueOnce(pending.promise)
    const done = vi.fn()
    const close = guard.beforeClose(done)
    await guard.beforeClose(done)
    model.value = 's3'
    pending.resolve()
    await close
    expect(api.confirm).toHaveBeenCalledOnce()
    expect(done).not.toHaveBeenCalled()
    expect(guard.isDirty.value).toBe(true)
  })

  it('新记录即便内容相同也不复用上次确认', async () => {
    const { guard } = setup()
    const done = vi.fn()
    const close = guard.beforeClose(done)
    guard.markClean('s3')
    await close
    expect(done).not.toHaveBeenCalled()
  })
})

describe('useCrud 翻页', () => {
  const emptyList = async ({ pageNum = 1, pageSize = 20 }: PageQuery & { q?: string }) => ({
    records: [],
    totalRow: 0,
    pageNumber: pageNum,
    pageSize
  })

  it('卸载后已发起的慢查询即使正常返回也不能回写', async () => {
    const pending = deferred<{
      records: { id: number }[]
      totalRow: number
      pageNumber: number
      pageSize: number
    }>()
    const listApi = vi.fn(() => pending.promise)
    const { result, app } = withSetup(() => useCrud({ listApi }))
    expect(listApi).toHaveBeenCalledOnce()
    app.unmount()
    expect(result.loading.value).toBe(false)
    pending.resolve({ records: [{ id: 1 }], totalRow: 1, pageNumber: 1, pageSize: 20 })
    await pending.promise
    await nextTick()
    expect(result.data.value).toEqual([])
    expect(result.pagination.total).toBe(0)
  })

  it('直接刷新应取代早先排队的筛选', async () => {
    vi.useFakeTimers()
    const listApi = vi.fn(emptyList)
    const { result, app } = withSetup(() => useCrud({ listApi }))
    cleanup.push(() => app.unmount())
    await vi.advanceTimersByTimeAsync(1)
    const old = result.getDataDebounced({ q: 's1' }).catch(() => 'cancelled')
    await result.fetchData({ q: 's2' })
    await vi.advanceTimersByTimeAsync(500)
    expect(await old).toBe('cancelled')
    expect(listApi).toHaveBeenCalledTimes(2)
    expect(listApi.mock.calls.at(-1)?.[0]).toMatchObject({ q: 's2' })
  })

  it('变更每页条数取消待执行筛选，旧页迟到且忽略 abort 也不能回写', async () => {
    const page = (id: number, size: number) => ({
      records: [{ id }],
      totalRow: 80,
      pageNumber: id,
      pageSize: size
    })
    const slow = deferred<ReturnType<typeof page>>()
    const listApi = vi.fn(
      ({ pageNum, pageSize }: { pageNum: number; pageSize: number; q?: string }) =>
        pageNum === 2 ? slow.promise : Promise.resolve(page(pageNum, pageSize))
    )
    const { result, app } = withSetup(() => useCrud({ listApi }))
    cleanup.push(() => app.unmount())
    await vi.waitFor(() => expect(result.data.value).toEqual([{ id: 1 }]))
    const old = result.handleCurrentChange(2)
    const pending = result.getDataDebounced({ q: 's1' }).catch(() => 'cancelled')
    await result.handleSizeChange(40)
    expect(await pending).toBe('cancelled')
    slow.resolve(page(2, 20))
    await old
    expect(result.pagination).toMatchObject({ current: 1, size: 40 })
    expect(result.data.value).toEqual([{ id: 1 }])
    expect(listApi).toHaveBeenCalledTimes(3)
  })

  it('替换筛选废弃旧防抖任务，卸载后迟到回调不能再请求或改页', async () => {
    vi.useFakeTimers()
    const listApi = vi.fn(emptyList)
    const { result, app } = withSetup(() => useCrud({ listApi }))
    await vi.advanceTimersByTimeAsync(1)
    const pending = result.getDataDebounced({ q: 's1' }).catch(() => 'cancelled')
    result.replaceSearchParams({ q: 's2' })
    await vi.advanceTimersByTimeAsync(500)
    const status = await pending
    app.unmount()
    await result.handleCurrentChange(2)
    await result.handleSizeChange(40)
    await result.refreshData()
    expect(status).toBe('cancelled')
    expect(listApi).toHaveBeenCalledOnce()
    expect(result.pagination).toMatchObject({ current: 1, size: 20 })
  })

  it('连续翻两页时以后一次为准，同页请求去重，旧结果不能覆盖新页', async () => {
    const page = (id: number) => ({
      records: [{ id }],
      totalRow: 60,
      pageNumber: id,
      pageSize: 20
    })
    const slow = deferred<ReturnType<typeof page>>()
    const listApi = vi.fn(({ pageNum }: Record<string, number>) =>
      pageNum === 2 ? slow.promise : Promise.resolve(page(pageNum))
    )
    const { result, app } = withSetup(() => useCrud({ listApi }))
    cleanup.push(() => app.unmount())
    await vi.waitFor(() => expect(result.data.value).toEqual([{ id: 1 }]))
    await result.handleCurrentChange(NaN)
    await result.handleSizeChange(1.5)
    const second = result.handleCurrentChange(2)
    const third = result.handleCurrentChange(3)
    await result.handleCurrentChange(3)
    slow.resolve(page(2))
    await Promise.all([second, third])
    expect(listApi).toHaveBeenCalledTimes(3)
    expect(result.pagination.current).toBe(3)
    expect(result.data.value).toEqual([{ id: 3 }])
  })
})

describe('核心组件与跨标签事件', () => {
  it('多指拖拽只认最初按下的手指，抬起时不能使用其他手指的坐标', () => {
    const onPassCallback = vi.fn()
    const { host } = mount(ArtDragVerify, { width: 200, value: false, onPassCallback })
    const handle = host.querySelector<HTMLElement>('.dv_handler')!
    const finger = (identifier: number, pageX: number) => ({ identifier, pageX })
    type Finger = ReturnType<typeof finger>
    const fire = (name: string, touches: Finger[], changedTouches: Finger[]) =>
      handle.dispatchEvent(
        Object.assign(new Event(name, { bubbles: true }), { touches, changedTouches })
      )
    const a = finger(1, 0)
    const b = finger(2, 190)
    fire('touchstart', [a], [a])
    fire('touchmove', [b, finger(1, 30)], [b])
    expect(handle.style.left).toBe('30px')
    fire('touchend', [b], [finger(1, 30)])
    expect(onPassCallback).not.toHaveBeenCalled()
    expect(handle.style.left).toBe('0px')
    fire('touchstart', [a], [a])
    fire('touchend', [], [finger(1, 190)])
    expect(onPassCallback).toHaveBeenCalledOnce()
  })

  it('帮助抽屉切换页面后忽略旧详情，卸载时移除原监听', async () => {
    const route = reactive({ path: '/r1' })
    api.route.mockReturnValueOnce(route)
    api.docs
      .mockResolvedValueOnce([{ id: 1, title: 's1' }])
      .mockResolvedValueOnce([{ id: 2, title: 's2' }])
    const pending = deferred<{ title: string }>()
    api.detail.mockReturnValueOnce(pending.promise)
    const host = document.createElement('div')
    const app = createApp(ArtHelpDrawer)
    app.config.globalProperties.$t = (key: string) => key
    app.component(
      'ElDrawer',
      defineComponent({
        setup(_, { slots }) {
          return () => h('div', slots.default?.())
        }
      })
    )
    for (const name of ['ElButton', 'ElInput', 'ArtSvgIcon']) app.component(name, () => null)
    app.directive('loading', {})
    app.directive('safe-html', {})
    app.mount(host)
    const open = api.on.mock.calls[0][1]
    try {
      open()
      await vi.waitFor(() => expect(host.textContent).toContain('s1'))
      host.querySelector<HTMLElement>('.help-item')!.click()
      expect(api.detail).toHaveBeenCalledWith(1)
      route.path = '/r2'
      await vi.waitFor(() => expect(host.textContent).toContain('s2'))
      pending.resolve({ title: 's1' })
      await pending.promise
      await nextTick()
      expect(host.textContent).toContain('s2')
      expect(host.querySelector('.help-detail')).toBeNull()
    } finally {
      app.unmount()
    }
    expect(api.off).toHaveBeenCalledWith('openHelp', open)
  })

  it('拖拽起点可以为 0，取消触摸后不会再触发通过', async () => {
    const onPassCallback = vi.fn()
    const { host } = mount(ArtDragVerify, { width: 200, value: false, onPassCallback })
    const handle = host.querySelector<HTMLElement>('.dv_handler')!
    const fire = (type: string, clientX: number) =>
      handle.dispatchEvent(new MouseEvent(type, { clientX, bubbles: true }))
    fire('mousedown', 0)
    fire('mousemove', 50)
    expect(handle.style.left).toBe('50px')
    handle.dispatchEvent(new Event('touchcancel', { bubbles: true }))
    fire('mouseup', 190)
    await nextTick()
    expect(handle.style.left).toBe('0px')
    expect(onPassCallback).not.toHaveBeenCalled()
  })

  it('正常与降级标签双向同步，双通道对同一消息只派发一次', () => {
    type Listener = (event: MessageEvent<unknown>) => void
    const listeners = new Set<Listener>()
    class Channel {
      addEventListener(_: 'message', listener: Listener) {
        listeners.add(listener)
      }
      removeEventListener(_: 'message', listener: Listener) {
        listeners.delete(listener)
      }
      close = vi.fn()
      postMessage(data: unknown) {
        listeners.forEach((listener) => listener(new MessageEvent('message', { data })))
      }
    }
    class Unavailable extends Channel {
      constructor() {
        super()
        throw new Error('v1')
      }
    }
    const storage: Storage = {
      length: 0,
      clear: vi.fn(),
      getItem: vi.fn(),
      key: vi.fn(),
      removeItem: vi.fn(),
      setItem(key, newValue) {
        window.dispatchEvent(new StorageEvent('storage', { key, newValue }))
      }
    }
    const client = (senderId: string, broadcastChannelCtor: typeof Channel) => {
      const tab = createTabSyncClient({
        senderId,
        broadcastChannelCtor,
        storage,
        eventTarget: window,
        storageKey: 'k1'
      })
      cleanup.push(() => tab.dispose())
      return tab
    }
    const normal = client('s1', Channel)
    const fallback = client('s2', Unavailable)
    const onNormal = vi.fn()
    const onFallback = vi.fn()
    const off = normal.subscribe(onNormal)
    fallback.subscribe(onFallback)
    expect(normal.transport).toBe('broadcast')
    expect(fallback.transport).toBe('storage')
    fallback.broadcast('LOGOUT')
    expect(onNormal).toHaveBeenCalledExactlyOnceWith(expect.objectContaining({ type: 'LOGOUT' }))
    expect(onFallback).not.toHaveBeenCalled()
    normal.broadcast('LANGUAGE_CHANGED', { language: 'v1' })
    expect(onFallback).toHaveBeenCalledOnce()
    expect(onNormal).toHaveBeenCalledOnce()

    const peer = client('s3', Channel)
    vi.spyOn(Date, 'now').mockReturnValue(1)
    peer.broadcast('LOGOUT')
    peer.broadcast('LOGOUT')
    expect(onNormal).toHaveBeenCalledTimes(3)
    expect(onFallback).toHaveBeenCalledTimes(3)
    off()
    fallback.broadcast('LOGOUT')
    peer.broadcast('LOGOUT')
    expect(onNormal).toHaveBeenCalledTimes(3)
  })

  it('跨标签去重只保留最近 256 条，淘汰最旧消息且不同来源互不影响', () => {
    const client = createTabSyncClient({
      broadcastChannelCtor: null,
      storageKey: 'k1',
      senderId: 's1'
    })
    cleanup.push(() => client.dispose())
    const receive = vi.fn()
    client.subscribe(receive)
    const send = (id: number, senderId = 's2') => {
      const data = { type: 'LOGOUT', senderId, timestamp: 1, messageId: String(id) }
      window.dispatchEvent(
        new StorageEvent('storage', { key: 'k1', newValue: JSON.stringify(data) })
      )
    }
    for (let id = 0; id < 256; id++) send(id)
    send(0)
    expect(receive).toHaveBeenCalledTimes(256)
    send(256)
    send(255)
    expect(receive).toHaveBeenCalledTimes(257)
    send(0)
    expect(receive).toHaveBeenCalledTimes(258)
    send(0, 's3')
    expect(receive).toHaveBeenCalledTimes(259)
  })

  it('通道构造失败时回退到 storage，最后一个订阅释放后停止派发', () => {
    class Unavailable {
      constructor() {
        throw new Error('v1')
      }
      addEventListener = vi.fn()
      removeEventListener = vi.fn()
      close = vi.fn()
      postMessage = vi.fn()
    }
    const client = createTabSyncClient({
      broadcastChannelCtor: Unavailable,
      storageKey: 'k1',
      senderId: 's1',
      eventTarget: window
    })
    cleanup.push(() => client.dispose())
    const handler = vi.fn()
    const unsubscribe = client.subscribe(handler)
    expect(client.transport).toBe('storage')
    const event = new StorageEvent('storage', {
      key: 'k1',
      newValue: JSON.stringify({ type: 'LOGOUT', senderId: 's2', timestamp: 1 })
    })
    window.dispatchEvent(event)
    unsubscribe()
    window.dispatchEvent(event)
    expect(handler).toHaveBeenCalledOnce()
  })
})
