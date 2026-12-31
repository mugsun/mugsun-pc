import { beforeEach, afterEach, describe, expect, it, vi } from 'vitest'
import { createApp, h, nextTick, ref, type App, type Component } from 'vue'
import { createRouter, createMemoryHistory, RouterView } from 'vue-router'
import { createI18n } from 'vue-i18n'
import { createPinia } from 'pinia'
import ElementPlus, { ElMessageBox } from 'element-plus'
import en from '@/locales/langs/en.json'
import zh from '@/locales/langs/zh.json'
import Modeling from '@/views/system/gen-modeling/index.vue'
import Gen from '@/views/system/gen/index.vue'
import Report from '@/views/system/report/index.vue'
import Help from '@/views/system/help-doc/index.vue'
import {
  compareModels,
  gradeDdl,
  moveColumn,
  summarizePlan,
  withAuditFields,
  type Model
} from '@/views/system/gen-modeling/ddlRiskGrader'
import {
  codeLines,
  fileLayer,
  fileTree,
  filterFiles,
  namingKey,
  validateNaming
} from '@/views/system/gen/codePreviewHelper'
import {
  buildSafeCsv,
  csvFilename,
  validateQuery,
  type QueryField
} from '@/views/system/report/reportExportHelper'
import { buildDocOutline, splitHighlightSegments } from '@/views/system/help-doc/docOutlineHelper'

const api = vi.hoisted(() => ({
  fetchGenList: vi.fn(),
  fetchGenMeta: vi.fn(),
  fetchSaveGenMeta: vi.fn(),
  fetchAiDraft: vi.fn(),
  fetchAiConfirm: vi.fn(),
  fetchDdlPreview: vi.fn(),
  fetchDdlCreate: vi.fn(),
  fetchDdlSync: vi.fn(),
  fetchGenDatasource: vi.fn(),
  fetchGenDatasourceOptions: vi.fn(),
  fetchGenTables: vi.fn(),
  fetchEnabledGenScheme: vi.fn(),
  fetchGenPreviewMeta: vi.fn(),
  downloadGenZip: vi.fn(),
  fetchReportDatasets: vi.fn(),
  fetchReportList: vi.fn(),
  fetchReportPreviewDataset: vi.fn(),
  fetchHelpDocDetail: vi.fn(),
  fetchSaveHelpDoc: vi.fn(),
  fetchSaveHelpCatalog: vi.fn(),
  copyText: vi.fn(),
  get: vi.fn(),
  init: vi.fn()
}))
vi.mock('@/api/system-manage', () => api)
vi.mock('@/api/help-doc', () => api)
vi.mock('@/utils/http', () => ({ default: { get: api.get } }))
vi.mock('@/utils/clipboard', () => ({ copyText: api.copyText }))
vi.mock('@/plugins/echarts', () => ({ echarts: { init: api.init } }))
vi.mock('@/store/modules/setting', () => ({ useSettingStore: () => ({ isDark: ref(false) }) }))
vi.mock('@/utils/permission', () => ({ hasPerm: () => true }))
vi.mock('@/locales', () => ({ default: { global: { te: () => false } }, $t: (s: string) => s }))
vi.mock('@/components/core/forms/art-wang-editor/index.vue', () => ({ default: () => null }))
vi.mock('@/components/core/forms/art-button-more/index.vue', () => ({ default: () => null }))
vi.mock('@/components/core/tables/art-table-header/index.vue', () => ({ default: () => null }))
vi.mock('@/components/core/tables/art-table/index.vue', () => ({
  default: {
    setup: (_: unknown, ctx: { slots: { title: (p: unknown) => unknown } }) => () =>
      ctx.slots.title({ row: { id: 'v1', title: '<img> Topic' } })
  }
}))
vi.mock('@/hooks/core/useCrud', () => ({
  useCrud: () => ({
    data: ref([]),
    loading: ref(false),
    error: ref(null),
    columns: ref([]),
    columnChecks: ref([]),
    searchParams: {},
    selectedRows: ref([]),
    paginationMobile: { small: false },
    refreshCreate: vi.fn(),
    refreshUpdate: vi.fn(),
    replaceSearchParams: vi.fn(),
    fetchData: vi.fn(),
    clearSelection: vi.fn()
  })
}))

