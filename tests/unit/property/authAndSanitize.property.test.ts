import { existsSync, readFileSync } from 'node:fs'
import { resolve } from 'node:path'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import * as fc from 'fast-check'
import { createPinia, setActivePinia } from 'pinia'
import { createApp, h, reactive, resolveDirective, withDirectives, type App } from 'vue'
import type { AxiosAdapter, InternalAxiosRequestConfig } from 'axios'
import { AxiosError } from 'axios'

/**
 * 基于 fast-check 的前端不变量属性测试（将历史真实缺陷转化为通用属性）：
 * 1. 登出 / 路由取消竞态不变量（真实 useUserStore + 真实 @/utils/http）：
 *    - 任意并发业务路径（含 ?redirect=/auth/logout、#/auth/logout、尾斜杠、相似前缀诱饵）
 *      与 logOut() / cancelPendingRequests() 交错时，/auth/logout 与 /app/auth/logout 绝不被中止；
 *    - 诱饵与普通业务请求必定被取消（HttpError.canceled === true）；
 *    - 同 tick 切账号写入新令牌，绝不覆盖在途登出请求的旧 Authorization / refreshToken。
 * 2. XSS / v-safe-html 净化属性（真实 sanitizeSafeHtml + Vue 指令挂载）：
 *    - 任意包含 script / on*= 事件 / javascript: / 实体编码 / 嵌套标签 / 恶意 target 的模糊输入，
 *      净化后绝不残留可执行脚本、事件属性或危险协议，且 target 仅允许 HTML <a target="_blank" rel="noopener noreferrer">；
 *    - 净化满足幂等性 sanitize(sanitize(x)) === sanitize(x)（防 mXSS 二次展开）。
 * 3. 7 个跨库保留字字段改名契约守卫：
 *    - 断言 6 个迁移模块与 openapi.d.ts 零残留旧保留字 API 字段，且 7 个新字段全部就位；
 *    - 对 toChangelogItem 跑属性测试，确认只认 changeType 不再读旧 type。
 */

interface RecordedRequest {
  url: string
  method: string
  authorization?: string
  data?: unknown
  signalAbortedAtDispatch: boolean
}

interface PendingDispatch {
  config: InternalAxiosRequestConfig
  resolve: (value: any) => void
  onAbort: () => void
  signal?: AbortSignal
}

const hoisted = vi.hoisted(() => ({
  routerPush: vi.fn(),
  dispatch: null as unknown as AxiosAdapter
}))

vi.mock('@/locales', () => ({ $t: (k: string) => k }))
vi.stubGlobal('ElMessage', { error: vi.fn(), warning: vi.fn(), success: vi.fn() })
vi.mock('element-plus', () => ({
  ElLoading: { service: () => ({ close: vi.fn() }) }
}))
vi.mock('@/router', () => ({
  router: {
    currentRoute: { value: { path: '/dashboard/console', fullPath: '/dashboard/console' } },
    replace: (...args: any[]) => hoisted.routerPush(...args)
  }
}))
vi.mock('@/utils/router', () => ({ setPageTitle: vi.fn() }))
vi.mock('@/router/guards/beforeEach', () => ({ resetRouterState: vi.fn() }))
vi.mock('@/store/modules/setting', () => ({ useSettingStore: () => ({ $state: {} }) }))
vi.mock('@/store/modules/worktab', () => ({
  useWorktabStore: () => ({ $state: {}, clearAll: vi.fn() })
}))
vi.mock('@/store/modules/menu', () => ({ useMenuStore: () => ({ setHomePath: vi.fn() }) }))
vi.mock('@/store/modules/topMenu', () => ({ useTopMenuStore: () => ({ reset: vi.fn() }) }))
vi.mock('@/store/modules/dict', () => ({ useDictStore: () => ({ clear: vi.fn() }) }))
vi.mock('@/store/modules/message', () => ({ useMessageStore: () => ({ reset: vi.fn() }) }))
vi.mock('@/plugins/track', () => ({ trackReset: vi.fn() }))
vi.mock('@/utils/lock/lockSecret', () => ({ clearLockSecret: vi.fn() }))
vi.mock('@/utils/crypto/transportKey', () => ({ clearTransportKey: vi.fn() }))
vi.mock('@/utils/storage/storage-config', () => ({
  StorageConfig: { LAST_USER_ID_KEY: 'last_user_id' }
}))

