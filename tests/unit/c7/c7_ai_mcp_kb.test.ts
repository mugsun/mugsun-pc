// @vitest-environment jsdom
import { afterEach, describe, expect, it, vi } from 'vitest'
import {
  createApp,
  effectScope,
  h,
  nextTick,
  reactive,
  ref,
  type EffectScope,
  type VNode
} from 'vue'
import DatasetRun from '../../../modules/ai/views/dataset/run.vue'
import type { UploadFile, UploadRawFile } from 'element-plus'
import { useConnectionOps } from '../../../modules/ai/views/datasource/useConnectionOps'
import { useEditDialog } from '../../../modules/ai/views/datasource/useEditDialog'
import { useLatestRequest } from '../../../modules/ai/views/datasource/useLatestRequest'
import { useMcpDebugger } from '../../../modules/ai/views/mcp/useMcpDebugger'
import { useMcpEditor } from '../../../modules/ai/views/mcp/useMcpEditor'
import { useMcpServers } from '../../../modules/ai/views/mcp/useMcpServers'
import { useKbUpload } from '../../../modules/ai/views/knowledge/composables/useKbUpload'
import {
  useKbAssetList,
  useKbAssetOps
} from '../../../modules/ai/views/knowledge/composables/useKbAssetOps'
import { useKbWorkspace } from '../../../modules/ai/views/knowledge/composables/useKbWorkspace'
import {
  useDatasetPreview,
  type DatasetChatMessage
} from '../../../modules/ai/views/dataset/useDatasetPreview'
import { useDatasetSchema } from '../../../modules/ai/views/dataset/useDatasetSchema'

const api = vi.hoisted(() => ({
  fetchAiDatasetDetail: vi.fn(),
  fetchDatasetSuggest: vi.fn(),
  fetchParseAiMcp: vi.fn(),
  fetchDebugAiMcp: vi.fn(),
  fetchAiMcpServerList: vi.fn(),
  fetchSaveAiMcp: vi.fn(),
  fetchToggleAiMcpServer: vi.fn(),
  fetchKbAssetPage: vi.fn(),
  fetchKbSegmentPage: vi.fn(),
  fetchKbVectorStats: vi.fn(),
  fetchKbVectorRebuild: vi.fn(),
  fetchKbVectorStart: vi.fn(),
  fetchAiKnowledgeDetail: vi.fn(),
  fetchStatusKbSegment: vi.fn(),
  fetchRemoveKbAsset: vi.fn(),
  fetchResegmentKbAsset: vi.fn(),
  fetchUploadKbAsset: vi.fn(),
  fetchUploadKbAssetFile: vi.fn(),
  fetchDatasetAnalyze: vi.fn(),
  fetchDatasetPredict: vi.fn(),
  fetchDatasetSqlRerun: vi.fn(),
  fetchAiDatasourceTables: vi.fn()
}))
const ui = vi.hoisted(() => ({
  confirm: vi.fn(),
  prompt: vi.fn(),
  warning: vi.fn(),
  error: vi.fn()
}))
vi.mock('../../../modules/ai/api', () => api)
vi.mock('vue-router', () => ({ useRoute: () => ({ params: { id: '1' } }) }))
vi.mock('@/utils/clipboard', () => ({ copyText: vi.fn() }))
vi.mock('@/components/core/others/art-empty-state/index.vue', () => ({
  default: () => h('i', { 'data-empty': '' })
}))
vi.mock('../../../modules/ai/views/shared/AiNotFound.vue', () => ({ default: () => null }))
vi.mock('../../../modules/ai/views/dataset/components/DatasetResultChart.vue', () => ({
  default: () => null
}))
vi.mock('vue-i18n', () => ({ useI18n: () => ({ t: (key: string) => key }) }))
vi.mock('element-plus', () => ({ ElMessageBox: ui, ElMessage: ui, ElSwitch: {} }))
vi.mock('@vueuse/core', () => ({ useClipboard: () => ({ copy: vi.fn() }) }))

