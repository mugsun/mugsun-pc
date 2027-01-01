import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import {
  createApp,
  defineComponent,
  h,
  KeepAlive,
  nextTick,
  ref,
  shallowRef,
  type App,
  type Component,
  type ComponentPublicInstance
} from 'vue'
import { createI18n } from 'vue-i18n'
import ElementPlus, { ElMessage, ElMessageBox } from 'element-plus'
import en from '@/locales/langs/en.json'
import zh from '@/locales/langs/zh.json'
import FormDesigner from '@/views/system/form-designer/index.vue'
import { transitionSessionScope } from '@/utils/sessionScope'
import { validateFormSchema } from '@/views/system/form-designer/composables/useFormSchemaValidation'
import {
  clearFormDraft,
  readFormDraft,
  writeFormDraft
} from '@/views/system/form-designer/composables/useFormDraftPersistence'
import {
  diffFormSchema,
  snapshotKey
} from '@/views/system/form-designer/composables/useFormSchemaDiff'
import FlowCenter from '@/views/system/flow-center/index.vue'
import {
  buildApprovalTimeline,
  buildReturnTargetPreview,
  requiresReason,
  validateApprovalOp
} from '@/views/system/flow-center/composables/useApprovalTimeline'
import FlowDef from '@/views/system/flow-def/index.vue'
import {
  filterFlowDefinitions,
  validateFlowDefForPublish
} from '@/views/system/flow-def/composables/useFlowDefValidation'
import FlowGraph from '@/views/system/flow-graph/index.vue'
import { calculateFitZoom } from '@/views/system/flow-graph/composables/useGraphCanvasNav'
import OnlineForm from '@/views/system/online-form/index.vue'
import {
  buildOnlineCsv,
  escapeCsvCell,
  validateOnlineQuery
} from '@/views/system/online-form/composables/useOnlineFormHelpers'

const owner = { tenantId: null, userId: '1' }
const draftUser = { verifiedOwner: owner }
vi.mock('@/store/modules/user', () => ({ useUserStore: () => draftUser }))
const identity = { formId: 'f1', formKey: 'k1' }
const baseline = { schema: '[]', option: '{}' }
const field = { type: 'input', field: 'k1', title: 't1' }
const draft = { ...identity, schema: JSON.stringify([field]), option: '{}', savedAt: 1 }
const storageKey = 'mugsun:form-designer:draft:v2:[null,"1","f1","k1"]'
const task = { instanceId: 'i1', taskId: 't1' }
const visits = [
  { nodeName: 'n1', nodeCode: 'k1', approver: 'u1', flowStatus: 2, createTime: 1000 },
  { nodeName: 'n2', nodeCode: 'k2', handler: 'u2', skipType: 'PASS', createTime: 4000 }
]
const definitions = [
  { flowCode: 'f1', flowName: 'n1', isPublish: 1 },
  { flowCode: 'f2', flowName: 'n2', isPublish: 0 }
]
const candidate = { type: 'user', value: 'u1' }
const node = { name: 'n1', candidates: [candidate], fieldPerms: {} }
const cols = [
  { columnName: 'k1', isQuery: 1, htmlType: 'number', isList: 1, columnComment: 't1' },
  { columnName: 'k2', isQuery: 1, htmlType: 'datetime', isList: 0 },
  { columnName: 'k3', isQuery: 1, htmlType: 'input', isList: 1 }
]

describe('form rules and drafts', () => {
  it('walks conditional rules, ignores layout and accepts the empty root', () => {
    expect(validateFormSchema([])).toEqual({ valid: true, issues: [], errors: 0, warnings: 0 })
    const report = validateFormSchema([
      {
        type: 'fcRow',
        children: [
          field,
          {
            type: 'el-col',
            control: [
              {
                rule: [
                  { ...field, title: ' ' },
                  { type: 'el-input', title: 't2', field: ' ' },
                  { type: 'divider' }
                ]
              }
            ]
          }
        ]
      }
    ])
    expect(report.issues.map((i) => i.code)).toEqual([
      'duplicate_field',
      'empty_label',
      'missing_field'
    ])
    expect(report.issues[0]).toMatchObject({
      field: 'k1',
      path: 'rules[0].children[1].control[0].rule[0]',
      severity: 'error',
      ruleIndex: 0
    })
    expect(new Set(report.issues.map((i) => i.id)).size).toBe(3)
  })
  it('rejects malformed options including nested choices, preserves remote and falsy values', () => {
    const opt = { label: 't1', value: 0 }
    for (const options of [
      [],
      {},
      null,
      [opt, opt],
      [{ label: 't1' }],
      [{ value: 1 }],
      [{ ...opt, children: [{}] }]
    ]) {
      expect(validateFormSchema([{ ...field, type: 'cascader', options }]).issues[0]?.code).toBe(
        'malformed_options'
      )
    }
    expect(
      validateFormSchema([{ ...field, type: 'select', options: [], props: { remote: true } }]).valid
    ).toBe(true)
    expect(
      validateFormSchema([
        { ...field, type: 'radio', options: [opt, { label: 't2', value: false }] }
      ]).valid
    ).toBe(true)
  })
  it('normalizes the ID representation without weakening the form key check', () => {
    const numberId = { formId: 1, formKey: 'k1' }
    const stringId = { ...numberId, formId: '1' }
    const other = { ...stringId, formKey: 'k2' }
    const stored = { ...draft, ...numberId }
    try {
      expect(writeFormDraft(stored, baseline)).toBe(true)
      expect(readFormDraft(stringId)).toEqual(stored)
      expect(readFormDraft(other)).toBeNull()
      clearFormDraft(other)
      expect(readFormDraft(numberId)).toEqual(stored)
      clearFormDraft(stringId)
      expect(readFormDraft(numberId)).toBeNull()
      writeFormDraft({ ...stored, ...stringId }, baseline)
      expect(readFormDraft(numberId)?.formKey).toBe('k1')
    } finally {
      clearFormDraft(numberId)
    }
  })
  it('matches both identity fields, removes corrupt data and handles unavailable storage', () => {
    expect(writeFormDraft(draft, baseline)).toBe(true)
    expect(readFormDraft({ ...identity, formId: 'f2' })).toBeNull()
    const other = { ...identity, formKey: 'k2' }
    expect(readFormDraft(other)).toBeNull()
    clearFormDraft(other)
    expect(readFormDraft(identity)).toEqual(draft)
    localStorage.setItem(storageKey, '{')
    expect(readFormDraft(identity)).toBeNull()
    expect(localStorage.getItem(storageKey)).toBeNull()
    localStorage.setItem(storageKey, JSON.stringify({ owner, draft: { ...draft, schema: '{}' } }))
    expect(readFormDraft(identity)).toBeNull()
    expect(localStorage.getItem(storageKey)).toBeNull()
    vi.spyOn(Storage.prototype, 'setItem').mockImplementationOnce(() => {
      throw new Error('q1')
    })
    expect(writeFormDraft(draft, baseline)).toBe(false)
  })
  it('ignores key order but compares options, validation and control fields', () => {
    const snapshot = (schema: unknown[], option = '{}') => ({
      schema: JSON.stringify(schema),
      option
    })
    expect(snapshotKey(snapshot([field]))).toBe(
      snapshotKey(snapshot([{ field: 'k1', title: 't1', type: 'input' }]))
    )
    const before = snapshot([{ type: 'div', children: [field, { ...field, field: 'k2' }] }])
    const after = snapshot(
      [
        {
          ...field,
          title: 't2',
          validate: [{ required: true }],
          options: [1],
          control: [{ rule: [{ ...field, field: 'k3' }] }]
        }
      ],
      '{"k1":1}'
    )
    const diff = diffFormSchema(before, after)
    expect(diff.counts).toEqual({ added: 1, removed: 1, modified: 1 })
    expect(diff.modified[0].changedProps).toEqual(
      expect.arrayContaining(['title', 'options', 'validate'])
    )
    expect(diff.modified[0].before?.title).toBe('t1')
    expect(diff.modified[0].after).toMatchObject({ required: true, optionsCount: 1 })
    expect(diff.removed[0].field).toBe('k2')
    expect(diff.added[0].field).toBe('k3')
    expect(diff.optionChanged).toBe(true)
    writeFormDraft(draft, baseline)
    writeFormDraft({ ...draft, ...baseline }, baseline)
    expect(readFormDraft(identity)).toBeNull()
  })
  it('reports field order changes as a structural diff', () => {
    const before = {
      schema: JSON.stringify([{ type: 'div', children: [field, { ...field, field: 'k2' }] }]),
      option: '{}'
    }
    const after = {
      schema: JSON.stringify([{ type: 'div', children: [{ ...field, field: 'k2' }, field] }]),
      option: '{}'
    }
    const diff = diffFormSchema(before, after)
    expect(diff.counts).toEqual({ added: 0, modified: 0, removed: 0 })
    expect(diff.structureChanged).toBe(true)
    expect(diff.hasChanges).toBe(true)
  })
})

