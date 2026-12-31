import { beforeEach, describe, expect, it, onTestFinished, vi } from 'vitest'
import { createApp, defineComponent, h, KeepAlive, nextTick, reactive, ref } from 'vue'
import { ElMessage, ElMessageBox } from 'element-plus'
import { useAsyncSession } from '@/hooks/core/useAsyncSession'
import { useEntityEditSession } from '@/hooks/core/useEntityEditSession'
import { useDangerousActionPlan } from '@/hooks/core/useDangerousActionPlan'
import { useCrud } from '@/hooks/core/useCrud'
import Workbench from '@/views/dashboard/console/index.vue'
import PermissionDrawer from '@/views/system/user/modules/EffectivePermissionDrawer.vue'
import TraceDrawer from '@/views/system/log/shared/TraceTimelineDrawer.vue'
import ModelPage from '../../../modules/ai/views/model/index.vue'
import en from '@/locales/langs/en.json'
import { element, flush, mount, setup } from './c4Harness'

const api = vi.hoisted(() => ({
  get: vi.fn(),
  post: vi.fn(),
  overview: vi.fn(),
  push: vi.fn()
}))
vi.mock('@/utils/http', () => ({ default: { get: api.get, post: api.post } }))
vi.mock('@/utils/http/error', () => ({ isHttpError: () => false, isNetworkError: () => false }))
vi.mock('@/utils/permission', () => ({ hasPerm: () => true }))
vi.mock('@/store/modules/user', () => ({ useUserStore: () => ({ info: {} }) }))
vi.mock('@/store/modules/setting', () => ({ useSettingStore: () => ({}) }))
vi.mock('@/router/modules/availability', () => ({ availableModules: () => ({}) }))
vi.mock('@/locales', () => ({ $t: (key: string) => key, default: { global: { te: () => false } } }))
vi.mock('@/plugins/echarts', () => ({
  echarts: { init: () => ({ setOption: vi.fn(), resize: vi.fn(), dispose: vi.fn() }) }
}))
vi.mock('@/views/dashboard/console/ChangelogCard.vue', () => ({ default: () => null }))
// 直接读取 KPI 收到的目标数值，避免把数字滚动动画的起点当作响应。
vi.mock('@/components/core/text-effect/art-count-to/index.vue', () => ({
  default: ({ target }: { target: number }) => String(target)
}))
vi.mock('@/api/workbench', () => ({
  fetchWorkbenchOverview: api.overview,
  fetchWorkbenchShortcuts: async () => null,
  saveWorkbenchShortcuts: vi.fn()
}))

beforeEach(() => {
  api.get.mockReset()
  api.post.mockReset()
  api.overview.mockReset()
})

