import { readFileSync } from 'node:fs'
import { parse } from '@vue/compiler-sfc'
import { describe, expect, it, vi } from 'vitest'
import { reactive, ref } from 'vue'
import ArtForm from '@/components/core/forms/art-form/index.vue'
import ArtBarChart from '@/components/core/charts/art-bar-chart/index.vue'
import ArtLineChart from '@/components/core/charts/art-line-chart/index.vue'
import { useTable } from '@/hooks/core/useTable'
import { useCrud } from '@/hooks/core/useCrud'
import en from '@/locales/langs/en.json'
import zh from '@/locales/langs/zh.json'
import { element, flush, mount, setup } from './c4Harness'

const chart = vi.hoisted(() => ({
  setOption: vi.fn(),
  clear: vi.fn(),
  dispose: vi.fn(),
  resize: vi.fn()
}))
vi.mock('@/plugins/echarts', () => ({
  echarts: { init: () => chart },
  graphic: { LinearGradient: class {} }
}))
vi.mock('@/locales', () => ({ $t: (key: string) => key }))
vi.mock('@/store/modules/setting', () => ({
  useSettingStore: () => reactive({ isDark: ref(false), menuOpen: ref(true), menuType: ref('t1') })
}))
vi.mock('@/utils/ui', () => ({ getCssVar: () => 'red', hexToRgba: () => 'red' }))

describe('ArtForm 的过滤与实际提交', () => {
  it('单日和日期范围在两条输出路径保留 Date，过滤空字段且不共享可变引用', async () => {
    const source = { day: new Date(0), range: [new Date(1), new Date(2)], empty: ' ', zero: 0 }
    const form = ref<{ getOutput(): Record<string, unknown> }>()
    const submit = vi.fn()
    mount(ArtForm, {
      ref: form,
      modelValue: source,
      onSubmit: submit,
      items: [
        { key: 'day', type: 'date', label: 't1' },
        { key: 'range', type: 'daterange', label: 't2', props: { type: 'daterange' } }
      ]
    })
    await flush()
    const filtered = form.value!.getOutput()
    element('button.submit-button').click()
    expect(submit).toHaveBeenCalledTimes(1)
    for (const output of [filtered, submit.mock.calls[0][0]]) {
      expect(output).toEqual({ day: new Date(0), range: [new Date(1), new Date(2)], zero: 0 })
      expect(output.day).toBeInstanceOf(Date)
      expect(output.day).not.toBe(source.day)
      for (const [i, date] of source.range.entries()) {
        expect(output.range[i]).toBeInstanceOf(Date)
        expect(output.range[i]).not.toBe(date)
      }
    }
    submit.mock.calls[0][0].range[0].setTime(3)
    expect(source.range[0].getTime()).toBe(1)
    expect(filtered.range).toEqual([new Date(1), new Date(2)])
  })
})

describe('useTable 末页删除与刷新', () => {
  const lastPage = { current: 3, size: 1, records: [{ id: 'r3' }], total: 3 }
  const empty = { ...lastPage, records: [], total: 2 }
  const previous = { ...empty, current: 2, records: [{ id: 'r2' }] }
  function makeTable() {
    const apiFn = vi
      .fn<
        ({ pageNum, pageSize }: { pageNum: number; pageSize: number }) => Promise<typeof lastPage>
      >()
      .mockResolvedValueOnce(lastPage)
    const onError = vi.fn()
    const table = setup(() =>
      useTable({
        core: {
          apiFn,
          immediate: false,
          apiParams: { pageNum: 3, pageSize: 1 },
          paginationKey: { current: 'pageNum', size: 'pageSize' }
        },
        transform: { responseAdapter: (page) => page },
        hooks: { onError }
      })
    )
    return { table, apiFn, onError }
  }

  it.each([false, true])(
    '刷新失败保留原页码、搜索参数与错误态，是否已发出回退请求 %s',
    async (fallback) => {
      const { table, apiFn, onError } = makeTable()
      await table.fetchData()
      expect(table.data.value).toEqual(lastPage.records)
      if (fallback) apiFn.mockResolvedValueOnce(empty)
      const failed = Promise.withResolvers<typeof lastPage>()
      apiFn.mockReturnValueOnce(failed.promise)
      const refreshing = table.refreshRemove()
      await flush()
      expect(table.loading.value).toBe(true)
      expect(table.pagination.current).toBe(fallback ? 2 : 3)
      failed.reject(new Error('t1'))
      await expect(refreshing).rejects.toMatchObject({ message: expect.stringContaining('t1') })
      expect(apiFn.mock.calls.map(([p]) => p.pageNum)).toEqual(fallback ? [3, 3, 2] : [3, 3])
      expect(table.pagination.current).toBe(3)
      expect(table.searchParams.pageNum).toBe(3)
      expect(table.error.value?.message).toContain('t1')
      expect(table.loading.value).toBe(false)
      expect(table.data.value).toEqual([])
      expect(onError).toHaveBeenCalledTimes(1)
      apiFn.mockResolvedValueOnce(empty).mockResolvedValueOnce(previous)
      await table.refreshRemove()
      expect(table.pagination.current).toBe(2)
      expect(table.searchParams.pageNum).toBe(2)
      expect(table.data.value).toEqual(previous.records)
      expect(table.error.value).toBeNull()
    }
  )

  it('回退页在途时用户另查第一页，迟到错误不得回滚新查询', async () => {
    const { table, apiFn, onError } = makeTable()
    await table.fetchData()
    const stale = Promise.withResolvers<typeof lastPage>()
    apiFn.mockResolvedValueOnce(empty).mockReturnValueOnce(stale.promise)
    const refreshing = table.refreshRemove()
    await flush()
    expect(table.pagination.current).toBe(2)
    const records = [{ id: 'r1' }]
    apiFn.mockResolvedValueOnce({ ...previous, current: 1, records })
    await table.getData()
    stale.reject(new Error('t1'))
    await refreshing
    expect(table.pagination.current).toBe(1)
    expect(table.searchParams.pageNum).toBe(1)
    expect(table.data.value).toEqual(records)
    expect(onError).not.toHaveBeenCalled()
    expect(table.error.value).toBeNull()
  })
})

