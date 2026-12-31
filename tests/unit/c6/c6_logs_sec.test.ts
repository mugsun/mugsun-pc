import { webcrypto } from 'node:crypto'
import { readdirSync, readFileSync } from 'node:fs'
import { join, resolve } from 'node:path'
import { parse } from '@vue/compiler-sfc'
import ts from 'typescript'
import { afterEach, describe, expect, it, vi } from 'vitest'
import { computed, createApp, h, nextTick, onBeforeUnmount, reactive, ref, watch } from 'vue'
import { createI18n } from 'vue-i18n'
import ElementPlus, { ElButton } from 'element-plus'
import zh from '@/locales/langs/zh.json'
import en from '@/locales/langs/en.json'
import {
  LOG_TIME_PRESETS,
  buildTimeRangePreset,
  gradeLatency,
  gradeHttpStatus,
  escapeCsvCell,
  buildFormulaSafeCsv,
  exportRowsToCsv
} from '@/views/system/log/shared/logWorkbenchUtils'
import LogWorkbenchActions from '@/views/system/log/shared/LogWorkbenchActions.vue'
import ReadRecordDialog from '@/views/system/notice/modules/read-record-dialog.vue'
import {
  isCurrentUserSession,
  evaluateForceLogoutSelection
} from '@/views/system/online/onlineSessionGuard'
import {
  detectInputEncoding,
  measurePayloadBytes,
  validateCryptoInputs,
  type CryptoInputs
} from '@/views/system/crypto/cryptoSandboxUtils'
import {
  generatePkceCodeVerifier,
  derivePkceCodeChallengeS256,
  generatePkcePair,
  isValidPkceVerifier,
  toBase64Url
} from '@/views/system/oauth-debug/pkceHelper'

const noticeApi = vi.hoisted(() => ({
  fetchNoticeReadPage: vi.fn(),
  fetchDeptSelect: vi.fn(),
  fetchNoticeDetail: vi.fn(),
  fetchSaveNotice: vi.fn()
}))
vi.mock('@/api/system-manage', () => noticeApi)

vi.mock('@/components/core/base/art-svg-icon/index.vue', () => ({ default: () => null }))

afterEach(() => {
  noticeApi.fetchNoticeReadPage.mockReset()
  noticeApi.fetchDeptSelect.mockReset()
  noticeApi.fetchNoticeDetail.mockReset()
  noticeApi.fetchSaveNotice.mockReset()
  vi.useRealTimers()
  vi.unstubAllGlobals()
  vi.restoreAllMocks()
})