describe('approval actions and definitions', () => {
  it('prefers supplied durations and degrades gracefully for incomplete records', () => {
    const list = buildApprovalTimeline([
      ...visits,
      { startTime: 1000, endTime: 62000, flowStatus: 9 },
      { durationMs: 2000, startTime: 10, endTime: 20, flowStatus: 4 },
      { nodeName: 'n3' },
      { durationMs: -1, createTime: 'x', startTime: 20, endTime: 10 }
    ])
    expect(list.map((i) => i.durationLabel)).toEqual(['', '3s', '1m 1s', '2s', '', ''])
    expect(list[2].statusTagType).toBe('warning')
    expect(list[3].statusIcon).toBe('ri:close-circle-line')
    expect(list[4].statusTagType).toBe('info')
  })
  it('returns field errors and resolves the historical target and handler', () => {
    for (const action of ['reject', 'rejectNode', 'terminate']) {
      expect(requiresReason(action)).toBe(true)
      expect(validateApprovalOp(action, { message: ' ' }).errors.message).toBeTruthy()
    }
    expect(validateApprovalOp('rejectNode', { message: 't1' }).errors.nodeCode).toBeTruthy()
    expect(validateApprovalOp('transfer', { handlers: [] }).errors.handlers).toBeTruthy()
    expect(validateApprovalOp('copy', { handlers: ['u1'] }).valid).toBe(true)
    expect(buildReturnTargetPreview('reject', visits)).toMatchObject({
      nodeName: 'n2',
      handler: 'u2',
      steps: 1
    })
    expect(buildReturnTargetPreview('rejectNode', visits, visits, 'k1')).toMatchObject({
      nodeCode: 'k1',
      handler: 'u1',
      steps: 2,
      createTime: 1000
    })
    expect(buildReturnTargetPreview('reject', [])).toBeNull()
    expect(buildReturnTargetPreview('rejectNode', visits, visits, 'k3')).toBeNull()
  })
  it('filters code or name, counts by keyword and distinguishes blockers from warnings', () => {
    expect(filterFlowDefinitions(definitions, ' F ', 'published').rows).toEqual([definitions[0]])
    expect(filterFlowDefinitions(definitions, 'N2', 'all').counts).toEqual({
      all: 1,
      unpublished: 1,
      published: 0
    })
    const check = (flowCode: string, nodes: (typeof node)[]) =>
      validateFlowDefForPublish({ flowCode, flowName: 'n1', nodes }, definitions)
    const update = check('f1', [node, { ...node, name: ' n1 ' }])
    expect(update).toMatchObject({ valid: true, warnings: 2 })
    expect(update.issues.map((item) => [item.code, item.severity])).toEqual([
      ['newVersion', 'warning'],
      ['duplicateNode', 'warning']
    ])
    expect(check('f_1', [node]).valid).toBe(true)
    for (const code of ['_f', 'f-1', '1f'])
      expect(check(code, [node]).issues[0].code).toBe('codeInvalid')
    expect(
      check('f3', [{ ...node, candidates: [candidate, { ...candidate, value: ' u1 ' }] }]).issues
    ).toEqual([{ code: 'duplicateCandidate', severity: 'error', nodeIndex: 0 }])
    expect(filterFlowDefinitions(definitions, '', 'unpublished').rows).toEqual([definitions[1]])
    expect(
      check('1', [
        { ...node, name: ' ', candidates: [candidate, candidate] },
        { ...node, candidates: [{ type: 'user', value: ' ' }] }
      ]).issues.map((i) => i.code)
    ).toEqual([
      'codeInvalid',
      'nodeRequired',
      'duplicateCandidate',
      'candidateIncomplete',
      'candidateRequired'
    ])
    expect(validateFlowDefForPublish({ flowName: ' ', flowCode: '', nodes: [] }).errors).toBe(3)
    expect(check('f3', [{ ...node, candidates: [{ type: 'initiator', value: '' }] }]).valid).toBe(
      true
    )
    const incomplete = check('f3', [
      { ...node, candidates: [candidate, { type: 'role', value: ' ' }] }
    ])
    expect(incomplete.valid).toBe(false)
    expect(incomplete.issues).toContainEqual({
      code: 'candidateIncomplete',
      severity: 'error',
      nodeIndex: 0,
      candidateIndex: 1
    })
  })
})

