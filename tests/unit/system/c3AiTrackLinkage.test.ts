import { afterEach, beforeEach, describe, expect, expectTypeOf, it, vi } from 'vitest'
import {
  createApp,
  h,
  defineComponent,
  nextTick,
  reactive,
  ref,
  type Component,
  type App
} from 'vue'
import { createI18n } from 'vue-i18n'
import ElementPlus, { ElMessageBox } from 'element-plus'
import * as clipboard from '@/utils/clipboard'
import en from '@/locales/langs/en.json'
import zh from '@/locales/langs/zh.json'
import Secret from '../../../modules/ai/views/secret/index.vue'
import Model from '../../../modules/ai/views/model/index.vue'
import Channel from '../../../modules/ai/views/channel/index.vue'
import {
  fetchDebugAiChannel,
  fetchTestAiModel,
  fetchSaveAiSecret,
  type AiSecretSaved,
  type AiModelCheckResult,
  type AiChannelCheckResult
} from '../../../modules/ai/api'
import Cohort from '../../../modules/track/views/shared/CohortUsersDrawer.vue'
import Replay from '../../../modules/track/views/shared/ReplayPlayerDrawer.vue'
import Funnel from '../../../modules/track/views/funnel/index.vue'
import Retention from '../../../modules/track/views/retention/index.vue'
import User from '../../../modules/track/views/user/index.vue'
import ErrorIssue from '../../../modules/track/views/error-issue/index.vue'
import { useErrorLinks } from '../../../modules/track/views/shared/useErrorLinks'
import {
  fetchTrackFunnelUsers,
  fetchTrackRetentionUsers,
  fetchTrackErrorDetail,
  fetchTrackUserTimeline,
  type TrackFunnelUsersResult,
  type TrackRetentionUsersResult,
  type TrackUserTimelineResult,
  type TrackErrorDetailRow,
  type TrackId
} from '@/api/track'

const mocks = vi.hoisted(() => ({
  get: vi.fn(),
  post: vi.fn(),
  show: vi.fn(),
  push: vi.fn(),
  goto: vi.fn(),
  perm: vi.fn()
}))
vi.mock('@/utils/http', () => ({ default: { get: mocks.get, post: mocks.post } }))
vi.mock('@/utils/http/error', () => ({ isNetworkError: () => false, isHttpError: () => false }))
vi.mock('@/hooks/core/useTable', () => ({
  useTable: () => ({
    columns: ref([]),
    data: ref([]),
    loading: ref(false),
    pagination: { size: 20 },
    columnChecks: ref([]),
    replaceSearchParams: vi.fn(),
    fetchData: vi.fn()
  })
}))
vi.mock('@/components/core/forms/art-button-table/index.vue', () => ({ default: () => null }))
vi.mock('@/utils/permission', () => ({ hasPerm: mocks.perm }))
vi.mock('@/utils/security/oneTimePassword', () => ({ showOneTimeCredentials: mocks.show }))
vi.mock('@/store/modules/user', () => ({ useUserStore: () => ({}) }))
vi.mock('@/locales', () => ({ $t: (key: string) => key }))
vi.mock('@/api/user', () => ({ fetchUserPage: vi.fn() }))
vi.mock('@/components/core/base/art-svg-icon/index.vue', () => ({ default: () => null }))
vi.mock('@/components/core/others/art-empty-state/index.vue', () => ({
  default: {
    props: ['description'],
    template: '<div>{{ description }}<slot name="actions" /></div>'
  }
}))
vi.mock('@/hooks/core/useChart', () => ({
  useChart: () => ({
    chartRef: ref(),
    initChart: vi.fn(),
    isDark: ref(false),
    getTooltipStyle: vi.fn()
  })
}))
vi.mock('@/views/track/shared/useTrackApp', () => ({
  useTrackApp: () => ({
    appKey: ref('a1'),
    appOptions: ref([]),
    days: ref(7),
    appsLoading: ref(false),
    appsError: ref(null)
  }),
  fmtTrackTime: String,
  fmtTrackDuration: String,
  fmtTrackSize: String,
  fmtTrackClock: String
}))
const route = reactive({ path: '/track/user', query: {} as Record<string, string> })
vi.mock('vue-router', () => ({
  useRoute: () => route,
  useRouter: () => ({ push: mocks.push }),
  onBeforeRouteLeave: vi.fn()
}))
vi.mock('rrweb-player', () => ({
  default: class {
    goto = mocks.goto
    pause = vi.fn()
    $destroy = vi.fn()
  }
}))