function deferred<T>() {
  let resolve!: (value: T) => void
  let reject!: (reason: Error) => void
  const promise = new Promise<T>((ok, fail) => {
    resolve = ok
    reject = fail
  })
  return { promise, resolve, reject }
}
const scopes: EffectScope[] = []
function setup<T>(factory: () => T) {
  const scope = effectScope()
  scopes.push(scope)
  return { state: scope.run(factory)!, stop: () => scope.stop() }
}
afterEach(() => {
  for (const scope of scopes.splice(0)) scope.stop()
  vi.useRealTimers()
  vi.resetAllMocks()
})

describe('list and form ownership', () => {
  it('releases the old loading state when a manual operation takes ownership', async () => {
    const { state } = setup(useLatestRequest)
    const apply = vi.fn()
    const load = state.load(async () => 'v1', apply)
    expect(state.loading.value).toBe(true)
    const valid = state.begin()
    await load
    expect(valid()).toBe(true)
    expect(state.loading.value).toBe(false)
    expect(apply).not.toHaveBeenCalled()
  })

  it('prevents a previous query from releasing the new connection lock for the same row', async () => {
    const { state } = setup(() => useConnectionOps({}, []))
    const row = { id: 's1', name: 'v1' }
    const old = state.runTest(row, async () => ({ success: false }))
    state.invalidateTests()
    const next = deferred<{ success: boolean }>()
    const current = state.runTest(row, () => next.promise)
    await old
    expect(state.latest.value).toBeUndefined()
    expect(state.busy('s1')).toBe(true)
    next.resolve({ success: true })
    await current
    expect(state.latest.value?.outcome.success).toBe(true)
  })

  it('releases the original connection when a row object is reused', async () => {
    const { state } = setup(() => useConnectionOps({}, []))
    const row = { id: 's1', name: 'v1' }
    const test = state.runTest(row, async () => ({ success: true }))
    row.id = 's2'
    await test
    expect(state.testingIds.size).toBe(0)
    expect(state.outcomes.size).toBe(0)
  })
  it('ignores stale errors, keeps the newest spinner and retries after failure', async () => {
    const { state: list, stop } = setup(useLatestRequest)
    const stale = deferred<string>()
    const latest = deferred<string>()
    const apply = vi.fn()
    const a = list.load(() => stale.promise, apply)
    const b = list.load(() => latest.promise, apply)
    stale.reject(new Error('r1'))
    await a
    expect(list.loading.value).toBe(true)
    expect(list.failed.value).toBe(false)
    latest.reject(new Error('r2'))
    await b
    expect(list.failed.value).toBe(true)
    await list.load(async () => 'v1', apply)
    expect(list.failed.value).toBe(false)
    const pending = list.load(async () => 'v2', apply)
    stop()
    await pending
    expect(apply.mock.calls).toEqual([['v1']])
    expect(list.loading.value).toBe(false)
  })

  it('locks before validation and keeps a rejected draft editable', async () => {
    const form = reactive({ name: '' })
    const { state: edit } = setup(() => useEditDialog(form, ['name']))
    edit.resetForm({ name: 'v1' })
    form.name = 'v2'
    const check = deferred<boolean>()
    const validate = vi.fn(() => check.promise)
    const request = vi.fn().mockRejectedValueOnce(new Error('r1')).mockResolvedValueOnce('v1')
    const close = vi.fn()
    const first = edit.submit(validate, request, close)
    await edit.submit(validate, request, close)
    await edit.beforeClose(close)
    expect(validate).toHaveBeenCalledTimes(1)
    check.resolve(true)
    await first
    expect(edit.dirty.value).toBe(true)
    expect(edit.saving.value).toBe(false)
    expect(close).not.toHaveBeenCalled()
    await edit.submit(validate, request, close)
    expect(close).toHaveBeenCalledTimes(1)
  })

  it('ignores discard confirmation and validation from replaced drafts', async () => {
    const form = reactive({ name: '' })
    const { state: edit } = setup(() => useEditDialog(form, ['name']))
    const decision = deferred<string>()
    const done = vi.fn()
    const save = vi.fn()
    form.name = 'v1'
    ui.confirm.mockReturnValueOnce(decision.promise)
    const pending = edit.beforeClose(done)
    await edit.beforeClose(done)
    edit.resetForm({ name: 'v2' })
    decision.resolve('v1')
    await pending
    expect(ui.confirm).toHaveBeenCalledTimes(1)
    const old = edit.submit(async () => true, save, done)
    edit.resetForm({ name: 'v3' })
    await old
    expect(done).not.toHaveBeenCalled()
    expect(save).not.toHaveBeenCalled()
    expect(form.name).toBe('v3')
  })

  it('retains both outcomes but never replaces the newest connection summary with an older test', async () => {
    const { state: ops } = setup(() => useConnectionOps({}, []))
    const slow = deferred<{ success: boolean }>()
    const first = ops.runTest({ id: 's1', name: 'v1' }, () => slow.promise)
    await ops.runTest({ id: 's2', name: 'v2' }, async () => ({ success: false }))
    slow.resolve({ success: true })
    await first
    expect(ops.outcomes.size).toBe(2)
    expect(ops.latest.value?.id).toBe('s2')
    expect(ops.latest.value?.outcome.success).toBe(false)
  })

  it('keeps a replacement test locked and cancels pending deletion on disposal', async () => {
    const { state: ops, stop } = setup(() => useConnectionOps({}, []))
    const row = { id: 's1', name: 'v1' }
    const pending = ops.runTest(row, async () => ({ success: true }))
    ops.clearOutcome(row.id)
    const gate = deferred<{ success: boolean }>()
    const newer = ops.runTest(row, () => gate.promise)
    await pending
    expect(ops.busy(row.id)).toBe(true)
    const remove = vi.fn()
    const deleting = ops.runRemove('s2', 'v1', 'v2', remove, vi.fn())
    stop()
    gate.resolve({ success: true })
    await Promise.all([newer, deleting])
    expect(remove).not.toHaveBeenCalled()
    expect(ops.outcomes.size).toBe(0)
    expect(ops.busy(row.id)).toBe(false)
  })
})

