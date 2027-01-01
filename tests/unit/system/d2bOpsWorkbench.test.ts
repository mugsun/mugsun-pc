import { readFileSync, readdirSync } from 'node:fs'
import { resolve } from 'node:path'
import { afterEach, describe, expect, it, vi } from 'vitest'
import {
  createApp,
  h,
  KeepAlive,
  nextTick,
  reactive,
  ref,
  type App,
  type Component,
  type ComponentPublicInstance
} from 'vue'
import { createI18n } from 'vue-i18n'
import { createPinia } from 'pinia'
import { createMemoryHistory, createRouter, RouterView } from 'vue-router'
import ElementPlus, { ElMessageBox } from 'element-plus'
import { parse } from '@vue/compiler-sfc'
import { hasGlobalDirtyForm } from '@/hooks/core/useFormDirtyGuard'
import en from '@/locales/langs/en.json'
import Attach from '@/views/system/attach/index.vue'
import ApiKey from '@/views/system/api-key/index.vue'
import OauthClient from '@/views/system/oauth-client/index.vue'
import MessageTemplate from '@/views/system/message-template/index.vue'
import GenScheme from '@/views/system/gen-scheme/index.vue'
import Feedback from '@/views/system/feedback/index.vue'
import Online from '@/views/system/online/index.vue'
import NotifyChannel from '@/views/system/notify-channel/index.vue'
import MessageSend from '@/views/system/message-send/index.vue'
import NoticeDialog from '@/views/system/notice/modules/notice-dialog.vue'
import HelpDoc from '@/views/system/help-doc/index.vue'
import RateLimit from '@/views/system/rate-limit/index.vue'
import GenModeling from '@/views/system/gen-modeling/index.vue'

const api = vi.hoisted(() => ({
  page: vi.fn(async (query: Record<string, unknown>) => ({
    records: [{ id: '1', title: 'Example', code: 'example', status: 0 }],
    totalRow: 85,
    pageNumber: query.pageNum,
    pageSize: query.pageSize
  })),
  columns: vi.fn(async () => ({ configJson: JSON.stringify([{ key: 'code', visible: false }]) })),
  upload: vi.fn(async () => ({ id: 1 })),
  sign: vi.fn(async (): Promise<{ supported: boolean; uploadUrl?: string; ticket?: string }> => ({
    supported: false
  })),
  register: vi.fn(),
  generate: vi.fn(async () => ({ id: 42 })),
  save: vi.fn(),
  send: vi.fn(),
  notice: vi.fn(),
  oauthSave: vi.fn(),
  oauthReset: vi.fn(),
  online: vi.fn(async () => [
    { username: 'Demo', stale: true },
    { username: 'Active', stale: false }
  ]),
  channels: vi.fn(async () => ({
    records: ['in_app', 'mail', 'sms'].map((channel) => ({ channel })),
    totalRow: 3
  })),
  catalog: vi.fn(async () => [{ id: 1, name: 'Root', children: [{ id: 2, name: 'Child' }] }])
}))
vi.mock('@/locales', () => ({ default: { global: { te: () => false } }, $t: (k: string) => k }))
vi.mock('@/api/table-column', () => ({
  fetchGetTableColumn: api.columns,
  fetchSaveTableColumn: vi.fn(),
  fetchResetTableColumn: vi.fn()
}))
vi.mock('@/hooks/core/useCommon', () => ({ useCommon: () => ({ scrollToTop: vi.fn() }) }))
vi.mock('@/hooks', () => ({
  useUserSelectSearch: () => ({
    userOptions: ref([]),
    userSearching: ref(false),
    searchUsers: vi.fn(),
    syncSelected: vi.fn(),
    ensureUsers: vi.fn()
  })
}))
vi.mock('@/api/message', () => ({
  fetchMsgTemplatePage: api.page,
  fetchSaveMsgTemplate: api.save,
  fetchRemoveMsgTemplate: vi.fn(),
  fetchMsgTemplateList: async () => [],
  fetchSendMessage: api.send
}))
vi.mock('@/api/system-manage', () => ({
  fetchCreateAttach: api.register,
  fetchUploadFile: api.upload,
  fetchPresignedPut: api.sign,
  fetchGenerateApiKey: api.generate,
  fetchApiKeyPage: api.page,
  fetchGenSchemePage: api.page,
  fetchSaveGenScheme: api.save,
  fetchOnlineList: api.online,
  fetchNoticeDetail: api.notice,
  fetchDeptSelect: async () => [],
  fetchGenList: async () => [],
  fetchGenMeta: async () => ({ table: { id: 1 }, columns: [{ columnName: 'id' }] })
}))
vi.mock('@/api/oauth', () => ({
  fetchOauthClientPage: api.page,
  fetchSaveOauthClient: api.oauthSave,
  fetchResetOauthSecret: api.oauthReset
}))
vi.mock('@/api/attach', () => ({ fetchAttachPage: api.page }))
vi.mock('@/utils/http', () => ({ default: { request: vi.fn(), download: vi.fn() } }))
vi.mock('@/components/core/forms/art-search-bar/index.vue', () => ({ default: () => null }))
vi.mock('@/components/core/others/art-detail-drawer/index.vue', () => ({ default: () => null }))
vi.mock('@/components/core/others/art-sensitive-text/index.vue', () => ({ default: () => null }))
vi.mock('@/components/core/others/art-copy-button/index.vue', () => ({ default: () => null }))
vi.mock('@/components/core/tables/art-http-method-tag/index.vue', () => ({ default: () => null }))
vi.mock('@/api/feedback', () => ({ fetchFeedbackPage: api.page }))
vi.mock('@/api/notify', () => ({ fetchNotifyChannelPage: api.channels }))
vi.mock('@/api/rate-limit', () => ({ fetchRateLimitPage: api.page, fetchSaveRateLimit: api.save }))
vi.mock('@/api/help-doc', () => ({ fetchHelpCatalogTree: api.catalog, fetchHelpDocPage: api.page }))
vi.mock('@/utils/permission', () => ({ hasPerm: () => false }))
vi.mock('@/components/core/base/art-svg-icon/index.vue', () => ({ default: () => null }))
vi.mock('@/components/core/forms/art-wang-editor/index.vue', () => ({ default: () => null }))
vi.mock('@/components/core/forms/art-button-more/index.vue', () => ({ default: () => null }))