vi.mock('axios', async (importOriginal) => {
  const actual = (await importOriginal()) as any
  const origCreate = actual.default.create.bind(actual.default)
  actual.default.create = (cfg: unknown) => {
    const inst = origCreate(cfg)
    inst.defaults.adapter = (config: InternalAxiosRequestConfig) => hoisted.dispatch(config)
    return inst
  }
  return actual
})

import api, { cancelPendingRequests } from '@/utils/http'
import { HttpError } from '@/utils/http/error'
import { useUserStore } from '@/store/modules/user'
import {
  RICH_TEXT_PLAIN_CLASS,
  RICH_TEXT_VIEW_CLASS,
  sanitizeSafeHtml,
  setupSafeHtmlDirective
} from '@/directives/business/safeHtml'
import { toChangelogItem } from '@/views/dashboard/console/useChangelogRecent'

const PC_ROOT = resolve(__dirname, '../../../')
const readPc = (rel: string) => readFileSync(resolve(PC_ROOT, rel), 'utf-8')

function readAuthHeader(config: InternalAxiosRequestConfig): string | undefined {
  const val = config.headers?.get?.('Authorization') ?? (config.headers as any)?.Authorization
  return typeof val === 'string' ? val : undefined
}

/**
 * 确定性可控 AbortSignal 适配器：不依赖真实 setTimeout，毫秒级完成数百轮交错竞态。
 * 在途请求保持挂起，待测试显式触发 cancelPendingRequests() 后调用 flush() 放行未中止请求。
 */
function createControllableAdapter() {
  const recorded: RecordedRequest[] = []
  const abortedUrls: string[] = []
  const inflight: PendingDispatch[] = []

  const adapter: AxiosAdapter = (config: InternalAxiosRequestConfig) => {
    const url = String(config.url || '')
    const signal = config.signal as AbortSignal | undefined
    if (signal?.aborted) {
      abortedUrls.push(url)
      return Promise.reject(new AxiosError('canceled', AxiosError.ERR_CANCELED, config))
    }
    recorded.push({
      url,
      method: (config.method || 'GET').toUpperCase(),
      authorization: readAuthHeader(config),
      data: typeof config.data === 'string' ? JSON.parse(config.data) : config.data,
      signalAbortedAtDispatch: !!signal?.aborted
    })
    return new Promise((resolve, reject) => {
      const entry: PendingDispatch = {
        config,
        resolve,
        signal,
        onAbort: () => {
          const idx = inflight.indexOf(entry)
          if (idx >= 0) inflight.splice(idx, 1)
          abortedUrls.push(url)
          reject(new AxiosError('canceled', AxiosError.ERR_CANCELED, config))
        }
      }
      signal?.addEventListener?.('abort', entry.onAbort, { once: true })
      inflight.push(entry)
    })
  }

  const flush = () => {
    const batch = inflight.splice(0, inflight.length)
    for (const item of batch) {
      item.signal?.removeEventListener?.('abort', item.onAbort)
      item.resolve({
        data: { code: 200, msg: 'ok', data: { ok: true } },
        status: 200,
        statusText: 'OK',
        headers: { 'content-type': 'application/json' },
        config: item.config
      })
    }
  }

  return { adapter, recorded, abortedUrls, flush }
}

async function drainMicrotasks(turns = 4): Promise<void> {
  for (let i = 0; i < turns; i++) {
    await Promise.resolve()
  }
}