describe('MCP dialogs and server tab', () => {
  it('discards a pending switch when the same server reappears after tab navigation', async () => {
    const { state } = setup(useMcpServers)
    const pending = deferred<unknown>()
    api.fetchAiMcpServerList.mockImplementation(async () => [{ id: 's1', status: 0 }])
    api.fetchToggleAiMcpServer.mockReturnValueOnce(pending.promise)
    await state.loadServers()
    const render = state.serverColumns.value[2].formatter as (row: { id: string | number }) => VNode
    const toggle = render(state.servers.value[0]).props?.['onUpdate:modelValue'] as (
      value: boolean
    ) => Promise<void>
    const first = toggle(true)
    state.leaveServers()
    await state.loadServers()
    pending.resolve('v1')
    await first
    expect(api.fetchAiMcpServerList).toHaveBeenCalledTimes(2)
    expect(state.servers.value[0].status).toBe(0)
  })
  it('invalidates tools on close even when the next editor reuses the same id', async () => {
    const { state: page } = setup(() => useMcpEditor(vi.fn()))
    const old = deferred<unknown>()
    api.fetchParseAiMcp
      .mockReturnValueOnce(old.promise)
      .mockResolvedValueOnce({ tools: [{ name: 'v2' }] })
    page.openEdit({ id: 's1' })
    const first = page.parseTools()
    await page.parseTools()
    page.visible.value = false
    page.openEdit({ id: 's1' })
    await page.parseTools()
    old.resolve({ toolsJson: [{ name: 'v1' }] })
    await first
    expect(api.fetchParseAiMcp).toHaveBeenCalledTimes(2)
    expect(page.parsedTools.value.map((tool) => tool.name)).toEqual(['v2'])
    expect(page.parsing.value).toBe(false)
  })
  it('prevents late debug and pull responses from reviving a closed panel', async () => {
    const { state: panel, stop } = setup(useMcpDebugger)
    panel.debug({ id: 's1' })
    api.fetchDebugAiMcp.mockResolvedValueOnce({ result: 'v1' })
    const run = panel.runDebug()
    panel.debug({ id: 's2' })
    await run
    expect(panel.debugResult.value).toBeUndefined()
    api.fetchParseAiMcp.mockResolvedValueOnce({ tools: [{ name: 'v2' }] })
    const pull = panel.pullTools()
    stop()
    await pull
    expect(panel.tools.value).toEqual([])
    expect(panel.pulling.value).toBe(false)
    expect(panel.debugging.value).toBe(false)
  })
  it('discards stale server results and permits recovery after a failure', async () => {
    const { state: server } = setup(useMcpServers)
    const old = deferred<unknown>()
    api.fetchAiMcpServerList
      .mockReturnValueOnce(old.promise)
      .mockRejectedValueOnce(new Error('r1'))
      .mockResolvedValueOnce([{}, { id: 's2' }])
    const first = server.loadServers()
    server.leaveServers()
    await server.loadServers()
    expect(server.serverFailed.value).toBe(true)
    await server.loadServers()
    old.resolve([{ id: 's1' }])
    await first
    expect(server.servers.value).toEqual([{ id: 's2' }])
    expect(server.serverFailed.value).toBe(false)
  })
})