describe('canvas, filters and CSV', () => {
  it('fits without rounding up, clamps extremes and handles missing dimensions', () => {
    expect(calculateFitZoom(99, 100, 100, 100)).toBe(95)
    expect(calculateFitZoom(99, 1, 1, 100)).toBe(60)
    expect(calculateFitZoom(99, 100, 10, 10)).toBe(140)
    expect(calculateFitZoom(0, 1, 1, 1)).toBe(100)
  })
  it('trims query strings before validation, preserves zero and drops reserved or hidden fields', () => {
    const query = {
      k1: ' 0 ',
      k2: ' 2024-02-29 00:00:00 ',
      k3: ' x ',
      k4: 't1',
      tableId: 'f1',
      pageSize: 2
    }
    const result = validateOnlineQuery(query, [
      ...cols,
      { columnName: 'k4', isQuery: 0 },
      { columnName: 'tableId', isQuery: 1 },
      { columnName: 'pageSize', isQuery: 1 }
    ])
    expect(result.valid).toBe(true)
    expect(result.params).toEqual({ k1: '0', k2: '2024-02-29 00:00:00', k3: 'x' })
    expect(query.k3).toBe(' x ')
    expect(validateOnlineQuery({ k3: '  ' }, cols).params).toEqual({})
    expect(validateOnlineQuery({ k3: ' ' + 'x'.repeat(200) + ' ' }, cols).valid).toBe(true)
    expect(validateOnlineQuery({ k2: '2024-04-31 11:00:00' }, cols).valid).toBe(false)
    expect(validateOnlineQuery({ k2: '2024-02-29 12:60:00' }, cols).valid).toBe(false)
  })
  it('accepts only active columns, finite numbers and valid calendar values', () => {
    const valid = validateOnlineQuery({ k1: 0, k2: '2024-02-29 00:00:00', k4: 1, tableId: 'f2' }, [
      ...cols,
      { columnName: 'tableId' }
    ])
    expect(valid.params).toEqual({ k1: 0, k2: '2024-02-29 00:00:00' })
    for (const k1 of ['x', NaN, Infinity, true, '0x1'])
      expect(validateOnlineQuery({ k1 }, cols).valid).toBe(false)
    for (const k2 of ['x', '2023-02-29 00:00:00', '2024-01-01 24:00:00'])
      expect(validateOnlineQuery({ k2 }, cols).errors.k2).toBe('date')
    expect(validateOnlineQuery({ k3: 'x'.repeat(201) }, cols).errors.k3).toBe('length')
  })
  it('exports only visible columns, quotes cells and neutralizes formulas in headers and rows', () => {
    for (const value of ['=1', '+1', '-1', '@x', '\tx', ' =1'])
      expect(escapeCsvCell(value)).toBe("'" + value)
    expect(escapeCsvCell('\rx')).toBe('"\'\rx"')
    expect(buildOnlineCsv(cols, [{ k1: '=1', k2: 'x', k3: 'a,"\nb' }])).toBe(
      '\uFEFFt1,k3\r\n\'=1,"a,""\nb"\r\n'
    )
    expect(buildOnlineCsv([{ columnName: 'k1', columnComment: '+1' }], [{ k1: null }])).toBe(
      "\uFEFF'+1\r\n\r\n"
    )
    expect(buildOnlineCsv([], [{}])).toBe('')
    const format = vi.fn(() => '=1,"x"')
    expect(buildOnlineCsv([cols[0]], [{ k1: 0 }], format)).toBe('\uFEFFt1\r\n"\'=1,""x"""\r\n')
    expect(format).toHaveBeenCalledWith({ k1: 0 }, cols[0])
    expect(buildOnlineCsv([cols[0], cols[0]], [{ k1: 1 }])).toBe('')
  })
  it('keeps the new locales in sync and free of message syntax', () => {
    for (const key of Object.keys(zh.c5LowcodeFlow) as Array<keyof typeof zh.c5LowcodeFlow>) {
      const group = en.c5LowcodeFlow[key]
      expect(Object.keys(group)).toEqual(Object.keys(zh.c5LowcodeFlow[key]))
      expect(Object.values(group).join('')).not.toMatch(/\p{Script=Han}/u)
      expect(
        [...Object.values(group), ...Object.values(zh.c5LowcodeFlow[key])].join('')
      ).not.toMatch(/[@|${}]/)
    }
  })
})

const api = vi.hoisted(() => ({
  fetchFormDetail: vi.fn(),
  fetchSubmitForm: vi.fn(),
  fetchFormPage: vi.fn(),
  fetchFormByKey: vi.fn(),
  fetchFlowMyTodo: vi.fn(),
  fetchFlowClaimList: vi.fn(),
  fetchFlowMyStarted: vi.fn(),
  fetchFlowMyDone: vi.fn(),
  fetchFlowMyCopy: vi.fn(),
  fetchFlowTaskForm: vi.fn(),
  fetchFlowProgress: vi.fn(),
  fetchFlowHistory: vi.fn(),
  fetchFlowTaskButtons: vi.fn(),
  fetchFlowNextApprovers: vi.fn(),
  fetchFlowBackNodes: vi.fn(),
  fetchFlowReject: vi.fn(),
  fetchFlowClaim: vi.fn(),
  fetchFlowRevoke: vi.fn(),
  fetchFlowDefinitions: vi.fn(),
  fetchFlowStartForm: vi.fn(),
  fetchRoleCodeSelect: vi.fn(),
  fetchDeptSelect: vi.fn(),
  fetchFlowDesign: vi.fn(),
  fetchOnlineForms: vi.fn(),
  fetchOnlineMeta: vi.fn(),
  fetchOnlineData: vi.fn()
}))
vi.mock('@/api/system-manage', () => api)
vi.mock('@/api/form', () => api)
vi.mock('@/api/role', () => api)
vi.mock('@/utils/date', () => ({ formatTableTime: String }))
vi.mock('@/utils/permission', () => ({ hasPerm: () => false }))
vi.mock('@/utils/http/error', () => ({ isNoAnswerYet: () => false }))
vi.mock('@/store/modules/dict', () => ({
  useDictStore: () => ({ getItems: () => [], ensure: vi.fn() })
}))
vi.mock('@/hooks/core/useFormDirtyGuard', () => ({
  useFormDirtyGuard: () => ({ markClean: vi.fn(), beforeClose: vi.fn() })
}))
vi.mock('@/components/core/forms/art-button-more/index.vue', () => ({ default: () => null }))
vi.mock('@/components/core/others/art-empty-state/index.vue', () => ({ default: () => null }))
vi.mock('@/views/system/flow-center/components/ApprovalForm.vue', () => ({ default: () => null }))
vi.mock('@/views/system/flow-graph/GraphChain.vue', () => ({ default: () => null }))
vi.mock('@/views/system/flow-graph/flow-ai-apps', () => ({ flowAiAppsStore: { clear: vi.fn() } }))
vi.mock('@/locales', () => ({ $t: (key: string) => key }))
vi.mock('@/plugins/form-create', () => ({ useFcDesigner: vi.fn() }))
vi.mock('@form-create/element-ui', () => ({ default: { parseJson: JSON.parse } }))
vi.mock('@/hooks/core/useUserSelectSearch', () => ({
  useUserSelectSearch: () => ({
    userOptions: ref([]),
    userSearching: ref(false),
    userLoadError: ref(''),
    searchUsers: vi.fn(),
    syncSelected: vi.fn(),
    loadUsers: vi.fn(),
    ensureUsers: vi.fn()
  })
}))
vi.mock('@/hooks', () => import('@/hooks/core/useUserSelectSearch'))

