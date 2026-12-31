import { readFileSync } from 'node:fs'
import { resolve } from 'node:path'
import { effectScope, nextTick, reactive, ref } from 'vue'
import { describe, expect, it, vi } from 'vitest'
import ts from 'typescript'
import {
  filterAndRankHits,
  scoreSeverity,
  scoreToPercent,
  splitHighlightSegments,
  tokenizeQueryTerms
} from '../../../modules/ai/views/knowledge/composables/useKbRecall'
import {
  classifyAssetStatus,
  computeAssetStatusCounts,
  filterAssetsByStatus,
  useKbAssetList,
  useKbAssetOps
} from '../../../modules/ai/views/knowledge/composables/useKbAssetOps'
import {
  buildSafeCsv,
  detectChartableDataset,
  escapeCsvCell,
  formatDurationMs
} from '../../../modules/ai/views/dataset/datasetResultUtils'
import { buildBillingAttribution } from '../../../modules/ai/views/billing/billingAttribution'
import {
  evaluateQuotaHealth,
  summarizeQuotaRows
} from '../../../modules/ai/views/quota/quotaHealth'
import * as datasource from '../../../modules/ai/views/datasource/datasourceOps'
import * as vector from '../../../modules/ai/views/vector/vectorOps'
import { useConnectionOps } from '../../../modules/ai/views/datasource/useConnectionOps'

const confirm = vi.hoisted(() => vi.fn())
vi.mock('vue-i18n', () => ({ useI18n: () => ({ t: (key: string) => key }) }))
vi.mock('element-plus', () => ({ ElMessageBox: { confirm } }))

describe('recall evaluation', () => {
  it('bounds and deduplicates case-insensitive terms', () => {
    expect(tokenizeQueryTerms(' A a,b  B\nC ')).toEqual(['a', 'b', 'c'])
    expect(tokenizeQueryTerms('  ')).toEqual([])
    expect(tokenizeQueryTerms('a'.repeat(65))[0]).toHaveLength(64)
    expect(
      tokenizeQueryTerms(Array.from({ length: 16 }, (_, i) => String(i)).join(' '))
    ).toHaveLength(12)
  })
  it('matches literal metacharacters, leaves markup as text and merges overlaps', () => {
    const text = '<script>A.b c++ [x] axb</script>'
    const parts = splitHighlightSegments(text, 'a.b C++ [x] (')
    expect(parts.filter((p) => p.matched).map((p) => p.text)).toEqual(['A.b', 'c++', '[x]'])
    expect(parts.map((p) => p.text).join('')).toBe(text)
    expect(splitHighlightSegments('aBaBa!', 'aba bab')).toEqual([
      { text: 'aBaBa', matched: true },
      { text: '!', matched: false }
    ])
    expect(splitHighlightSegments('aabb', 'aa bb')).toEqual([{ text: 'aabb', matched: true }])
    expect(splitHighlightSegments('x', '  ')).toEqual([{ text: 'x', matched: false }])
    expect(splitHighlightSegments('', 'a')).toEqual([])
    expect(splitHighlightSegments('\u0130a', 'a')).toEqual([
      { text: '\u0130', matched: false },
      { text: 'a', matched: true }
    ])
  })
  it('measures threshold results before limiting the preview, preserving the API order', () => {
    const hits = [0.5, 0.2, 0.9, 0.7].map((score) => ({ score, content: 'r1' }))
    const result = filterAndRankHits(hits, 0.5, 2)
    expect(result.items.map((item) => item.score)).toEqual([0.9, 0.7])
    expect(result).toMatchObject({
      totalRaw: 4,
      matchedCount: 3,
      filteredOutCount: 1,
      maxScore: 0.9
    })
    expect(result.avgScore).toBeCloseTo(0.7)
    expect(hits[0].score).toBe(0.5)
    expect(filterAndRankHits(hits, 1, 3)).toMatchObject({ items: [], avgScore: 0, maxScore: 0 })
    expect([0.44, 0.45, 0.75].map(scoreSeverity)).toEqual(['low', 'medium', 'high'])
    expect([-1, 0.451, 1.2, NaN].map(scoreToPercent)).toEqual([0, 45, 100, 0])
  })
})