const root = resolve(process.cwd(), 'src/views/system')
const source = (name: string, file = 'index.vue') => readFileSync(resolve(root, name, file), 'utf8')
const tables = [
  'api-key',
  'client',
  'oauth-client',
  'rate-limit',
  'online',
  'oss',
  'changelog',
  'feedback',
  'help-doc',
  'attach',
  'sms',
  'mail-template',
  'message-template',
  'notify-channel',
  'notify-template',
  'message',
  'job-server',
  'gen-datasource',
  'gen-scheme',
  'notice'
]
const pages = [...tables, 'flow-def', 'gen-modeling', 'message-send']
// 逐按钮锁定迁移前的指令与渲染函数判断，保留顺序和重码。括号内是 hasPerm。
const permissions: Record<string, string> = {
  'api-key': 'api-key generate remove edit (log) (remove)',
  client: 'client save remove save (edit) (remove)',
  'oauth-client': 'oauth manage manage manage',
  'rate-limit': 'rate-limit save save remove (edit) (remove)',
  // 批量强退、清理失效会话和单行强退分别在按钮本身校验同一个权限。
  online: 'session kickout kickout kickout',
  oss: 'oss save save edit save (edit) (remove)',
  changelog: 'changelog manage manage manage manage',
  feedback: 'feedback manage manage (manage)',
  'help-doc': 'help manage manage manage manage manage manage manage (manage) (manage)',
  attach: 'file remove (remove)',
  sms: 'sms save save edit save (edit) (remove)',
  'mail-template': 'mail-template save remove save send remove',
  'message-template': 'message manage manage manage manage',
  'notify-channel': 'notify-channel save remove save remove',
  'notify-template': 'notify save remove save remove',
  message: '',
  'job-server': 'job-server save sync remove sync save (remove)',
  'gen-datasource': 'gen-ds save remove save save test remove',
  'gen-scheme': 'gen-scheme save remove save enable remove',
  notice: 'notice manage manage (manage) (manage) (manage)',
  'flow-def': 'flow design design',
  'gen-modeling': 'gen ddl ddl preview edit ddl (ddl)',
  'message-send': 'message manage'
}

