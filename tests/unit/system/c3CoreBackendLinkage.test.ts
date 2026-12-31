import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import * as vue from 'vue'
import ElementPlus, { ElMessageBox } from 'element-plus'
import { createI18n } from 'vue-i18n'
import en from '@/locales/langs/en.json'
import PermissionDrawer from '@/views/system/user/modules/EffectivePermissionDrawer.vue'
import TraceDrawer from '@/views/system/log/shared/TraceTimelineDrawer.vue'
import ConsolePage from '@/views/dashboard/console/index.vue'
import FlowTodo from '@/views/system/flow-todo/index.vue'
import MyNotice from '@/views/system/my-notice/index.vue'
import Job from '@/views/system/job/index.vue'

const http = vi.hoisted(() => ({ get: vi.fn(), post: vi.fn() }))
const router = vi.hoisted(() => ({
  push: vi.fn(),
  replace: vi.fn(),
  resolve: () => ({ matched: [] })
}))
const route = vue.reactive({ path: '', query: {} as Record<string, string>, hash: '' })
vi.mock('@/utils/http', () => ({ default: http }))
vi.mock('@/locales', () => ({ default: { global: { te: () => false } }, $t: (key: string) => key }))
vi.mock('vue-router', () => ({ useRoute: () => route, useRouter: () => router }))
vi.mock('@/store/modules/user', () => ({ useUserStore: () => ({ info: {} }) }))
vi.mock('@/store/modules/setting', () => ({ useSettingStore: () => ({}) }))
vi.mock('@/store/modules/dict', () => ({
  useDictStore: () => ({ ensure: vi.fn(), getItem: vi.fn() })
}))
vi.mock('@/router/modules/availability', () => ({ availableModules: () => ({}) }))
vi.mock('@/plugins/echarts', () => ({
  echarts: { init: () => ({ setOption: vi.fn(), resize: vi.fn(), dispose: vi.fn() }) }
}))
vi.mock('@/views/dashboard/console/ChangelogCard.vue', () => ({ default: () => null }))
vi.mock('@/components/core/text-effect/art-count-to/index.vue', () => ({
  default: ({ target }: { target: number }) => String(target)
}))
vi.mock('@/components/core/forms/art-button-more/index.vue', () => ({ default: () => null }))
vi.mock('@/components/core/base/art-dict-tag/index.vue', () => ({ default: () => null }))
vi.mock('@/components/core/others/art-empty-state/index.vue', () => ({
  default: ({ description }: { description: string }) => description
}))
vi.mock('@/hooks', () => ({ useUserSelectSearch: () => ({}) }))
vi.mock('@/utils/permission', () => ({ hasPerm: () => true }))
vi.mock('@/utils/http/error', () => ({ isNoAnswerYet: () => false }))
vi.mock('@/hooks/core/useTable', () => ({
  useTable: () => ({ data: vue.ref([]), searchParams: {} })
}))

const labels = en.pages.system
const batch = '/api/system/flow/task/batch-actions'
const todos = '/api/system/flow/my-todo'
const overview = '/api/system/workbench/overview'
const cron = '/api/system/job/cron-preview'
const calls = (url: string) => http.get.mock.calls.filter(([config]) => config.url === url)
const text = () => document.body.textContent ?? ''
const flush = async () => {
  for (let i = 0; i < 6; i++) await vue.nextTick()
}
const click = async (selector: string, label?: string) => {
  const el = Array.from(document.querySelectorAll<HTMLElement>(selector)).find(
    (node) => !label || node.textContent?.includes(label)
  )
  expect(el, selector + ' ' + (label ?? '')).toBeDefined()
  el!.click()
  await flush()
}
let app: vue.App
function mount<T>(component: vue.Component, props: Record<string, unknown> = {}) {
  const ref = vue.ref()
  app = vue.createApp(() => vue.h(component, { ...props, ref }))
  app.use(createI18n({ legacy: false, locale: 'en', messages: { en } }))
  app.use(ElementPlus)
  for (const name of ['ArtSvgIcon', 'ArtTableHeader', 'ArtTable']) app.component(name, () => null)
  for (const name of ['perm', 'ripple', 'safe-html']) app.directive(name, {})
  app.mount(document.body.appendChild(document.createElement('div')))
  return ref.value.$.setupState as T
}
beforeEach(() => {
  http.get.mockReset()
  http.post.mockReset()
  route.path = ''
  route.hash = ''
  route.query = {}
  for (const k of [
    'ref',
    'computed',
    'reactive',
    'watch',
    'nextTick',
    'onMounted',
    'onActivated',
    'onDeactivated',
    'onUnmounted'
  ] as const)
    vi.stubGlobal(k, vue[k])
  vi.stubGlobal('storeToRefs', () => ({ isDark: vue.ref(false) }))
  vi.stubGlobal('useRouter', () => router)
})
afterEach(() => {
  app?.unmount()
  vi.useRealTimers()
  vi.unstubAllGlobals()
  document.body.replaceChildren()
})