let app: App | undefined
const routerFor = (component: Component) =>
  createRouter({
    history: createMemoryHistory(),
    routes: [
      { path: '/', component },
      { path: '/next', component: () => null }
    ]
  })
const tick = async () => {
  await new Promise((resolve) => setTimeout(resolve, 0))
  await nextTick()
}
async function mountPage<T>(component: Component) {
  const router = routerFor(component)
  await router.push('/')
  await router.isReady()
  app = createApp({ render: () => h(RouterView) })
  app.use(createPinia()).use(router).use(ElementPlus)
  app.use(createI18n({ legacy: false, locale: 'en', messages: { en, zh } }))
  app.directive('perm', {})
  app.component('ArtSvgIcon', () => null)
  app.mount(document.body.appendChild(document.createElement('div')))
  await tick()
  const instance = router.currentRoute.value.matched[0].instances.default
  const page = (instance as unknown as { $: { setupState: T } }).$.setupState
  return { page, router }
}
beforeEach(() => {
  vi.resetAllMocks()
  api.fetchGenList.mockResolvedValue([])
  api.fetchReportDatasets.mockResolvedValue([])
  api.fetchReportList.mockResolvedValue([])
  api.init.mockImplementation(() => ({ setOption: vi.fn(), resize: vi.fn(), dispose: vi.fn() }))
})
afterEach(() => {
  app?.unmount()
  app = undefined
  document.body.replaceChildren()
  vi.restoreAllMocks()
  vi.unstubAllGlobals()
  vi.useRealTimers()
})

const model = (): Model => ({
  table: { id: 's1', tableName: 'demo_order', tableComment: 'Orders' },
  columns: [
    { columnName: 'id', isRequired: 1, javaType: 'Long' },
    { columnName: 'title', columnType: 'varchar(40)' }
  ]
})