describe('document states and retries', () => {
  const assets = [
    { id: 's1', vectorStatus: 'pending' },
    { id: 's2', vectorStatus: 'keyword' },
    { id: 's3', vectorStatus: 'failed' },
    { id: 's4', vectorStatus: 'FAILED' },
    { id: 's5', vectorStatus: 'success' }
  ]
  it('counts all statuses without mutating the input', () => {
    expect(classifyAssetStatus()).toBe('indexing')
    expect(classifyAssetStatus(' SUCCESS ')).toBe('ready')
    expect(computeAssetStatusCounts(assets)).toEqual({ all: 5, ready: 2, indexing: 1, failed: 2 })
    expect(filterAssetsByStatus(assets, 'all')).toEqual(assets)
    expect(filterAssetsByStatus(assets, 'failed')).toEqual(assets.slice(2, 4))
    expect(filterAssetsByStatus(assets, 'indexing')).toEqual(assets.slice(0, 1))
    expect(filterAssetsByStatus(assets, 'ready')).toEqual([assets[1], assets[4]])
  })
  it('locks the batch, tracks the running ID, continues on rejection and refreshes once', async () => {
    let finish!: () => void
    const first = new Promise<void>((resolve) => {
      finish = resolve
    })
    const resegment = vi.fn(async (id: string | number) => {
      if (id === 's3') {
        await first
        throw new Error('r1')
      }
      return { vectorStatus: 'pending' }
    })
    const refresh = vi.fn(async () => {})
    const notify = vi.fn()
    const ops = useKbAssetOps({ resegment, refresh, notify })
    const job = ops.retryAllFailed(assets)
    expect(ops.retryingIds.has('s3')).toBe(true)
    expect(ops.batchRetryProgress).toMatchObject({ completed: 0, total: 2 })
    await ops.retryAsset(assets[2])
    await ops.retryAllFailed(assets)
    expect(resegment).toHaveBeenCalledTimes(1)
    finish()
    await job
    expect(ops.retryingIds.size).toBe(0)
    expect(ops.retrying.value).toBe(false)
    expect(resegment.mock.calls).toEqual([['s3'], ['s4']])
    expect(refresh).toHaveBeenCalledTimes(1)
    expect(ops.batchRetryProgress).toMatchObject({ completed: 2, total: 2, failed: 1 })
    expect(ops.retryHistory.get('s3')).toMatchObject({ result: 'failed', attempts: 1 })
    expect(ops.retryHistory.get('s4')?.result).toBe('accepted')
    expect(Date.parse(ops.batchRetryProgress.checkedAt)).toBeGreaterThan(0)
    resegment.mockResolvedValueOnce({ vectorStatus: 'failed' })
    await ops.retryAsset(assets[3])
    expect(ops.retryHistory.get('s4')).toMatchObject({ result: 'failed', attempts: 2 })
    expect(notify).toHaveBeenCalledWith({ vectorStatus: 'failed' })
    await ops.retryAllFailed([assets[0]])
    expect(refresh).toHaveBeenCalledTimes(2)
  })
  it('filters before slicing, resets the page and ignores out-of-order responses', async () => {
    const scope = effectScope()
    let release!: (items: typeof assets) => void
    const slow = new Promise<typeof assets>((resolve) => {
      release = resolve
    })
    const fetchList = vi.fn().mockReturnValueOnce(slow).mockResolvedValue(assets)
    const list = scope.run(() => useKbAssetList(fetchList, ref(false)))!
    try {
      const older = list.loadAssets()
      await list.loadAssets()
      release([])
      await older
      list.assetSize.value = 1
      list.assetPage.value = 3
      list.assetFilter.value = 'failed'
      await nextTick()
      expect(list.assetPager.value).toEqual({ current: 1, size: 1, total: 2 })
      expect(list.assets.value).toEqual([assets[2]])
      list.assetPage.value = 2
      fetchList.mockResolvedValueOnce([assets[2]])
      await list.loadAssets()
      await nextTick()
      expect(list.assetPager.value.current).toBe(1)
      expect(list.polling.value).toBe(false)
    } finally {
      scope.stop()
    }
  })

  it('pauses polling while retrying, avoids overlapping requests and stops on disposal', async () => {
    vi.useFakeTimers()
    const scope = effectScope()
    const busy = ref(true)
    const fetchList = vi.fn(async () => [assets[0]])
    const list = scope.run(() => useKbAssetList(fetchList, busy))!
    try {
      await list.loadAssets()
      await vi.advanceTimersByTimeAsync(2500)
      expect(fetchList).toHaveBeenCalledTimes(1)
      busy.value = false
      await vi.advanceTimersByTimeAsync(2500)
      expect(fetchList).toHaveBeenCalledTimes(2)
      scope.stop()
      await vi.advanceTimersByTimeAsync(5000)
      expect(fetchList).toHaveBeenCalledTimes(2)
    } finally {
      scope.stop()
      vi.useRealTimers()
    }
  })

  it('releases the lock when refresh fails', async () => {
    const ops = useKbAssetOps({
      resegment: async () => ({ vectorStatus: 'success' }),
      refresh: async () => {
        throw new Error('r1')
      }
    })
    await expect(ops.retryAsset(assets[2])).rejects.toThrow('r1')
    expect(ops.retrying.value).toBe(false)
  })
})