function permissions(username: string) {
  const sourceRoleNames = ['r1']
  return {
    userId: username,
    username,
    nickName: 'n1',
    isSuperAdmin: true,
    roles: [{ id: 'r1', roleName: 'r1', roleCode: 'r2', status: 1 }],
    menus: [
      { id: 1, name: 'menu1', path: '/m1', sourceRoleNames },
      { id: 2, name: 'menu2', path: '/m2', sourceRoleNames }
    ],
    permissions: [{ menuName: 'button1', perm: 'p1', sourceRoleNames }],
    dataScopes: [{ id: 1, scopeName: 'data1', scopeType: 1, resourceCode: 'd1', sourceRoleNames }],
    apiScopes: [{ id: 1, scopeName: 'api1', scopePath: '/a1', resourceCode: 'a1', sourceRoleNames }]
  }
}
describe('effective permissions', () => {
  it('summarizes role scopes, the merged set and table ceilings only on the data tab', async () => {
    http.get.mockResolvedValueOnce({
      ...permissions('u1'),
      effectiveDataScope: {
        restricted: true,
        hasCustomSql: true,
        roleScopes: [
          { roleId: 'r1', roleName: 'role1', scopeType: 3 },
          { roleId: 'r2', roleName: 'role2', scopeType: null }
        ],
        effectiveScopeTypes: [2, 5, 6],
        tableScopes: [
          {
            resourceCode: 'd1',
            tableName: 'tab1',
            configuredScopeType: 1,
            effectiveScopeType: 4,
            effectiveScopeTypes: [2, 5]
          },
          {
            resourceCode: null,
            tableName: 'tab2',
            configuredScopeType: 3,
            effectiveScopeType: 4,
            effectiveScopeTypes: []
          }
        ]
      }
    })
    mount(PermissionDrawer, { modelValue: 'u1' })
    await flush()
    expect(document.querySelector('.scope-summary')).toBeNull()
    await click('.el-tabs__item', labels.user.dataScopes)
    const card = document.querySelector('.scope-summary')!
    const scope = labels.dataScope
    expect(card.textContent).toContain(labels.user.scopeSummary)
    expect(card.textContent).toContain(labels.user.restricted)
    expect(card.textContent).toContain(labels.user.withSql)
    expect(card.textContent).toContain('role1 · ' + scope.scopeDeptChild)
    expect(card.textContent).toContain('role2 · —')
    expect(card.querySelector('dd')?.textContent).toBe(
      [scope.scopeDept, scope.scopeCustomDept, scope.scopeCustomRule].join(' · ')
    )
    const tables = card.querySelectorAll('.table-scope')
    expect(tables[0].textContent).toContain('d1 · tab1')
    expect(tables[0].textContent).toContain(
      scope.scopeAll + ' → ' + scope.scopeDept + ' · ' + scope.scopeCustomDept
    )
    expect(tables[0].textContent).not.toContain(scope.scopeSelf)
    expect(tables[1].textContent).toContain(scope.scopeDeptChild + ' → ' + scope.scopeSelf)
    expect(document.querySelector('.grant')?.textContent).toContain('data1')
    await click('.el-tabs__item', labels.user.apiScopes)
    expect(document.querySelector('.scope-summary')).toBeNull()
  })

  it('shows unrestricted scope without SQL and clears it for a legacy response', async () => {
    http.get
      .mockResolvedValueOnce({
        ...permissions('u1'),
        effectiveDataScope: {
          restricted: false,
          hasCustomSql: false,
          roleScopes: [],
          effectiveScopeTypes: [1],
          tableScopes: []
        }
      })
      .mockResolvedValueOnce({ ...permissions('u2'), effectiveDataScope: null })
    const props = vue.reactive({ modelValue: 'u1' })
    mount(PermissionDrawer, props)
    await flush()
    await click('.el-tabs__item', labels.user.dataScopes)
    expect(text()).toContain(labels.user.unrestricted)
    expect(text()).toContain(labels.user.withoutSql)
    expect(text()).toContain(labels.user.noTableScopes)
    props.modelValue = 'u2'
    await flush()
    await click('.el-tabs__item', labels.user.dataScopes)
    expect(document.querySelector('.scope-summary')).toBeNull()
    expect(text()).toContain('data1')
  })

  it('shows a super admin with no assigned roles or listed grants in any group', async () => {
    http.get.mockResolvedValueOnce({
      ...permissions('u1'),
      roles: [],
      menus: [],
      permissions: [],
      dataScopes: [],
      apiScopes: []
    })
    mount(PermissionDrawer, { modelValue: 'u1' })
    await flush()
    expect(document.querySelector('header .el-tag')?.textContent).toContain(
      labels.user.effectiveSuper
    )
    expect(text()).toContain(labels.user.effectiveNoRoles)
    for (const tab of [
      labels.user.menus,
      labels.user.permissions,
      labels.user.dataScopes,
      labels.user.apiScopes
    ]) {
      await click('.el-tabs__item', tab)
      expect(text()).toContain(labels.user.effectiveEmpty)
      expect(document.querySelector('.grant')).toBeNull()
    }
  })
  it('renders grants by tab, filters the active list and discards the previous user', async () => {
    const old = Promise.withResolvers<unknown>()
    http.get.mockReturnValueOnce(old.promise).mockResolvedValueOnce(permissions('u2'))
    const props = vue.reactive({ modelValue: 'u1' })
    mount(PermissionDrawer, props)
    await flush()
    props.modelValue = 'u2'
    await flush()
    old.resolve(permissions('u1'))
    await flush()
    expect(calls('/api/system/user/u2/effective-permissions')).toHaveLength(1)
    expect(text()).toContain('u2')
    expect(document.querySelector('header.badge-row')?.textContent).not.toContain('u1')
    expect(text()).toContain(labels.user.effectiveSuper)
    expect(document.querySelectorAll('.grant')).toHaveLength(2)
    const input = document.querySelector<HTMLInputElement>('.permission-body input')!
    for (const term of ['/M2', '']) {
      input.value = term
      input.dispatchEvent(new Event('input', { bubbles: true }))
      await flush()
      expect(document.querySelectorAll('.grant')).toHaveLength(term ? 1 : 2)
      expect(text()).toContain('menu2')
    }
    for (const [tab, code] of [
      [labels.user.permissions, 'p1'],
      [labels.user.dataScopes, 'd1'],
      [labels.user.apiScopes, '/a1'],
      [labels.user.menus, '/m1']
    ]) {
      await click('.el-tabs__item', tab)
      expect(document.querySelector('.grant')?.textContent).toContain(code)
      expect(document.querySelector('.grant .el-tag')?.textContent).toContain('r1')
    }
  })
  it('retries only the current user after a failed request', async () => {
    http.get.mockRejectedValueOnce(new Error()).mockResolvedValueOnce(permissions('u1'))
    mount(PermissionDrawer, { modelValue: 'u1' })
    await flush()
    await click('.el-alert button', en.common.session.retry)
    expect(text()).toContain('menu1')
  })
})