const tokenArb = fc
  .stringMatching(/^[A-Za-z0-9._-]{6,32}$/)
  .filter((s) => s.length >= 6 && s.trim() === s)

const segArb = fc.stringMatching(/^[a-z0-9-]{1,12}$/)

const queryParamArb = fc.oneof(
  fc.constant(''),
  fc.constant('?redirect=/auth/logout'),
  fc.constant('?next=/app/auth/logout&tab=1'),
  segArb.map((s) => `?k=${s}&ref=/auth/logout`)
)

const hashArb = fc.oneof(
  fc.constant(''),
  fc.constant('#/auth/logout'),
  fc.constant('#/app/auth/logout'),
  segArb.map((s) => `#${s}`)
)

/** 必须受豁免的真实登出端点（含任意前缀、尾斜杠、查询串、锚点） */
const logoutUrlArb = fc
  .tuple(
    fc.constantFrom('', '/api', 'https://api.example.com/api'),
    fc.constantFrom('/auth/logout', '/app/auth/logout'),
    fc.integer({ min: 0, max: 3 }).map((n) => '/'.repeat(n)),
    queryParamArb,
    hashArb
  )
  .map(
    ([prefix, endpoint, slashes, query, hash]) => `${prefix}${endpoint}${slashes}${query}${hash}`
  )

/** 绝不可命中登出豁免的业务路径与对抗诱饵（query/hash/路径后缀均可能含 /auth/logout 字样） */
const decoyUrlArb = fc.oneof(
  fc
    .tuple(segArb, fc.constantFrom('/auth/logout', '/app/auth/logout'), hashArb)
    .map(([seg, target, hash]) => `/api/system/${seg}?redirect=${target}${hash}`),
  fc
    .tuple(segArb, fc.constantFrom('/auth/logout', '/app/auth/logout'))
    .map(([seg, target]) => `/api/system/${seg}#${target}`),
  segArb.map((seg) => `/api/system/notauth/logout-${seg}`),
  segArb.map((seg) => `/api/system/auth/logout/${seg}`),
  segArb.map((seg) => `/api/system/auth/logout-${seg}`),
  fc.tuple(segArb, segArb).map(([a, b]) => `/api/system/${a}/${b}`)
)

beforeEach(() => {
  setActivePinia(createPinia())
  localStorage.clear()
  sessionStorage.clear()
  hoisted.routerPush.mockReset()
  cancelPendingRequests()
  vi.spyOn(console, 'error').mockImplementation(() => {})
  vi.spyOn(console, 'warn').mockImplementation(() => {})
})