describe('日志时间、标签和导出', () => {
  const now = new Date(2026, 0, 1, 0, 10, 5)
  it('跨年并按点击时刻计算本地查询时间', () => {
    expect(LOG_TIME_PRESETS).toEqual(['15m', '1h', '24h', '7d'])
    expect(LOG_TIME_PRESETS.map((preset) => buildTimeRangePreset(preset, now)[0])).toEqual([
      '2025-12-31 23:55:05',
      '2025-12-31 23:10:05',
      '2025-12-31 00:10:05',
      '2025-12-25 00:10:05'
    ])
    expect(buildTimeRangePreset('1h', +now)[1]).toBe('2026-01-01 00:10:05')
  })
  it('工具栏先回填范围再查询，空表不可导出', () => {
    vi.useFakeTimers()
    const model = ref<string[]>()
    const apply = vi.fn(() => model.value)
    const app = createApp(() =>
      h(LogWorkbenchActions, {
        filename: 'v1',
        permission: 'r1',
        loading: false,
        rows: [],
        modelValue: model.value,
        'onUpdate:modelValue': (v: string[] | undefined) => {
          model.value = v
        },
        onApply: apply
      })
    )
    const root = document.createElement('div')
    app.use(createI18n({ legacy: false, locale: 'en', messages: { en } }))
    app.component('ElButton', ElButton)
    app.directive('perm', {})
    app.mount(root)
    try {
      vi.setSystemTime(now)
      const buttons = root.querySelectorAll('button')
      expect(buttons).toHaveLength(5)
      buttons[0].click()
      expect(apply).toHaveReturnedWith(buildTimeRangePreset('15m', now))
      expect(buttons[4].disabled).toBe(true)
    } finally {
      app.unmount()
    }
  })
  it('延迟边界和非法值', () => {
    expect([0, 199, 200, 1000, 1001].map((v) => gradeLatency(v).level)).toEqual([
      'fast',
      'fast',
      'moderate',
      'moderate',
      'slow'
    ])
    expect([0, 200, 1001].map((v) => gradeLatency(v).type)).toEqual([
      'success',
      'warning',
      'danger'
    ])
    for (const ms of [-1, NaN, Infinity, null, undefined])
      expect(gradeLatency(ms)).toEqual({ level: 'unknown', type: 'info' })
  })
  it('HTTP 仅按三位整数分级', () => {
    expect([199, 200, 299, 300, 399, 400, 499, 500, 599, 600].map(gradeHttpStatus)).toEqual([
      'info',
      'success',
      'success',
      'info',
      'info',
      'warning',
      'warning',
      'danger',
      'danger',
      'info'
    ])
    for (const value of [null, NaN, -1, 200.1]) expect(gradeHttpStatus(value)).toBe('info')
  })
  it.each(['=', '+', '-', '@', '\t', '\r', '\n'])('中和危险前缀 %j，保留前置空白', (prefix) => {
    for (const pad of ['', '  ', '\uFEFF ']) {
      const input = pad + prefix + 'v1'
      const cell = escapeCsvCell(input)
      expect(cell).toBe(/[\r\n]/.test(input) ? '"' + "'" + input + '"' : "'" + input)
    }
  })
  it('表头同样防注入，只导出指定列并保留零值、双引号和换行', () => {
    expect(escapeCsvCell(null)).toBe('')
    expect(escapeCsvCell('a"b,c')).toBe('"a""b,c"')
    expect(escapeCsvCell('v1+v2')).toBe('v1+v2')
    expect(
      buildFormulaSafeCsv(
        [
          { key: 'v', label: '=v1' },
          { key: 'i', label: 'i' }
        ],
        [
          { v: 'a\nb', i: 0, extra: 'v2' },
          { v: ' @v1', i: 1, extra: 'v2' }
        ]
      )
    ).toBe('\uFEFF\'=v1,i\r\n"a\nb",0\r\n\' @v1,1')
  })
  it('下载不残留链接，延后释放 Blob URL', () => {
    vi.useFakeTimers()
    const revokeObjectURL = vi.fn()
    const createObjectURL = vi.fn(() => 'v1')
    vi.stubGlobal('URL', { revokeObjectURL, createObjectURL })
    const click = vi.spyOn(HTMLAnchorElement.prototype, 'click').mockImplementation(function (
      this: HTMLAnchorElement
    ) {
      expect(this.download).toBe('v1.csv')
      expect(this.isConnected).toBe(true)
    })
    exportRowsToCsv('v1', [{ key: 'v', label: 'v' }], [{ v: 1 }])
    expect(click).toHaveBeenCalledOnce()
    expect(createObjectURL).toHaveBeenCalledWith(expect.any(Blob))
    expect(document.querySelector('a[download]')).toBeNull()
    vi.runAllTimers()
    expect(revokeObjectURL).toHaveBeenCalledWith('v1')
  })
})

type ReadNoticeState = {
  visible: boolean
  notice: { id: string; viewUv: number; viewPv: number }
}
function mountReadRecordDialog(state: ReadNoticeState) {
  for (const [name, value] of Object.entries({
    computed,
    ref,
    reactive,
    watch,
    onBeforeUnmount
  }))
    vi.stubGlobal(name, value)
  const host = document.body.appendChild(document.createElement('div'))
  const app = createApp({ render: () => h(ReadRecordDialog, { ...state }) })
  app.use(ElementPlus)
  app.use(createI18n({ legacy: false, locale: 'en', messages: { en } }))
  app.mount(host)
  return { app, host }
}