describe('dataset result adapters', () => {
  it.each(['=1', '+1', '-1', '@a', '\ta', '\ra', '\t=1', '\r-1', '  +1', '\n@a'])(
    'neutralizes %j',
    (value) => {
      expect(escapeCsvCell(value)).toBe('"\'' + value + '"')
    }
  )
  it('quotes separators, line breaks, embedded quotes and untrusted headers', () => {
    expect(escapeCsvCell('a"b')).toBe('"a""b"')
    expect(escapeCsvCell('a\r\nb')).toBe('"a\r\nb"')
    expect(escapeCsvCell('=a"b')).toBe('"\'=a""b"')
    expect(escapeCsvCell(null)).toBe('')
    expect(
      buildSafeCsv([
        { a: 'a,b', b: 0 },
        { a: 's1', c: false }
      ])
    ).toBe('\uFEFFa,b,c\r\n"a,b",0,\r\ns1,,false')
    expect(buildSafeCsv([{ '=a': '@a', b: 1 }], ['=a'])).toBe('\uFEFF"\'=a"\r\n"\'@a"')
    expect(buildSafeCsv([])).toBe('\uFEFF')
  })
  it('preserves gaps, distinguishes booleans from numbers and aligns multiple series', () => {
    const data = detectChartableDataset([
      { k: 's1', x: 1, y: '0', a: true, z: '', mixed: 2 },
      { k: 's2', x: null, y: '-1.5', a: false, mixed: 'r1' }
    ])
    expect(data).toMatchObject({
      canChart: true,
      categoryColumn: 'k',
      categories: ['s1', 's2'],
      numericColumns: ['x', 'y']
    })
    expect(data.series).toEqual([
      { name: 'x', data: [1, null] },
      { name: 'y', data: [0, -1.5] }
    ])
    expect(detectChartableDataset([{ x: 0 }]).categories).toEqual(['1'])
    expect(detectChartableDataset([{ k: 's1', v: NaN }]).canChart).toBe(false)
    expect(detectChartableDataset([]).canChart).toBe(false)
    expect(formatDurationMs(12.7)).toBe('13 ms')
    expect(formatDurationMs()).toBe('—')
    expect(formatDurationMs(0)).toBe('0 ms')
  })
})