describe('workbench', () => {
  it.each(['success', 'error'])('ignores a late %s after noticeId is removed', async (result) => {
    route.path = '/system/my-notice'
    route.query = { noticeId: '7' }
    const request = Promise.withResolvers<unknown>()
    http.get.mockReturnValueOnce(request.promise)
    const page = mount<{ viewVisible: boolean; detailLoading: boolean }>(MyNotice)
    expect(page.detailLoading).toBe(true)
    route.query = {}
    expect(page.detailLoading).toBe(false)
    if (result === 'success') request.resolve({ id: 7, title: 'n1' })
    else request.reject(new Error('offline'))
    await flush()
    expect(page.viewVisible).toBe(false)
    expect(text()).not.toContain('n1')
    expect(text()).not.toContain(labels.myNotice.noticeMissing)
    expect(http.post).not.toHaveBeenCalled()
    expect(router.replace).not.toHaveBeenCalled()
  })

  it('does not cancel manual viewing when the previous query disappears', async () => {
    route.path = '/system/my-notice'
    route.query = { noticeId: '7' }
    const old = Promise.withResolvers<unknown>()
    const manual = Promise.withResolvers<unknown>()
    http.get.mockReturnValueOnce(old.promise).mockReturnValueOnce(manual.promise)
    http.post.mockResolvedValue(undefined)
    const page = mount<{ view: (row: { id: number }) => Promise<void> }>(MyNotice)
    const viewed = page.view({ id: 8 })
    route.query = {}
    old.resolve({ id: 7, title: 'n1' })
    manual.resolve({ id: 8, title: 'n2' })
    await viewed
    await flush()
    expect(text()).toContain('n2')
    expect(http.post).toHaveBeenCalledTimes(1)
    expect(http.post).toHaveBeenCalledWith({ url: '/api/system/notice/read/8' })
    expect(router.replace).not.toHaveBeenCalled()
  })

  it('consumes an unavailable notice once, keeps the hash and retries without auto-marking failures', async () => {
    route.path = '/system/my-notice'
    route.query = { noticeId: '999', q: 'x' }
    route.hash = '#n1'
    http.get
      .mockRejectedValueOnce(new Error('offline'))
      .mockResolvedValueOnce({ id: 999, title: 'n1' })
    http.post.mockResolvedValue(undefined)
    mount(MyNotice)
    await flush()
    expect(router.replace).toHaveBeenCalledTimes(1)
    expect(router.replace).toHaveBeenCalledWith({
      path: route.path,
      query: { q: 'x' },
      hash: '#n1'
    })
    expect(document.querySelector('.el-alert')?.textContent).toContain(
      labels.myNotice.noticeMissing
    )
    expect(http.post).not.toHaveBeenCalled()
    route.query = { q: 'x' }
    await flush()
    expect(calls('/api/system/notice/detail')).toHaveLength(1)
    await click('.el-alert button', en.common.session.retry)
    expect(text()).toContain('n1')
    expect(http.post).toHaveBeenCalledWith({ url: '/api/system/notice/read/999' })
    expect(router.replace).toHaveBeenCalledTimes(1)
  })

  it('a rejected old notice cannot erase a newer deep link or replace its content', async () => {
    const old = Promise.withResolvers<unknown>()
    const next = Promise.withResolvers<unknown>()
    route.path = '/system/my-notice'
    route.query = { noticeId: 'n1' }
    http.get.mockReturnValueOnce(old.promise).mockReturnValueOnce(next.promise)
    mount(MyNotice)
    await flush()
    route.query = { noticeId: 'n2', q: 'x' }
    await flush()
    old.reject(new Error('offline'))
    await flush()
    expect(router.replace).not.toHaveBeenCalled()
    expect(text()).not.toContain(labels.myNotice.noticeMissing)
    next.resolve({ id: 'n2', title: 'title2', readFlag: true })
    await flush()
    expect(text()).toContain('title2')
    expect(router.replace).toHaveBeenCalledTimes(1)
    expect(router.replace).toHaveBeenCalledWith(expect.objectContaining({ query: { q: 'x' } }))
    expect(http.post).not.toHaveBeenCalled()
  })
  it('sends all windows, ignores older responses and links exact totals to individual records', async () => {
    const old = Promise.withResolvers<unknown>()
    const result = (days: number) => ({
      activityDays: days,
      pendingTodoCount: 81,
      unreadNoticeCount: 42,
      todoCount: 1,
      noticeUnread: 1,
      charts: { activity7d: Array.from({ length: days }, () => ({ date: '2000-01-01' })) }
    })
    http.get.mockImplementation(async ({ url, params }) => {
      if (url === overview) return params.days === 14 ? old.promise : result(params.days)
      if (url === todos) return [{ taskId: 1, flowName: 't1' }]
      if (url === '/api/system/notice/my/page') return { records: [{ id: 'n1', title: 'n1' }] }
      return null
    })
    mount(ConsolePage)
    await flush()
    for (const days of [14, 30]) await click('[data-test="activity-window"] label', String(days))
    old.resolve({ ...result(14), pendingTodoCount: 1 })
    await flush()
    expect(calls(overview).map(([c]) => c.params.days)).toEqual([7, 14, 30])
    expect(document.querySelector('.trend-head .card-title')?.textContent).toContain('30')
    expect(
      document.querySelector('[data-test="kpi-tile-todo"] .stat-count')?.textContent
    ).toContain('81')
    expect(document.querySelector('[data-test="queue-tab-todo"] .seg-count')?.textContent).toBe(
      '81'
    )
    expect(document.querySelector('.unread-pill')?.textContent?.trim()).toBe('42')
    await click('[data-test="todo-list"] li > button')
    await click('[data-test="notice-list"] li > button')
    expect(router.push.mock.calls).toEqual([
      [{ path: '/system/flow-todo', query: { taskId: '1' } }],
      [{ path: '/system/my-notice', query: { noticeId: 'n1' } }]
    ])
  })
  it('opens a notice outside the page, marks it read and retains other query values', async () => {
    route.path = '/system/my-notice'
    route.query = { noticeId: 'n1', q: 'x' }
    http.get.mockResolvedValue({ id: 'n1', title: 'title1', content: 'body1' })
    http.post.mockResolvedValue(undefined)
    router.replace.mockImplementationOnce(({ query }) => {
      route.query = query
    })
    const page = mount<{ viewVisible: boolean }>(MyNotice)
    await flush()
    expect(route.query).toEqual({ q: 'x' })
    expect(page.viewVisible).toBe(true)
    expect(calls('/api/system/notice/detail')[0][0].params).toEqual({ id: 'n1' })
    expect(text()).toContain('title1')
    expect(http.post).toHaveBeenCalledWith({ url: '/api/system/notice/read/n1' })
    expect(router.replace).toHaveBeenCalledWith(expect.objectContaining({ query: { q: 'x' } }))
  })
})