describe('Property A: 登出撤销与路由取消竞态不变量 (fast-check)', () => {
  it('A1 (250 runs): 任意并发诱饵路径与登出端点交错 cancelPendingRequests() 时，登出绝不中止且诱饵全部取消', async () => {
    await fc.assert(
      fc.asyncProperty(
        fc.uniqueArray(decoyUrlArb, { minLength: 1, maxLength: 5 }),
        fc.array(logoutUrlArb, { minLength: 1, maxLength: 3 }),
        fc.integer({ min: 1, max: 3 }),
        async (decoys, logoutUrls, cancelRounds) => {
          cancelPendingRequests()
          const harness = createControllableAdapter()
          hoisted.dispatch = harness.adapter

          const decoyPromises = decoys.map((url) => api.get({ url, showErrorMessage: false }))
          const logoutPromises = logoutUrls.map((url, idx) =>
            api.post({
              url,
              data: { refreshToken: `rt-${idx}` },
              showErrorMessage: false
            })
          )

          for (let r = 0; r < cancelRounds; r++) {
            cancelPendingRequests()
            await drainMicrotasks(2)
          }

          harness.flush()
          const decoyResults = await Promise.allSettled(decoyPromises)
          const logoutResults = await Promise.allSettled(logoutPromises)

          // 1) 每个普通/诱饵请求都必须被路由切换取消
          for (const res of decoyResults) {
            expect(res.status).toBe('rejected')
            const reason = (res as PromiseRejectedResult).reason
            expect(reason).toBeInstanceOf(HttpError)
            expect((reason as HttpError).canceled).toBe(true)
          }

          // 2) 每个 /auth/logout 或 /app/auth/logout 变体都必须完整送达、绝不被中止
          for (const res of logoutResults) {
            expect(res).toEqual({ status: 'fulfilled', value: { ok: true } })
          }
          for (const url of logoutUrls) {
            expect(harness.abortedUrls).not.toContain(url)
          }
          expect(harness.recorded.filter((r) => r.method === 'POST')).toHaveLength(
            logoutUrls.length
          )
        }
      ),
      { numRuns: 250 }
    )
  })

  it('A2 (250 runs): logOut() 与并发业务请求 + 路由取消 + 同 tick 切账号交错时，旧令牌必送达且绝不被新令牌覆盖', async () => {
    await fc.assert(
      fc.asyncProperty(
        tokenArb,
        tokenArb,
        tokenArb,
        tokenArb,
        fc.boolean(),
        fc.boolean(),
        fc.uniqueArray(decoyUrlArb, { minLength: 1, maxLength: 3 }),
        fc.integer({ min: 1, max: 3 }),
        async (
          oldAccess,
          oldRefresh,
          newAccess,
          newRefresh,
          hasRefresh,
          switchSameTick,
          bizUrls,
          cancelRounds
        ) => {
          fc.pre(oldAccess !== newAccess && oldRefresh !== newRefresh)

          setActivePinia(createPinia())
          localStorage.clear()
          sessionStorage.clear()
          cancelPendingRequests()

          const harness = createControllableAdapter()
          hoisted.dispatch = harness.adapter
          hoisted.routerPush.mockImplementation(() =>
            Promise.resolve().then(() => cancelPendingRequests())
          )

          const store = useUserStore()
          store.setToken(oldAccess, hasRefresh ? oldRefresh : '')
          store.setLoginStatus(true)

          // 登出前有并发在途业务/诱饵请求
          const bizPromises = bizUrls.map((url) => api.get({ url, showErrorMessage: false }))

          // 同步发起登出（会触发 router.replace → 微任务 cancelPendingRequests）
          store.logOut()

          // 同 tick 模拟快速切换新用户登录
          if (switchSameTick) {
            store.setToken(newAccess, newRefresh)
          }

          // 同步与微任务阶段多次路由取消
          for (let r = 0; r < cancelRounds; r++) {
            cancelPendingRequests()
            await drainMicrotasks(2)
          }

          harness.flush()
          const bizResults = await Promise.allSettled(bizPromises)
          await drainMicrotasks(4)

          // 1) 登出请求必须完整派发且绝不被中止
          const logoutCalls = harness.recorded.filter((r) => r.url === '/api/auth/logout')
          expect(logoutCalls).toHaveLength(1)
          expect(harness.abortedUrls).not.toContain('/api/auth/logout')
          expect(logoutCalls[0]).toEqual({
            url: '/api/auth/logout',
            method: 'POST',
            authorization: oldAccess,
            data: hasRefresh ? { refreshToken: oldRefresh } : {},
            signalAbortedAtDispatch: false
          })

          // 2) 登出前的业务/诱饵请求必须全部被取消
          for (const res of bizResults) {
            expect(res.status).toBe('rejected')
            expect((res as PromiseRejectedResult).reason).toBeInstanceOf(HttpError)
            expect(((res as PromiseRejectedResult).reason as HttpError).canceled).toBe(true)
          }

          // 3) Store 最终态精确反映是否切换了新账号
          if (switchSameTick) {
            expect(store.accessToken).toBe(newAccess)
            expect(store.refreshToken).toBe(newRefresh)
          } else {
            expect(store.accessToken).toBe('')
            expect(store.refreshToken).toBe('')
          }
        }
      ),
      { numRuns: 250 }
    )
  })
})