describe('D2b 工作台与表单契约', () => {
  it.each(tables)('%s 的主表绑定真实列、数据、刷新和分页', (name) => {
    const s = source(name)
    const template = parse(s).descriptor.template!.content
    expect(s).toContain('useCrud({')
    expect(s).toContain("persistKey: 'sys-" + name + "'")
    expect(s).toContain('urlSync: true')
    expect(s).toContain('shortcuts: true')
    expect(s).toMatch(/\bcolumnsFactory(?:\s*:|\s*\n\s*\}\))/)
    expect(template).toMatch(
      /<ArtTableHeader\b[^>]*v-model:columns="columnChecks"[^>]*@refresh="refreshData"/
    )
    const table = template.match(/<ArtTable\b[\s\S]*?<\/ArtTable>/)?.[0] ?? ''
    expect(table).toContain(':columns="columns"')
    expect(table).toContain(':error-message="error?.message"')
    expect(table).toContain('@retry="refreshData"')
    const data = s.match(/\bdata:\s*(\w+),\s*loading/)?.[1] ?? 'data'
    expect(table).toContain(':data="' + data + ' as CrudRow[]"')
    if (name === 'online') expect(table).not.toContain(':pagination=')
    else {
      expect(table).toContain(':pagination="paginationMobile"')
      expect(table).toContain('@pagination:size-change="handleSizeChange"')
      expect(table).toContain('@pagination:current-change="handleCurrentChange"')
      expect(table).toContain('@reset-filters="')
    }
    if (!['feedback', 'online', 'attach', 'message'].includes(name))
      expect(template).toMatch(/<ElButton\b(?=[^>]*data-gate-action="create")(?=[^>]*v-perm=)/)
  })
  it.each(pages)('%s 的授权表达式、顺序及数量不变', (name) => {
    const [prefix, ...actions] = permissions[name].split(' ')
    const expected = actions.map((action) =>
      action.startsWith('(')
        ? "hasPerm('sys:" + prefix + ':' + action.slice(1, -1) + "')"
        : 'v-perm="\'sys:' + prefix + ':' + action + '\'"'
    )
    const files = readdirSync(resolve(root, name), { recursive: true, encoding: 'utf8' })
      .filter((f) => /\.(vue|ts)$/.test(f))
      .sort()
    const actual = files.flatMap(
      (file) =>
        source(name, file).match(/(?:v-perm|v-auth)="[^"]+"|(?:hasAuth|hasPerm)\('[^']+'\)/g) ?? []
    )
    expect(actual).toEqual(expected)
  })
  it('每一个可编辑弹窗的关闭与取消均经过守卫，读详情和只读结果除外', () => {
    const readonly = new Set(['resultVisible', 'viewVisible', 'ddlVisible'])
    let dialogs = 0
    for (const page of pages) {
      const files = readdirSync(resolve(root, page), { recursive: true, encoding: 'utf8' })
      for (const file of files.filter(
        (f) => f.endsWith('.vue') && !f.endsWith('read-record-dialog.vue')
      )) {
        const s = source(page, file)
        const tmpl = parse(s).descriptor.template!.content
        for (const [dialog] of tmpl.matchAll(/<ElDialog\b[\s\S]*?<\/ElDialog>/g)) {
          const model = dialog.match(/v-model="(\w+)"/)?.[1] ?? ''
          if (readonly.has(model)) continue
          dialogs++
          expect(dialog, page + file).toContain(':close-on-click-modal="false"')
          expect(dialog, page + file).toMatch(/:before-close="before\w*Close"/)
          expect(s).toContain('useFormDirtyGuard(')
          expect(s).toContain('watchRouteLeave: true')
          expect(s).toMatch(/mark\w*Clean\(/)
          if (model !== 'bindingDialog')
            expect(dialog).toMatch(/@click="(?:handleCancel|cancel\w+)"/)
        }
      }
    }
    expect(dialogs).toBe(23)
    for (const name of ['message-send', 'gen-modeling'])
      expect(source(name)).toContain('watchRouteLeave: true')
  })
  it('帮助文档与三张窄表按实际工作台列宽验收', () => {
    for (const [name, max] of Object.entries({
      'help-doc': 510,
      feedback: 960,
      client: 960,
      online: 960,
      sms: 960
    })) {
      const factory = source(name).split('columnsFactory: () => [')[1].split('\n    ]')[0]
      const width = [...factory.matchAll(/\b(?:width|minWidth): (\d+)/g)].reduce(
        (sum, m) => sum + Number(m[1]),
        0
      )
      expect(width, name).toBeGreaterThan(0)
      expect(width, name).toBeLessThanOrEqual(max)
    }
  })
  it('保留一次性凭据、危险确认、上传、富文本、调试与同步动作', () => {
    const actions: Record<string, string[]> = {
      'api-key': [
        'fetchGenerateApiKey(',
        'resultVisible.value = true',
        'confirmDangerAction(',
        'fetchApiKeyLogDetail('
      ],
      'oauth-client': [
        'resetSecret(',
        'resultVisible.value = true',
        'grantList.value',
        'scopeList.value'
      ],
      attach: ['fetchPresignedPut(', 'fetchCreateAttach(', 'fetchUploadFile(', 'previewSrcList'],
      oss: ['probeRow(', 'fetchSaveOss('],
      feedback: ['fetchFeedbackStatus(', 'openAttachment(row)'],
      'help-doc': ['<ArtWangEditor', 'fetchHelpDocDetail(', 'fetchSaveHelpBinding('],
      changelog: ['<ArtWangEditor'],
      sms: ['fetchDebugSms('],
      'job-server': ['syncOne(row)', 'syncAll'],
      'gen-datasource': ['testOne(row)', 'confirmDangerAction('],
      'rate-limit': [
        'fetchRateLimitLogPage(',
        'fetchSaveRateLimit(',
        'windowSeconds: form.windowSeconds'
      ]
    }
    for (const [page, features] of Object.entries(actions))
      for (const feature of features) expect(source(page), page + ' ' + feature).toContain(feature)
  })
})

let app: App | undefined
const flush = async () => {
  await new Promise((resolve) => setTimeout(resolve, 0))
  await nextTick()
}
const press = (key: string) =>
  window.dispatchEvent(new KeyboardEvent('keydown', { key, cancelable: true }))
afterEach(() => {
  app?.unmount()
  app = undefined
  document.body.replaceChildren()
  vi.unstubAllGlobals()
  vi.restoreAllMocks()
  vi.clearAllMocks()
  expect(hasGlobalDirtyForm()).toBe(false)
})
interface Editor {
  form: Record<string, unknown>
  dialogVisible: boolean
  handleCancel: () => Promise<void>
  beforeClose: (done: () => void) => Promise<void>
  submit: () => Promise<void>
}
interface CredentialEditor extends Editor {
  submitting: boolean
  generated: Record<string, unknown>
  resultVisible: boolean
  showCreate: () => void
  showEdit: (row: { id: number; name: string; grantTypes: string }) => void
  showDialog: () => void
  resetSecret: (row: { id: number; name: string }) => Promise<void>
}
interface NoticeEditor {
  formData: { title: string; allVisible: number }
  selectedKeys: string[]
  handleSubmit: () => Promise<void>
}
interface Workbench {
  keyword: string
  search: () => Promise<void>
  resetSearch: () => Promise<void>
  handleCurrentChange: (n: number) => Promise<void>
  handleSizeChange: (n: number) => Promise<void>
}
async function mount<T>(
  page: Component,
  query = '',
  allowCreate = true,
  props: Record<string, unknown> = {},
  options: { cached?: boolean } = {}
) {
  const router = createRouter({
    history: createMemoryHistory(),
    routes: [
      { path: '/work', component: page, props },
      { path: '/away', component: { render: () => null } }
    ]
  })
  await router.push('/work' + query)
  // jsdom 没有布局引擎，给自动宽度的表单标签提供可测量的 CSS 宽度。
  const style = document.createElement('style')
  style.textContent = '.el-form-item__label { width: 96px }'
  document.body.appendChild(style)
  const child = ref<ComponentPublicInstance>()
  const active = ref(true)
  app = createApp({
    render: () =>
      h(RouterView, null, {
        default: ({ Component }: { Component: Component }) => {
          const render = () => (active.value ? h(Component, { ref: child }) : null)
          return options.cached ? h(KeepAlive, null, { default: render }) : render()
        }
      })
  })
  app
    .use(createPinia())
    .use(router)
    .use(createI18n({ legacy: false, locale: 'en', messages: { en } }))
    .use(ElementPlus)
  app.component('ArtSvgIcon', () => null)
  app.component('ArtTable', (await import('@/components/core/tables/art-table/index.vue')).default)
  app.component(
    'ArtTableHeader',
    (await import('@/components/core/tables/art-table-header/index.vue')).default
  )
  app.directive('ripple', {})
  app.directive('perm', {
    mounted(el) {
      if (!allowCreate && el.dataset.gateAction === 'create') el.remove()
    }
  })
  app.mount(document.body.appendChild(document.createElement('div')))
  await flush()
  await flush()
  const vm = (child.value!.$ as unknown as { setupState: T }).setupState
  return { vm, router, active }
}
const errors = () =>
  Array.from(document.querySelectorAll('.el-form-item__error'), (e) => e.textContent)