type FlowPage = {
  todo: Array<{ taskId: string; buttons: string[]; actionsFailed: boolean }>
  loadTodo: () => Promise<void>
  historyVisible: boolean
}
describe('flow todo', () => {
  it.each(['offline', '500'])(
    'consumes taskId once on %s and locates it on retry',
    async (error) => {
      route.path = '/system/flow-todo'
      route.query = { taskId: 't1', q: 'x' }
      route.hash = '#h1'
      router.replace.mockImplementationOnce(({ query }) => {
        route.query = query
      })
      http.get
        .mockRejectedValueOnce(new Error(error))
        .mockResolvedValueOnce([{ taskId: 't2' }, { taskId: 't1', instanceId: 'i1' }])
        .mockResolvedValueOnce([])
      http.post.mockResolvedValue({ t1: ['pass'] })
      const page = mount<FlowPage>(FlowTodo)
      await flush()
      expect(router.replace).toHaveBeenCalledWith({
        path: route.path,
        query: { q: 'x' },
        hash: '#h1'
      })
      expect(route.query).toEqual({ q: 'x' })
      expect(page.historyVisible).toBe(false)
      expect(text()).toContain(en.common.session.loadFailed)
      await click('.el-alert button', en.common.session.retry)
      expect(router.replace).toHaveBeenCalledTimes(1)
      expect(calls(todos)).toHaveLength(2)
      expect(page.historyVisible).toBe(true)
      expect(http.get.mock.calls[2][0].params).toMatchObject({ instanceId: 'i1' })
      expect(page.todo[1].buttons).toEqual(['pass'])
    }
  )

  it('a stale list failure cannot consume a newer task link', async () => {
    route.path = '/system/flow-todo'
    route.query = { taskId: 't1' }
    const old = Promise.withResolvers<unknown>()
    const next = Promise.withResolvers<unknown>()
    http.get.mockReturnValueOnce(old.promise).mockReturnValueOnce(next.promise)
    mount(FlowTodo)
    route.query = { taskId: 't2', q: 'x' }
    await flush()
    old.reject(new Error('offline'))
    await flush()
    expect(router.replace).not.toHaveBeenCalled()
    expect(text()).not.toContain(en.common.session.loadFailed)
    next.resolve([])
    await flush()
    expect(router.replace).toHaveBeenCalledTimes(1)
    expect(router.replace).toHaveBeenCalledWith(expect.objectContaining({ query: { q: 'x' } }))
  })

  it('cleans a handled task link without opening another task or blocking the queue', async () => {
    route.path = '/system/flow-todo'
    route.hash = '#t1'
    route.query = { taskId: '999', q: 'x' }
    http.get.mockResolvedValueOnce([{ taskId: 't1', instanceId: 'i1' }])
    http.post.mockResolvedValueOnce({ t1: ['pass'] })
    const page = mount<FlowPage>(FlowTodo)
    await flush()
    expect(router.replace).toHaveBeenCalledTimes(1)
    expect(router.replace).toHaveBeenCalledWith({
      path: route.path,
      query: { q: 'x' },
      hash: '#t1'
    })
    expect(document.querySelector('.el-alert')?.textContent).toContain(labels.flowTodo.taskMissing)
    expect(page.historyVisible).toBe(false)
    expect(page.todo[0].buttons).toEqual(['pass'])
    route.query = { q: 'x' }
    await flush()
    expect(http.get).toHaveBeenCalledTimes(1)
    expect(http.post).toHaveBeenCalledTimes(1)
  })

  it('keeps adjacent bigint string IDs distinct across the 100-row boundary', async () => {
    const left = '9007199254740992'
    const right = '9007199254740993'
    const ids = [...Array.from({ length: 99 }, (_, i) => i + 1), left, right, 't1', 't2']
    http.get.mockResolvedValueOnce(ids.map((taskId) => ({ taskId })))
    http.post
      .mockResolvedValueOnce({ [left]: ['pass'] })
      .mockResolvedValueOnce({ [right]: ['reject'], t1: ['transfer'] })
    const page = mount<FlowPage>(FlowTodo)
    await flush()
    expect(http.post.mock.calls.map(([c]) => [c.url, c.data.taskIds])).toEqual([
      [batch, ids.slice(0, 100)],
      [batch, [right, 't1', 't2']]
    ])
    expect(page.todo.slice(99).map((row) => [row.taskId, row.buttons])).toEqual([
      [left, ['pass']],
      [right, ['reject']],
      ['t1', ['transfer']],
      ['t2', []]
    ])
    expect(http.get).toHaveBeenCalledTimes(1)
  })
  it('posts one batch, indexes string keys, opens the target and never requests buttons per row', async () => {
    route.path = '/system/flow-todo'
    route.query = { taskId: '2', q: 'x' }
    http.get.mockImplementation(async ({ url }) =>
      url === todos ? [{ taskId: 't1' }, { taskId: 2, instanceId: 'i2' }, { taskId: 3 }] : []
    )
    http.post.mockResolvedValue({ t1: ['pass'], '2': ['reject'] })
    const page = mount<FlowPage>(FlowTodo)
    await flush()
    expect(http.post).toHaveBeenCalledTimes(1)
    expect(http.post).toHaveBeenCalledWith(
      expect.objectContaining({ url: batch, data: { taskIds: ['t1', 2, 3] } })
    )
    expect(calls('/api/system/flow/task-buttons')).toHaveLength(0)
    expect(page.todo.map((row) => row.buttons)).toEqual([['pass'], ['reject'], []])
    expect(page.historyVisible).toBe(true)
    expect(http.get.mock.calls[1][0].params).toMatchObject({ instanceId: 'i2' })
    expect(router.replace).toHaveBeenCalledWith(expect.objectContaining({ query: { q: 'x' } }))
  })
  it('ignores an old batch even when the same task is returned twice', async () => {
    const old = Promise.withResolvers<unknown>()
    http.get.mockResolvedValue([{ taskId: 't1' }])
    http.post.mockReturnValueOnce(old.promise).mockResolvedValueOnce({ t1: ['pass'] })
    const page = mount<FlowPage>(FlowTodo)
    await flush()
    await page.loadTodo()
    old.resolve({ t1: ['reject'] })
    await flush()
    expect(page.todo[0].buttons).toEqual(['pass'])
  })
  it('caps chunks at 100, fails closed, and retries only the selected row', async () => {
    http.get
      .mockResolvedValueOnce(Array.from({ length: 101 }, (_, taskId) => ({ taskId })))
      .mockResolvedValueOnce(['pass'])
    http.post
      .mockResolvedValueOnce({ '0': ['pass'], '99': ['reject'] })
      .mockRejectedValueOnce(new Error())
    const page = mount<FlowPage & { retryActions: (row: unknown) => Promise<void> }>(FlowTodo)
    await flush()
    expect(http.post.mock.calls.map(([c]) => c.data.taskIds.length)).toEqual([100, 1])
    expect(page.todo[100].actionsFailed).toBe(true)
    expect(page.todo[0].actionsFailed).toBe(false)
    expect(page.todo[0].buttons).toEqual(['pass'])
    expect(page.todo[99].buttons).toEqual(['reject'])
    expect(page.todo[100].buttons).toEqual([])
    expect(text()).toContain(labels.flowTodo.actionsError)
    await Promise.all([page.retryActions(page.todo[100]), page.retryActions(page.todo[100])])
    expect(calls('/api/system/flow/task-buttons')).toHaveLength(1)
    expect(page.todo[100].buttons).toEqual(['pass'])
    expect(page.todo[99].buttons).toEqual(['reject'])
    expect(page.todo[100].actionsFailed).toBe(false)
  })
})