describe('useCrud 对话框代次', () => {
  it.each(['成功', '失败'])('旧详情迟到%s不改变新弹窗的身份、内容与可提交状态', async (outcome) => {
    const old = Promise.withResolvers<{ name: string }>()
    const current = Promise.withResolvers<{ name: string }>()
    const detailApi = vi.fn().mockReturnValueOnce(old.promise).mockReturnValueOnce(current.promise)
    const crud = setup(() => useCrud({ listApi: async () => [], detailApi }))
    crud.showDialog('edit', { id: 'u1' })
    await flush()
    expect(crud.dialogVisible.value).toBe(true)
    crud.showDialog('edit', { id: 'u2' })
    expect(detailApi.mock.calls[0][1].aborted).toBe(true)
    expect(crud.detailLoading.value).toBe(true)
    expect(crud.canSubmit.value).toBe(false)
    current.resolve({ name: 'r2' })
    await flush()
    expect(crud.currentRow.value).toEqual({ id: 'u2', name: 'r2' })
    crud.currentRow.value.name = 'r3'
    if (outcome === '成功') old.resolve({ name: 'r1' })
    else old.reject(new Error('t1'))
    await flush()
    expect(crud.dialogVisible.value).toBe(true)
    expect(crud.dialogType.value).toBe('edit')
    expect(crud.currentRow.value).toEqual({ id: 'u2', name: 'r3' })
    expect(crud.detailStatus.value).toBe('ready')
    expect(crud.detailError.value).toBeNull()
    expect(crud.canSubmit.value).toBe(true)
    expect(crud.dialogDirty.value).toBe(true)
  })

  it('修改编辑行的顶层、数组和日期均不污染原行，旧保存完成不关闭新编辑框', async () => {
    const save = Promise.withResolvers<void>()
    const crud = setup(() => useCrud({ listApi: async () => [], saveApi: () => save.promise }))
    const row = { id: 'u1', name: 'r1', meta: { roles: ['r1'], day: new Date(0) } }
    crud.showDialog('edit', row)
    await flush()
    const draft = crud.currentRow.value as typeof row
    draft.name = 'r2'
    draft.meta.roles.push('r2')
    draft.meta.day.setTime(1)
    expect(row).toEqual({ id: 'u1', name: 'r1', meta: { roles: ['r1'], day: new Date(0) } })
    const request = crud.handleSubmit(draft)
    crud.showDialog('edit', { id: 'u2' })
    await flush()
    save.resolve()
    await request
    expect(crud.dialogVisible.value).toBe(true)
    expect(crud.currentRow.value).toEqual({ id: 'u2' })
    expect(crud.canSubmit.value).toBe(true)
  })
})