function deferred<T>() {
  let resolve!: (value: T) => void
  const promise = new Promise<T>((done) => {
    resolve = done
  })
  return { resolve, promise }
}
const flush = async () => {
  for (let i = 0; i < 8; i++) await nextTick()
}
const overlay = defineComponent({
  props: { modelValue: Boolean },
  setup(props, { slots }) {
    return () =>
      props.modelValue ? h('aside', [slots.default?.(), h('footer', slots.footer?.())]) : null
  }
})
let schema = '[]'
let option: Record<string, unknown> = {}
const editor = {
  setRule: (rules: unknown[]) => {
    schema = JSON.stringify(rules)
  },
  setOption: (settings: Record<string, unknown>) => {
    option = settings
  },
  getJson: () => schema,
  getOption: () => option
}
let app: App | undefined
function mount<T>(page: Component) {
  const active = ref(true)
  const child = shallowRef<ComponentPublicInstance>()
  const root = document.body.appendChild(document.createElement('div'))
  app = createApp({
    render: () =>
      h(KeepAlive, null, { default: () => (active.value ? h(page, { ref: child }) : null) })
  })
  const i18n = createI18n({ legacy: false, locale: 'en', messages: { zh, en } })
  app.use(i18n)
  app.use(ElementPlus)
  Object.assign(app._context.components, {
    ElDialog: overlay,
    ElDrawer: overlay,
    ElTable: () => null,
    ArtSvgIcon: () => null,
    FcDesigner: defineComponent({
      setup(_, { expose }) {
        expose(editor)
        return () => h('div')
      }
    })
  })
  app.directive('perm', () => {})
  app.mount(root)
  const vm = (child.value!.$ as unknown as { setupState: T }).setupState
  return {
    vm,
    setLocale: (locale: 'zh' | 'en') => {
      i18n.global.locale.value = locale
    },
    leave: async () => {
      active.value = false
      await flush()
    }
  }
}
function press(key: string, options: KeyboardEventInit = {}, target: EventTarget = window) {
  const event = new KeyboardEvent('keydown', { key, bubbles: true, cancelable: true, ...options })
  target.dispatchEvent(event)
  return event.defaultPrevented
}
beforeEach(() => {
  vi.clearAllMocks()
  schema = '[]'
  option = {}
  api.fetchFormPage.mockResolvedValue({ records: [] })
  api.fetchFormDetail.mockResolvedValue({
    id: 'f1',
    formKey: 'k1',
    formSchema: '[]',
    formOption: '{}'
  })
  api.fetchFlowProgress.mockResolvedValue([])
  api.fetchFlowTaskForm.mockResolvedValue({ hasForm: false, data: {} })
  api.fetchFlowHistory.mockResolvedValue(visits)
  api.fetchFlowTaskButtons.mockResolvedValue(['reject', 'rejectNode', 'terminate'])
  api.fetchFlowNextApprovers.mockResolvedValue([])
  api.fetchFlowMyTodo.mockResolvedValue([task])
  api.fetchFlowMyDone.mockResolvedValue([])
  api.fetchFlowClaimList.mockResolvedValue([task])
  api.fetchFlowMyStarted.mockResolvedValue([task])
  api.fetchFlowDefinitions.mockResolvedValue(definitions)
  api.fetchOnlineForms.mockResolvedValue([])
  api.fetchOnlineMeta.mockResolvedValue({ columns: cols })
  api.fetchOnlineData.mockResolvedValue({ records: [{ id: 1, k1: 1 }], totalRow: 1 })
})
afterEach(() => {
  app?.unmount()
  app = undefined
  ElMessage.closeAll()
  document.body.replaceChildren()
  vi.restoreAllMocks()
  vi.unstubAllGlobals()
  vi.useRealTimers()
  localStorage.removeItem(storageKey)
})