describe('trace timeline', () => {
  it.each([
    { allowed: ['api'], names: ['API'] },
    { allowed: ['error'], names: ['Error'] },
    { allowed: ['api', 'error'], names: ['API', 'Error'] }
  ])(
    'renders only the authorized sources $allowed alongside truncation',
    async ({ allowed, names }) => {
      http.get.mockResolvedValueOnce({
        traceId: 't1',
        allowedSources: allowed,
        total: 0,
        truncated: true,
        counts: { api: 0, error: 0, audit: 0 },
        events: []
      })
      mount(TraceDrawer, { modelValue: 't1' })
      await flush()
      expect(document.querySelector('.trace-access')?.textContent).toContain(
        labels.logShared.traceSources.replace('{sources}', names.join(' · '))
      )
      const filters = Array.from(document.querySelectorAll('button[aria-pressed]'), (el) =>
        el.textContent?.trim()
      )
      expect(filters).toEqual(['All (0)', ...names.map((name) => name + ' 0')])
      expect(text()).toContain(labels.logShared.traceEmpty)
      expect(text()).toContain(labels.logShared.traceTruncated)
    }
  )

  it('distinguishes no access from an empty result and excludes out-of-scope events', async () => {
    http.get.mockResolvedValueOnce({
      traceId: 't1',
      allowedSources: [],
      total: 0,
      counts: {},
      events: [{ source: 'error', title: 'e1' }]
    })
    mount(TraceDrawer, { modelValue: 't1' })
    await flush()
    expect(text()).toContain(labels.logShared.traceNoAccess)
    expect(text()).not.toContain(labels.logShared.traceEmpty)
    expect(document.querySelector('button[aria-pressed], article')).toBeNull()
  })

  it('resets a selected source when switching traces and filters out unauthorized events', async () => {
    const trace = {
      total: 1,
      counts: { api: 1, error: 1 },
      events: [
        { source: 'api', id: 1, title: 'a1' },
        { source: 'error', id: 2, title: 'e1' }
      ]
    }
    http.get
      .mockResolvedValueOnce({ ...trace, allowedSources: ['api', 'error'] })
      .mockResolvedValueOnce({ ...trace, allowedSources: ['api'] })
    const props = vue.reactive({ modelValue: 't1' })
    mount(TraceDrawer, props)
    await flush()
    await click('button', 'Error 1')
    expect(document.querySelector('article strong')?.textContent).toBe('e1')
    props.modelValue = 't2'
    await flush()
    expect(document.querySelector('button[aria-pressed="true"]')?.textContent).toContain('All')
    expect(document.querySelectorAll('article')).toHaveLength(1)
    expect(document.querySelector('article strong')?.textContent).toBe('a1')
  })

  it('encodes slash, plus and space and shows zero status and zero duration on the event itself', async () => {
    const id = 'tr/1+ 2'
    http.get.mockResolvedValueOnce({
      traceId: id,
      allowedSources: ['api'],
      total: 1,
      truncated: false,
      counts: { api: 1, oper: 0, error: 0, usual: 0, audit: 0 },
      events: [{ id: 0, source: 'api', status: 0, durationMs: 0, timestamp: '10:00', title: 'a1' }]
    })
    mount(TraceDrawer, { modelValue: id })
    await flush()
    expect(calls('/api/system/log/trace/tr%2F1%2B%202')).toHaveLength(1)
    expect(
      Array.from(document.querySelectorAll('article .trace-row .el-tag'), (node) =>
        node.textContent?.trim()
      )
    ).toEqual(['API', '0'])
    expect(document.querySelector('article .tabular-nums')?.textContent?.trim()).toBe('0 ms')
  })

  it('drops late trace responses after switching and after closing, including reopening the same id', async () => {
    const stale = Promise.withResolvers<unknown>()
    const closed = Promise.withResolvers<unknown>()
    const trace = (traceId: string, title: string) => ({
      traceId,
      total: 1,
      truncated: false,
      counts: { api: 1, oper: 0, error: 0, usual: 0, audit: 0 },
      events: [{ id: 1, source: 'api', title, timestamp: '10:00' }]
    })
    http.get
      .mockReturnValueOnce(stale.promise)
      .mockResolvedValueOnce(trace('tr2', 'new2'))
      .mockReturnValueOnce(closed.promise)
      .mockResolvedValueOnce(trace('tr1', 'new1'))
    const props = vue.reactive({ modelValue: 'tr1' })
    const page = mount<{ data: { traceId: string } | null; status: string }>(TraceDrawer, props)
    await flush()
    props.modelValue = 'tr2'
    await flush()
    stale.resolve(trace('tr1', 'old1'))
    await flush()
    expect(document.querySelector('article strong')?.textContent).toBe('new2')
    props.modelValue = 'tr1'
    await flush()
    props.modelValue = ''
    await flush()
    expect(page.status).toBe('idle')
    expect(page.data).toBeNull()
    props.modelValue = 'tr1'
    await flush()
    closed.resolve(trace('tr1', 'old2'))
    await flush()
    expect(document.querySelector('article strong')?.textContent).toBe('new1')
    expect(calls('/api/system/log/trace/tr1')).toHaveLength(3)
  })
  it('encodes the id, displays counts, truncation, structured events and filtered or empty results', async () => {
    const event = {
      timestamp: '10:00',
      status: 200,
      method: 'GET',
      path: '/a1',
      durationMs: 0,
      summary: 's1',
      operator: 'u1'
    }
    const trace = {
      traceId: 'tr/1',
      total: 3,
      truncated: true,
      counts: { api: 2, error: 1, oper: 0, usual: 0, audit: 0 },
      events: [
        { ...event, id: 1, source: 'api', title: 'a1' },
        { ...event, id: 1, source: 'error', title: 'e1', status: 500 }
      ]
    }
    http.get
      .mockResolvedValueOnce(trace)
      .mockResolvedValueOnce({ ...trace, events: [], total: 0, truncated: false })
    const props = vue.reactive({ modelValue: 'tr/1' })
    mount(TraceDrawer, props)
    await flush()
    expect(calls('/api/system/log/trace/tr%2F1')).toHaveLength(1)
    expect(text()).toContain(labels.logShared.traceTruncated)
    expect(text()).toContain('API 2')
    expect(text()).toContain('0 ms')
    expect(document.querySelectorAll('article details')).toHaveLength(2)
    await click('summary')
    expect(document.querySelector('details')?.textContent).toContain('s1')
    await click('button', 'Error 1')
    expect(document.querySelectorAll('article')).toHaveLength(1)
    expect(document.querySelector('article strong')?.textContent).toBe('e1')
    await click('button', 'Audit 0')
    expect(text()).toContain(labels.logShared.traceFiltered)
    props.modelValue = 'tr2'
    await flush()
    expect(text()).toContain(labels.logShared.traceEmpty)
    expect(text()).not.toContain(labels.logShared.traceTruncated)
  })
})