describe('schema plan', () => {
  it.each([null, '', '  ', 'NULL'])(
    'treats %j as an absent default, including required additions',
    (value) => {
      const before = model()
      const after = model()
      after.columns[1].columnDefault = value
      expect(compareModels(before, after)).toEqual([])
      expect(compareModels(after, before)).toEqual([])
      after.columns.push({ columnName: 'n', isRequired: 1, columnDefault: value })
      expect(compareModels(before, after)).toMatchObject([{ risk: 'high', reason: 'required' }])
      after.columns[2].columnDefault = 0
      expect(compareModels(before, after)).toMatchObject([{ risk: 'safe', reason: 'optional' }])
      after.columns[1].columnDefault = 0
      expect(compareModels(before, after)[0]).toMatchObject({ risk: 'caution', reason: 'default' })
    }
  )
  it('compares types, size, nullability, comments, defaults, drops and order', () => {
    const base = model()
    const changed = model()
    expect(compareModels(null, base)[0].risk).toBe('safe')
    expect(compareModels(base, changed)).toEqual([])
    changed.columns[1].columnType = 'varchar(80)'
    changed.columns[0].isRequired = 0
    changed.columns[0].columnDefault = 0
    changed.table.tableComment = 'demo'
    changed.columns.reverse()
    const changes = compareModels(base, changed)
    expect(changes.map((c) => c.reason)).toEqual(['comment', 'longer', 'relax', 'default', 'order'])
    expect(summarizePlan(changes)).toEqual({
      highest: 'caution',
      counts: { safe: 1, caution: 4, high: 0 }
    })
    changed.table.tableComment = base.table.tableComment
    changed.columns[0].columnType = 'varchar(20)'
    changed.columns[0].isRequired = 1
    changed.columns.pop()
    expect(compareModels(base, changed).map((c) => c.reason)).toEqual([
      'shorter',
      'required',
      'drop'
    ])
    changed.columns[0].columnType = 'bigint'
    expect(compareModels(base, changed)[0]).toMatchObject({ reason: 'type', risk: 'high' })
  })
  it('grades multi-action SQL without splitting quoted text or decimals', () => {
    const plan = gradeDdl([
      "ALTER TABLE demo_order ADD COLUMN n decimal(10,2) NOT NULL DEFAULT 0 COMMENT 'a,b;z', DROP COLUMN old",
      'CREATE TABLE demo_order (id int, title text); DROP TABLE old',
      'ALTER TABLE demo_order ALTER COLUMN title DROP NOT NULL, ADD INDEX ix (title)',
      'ALTER TABLE demo_order ADD COLUMN a int NOT NULL, ADD COLUMN b int NULL',
      'ALTER TABLE demo_order MODIFY COLUMN a bigint',
      "COMMENT ON TABLE demo_order IS 'v1'"
    ])
    expect(plan.map((c) => c.risk)).toEqual([
      'safe',
      'high',
      'safe',
      'high',
      'caution',
      'caution',
      'high',
      'safe',
      'high',
      'safe'
    ])
    expect(summarizePlan(plan).highest).toBe('high')
  })
  it('strips SQL comments before grading and fails closed on malformed syntax', () => {
    expect(
      gradeDdl(["ALTER TABLE demo_order /* ' ; DROP COLUMN fake */ DROP COLUMN old"])
    ).toMatchObject([{ risk: 'high', reason: 'drop' }])
    expect(
      gradeDdl(['ALTER TABLE demo_order ADD COLUMN n int NOT NULL /* DEFAULT 0 */'])
    ).toMatchObject([{ risk: 'high', reason: 'required' }])
    for (const sql of [
      "ALTER TABLE demo_order ADD COLUMN n varchar(10) DEFAULT 'x",
      'ALTER TABLE demo_order ADD COLUMN n int /* unfinished',
      'ALTER TABLE demo_order ADD COLUMN n int NOT NULL ( '
    ]) {
      expect(gradeDdl([sql])).toEqual([
        expect.objectContaining({ risk: 'high', reason: 'unknown', subject: sql.trim() })
      ])
    }
  })
  it('ignores quoted keywords, line comments and trailing comment-only fragments', () => {
    const sql =
      "ALTER TABLE t1 ADD COLUMN a int, -- ' , DEFAULT 0\r\nDROP COLUMN b, " +
      'ADD COLUMN c int NOT /* DEFAULT 0 */ NULL COMMENT "DEFAULT 0"; -- v1'
    expect(gradeDdl([sql]).map(({ risk, reason }) => [risk, reason])).toEqual([
      ['safe', 'optional'],
      ['high', 'drop'],
      ['high', 'required']
    ])
    expect(gradeDdl(["ALTER TABLE t1 ADD a text NOT NULL DEFAULT '-- /* v1 */'"])[0].risk).toBe(
      'safe'
    )
    expect(gradeDdl(['ALTER TABLE t1 ADD a int )'])[0].risk).toBe('high')
  })

  it('deduplicates seven audit fields and moves without crossing bounds or mutating input', () => {
    const source = [{ columnName: 'TENANT_ID' }]
    const result = withAuditFields(source)
    expect(result).toMatchObject({ added: 6, skipped: 1 })
    expect(result.columns.map((c) => c.columnName)).toEqual([
      'TENANT_ID',
      'create_user',
      'create_time',
      'update_user',
      'update_time',
      'is_deleted',
      'remark'
    ])
    expect(withAuditFields(result.columns).added).toBe(0)
    expect(source).toHaveLength(1)
    expect(moveColumn(source, 0, -1)).toBe(source)
    expect(moveColumn(source, 0, 1)).toBe(source)
    expect(moveColumn(['a', 'b'], 1, -1)).toEqual(['b', 'a'])
  })
  it('keeps edits through failed stage retries and confirms before saving or syncing', async () => {
    const { page } = await mountPage<{
      startBlank: () => Promise<void>
      candidate: Model
      editing: Model
      applyAuditTemplate: (m: Model) => void
      shiftColumn: (m: Model, i: number, s: 1 | -1) => void
      openColumns: (row: { id: string }) => Promise<void>
      saveColumns: (sync: boolean) => Promise<void>
      applyDdlPlan: () => Promise<void>
      retryStage: (key: string) => Promise<void>
      stages: Record<string, { status: string }>
      summary: { highest: string }
      ddlVisible: boolean
    }>(Modeling)
    await page.startBlank()
    page.applyAuditTemplate(page.candidate)
    expect(page.candidate.columns).toHaveLength(8)
    api.fetchGenMeta.mockRejectedValueOnce(new Error('offline')).mockResolvedValueOnce(model())
    await page.openColumns({ id: 's1' })
    expect(page.stages.columns.status).toBe('failed')
    await page.retryStage('columns')
    page.applyAuditTemplate(page.editing)
    page.shiftColumn(page.editing, 0, 1)
    page.editing.columns[0].isRequired = 1
    await page.saveColumns(true)
    expect(page.summary.highest).toBe('high')
    const confirm = vi
      .spyOn(ElMessageBox, 'confirm')
      .mockRejectedValueOnce('cancel')
      .mockResolvedValue('confirm')
    await page.applyDdlPlan()
    expect(api.fetchSaveGenMeta).not.toHaveBeenCalled()
    expect(api.fetchDdlSync).not.toHaveBeenCalled()
    expect(confirm.mock.calls[0][0]).toContain('title')
    api.fetchDdlSync.mockRejectedValueOnce(new Error('offline')).mockResolvedValueOnce(undefined)
    await page.applyDdlPlan()
    expect(page.stages.apply.status).toBe('failed')
    expect(page.ddlVisible).toBe(true)
    expect(api.fetchSaveGenMeta.mock.calls[0][0].columns[0]).toMatchObject({
      columnName: 'title',
      sort: 1
    })
    await page.retryStage('apply')
    expect(api.fetchSaveGenMeta).toHaveBeenCalledTimes(1)
    expect(api.fetchDdlSync).toHaveBeenCalledTimes(2)
    expect(page.ddlVisible).toBe(false)
  })
})

