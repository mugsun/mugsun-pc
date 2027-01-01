// @vitest-environment node
import { spawnSync } from 'node:child_process'
import { EventEmitter } from 'node:events'
import fs, {
  existsSync,
  linkSync,
  mkdirSync,
  mkdtempSync,
  readFileSync,
  readdirSync,
  rmSync,
  symlinkSync,
  writeFileSync
} from 'node:fs'
import { tmpdir } from 'node:os'
import { dirname, join, resolve } from 'node:path'
import { afterEach, describe, expect, it, vi } from 'vitest'
import {
  issuesFor,
  matrix,
  measurePage,
  parseOptions,
  verify
} from '../../../scripts/ai-visual-verify.mjs'

const script = resolve('scripts/ai-visual-verify.mjs')
const route = '/system/purchase-order'
const args = ['--route', route]
const launch = vi.hoisted(() => vi.fn())
vi.mock('@playwright/test', () => ({ chromium: { launch } }))

const outputs: string[] = []
function output() {
  const dir = mkdtempSync(join(tmpdir(), 'visual-test-'))
  outputs.push(dir)
  return join(dir, 'screens')
}

function cli(...options: string[]) {
  return spawnSync(process.execPath, [script, ...options], { encoding: 'utf8', timeout: 6000 })
}

afterEach(() => {
  for (const dir of outputs.splice(0)) rmSync(dir, { recursive: true, force: true })
  vi.restoreAllMocks()
  vi.unstubAllGlobals()
  launch.mockReset()
})

describe('verify:visual CLI', () => {
  it('accepts the pnpm separator and resolves hash routes including a deployment prefix', () => {
    expect(parseOptions(args)).toMatchObject({
      url: 'http://127.0.0.1:3006/#' + route,
      out: resolve('test-results/visual'),
      login: false,
      dryRun: false
    })
    expect(
      parseOptions(['--', ...args, '--base-url', 'https://app.example.test/ui', '--login'])
    ).toMatchObject({
      url: 'https://app.example.test/ui/#' + route,
      login: true
    })
  })

  it.each([
    { args: [] },
    { args: ['--route', 'v1'] },
    { args: ['--route', '//app.example.test'] },
    { args: ['--route', '/v1?q=v1'] },
    { args: ['--route', '/a/../v1'] },
    { args: [...args, '--base-url', 'file:///v1'] },
    { args: [...args, '--base-url', 'http:invalid'] },
    { args: [...args, '--base-url', 'https://app.example.test/#/v1'] },
    { args: [...args, '--out', ''] },
    { args: [...args, '--out', '.'] },
    { args: [...args, '--out', '/'] },
    { args: [...args, '--out', 'v1/../v2'] },
    { args: [...args, '--out', 'v1\\..\\v2'] },
    { args: [...args, '--unknown'] }
  ])('rejects invalid input $args', ({ args }) => {
    expect(() => parseOptions(args)).toThrow()
  })

  it('supports help and exits non-zero for a missing route', () => {
    const help = cli('--help')
    expect(help.status).toBe(0)
    expect(help.stdout).toContain('--dry-run')
    expect(cli('--dry-run').status).toBe(1)
  })

  it('prints eight unique plans in stable order without creating the output directory', () => {
    const out = output()
    const run = cli('--', ...args, '--out', out, '--dry-run')
    expect(run.status).toBe(0)
    expect(existsSync(out)).toBe(false)
    const report = JSON.parse(run.stdout)
    expect(report).toMatchObject({
      schemaVersion: 1,
      routeId: expect.stringMatching(/^[a-f0-9]{12}$/),
      dryRun: true,
      ok: null,
      error: null,
      summary: { total: 8, passed: 0, failed: 0, pending: 8 }
    })
    const expected = []
    for (const lang of ['zh', 'en'])
      for (const theme of ['light', 'dark']) {
        for (const [width, height] of [
          [1440, 900],
          [390, 844]
        ]) {
          expected.push({
            lang,
            theme,
            viewport: { width, height },
            file: lang + '-' + theme + '-' + width + 'x' + height + '.png',
            status: 'planned'
          })
        }
      }
    expect(report.results).toEqual(expected)
    expect(run.stdout).not.toContain(route)
  })

  it('never echoes rejected arguments, userinfo, query values or route identifiers', () => {
    for (const extra of [
      ['--base-url', ['https://', 'v1', ':', 'tok-a', '@app.example.test/'].join('')],
      ['--base-url', 'https://app.example.test/?v1=tok-a'],
      ['--route', '/v1?key=tok-a'],
      ['--tok-a']
    ]) {
      const run = cli(...args, ...extra, '--dry-run')
      expect(run.status).toBe(1)
      expect(run.stdout + run.stderr).not.toContain('tok-a')
    }
    const ok = cli('--route', '/v1/tok-a', '--dry-run')
    expect(ok.status).toBe(0)
    expect(ok.stdout + ok.stderr).not.toContain('tok-a')
  })

  it('exits 1 when Chromium is unavailable, with no raw exception or URL in either channel', () => {
    const out = output()
    const hook = join(dirname(out), 'missing.mjs')
    writeFileSync(
      hook,
      `import {createRequire} from 'node:module'
      const {chromium}=createRequire(process.argv[1])('@playwright/test')
      globalThis.fetch=async()=>({})
      chromium.launch=async()=>{throw new Error('tok-a')}`
    )
    const run = spawnSync(
      process.execPath,
      ['--import', hook, script, '--route', '/v1/tok-a', '--out', out],
      {
        encoding: 'utf8',
        timeout: 10000
      }
    )
    expect(run.status).toBe(1)
    expect(run.stderr).toContain('playwright install chromium')
    const file = readFileSync(join(out, 'report.json'), 'utf8')
    expect(run.stdout + run.stderr + file).not.toContain('tok-a')
    expect(JSON.parse(file)).toMatchObject({ ok: false, summary: { pending: 8 } })
  })

  it('writes a failure report and exits promptly when the server is unavailable', () => {
    const out = output()
    const run = cli(...args, '--out', out, '--base-url', 'http://127.0.0.1:1')
    expect(run.status).toBe(1)
    expect(run.stderr).toContain('pnpm dev')
    const report = JSON.parse(readFileSync(join(out, 'report.json'), 'utf8'))
    expect(report).toEqual(JSON.parse(run.stdout))
    expect(report).toMatchObject({ ok: false, dryRun: false, summary: { passed: 0, pending: 8 } })
    expect(readdirSync(out)).toEqual(['report.json'])
  })
})