type Jobs = {
  dialogVisible: boolean
  saving: boolean
  showDialog: (row?: unknown) => void
  form: {
    timeExpressionType: string
    timeExpression: string
    jobName: string
    processorInfo: string
  }
  submit: () => Promise<void>
  tableData: unknown[]
  run: (row: unknown) => Promise<void>
}
describe('job', () => {
  beforeEach(() => {
    http.get.mockImplementation(async ({ url, params }) => {
      if (url === cron)
        return params.expression === 'x'
          ? { valid: false, error: 'bad1', nextFireTimes: [] }
          : { valid: true, nextFireTimes: ['t1', 't2', 't3', 't4', 't5'] }
      if (url === '/api/system/job/list')
        return [
          { id: 1, jobName: 'j1', status: 1, processorInfo: 'p1', timeExpression: '0 * * * * ?' }
        ]
      return []
    })
  })
  async function editJob() {
    vi.useFakeTimers()
    const page = mount<Jobs>(Job)
    await flush()
    page.showDialog(page.tableData[0])
    await flush()
    return page
  }

  it('previews an existing CRON on edit and saves a name-only change without a second preview', async () => {
    const page = await editJob()
    expect(page.form.timeExpressionType).toBe('CRON')
    await vi.advanceTimersByTimeAsync(350)
    expect(calls(cron)[0][0].params).toEqual({ expression: '0 * * * * ?', count: 5 })
    page.form.jobName = 'j2'
    await page.submit()
    expect(calls(cron)).toHaveLength(1)
    expect(http.post).toHaveBeenCalledWith(
      expect.objectContaining({
        url: '/api/system/job/save',
        data: expect.objectContaining({ id: 1, jobName: 'j2', timeExpression: '0 * * * * ?' })
      })
    )
  })

  it('clicking save during debounce checks the edited value immediately and never reuses an older valid preview', async () => {
    const page = await editJob()
    await vi.advanceTimersByTimeAsync(350)
    expect(document.querySelectorAll('.cron-result li')).toHaveLength(5)
    page.form.timeExpression = 'x'
    await flush()
    const save = document.querySelector<HTMLButtonElement>(
      '.el-dialog__footer button.el-button--primary'
    )!
    expect(save.disabled).toBe(false)
    save.click()
    await vi.advanceTimersByTimeAsync(0)
    expect(calls(cron).map(([c]) => c.params.expression)).toEqual(['0 * * * * ?', 'x'])
    expect(text()).toContain('bad1')
    expect(http.post).not.toHaveBeenCalled()
    expect(page.dialogVisible).toBe(true)
    await vi.advanceTimersByTimeAsync(400)
    expect(calls(cron)).toHaveLength(2)
  })

  it('immediate save waits for one fresh valid preview, even on a double click', async () => {
    const page = await editJob()
    const result = Promise.withResolvers<unknown>()
    http.get.mockReturnValueOnce(result.promise)
    page.form.timeExpression = ' 0 0 2 * * ? '
    const submission = page.submit()
    void page.submit()
    await flush()
    expect(calls(cron).map(([c]) => c.params.expression)).toEqual(['0 0 2 * * ?'])
    expect(http.post).not.toHaveBeenCalled()
    await vi.advanceTimersByTimeAsync(400)
    expect(calls(cron)).toHaveLength(1)
    result.resolve({ valid: true, nextFireTimes: ['t1'] })
    await submission
    expect(http.post).toHaveBeenCalledTimes(1)
    expect(http.post.mock.calls[0][0].data.timeExpression).toBe('0 0 2 * * ?')
  })

  it('awaits a preview already in flight without dispatching a second request', async () => {
    const page = await editJob()
    const pending = Promise.withResolvers<unknown>()
    http.get.mockReturnValueOnce(pending.promise)
    await vi.advanceTimersByTimeAsync(350)
    const saving = page.submit()
    await flush()
    expect(calls(cron)).toHaveLength(1)
    expect(http.post).not.toHaveBeenCalled()
    pending.resolve({ valid: true, nextFireTimes: ['t1'] })
    await saving
    expect(calls(cron)).toHaveLength(1)
    expect(http.post).toHaveBeenCalledTimes(1)
  })

  it('closing and reopening the same job expires a save awaiting its preview', async () => {
    const page = await editJob()
    const old = Promise.withResolvers<unknown>()
    http.get.mockReturnValueOnce(old.promise)
    const saving = page.submit()
    expect(calls(cron)).toHaveLength(1)
    page.dialogVisible = false
    await flush()
    page.showDialog(page.tableData[0])
    await vi.advanceTimersByTimeAsync(350)
    expect(document.querySelectorAll('.cron-result li')).toHaveLength(5)
    old.resolve({ valid: false, error: 'old1', nextFireTimes: [] })
    await saving
    expect(text()).not.toContain('old1')
    expect(http.post).not.toHaveBeenCalled()
    expect(page.dialogVisible).toBe(true)
    await page.submit()
    expect(http.post).toHaveBeenCalledTimes(1)
  })

  it('requires a nonblank expression without calling preview or save', async () => {
    const page = await editJob()
    const input = document.querySelector<HTMLInputElement>(
      '.el-dialog input[placeholder="' + labels.job.cronPlaceholder + '"]'
    )!
    input.value = '  '
    input.dispatchEvent(new Event('input', { bubbles: true }))
    await flush()
    expect(page.form.timeExpression.trim()).toBe('')
    await page.submit()
    await vi.advanceTimersByTimeAsync(400)
    expect(document.querySelector('.cron-panel [role=alert]')?.textContent).toContain(
      labels.job.cronRequired
    )
    expect(calls(cron)).toHaveLength(0)
    expect(http.post).not.toHaveBeenCalled()
  })

  it('shares the running preview with save and drops that save if the expression changes back and forth', async () => {
    const page = await editJob()
    const old = Promise.withResolvers<unknown>()
    http.get.mockReturnValueOnce(old.promise)
    await vi.advanceTimersByTimeAsync(350)
    const pending = page.submit()
    await flush()
    expect(page.saving).toBe(true)
    expect(calls(cron)).toHaveLength(1)
    page.form.timeExpression = 'x'
    page.form.timeExpression = '0 * * * * ?'
    await vi.advanceTimersByTimeAsync(350)
    expect(calls(cron)).toHaveLength(2)
    old.resolve({ valid: true, nextFireTimes: ['t1'] })
    await pending
    expect(http.post).not.toHaveBeenCalled()
    expect(page.saving).toBe(false)
    await page.submit()
    expect(http.post).toHaveBeenCalledTimes(1)
  })

  it('blocks on a preview transport failure then allows an explicit retry on save', async () => {
    const page = await editJob()
    http.get.mockRejectedValueOnce(new Error('offline'))
    await page.submit()
    expect(text()).toContain(labels.job.cronFailed)
    expect(http.post).not.toHaveBeenCalled()
    await page.submit()
    expect(calls(cron)).toHaveLength(2)
    expect(http.post).toHaveBeenCalledTimes(1)
  })

  it('debounces the presets for 350ms, displays the next five runs and blocks invalid submissions', async () => {
    vi.useFakeTimers()
    const page = mount<Jobs>(Job)
    await flush()
    page.showDialog()
    Object.assign(page.form, { jobName: 'j1', processorInfo: 'p1', timeExpressionType: 'CRON' })
    await flush()
    expect(document.querySelectorAll('.cron-presets button')).toHaveLength(5)
    await click('.cron-presets button', labels.job.cronHour)
    await vi.advanceTimersByTimeAsync(200)
    await click('.cron-presets button', labels.job.cronWeek)
    await vi.advanceTimersByTimeAsync(349)
    expect(calls(cron)).toHaveLength(0)
    await vi.advanceTimersByTimeAsync(1)
    expect(calls(cron)[0][0].params).toEqual({ expression: '0 0 8 ? * MON', count: 5 })
    expect(document.querySelectorAll('.cron-result li')).toHaveLength(5)
    page.form.timeExpression = 'x'
    await vi.advanceTimersByTimeAsync(350)
    expect(text()).toContain('bad1')
    expect(document.querySelectorAll('.cron-result li')).toHaveLength(0)
    await page.submit()
    expect(http.post).not.toHaveBeenCalled()
  })
  it('discards late previews and clears the timer when leaving CRON', async () => {
    vi.useFakeTimers()
    const page = mount<Jobs>(Job)
    await flush()
    page.showDialog()
    await flush()
    const stale = Promise.withResolvers<unknown>()
    http.get.mockReturnValueOnce(stale.promise)
    page.form.timeExpressionType = 'CRON'
    page.form.timeExpression = 'x'
    await vi.advanceTimersByTimeAsync(350)
    page.form.timeExpression = '0 * * * * ?'
    await vi.advanceTimersByTimeAsync(350)
    stale.resolve({ valid: false, error: 'bad1', nextFireTimes: [] })
    await flush()
    expect(document.querySelectorAll('.cron-result li')).toHaveLength(5)
    expect(text()).not.toContain('bad1')
    page.form.timeExpression = 'x'
    page.form.timeExpressionType = 'API'
    await vi.advanceTimersByTimeAsync(350)
    expect(calls(cron)).toHaveLength(2)
  })

  it('cancels without running and requires confirmation for real execution', async () => {
    const confirm = vi
      .spyOn(ElMessageBox, 'confirm')
      .mockRejectedValueOnce('cancel')
      .mockResolvedValueOnce('confirm')
    const page = mount<Jobs>(Job)
    await flush()
    await page.run(page.tableData[0])
    expect(confirm.mock.calls[0][0]).toContain('j1')
    expect(http.post).not.toHaveBeenCalled()
    await page.run(page.tableData[0])
    expect(http.post).toHaveBeenCalledWith(
      expect.objectContaining({ url: '/api/system/job/run/1' })
    )
  })
})