function upload() {
  const id = ref('s1')
  const success = vi.fn()
  const { state, stop } = setup(() => useKbUpload(id, ref(true), success))
  state.openUpload()
  function pick(name: string) {
    const raw = Object.assign(new File(['v1'], name), { uid: 1 }) as UploadRawFile
    const file: UploadFile = { name, raw, uid: 1, status: 'ready' }
    state.handleFileChange(file)
    return raw
  }
  return { state, stop, pick, success, id }
}
describe('knowledge uploads', () => {
  it('ignores old progress and completion after a round trip to the same knowledge base', async () => {
    const { state, id, pick, success } = upload()
    const old = deferred<unknown>()
    const fresh = deferred<unknown>()
    api.fetchUploadKbAssetFile.mockReturnValueOnce(old.promise).mockReturnValueOnce(fresh.promise)
    pick('v1.pdf')
    const first = state.doUpload()
    id.value = 's2'
    id.value = 's1'
    expect(state.uploadVisible.value).toBe(false)
    state.openUpload()
    pick('v2.pdf')
    const second = state.doUpload()
    api.fetchUploadKbAssetFile.mock.calls[0][1].onUploadProgress({ loaded: 1, total: 2 })
    old.resolve({ id: 'v1' })
    await first
    expect(state.uploadPercent.value).toBe(0)
    expect(state.uploading.value).toBe(true)
    expect(success).not.toHaveBeenCalled()
    fresh.resolve({ id: 'v2' })
    await second
    expect(success).toHaveBeenCalledWith({ id: 'v2' })
  })

  it('clears the retry action when the failed file is removed', async () => {
    const { state, pick } = upload()
    pick('v1.pdf')
    api.fetchUploadKbAssetFile.mockRejectedValueOnce(new Error('r1'))
    await state.doUpload()
    state.handleFileRemove()
    expect(state.uploadFailed.value).toBe(false)
    expect(state.pickedFile.value).toBeNull()
  })
  it('does not submit text read for a previous knowledge base', async () => {
    const { state, pick, id, success } = upload()
    const read = deferred<string>()
    Object.assign(pick('v1.txt'), { text: () => read.promise })
    const job = state.doUpload()
    id.value = 's2'
    state.resetUpload()
    state.openUpload()
    pick('v2.pdf')
    read.resolve('v1')
    await job
    expect(api.fetchUploadKbAsset).not.toHaveBeenCalled()
    expect(success).not.toHaveBeenCalled()
    expect(state.pickedFile.value?.name).toBe('v2.pdf')
    expect(state.uploadVisible.value).toBe(true)
  })

  it('preserves a dirty file on canceled close and rejects blank text and invalid overlap', async () => {
    const { state, pick } = upload()
    Object.assign(pick('v1.md'), { text: async () => ' ' })
    ui.confirm.mockRejectedValueOnce(new Error('r1'))
    const close = vi.fn()
    await state.beforeClose(close)
    expect(close).not.toHaveBeenCalled()
    expect(state.uploadForm.segmentType).toBe('markdown')
    await state.doUpload()
    expect(ui.warning).toHaveBeenCalledWith('aiKbDetail.fileEmpty')
    state.uploadForm.segmentOverlap = 500
    expect(state.validSettings.value).toBe(false)
    await state.doUpload()
    expect(api.fetchUploadKbAsset).not.toHaveBeenCalled()
    expect(state.uploading.value).toBe(false)
  })

  it('clamps progress, suppresses duplicates and ignores late callbacks after unmount', async () => {
    const { state, pick, stop, success } = upload()
    pick('v1.pdf')
    const send = deferred<unknown>()
    api.fetchUploadKbAssetFile.mockReturnValueOnce(send.promise)
    const job = state.doUpload()
    await state.doUpload()
    expect(api.fetchUploadKbAssetFile).toHaveBeenCalledTimes(1)
    const [body, options] = api.fetchUploadKbAssetFile.mock.calls[0]
    expect(body.get('knowledgeId')).toBe('s1')
    options.onUploadProgress({ loaded: 5, total: 4 })
    options.onUploadProgress({ loaded: 1, total: 4 })
    expect(state.uploadPercent.value).toBe(99)
    stop()
    options.onUploadProgress({ loaded: 2, total: 4 })
    send.resolve({ id: 's1' })
    await job
    expect(state.uploadPercent.value).toBe(0)
    expect(success).not.toHaveBeenCalled()
  })

  it('retries a failed document without losing the selected file', async () => {
    const { state, pick, success } = upload()
    pick('v1.pdf')
    api.fetchUploadKbAssetFile
      .mockRejectedValueOnce(new Error('r1'))
      .mockResolvedValueOnce({ id: 's1' })
    await state.doUpload()
    expect(state.uploadFailed.value).toBe(true)
    expect(state.uploadVisible.value).toBe(true)
    await state.doUpload()
    expect(state.uploadFailed.value).toBe(false)
    expect(state.uploadPercent.value).toBe(100)
    expect(success).toHaveBeenCalledTimes(1)
  })
})