describe('D2b 真实组件、列偏好、权限与离开拦截', () => {
  it('站内信模板恢复 URL 与列设置，筛选分页互不丢失，路由回退恢复搜索框', async () => {
    const { vm, router } = await mount<Workbench>(
      MessageTemplate,
      '?name=Example&pageNum=2&pageSize=20'
    )
    expect(api.page).toHaveBeenCalledTimes(1)
    expect(api.page).toHaveBeenCalledWith({ name: 'Example', pageNum: 2, pageSize: 20 })
    expect(vm.keyword).toBe('Example')
    expect(api.columns).toHaveBeenCalledWith('sys-message-template')
    expect(document.querySelector('.art-table-header')).toBeTruthy()
    const header = document.querySelector('.art-table .el-table__header')?.textContent
    expect(header).toContain(en.pages.system.messageTemplate.titleLabel)
    expect(header).not.toContain(en.pages.system.messageTemplate.colCode)
    expect(document.querySelector('.el-table__body')?.textContent).toContain('Example')
    vm.keyword = ' Next '
    await vm.search()
    await flush()
    expect(router.currentRoute.value.query).toEqual({ name: 'Next', pageSize: '20' })
    await vm.handleCurrentChange(3)
    expect(api.page).toHaveBeenLastCalledWith({ pageNum: 3, pageSize: 20, name: 'Next' })
    await vm.handleSizeChange(10)
    await vm.resetSearch()
    await flush()
    expect(router.currentRoute.value.query).toEqual({})
    await router.push('/work?name=Back')
    await flush()
    expect(vm.keyword).toBe('Back')
    router.back()
    await flush()
    expect(vm.keyword).toBe('')
  })
  it('快捷键遵守被移除的新增按钮和输入焦点', async () => {
    const { vm } = await mount<Editor>(MessageTemplate, '', false)
    press('n')
    expect(vm.dialogVisible).toBe(false)
    press('/')
    expect(document.activeElement).toBe(document.querySelector('input[type=search]'))
    press('r')
    expect(api.page).toHaveBeenCalledTimes(1)
    ;(document.activeElement as HTMLElement).blur()
    press('r')
    expect(api.page).toHaveBeenCalledTimes(2)
  })
  it('模板新增空提交为英文行内错误，保存失败保留草稿，成功清除登记', async () => {
    const { vm } = await mount<Editor>(MessageTemplate)
    press('n')
    await flush()
    expect(vm.dialogVisible).toBe(true)
    expect(hasGlobalDirtyForm()).toBe(false)
    await vm.submit()
    const { ruleCode, ruleTitle } = en.pages.system.messageTemplate
    await vi.waitFor(() => expect(errors()).toEqual(expect.arrayContaining([ruleCode, ruleTitle])))
    expect(api.save).not.toHaveBeenCalled()
    Object.assign(vm.form, { code: 'draft', title: 'Draft' })
    api.save.mockRejectedValueOnce(new Error('offline')).mockResolvedValueOnce(undefined)
    await vm.submit()
    expect(vm.dialogVisible).toBe(true)
    expect(hasGlobalDirtyForm()).toBe(true)
    await vm.submit()
    expect(vm.dialogVisible).toBe(false)
    expect(api.save).toHaveBeenCalledTimes(2)
    expect(hasGlobalDirtyForm()).toBe(false)
  })
  it('生成方案取消、路由离开及右上角关闭共用放弃确认', async () => {
    const { vm, router } = await mount<Editor & { visible: boolean }>(GenScheme)
    press('n')
    await flush()
    expect(vm.visible).toBe(true)
    expect(hasGlobalDirtyForm()).toBe(false)
    await vm.submit()
    const labels = en.pages.system.genScheme
    await vi.waitFor(() =>
      expect(errors()).toEqual(
        expect.arrayContaining([labels.nameRequired, labels.codeRequired, labels.authorRequired])
      )
    )
    expect(api.save).not.toHaveBeenCalled()
    vm.form.schemeCode = 'draft'
    const confirm = vi
      .spyOn(ElMessageBox, 'confirm')
      .mockRejectedValueOnce('cancel')
      .mockRejectedValueOnce('cancel')
      .mockResolvedValueOnce('confirm')
    await vm.handleCancel()
    expect(vm.visible).toBe(true)
    await router.push('/away')
    expect(router.currentRoute.value.path).toBe('/work')
    expect(vm.form.schemeCode).toBe('draft')
    const done = vi.fn()
    await vm.beforeClose(done)
    expect(done).toHaveBeenCalledOnce()
    expect(confirm).toHaveBeenCalledTimes(3)
    expect(hasGlobalDirtyForm()).toBe(false)
  })
  it('已配置所有内置渠道时隐藏新增、批删与选择列', async () => {
    const { vm } = await mount<Editor & { columns: { type?: string }[] }>(NotifyChannel)
    expect(api.channels).toHaveBeenCalledOnce()
    expect(document.querySelector('[data-gate-action="create"]')).toBeNull()
    expect(document.querySelector('[data-gate-action="delete"]')).toBeNull()
    expect(vm.columns.some((c) => c.type === 'selection')).toBe(false)
    press('n')
    expect(vm.dialogVisible).toBe(false)
  })
  it('在线会话保留失效数和清理操作，无分页或虚构的新增弹窗', async () => {
    const { vm } = await mount<{ staleCount: number }>(Online)
    expect(vm.staleCount).toBe(1)
    const actions = document.querySelectorAll('.online-actions [data-gate-action="delete"]')
    expect(actions).toHaveLength(2)
    expect(actions[1].classList.contains('el-button--warning')).toBe(true)
    expect(document.querySelector('.el-pagination')).toBeNull()
    press('n')
    expect(document.querySelector('.el-dialog')).toBeNull()
  })
  it('反馈筛选保留数值零，重试沿用条件且不把额外 query 发给接口', async () => {
    api.page.mockRejectedValueOnce(new Error('offline'))
    const { vm } = await mount<Workbench & { status?: number }>(Feedback, '?status=0&tab=view')
    expect(vm.status).toBe(0)
    const retry = document.querySelector<HTMLButtonElement>('.art-table [data-gate-action="query"]')
    expect(retry).toBeTruthy()
    retry!.click()
    await flush()
    expect(api.page).toHaveBeenLastCalledWith({
      pageNum: 1,
      pageSize: 10,
      name: undefined,
      status: 0
    })
    expect(api.page).toHaveBeenCalledTimes(2)
    await vm.resetSearch()
    expect(vm.status).toBeUndefined()
  })
  it('限流策略从地址恢复停用状态，空提交不绕过规则校验', async () => {
    const { vm } = await mount<{ ruleSearch: { status: number }; saveRule: () => Promise<void> }>(
      RateLimit,
      '?status=0'
    )
    expect(vm.ruleSearch.status).toBe(0)
    press('n')
    await flush()
    await vm.saveRule()
    const labels = en.pages.system.rateLimit
    await vi.waitFor(() =>
      expect(errors()).toEqual(
        expect.arrayContaining([labels.nameRequired, labels.codeRequired, labels.pathRequired])
      )
    )
    expect(api.save).not.toHaveBeenCalled()
  })
  it('帮助文档刷新保留嵌套目录，切换目录重置标题和页码', async () => {
    const { vm } = await mount<
      Workbench & { onCatalogSelect: (row: { id: number; name: string }) => void }
    >(HelpDoc, '?catalogId=2&title=Topic&pageNum=3')
    expect(api.page).toHaveBeenCalledTimes(1)
    expect(api.page).toHaveBeenCalledWith({
      catalogId: 2,
      title: 'Topic',
      pageNum: 3,
      pageSize: 10
    })
    vm.onCatalogSelect({ id: 1, name: 'Root' })
    await flush()
    expect(vm.keyword).toBe('')
    expect(api.page).toHaveBeenLastCalledWith({
      catalogId: 1,
      title: undefined,
      pageNum: 1,
      pageSize: 10
    })
  })
  it('发信英文必填提示与嵌套变量离开拦截，发送成功后清空', async () => {
    const { vm, router } = await mount<{
      form: { vars: { key: string; value: string }[]; recipientIds: number[]; title: string }
      send: () => Promise<void>
    }>(MessageSend)
    await vm.send()
    const labels = en.pages.system.messageSend
    await vi.waitFor(() =>
      expect(errors()).toEqual(
        expect.arrayContaining([labels.recipientRequired, labels.titleRequired])
      )
    )
    expect(api.send).not.toHaveBeenCalled()
    vm.form.vars.push({ key: 'label', value: 'Draft' })
    vi.spyOn(ElMessageBox, 'confirm').mockRejectedValueOnce('cancel')
    await router.push('/away')
    expect(router.currentRoute.value.path).toBe('/work')
    vm.form.recipientIds = [1]
    vm.form.title = 'Ready'
    await vm.send()
    expect(api.send).toHaveBeenCalledWith(expect.objectContaining({ params: { label: 'Draft' } }))
    expect(hasGlobalDirtyForm()).toBe(false)
  })
  it('公告摘要缺少范围时，等待和失败均禁提交；重试恢复部门与员工且草稿仍脏', async () => {
    const first = Promise.withResolvers<unknown>()
    const retry = Promise.withResolvers<unknown>()
    api.notice.mockReturnValueOnce(first.promise).mockReturnValueOnce(retry.promise)
    const { vm } = await mount<NoticeEditor>(NoticeDialog, '', true, {
      visible: true,
      type: 'edit',
      noticeData: { id: 1, title: 'Title', content: 'Body' },
      onSubmit: api.save
    })
    const button = () =>
      document.querySelector<HTMLButtonElement>('.notice-dialog [data-gate-action="edit"]')!
    const blocked = async () => {
      expect(button().disabled).toBe(true)
      expect(
        document.querySelector<HTMLInputElement>('.notice-dialog input[type="radio"]')?.disabled
      ).toBe(true)
      expect(document.querySelector('.notice-transfer')).toBeNull()
      button().click()
      await vm.handleSubmit()
      expect(api.save).not.toHaveBeenCalled()
    }
    vm.formData.title = 'Draft'
    await blocked()
    first.reject(new Error('offline'))
    await flush()
    await blocked()
    document.querySelector<HTMLButtonElement>('.notice-dialog .el-alert button')!.click()
    await nextTick()
    await blocked()
    const scopeList = [
      { scopeType: 2, scopeId: '7' },
      { scopeType: 1, scopeId: '9' }
    ]
    retry.resolve({ allVisible: 0, scopeList })
    await flush()
    expect(vm.selectedKeys).toEqual(['d:7', 'u:9'])
    expect(hasGlobalDirtyForm()).toBe(true)
    expect(button().disabled).toBe(false)
    await vm.handleSubmit()
    expect(api.save).toHaveBeenCalledExactlyOnceWith(
      expect.objectContaining({
        id: 1,
        title: 'Draft',
        allVisible: 0,
        scopeList
      })
    )
  })
  it.each([{}, { allVisible: 0 }, { id: 2, allVisible: 1 }])(
    '公告详情缺范围、缺自定义列表或目标不符时拒绝提交 %j',
    async (detail) => {
      api.notice.mockResolvedValueOnce(detail)
      const { vm } = await mount<NoticeEditor>(NoticeDialog, '', true, {
        visible: true,
        type: 'edit',
        noticeData: { id: 1, title: 'Title', content: 'Body' },
        onSubmit: api.save
      })
      await vm.handleSubmit()
      expect(api.save).not.toHaveBeenCalled()
      expect(document.querySelector('.notice-dialog .el-alert button')).toBeTruthy()
    }
  )
  it('编辑公告原地切换目标后，旧详情不改新范围，摘要为自定义时也不能提前选人', async () => {
    const old = Promise.withResolvers<unknown>()
    api.notice.mockReturnValueOnce(old.promise).mockResolvedValueOnce({
      allVisible: 0,
      scopeList: [{ scopeType: 1, scopeId: 4 }]
    })
    const props = reactive({
      visible: true,
      type: 'edit',
      noticeData: { id: 1, title: 'A', content: 'Body', allVisible: 0 },
      onSubmit: api.save
    })
    const { vm } = await mount<NoticeEditor>(NoticeDialog, '', true, props)
    expect(document.querySelector('.notice-transfer')).toBeNull()
    props.noticeData = { ...props.noticeData, id: 2, title: 'B' }
    await flush()
    expect(api.notice).toHaveBeenLastCalledWith(2)
    old.resolve({ allVisible: 1 })
    await flush()
    expect(vm.selectedKeys).toEqual(['u:4'])
    expect(vm.formData.allVisible).toBe(0)
    expect(hasGlobalDirtyForm()).toBe(false)
    await vm.handleSubmit()
    expect(api.save).toHaveBeenCalledWith(expect.objectContaining({ id: 2, allVisible: 0 }))
  })
  it('新增公告无需加载详情，默认全部可见', async () => {
    const { vm } = await mount<NoticeEditor>(NoticeDialog, '', true, {
      visible: true,
      type: 'add',
      noticeData: { title: 'New', content: 'Body' },
      onSubmit: api.save
    })
    await vm.handleSubmit()
    expect(api.notice).not.toHaveBeenCalled()
    expect(api.save).toHaveBeenCalledWith(expect.objectContaining({ allVisible: 1, scopeList: [] }))
  })
  it('公告可见范围异步回填不抹掉早先编辑的标题，穿梭框单独修改也触发保护', async () => {
    let finish!: (v: unknown) => void
    api.notice.mockReturnValueOnce(
      new Promise((resolve) => {
        finish = resolve
      })
    )
    const { vm } = await mount<{ formData: { title: string }; selectedKeys: string[] }>(
      NoticeDialog,
      '',
      true,
      { visible: true, type: 'edit', noticeData: { id: 1, title: 'Initial' } }
    )
    expect(hasGlobalDirtyForm()).toBe(false)
    vm.formData.title = 'Changed'
    finish({ allVisible: 0, scopeList: [{ scopeType: 2, scopeId: 2 }] })
    await flush()
    expect(api.notice).toHaveBeenCalledOnce()
    expect(vm.selectedKeys).toEqual(['d:2'])
    expect(hasGlobalDirtyForm()).toBe(true)
    vm.formData.title = 'Initial'
    expect(hasGlobalDirtyForm()).toBe(false)
    vm.selectedKeys = []
    expect(hasGlobalDirtyForm()).toBe(true)
  })
  it('建模草稿替换和字段弹窗可分别保留修改', async () => {
    const { vm } = await mount<{
      candidate: { table: { tableName: string } }
      startBlank: () => Promise<void>
      openColumns: (row: { id: number }) => Promise<void>
      editing: { columns: { columnName: string }[] }
      handleCancel: () => Promise<void>
      colVisible: boolean
    }>(GenModeling)
    await vm.startBlank()
    vm.candidate.table.tableName = 'draft'
    vi.spyOn(ElMessageBox, 'confirm')
      .mockRejectedValueOnce('cancel')
      .mockRejectedValueOnce('cancel')
    await vm.startBlank()
    expect(vm.candidate.table.tableName).toBe('draft')
    await vm.openColumns({ id: 1 })
    vm.editing.columns[0].columnName = 'modified'
    await vm.handleCancel()
    expect(vm.colVisible).toBe(true)
  })
})