/** 递归检验 DOM 树不存在任何可执行元素、事件属性、危险协议或未受限 target */
function assertSanitizedDomSafe(container: ParentNode): void {
  const FORBIDDEN_TAGS = new Set([
    'script',
    'iframe',
    'object',
    'embed',
    'applet',
    'base',
    'meta',
    'link',
    'template'
  ])
  const URL_ATTRS = new Set([
    'href',
    'src',
    'xlink:href',
    'action',
    'formaction',
    'poster',
    'srcdoc'
  ])
  const DANGEROUS_SCHEME_RE = /^(?:javascript|vbscript|data\s*:\s*text\/html):/i

  const elements = container.querySelectorAll('*')
  for (const el of Array.from(elements)) {
    const tag = el.tagName.toLowerCase()
    expect(FORBIDDEN_TAGS.has(tag), `forbidden tag <${tag}> leaked`).toBe(false)

    for (const attr of Array.from(el.attributes)) {
      const name = attr.name.toLowerCase()
      expect(/^on/i.test(name), `event handler attribute ${attr.name} leaked`).toBe(false)

      if (URL_ATTRS.has(name)) {
        // 去除 ASCII 空白与控制字符（浏览器解析 URL scheme 前会忽略这些字符）
        const normalized = Array.from(attr.value)
          .filter((ch) => ch.charCodeAt(0) > 0x20)
          .join('')
        expect(
          DANGEROUS_SCHEME_RE.test(normalized),
          `dangerous URL scheme leaked in ${attr.name}="${attr.value}"`
        ).toBe(false)
      }
    }

    if (el.hasAttribute('target')) {
      expect(el.tagName).toBe('A')
      expect(el.namespaceURI).toBe('http://www.w3.org/1999/xhtml')
      expect(el.getAttribute('target')).toBe('_blank')
      expect(el.getAttribute('rel')).toBe('noopener noreferrer')
    }
  }
}

const xssFragmentArb = fc.oneof(
  fc.constant('<script>alert(1)</script>'),
  fc.constant('<ScRiPt src="https://evil.test/x.js"></ScRiPt>'),
  fc.constant('<scr<script>ipt>alert(1)</scr</script>ipt>'),
  fc.constant('<img src="x" onerror="alert(1)">'),
  fc.constant('<img src=x OnErRoR=fetch("//evil.test")>'),
  fc.constant('<svg onload="alert(1)"><a href="javascript:alert(1)" target="_blank">x</a></svg>'),
  fc.constant('<a href="javascript:alert(1)">click</a>'),
  fc.constant('<a href="  \t\nJaVaScRiPt:alert(1)">click</a>'),
  fc.constant('<a href="&#106;&#97;&#118;&#97;&#115;&#99;&#114;&#105;&#112;&#116;:alert(1)">e</a>'),
  fc.constant('<a href="&#x6a;&#x61;&#x76;&#x61;script:alert(1)">hex</a>'),
  fc.constant('<a href="vbscript:msgbox(1)">vb</a>'),
  fc.constant('<a href="data:text/html;base64,PHNjcmlwdD5hbGVydCgxKTwvc2NyaXB0Pg==">d</a>'),
  fc.constant('<iframe src="javascript:alert(1)"></iframe>'),
  fc.constant('<details open ontoggle="alert(1)"><summary>s</summary></details>'),
  fc.constant(
    '<form action="javascript:alert(1)" target="_blank"><button formaction="javascript:x()">go</button></form>'
  ),
  fc.constant('<div onmouseover="steal()" style="width:10px">text</div>'),
  fc.constant('<map name="m"><area href="https://example.com" target="_blank" alt="a"></map>'),
  fc
    .tuple(
      fc.constantFrom('_blank', '_self', '_top', '_parent', '_BLANK', 'evilFrame', ''),
      fc.constantFrom('', 'opener', 'nofollow opener', 'noopener')
    )
    .map(
      ([target, rel]) =>
        `<a href="https://example.com/ok" target="${target}"${rel ? ` rel="${rel}"` : ''}>ok</a>`
    ),
  fc.string({ maxLength: 40 })
)