describe('通知阅读记录竞态', () => {
  it('只显示通知 B，并丢弃切窗和关闭后的滞后响应', async () => {
    const first = Promise.withResolvers<{
      records: Array<{ nickname: string; deptName: string; readCount: number }>
      totalRow: number
    }>()
    const second = Promise.withResolvers<{
      records: Array<{ nickname: string; deptName: string; readCount: number }>
      totalRow: number
    }>()
    const closed = Promise.withResolvers<{
      records: Array<{ nickname: string; deptName: string; readCount: number }>
      totalRow: number
    }>()
    noticeApi.fetchNoticeReadPage.mockImplementation(({ noticeId }: { noticeId: string }) => {
      if (noticeId === 'v1') return first.promise
      if (noticeId === 's1') return second.promise
      return closed.promise
    })
    const state = reactive<ReadNoticeState>({
      visible: false,
      notice: { id: 'v1', viewUv: 0, viewPv: 0 }
    })
    const { app } = mountReadRecordDialog(state)
    try {
      state.visible = true
      await vi.waitFor(() => expect(noticeApi.fetchNoticeReadPage).toHaveBeenCalledOnce())
      state.notice = { id: 's1', viewUv: 0, viewPv: 0 }
      await vi.waitFor(() => expect(noticeApi.fetchNoticeReadPage).toHaveBeenCalledTimes(2))
      second.resolve({ records: [{ nickname: 'r1', deptName: 'v1', readCount: 1 }], totalRow: 1 })
      await nextTick()
      first.resolve({ records: [{ nickname: 'v2', deptName: 's1', readCount: 2 }], totalRow: 1 })
      await nextTick()
      expect(document.body.textContent).toContain('r1')
      expect(document.body.textContent).not.toContain('v2')
      state.notice = { id: 'r1', viewUv: 0, viewPv: 0 }
      await vi.waitFor(() => expect(noticeApi.fetchNoticeReadPage).toHaveBeenCalledTimes(3))
      state.visible = false
      closed.resolve({ records: [{ nickname: 'v2', deptName: 's1', readCount: 2 }], totalRow: 1 })
      await nextTick()
      expect(document.body.textContent).not.toContain('v2')
    } finally {
      app.unmount()
    }
  })
})

describe('强退目标', () => {
  const user = { userId: 1, userName: 'v1', accessToken: 't1', sessionId: 's1' }
  it('逐一比对可靠的会话标识和账号，空字段不匹配', () => {
    for (const row of [
      { token: 't1' },
      { sessionId: 's1' },
      { loginId: '1' },
      { userId: 1 },
      { account: 'v1' },
      { username: 'v1' }
    ]) {
      expect(isCurrentUserSession(row, user)).toBe(true)
    }
    expect(isCurrentUserSession({ loginId: 0 }, { userId: '0' })).toBe(true)
    expect(
      isCurrentUserSession({ token: '', account: '' }, { accessToken: '', userName: '' })
    ).toBe(false)
    expect(isCurrentUserSession({ sessionId: 's2', userId: 2 }, user)).toBe(false)
    expect(isCurrentUserSession({ ip: 'i1' }, { ip: 'i1' })).toBe(false)
  })
  it('自踢、空选或身份未就绪均不得放行', () => {
    expect(evaluateForceLogoutSelection([user], user).canProceed).toBe(false)
    expect(evaluateForceLogoutSelection([], user).canProceed).toBe(false)
    expect(evaluateForceLogoutSelection([{ username: 'v2' }], {}).canProceed).toBe(false)
  })
  it('确认摘要不包含本人或令牌，并统计未列出的会话', () => {
    const others = Array.from({ length: 7 }, (_, i) => ({
      username: 'r' + i,
      ip: 'i' + i,
      token: 't2'
    }))
    const plan = evaluateForceLogoutSelection([user, ...others], user)
    expect(plan.canProceed).toBe(true)
    expect(plan.blockedSelf).toEqual([user])
    expect(plan.kickable).toEqual(others)
    expect(plan.summary).toContain('r0 (i0)')
    expect(plan.summary).toMatch(/\+2$/)
    expect(plan.summary).not.toMatch(/v1|r5|t2/)
  })
})