describe('useAsyncSession 的请求身份', () => {
  it('后发 u2 先到，u1 的完成回调和数据都失效', async () => {
    const session = setup(() => useAsyncSession<string>())
    const first = Promise.withResolvers<string>()
    const second = Promise.withResolvers<string>()
    const apply = vi.fn()
    expect(session.status.value).toBe('idle')
    const load = vi.fn<(signal: AbortSignal) => Promise<string>>().mockReturnValue(first.promise)
    const a = session.run('u1', load, { onSuccess: apply })
    const b = session.run('u2', () => second.promise, { onSuccess: apply })
    expect(load.mock.calls[0][0].aborted).toBe(true)
    expect(session.status.value).toBe('loading')
    expect(session.stale.value).toBe(true)
    second.resolve('r2')
    expect(await b).toBe('r2')
    first.resolve('r1')
    expect(await a).toBeUndefined()
    expect(apply).toHaveBeenCalledExactlyOnceWith('r2')
    expect(session.targetKey.value).toBe('u2')
    expect(session.data.value).toBe('r2')
    expect(session.status.value).toBe('ready')
    expect(session.stale.value).toBe(false)
  })

  it('u1 → u2 → u1 以代次区分同一键，旧成功与旧失败均不得覆盖最新结果', async () => {
    const session = setup(() => useAsyncSession<string>())
    const first = Promise.withResolvers<string>()
    const middle = Promise.withResolvers<string>()
    const a = session.run('u1', () => first.promise)
    const b = session.run('u2', () => middle.promise)
    await session.run('u1', async () => 'r3')
    middle.reject(new Error('t2'))
    first.resolve('r1')
    expect(await Promise.all([a, b])).toEqual([undefined, undefined])
    expect(session.data.value).toBe('r3')
    expect(session.error.value).toBeNull()
    expect(session.status.value).toBe('ready')
  })

  it('切换即清除旧内容，失败只属于新身份，再次加载清除错误', async () => {
    const session = setup(() => useAsyncSession<string>())
    await session.run('u1', async () => 'r1')
    const pending = Promise.withResolvers<string>()
    const request = session.run('u2', () => pending.promise)
    expect(session.data.value).toBeNull()
    const failure = new Error('t1')
    pending.reject(failure)
    await request
    expect(session.status.value).toBe('error')
    expect(session.error.value).toBe(failure)
    expect(session.targetKey.value).toBe('u2')
    expect(session.data.value).toBeNull()
    await session.run('u2', async () => 'r2')
    expect(session.error.value).toBeNull()
    expect(session.data.value).toBe('r2')
  })

  it('同身份主动保留数据时刷新标记过期，重置后迟到失败不能恢复错误', async () => {
    const session = setup(() => useAsyncSession<string>())
    await session.run('u1', async () => 'r1')
    const pending = Promise.withResolvers<string>()
    const request = session.run('u1', () => pending.promise, { keepData: true })
    expect(session.status.value).toBe('loading')
    expect(session.data.value).toBe('r1')
    expect(session.stale.value).toBe(true)
    session.reset()
    pending.reject(new Error('t1'))
    expect(await request).toBeUndefined()
    expect(session.status.value).toBe('idle')
    expect(session.data.value).toBeNull()
    expect(session.targetKey.value).toBeNull()
    expect(session.error.value).toBeNull()
    expect(session.stale.value).toBe(false)
  })

  it.each(['失活', '卸载'])('%s 会中止信号并拒收无视取消的返回值', async (phase) => {
    const active = ref(true)
    let session!: ReturnType<typeof useAsyncSession<string>>
    const Child = defineComponent({
      setup() {
        session = useAsyncSession<string>()
        return () => null
      }
    })
    const app =
      phase === '卸载'
        ? createApp(Child)
        : createApp(() => h(KeepAlive, null, () => (active.value ? h(Child) : null)))
    app.mount(document.createElement('div'))
    onTestFinished(() => {
      if (phase === '失活') app.unmount()
    })
    const pending = Promise.withResolvers<string>()
    const load = vi.fn<(signal: AbortSignal) => Promise<string>>().mockReturnValue(pending.promise)
    const request = session.run('u1', load)
    if (phase === '卸载') app.unmount()
    else active.value = false
    await nextTick()
    expect(load.mock.calls[0][0].aborted).toBe(true)
    pending.resolve('r1')
    expect(await request).toBeUndefined()
    expect(session.status.value).toBe('idle')
    expect(session.data.value).toBeNull()
    expect(session.targetKey.value).toBe(phase === '失活' ? 'u1' : null)
    expect(session.stale.value).toBe(phase === '失活')
  })
})