describe('code generation', () => {
  it('selects the populated spelling and still checks invalid aliases and empty inputs', () => {
    const aliased = {
      packageName: '',
      basePackage: 'com.example.demo',
      className: ' ',
      entityName: 'DemoOrder'
    }
    expect(namingKey(aliased, 'packageName')).toBe('basePackage')
    expect(namingKey(aliased, 'className')).toBe('entityName')
    expect(validateNaming(aliased)).toEqual([])
    expect(
      validateNaming({
        packageName: 'com.example.demo',
        basePackage: '',
        className: 'DemoOrder',
        entityName: ''
      })
    ).toEqual([])
    expect(validateNaming({ ...aliased, basePackage: 'com.class', entityName: 'bad' })).toEqual([
      'packageName',
      'className'
    ])
    expect(validateNaming({ packageName: '', className: '' })).toEqual(['packageName', 'className'])
  })
  it('displays, validates and saves the same name when both spellings exist', async () => {
    const { page } = await mountPage<{
      openConfig: (row: { id: string }) => Promise<void>
      saveConfig: () => Promise<void>
      updateName: (key: string, value: string) => void
      namingErrors: string[]
    }>(Gen)
    api.fetchGenMeta.mockResolvedValue({
      table: {
        id: 'v1',
        packageName: '',
        basePackage: 'com.example.demo',
        className: 'DemoOrder',
        entityName: ''
      },
      columns: []
    })
    await page.openConfig({ id: 'v1' })
    await tick()
    const values = Array.from(
      document.querySelectorAll<HTMLInputElement>('.naming-grid input'),
      (field) => field.value
    )
    expect(values).toContain('com.example.demo')
    expect(values).toContain('DemoOrder')
    page.updateName('packageName', '')
    expect(page.namingErrors).toEqual(['packageName'])
    await page.saveConfig()
    expect(api.fetchSaveGenMeta).not.toHaveBeenCalled()
    page.updateName('packageName', 'com.example.order')
    await page.saveConfig()
    expect(api.fetchSaveGenMeta.mock.calls[0][0].table).toMatchObject({
      basePackage: 'com.example.order',
      packageName: 'com.example.order',
      entityName: 'DemoOrder',
      className: 'DemoOrder'
    })
  })
  it('invalidates late copies on tab changes, closing and unmount', async () => {
    const { page } = await mountPage<{
      openPreview: (row: { id: string; tableName: string }) => Promise<void>
      preview: { activeTab: string }
      resetPreview: () => void
      copied: boolean
      copyActiveCode: () => Promise<void>
    }>(Gen)
    api.fetchGenPreviewMeta.mockResolvedValue({ entity: 'Order', api: 'v1' })
    const row = { id: 'v1', tableName: 'demo_order' }
    await page.openPreview(row)
    const late = Promise.withResolvers<boolean>()
    api.copyText.mockReturnValueOnce(late.promise).mockResolvedValue(true)
    const pending = page.copyActiveCode()
    page.preview.activeTab = 'api'
    page.preview.activeTab = 'entity'
    late.resolve(true)
    await pending
    expect(page.copied).toBe(false)
    await page.copyActiveCode()
    expect(page.copied).toBe(true)
    page.resetPreview()
    expect(page.copied).toBe(false)
    await page.openPreview(row)
    const last = Promise.withResolvers<boolean>()
    api.copyText.mockReturnValueOnce(last.promise)
    const copying = page.copyActiveCode()
    app?.unmount()
    app = undefined
    last.resolve(true)
    await copying
    expect(page.copied).toBe(false)
  })
  it('groups paths, preserves blank lines and rejects malformed names and keywords', () => {
    const files = ['src/Order.java', 'src/Order.vue', 'menu', 'api', 'mapper'].map((key) => ({
      key,
      label: key,
      layer: fileLayer(key)
    }))
    expect(filterFiles(files, 'SRC/order', 'vue').map((f) => f.key)).toEqual(['src/Order.vue'])
    expect(fileTree(files)[0].children).toHaveLength(2)
    expect(codeLines('a\r\n\n')).toEqual(['a', '', ''])
    expect(
      validateNaming({
        tableName: 'demo_order',
        packageName: 'com.example.demo',
        className: 'DemoOrder',
        moduleName: 'demo-order'
      })
    ).toEqual([])
    expect(
      validateNaming({
        tableName: '9bad',
        basePackage: 'com.class.demo',
        moduleName: 'Bad',
        entityName: 'bad'
      })
    ).toHaveLength(4)
    expect(validateNaming({ packageName: 'demo' })).toEqual(['packageName'])
    expect(validateNaming({})).toEqual([])
  })
  it('filters the active source, renders lines, copies it and blocks invalid writes', async () => {
    const { page } = await mountPage<{
      openPreview: (row: { id: string; tableName: string }) => Promise<void>
      preview: { activeTab: string }
      previewLayer: string
      previewQuery: string
      copied: boolean
      copyActiveCode: () => Promise<void>
      openConfig: (row: { id: string }) => Promise<void>
      saveConfig: () => Promise<void>
      doDownload: (row: { id: string; tableName: string }) => Promise<void>
    }>(Gen)
    api.fetchGenPreviewMeta.mockResolvedValue({
      entity: 'Order',
      'src/Order.vue': 'a\nb',
      menu: 's1'
    })
    await page.openPreview({ id: 'v1', tableName: 'demo_order' })
    page.previewLayer = 'vue'
    await tick()
    expect(page.preview.activeTab).toBe('src/Order.vue')
    expect(document.querySelectorAll('.line-number')).toHaveLength(2)
    api.copyText.mockResolvedValue(true)
    vi.useFakeTimers()
    await page.copyActiveCode()
    expect(api.copyText).toHaveBeenCalledWith('a\nb')
    expect(page.copied).toBe(true)
    vi.advanceTimersByTime(2001)
    expect(page.copied).toBe(false)
    vi.useRealTimers()
    page.previewQuery = 'none'
    await nextTick()
    expect(page.preview.activeTab).toBe('')
    api.fetchGenMeta.mockResolvedValue({
      table: { id: 'v1', basePackage: 'com.class' },
      columns: []
    })
    await page.openConfig({ id: 'v1' })
    await page.saveConfig()
    await page.doDownload({ id: 'v1', tableName: '-bad' })
    expect(api.fetchSaveGenMeta).not.toHaveBeenCalled()
    expect(api.downloadGenZip).not.toHaveBeenCalled()
  })
})