describe('加解密输入校验', () => {
  const check = (extra: Partial<CryptoInputs>) =>
    validateCryptoInputs({
      algorithm: 'SM4',
      mode: 'ECB',
      key: '00'.repeat(16),
      keyFormat: 'hex',
      payload: 'v1',
      ...extra
    })
  it('编码探测、Unicode 码点和解码字节数', () => {
    expect(['00', 'dg==', '文'].map(detectInputEncoding)).toEqual(['hex', 'base64', 'utf8'])
    expect(measurePayloadBytes('文😀', 'utf8')).toMatchObject({ bytes: 7, chars: 2, valid: true })
    expect(measurePayloadBytes('ab'.repeat(16), 'hex').bytes).toBe(16)
    expect(['v', 'v1', 'v12'].map((v) => measurePayloadBytes(btoa(v), 'base64').bytes)).toEqual([
      1, 2, 3
    ])
    for (const hex of ['0', 'fg', '0 ']) expect(measurePayloadBytes(hex, 'hex').valid).toBe(false)
    for (const value of ['v1', 'v1==', 'v=1=', '!!!!', '====', 'a b='])
      expect(measurePayloadBytes(value, 'base64').valid).toBe(false)
  })
  it('SM4 以解码后的字节数检查密钥、载荷和 IV', () => {
    expect(check({}).valid).toBe(true)
    expect(check({ key: '00'.repeat(15) }).errors).toContain('sm4Length')
    expect(check({ keyFormat: 'base64', key: btoa('v'.repeat(16)) }).valid).toBe(true)
    expect(check({ keyFormat: 'utf8', key: '文'.repeat(5) + 'v' }).valid).toBe(true)
    expect(check({ mode: 'CBC' }).errors).toContain('ivLength')
    expect(check({ mode: 'CBC', iv: 'ab'.repeat(16) }).valid).toBe(true)
    expect(check({ mode: 'CBC', iv: 'v1' }).errors).toContain('ivFormat')
    expect(check({ iv: 'v1' }).warnings).toContain('ivIgnored')
    expect(check({ payload: '' }).errors).toContain('payloadRequired')
    for (const inputFormat of ['hex', 'base64'] as const) {
      expect(check({ inputFormat, payload: 'v1' }).errors).toContain('payloadFormat')
    }
  })
  it('AES 允许三种密钥长度并区分 GCM 和 CBC', () => {
    for (const n of [16, 24, 32])
      expect(check({ algorithm: 'AES', key: 'ab'.repeat(n) }).valid).toBe(true)
    expect(check({ algorithm: 'AES', key: 'ab'.repeat(20) }).errors).toContain('aesLength')
    expect(check({ algorithm: 'AES', mode: 'GCM', iv: '00'.repeat(12) }).valid).toBe(true)
    expect(check({ algorithm: 'AES', mode: 'CBC', iv: '00'.repeat(12) }).errors).toContain(
      'ivLength'
    )
    expect(check({ algorithm: 'AES', mode: 'GCM', iv: '00'.repeat(16) }).errors).toContain(
      'gcmLength'
    )
  })
  it('SM2 对异常长度分级，RSA 拒绝短数据和不匹配的编码', () => {
    for (const n of [32, 33, 64, 65])
      expect(check({ algorithm: 'SM2', key: '00'.repeat(n) }).valid).toBe(true)
    expect(check({ algorithm: 'SM2', key: '00'.repeat(40) }).warnings).toContain('sm2Unusual')
    expect(check({ algorithm: 'SM2', keyFormat: 'base64', key: btoa('v'.repeat(32)) }).valid).toBe(
      true
    )
    expect(check({ algorithm: 'SM2' }).errors).toContain('sm2Length')
    expect(check({ algorithm: 'RSA' }).errors).toContain('keyEncoding')
    expect(check({ algorithm: 'RSA', keyFormat: 'pem', key: 'v1' }).valid).toBe(false)
    expect(check({ algorithm: 'RSA', keyFormat: 'base64', key: btoa('v1') }).errors).toContain(
      'rsaLength'
    )
    expect(check({ algorithm: 'RSA', keyFormat: 'base64', key: btoa('v'.repeat(160)) }).valid).toBe(
      true
    )
  })
})

describe('PKCE S256', () => {
  it('只用 Web Crypto，校验随机字节数、输出字符集和长度上下限', async () => {
    const random = vi.fn((bytes: Uint8Array) => webcrypto.getRandomValues(bytes))
    vi.stubGlobal('crypto', { getRandomValues: random, subtle: webcrypto.subtle })
    const pair = await generatePkcePair()
    expect(pair.method).toBe('S256')
    expect(pair.verifier).toHaveLength(43)
    expect(pair.challenge).toMatch(/^[\w-]{43}$/)
    expect(generatePkceCodeVerifier(96)).toHaveLength(128)
    expect(random.mock.calls.map(([v]) => v.length)).toEqual([32, 96])
    for (const size of [31, 97, 32.5, NaN])
      expect(() => generatePkceCodeVerifier(size)).toThrow(RangeError)
    vi.stubGlobal('crypto', {})
    expect(() => generatePkceCodeVerifier()).toThrow()
  })
  it('固定输入的 SHA-256 已知摘要与无填充编码', async () => {
    vi.stubGlobal('crypto', webcrypto)
    expect(toBase64Url(new Uint8Array([251, 255]))).toBe('-_8')
    // 对 43 个 v 独立计算的摘要字节，避免把校验值写为长字符串。
    const digest = new Uint8Array([
      239, 15, 216, 52, 95, 67, 73, 242, 29, 61, 255, 233, 70, 52, 170, 235, 142, 191, 144, 250,
      254, 219, 234, 61, 52, 9, 117, 232, 145, 160, 133, 211
    ])
    expect(await derivePkceCodeChallengeS256('v'.repeat(43))).toBe(
      Buffer.from(digest).toString('base64url')
    )
    await expect(derivePkceCodeChallengeS256('v1')).rejects.toThrow(TypeError)
  })
  it('仅允许 43 到 128 个非保留字符', () => {
    expect(isValidPkceVerifier('v'.repeat(39) + '-._~')).toBe(true)
    expect(isValidPkceVerifier('v'.repeat(128))).toBe(true)
    for (const v of [
      'v'.repeat(42),
      'v'.repeat(129),
      'v'.repeat(42) + '=',
      'v'.repeat(43) + '\n',
      null
    ]) {
      expect(isValidPkceVerifier(v)).toBe(false)
    }
  })
})