describe('billing attribution', () => {
  const rows = [
    { modelName: 'v1', bizType: 's1', promptTokens: 2, completionTokens: 3, amount: '1' },
    { modelName: 'v1', bizType: 's2', promptTokens: 1, completionTokens: 2, amount: 1 },
    { modelName: 'v2', bizType: 's1', totalTokens: 2, amount: 3 }
  ]
  it('totals calls, tokens and charges by model and business source', () => {
    const byModel = buildBillingAttribution(rows, 'model')
    expect(byModel.totals).toEqual({
      promptTokens: 3,
      completionTokens: 5,
      totalTokens: 10,
      totalAmount: 5,
      callCount: 3
    })
    expect(byModel.items[0]).toMatchObject({
      key: 'v1',
      tokenShare: 80,
      amountShare: 40,
      callCount: 2
    })
    expect(buildBillingAttribution(rows, 'app').items[0]).toMatchObject({
      key: 's1',
      tokenShare: 70,
      amountShare: 80
    })
    expect(buildBillingAttribution(rows, 'model', 'totalAmount').items[0].key).toBe('v2')
    expect(buildBillingAttribution([{}], 'model').items[0]).toMatchObject({
      tokenShare: 0,
      amountShare: 0
    })
  })
  it('keeps six leaders and adds a weighted remainder for the selected metric', () => {
    const many = Array.from({ length: 8 }, (_, i) => ({
      modelName: 'v' + i,
      totalTokens: i + 1,
      amount: 8 - i
    }))
    const { items } = buildBillingAttribution(many, 'model', 'totalAmount')
    expect(items).toHaveLength(7)
    expect(items[6]).toMatchObject({ isOther: true, callCount: 2, totalTokens: 15, totalAmount: 3 })
    expect(items.reduce((sum, item) => sum + item.amountShare, 0)).toBeCloseTo(100)
    expect(items.reduce((sum, item) => sum + item.tokenShare, 0)).toBeCloseTo(100)
  })
})

describe('quota health', () => {
  it.each([
    [0, 'normal', false],
    [69.9, 'normal', false],
    [70, 'warning', false],
    [90, 'warning', false],
    [90.1, 'critical', false],
    [100, 'critical', true],
    [122, 'critical', true]
  ] as const)('classifies usage of %s percent', (usedTokens, level, isOverrun) => {
    expect(evaluateQuotaHealth({ tokenLimit: 100, usedTokens })).toMatchObject({
      level,
      isOverrun,
      peakPct: usedTokens
    })
  })
  it('uses the peak of limited dimensions and prioritizes overruns', () => {
    const row = {
      tokenLimit: 10,
      usedTokens: 3,
      amountLimit: '2',
      usedAmount: 2.5,
      overAction: 'reject'
    }
    expect(evaluateQuotaHealth(row)).toMatchObject({
      tokenPct: 30,
      amountPct: 125,
      peakPct: 125,
      overAction: 'reject',
      isOverrun: true
    })
    expect(evaluateQuotaHealth({ tokenLimit: 0, amountLimit: null, usedAmount: 2 })).toMatchObject({
      level: 'unlimited',
      peakPct: 0,
      isOverrun: false
    })
    const summary = summarizeQuotaRows([
      { tokenLimit: 100, usedTokens: 91 },
      {},
      row,
      { amountLimit: 1, usedAmount: 0.8 },
      { amountLimit: 1 }
    ])
    expect(summary.counts).toEqual({ normal: 1, warning: 1, critical: 2, unlimited: 1 })
    expect(summary.critical[0].row).toEqual(row)
    expect(summary.overruns).toHaveLength(1)
  })
})

describe.each([
  ['vector', vector],
  ['datasource', datasource]
] as const)('%s connections', (_name, ops) => {
  it('uses explicit success and prefers supplied zero latency over the stopwatch', () => {
    expect(ops.normalizeTestOutcome({ success: true, latencyMs: 0 }, 5, 's1')).toMatchObject({
      success: true,
      latencyMs: 0,
      checkedAt: 's1'
    })
    expect(
      ops.normalizeTestOutcome({ success: false, errorSummary: 'r1', message: 's1' }, 8, 's2')
    ).toMatchObject({ success: false, errorSummary: 'r1', message: 's1', latencyMs: 8 })
    expect(ops.normalizeTestOutcome({ message: ' r1 ' }, 3, 's1').errorSummary).toBe('r1')
    expect(ops.normalizeTestOutcome(undefined, 4, 's1')).toMatchObject({
      success: false,
      latencyMs: 4
    })
  })
  it('compares only editable fields and preserves zero values', () => {
    const baseline = { id: 'v1', name: 's1', n: 0 }
    expect(ops.isFormSnapshotDirty({ ...baseline, id: 'v2' }, baseline, ['name'])).toBe(false)
    expect(ops.isFormSnapshotDirty({ ...baseline, n: undefined }, baseline, ['n'])).toBe(true)
    expect(ops.isFormSnapshotDirty({ name: '' }, {}, ['name'])).toBe(false)
    expect(ops.isFormSnapshotDirty({ name: 'r1' }, baseline, ['name'])).toBe(true)
  })
})