describe('真实图表组件与 useChart', () => {
  function visibleContainer() {
    vi.spyOn(HTMLElement.prototype, 'getBoundingClientRect').mockReturnValue(
      new DOMRect(0, 0, 300, 160)
    )
  }
  const series = () => chart.setOption.mock.calls.at(-1)?.[0].series

  it('全零正常绘制，清空时清图，重新赋零撤掉空态', async () => {
    visibleContainer()
    const props = reactive({ data: [0, 0] })
    const root = mount(ArtBarChart, props)
    await flush()
    expect(series()).toMatchObject([{ data: [0, 0] }])
    expect(root.textContent).not.toContain('common.noData')
    props.data = []
    await flush()
    expect(chart.clear).toHaveBeenCalledOnce()
    expect(root.textContent).toContain('common.noData')
    props.data = [0]
    await flush()
    expect(series()).toMatchObject([{ data: [0] }])
    expect(root.textContent).not.toContain('common.noData')
  })

  it('第一条为空、第二条为零时依然有数据，嵌套更新触发新序列', async () => {
    visibleContainer()
    const props = reactive({
      data: [
        { name: 'r1', data: [] as number[] },
        { name: 'r2', data: [0] }
      ]
    })
    const root = mount(ArtBarChart, props)
    await flush()
    expect(series()).toMatchObject(props.data)
    expect(root.textContent).not.toContain('common.noData')
    chart.setOption.mockClear()
    props.data[0].data.push(1)
    props.data[1].data[0] = 2
    await flush()
    expect(series()).toMatchObject([
      { name: 'r1', data: [1] },
      { name: 'r2', data: [2] }
    ])
    props.data.forEach((row) => {
      row.data = []
    })
    await flush()
    expect(root.textContent).toContain('common.noData')
  })

  it('折线图动画中切换多序列，旧定时器不得重放，切为空后也不重绘', async () => {
    visibleContainer()
    vi.useFakeTimers()
    try {
      const props = reactive({
        data: [
          { name: 'r1', data: [1] },
          { name: 'r2', data: [2] }
        ],
        animationDelay: 200
      })
      const root = mount(ArtLineChart, props)
      await vi.advanceTimersByTimeAsync(120)
      props.data = [
        { name: 'r3', data: [0] },
        { name: 'r4', data: [3] }
      ]
      await vi.advanceTimersByTimeAsync(2000)
      expect(series()).toMatchObject([
        { name: 'r3', data: [0] },
        { name: 'r4', data: [3] }
      ])
      props.data = [{ name: 'r1', data: [1] }]
      await vi.advanceTimersByTimeAsync(10)
      props.data = []
      await vi.advanceTimersByTimeAsync(0)
      chart.setOption.mockClear()
      await vi.advanceTimersByTimeAsync(2000)
      expect(chart.setOption).not.toHaveBeenCalled()
      expect(root.textContent).toContain('common.noData')
    } finally {
      vi.useRealTimers()
    }
  })
})

function keys(value: unknown, prefix = ''): string[] {
  if (!value || typeof value !== 'object') return [prefix]
  return Object.entries(value)
    .flatMap(([key, child]) => keys(child, prefix + '/' + key))
    .sort()
}

// HTMLTemplateElement 的插槽内容属于独立 DocumentFragment，普通选择器无法穿透。
function descendants(root: ParentNode): Element[] {
  return Array.from(root.querySelectorAll('*')).flatMap((el) =>
    el instanceof HTMLTemplateElement ? descendants(el.content) : [el]
  )
}

describe('语言与抽屉操作语义', () => {
  it('中英文键双向完全对称，英文包不含汉字', () => {
    expect(keys(en)).toEqual(keys(zh))
    expect(JSON.stringify(en).match(/\p{Script=Han}/gu) ?? []).toEqual([])
  })

  it.each([
    'src/views/system/user/modules/EffectivePermissionDrawer.vue',
    'src/views/system/log/shared/TraceTimelineDrawer.vue',
    'modules/track/views/shared/CohortUsersDrawer.vue'
  ])('%s 保持窄屏宽度、重试入口与 Enter / Space 激活语义', (path) => {
    const { descriptor } = parse(readFileSync(path, 'utf8'), { filename: path })
    const template = document.createElement('template')
    template.innerHTML = descriptor.template!.content
    const drawer = template.content.querySelector('eldrawer')!
    expect(drawer.getAttribute('size')).toMatch(/^min\(\d+px,\s*94vw\)$/)
    const actions = descendants(drawer).filter(
      (el) => el.hasAttribute('@click') || el.getAttribute('role') === 'button'
    )
    expect(actions.some((el) => el.getAttribute('@click') === 'load')).toBe(true)
    for (const action of actions) {
      // ElButton 默认渲染原生 button，自带两种按键激活语义。
      if (['button', 'elbutton'].includes(action.localName)) {
        expect(action.getAttribute('tag') ?? 'button').toBe('button')
        expect(action.hasAttribute(':tag')).toBe(false)
        expect(action.getAttribute('tabindex')).not.toBe('-1')
      } else {
        expect(action.getAttribute('role')).toBe('button')
        expect(action.getAttribute('tabindex')).toBe('0')
        const click = action.getAttribute('@click')
        expect(click).toBeTruthy()
        expect(action.getAttribute('@keydown.enter.prevent')).toBe(click)
        expect(action.getAttribute('@keydown.space.prevent')).toBe(click)
      }
    }
  })
})