describe('reporting', () => {
  it('sanitizes filenames including reserved devices, path separators and control characters', () => {
    expect(csvFilename(' ../demo/order?.CSV ')).toBe('_demo_order_.csv')
    expect(csvFilename('demo\u202Eorder')).toBe('demo_order.csv')
    expect(csvFilename('CON')).toBe('_CON.csv')
    expect(csvFilename(' .. ')).toBe('report.csv')
    expect(csvFilename('x'.repeat(80))).toHaveLength(64)
  })
  it('downloads only ready rows, then revokes the URL even on click failure', async () => {
    const { page } = await mountPage<{
      preview: (row: { reportName: string; reportKey: string }) => Promise<void>
      downloadChartCsv: (idx: number) => void
    }>(Report)
    const create = vi.fn(() => 'blob:v1')
    const revoke = vi.fn()
    class DownloadUrl extends URL {
      static createObjectURL = create
      static revokeObjectURL = revoke
    }
    vi.stubGlobal('URL', DownloadUrl)
    const click = vi.spyOn(HTMLAnchorElement.prototype, 'click').mockImplementation(() => {})
    const row = { reportName: 'demo/order', reportKey: 's1' }
    api.fetchReportPreviewDataset
      .mockRejectedValueOnce(new Error('offline'))
      .mockResolvedValueOnce([])
      .mockResolvedValueOnce([{ name: 'n', value: 0 }])
    await page.preview(row)
    page.downloadChartCsv(0)
    await page.preview(row)
    page.downloadChartCsv(0)
    expect(create).not.toHaveBeenCalled()
    await page.preview(row)
    vi.useFakeTimers()
    page.downloadChartCsv(0)
    expect(click.mock.contexts[0].download).toBe('demo_order.csv')
    expect(revoke).not.toHaveBeenCalled()
    vi.advanceTimersByTime(1000)
    expect(revoke).toHaveBeenCalledWith('blob:v1')
    click.mockImplementationOnce(() => {
      throw new Error('cancel')
    })
    expect(() => page.downloadChartCsv(0)).toThrow('cancel')
    vi.advanceTimersByTime(1000)
    expect(revoke).toHaveBeenCalledTimes(2)
  })
  it('neutralizes formula prefixes, quotes, separators and line breaks', () => {
    expect(
      buildSafeCsv([
        ['=1', '+2', '-3', '@a', '\tb', '\rc', '  =1'],
        ['a,b', '"x"', 'a\nb', 0]
      ])
    ).toBe('\uFEFF\'=1,\'+2,\'-3,\'@a,\'\tb,"\'\rc",\'  =1\r\n"a,b","""x""","a\nb",0\r\n')
  })
  it('rejects bad dates, missing, duplicate or reserved names and invalid numbers', () => {
    const fields: QueryField[] = [
      { name: 'startDate', type: 'date', value: '2026-02-28' },
      { name: 'endDate', type: 'date', value: '2026-02-20' },
      { name: 'n', type: 'number', min: 1, max: 8, value: '0' },
      { name: 'n', type: 'text', value: 'x' },
      { name: 'key', type: 'text', value: 'x' },
      { name: 'x', type: 'text', required: true, value: ' ' },
      { name: 'v', type: 'number', value: '1e3' },
      { name: 'date', type: 'date', value: '2026-02-29' },
      { name: 'bad-name', type: 'text', value: 'v1' }
    ]
    expect(validateQuery(fields).errors).toEqual({
      1: 'order',
      2: 'range',
      3: 'name',
      4: 'name',
      5: 'required',
      6: 'format',
      7: 'date',
      8: 'name'
    })
  })
  it('keeps errors, empty results and zero values separate and applies only valid filters', async () => {
    api.fetchReportList.mockRejectedValueOnce(new Error('offline'))
    const { page } = await mountPage<{
      preview: (row: { reportName: string; charts: string }) => Promise<void>
      previewCharts: { status: string; duration: number }[]
      queryFields: QueryField[]
      runQuery: () => Promise<void>
      listFailed: boolean
      loadData: () => Promise<void>
    }>(Report)
    expect(page.listFailed).toBe(true)
    await page.loadData()
    expect(page.listFailed).toBe(false)
    api.fetchReportPreviewDataset
      .mockRejectedValueOnce(new Error('offline'))
      .mockResolvedValueOnce([])
      .mockResolvedValueOnce([{ name: 'n', value: 0 }])
      .mockResolvedValueOnce([])
    await page.preview({
      reportName: 'demo',
      charts: JSON.stringify(
        ['a', 'b', 'c'].map((dataset) => ({ dataset, title: dataset, chartType: 'bar' }))
      )
    })
    await tick()
    expect(page.previewCharts.map((c) => c.status)).toEqual(['error', 'empty', 'ready'])
    expect(page.previewCharts[2].duration).toBeGreaterThanOrEqual(0)
    expect(document.querySelectorAll('.query-stats')).toHaveLength(2)
    expect(document.querySelectorAll('.dashboard-cell [data-gate-action="export"]')).toHaveLength(1)
    document.querySelector<HTMLButtonElement>('.dashboard-cell[data-state="error"] button')!.click()
    await tick()
    expect(api.fetchReportPreviewDataset).toHaveBeenCalledTimes(4)
    page.queryFields.push({ name: 'limit', value: 'bad', type: 'number' })
    await page.runQuery()
    expect(api.get).not.toHaveBeenCalled()
    page.queryFields[2].value = '3'
    api.get.mockResolvedValue([])
    await page.runQuery()
    expect(api.get).toHaveBeenCalledWith(
      expect.objectContaining({ params: { key: 'b', limit: 3 } })
    )
  })
})