describe('connection action guards', () => {
  it('blocks duplicate requests for the same ID and retains transport failures', async () => {
    const ops = useConnectionOps({}, [])
    const row = { id: 'v1', name: 's1' }
    const request = vi.fn(async () => {
      throw new Error('r1')
    })
    const first = ops.runTest(row, request)
    const duplicate = ops.runTest(row, request)
    const remove = vi.fn(async () => {})
    const reload = vi.fn(async () => {})
    await ops.runRemove('v1', 'r1', 's1', remove, reload)
    await Promise.all([first, duplicate])
    expect(request).toHaveBeenCalledTimes(1)
    expect(remove).not.toHaveBeenCalled()
    expect(ops.outcomes.get('v1')).toMatchObject({ success: false, errorSummary: 'r1' })
    expect(ops.busy('v1')).toBe(false)
    confirm.mockResolvedValueOnce('ok')
    const job = ops.runRemove('v1', 'r1', 's1', remove, reload)
    expect(ops.removingIds.has('v1')).toBe(true)
    await ops.runRemove('v1', 'r1', 's1', remove, reload)
    await job
    expect(remove).toHaveBeenCalledTimes(1)
    expect(reload).toHaveBeenCalledTimes(1)
    expect(ops.latest.value).toBeUndefined()
    expect(ops.busy('v1')).toBe(false)
  })
  it('prevents closing during save and keeps drafts when discard is canceled', async () => {
    const form = reactive({ name: '' })
    const ops = useConnectionOps(form, ['name'])
    ops.resetForm({ name: 's1' })
    expect(ops.dirty.value).toBe(false)
    form.name = 's2'
    expect(ops.dirty.value).toBe(true)
    const done = vi.fn()
    ops.saving.value = true
    await ops.beforeClose(done)
    ops.saving.value = false
    confirm.mockRejectedValueOnce('cancel')
    await ops.beforeClose(done)
    expect(done).not.toHaveBeenCalled()
    confirm.mockResolvedValueOnce('ok')
    await ops.beforeClose(done)
    expect(done).toHaveBeenCalledTimes(1)
  })
})