interface Designer {
  openDesigner: (row: { id: string; formKey: string }) => Promise<unknown>
  designerVisible: boolean
  designConflict: boolean
  applyLocalDraft: () => void
  dismissLocalDraft: () => void
  pendingDraft: unknown
  openSchemaDiff: () => void
  saveDesign: () => Promise<void>
  schemaDiff: { counts: { added: number } }
}
const target = { id: 'f1', formKey: 'k1' }
describe('designer session', () => {
  it('gates editing and saving until a pending draft is explicitly resolved', async () => {
    writeFormDraft(draft, baseline)
    const mounted = mount<Designer>(FormDesigner)
    await mounted.vm.openDesigner(target)
    await flush()
    expect(mounted.vm.pendingDraft).toBeTruthy()
    expect(document.querySelector('.fd-draft-gate')).not.toBeNull()
    const canvas = document.querySelector<HTMLElement>('.fc-designer-inner')!
    expect(canvas.hasAttribute('inert')).toBe(true)
    expect(document.querySelector('.fd-status button')?.closest('[inert]')).toBeNull()
    expect(schema).toBe(baseline.schema)
    expect(press('s', { metaKey: true })).toBe(true)
    expect(press('s', { ctrlKey: true })).toBe(true)
    mounted.vm.openSchemaDiff()
    expect(mounted.vm.schemaDiff).toBeUndefined()
    await mounted.vm.saveDesign()
    expect(api.fetchSubmitForm).not.toHaveBeenCalled()
    mounted.vm.applyLocalDraft()
    await flush()
    expect(mounted.vm.pendingDraft).toBeNull()
    expect(canvas.hasAttribute('inert')).toBe(false)
    schema = JSON.stringify([{ ...field, title: 't2' }])
    await mounted.leave()
    expect(readFormDraft(identity)?.schema).toBe(schema)
  })
  it('shows reordered server fields in the drawer and flushes on close after discard', async () => {
    const fields = [field, { ...field, field: 'k2' }]
    const formSchema = JSON.stringify(fields)
    api.fetchFormDetail.mockResolvedValueOnce({ ...target, formSchema, formOption: '{}' })
    writeFormDraft(draft, baseline)
    const { vm, setLocale } = mount<Designer>(FormDesigner)
    await vm.openDesigner(target)
    await flush()
    expect(schema).toBe(formSchema)
    vm.dismissLocalDraft()
    await flush()
    expect(document.querySelector('.fc-designer-inner[inert]')).toBeNull()
    expect(document.querySelector('.fd-draft-gate')).toBeNull()
    schema = JSON.stringify(fields.reverse())
    vm.openSchemaDiff()
    for (const locale of ['en', 'zh'] as const) {
      setLocale(locale)
      await flush()
      const labels = (locale === 'en' ? en : zh).c5LowcodeFlow.formDesigner
      expect(document.body.textContent).toContain(labels.structureChanged)
      expect(document.body.textContent).not.toContain(labels.unchanged)
    }
    vm.designerVisible = false
    expect(readFormDraft(identity)?.schema).toBe(schema)
  })

  it('renders the empty and option-only previews and focuses the reported input by name', async () => {
    const { vm } = mount<Designer>(FormDesigner)
    await vm.openDesigner(target)
    vm.openSchemaDiff()
    await flush()
    const labels = en.c5LowcodeFlow.formDesigner
    expect(document.body.textContent).toContain(labels.unchanged)
    option = { k1: 1 }
    vm.openSchemaDiff()
    await flush()
    expect(vm.schemaDiff).toMatchObject({
      counts: { added: 0, modified: 0, removed: 0 },
      optionChanged: true
    })
    expect(document.body.textContent).toContain(labels.optionChanged)
    expect(document.body.textContent).not.toContain(labels.unchanged)
    const input = document.createElement('input')
    input.name = 'k1'
    document.querySelector('.fc-designer-scroll')!.appendChild(input)
    const info = vi.spyOn(ElMessage, 'info')
    schema = JSON.stringify([{ ...field, title: ' ' }])
    await vm.saveDesign()
    await flush()
    document.querySelector<HTMLButtonElement>('.fd-issues button')!.click()
    expect(document.activeElement).toBe(input)
    expect(input.classList.contains('fd-located')).toBe(true)
    expect(info).toHaveBeenCalledWith(expect.stringContaining('rules[0]'))
    expect(api.fetchSubmitForm).not.toHaveBeenCalled()
    expect(document.querySelector('aside footer button:last-child')?.textContent).toContain(
      en.pages.system.formDesigner.saveDesign
    )
  })
  it('ignores shortcuts during load and save and never recreates a submitted draft on cache exit', async () => {
    vi.useFakeTimers()
    const { vm, leave } = mount<Designer>(FormDesigner)
    const opening = vm.openDesigner(target)
    expect(press('s', { ctrlKey: true })).toBe(false)
    await opening
    schema = draft.schema
    vi.advanceTimersByTime(2100)
    expect(readFormDraft(identity)?.schema).toBe(draft.schema)
    const saving = deferred<void>()
    api.fetchSubmitForm.mockReturnValueOnce(saving.promise)
    expect(press('s', { metaKey: true })).toBe(true)
    await flush()
    expect(press('s', { ctrlKey: true })).toBe(false)
    expect(api.fetchSubmitForm).toHaveBeenCalledOnce()
    saving.resolve()
    await flush()
    expect(vm.designerVisible).toBe(false)
    expect(readFormDraft(identity)).toBeNull()
    await leave()
    vi.advanceTimersByTime(4100)
    expect(readFormDraft(identity)).toBeNull()
  })
  it('isolates an open designer and a late save from another owner of the same form', async () => {
    const { vm } = mount<Designer>(FormDesigner)
    const request = deferred<void>()
    try {
      await vm.openDesigner(target)
      schema = draft.schema
      api.fetchSubmitForm.mockReturnValueOnce(request.promise)
      const saving = vm.saveDesign()
      await flush()
      expect(api.fetchSubmitForm).toHaveBeenCalledOnce()
      const submitted = readFormDraft(identity)!
      transitionSessionScope({ reason: 's1' })
      expect(vm.designerVisible).toBe(false)
      draftUser.verifiedOwner = { tenantId: null, userId: '2' }
      transitionSessionScope({ reason: 's2' })
      schema = baseline.schema
      await vm.openDesigner(target)
      expect(vm.pendingDraft).toBeNull()
      expect(readFormDraft(identity)).toBeNull()
      // Even a byte-identical draft with the same timestamp belongs to the second owner.
      expect(writeFormDraft(submitted, baseline)).toBe(true)
      request.resolve()
      await saving
      expect(readFormDraft(identity)).toEqual(submitted)
      expect(vm.designerVisible).toBe(true)
      clearFormDraft(identity)
      draftUser.verifiedOwner = owner
      transitionSessionScope({ reason: 's1' })
      await vm.openDesigner(target)
      expect(vm.pendingDraft).toEqual(submitted)
    } finally {
      request.resolve()
      draftUser.verifiedOwner = owner
    }
  })
  it('cleans up a late success only if no newer draft was saved after closing', async () => {
    const { vm } = mount<Designer>(FormDesigner)
    for (const replace of [false, true]) {
      await vm.openDesigner(target)
      schema = draft.schema
      const request = deferred<void>()
      api.fetchSubmitForm.mockReturnValueOnce(request.promise)
      const saving = vm.saveDesign()
      await flush()
      expect(readFormDraft(identity)?.schema).toBe(draft.schema)
      vm.designerVisible = false
      if (replace) writeFormDraft({ ...draft, savedAt: 2, option: '{"k1":1}' }, baseline)
      request.resolve()
      await saving
      if (replace) expect(readFormDraft(identity)?.savedAt).toBe(2)
      else expect(readFormDraft(identity)).toBeNull()
    }
  })
  it('preserves the pending draft, restores it, previews fields, blocks an invalid save and clears on success', async () => {
    vi.useFakeTimers()
    writeFormDraft(draft, baseline)
    const { vm } = mount<Designer>(FormDesigner)
    expect(press('s', { ctrlKey: true })).toBe(false)
    await vm.openDesigner(target)
    await flush()
    vi.advanceTimersByTime(3000)
    expect(readFormDraft(identity)).toEqual(draft)
    expect(document.body.textContent).toContain(en.c5LowcodeFlow.formDesigner.restore)
    vm.applyLocalDraft()
    expect(schema).toBe(draft.schema)
    vm.openSchemaDiff()
    expect(vm.schemaDiff.counts.added).toBe(1)
    schema = JSON.stringify([field, field])
    expect(press('s', { metaKey: true })).toBe(true)
    await flush()
    expect(api.fetchSubmitForm).not.toHaveBeenCalled()
    expect(document.querySelector('.fd-issues')).not.toBeNull()
    schema = '[]'
    expect(press('s', { ctrlKey: true })).toBe(true)
    expect(press('s', { ctrlKey: true })).toBe(false)
    await flush()
    expect(api.fetchSubmitForm).toHaveBeenCalledOnce()
    expect(readFormDraft(identity)).toBeNull()
    expect(press('s', { ctrlKey: true })).toBe(false)
  })
  it('flushes changes before the first poll and never carries them into a different form', async () => {
    const { vm } = mount<Designer>(FormDesigner)
    await vm.openDesigner(target)
    option = { k1: 1 }
    vm.designerVisible = false
    expect(readFormDraft(identity)?.option).toBe('{"k1":1}')
    const other = { id: 'f2', formKey: 'k2' }
    api.fetchFormDetail.mockResolvedValueOnce({ ...other, formSchema: '[]', formOption: '{}' })
    await vm.openDesigner(other)
    await flush()
    expect(document.body.textContent).not.toContain(en.c5LowcodeFlow.formDesigner.restore)
    expect(option).toEqual({})
    vm.designerVisible = false
    expect(readFormDraft(identity)?.option).toBe('{"k1":1}')
  })
  it('discards, polls only while ready and cleans up on deactivation', async () => {
    vi.useFakeTimers()
    writeFormDraft(draft, baseline)
    const { vm, leave } = mount<Designer>(FormDesigner)
    await vm.openDesigner(target)
    vm.dismissLocalDraft()
    expect(readFormDraft(identity)).toBeNull()
    schema = draft.schema
    vi.advanceTimersByTime(2100)
    expect(readFormDraft(identity)?.schema).toBe(draft.schema)
    schema = '[]'
    vi.advanceTimersByTime(2100)
    expect(readFormDraft(identity)).toBeNull()
    vm.designConflict = true
    expect(press('s', { metaKey: true })).toBe(false)
    await leave()
    schema = draft.schema
    vi.advanceTimersByTime(3000)
    expect(readFormDraft(identity)).toBeNull()
    expect(press('s', { ctrlKey: true })).toBe(false)
  })
})