describe('help documents', () => {
  it('builds a stable nested outline and treats search terms as text', () => {
    const html =
      '<h1 id="bad">Intro</h1><h3>Intro</h3><h4><b>Notes</b></h4><h5>Skip</h5><img onerror="bad"><script>bad</script>'
    const { tree, fragment, headings } = buildDocOutline(html)
    expect(headings.map((h) => h.id)).toEqual([
      'help-toc-intro',
      'help-toc-intro-2',
      'help-toc-notes'
    ])
    expect(buildDocOutline(html).headings).toEqual(headings)
    expect(tree[0].children[0].children[0].title).toBe('Notes')
    expect(fragment.querySelectorAll('[data-toc-id]')).toHaveLength(3)
    expect(fragment.querySelector('[onerror],script,[id=bad]')).toBeNull()
    expect(
      splitHighlightSegments('A.b a.B', 'a.b')
        .filter((s) => s.match)
        .map((s) => s.text)
    ).toEqual(['A.b', 'a.B'])
    expect(splitHighlightSegments('[x]', '[x]')).toEqual([{ text: '[x]', match: true }])
  })
  it('jumps within sanitized content and protects edits on switch, cancel and navigation', async () => {
    const { page, router } = await mountPage<{
      keyword: string
      openDocument: (row: { id: string }) => Promise<void>
      viewVisible: boolean
      jumpToHeading: (id: string) => void
      activeHeading: string
      showDocDialog: (mode: string) => Promise<void>
      docForm: { title: string }
      docDirty: boolean
      docDialog: boolean
      cancelDoc: () => Promise<void>
      showCatalogDialog: (mode: string) => Promise<void>
      catalogDialog: boolean
      catalogForm: { name: string }
      catalogDirty: boolean
      cancelCatalog: () => Promise<void>
    }>(Help)
    page.keyword = '<img>'
    api.fetchHelpDocDetail.mockResolvedValue({
      title: 'Topic',
      content: '<h1>A</h1><h2 onclick="bad">B</h2><script>bad</script>'
    })
    await page.openDocument({ id: 'v1' })
    await tick()
    expect(document.querySelector('.help-search-mark')?.textContent).toBe('<img>')
    expect(document.querySelector('.help-search-mark img')).toBeNull()
    expect(document.querySelector('.help-content [onclick], .help-content script')).toBeNull()
    const heading = document.querySelector('.help-content h2')
    expect(heading?.id).toBe('help-toc-b')
    Object.defineProperty(heading, 'scrollIntoView', { value: undefined, configurable: true })
    page.jumpToHeading('missing')
    expect(page.activeHeading).toBe('help-toc-a')
    page.jumpToHeading('help-toc-b')
    expect(page.activeHeading).toBe('help-toc-b')
    page.viewVisible = false
    await page.showDocDialog('add')
    page.docForm.title = 'Topic'
    expect(page.docDirty).toBe(true)
    const guard = vi.spyOn(ElMessageBox, 'confirm').mockRejectedValue('cancel')
    await page.showCatalogDialog('add')
    await page.cancelDoc()
    await router.push('/next')
    expect(router.currentRoute.value.path).toBe('/')
    expect(page.docDialog).toBe(true)
    expect(page.catalogDialog).toBe(false)
    guard.mockResolvedValueOnce('confirm')
    await page.showCatalogDialog('add')
    expect(page.docDirty).toBe(false)
    page.catalogForm.name = 'demo'
    await page.cancelCatalog()
    expect(page.catalogDirty).toBe(true)
    expect(page.catalogDialog).toBe(true)
  })
})