describe('visual output boundary', () => {
  it.each(['directory', 'ancestor', 'report', 'png', 'dangling', 'hardlink', 'not-file'])(
    'rejects an unsafe %s before network or output',
    async (kind) => {
      const out = output()
      const side = join(dirname(out), 'v1')
      const fetch = vi.fn()
      vi.stubGlobal('fetch', fetch)
      const options = parseOptions([...args, '--out', kind === 'ancestor' ? join(out, 'new') : out])
      if (kind === 'directory' || kind === 'ancestor') {
        mkdirSync(side)
        symlinkSync(side, out, 'dir')
      } else {
        mkdirSync(out)
        const target = join(out, kind === 'png' ? matrix()[7].file : 'report.json')
        if (kind !== 'dangling') writeFileSync(side, 'v1')
        if (kind === 'hardlink') linkSync(side, target)
        else if (kind === 'not-file') mkdirSync(target)
        else symlinkSync(side, target, 'file')
      }
      const before = readdirSync(dirname(out), { recursive: true })
      await expect(verify(options)).rejects.toThrow('Unsafe --out')
      expect(fetch).not.toHaveBeenCalled()
      expect(readdirSync(dirname(out), { recursive: true })).toEqual(before)
      if (['report', 'png', 'hardlink', 'not-file'].includes(kind))
        expect(readFileSync(side, 'utf8')).toBe('v1')
    }
  )

  it('rechecks the destination if it changed during a run', async () => {
    const out = output()
    const side = join(dirname(out), 'v1')
    mkdirSync(side)
    vi.stubGlobal('fetch', async () => {
      symlinkSync(side, out, 'dir')
      throw new Error('v1')
    })
    await expect(verify(parseOptions([...args, '--out', out]))).rejects.toThrow('Unsafe --out')
    expect(readdirSync(side)).toEqual([])
  })

  it('preserves a previous report and removes staging files on failed publication', async () => {
    const out = output()
    mkdirSync(out)
    const target = join(fs.realpathSync(out), 'report.json')
    writeFileSync(target, 'v1')
    vi.stubGlobal('fetch', vi.fn().mockRejectedValue(new Error('tok-a')))
    const rename = fs.renameSync
    const fail = vi.spyOn(fs, 'renameSync').mockImplementation((src, dest) => {
      if (dest === target && String(src).endsWith('report.json')) throw new Error('v1')
      rename(src, dest)
    })
    const options = parseOptions([...args, '--out', out])
    await expect(verify(options)).rejects.toThrow('v1')
    expect(readdirSync(out)).toEqual(['report.json'])
    expect(readFileSync(target, 'utf8')).toBe('v1')
    fail.mockRestore()
    await verify(options)
    const contents = readFileSync(target, 'utf8')
    expect(contents).not.toContain('tok-a')
    expect(JSON.parse(contents)).toMatchObject({ ok: false })
    expect(readdirSync(out)).toEqual(['report.json'])
    if (process.platform !== 'win32') expect(fs.statSync(target).mode & 0o077).toBe(0)
  })
})