describe('useEntityEditSession 的基线与提交', () => {
  const row = () => ({ roles: [{ id: 'r1' }], date: new Date(0) })
  const edit = () => setup(() => useEntityEditSession<string, ReturnType<typeof row>>())

  it('源对象与草稿的深层修改不会穿透基线，逐项还原后恢复干净', async () => {
    const session = edit()
    const source = row()
    await session.open('u1', async () => source)
    source.roles[0].id = 'r2'
    source.date.setTime(1)
    expect(session.baseline.value).toEqual(row())
    const draft = session.draft.value!
    expect(draft).toEqual(row())
    expect(session.isDirty.value).toBe(false)
    draft.roles[0].id = 'r3'
    expect(session.isDirty.value).toBe(true)
    draft.date = new Date(2)
    draft.roles[0].id = 'r1'
    expect(session.isDirty.value).toBe(true)
    draft.date = new Date(0)
    expect(session.isDirty.value).toBe(false)
    expect(session.baseline.value).toEqual(row())
  })

  it('同时提交只保存一次，成功以点击时快照为基线，保留在途编辑', async () => {
    const session = edit()
    await session.open('u1', async () => row())
    const pending = Promise.withResolvers<void>()
    const save = vi.fn(() => pending.promise)
    session.draft.value!.roles[0].id = 'r2'
    const request = session.submit(save)
    expect(session.status.value).toBe('submitting')
    expect(session.canSubmit.value).toBe(false)
    expect(await session.submit(save)).toBe(false)
    session.draft.value!.roles[0].id = 'r3'
    expect(save).toHaveBeenCalledExactlyOnceWith(
      { ...row(), roles: [{ id: 'r2' }] },
      'u1',
      expect.any(AbortSignal)
    )
    pending.resolve()
    expect(await request).toBe(true)
    expect(session.baseline.value?.roles[0].id).toBe('r2')
    expect(session.draft.value?.roles[0].id).toBe('r3')
    expect(session.isDirty.value).toBe(true)
    expect(session.canSubmit.value).toBe(true)
  })

  it('保存失败保留草稿，换实体立即清空并重建基线', async () => {
    const session = edit()
    await session.open('u1', async () => row())
    session.draft.value!.roles[0].id = 'r2'
    const failure = new Error('t1')
    expect(
      await session.submit(async () => {
        throw failure
      })
    ).toBe(false)
    expect(session.status.value).toBe('error')
    expect(session.error.value).toBe(failure)
    expect(session.baseline.value).toEqual(row())
    expect(session.draft.value?.roles[0].id).toBe('r2')
    expect(session.isDirty.value).toBe(true)
    const next = Promise.withResolvers<ReturnType<typeof row>>()
    const opening = session.open('u2', () => next.promise)
    expect(session.baseline.value).toBeNull()
    expect(session.draft.value).toBeNull()
    expect(session.canSubmit.value).toBe(false)
    expect(session.error.value).toBeNull()
    next.resolve({ ...row(), roles: [{ id: 'r3' }] })
    await opening
    expect(session.targetId.value).toBe('u2')
    expect(session.baseline.value?.roles[0].id).toBe('r3')
    expect(session.isDirty.value).toBe(false)
  })

  it('切换后旧保存完成不能替换新实体的基线', async () => {
    const session = edit()
    await session.open('u1', async () => row())
    const old = Promise.withResolvers<void>()
    const saving = session.submit(() => old.promise)
    await session.open('u2', async () => ({ ...row(), roles: [] }))
    old.resolve()
    expect(await saving).toBe(false)
    expect(session.baseline.value?.roles).toEqual([])
    expect(session.isDirty.value).toBe(false)
  })
})