const fuzzHtmlArb = fc
  .array(xssFragmentArb, { minLength: 1, maxLength: 6 })
  .map((parts) => parts.join(''))

describe('Property B: XSS / v-safe-html 净化不变量 (fast-check)', () => {
  let mountedApp: App | null = null
  let mountedHost: HTMLElement | null = null

  afterEach(() => {
    mountedApp?.unmount()
    mountedHost?.remove()
    mountedApp = null
    mountedHost = null
  })

  it('B1 (300 runs): 任意对抗性 XSS 模糊串经 sanitizeSafeHtml 净化后零脚本、零事件处理器、零危险协议且满足幂等性', () => {
    fc.assert(
      fc.property(fuzzHtmlArb, (payload) => {
        const cleaned = sanitizeSafeHtml(payload)
        const box = document.createElement('div')
        box.innerHTML = cleaned

        assertSanitizedDomSafe(box)
        // 幂等性不变量：二次净化必须是固定点，防止 mXSS 二次展开
        expect(sanitizeSafeHtml(cleaned)).toBe(cleaned)
      }),
      { numRuns: 300 }
    )
  })

  it('B2 (60 runs): 真实挂载 v-safe-html 指令后样式类与纯文本判定始终与净化后 DOM 一致', () => {
    fc.assert(
      fc.property(fc.oneof(fuzzHtmlArb, fc.string({ maxLength: 60 })), (payload) => {
        const host = document.createElement('div')
        document.body.appendChild(host)
        const state = reactive({ html: payload })
        const app = createApp({
          render: () =>
            withDirectives(h('div', { class: 'pbt-host' }), [
              [resolveDirective('safe-html')!, state.html]
            ])
        })
        setupSafeHtmlDirective(app)
        app.mount(host)
        mountedApp = app
        mountedHost = host

        const el = host.firstElementChild as HTMLElement
        assertSanitizedDomSafe(el)
        expect(el.classList.contains(RICH_TEXT_VIEW_CLASS)).toBe(true)
        expect(el.classList.contains(RICH_TEXT_PLAIN_CLASS)).toBe(el.firstElementChild === null)

        app.unmount()
        host.remove()
        mountedApp = null
        mountedHost = null
      }),
      { numRuns: 60 }
    )
  })
})