const apps: App[] = []
async function flush() {
  for (let i = 0; i < 8; i++) await nextTick()
}
function mount<T>(component: Component, props: Record<string, unknown> = {}): T {
  const app = createApp(component, props)
  apps.push(app)
  app.use(createI18n({ legacy: false, locale: 'en', messages: { en, zh } }))
  app.use(ElementPlus)
  for (const name of ['ArtSvgIcon', 'ArtTable', 'ArtPagination', 'ArtTableHeader'])
    app.component(name, () => null)
  const vm = app.mount(document.body.appendChild(document.createElement('div')))
  return (vm.$ as unknown as { setupState: T }).setupState
}
function deferred<T>() {
  let resolve!: (value: T) => void
  let reject!: (error: Error) => void
  const promise = new Promise<T>((yes, no) => {
    resolve = yes
    reject = no
  })
  return { promise, resolve, reject }
}
beforeEach(() => {
  vi.resetAllMocks()
  mocks.get.mockResolvedValue({ records: [] })
  mocks.perm.mockReturnValue(true)
  route.query = {}
})
afterEach(() => {
  vi.unstubAllGlobals()
  for (const app of apps.splice(0)) app.unmount()
  document.body.replaceChildren()
})

describe('AI 一次性凭证', () => {
  it('降级复制在 textarea 挂载前就屏蔽录制，完成后移除节点', async () => {
    vi.stubGlobal('navigator', {})
    const append = document.body.appendChild.bind(document.body)
    const snapshots: boolean[][] = []
    vi.spyOn(document.body, 'appendChild').mockImplementation((node) => {
      if (node instanceof HTMLTextAreaElement) {
        snapshots.push([node.hasAttribute('data-track-mask'), node.classList.contains('rr-block')])
      }
      return append(node)
    })
    await clipboard.copyText('k1')
    expect(snapshots).toEqual([[true, true]])
    expect(document.querySelector('textarea')).toBeNull()
  })

  type Editor = {
    formRef: { validate: () => Promise<boolean> }
    records: Record<string, unknown>[]
    form: { id?: string; description?: string }
    save: () => Promise<void>
    columns: { prop: string; formatter: (row: Record<string, string>) => string }[]
  }
  it.each(['确认', '复制后关闭', '复制后按 Esc', '未复制二次确认关闭'])(
    '%s 时屏蔽明文、清空引用后只刷新一次',
    async (action) => {
      const actual = await vi.importActual<typeof import('@/utils/security/oneTimePassword')>(
        '@/utils/security/oneTimePassword'
      )
      mocks.show.mockImplementationOnce(actual.showOneTimeCredentials)
      const copy = vi.spyOn(clipboard, 'copyText').mockResolvedValue(true)
      const vm = mount<Editor>(Secret)
      await flush()
      mocks.get.mockClear()
      vm.formRef = { validate: async () => true }
      const data = { createdOnce: true, apiKey: 'k1', secretKey: 's1' }
      mocks.post.mockResolvedValueOnce(data)
      const saved = vm.save()
      await flush()
      try {
        const root = document.querySelector('.otp-box')!
        expect(root.matches('[data-track-mask].rr-block')).toBe(true)
        const codes = Array.from(root.querySelectorAll('code'))
        expect(codes.map((el) => el.textContent)).toEqual(['', 'k1', 's1'])
        expect(codes.every((el) => el.matches('[data-track-mask].rr-block'))).toBe(true)
        expect(mocks.show).toHaveBeenCalledTimes(1)
        expect(mocks.get).not.toHaveBeenCalled()
        const items = mocks.show.mock.calls[0][0].items as { value: string }[]
        const box = root.closest('.el-message-box')!
        if (action === '确认') {
          box.querySelector<HTMLButtonElement>('.el-message-box__btns button')!.click()
        } else {
          if (action.startsWith('复制后')) {
            root.querySelectorAll('button')[1].click()
            await flush()
            expect(copy).toHaveBeenCalledWith('k1')
          }
          if (action === '复制后按 Esc') {
            box.dispatchEvent(
              new KeyboardEvent('keydown', { key: 'Escape', code: 'Escape', bubbles: true })
            )
            await vi.waitFor(() => expect(mocks.get).toHaveBeenCalledTimes(1))
          } else {
            box.querySelector<HTMLButtonElement>('.el-message-box__headerbtn')!.click()
          }
          await flush()
          const secondary = document.querySelector('.otp-close-confirm-box')
          if (action === '未复制二次确认关闭') {
            expect(mocks.get).not.toHaveBeenCalled()
            secondary!
              .querySelector<HTMLButtonElement>('.el-message-box__btns .el-button--danger')!
              .click()
          } else expect(secondary).toBeNull()
        }
        await saved
        expect(mocks.get).toHaveBeenCalledTimes(1)
        expect(items.every((item) => item.value === '')).toBe(true)
        expect(data).toMatchObject({ apiKey: '', secretKey: '' })
      } finally {
        ElMessageBox.close()
      }
    }
  )

  it('仅在新建后交付凭证，关闭即清空，刷新失败也不会丢掉凭证', async () => {
    const vm = mount<Editor>(Secret)
    await flush()
    vm.formRef = { validate: async () => true }
    vm.form.description = 'd1'
    const data = { id: '1', createdOnce: true, apiKey: 'k1', secretKey: 's1', apiKeyMask: 'm1' }
    const closed = deferred<void>()
    mocks.show.mockReturnValueOnce(closed.promise)
    mocks.post.mockResolvedValueOnce(data)
    mocks.get.mockClear()
    let clearedBeforeReload = false
    mocks.get.mockImplementationOnce(async () => {
      const items = mocks.show.mock.calls[0][0].items as { value: string }[]
      clearedBeforeReload = !data.apiKey && !data.secretKey && items.every((item) => !item.value)
      throw new Error('500')
    })
    const saved = vm.save()
    await flush()
    expect(mocks.post).toHaveBeenCalledWith(
      expect.objectContaining({ url: '/api/system/ai/secret/submit' })
    )
    const items = mocks.show.mock.calls[0][0].items as { value: string }[]
    expect(items.map((item) => item.value)).toEqual(['d1', 'k1', 's1'])
    closed.resolve()
    await saved
    expect(mocks.get).toHaveBeenCalledTimes(1)
    expect(mocks.show).toHaveBeenCalledTimes(1)
    expect(clearedBeforeReload).toBe(true)
    expect(items.every((item) => item.value === '')).toBe(true)
    expect(data.apiKey).toBe('')
    expect(data.secretKey).toBe('')
    expect(vm.form).not.toHaveProperty('apiKey')
  })
  it('缺少明文或 createdOnce 不为 true 时不弹窗', async () => {
    const vm = mount<Editor>(Secret)
    await flush()
    vm.formRef = { validate: async () => true }
    for (const result of [
      { createdOnce: true, apiKey: '' },
      { createdOnce: false, apiKey: 'k1' },
      { apiKey: 'k1' }
    ]) {
      mocks.post.mockResolvedValueOnce(result)
      await vm.save()
    }
    expect(mocks.show).not.toHaveBeenCalled()
  })
  it('编辑仅发送可编辑字段，保留作用域，缺少创建标记不弹窗', async () => {
    mocks.get.mockResolvedValueOnce({
      records: [
        {
          id: '1',
          description: 'd1',
          scope: 'user',
          scopeId: '1',
          apiKeyMask: 'm1',
          apiKey: 'k1',
          secretKey: 's1'
        }
      ]
    })
    const vm = mount<Editor>(Secret)
    await flush()
    const row = vm.records[0]
    expect(row).toMatchObject({ scopeType: 'user', scopeId: '1', apiKeyMask: 'm1' })
    expect(row).not.toHaveProperty('apiKey')
    expect(row).not.toHaveProperty('secretKey')
    vm.formRef = { validate: async () => true }
    Object.assign(vm.form, row)
    mocks.post.mockResolvedValueOnce({ id: '1', apiKeyMask: 'm1', apiKey: 'k1' })
    await Promise.all([vm.save(), vm.save()])
    expect(mocks.post).toHaveBeenCalledTimes(1)
    const payload = mocks.post.mock.calls[0][0].data
    expect(payload).toMatchObject({ id: '1', scope: 'user', scopeId: '1' })
    expect(payload).not.toHaveProperty('apiKeyMask')
    expect(mocks.show).not.toHaveBeenCalled()
  })

  it('一次性弹窗异常关闭也会清除引用', async () => {
    const vm = mount<Editor>(Secret)
    await flush()
    vm.formRef = { validate: async () => true }
    const data = { createdOnce: true, apiKey: 'k1', secretKey: 'k1' }
    mocks.post.mockResolvedValueOnce(data)
    mocks.show.mockRejectedValueOnce(new Error('close'))
    mocks.get.mockClear()
    await vm.save()
    expect(mocks.get).toHaveBeenCalledTimes(1)
    const items = mocks.show.mock.calls[0][0].items as { value: string }[]
    expect(items).toHaveLength(2)
    expect(items.every((item) => !item.value)).toBe(true)
    expect(data).toMatchObject({ apiKey: '', secretKey: '' })
  })

  it('编辑不弹窗，页面没有明文回退', async () => {
    const vm = mount<Editor>(Secret)
    await flush()
    vm.formRef = { validate: async () => true }
    vm.form.id = '1'
    for (const createdOnce of [false, true]) {
      mocks.get.mockClear()
      const data = { id: '1', createdOnce, apiKeyMask: 'm1', apiKey: 'k1', secretKey: 's1' }
      mocks.post.mockResolvedValueOnce(data)
      await vm.save()
      expect(mocks.get).toHaveBeenCalledTimes(1)
      expect(data).toMatchObject({ apiKey: '', secretKey: '' })
    }
    expect(mocks.show).not.toHaveBeenCalled()
    const key = vm.columns.find((c) => c.prop === 'apiKeyMask')!
    expect(key.formatter({ apiKeyMask: 'm1', apiKey: 'k1' })).toBe('m1')
    expect(key.formatter({ apiKey: 'k1' })).toBe('***')
    expect(vm.columns.some((col) => col.prop === 'apiKey')).toBe(false)
  })
})