describe('knowledge lifecycle', () => {
  it('cancels a scheduled poll when the knowledge base changes or disappears', async () => {
    vi.useFakeTimers()
    const id = ref('s1')
    const { state } = setup(() => useKbWorkspace(id, ref(false), vi.fn(), vi.fn()))
    api.fetchKbAssetPage.mockResolvedValue([{ id: 'v1', vectorStatus: 'pending' }])
    await state.loadAssets()
    expect(vi.getTimerCount()).toBe(1)
    id.value = 's2'
    expect(vi.getTimerCount()).toBe(0)
    await state.loadAssets()
    api.fetchAiKnowledgeDetail.mockResolvedValueOnce(null)
    await state.loadKb()
    expect(state.notFound.value).toBe(true)
    expect(state.allAssets.value).toEqual([])
    await vi.advanceTimersByTimeAsync(5000)
    expect(api.fetchKbAssetPage).toHaveBeenCalledTimes(2)
  })
  it('pauses a failing poll, resumes manually and never schedules after disposal', async () => {
    vi.useFakeTimers()
    const rows = [{ id: 's1', vectorStatus: ' pending ' }]
    const last = deferred<typeof rows>()
    const fetch = vi
      .fn()
      .mockResolvedValueOnce(rows)
      .mockRejectedValueOnce(new Error('r1'))
      .mockResolvedValueOnce(rows)
      .mockReturnValueOnce(last.promise)
    const { state, stop } = setup(() => useKbAssetList(fetch, ref(false)))
    await state.loadAssets()
    await vi.advanceTimersByTimeAsync(10000)
    expect(fetch).toHaveBeenCalledTimes(2)
    expect(state.assetFailed.value).toBe(true)
    expect(state.polling.value).toBe(false)
    expect(state.allAssets.value).toEqual(rows)
    await state.loadAssets()
    expect(state.assetFailed.value).toBe(false)
    await vi.advanceTimersByTimeAsync(2500)
    stop()
    last.resolve(rows)
    await vi.advanceTimersByTimeAsync(10000)
    expect(fetch).toHaveBeenCalledTimes(4)
    expect(state.allAssets.value).toEqual([])
    expect(vi.getTimerCount()).toBe(0)
  })

  it('stops queued retries and skips their refresh on disposal', async () => {
    const resegment = vi.fn().mockResolvedValue({ vectorStatus: 'success' })
    const refresh = vi.fn()
    const { state, stop } = setup(() => useKbAssetOps({ resegment, refresh }))
    const pending = state.retryAllFailed(['s1', 's2'].map((id) => ({ id, vectorStatus: 'failed' })))
    stop()
    await pending
    expect(resegment).toHaveBeenCalledTimes(1)
    expect(refresh).not.toHaveBeenCalled()
    expect(state.retryHistory.size).toBe(0)
    expect(state.retrying.value).toBe(false)
  })

  it('fetches once on tab entry, ignores old filters and clamps the local page', async () => {
    const { state } = setup(() => useKbWorkspace(ref('s1'), ref(false), vi.fn(), vi.fn()))
    const first = deferred<unknown>()
    api.fetchKbSegmentPage
      .mockReturnValueOnce(first.promise)
      .mockResolvedValueOnce([{ id: 'v2' }, {}])
    state.viewSegs({ id: 's1' })
    await nextTick()
    expect(api.fetchKbSegmentPage).toHaveBeenCalledTimes(1)
    state.segAssetId.value = 's2'
    state.onSegAssetChange()
    state.segPage.value = 3
    await nextTick()
    first.resolve([{ id: 'v1' }])
    await nextTick()
    expect(state.segPage.value).toBe(1)
    expect(state.segments.value).toEqual([{ id: 'v2', content: '', enabled: 0 }])
    expect(api.fetchKbSegmentPage).toHaveBeenLastCalledWith({ knowledgeId: 's1', assetId: 's2' })
    api.fetchKbSegmentPage.mockRejectedValueOnce(new Error('r1'))
    await state.loadSegs()
    expect(state.segFailed.value).toBe(true)
    api.fetchKbSegmentPage.mockResolvedValueOnce([])
    await state.loadSegs()
    expect(state.segFailed.value).toBe(false)
    expect(state.segments.value).toEqual([])
  })

  it('invalidates vector confirmation, details and old stats together on reset', async () => {
    const id = ref('s1')
    const { state } = setup(() => useKbWorkspace(id, ref(false), vi.fn(), vi.fn()))
    api.fetchAiKnowledgeDetail.mockResolvedValueOnce({ id: 's1' })
    api.fetchKbVectorStats.mockResolvedValueOnce({ total: 3 })
    const jobs = [state.vec('rebuild'), state.loadKb(), state.loadVecStats()]
    id.value = 's2'
    state.reset()
    await Promise.all(jobs)
    expect(api.fetchKbVectorRebuild).not.toHaveBeenCalled()
    expect(state.kb.value).toBeNull()
    expect(state.vecStats.total).toBe(0)
    expect(state.vecActing.value).toBe('')
  })
})