const clean = {
  nonBlank: true,
  scrollWidth: 390,
  clientWidth: 390,
  consoleErrors: 0,
  pageErrors: 0,
  httpErrors: [],
  sameRoute: true,
  exception: false,
  vue: true,
  lang: 'zh',
  dark: false
}
describe('visual checks and report', () => {
  it('does not count the navigation shell, an invisible view or whitespace as page content', () => {
    const view = {
      innerText: '   ',
      checkVisibility: () => true,
      getBoundingClientRect: () => ({ width: 390, height: 120 }),
      querySelectorAll: () => []
    }
    const content = { querySelector: vi.fn().mockReturnValue(null) }
    const root = {
      ...view,
      innerText: 'v1',
      hasAttribute: () => true,
      querySelector: (selector: string) => (selector === '.layout-content' ? content : null)
    }
    vi.stubGlobal('document', {
      documentElement: {
        lang: 'en-US',
        classList: { contains: (value: string) => value === 'dark' },
        clientWidth: 390,
        scrollWidth: 391
      },
      querySelector: () => root
    })
    expect(measurePage()).toMatchObject({
      nonBlank: false,
      lang: 'en',
      dark: true,
      clientWidth: 390,
      scrollWidth: 391
    })
    content.querySelector.mockReturnValue(view)
    expect(measurePage().nonBlank).toBe(false)
    view.innerText = 'v1'
    expect(measurePage().nonBlank).toBe(true)
    view.checkVisibility = () => false
    expect(measurePage().nonBlank).toBe(false)
  })

  it('accepts equal widths and fails every independent signal including SPA redirects', () => {
    const item = matrix()[0]
    expect(issuesFor(item, clean)).toEqual([])
    for (const [key, value, issue] of [
      ['consoleErrors', 1, 'console-error'],
      ['pageErrors', 1, 'page-error'],
      ['httpErrors', [404, 503], 'http-error'],
      ['nonBlank', false, 'blank-root'],
      ['scrollWidth', 391, 'horizontal-overflow'],
      ['sameRoute', false, 'route-mismatch'],
      ['exception', true, 'route-mismatch'],
      ['lang', 'en', 'language-mismatch'],
      ['dark', true, 'theme-mismatch'],
      ['vue', false, 'app-not-mounted']
    ] as const) {
      expect(issuesFor(item, { ...clean, [key]: value })).toEqual([issue])
    }
  })

  it('explains a browser launch failure without echoing browser logs', async () => {
    vi.stubGlobal('fetch', vi.fn().mockResolvedValue({}))
    launch.mockRejectedValue(new Error('v1'))
    const report = await verify(parseOptions([...args, '--out', output()]))
    expect(report.ok).toBe(false)
    expect(report.error).toContain('playwright install chromium')
    expect(report.error).not.toContain('v1')
  })

  it.each([true, false])(
    'captures all cases and persists aggregate and per-page checks (failure=%s)',
    async (fail) => {
      const out = output()
      vi.stubGlobal('fetch', vi.fn().mockResolvedValue({}))
      const options = parseOptions([...args, '--out', out])
      const close = vi.fn()
      let index = 0
      const cases = matrix()
      // Exercise the real listeners, file writes and report without a browser binary.
      launch.mockResolvedValue({
        close,
        newPage: vi.fn((config) => {
          if (!config)
            return {
              goto: vi.fn(),
              waitForFunction: async () => true,
              evaluate: async () => 'v1',
              close: vi.fn()
            }
          const item = cases[index++]
          expect(config.viewport).toEqual(item.viewport)
          expect(config.colorScheme).toBe(item.theme)
          expect(config.locale).toBe(item.lang === 'zh' ? 'zh-CN' : 'en-US')
          const page = new EventEmitter()
          return Object.assign(page, {
            addInitScript: (init: (preferences: unknown) => void, preferences: unknown) => {
              const storage = new Map<string, string>()
              const window = {}
              vi.stubGlobal('window', Object.assign(window, { top: window }))
              vi.stubGlobal('location', { origin: new URL(options.url).origin })
              vi.stubGlobal('localStorage', {
                getItem: (key: string) => storage.get(key),
                setItem: (key: string, value: string) => storage.set(key, value)
              })
              init(preferences)
              expect(storage.get('sys-theme')).toBe(item.theme)
              expect(JSON.parse(storage.get('sys-vv1-user')!)).toEqual({ language: item.lang })
              expect(JSON.parse(storage.get('sys-vv1-setting')!)).toEqual({
                systemThemeMode: item.theme,
                systemThemeType: item.theme
              })
            },
            emulateMedia: vi.fn(),
            close: vi.fn(),
            url: () => options.url,
            goto: async () => {
              page.emit('console', { type: () => 'log' })
              page.emit('response', { status: () => 304 })
              if (fail && index === 1) {
                page.emit('console', { type: () => 'error', text: () => 'tok-a' })
                page.emit('pageerror', new Error('tok-a'))
                for (const status of [400, 599])
                  page.emit('response', {
                    status: () => status,
                    url: () => 'https://app.example.test/tok-a'
                  })
              }
            },
            waitForLoadState: vi.fn().mockResolvedValue(undefined),
            locator: () => ({ filter: () => ({ first: () => ({ waitFor: async () => true }) }) }),
            screenshot: async () => Buffer.from('v1'),
            evaluate: async () => ({
              extra: 'tok-a',
              nonBlank: true,
              scrollWidth: item.viewport.width,
              clientWidth: item.viewport.width,
              vue: true,
              lang: item.lang,
              dark: item.theme === 'dark'
            })
          })
        })
      })
      const report = await verify(options)
      expect(close).toHaveBeenCalledOnce()
      expect(report.ok).toBe(!fail)
      expect(JSON.stringify(report)).not.toContain('tok-a')
      expect(report.summary).toEqual({
        total: 8,
        passed: fail ? 7 : 8,
        failed: fail ? 1 : 0,
        pending: 0
      })
      expect(report.results[0]).toMatchObject({
        status: fail ? 'failed' : 'passed',
        screenshot: 'zh-light-1440x900.png',
        issues: fail ? ['console-error', 'page-error', 'http-error'] : [],
        checks: {
          nonBlank: true,
          consoleErrors: fail ? 1 : 0,
          pageErrors: fail ? 1 : 0,
          httpErrors: fail ? [400, 599] : []
        }
      })
      expect(readdirSync(out).sort()).toEqual(
        ['report.json', ...cases.map(({ file }: { file: string }) => file)].sort()
      )
      expect(JSON.parse(readFileSync(join(out, 'report.json'), 'utf8'))).toEqual(report)
    }
  )
})