const read = (file: string) => readFileSync(resolve(process.cwd(), file), 'utf8')
const files = [
  'knowledge/detail.vue',
  'knowledge/composables/useKbAssetOps.ts',
  'knowledge/composables/useKbRecall.ts',
  'knowledge/components/KbRecallWorkbench.vue',
  'knowledge/components/KbAssetStatusBar.vue',
  'knowledge/components/KbVectorPanel.vue',
  'dataset/run.vue',
  'dataset/config.vue',
  'dataset/datasetResultUtils.ts',
  'dataset/components/DatasetResultChart.vue',
  'billing/index.vue',
  'billing/billingAttribution.ts',
  'quota/index.vue',
  'quota/quotaHealth.ts',
  'vector/index.vue',
  'vector/vectorOps.ts',
  'datasource/index.vue',
  'datasource/datasourceOps.ts',
  'datasource/useConnectionOps.ts'
]
function messages(lang: string) {
  const source = JSON.parse(read('src/locales/langs/' + lang + '.json'))
  expect(source).toHaveProperty('c5AiRagOps')
  const result: Record<string, string> = {}
  function visit(value: unknown, path: string) {
    if (typeof value === 'string') result[path] = value
    else
      for (const [key, child] of Object.entries(value as Record<string, unknown>))
        visit(child, path + '.' + key)
  }
  visit(source.c5AiRagOps, 'c5AiRagOps')
  return result
}
describe('worker source contracts', () => {
  it('uses matching keys and placeholders with no CJK in English', () => {
    const zh = messages('zh')
    const en = messages('en')
    expect(Object.keys(en).sort()).toEqual(Object.keys(zh).sort())
    expect(Object.keys(en).length).toBeGreaterThan(0)
    for (const key of Object.keys(en)) {
      const placeholders = (value: string) => (value.match(/\{[^}]+\}/g) || []).sort()
      expect(placeholders(en[key]), key).toEqual(placeholders(zh[key]))
      expect(en[key]).not.toMatch(/\p{Script=Han}/u)
    }
    for (const file of files) {
      const content = read('modules/ai/views/' + file)
      for (const [, key] of content.matchAll(/['"](c5AiRagOps\.[\w.]*\w)['"]/g))
        expect(zh[key], key).toBeTruthy()
    }
  })
  it.each(files)('guards %s', (file) => {
    const content = read('modules/ai/views/' + file)
    const code = content.replace(/<!--[\s\S]*?-->|\/\*[\s\S]*?\*\/|\/\/[^\n]*/g, '')
    expect(code).not.toMatch(/\bv-html\b|#[0-9a-f]{3,8}\b|\bany\b/iu)
    expect(code).not.toMatch(/\p{Script=Han}/u)
    for (const [button] of code.matchAll(/<ElButton\b[^>]*>/g)) {
      expect(button).toMatch(
        /data-gate-(?:action="(?:query|edit|delete|export|import|toggle|submit|special)"|ignore="shell")/
      )
    }
    for (const [dialog] of code.matchAll(/<ElDialog\b[^>]*>/g))
      expect(dialog).toContain(':close-on-click-modal="false"')
  })
  it('keeps script buttons classified and dialog cancellation guarded', () => {
    for (const file of files) {
      const source = read('modules/ai/views/' + file)
      const script = file.endsWith('.vue')
        ? (source.match(/<script[^>]*>([\s\S]*?)<\/script>/)?.[1] ?? '')
        : source
      const tree = ts.createSourceFile(file, script, ts.ScriptTarget.Latest, true, ts.ScriptKind.TS)
      function visit(node: ts.Node) {
        if (node.kind === ts.SyntaxKind.AnyKeyword) throw new Error(file)
        if (
          ts.isCallExpression(node) &&
          node.expression.getText(tree) === 'h' &&
          node.arguments[0]?.getText(tree) === 'ElButton'
        ) {
          expect(node.arguments[1]?.getText(tree), file).toMatch(
            /['"]data-gate-action['"]:\s*['"](?:query|edit|delete|export|import|toggle|submit|special)['"]/
          )
        }
        if (
          ts.isAwaitExpression(node) &&
          ts.isCallExpression(node.expression) &&
          /^ElMessageBox\.(confirm|prompt)$/.test(node.expression.expression.getText(tree))
        ) {
          let current: ts.Node | undefined = node
          while (current && !ts.isFunctionLike(current)) {
            if (
              ts.isTryStatement(current) &&
              current.catchClause &&
              node.pos >= current.tryBlock.pos &&
              node.end <= current.tryBlock.end
            )
              break
            current = current.parent
          }
          expect(current && ts.isTryStatement(current), file).toBe(true)
        }
        ts.forEachChild(node, visit)
      }
      visit(tree)
    }
  })
  it('keeps previews textual, and respects the two table width budgets', () => {
    const workbench = read('modules/ai/views/knowledge/components/KbRecallWorkbench.vue')
    expect(workbench).toContain('<mark')
    expect(workbench).toContain('part.text')
    const width = (section: string) =>
      [...section.matchAll(/(?:width|minWidth):\s*(\d+)/g)].reduce((n, m) => n + Number(m[1]), 0)
    const kb = read('modules/ai/views/knowledge/detail.vue')
      .split('const assetCols = computed')[1]
      .split('const segLoading = ref')[0]
    const quota = read('modules/ai/views/quota/index.vue')
      .split('const columns = computed')[1]
      .split('async function reload()')[0]
    expect(width(kb)).toBeLessThanOrEqual(900)
    expect(width(quota)).toBeLessThanOrEqual(920)
    expect(
      Number(kb.split("prop: 'operation'")[1].match(/width:\s*(\d+)/)?.[1])
    ).toBeLessThanOrEqual(210)
  })
})