describe('stage isolation and recovery', () => {
  it('recovers a malformed draft and previews force sync before writing', async () => {
    const { page } = await mountPage<{
      nl: string
      genDraft: () => Promise<void>
      retryStage: (stage: string) => Promise<void>
      stages: Record<string, { status: string }>
      candidate: Model
      doSync: (row: { id: string; tableName: string }, force: boolean) => Promise<void>
      summary: { highest: string }
      applyDdlPlan: () => Promise<void>
    }>(Modeling)
    page.nl = 'demo_order'
    api.fetchAiDraft.mockResolvedValueOnce({}).mockResolvedValueOnce(model())
    await page.genDraft()
    expect(page.stages.draft.status).toBe('failed')
    expect(page.nl).toBe('demo_order')
    await page.retryStage('draft')
    expect(page.candidate.table.tableName).toBe('demo_order')
    api.fetchDdlPreview
      .mockRejectedValueOnce(new Error('offline'))
      .mockResolvedValueOnce(['ALTER TABLE demo_order DROP COLUMN title'])
    await page.doSync({ id: 's1', tableName: 'demo_order' }, true)
    expect(page.stages.preview.status).toBe('failed')
    await page.retryStage('preview')
    expect(api.fetchDdlPreview).toHaveBeenLastCalledWith('s1', true)
    expect(api.fetchAiDraft).toHaveBeenCalledTimes(2)
    expect(page.summary.highest).toBe('high')
    const confirm = vi
      .spyOn(ElMessageBox, 'confirm')
      .mockRejectedValueOnce('cancel')
      .mockResolvedValueOnce('confirm')
    await page.applyDdlPlan()
    expect(confirm.mock.calls[0][0]).toContain('DROP COLUMN title')
    expect(api.fetchDdlSync).not.toHaveBeenCalled()
    await page.applyDdlPlan()
    expect(api.fetchDdlSync).toHaveBeenCalledWith('s1', true, true)
  })
  it('requires explicit confirmation for a new table and submits the reviewed order', async () => {
    const { page } = await mountPage<{
      startBlank: () => Promise<void>
      candidate: Model
      shiftColumn: (m: Model, index: number, step: 1 | -1) => void
      confirmBuild: (build: boolean) => Promise<void>
      applyDdlPlan: () => Promise<void>
      ddlText: string
    }>(Modeling)
    await page.startBlank()
    page.candidate = model()
    page.shiftColumn(page.candidate, 1, -1)
    await nextTick()
    await page.confirmBuild(true)
    expect(page.ddlText.split('\n')[0]).toContain('title')
    expect(api.fetchAiConfirm).not.toHaveBeenCalled()
    vi.spyOn(ElMessageBox, 'confirm').mockResolvedValueOnce('confirm')
    await page.applyDdlPlan()
    expect(api.fetchAiConfirm.mock.calls[0][0]).toMatchObject({
      build: true,
      columns: [
        { columnName: 'title', sort: 1 },
        { columnName: 'id', sort: 2 }
      ]
    })
  })
  it('resets a clean editor after saving and preserves intervening changes', async () => {
    const { page } = await mountPage<{
      showDocDialog: (type: string) => Promise<void>
      docForm: { title: string; content: string }
      docDialog: boolean
      docDirty: boolean
      submitDoc: () => Promise<void>
    }>(Help)
    await page.showDocDialog('add')
    await tick()
    page.docForm.title = 'v1'
    api.fetchSaveHelpDoc.mockImplementationOnce(async () => {
      page.docForm.content = 's1'
    })
    await page.submitDoc()
    expect(page.docDirty).toBe(true)
    expect(page.docDialog).toBe(true)
    await page.submitDoc()
    expect(page.docDialog).toBe(false)
    expect(page.docDirty).toBe(false)
  })
})