describe('D2b 附件与开放平台', () => {
  it('真实附件工作台保留筛选、上传前签发和降级上传，成功刷新首页', async () => {
    const { vm } = await mount<{ handleUpload: (e: Event) => Promise<void> }>(
      Attach,
      '?pageNum=2&ext=png'
    )
    expect(api.columns).toHaveBeenCalledWith('sys-attach')
    expect(api.page).toHaveBeenCalledWith({
      pageNum: 2,
      pageSize: 20,
      ext: 'png',
      filename: undefined
    })
    const input = document.querySelector('input[type=file]')!
    const file = new File(['abc'], 'sample.png', { type: 'image/png' })
    Object.defineProperty(input, 'files', { value: [file] })
    input.dispatchEvent(new Event('change'))
    await flush()
    expect(api.sign).toHaveBeenCalledWith({
      filename: file.name,
      fileSize: 3,
      accessLevel: 'private'
    })
    expect(api.upload).toHaveBeenCalledWith(file)
    expect(api.page).toHaveBeenLastCalledWith({
      pageNum: 1,
      pageSize: 20,
      ext: 'png',
      filename: undefined
    })
    expect(vm.handleUpload).toBeTypeOf('function')
  })
  it.each([201, 403])('直传返回 %i，仅在成功时登记并刷新', async (status) => {
    await mount(Attach)
    const put = vi.fn()
    const open = vi.fn()
    vi.stubGlobal(
      'XMLHttpRequest',
      class {
        upload = {}
        status = status
        open = open
        onload?: () => void
        send(file: File) {
          put(file)
          queueMicrotask(() => this.onload?.())
        }
      }
    )
    api.sign.mockResolvedValueOnce({
      supported: true,
      uploadUrl: '/storage/upload',
      ticket: 'fixture'
    })
    const input = document.querySelector('input[type=file]')!
    const file = new File(['abc'], 'sample.png', { type: 'image/png' })
    Object.defineProperty(input, 'files', { value: [file] })
    input.dispatchEvent(new Event('change'))
    await flush()
    expect(open).toHaveBeenCalledWith('PUT', '/storage/upload')
    expect(put).toHaveBeenCalledWith(file)
    expect(api.upload).not.toHaveBeenCalled()
    expect(api.page).toHaveBeenCalledTimes(status === 201 ? 2 : 1)
    if (status === 201)
      expect(api.register).toHaveBeenCalledWith({ ticket: 'fixture', fileSize: 3 })
    else expect(api.register).not.toHaveBeenCalled()
  })
  it('空文件不申请上传', async () => {
    await mount(Attach)
    const input = document.querySelector('input[type=file]')!
    Object.defineProperty(input, 'files', { value: [new File([], 'empty.png')] })
    input.dispatchEvent(new Event('change'))
    await flush()
    expect(api.sign).not.toHaveBeenCalled()
    expect(api.upload).not.toHaveBeenCalled()
  })
  it('OAuth 新增保存锁住取消、叉号、重复提交、切编辑和路由，按提交快照显示一次性结果', async () => {
    const pending = Promise.withResolvers<unknown>()
    api.oauthSave.mockReturnValueOnce(pending.promise)
    const { vm, router } = await mount<CredentialEditor>(OauthClient, '?pageNum=2')
    vm.showCreate()
    await flush()
    vm.form.name = 'A'
    const saving = vm.submit()
    await vm.submit()
    await vi.waitFor(() => expect(api.oauthSave).toHaveBeenCalledOnce())
    const done = vi.fn()
    await vm.beforeClose(done)
    await vm.handleCancel()
    vm.showEdit({ id: 2, name: 'B', grantTypes: 'authorization_code' })
    await router.push('/away')
    expect(router.currentRoute.value.path).toBe('/work')
    expect(done).not.toHaveBeenCalled()
    expect(vm.dialogVisible).toBe(true)
    expect(vm.form.name).toBe('A')
    expect(document.querySelector<HTMLButtonElement>('.el-dialog__footer button')?.disabled).toBe(
      true
    )
    expect(document.querySelector('.el-dialog__headerbtn')).toBeNull()
    vm.form.id = 2
    expect(api.oauthSave).toHaveBeenCalledExactlyOnceWith(
      expect.objectContaining({ id: null, name: 'A' })
    )
    pending.resolve({ id: 1, clientSecret: 'fixture' })
    await saving
    await flush()
    expect(vm.resultVisible).toBe(true)
    expect(vm.generated.id).toBe(1)
    expect(vm.dialogVisible).toBe(false)
    expect(api.page).toHaveBeenLastCalledWith(expect.objectContaining({ pageNum: 1 }))
    expect(router.currentRoute.value.fullPath).not.toContain('fixture')
    vm.resultVisible = false
    expect(vm.generated).toEqual({})
  })
  it.each(['OAuth', 'API Key'])(
    '%s 被强制失活后，旧保存不能关闭或解锁重新打开的编辑器',
    async (kind) => {
      const oauth = kind === 'OAuth'
      const first = Promise.withResolvers<{ id: number; clientSecret?: string }>()
      const second = Promise.withResolvers<{ id: number }>()
      const save = oauth ? api.oauthSave : api.generate
      save.mockReturnValueOnce(first.promise).mockReturnValueOnce(second.promise)
      const { vm, active } = await mount<CredentialEditor>(
        oauth ? OauthClient : ApiKey,
        '',
        true,
        {},
        { cached: true }
      )
      if (oauth) vm.showCreate()
      else vm.showDialog()
      await flush()
      vm.form.name = 'A'
      const a = vm.submit()
      await vi.waitFor(() => expect(save).toHaveBeenCalledOnce())
      active.value = false
      await flush()
      expect(vm.dialogVisible).toBe(false)
      active.value = true
      await flush()
      if (oauth) vm.showEdit({ id: 2, name: 'B', grantTypes: 'client_credentials' })
      else vm.showDialog()
      await flush()
      vm.form.name = 'B'
      const b = vm.submit()
      await vi.waitFor(() => expect(save).toHaveBeenCalledTimes(2))
      first.resolve({ id: 1, clientSecret: 'fixture' })
      await a
      expect(vm.submitting).toBe(true)
      expect(vm.dialogVisible).toBe(true)
      expect(vm.form.name).toBe('B')
      expect(vm.resultVisible).toBe(false)
      expect(vm.generated).toEqual({})
      second.resolve({ id: 2 })
      await b
      expect(vm.submitting).toBe(false)
      expect(vm.dialogVisible).toBe(false)
      expect(vm.resultVisible).toBe(!oauth)
    }
  )
  it('OAuth 取消重置后释放锁，失活后迟到的确认也不能发起重置', async () => {
    const confirmation = Promise.withResolvers<'confirm'>()
    vi.spyOn(ElMessageBox, 'confirm')
      .mockRejectedValueOnce('cancel')
      .mockReturnValueOnce(confirmation.promise)
    const { vm, active } = await mount<CredentialEditor>(
      OauthClient,
      '',
      true,
      {},
      { cached: true }
    )
    const row = { id: 1, name: 'A' }
    await vm.resetSecret(row)
    expect(vm.submitting).toBe(false)
    const pending = vm.resetSecret(row)
    expect(vm.submitting).toBe(true)
    active.value = false
    await flush()
    confirmation.resolve('confirm')
    await pending
    expect(api.oauthReset).not.toHaveBeenCalled()
    expect(vm.resultVisible).toBe(false)
    expect(vm.generated).toEqual({})
  })
  it.each(['generate', 'reset'])('%s 失活期间完成，返回不持有过期结果', async (action) => {
    const pending = Promise.withResolvers<{ id: number }>()
    const reset = action === 'reset'
    const save = reset ? api.oauthReset : api.generate
    save.mockReturnValueOnce(pending.promise)
    vi.spyOn(ElMessageBox, 'confirm').mockResolvedValue('confirm')
    const { vm, active, router } = await mount<CredentialEditor>(
      reset ? OauthClient : ApiKey,
      '',
      true,
      {},
      { cached: true }
    )
    const row = { id: 1, name: 'A' }
    if (!reset) {
      vm.showDialog()
      await flush()
      vm.form.name = 'A'
    }
    const saving = reset ? vm.resetSecret(row) : vm.submit()
    row.id = 2
    await vi.waitFor(() => expect(save).toHaveBeenCalledOnce())
    if (reset) expect(save).toHaveBeenCalledWith(1)
    await router.push('/away')
    expect(router.currentRoute.value.path).toBe('/work')
    active.value = false
    await flush()
    pending.resolve({ id: 1 })
    await saving
    expect(vm.generated).toEqual({})
    expect(vm.resultVisible).toBe(false)
    active.value = true
    await flush()
    expect(vm.resultVisible).toBe(false)
    expect(router.currentRoute.value.query).toEqual({})
  })
  it('生成期间直接卸载，不缓存迟到结果也不触发刷新', async () => {
    const pending = Promise.withResolvers<{ id: number }>()
    api.generate.mockReturnValueOnce(pending.promise)
    const { vm } = await mount<CredentialEditor>(ApiKey)
    vm.showDialog()
    await flush()
    vm.form.name = 'A'
    const saving = vm.submit()
    await vi.waitFor(() => expect(api.generate).toHaveBeenCalledOnce())
    app!.unmount()
    app = undefined
    pending.resolve({ id: 1 })
    await saving
    expect(vm.generated).toEqual({})
    expect(vm.resultVisible).toBe(false)
    expect(api.page).toHaveBeenCalledOnce()
  })
  it('生成后切换到只读一次性结果，关闭立即清空且未写入 URL', async () => {
    const { vm, router } = await mount<
      Editor & { generated: Record<string, unknown>; resultVisible: boolean }
    >(ApiKey)
    press('n')
    await flush()
    vm.form.name = 'Example'
    expect(hasGlobalDirtyForm()).toBe(true)
    await vm.submit()
    await flush()
    expect(api.generate).toHaveBeenCalledOnce()
    expect(vm.resultVisible).toBe(true)
    expect(vm.dialogVisible).toBe(false)
    expect(hasGlobalDirtyForm()).toBe(false)
    expect(vm.generated.id).toBe(42)
    expect(router.currentRoute.value.query).toEqual({})
    vm.resultVisible = false
    expect(vm.generated).toEqual({})
  })
  it.each([390, 1440])('%i px 下暗色仍可触发新增、取消，并使用对应分页布局', async (width) => {
    const previous = window.innerWidth
    document.documentElement.classList.add('dark')
    try {
      window.innerWidth = width
      window.dispatchEvent(new Event('resize'))
      const { vm } = await mount<Editor>(MessageTemplate)
      expect(!!document.querySelector('.el-pagination__sizes')).toBe(width === 1440)
      press('n')
      await flush()
      expect(vm.dialogVisible).toBe(true)
      await vm.handleCancel()
      expect(vm.dialogVisible).toBe(false)
    } finally {
      document.documentElement.classList.remove('dark')
      window.innerWidth = previous
      window.dispatchEvent(new Event('resize'))
    }
  })
})