describe.each(['model', 'channel'])('AI %s 结构化诊断', (kind) => {
  it.each([true, false])('ok=%s，保留耗时和时间，过滤重复操作与原始响应', async (ok) => {
    const vm = mount<{
      testModel: (row: object) => Promise<void>
      debug: (row: object) => Promise<void>
      checking: Set<string>
    }>(kind === 'model' ? Model : Channel)
    await flush()
    const row = { id: '1', name: 'c1', modelName: 'm1', activateFlag: 0 }
    const action = kind === 'model' ? vm.testModel : vm.debug
    const data = {
      ok,
      success: ok,
      checkedAt: 'd1',
      latencyMs: ok ? 0 : 12,
      errorSummary: ok ? '' : 'e1',
      provider: 'p1',
      model: 'm1',
      activateFlag: ok ? 1 : 0,
      httpResp: 'r1',
      content: 'b1'
    }
    const pending = deferred<typeof data>()
    mocks.post.mockReturnValueOnce(pending.promise)
    const started = action(row)
    await action(row)
    expect(vm.checking.has('1')).toBe(true)
    expect(mocks.post).toHaveBeenCalledTimes(1)
    expect(mocks.post).toHaveBeenCalledWith({
      url: '/api/system/ai/' + (kind === 'model' ? 'model/test' : 'channel/debug'),
      data: { id: '1' },
      showErrorMessage: false
    })
    if (ok) pending.resolve(data)
    else pending.reject(Object.assign(new Error('400'), { code: 400, success: false, data }))
    await started
    await flush()
    const status = document.querySelector('.ai-check-status')!.textContent!
    for (const text of [ok ? 'Connected' : 'Failed', ok ? '0 ms' : '12 ms', 'd1', 'p1 / m1'])
      expect(status).toContain(text)
    if (!ok) expect(status).toContain('e1')
    expect(status).not.toContain('r1')
    expect(vm.checking.size).toBe(0)
    if (kind === 'model') expect(row.activateFlag).toBe(data.activateFlag)
  })
  it('断网没有响应体时只显示一次重试，恢复后正确显示零毫秒', async () => {
    const vm = mount<{
      testModel: (row: object) => Promise<void>
      debug: (row: object) => Promise<void>
      checking: Set<string>
    }>(kind === 'model' ? Model : Channel)
    await flush()
    const row = { id: '1', modelName: 'm1', name: 'c1', activateFlag: 0 }
    const action = kind === 'model' ? vm.testModel : vm.debug
    mocks.post.mockRejectedValueOnce(new Error('offline')).mockResolvedValueOnce({
      ok: true,
      success: true,
      latencyMs: 0,
      checkedAt: 'd1',
      provider: 'p1',
      model: 'm1',
      activateFlag: 1
    })
    await action(row)
    await flush()
    expect(vm.checking.size).toBe(0)
    expect(document.querySelectorAll('.ai-check-status')).toHaveLength(1)
    expect(document.querySelector('.ai-check-status')?.textContent).toContain(
      en.aiCheck.unavailable
    )
    expect(document.querySelector('.el-message')).toBeNull()
    expect(mocks.post.mock.calls[0][0].showErrorMessage).toBe(false)
    document.querySelector<HTMLButtonElement>('.ai-check-status button')!.click()
    await flush()
    expect(mocks.post).toHaveBeenCalledTimes(2)
    expect(document.querySelector('.ai-check-status')?.textContent).toContain('0 ms')
    expect(document.querySelector('.ai-check-status button')).toBeNull()
    if (kind === 'model') expect(row.activateFlag).toBe(1)
  })

  it('不同行可以并行，迟到的失败不能覆盖较新的成功', async () => {
    const vm = mount<{
      testModel: (row: object) => Promise<void>
      debug: (row: object) => Promise<void>
      checking: Set<string>
    }>(kind === 'model' ? Model : Channel)
    await flush()
    const action = kind === 'model' ? vm.testModel : vm.debug
    const first = deferred<unknown>()
    mocks.post.mockReturnValueOnce(first.promise).mockResolvedValueOnce({
      ok: true,
      success: true,
      latencyMs: 0,
      checkedAt: 'd2',
      model: 'm2',
      activateFlag: 1
    })
    const slow = action({ id: '1', modelName: 'm1', name: 'c1' })
    await action({ id: '2', modelName: 'm2', name: 'c2' })
    expect([...vm.checking]).toEqual(['1'])
    first.reject(new Error('offline'))
    await slow
    await flush()
    expect(vm.checking.size).toBe(0)
    expect(document.querySelector('.ai-check-status')?.textContent).toContain('d2')
    expect(document.querySelector('.ai-check-status button')).toBeNull()
  })

  it('非诊断错误不能吞掉', async () => {
    const error = { code: 400, data: { message: 'e1' } }
    mocks.post.mockRejectedValueOnce(error)
    await expect((kind === 'model' ? fetchTestAiModel : fetchDebugAiChannel)('1')).rejects.toBe(
      error
    )
  })
})