describe('Property C: 7 个保留字 API 字段改名契约守卫 (6 业务模块 + OpenAPI + toChangelogItem PBT)', () => {
  it.skipIf(!existsSync(resolve(PC_ROOT, 'modules/track')))(
    'track_sourcemap 使用 appRelease',
    () => {
      // 3. track_sourcemap: release -> appRelease（保留 $error 事件 props.release 不动！）
      const trackAppView =
        readPc('modules/track/views/app/index.vue') +
        readPc('modules/track/views/app/composables/useSourcemaps.ts')
      const trackUploadDialog = readPc(
        'modules/track/views/app/modules/sourcemap-upload-dialog.vue'
      )
      const stackRestoreView = readPc('modules/track/views/error/modules/stack-restore.vue')
      const w10Spec = readPc('e2e/w10-track-error.spec.ts')
      expect(trackAppView).toContain("prop: 'appRelease'")
      expect(trackAppView).toContain('params.appRelease')
      expect(trackAppView).toContain("form.append('appRelease'")
      expect(trackAppView).toContain('row.appRelease')
      expect(trackAppView).not.toMatch(/prop:\s*'release'/)
      expect(trackAppView).not.toContain('params.release')
      expect(trackAppView).not.toContain("form.append('release'")
      expect(trackAppView).not.toContain('row.release')
      expect(trackUploadDialog).toContain('appRelease:')
      expect(stackRestoreView).toContain('appRelease: props.release')
      expect(stackRestoreView).toContain('release: string')
      expect(w10Spec).toContain("AND app_release = '${RELEASE}'")
      expect(w10Spec).not.toContain("AND release = '${RELEASE}'")
    }
  )

  it('C1: 6 个迁移模块与 e2e 零残留旧保留字 API 字段名，且全部切到新字段名', () => {
    // 1. sys_attach: size -> fileSize, access -> accessLevel
    const attachView = readPc('src/views/system/attach/index.vue')
    const sysManageApi = readPc('src/api/system-manage.ts')
    expect(attachView).toContain("prop: 'fileSize'")
    expect(attachView).toContain('formatSize(row.fileSize)')
    expect(attachView).toContain('fileSize: file.size')
    expect(attachView).toContain("accessLevel: 'private'")
    expect(attachView).not.toMatch(/prop:\s*'size'/)
    expect(attachView).not.toContain('row.size')
    expect(attachView).not.toMatch(/\baccess:\s*'/)
    expect(attachView).not.toMatch(/fetchCreateAttach\(\{\s*ticket:[^}]*\bsize:/)
    expect(sysManageApi).toMatch(
      /fetchPresignedPut\(data:\s*\{[^}]*\bfileSize:\s*number[^}]*\baccessLevel\?:\s*string/s
    )
    expect(sysManageApi).toMatch(/fetchCreateAttach\(data:\s*\{[^}]*\bfileSize\?:\s*number/s)

    // 2. sys_region: level -> regionLevel
    const regionView = readPc('src/views/system/region/index.vue')
    expect(regionView).toContain('row.regionLevel')
    expect(regionView).toContain('regionLevel: 1')
    expect(regionView).not.toMatch(/\brow\.level\b/)
    expect(regionView).not.toMatch(/\blevel:\s*(?:1|row\.)/)

    // 4. sys_oss: domain -> ossDomain
    const ossView = readPc('src/views/system/oss/index.vue')
    const ossDialog = readPc('src/views/system/oss/modules/oss-dialog.vue')
    expect(ossView).toContain('row.ossDomain')
    expect(ossView).not.toContain('row.domain')
    expect(ossDialog).toContain('formData.ossDomain')
    expect(ossDialog).toContain("ossDomain: ''")
    expect(ossDialog).not.toContain('formData.domain')
    expect(ossDialog).not.toMatch(/^\s+domain:\s*''/m)

    // 5. sys_changelog: type -> changeType
    const changelogView = readPc('src/views/system/changelog/index.vue')
    const changelogComposable = readPc('src/views/dashboard/console/useChangelogRecent.ts')
    const changelogCard = readPc('src/views/dashboard/console/ChangelogCard.vue')
    expect(changelogView).toContain('row.changeType')
    expect(changelogView).toContain('prop="changeType"')
    expect(changelogView).toContain('form.changeType')
    expect(changelogView).not.toContain('row.type')
    expect(changelogView).not.toContain('form.type')
    expect(changelogView).not.toContain('prop="type"')
    expect(changelogComposable).toContain('row?.changeType')
    expect(changelogComposable).not.toContain('row?.type')
    expect(changelogCard).toContain('item.changeType')
    expect(changelogCard).not.toContain('item.type')

    // 6. sys_message: type -> msgType
    const messageView = readPc('src/views/system/message/index.vue')
    const messageSendView = readPc('src/views/system/message-send/index.vue')
    expect(messageView).toContain('row.msgType')
    expect(messageView).not.toContain('row.type')
    expect(messageSendView).toContain('form.msgType')
    expect(messageSendView).toContain('msgType: form.msgType')
    expect(messageSendView).not.toContain('form.type')
    expect(messageSendView).not.toMatch(/\btype:\s*form\./)
  })

  it('C2: openapi.d.ts 对应 schema 与查询参数全部对齐新字段名', () => {
    const openapi = readPc('src/types/api/openapi.d.ts')
    const block = (anchor: string) => {
      const start = openapi.indexOf(anchor)
      expect(start, `missing anchor ${anchor}`).toBeGreaterThan(-1)
      let depth = 0
      for (let i = start; i < openapi.length; i++) {
        if (openapi[i] === '{') depth++
        else if (openapi[i] === '}') {
          depth--
          if (depth === 0) return openapi.slice(start, i + 1)
        }
      }
      throw new Error(`unclosed block for ${anchor}`)
    }

    const sysAttach = block('    SysAttach: {')
    expect(sysAttach).toContain('fileSize?: number')
    expect(sysAttach).toContain('accessLevel?: string')
    expect(sysAttach).not.toMatch(/^\s+size\?:/m)
    expect(sysAttach).not.toMatch(/^\s+access\?:/m)

    const presigned = block('    PresignedPutParam: {')
    expect(presigned).toContain('fileSize?: number')
    expect(presigned).toContain('accessLevel?: string')
    expect(presigned).not.toMatch(/^\s+size\?:/m)
    expect(presigned).not.toMatch(/^\s+access\?:/m)

    const createParam = block('    CreateParam: {')
    expect(createParam).toContain('fileSize?: number')
    expect(createParam).not.toMatch(/^\s+size\?:/m)

    const sysRegion = block('    SysRegion: {')
    expect(sysRegion).toContain('regionLevel?: number')
    expect(sysRegion).not.toMatch(/^\s+level\?:/m)

    const sysOss = block('    SysOss: {')
    expect(sysOss).toContain('ossDomain?: string')
    expect(sysOss).not.toMatch(/^\s+domain\?:/m)

    const sysChangelog = block('    SysChangelog: {')
    expect(sysChangelog).toContain('changeType?: string')
    expect(sysChangelog).not.toMatch(/^\s+type\?:/m)

    const msgSend = block('    MessageSendDTO: {')
    expect(msgSend).toContain('msgType?: string')
    expect(msgSend).not.toMatch(/^\s+type\?:/m)

    const sysMsgUser = block('    SysMessageUser: {')
    expect(sysMsgUser).toContain('msgType?: string')
    expect(sysMsgUser).not.toMatch(/^\s+type\?:/m)

    const smUpload = block('  upload: {')
    expect(smUpload).toContain('appRelease?: string')
    expect(smUpload).not.toMatch(/^\s+release\?:/m)

    const fileUpload = block('  upload_1: {')
    expect(fileUpload).toContain('accessLevel?: string')
    expect(fileUpload).not.toMatch(/^\s+access\?:/m)

    const smPage = block('  page_2: {')
    expect(smPage).toContain('appRelease?: string')
    expect(smPage).not.toMatch(/^\s+release\?:/m)

    const changelogPage = block('  page_37: {')
    expect(changelogPage).toContain('changeType?: string')
    expect(changelogPage).not.toMatch(/^\s+type\?:/m)
  })

  it('C3 (200 runs): toChangelogItem 只消费 changeType 且对任意未知值安全兜底为 other', () => {
    const known = new Set(['feature', 'optimize', 'fix'])
    fc.assert(
      fc.property(
        fc.oneof(
          fc.constantFrom('feature', 'optimize', 'fix'),
          fc.string({ maxLength: 24 }),
          fc.constant(undefined),
          fc.constant(null)
        ),
        fc.constantFrom('feature', 'optimize', 'fix'),
        fc.string({ maxLength: 40 }),
        fc.integer({ min: 0, max: 100 }),
        (changeType, legacyType, title, idx) => {
          const item = toChangelogItem(
            { id: idx + 1, version: 'v1.0.0', changeType, type: legacyType, title },
            idx
          )
          const expected =
            typeof changeType === 'string' && known.has(changeType) ? changeType : 'other'
          expect(item.changeType).toBe(expected)
          expect(item.title).toBe(title.trim())
        }
      ),
      { numRuns: 200 }
    )
  })
})