describe('useDangerousActionPlan 与实际批量删除', () => {
  it('冻结嵌套选项，确认后更改原集合不改变执行内容，同一计划只消费一次', async () => {
    const selected = [{ user: { id: 'u1' } }]
    const plan = setup(() => useDangerousActionPlan<(typeof selected)[number]>())
    const snapshot = plan.prepare({ items: selected, targetLabel: 't1' })
    selected[0].user.id = 'u2'
    selected.length = 0
    expect(Object.isFrozen(snapshot.frozenItems)).toBe(true)
    expect(Object.isFrozen(snapshot.frozenItems[0].user)).toBe(true)
    const pending = Promise.withResolvers<void>()
    const run = vi.fn(() => pending.promise)
    const first = plan.execute(run, { context: snapshot })
    await plan.execute(run)
    pending.resolve()
    expect((await first).succeeded).toEqual([{ user: { id: 'u1' } }])
    await plan.execute(run)
    expect(run).toHaveBeenCalledTimes(1)
  })

  it('同名计划被替换时旧确认不能执行或消耗新计划', async () => {
    const plan = setup(() => useDangerousActionPlan<string>())
    const old = plan.prepare({ planId: 'k1', targetLabel: 't1', items: ['u1'] })
    const current = plan.prepare({ planId: 'k1', targetLabel: 't1', items: ['u2'] })
    const run = vi.fn()
    expect(await plan.execute(run, { context: old })).toEqual({
      succeeded: [],
      failed: [],
      skipped: ['u2']
    })
    expect(run).not.toHaveBeenCalled()
    expect((await plan.execute(run, { context: current })).succeeded).toEqual(['u2'])
    expect(run).toHaveBeenCalledExactlyOnceWith('u2', {
      planId: 'k1',
      targetLabel: 't1',
      seq: current.seq
    })
  })

  it('执行中取消跳过未调用的项目，确认前取消零调用', async () => {
    const plan = setup(() => useDangerousActionPlan<string>())
    const options = { items: ['u1', 'u2', 'u3'], targetLabel: 't1' }
    const first = Promise.withResolvers<void>()
    const run = vi.fn(() => first.promise)
    plan.prepare(options)
    plan.invalidate()
    await plan.execute(run)
    expect(run).not.toHaveBeenCalled()
    plan.prepare(options)
    const execution = plan.execute(run)
    plan.invalidate()
    first.resolve()
    expect(await execution).toEqual({ succeeded: ['u1'], failed: [], skipped: ['u2', 'u3'] })
    expect(run).toHaveBeenCalledTimes(1)
  })

  it('确认窗口期间换选不改变计划，真实重试入口只处理失败行', async () => {
    vi.spyOn(ElMessage, 'warning').mockReturnValue({ close: vi.fn() })
    vi.spyOn(ElMessage, 'success').mockReturnValue({ close: vi.fn() })
    const failure = new Error('t1')
    const remove = vi
      .fn()
      .mockResolvedValueOnce(undefined)
      .mockRejectedValueOnce(failure)
      .mockResolvedValue(undefined)
    const crud = setup(() => useCrud({ listApi: async () => [], removeApi: remove }))
    const rows = [{ id: 'u1' }, { id: 'u2' }, { id: 'u2' }]
    crud.handleSelectionChange(rows)
    const request = crud.handleBulkDelete()
    crud.handleSelectionChange([{ id: 'u3' }])
    expect(remove).not.toHaveBeenCalled()
    await flush()
    element('.el-message-box__btns button.el-button--primary').click()
    expect(await request).toEqual({
      succeeded: [rows[0]],
      failed: [{ item: rows[1], error: failure }],
      skipped: [rows[2]]
    })
    expect(await crud.retryFailedBulkDelete()).toEqual({
      succeeded: [rows[1]],
      failed: [],
      skipped: []
    })
    expect(remove.mock.calls).toEqual([['u1'], ['u2'], ['u2']])
    expect(crud.selectedRows.value).toEqual([{ id: 'u3' }])
  })

  it('用户取消确认不删除，也不进入重试队列', async () => {
    vi.spyOn(ElMessageBox, 'confirm').mockRejectedValue('cancel')
    const remove = vi.fn()
    const crud = setup(() => useCrud({ listApi: async () => [], removeApi: remove }))
    crud.handleSelectionChange([{ id: 'u1' }])
    await crud.handleBulkDelete()
    await crud.retryFailedBulkDelete()
    expect(remove).not.toHaveBeenCalled()
    expect(crud.bulkExecuting.value).toBe(false)
    expect(crud.selectedCount.value).toBe(1)
  })
})