interface Center {
  tab: string
  onTabChange: (name?: string) => void
  rows: Array<typeof task>
  claim: (row: typeof task) => Promise<void>
  revoke: (row: typeof task) => Promise<void>
  openDetail: (row: typeof task, mode: 'todo') => Promise<unknown>
  opinion: string
  openOp: (action: string) => Promise<void>
  opForm: { message: string; nodeCode: string }
  opVisible: boolean
  submitOp: () => Promise<void>
}
describe('approval session', () => {
  it('updates elapsed units on locale switch and explains targets without history', async () => {
    api.fetchFlowHistory.mockResolvedValueOnce([{ nodeName: 'n1' }, { durationMs: 61000 }])
    const { vm, setLocale } = mount<Center>(FlowCenter)
    await vm.openDetail(task, 'todo')
    await flush()
    const duration = () => document.querySelector('.fc-duration')?.textContent
    expect(duration()).toContain('1m 1s')
    setLocale('zh')
    await flush()
    expect(duration()).toContain('1分 1秒')
    const preview = () => document.querySelector('[data-testid="fc-return-preview"]')?.textContent
    const labels = zh.c5LowcodeFlow.flowCenter
    vm.opinion = ' t1 '
    await vm.openOp('reject')
    await flush()
    expect(preview()).toContain(labels.unknownTarget)
    vm.opVisible = false
    api.fetchFlowBackNodes.mockResolvedValueOnce([{ nodeName: 'n2', nodeCode: 'k2' }])
    await vm.openOp('rejectNode')
    expect(vm.opForm.message).toBe('t1')
    vm.opForm.nodeCode = 'k2'
    await flush()
    expect(preview()).toContain('n2')
    expect(preview()).toContain(labels.missingHistory)
    vm.opVisible = false
    await vm.openOp('terminate')
    expect(vm.opForm.message).toBe('t1')
    vm.opForm.message = ' '
    await vm.submitOp()
    expect(vm.opVisible).toBe(true)
  })
  it('ignores a stale tab event and a late revoke after leaving and returning to the same tab', async () => {
    const { vm } = mount<Center>(FlowCenter)
    vm.tab = 'started'
    vm.onTabChange('started')
    await flush()
    vm.onTabChange('claim')
    expect(api.fetchFlowMyStarted).toHaveBeenCalledOnce()
    const confirmation = deferred<'confirm'>()
    const request = deferred<void>()
    vi.spyOn(ElMessageBox, 'confirm').mockReturnValueOnce(confirmation.promise)
    api.fetchFlowRevoke.mockReturnValueOnce(request.promise)
    const toast = vi.spyOn(ElMessage, 'success')
    const revoke = vm.revoke(vm.rows[0])
    confirmation.resolve('confirm')
    await flush()
    expect(api.fetchFlowRevoke).toHaveBeenCalledOnce()
    vm.tab = 'done'
    vm.onTabChange()
    vm.tab = 'started'
    vm.onTabChange()
    request.resolve()
    await revoke
    await flush()
    expect(api.fetchFlowMyStarted).toHaveBeenCalledTimes(2)
    expect(toast).not.toHaveBeenCalled()
  })
  it('keeps the task locked after closing a pending operation and discards its feedback', async () => {
    const { vm } = mount<Center>(FlowCenter)
    await vm.openDetail(task, 'todo')
    await vm.openOp('reject')
    vm.opForm.message = 't1'
    const request = deferred<void>()
    api.fetchFlowReject.mockReturnValueOnce(request.promise)
    const toast = vi.spyOn(ElMessage, 'success')
    const pending = vm.submitOp()
    vm.opVisible = false
    await vm.openOp('terminate')
    expect(vm.opVisible).toBe(false)
    request.resolve()
    await pending
    expect(toast).not.toHaveBeenCalled()
    await vm.openOp('terminate')
    expect(vm.opVisible).toBe(true)
  })
  it('renders the preview, carries opinion, shows inline errors and invalidates late operations', async () => {
    const { vm } = mount<Center>(FlowCenter)
    await vm.openDetail(task, 'todo')
    vm.opinion = 't1'
    await vm.openOp('reject')
    await flush()
    expect(document.querySelector('.fc-duration')?.textContent).toContain('3s')
    expect(document.querySelector('[data-testid="fc-return-preview"]')?.textContent).toContain('n2')
    expect(vm.opForm.message).toBe('t1')
    vm.opForm.message = ' '
    await vm.submitOp()
    await flush()
    await vi.waitFor(() => {
      expect(document.querySelector('.fc-operation .el-form-item__error')?.textContent).toContain(
        en.c5LowcodeFlow.flowCenter.reasonRequired
      )
    })
    expect(api.fetchFlowReject).not.toHaveBeenCalled()
    document.querySelector<HTMLButtonElement>('.fc-reasons button')?.click()
    expect(vm.opForm.message.trim()).toBeTruthy()
    const slow = deferred<void>()
    const toast = vi.spyOn(ElMessage, 'success')
    api.fetchFlowReject.mockReturnValueOnce(slow.promise)
    const pending = vm.submitOp()
    expect(api.fetchFlowReject).toHaveBeenCalledOnce()
    vm.tab = 'done'
    vm.onTabChange()
    slow.resolve()
    await pending
    await flush()
    expect(vm.opVisible).toBe(false)
    expect(toast).not.toHaveBeenCalled()
    expect(vm.rows).toEqual([])
  })
  it('does not post a missing target and keeps a newer dialog open after an older submission finishes', async () => {
    const { vm } = mount<Center>(FlowCenter)
    await vm.openDetail(task, 'todo')
    api.fetchFlowBackNodes.mockResolvedValueOnce(visits)
    await vm.openOp('rejectNode')
    vm.opForm.message = 't1'
    await vm.submitOp()
    expect(vm.opVisible).toBe(true)
    vm.opForm.nodeCode = 'k1'
    await flush()
    expect(document.querySelector('[data-testid="fc-return-preview"]')?.textContent).toContain('u1')
    vm.opVisible = false
    const slow = deferred<void>()
    api.fetchFlowReject.mockReturnValueOnce(slow.promise)
    await vm.openOp('reject')
    vm.opForm.message = 't1'
    const pending = vm.submitOp()
    expect(api.fetchFlowReject).toHaveBeenCalledOnce()
    await vm.openDetail({ instanceId: 'i2', taskId: 't2' }, 'todo')
    await vm.openOp('terminate')
    vm.opForm.message = 't2'
    slow.resolve()
    await pending
    expect(vm.opVisible).toBe(true)
    expect(vm.opForm.message).toBe('t2')
  })
  it('drops late node choices, claim results and revoke confirmations across tabs or cache exit', async () => {
    const { vm, leave } = mount<Center>(FlowCenter)
    await vm.openDetail(task, 'todo')
    const nodes = deferred<typeof visits>()
    api.fetchFlowBackNodes.mockReturnValueOnce(nodes.promise)
    const op = vm.openOp('rejectNode')
    vm.tab = 'claim'
    vm.onTabChange()
    nodes.resolve(visits)
    await op
    await flush()
    expect(vm.opVisible).toBe(false)
    const claim = deferred<void>()
    const toast = vi.spyOn(ElMessage, 'success')
    api.fetchFlowClaim.mockReturnValueOnce(claim.promise)
    const pendingClaim = vm.claim(vm.rows[0])
    expect(api.fetchFlowClaim).toHaveBeenCalledOnce()
    vm.tab = 'started'
    vm.onTabChange()
    claim.resolve()
    await pendingClaim
    await flush()
    expect(toast).not.toHaveBeenCalled()
    const confirm = deferred<'confirm'>()
    vi.spyOn(ElMessageBox, 'confirm').mockReturnValueOnce(confirm.promise)
    const pendingRevoke = vm.revoke(vm.rows[0])
    expect(ElMessageBox.confirm).toHaveBeenCalledOnce()
    await leave()
    confirm.resolve('confirm')
    await pendingRevoke
    expect(api.fetchFlowRevoke).not.toHaveBeenCalled()
  })
})
interface Definitions {
  keyword: string
  publishFilter: string
  filteredTableData: typeof definitions
  openDesigner: () => void
  designerVisible: boolean
  design: { nodes: Array<typeof node>; formKey: string; flowCode: string; flowName: string }
  permsVisible: boolean
  openPerms: (n: typeof node) => Promise<void>
  start: (row: { flowCode: string }) => Promise<void>
  startVisible: boolean
  startCtx: { flowCode: string }
  startForm: { schema: string }
  loadData: () => Promise<void>
  submitDesign: () => Promise<void>
}
describe('definition session', () => {
  it('prevents late start data from reopening a deactivated definition', async () => {
    const { vm, leave } = mount<Definitions>(FlowDef)
    const current = deferred<unknown>()
    api.fetchFlowStartForm.mockReturnValueOnce(current.promise)
    const start = vm.start(definitions[0])
    await leave()
    current.resolve({ hasForm: true, schema: '[1]' })
    await start
    expect(vm.startVisible).toBe(false)
    expect(vm.startForm.schema).toBe('')
    await vm.start(definitions[1])
    expect(api.fetchFlowStartForm).toHaveBeenCalledOnce()
  })
  it('keeps the newest list and start form, blocks invalid nodes and invalidates permission reads on close', async () => {
    const old = deferred<typeof definitions>()
    api.fetchFlowDefinitions.mockReturnValueOnce(old.promise)
    const { vm } = mount<Definitions>(FlowDef)
    await vm.loadData()
    old.resolve([])
    await flush()
    vm.keyword = 'f1'
    expect(vm.filteredTableData).toEqual([definitions[0]])
    vm.publishFilter = 'unpublished'
    expect(vm.filteredTableData).toEqual([])
    const oldForm = deferred<unknown>()
    api.fetchFlowStartForm
      .mockReturnValueOnce(oldForm.promise)
      .mockResolvedValueOnce({ hasForm: true, schema: '[]' })
    const first = vm.start(definitions[0])
    await vm.start(definitions[1])
    oldForm.resolve({ hasForm: true, schema: '[1]' })
    await first
    expect(vm.startCtx.flowCode).toBe('f2')
    expect(vm.startForm.schema).toBe('[]')
    vm.openDesigner()
    Object.assign(vm.design, {
      flowName: 'n1',
      flowCode: 'f1',
      formKey: 'k1',
      nodes: [{ name: '', candidates: [], fieldPerms: {} }]
    })
    await flush()
    await vm.submitDesign()
    await flush()
    expect(document.querySelector('.flow-node--task.is-invalid')).not.toBeNull()
    expect(api.fetchFlowDesign).not.toHaveBeenCalled()
    const perms = deferred<unknown>()
    api.fetchFormByKey.mockReturnValueOnce(perms.promise)
    const pending = vm.openPerms(vm.design.nodes[0])
    vm.designerVisible = false
    perms.resolve({ formSchema: '[]' })
    await pending
    expect(vm.permsVisible).toBe(false)
  })
})
describe('graph navigation', () => {
  it('handles modified zoom, ignores editable focus and restores browser shortcuts on exit', async () => {
    const { vm, leave } = mount<{ openDesigner: () => void; canvasZoom: number }>(FlowGraph)
    vm.openDesigner()
    await flush()
    for (const modifiers of [{ ctrlKey: true }, { metaKey: true }]) {
      expect(press('=', modifiers)).toBe(true)
      expect(vm.canvasZoom).toBe(110)
      expect(press('-', modifiers)).toBe(true)
      expect(press('+', modifiers)).toBe(true)
      expect(press('0', modifiers)).toBe(true)
      expect(vm.canvasZoom).toBe(100)
      expect(press('f', modifiers)).toBe(false)
      expect(press('ArrowDown', modifiers)).toBe(false)
    }
    const select = document.createElement('div')
    select.setAttribute('role', 'combobox')
    const child = select.appendChild(document.createElement('span'))
    document.body.appendChild(select)
    expect(press('=', { metaKey: true }, child)).toBe(false)
    for (const tag of ['input', 'textarea', 'select']) {
      const control = document.body.appendChild(document.createElement(tag))
      control.focus()
      expect(document.activeElement).toBe(control)
      expect(press('=', { ctrlKey: true })).toBe(false)
      expect(press('-')).toBe(false)
      expect(press('ArrowDown')).toBe(false)
      control.remove()
    }
    expect(vm.canvasZoom).toBe(100)
    expect(press('+')).toBe(true)
    expect(press('f')).toBe(true)
    expect(vm.canvasZoom).toBe(100)
    await leave()
    expect(press('0', { metaKey: true })).toBe(false)
  })
  it('fits and centers the diagram, handles keyboard pan and ignores typing and closed dialogs', async () => {
    const { vm } = mount<{
      openDesigner: () => void
      canvasZoom: number
      designerVisible: boolean
    }>(FlowGraph)
    expect(press('+')).toBe(false)
    vm.openDesigner()
    await flush()
    const view = document.querySelector<HTMLElement>('.fg-canvas-viewport')!
    const stage = document.querySelector<HTMLElement>('.fg-canvas-stage')!
    Object.defineProperties(view, {
      clientWidth: { value: 100 },
      clientHeight: { value: 100 },
      scrollWidth: { value: 200 },
      scrollHeight: { value: 300 }
    })
    Object.defineProperties(stage, { offsetWidth: { value: 300 }, offsetHeight: { value: 100 } })
    document.querySelector<HTMLButtonElement>('[data-testid="fg-zoom-fit"]')!.click()
    await flush()
    expect(vm.canvasZoom).toBe(60)
    expect([view.scrollLeft, view.scrollTop]).toEqual([50, 100])
    press('ArrowDown')
    press('ArrowRight', { shiftKey: true })
    expect([view.scrollLeft, view.scrollTop]).toEqual([210, 148])
    for (const key of ['=', '+', '-']) expect(press(key)).toBe(true)
    expect(vm.canvasZoom).toBe(70)
    press('0')
    expect(vm.canvasZoom).toBe(100)
    for (const tag of ['input', 'select', 'textarea', 'div']) {
      const el = document.body.appendChild(document.createElement(tag))
      if (tag === 'div') el.setAttribute('contenteditable', 'true')
      expect(press('f', {}, el)).toBe(false)
    }
    expect(press('f', { ctrlKey: true })).toBe(false)
    expect(press('F')).toBe(true)
    expect(vm.canvasZoom).toBe(60)
    vm.designerVisible = false
    expect(press('0')).toBe(false)
  })
})
interface Online {
  tableId: string
  query: Record<string, unknown>
  queryErrors: Record<string, string>
  pagination: { size: number; current: number; total: number }
  reload: () => Promise<void>
  downloadCsvSnapshot: () => Promise<void>
  openAdd: () => void
  dialogVisible: boolean
}
describe('online form session', () => {
  it('rejects stale query keys even if they are reintroduced while the new metadata loads', async () => {
    const { vm } = mount<Online>(OnlineForm)
    vm.tableId = 'f1'
    await flush()
    vm.query.k1 = 'x'
    await vm.reload()
    expect(vm.queryErrors.k1).toBe('number')
    const meta = deferred<unknown>()
    api.fetchOnlineMeta.mockReturnValueOnce(meta.promise)
    vm.tableId = 'f2'
    expect(vm.queryErrors).toEqual({})
    expect(vm.query).toEqual({})
    Object.assign(vm.query, { k1: 1, tableId: 'f1', pageSize: 20 })
    meta.resolve({ columns: [cols[2], { columnName: 'tableId', isQuery: 1 }] })
    await flush()
    vm.query.k3 = ' t1 '
    await vm.reload()
    expect(api.fetchOnlineData).toHaveBeenLastCalledWith('f2', {
      k3: 't1',
      pageNum: 1,
      pageSize: 10
    })
  })
  it('checks filters, allowlists requests and cancels queued exports on table switch', async () => {
    const { vm } = mount<Online>(OnlineForm)
    vm.tableId = 'f1'
    await flush()
    vm.query.k1 = 'x'
    await vm.reload()
    expect(vm.queryErrors.k1).toBe('number')
    expect(api.fetchOnlineData).toHaveBeenCalledOnce()
    Object.assign(vm.query, { k1: 2, tableId: 'f2', k4: 1 })
    await vm.reload()
    expect(api.fetchOnlineData).toHaveBeenLastCalledWith('f1', { k1: 2, pageNum: 1, pageSize: 10 })
    const url = vi.fn(() => 'u1')
    vi.stubGlobal(
      'URL',
      class extends URL {
        static createObjectURL = url
        static revokeObjectURL = vi.fn()
      }
    )
    const click = vi.spyOn(HTMLAnchorElement.prototype, 'click').mockImplementation(() => {})
    await vm.downloadCsvSnapshot()
    expect(click).toHaveBeenCalledOnce()
    vm.query.k1 = 'x'
    await vm.downloadCsvSnapshot()
    expect(url).toHaveBeenCalledOnce()
    vm.query.k1 = 2
    const pending = vm.downloadCsvSnapshot()
    vm.openAdd()
    vm.pagination.size = 20
    vm.tableId = 'f2'
    expect(vm.dialogVisible).toBe(false)
    expect(vm.query).toEqual({})
    expect(vm.queryErrors).toEqual({})
    expect(vm.pagination).toMatchObject({ current: 1, total: 0, size: 10 })
    await pending
    await flush()
    expect(url).toHaveBeenCalledOnce()
    expect(api.fetchOnlineData).toHaveBeenLastCalledWith('f2', { pageNum: 1, pageSize: 10 })
  })
})