const root = resolve(__dirname, '../../../src/views/system')
const directories =
  'log api-log login-log error-log usual-log online crypto client oauth-debug oauth-log oauth-consent api-scope data-scope top-menu customer feedback notice my-notice'.split(
    ' '
  )
const files = directories.flatMap((dir) =>
  readdirSync(join(root, dir), { recursive: true, encoding: 'utf8' })
    .filter((file) => /\.(vue|ts|scss)$/.test(file))
    .map((file) => join(dir, file))
)
const read = (file: string) => readFileSync(join(root, file), 'utf8')

describe('独占范围静态约束', () => {
  it('双语词条与占位符一致，英文不混入中文', () => {
    const shape = (o: unknown): string[] => {
      if (typeof o === 'string') return o.match(/\{\w+\}/g)?.sort() ?? []
      return Object.entries(o as Record<string, unknown>)
        .flatMap(([k, v]) => [k, ...shape(v).map((p) => k + '.' + p)])
        .sort()
    }
    expect(shape(zh.c6LogsSec)).toEqual(shape(en.c6LogsSec))
    expect(JSON.stringify(en.c6LogsSec)).not.toMatch(/\p{Script=Han}/u)
  })
  it('通知提交按原类型回填范围 ID', () => {
    const src = read('notice/modules/notice-dialog.vue')
    expect(src).toContain('detailIds.set(key, scope.scopeId)')
    expect(src).toContain('scopeId: scopeIdFor(key)')
    expect(src).not.toMatch(/(?:Number|parseInt)\(\s*(?:scope|key|id)/)
  })
  it('通知阅读记录只接受当前窗口和通知的响应', () => {
    const src = read('notice/modules/read-record-dialog.vue')
    expect(src).toContain('let requestSeq = 0')
    expect(src).toMatch(/const page = pageNum\.value[\s\S]*const seq = \+\+requestSeq/)
    expect(src).toMatch(/seq === requestSeq && props\.visible && props\.notice\?\.id === noticeId/)
    expect(src).toMatch(/if \(!visible\) \{[\s\S]*requestSeq\+\+[\s\S]*loading\.value = false/)
  })
  it('部门树失败不写入空缓存，并保留重试入口', () => {
    const src = read('notice/modules/notice-dialog.vue')
    expect(src).toContain(
      "const deptLoadState = ref<'idle' | 'loading' | 'ready' | 'failed'>('idle')"
    )
    expect(src).toContain('cachedDepts = null')
    expect(src).toContain('const retryDeptSelect = () =>')
    expect(src).not.toContain('fetchDeptSelect().catch(() => [])')
    expect(src).toMatch(/deptLoadState\.value = 'failed'[\s\S]*retryDeptSelect/)
  })
  it.each(files)('%s 无宽泛类型、硬编码色、危险渲染和弱随机数', (file) => {
    const source = read(file)
    expect(source).not.toMatch(/#[a-f\d]{3,8}\b|\bv-html\b|Math\.random\s*\(/i)
    expect(source).not.toMatch(/<ElIcon\b|<ElButton\b[^>]*\s:icon=/i)
    if (file.endsWith('.scss')) return
    const sfc = file.endsWith('.vue') ? parse(source).descriptor : undefined
    const code = sfc ? [sfc.script?.content, sfc.scriptSetup?.content].join('\n') : source
    const ast = ts.createSourceFile(file + '.ts', code, ts.ScriptTarget.Latest)
    function hasAny(node: ts.Node): boolean {
      return node.kind === ts.SyntaxKind.AnyKeyword || !!ts.forEachChild(node, hasAny)
    }
    expect(hasAny(ast)).toBe(false)
  })
})