const funnel = {
  appKey: 'a1',
  days: 7,
  steps: 'a,b',
  windowHours: 24,
  stepIndex: 1,
  outcome: 'converted'
} as const
const retention = {
  appKey: 'a1',
  days: 7,
  cohortDate: '2026-12-01',
  dayOffset: 1,
  outcome: 'retained'
} as const
const actor = { userId: 'u1', distinctId: 'd1', lastSessionId: 's1' }
const sample: TrackFunnelUsersResult = {
  stepEvent: 'b',
  stepIndex: 1,
  outcome: 'converted',
  limit: 1,
  totalMatched: 2,
  truncated: true,
  items: [{ ...actor, lastEventTime: 1, reachedStep: 2 }]
}
type Drawer = {
  sessionId: string
  switchOutcome: (value: string) => void
  loading: boolean
  result?: TrackFunnelUsersResult
}
describe('Track 问题单详情', () => {
  type IssuePage = {
    showDetail: (row: { id: string }) => Promise<void>
    detailVisible: boolean
    detailLoading: boolean
    detailError?: { id: string }
  }
  const labels = en.pages.track.errorIssue
  const url = '/api/system/track/error-issues/detail'
  it.each([404, 500, 0])('错误 %s 后在抽屉内重试同一问题单', async (code) => {
    const vm = mount<IssuePage>(ErrorIssue)
    await flush()
    mocks.get
      .mockRejectedValueOnce(code ? { response: { status: code } } : new Error('offline'))
      .mockResolvedValueOnce({ id: 'i1', appKey: 'a1', title: 'issue1', status: 'OPEN' })
    await vm.showDetail({ id: 'i1' })
    await flush()
    expect(vm.detailVisible).toBe(true)
    expect(vm.detailLoading).toBe(false)
    const drawer = document.querySelector('.track-issue-detail')!
    expect(drawer.textContent).toContain(code === 404 ? labels.backendMissing : labels.detailFailed)
    expect(drawer.textContent).not.toContain(
      code === 404 ? labels.detailFailed : labels.backendMissing
    )
    const retry = drawer.querySelector('button')!
    expect(retry.textContent).toContain(labels.reload)
    retry.click()
    await flush()
    expect(mocks.get).toHaveBeenCalledTimes(2)
    for (const [config] of mocks.get.mock.calls) {
      expect(config).toMatchObject({ url, params: { appKey: 'a1', id: 'i1' } })
    }
    expect(drawer.textContent).toContain('issue1')
    expect(vm.detailError).toBeUndefined()
    expect(vm.detailLoading).toBe(false)
  })

  it('切换目标和关闭抽屉都使迟到失败失效', async () => {
    const vm = mount<IssuePage>(ErrorIssue)
    await flush()
    const old = deferred<unknown>()
    const next = deferred<unknown>()
    mocks.get.mockReturnValueOnce(old.promise).mockReturnValueOnce(next.promise)
    const first = vm.showDetail({ id: 'i1' })
    const second = vm.showDetail({ id: 'i2' })
    old.reject(new Error('offline'))
    await first
    expect(vm.detailError).toBeUndefined()
    expect(vm.detailLoading).toBe(true)
    vm.detailVisible = false
    next.reject(new Error('500'))
    await second
    expect(vm.detailError).toBeUndefined()
    expect(vm.detailLoading).toBe(false)
  })
})