describe('dataset preview and schema', () => {
  it('renders the empty prompt only after the detail request completes', async () => {
    const result = deferred<{ id: string }>()
    api.fetchAiDatasetDetail.mockReturnValueOnce(result.promise)
    api.fetchDatasetSuggest.mockResolvedValueOnce([])
    const host = document.createElement('div')
    const app = createApp(DatasetRun)
    app.config.globalProperties.$t = (key: string) => key
    app.directive('loading', () => {})
    app.component('ElCard', {
      render() {
        return h('div', this.$slots.default?.())
      }
    })
    for (const name of [
      'ElTag',
      'ElButton',
      'ElInput',
      'ArtSvgIcon',
      'ElRadioGroup',
      'ElRadioButton',
      'ElTable',
      'ElTableColumn'
    ])
      app.component(name, () => null)
    try {
      app.mount(host)
      expect(host.querySelector('[data-empty]')).toBeNull()
      result.resolve({ id: '1' })
      await result.promise
      await nextTick()
      expect(host.querySelector('[data-empty]')).not.toBeNull()
    } finally {
      app.unmount()
    }
  })
  function preview() {
    const id = ref('s1')
    const m: DatasetChatMessage = { role: 'assistant', sql: 'v1', content: 'r1', rows: [{ v: 1 }] }
    return { ...setup(() => useDatasetPreview(id)), m, id }
  }
  it('locks while prompting and never reruns against the next dataset', async () => {
    const { state, m, id } = preview()
    ui.prompt.mockResolvedValueOnce({ value: 'v2' })
    const job = state.editSql(m)
    await Promise.all([state.editSql(m), state.analyze(m), state.predict(m)])
    expect(ui.prompt).toHaveBeenCalledTimes(1)
    expect(api.fetchDatasetAnalyze).not.toHaveBeenCalled()
    expect(api.fetchDatasetPredict).not.toHaveBeenCalled()
    await job
    const delayed = deferred<{ value: string }>()
    ui.prompt.mockReturnValueOnce(delayed.promise)
    const stale = state.editSql(m)
    id.value = 's2'
    delayed.resolve({ value: 'v3' })
    await stale
    expect(api.fetchDatasetSqlRerun).toHaveBeenCalledTimes(1)
    expect(api.fetchDatasetSqlRerun).toHaveBeenCalledWith({ id: 's1', datasetId: 's1', sql: 'v2' })
  })

  it('preserves a canceled preview and clears stale rows on failure before retry', async () => {
    const { state, m } = preview()
    ui.prompt
      .mockRejectedValueOnce(new Error('r1'))
      .mockResolvedValueOnce({ value: ' ' })
      .mockResolvedValue({ value: 'v2' })
    await state.editSql(m)
    await state.editSql(m)
    expect(m.rows).toEqual([{ v: 1 }])
    expect(api.fetchDatasetSqlRerun).not.toHaveBeenCalled()
    api.fetchDatasetSqlRerun
      .mockRejectedValueOnce(new Error('r1'))
      .mockResolvedValueOnce({ rows: [{ v: 2 }] })
    await state.editSql(m)
    expect(m.rows).toBeUndefined()
    expect(m.chart).toBeUndefined()
    expect(m.sql).toBe('v2')
    expect(m.rerunning).toBe(false)
    await state.editSql(m)
    expect(m.rows).toEqual([{ v: 2 }])
    expect(m.chart?.columns).toEqual(['v'])
  })

  it('ignores pending SQL and analysis completions after disposal', async () => {
    const { state, m, stop } = preview()
    const res = deferred<unknown>()
    api.fetchDatasetSqlRerun.mockReturnValueOnce(res.promise)
    ui.prompt.mockResolvedValueOnce({ value: 'v2' })
    const other = { ...m }
    const pending = state.editSql(m)
    await nextTick()
    const analysis = state.analyze(other)
    stop()
    res.resolve({ rows: [{ v: 2 }] })
    await Promise.all([pending, analysis])
    expect(m.sql).toBe('v1')
    expect(m.rows).toEqual([{ v: 1 }])
    expect(other.content).toBe('r1')
  })

  it('forgets drafts between datasets even when their datasource is the same', async () => {
    const { state, stop } = setup(() => useDatasetSchema(ref('s1')))
    api.fetchAiDatasourceTables.mockResolvedValue(['v1'])
    await state.loadSchema({ tables: ['v1'], bizDesc: 'r1' })
    expect(state.selectedTables.value).toEqual(['v1'])
    state.resetSchema()
    await state.loadSchema()
    expect(state.selectedTables.value).toEqual([])
    expect(state.bizDesc.value).toBe('')
    stop()
    await state.loadSchema()
    expect(api.fetchAiDatasourceTables).toHaveBeenCalledTimes(2)
  })
})