describe('真实组件的请求与可见结果', () => {
  const dashboard = () => {
    vi.stubGlobal('storeToRefs', () => ({ isDark: ref(false) }))
    vi.stubGlobal('useRouter', () => ({ push: api.push, resolve: () => ({ matched: [] }) }))
    api.get.mockImplementation(({ url }: { url: string }) => {
      if (url.includes('notice')) return { records: [{ id: 'u1', title: 'r1' }] }
      return [{ taskId: 't1', flowName: 'r1', nodeName: 'r2' }]
    })
    return mount(Workbench)
  }

  it('工作台连续切换 7 → 30 → 7，旧窗口和第一次 7 天的结果均不覆盖最新 KPI', async () => {
    const loads = [7, 30, 7].map(() => Promise.withResolvers<unknown>())
    for (const load of loads) api.overview.mockReturnValueOnce(load.promise)
    const root = dashboard()
    await flush()
    for (const days of [30, 7]) {
      const labels = root.querySelectorAll<HTMLElement>('[data-test="activity-window"] label')
      const day = Array.from(labels).find((el) => el.textContent?.includes(String(days)))
      expect(day).toBeDefined()
      day!.click()
      await flush()
    }
    expect(api.overview.mock.calls.map(([days]) => days)).toEqual([7, 30, 7])
    const kpi = () => element('[data-test="kpi-tile-role"] .stat-count').textContent?.trim()
    loads[2].resolve({ activityDays: 7, roleCount: 3 })
    await flush()
    expect(kpi()).toBe('3')
    for (const index of [1, 0]) {
      loads[index].resolve({ activityDays: index ? 30 : 7, roleCount: index + 1 })
      await flush()
      expect(kpi()).toBe('3')
      expect(element('.trend-head .card-title').textContent).toContain('7')
    }
  })

  it('工作台待办与通知采用原生 button 语义、可聚焦且点击携带精确深链', async () => {
    api.overview.mockResolvedValue({ todoCount: 1 })
    dashboard()
    await flush()
    for (const [list, path, query] of [
      ['todo', '/system/flow-todo', { taskId: 't1' }],
      ['notice', '/system/my-notice', { noticeId: 'u1' }]
    ] as const) {
      const item = element('[data-test="' + list + '-list"] li > button[type="button"]')
      expect(item.closest('li')?.getAttribute('role')).toBeNull()
      expect(item.tabIndex).toBe(0)
      item.focus()
      expect(document.activeElement).toBe(item)
      item.click()
      expect(api.push).toHaveBeenCalledExactlyOnceWith({ path, query })
      api.push.mockClear()
    }
  })

  const permissions = (id: string, role: string) => ({
    username: id,
    userId: id,
    roles: [{ id: role, roleName: role, roleCode: role }],
    menus: [{ id: 1, name: role, sourceRoleNames: [role] }],
    permissions: [],
    dataScopes: [],
    apiScopes: []
  })
  it('权限透视 u1 → u2 旧成功迟到不覆盖，下一次失败也不遗留 u2 的授权', async () => {
    const old = Promise.withResolvers<unknown>()
    const failure = Promise.withResolvers<unknown>()
    api.get
      .mockReturnValueOnce(old.promise)
      .mockResolvedValueOnce(permissions('u2', 'r2'))
      .mockReturnValueOnce(failure.promise)
    const props = reactive({ modelValue: 'u1' })
    mount(PermissionDrawer, props)
    props.modelValue = 'u2'
    await flush()
    expect(element('.permission-body strong').textContent).toBe('u2')
    old.resolve(permissions('u1', 'r1'))
    await flush()
    expect(element('.permission-body').textContent).toContain('r2')
    expect(element('.permission-body').textContent).not.toContain('r1')
    props.modelValue = 'u1'
    await flush()
    expect(document.querySelector('.permission-body')).toBeNull()
    expect(element('.el-skeleton')).toBeTruthy()
    failure.reject(new Error('t1'))
    await flush()
    expect(element('.el-alert').textContent).toContain(en.common.session.loadFailed)
    expect(document.body.textContent).not.toContain('r2')
    expect(document.querySelector('.permission-body')).toBeNull()
    expect(api.get.mock.calls.map(([c]) => c.url)).toEqual(
      ['u1', 'u2', 'u1'].map((id) => '/api/system/user/' + id + '/effective-permissions')
    )
    api.get.mockResolvedValueOnce(permissions('u1', 'r1'))
    element('.el-alert button').click()
    await flush()
    expect(element('.permission-body strong').textContent).toBe('u1')
    expect(element('.permission-body').textContent).toContain('r1')
  })

  it('Trace 加载失败后可重试到空态，再换身份时只显示新事件', async () => {
    const first = Promise.withResolvers<unknown>()
    const retry = Promise.withResolvers<unknown>()
    api.get.mockReturnValueOnce(first.promise).mockReturnValueOnce(retry.promise)
    const props = reactive({ modelValue: 'tr1' })
    mount(TraceDrawer, props)
    await flush()
    expect(element('.el-skeleton')).toBeTruthy()
    first.reject(new Error('t1'))
    await flush()
    const button = element('.el-alert button')
    expect(button.textContent).toContain(en.common.session.retry)
    expect(button.tabIndex).toBe(0)
    button.click()
    await flush()
    expect(element('.el-skeleton')).toBeTruthy()
    const empty = {
      traceId: 'tr1',
      total: 0,
      allowedSources: ['api'],
      counts: { api: 0 },
      events: []
    }
    retry.resolve(empty)
    await flush()
    const emptyLabel = en.pages.system.logShared.traceEmpty
    expect(document.body.textContent).toContain(emptyLabel)
    expect(document.querySelector('.el-alert button')).toBeNull()
    api.get.mockResolvedValueOnce({
      ...empty,
      traceId: 'tr2',
      total: 1,
      counts: { api: 1 },
      events: [{ id: 1, source: 'api', title: 'r2', timestamp: '10:00' }]
    })
    props.modelValue = 'tr2'
    await flush()
    expect(element('article').textContent).toContain('r2')
    expect(document.body.textContent).not.toContain(emptyLabel)
    expect(api.get.mock.calls.map(([c]) => c.url)).toEqual(
      ['tr1', 'tr1', 'tr2'].map((id) => '/api/system/log/trace/' + id)
    )
  })

  it('Trace 切换 tr1 → tr2，迟到的时间线不得混入当前事件', async () => {
    const trace = (traceId: string, title: string) => ({
      traceId,
      total: 1,
      truncated: false,
      allowedSources: ['api'],
      counts: { api: 1 },
      events: [{ id: 1, source: 'api', title, timestamp: '10:00' }]
    })
    const old = Promise.withResolvers<unknown>()
    api.get.mockReturnValueOnce(old.promise).mockResolvedValueOnce(trace('tr2', 'r2'))
    const props = reactive({ modelValue: 'tr1' })
    mount(TraceDrawer, props)
    props.modelValue = 'tr2'
    await flush()
    expect(element('article').textContent).toContain('r2')
    old.resolve(trace('tr1', 'r1'))
    await flush()
    expect(api.get.mock.calls.map(([c]) => c.url)).toEqual([
      '/api/system/log/trace/tr1',
      '/api/system/log/trace/tr2'
    ])
    expect(document.querySelectorAll('article')).toHaveLength(1)
    expect(element('article').textContent).toContain('r2')
    expect(document.body.textContent).not.toContain('r1')
  })

  it('模型探活同一渲染帧双击只发一次，失败解锁后重试原行并更新可见状态', async () => {
    const first = Promise.withResolvers<unknown>()
    const retry = Promise.withResolvers<unknown>()
    api.get.mockResolvedValue({
      records: [{ id: 'k1', modelName: 'r1', activateFlag: 0 }],
      totalRow: 1
    })
    api.post.mockReturnValueOnce(first.promise).mockReturnValueOnce(retry.promise)
    mount(ModelPage)
    await flush()
    const button = element('.art-resource-card__footer button[data-gate-action="query"]')
    button.click()
    button.click()
    expect(api.post).toHaveBeenCalledTimes(1)
    await flush()
    expect(button.classList.contains('is-loading')).toBe(true)
    first.reject(new Error('t1'))
    await flush()
    expect(button.classList.contains('is-loading')).toBe(false)
    element('.ai-check-status button').click()
    await flush()
    expect(api.post.mock.calls.map(([c]) => [c.url, c.data])).toEqual([
      ['/api/system/ai/model/test', { id: 'k1' }],
      ['/api/system/ai/model/test', { id: 'k1' }]
    ])
    retry.resolve({ ok: true, latencyMs: 1, activateFlag: 1, checkedAt: '10:00' })
    await flush()
    expect(element('.ai-check-status').textContent).toContain(en.aiCheck.connected)
    expect(element('.art-resource-card__tags').textContent).toContain(en.aiModelList.activated)
    expect(document.querySelector('.ai-check-status button')).toBeNull()
  })
})