describe('Track 样本与下钻', () => {
  it('转化与流失来回切换，老请求后到不能覆盖当前结果或 loading', async () => {
    const first = deferred<TrackFunnelUsersResult>()
    const second = deferred<TrackFunnelUsersResult>()
    const third = deferred<TrackFunnelUsersResult>()
    mocks.get
      .mockReturnValueOnce(first.promise)
      .mockReturnValueOnce(second.promise)
      .mockReturnValueOnce(third.promise)
    const vm = mount<Drawer>(Cohort, { visible: true, mode: 'funnel', query: funnel })
    await flush()
    vm.switchOutcome('dropped')
    expect(mocks.get).toHaveBeenLastCalledWith({
      url: '/api/system/track/funnel/users',
      params: { ...funnel, outcome: 'dropped' },
      showErrorMessage: false
    })
    vm.switchOutcome('converted')
    first.resolve({ ...sample, items: [] })
    await flush()
    expect(vm.loading).toBe(true)
    third.resolve(sample)
    await flush()
    second.reject(new Error('500'))
    await flush()
    expect(vm.result).toEqual(sample)
    expect(document.body.textContent).toContain(en.pages.track.cohort.truncated)
    expect(document.body.textContent).toContain('u1')
    expect(document.body.textContent).toContain('d1')
    expect(document.body.textContent).not.toContain(en.pages.track.cohort.failed)
    const buttons = document.querySelectorAll<HTMLButtonElement>('.cohort-actions button')
    buttons[1].click()
    await flush()
    expect(vm.sessionId).toBe('s1')
    expect(document.body.textContent).toContain('s1')
    buttons[0].click()
    expect(mocks.push).toHaveBeenCalledWith({
      path: '/track/user',
      query: { appKey: 'a1', distinctId: 'd1', userId: 'u1' }
    })
  })
  it('留存失败后重试，切换流失；匿名访客无会话不显示回放', async () => {
    const data: TrackRetentionUsersResult = {
      ...retention,
      cohortSize: 2,
      limit: 1,
      totalMatched: 1,
      truncated: false,
      items: [
        { ...actor, userId: null, lastSessionId: '', firstTime: 1, returnTime: 2, retained: true }
      ]
    }
    mocks.get
      .mockRejectedValueOnce(new Error('500'))
      .mockResolvedValueOnce(data)
      .mockResolvedValueOnce({ ...data, outcome: 'churned', items: [] })
    const vm = mount<Drawer>(Cohort, { visible: true, mode: 'retention', query: retention })
    await flush()
    expect(document.body.textContent).toContain(en.pages.track.cohort.failed)
    document.querySelector<HTMLButtonElement>('.cohort-body button')!.click()
    await flush()
    expect(document.body.textContent).toContain('2026-12-01 · D+1')
    expect(document.querySelectorAll('.cohort-actions button')).toHaveLength(1)
    expect(document.querySelector('.cohort-times')?.textContent).toContain('2')
    vm.switchOutcome('churned')
    await flush()
    expect(mocks.get).toHaveBeenLastCalledWith({
      url: '/api/system/track/retention/users',
      params: { ...retention, outcome: 'churned' },
      showErrorMessage: false
    })
    expect(document.body.textContent).toContain(en.pages.track.cohort.empty)
  })
  it('首步不允许选择流失，缺失会话时只显示轨迹，十进制 ID 原样透传', async () => {
    const userId = (BigInt(Number.MAX_SAFE_INTEGER) + 2n).toString()
    mocks.get.mockResolvedValueOnce({
      ...sample,
      stepIndex: 0,
      stepEvent: 'a',
      items: [{ ...sample.items[0], userId, lastSessionId: '  ' }]
    })
    mount(Cohort, { visible: true, mode: 'funnel', query: { ...funnel, stepIndex: 0 } })
    await flush()
    const dropped = document.querySelector<HTMLInputElement>('input[value="dropped"]')
    expect(dropped?.disabled).toBe(true)
    expect(document.querySelector('.cohort-identity strong')?.textContent).toBe(userId)
    const actions = document.querySelectorAll<HTMLButtonElement>('.cohort-actions button')
    expect(actions).toHaveLength(1)
    actions[0].click()
    expect(mocks.push).toHaveBeenCalledWith({
      path: '/track/user',
      query: { appKey: 'a1', userId, distinctId: 'd1' }
    })
  })

  it('未来留存日由租户日期判断，抽屉内直接说明且不发请求', async () => {
    mount(Cohort, {
      visible: true,
      mode: 'retention',
      query: retention,
      tenantToday: retention.cohortDate
    })
    await flush()
    expect(document.body.textContent).toContain(en.pages.track.cohort.future)
    expect(mocks.get).not.toHaveBeenCalled()
  })

  it('连续切换留存单元格，先前请求的迟到成功不会覆盖新单元格', async () => {
    const old = deferred<TrackRetentionUsersResult>()
    const response = {
      ...retention,
      cohortSize: 2,
      totalMatched: 1,
      limit: 1,
      truncated: false,
      items: [{ ...actor, firstTime: 1, returnTime: 2, retained: true }]
    }
    mocks.get.mockReturnValueOnce(old.promise).mockResolvedValueOnce({
      ...response,
      dayOffset: 2,
      items: [{ ...response.items[0], distinctId: 'd2' }]
    })
    const dayOffset = ref(1)
    mount(
      defineComponent({
        setup: () => () =>
          h(Cohort, {
            mode: 'retention',
            visible: true,
            tenantToday: '2026-12-03',
            query: { ...retention, dayOffset: dayOffset.value }
          })
      })
    )
    await flush()
    dayOffset.value = 2
    await flush()
    old.resolve(response)
    await flush()
    expect(mocks.get).toHaveBeenCalledTimes(2)
    expect(mocks.get.mock.calls[1][0].params).toEqual({ ...retention, dayOffset: 2 })
    expect(document.querySelector('.cohort-identity span')?.textContent).toBe('d2')
  })

  it('实际切换步骤，旧请求后到不能覆盖首步流失说明', async () => {
    const pending = deferred<TrackFunnelUsersResult>()
    mocks.get.mockReturnValueOnce(pending.promise).mockResolvedValueOnce({
      ...sample,
      stepIndex: 0,
      stepEvent: 'a',
      outcome: 'dropped',
      items: [],
      totalMatched: 0,
      truncated: false
    })
    const state = ref({ ...funnel, stepIndex: 1, outcome: 'converted' as 'converted' | 'dropped' })
    mount(
      defineComponent({
        setup: () => () => h(Cohort, { mode: 'funnel', visible: true, query: state.value })
      })
    )
    await flush()
    state.value = { ...funnel, stepIndex: 0, outcome: 'dropped' }
    await flush()
    pending.resolve(sample)
    await flush()
    expect(mocks.get).toHaveBeenLastCalledWith(expect.objectContaining({ params: state.value }))
    expect(document.body.textContent).toContain(en.pages.track.cohort.firstStep)
    expect(document.querySelector('.cohort-row')).toBeNull()
  })
  it('漏斗段按零起始索引，流失 = 上一步人数减本步人数', async () => {
    const vm = mount<{
      steps: { eventName: string }[]
      search: () => Promise<void>
      tableRows: { dropped: number }[]
      openUsers: (index: number, outcome: string) => void
    }>(Funnel)
    vm.steps = [{ eventName: 'a' }, { eventName: 'b' }]
    mocks.get.mockResolvedValueOnce({
      steps: [
        { eventName: 'a', count: 3 },
        { eventName: 'b', count: 1 }
      ]
    })
    await vm.search()
    expect(vm.tableRows[1].dropped).toBe(2)
    mocks.get.mockResolvedValueOnce({ ...sample, outcome: 'dropped' })
    vm.openUsers(1, 'dropped')
    await flush()
    expect(mocks.get).toHaveBeenLastCalledWith(
      expect.objectContaining({ params: { ...funnel, outcome: 'dropped' } })
    )
  })
  it('留存沿用服务端日期，不按浏览器时区推算人群', async () => {
    mocks.get.mockResolvedValueOnce({
      days: 7,
      today: '2026-12-02',
      rows: [{ cohortDate: retention.cohortDate, cohortSize: 2, retained: { 0: 2, 1: 1 } }]
    })
    mount(Retention)
    await flush()
    const buttons = document.querySelectorAll<HTMLButtonElement>('.track-retention-cell button')
    expect(buttons).toHaveLength(2)
    mocks.get.mockResolvedValueOnce({
      ...retention,
      totalMatched: 0,
      limit: 1,
      truncated: false,
      items: []
    })
    buttons[1].click()
    await flush()
    expect(mocks.get).toHaveBeenLastCalledWith(expect.objectContaining({ params: retention }))
  })
  it('用户路由首屏与复用时均自动加载，身份二选一，不进行数值转换', async () => {
    route.query = { appKey: 'a1', distinctId: 'd1', userId: '01' }
    mount(User)
    await flush()
    expect(mocks.get).toHaveBeenCalledWith({
      url: '/api/system/track/user/timeline',
      params: expect.objectContaining({ appKey: 'a1', userId: '01' })
    })
    expect(mocks.get.mock.calls[0][0].params).not.toHaveProperty('distinctId')
    route.query = { appKey: 'a1', distinctId: 'd2' }
    await flush()
    expect(mocks.get).toHaveBeenCalledTimes(2)
    expect(mocks.get.mock.calls[1][0].params).toMatchObject({ appKey: 'a1', distinctId: 'd2' })
    expect(mocks.get.mock.calls[1][0].params).not.toHaveProperty('userId')
  })
  it('相同路由切换应用与用户后仅接收当前结果，移除身份时清除时间线', async () => {
    const userId = (BigInt(Number.MAX_SAFE_INTEGER) + 2n).toString()
    const pending = deferred<TrackUserTimelineResult>()
    mocks.get
      .mockReturnValueOnce(pending.promise)
      .mockResolvedValueOnce({ records: [], nextCursor: null, deviceCount: 2 })
    route.query = { appKey: 'a2', distinctId: 'd1', userId }
    const vm = mount<{ appKey: string; userId?: string; deviceCount: number; searched: boolean }>(
      User
    )
    await flush()
    expect(vm.appKey).toBe('a2')
    expect(vm.userId).toBe(userId)
    expect(mocks.get.mock.calls[0][0].params).toMatchObject({ appKey: 'a2', userId })
    route.query = { appKey: 'a1', distinctId: 'd2' }
    await flush()
    pending.resolve({ records: [], nextCursor: null, deviceCount: 1 })
    await flush()
    expect(vm.appKey).toBe('a1')
    expect(vm.userId).toBeUndefined()
    expect(vm.deviceCount).toBe(2)
    expect(mocks.get.mock.calls[1][0].params).toMatchObject({ appKey: 'a1', distinctId: 'd2' })
    route.query = {}
    await flush()
    expect(vm.searched).toBe(false)
    expect(vm.deviceCount).toBe(0)
    expect(mocks.get).toHaveBeenCalledTimes(2)
  })

  it('错误事件缺少会话或访客标识时独立降级，空白标识也不可操作', async () => {
    const row = reactive<TrackErrorDetailRow>({
      sessionId: ' ',
      distinctId: ' ',
      time: 0,
      eventId: 'e1',
      urlPath: null,
      routePath: null,
      message: null,
      release: null,
      stack: null,
      props: null
    })
    let links!: ReturnType<typeof useErrorLinks>
    mount(
      defineComponent({
        setup() {
          links = useErrorLinks(ref('a1'))
          return () => links.eventActions(row)
        }
      })
    )
    expect(document.querySelectorAll('button')).toHaveLength(0)
    links.openReplay(undefined, 1)
    links.openUser(undefined)
    expect(links.replayVisible.value).toBe(false)
    expect(mocks.push).not.toHaveBeenCalled()
    row.distinctId = 'd1'
    await flush()
    expect(document.querySelectorAll('button')).toHaveLength(1)
    document.querySelector('button')!.click()
    expect(mocks.push).toHaveBeenCalledWith({
      path: '/track/user',
      query: { appKey: 'a1', distinctId: 'd1' }
    })
    row.distinctId = ''
    row.sessionId = 's1'
    await flush()
    expect(document.querySelectorAll('button')).toHaveLength(1)
    document.querySelector('button')!.click()
    expect(links.replayVisible.value).toBe(true)
    expect(links.errorTs.value).toBe(0)
    expect(links.replayAppKey.value).toBe('a1')
    links.openReplay('s2', '')
    expect(links.errorTs.value).toBeUndefined()
  })

  it('错误行快捷操作透传应用、会话、时间与访客标识', async () => {
    const row: TrackErrorDetailRow = {
      appKey: 'a1',
      sessionId: 's1',
      distinctId: 'd1',
      time: 12,
      eventId: 'e1',
      urlPath: null,
      routePath: null,
      release: null,
      message: null,
      props: null,
      stack: null
    }
    let links!: ReturnType<typeof useErrorLinks>
    mount(
      defineComponent({
        setup() {
          links = useErrorLinks(ref('a2'))
          return () => links.eventActions(row)
        }
      })
    )
    const buttons = document.querySelectorAll('button')
    buttons[0].click()
    buttons[1].click()
    expect(mocks.push).toHaveBeenCalledWith({
      path: '/track/user',
      query: { appKey: 'a1', distinctId: 'd1' }
    })
    expect(links.replaySessionId.value).toBe('s1')
    expect(links.replayAppKey.value).toBe('a1')
    expect(links.errorTs.value).toBe(12)
    expect(links.replayVisible.value).toBe(true)
  })
  it('拒绝未授权的用户和回放操作', async () => {
    mocks.perm.mockReturnValue(false)
    let links!: ReturnType<typeof useErrorLinks>
    mount(
      defineComponent({
        setup() {
          links = useErrorLinks(ref('a1'))
          return () => null
        }
      })
    )
    links.openUser('d1')
    links.openReplay('s1', 1)
    expect(mocks.push).not.toHaveBeenCalled()
    expect(links.replayVisible.value).toBe(false)
  })
  it('播放器选择错误所在分段，按该段起点定位', async () => {
    mocks.get
      .mockResolvedValueOnce({
        replay: { appKey: 'a1' },
        blocks: [
          { seq: 0, segmentId: 'a' },
          { seq: 0, segmentId: 'b' }
        ]
      })
      .mockResolvedValueOnce([])
      .mockResolvedValueOnce([
        { type: 2, timestamp: 1 },
        { type: 3, timestamp: 5 }
      ])
      .mockResolvedValueOnce([
        { type: 2, timestamp: 10 },
        { type: 3, timestamp: 15 }
      ])
    const vm = mount<{ onOpened: () => Promise<void> }>(Replay, {
      sessionId: 's1',
      appKey: 'a1',
      visible: true,
      errorTs: 12
    })
    await flush()
    await vm.onOpened()
    expect(mocks.goto).toHaveBeenCalledWith(2, true)
  })
  it('强类型响应与请求参数保真', async () => {
    expectTypeOf<TrackId>().toEqualTypeOf<string | number>()
    expectTypeOf(fetchSaveAiSecret).returns.resolves.toEqualTypeOf<AiSecretSaved>()
    expectTypeOf(fetchTestAiModel).returns.resolves.toEqualTypeOf<AiModelCheckResult>()
    expectTypeOf(fetchDebugAiChannel).returns.resolves.toEqualTypeOf<AiChannelCheckResult>()
    expectTypeOf(fetchTrackFunnelUsers).returns.resolves.toEqualTypeOf<TrackFunnelUsersResult>()
    expectTypeOf(
      fetchTrackRetentionUsers
    ).returns.resolves.toEqualTypeOf<TrackRetentionUsersResult>()
    expectTypeOf(fetchTrackUserTimeline).returns.resolves.toEqualTypeOf<TrackUserTimelineResult>()
    expectTypeOf(fetchTrackErrorDetail).returns.resolves.not.toBeAny()
    await fetchTrackFunnelUsers({ ...funnel, stepIndex: 0, limit: 1 })
    await fetchTrackRetentionUsers({ ...retention, dayOffset: 0, limit: 1 })
    expect(mocks.get.mock.calls.map(([req]) => req.params)).toEqual([
      { ...funnel, stepIndex: 0, limit: 1 },
      { ...retention, dayOffset: 0, limit: 1 }
    ])
  })
})
