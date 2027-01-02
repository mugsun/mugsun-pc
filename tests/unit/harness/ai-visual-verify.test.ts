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
import { JSDOM } from 'jsdom'
import { afterEach, describe, expect, it, vi } from 'vitest'
import {
  chromeCandidates,
  exerciseAuth,
  issuesFor,
  matchesTarget,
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
  vi.unstubAllEnvs()
  launch.mockReset()
})

describe('verify:visual CLI', () => {
  it('accepts the pnpm separator and resolves hash routes including a deployment prefix', () => {
    expect(parseOptions(args)).toMatchObject({
      url: 'http://127.0.0.1:3006/#' + route,
      dpr: 1,
      out: resolve('test-results/visual'),
      login: false,
      interactive: false,
      dryRun: false
    })
    expect(
      parseOptions(['--', ...args, '--base-url', 'https://app.example.test/ui', '--login'])
    ).toMatchObject({
      url: 'https://app.example.test/ui/#' + route,
      login: true
    })
  })

  it('keeps the default plan identical to explicit DPR 1 and the CSS viewports at DPR 2', async () => {
    const plan = (...flags: string[]) => verify(parseOptions([...args, '--dry-run', ...flags]))
    const baseline = await plan()
    expect(await plan('--dpr=1')).toEqual(baseline)
    expect(await plan('--dpr', '2')).toEqual({ ...baseline, dpr: 2 })
    expect(launch).not.toHaveBeenCalled()
  })

  it('matches a lab scene only within the requested deployment and origin', () => {
    const options = parseOptions([
      '--route',
      '/gis/lab?code=v1',
      '--base-url',
      'https://api.example.test/v1'
    ])
    const target = new URL(options.url)
    expect(target.href).toBe('https://api.example.test/v1/#/gis/lab?code=v1')
    for (const url of [
      'https://api.example.test/#/gis/lab?code=v1',
      'http://127.0.0.1/v1/#/gis/lab?code=v1',
      'https://api.example.test/v1/#/gis/lab?code=v1&x=v1',
      'https://api.example.test/v1/#/gis/lab?code=v10'
    ]) {
      expect(matchesTarget({ url: () => url }, target)).toBe(false)
    }
  })

  it('targets one lab scene while keeping path-only navigation compatible', async () => {
    const lab = '/gis/lab'
    const options = parseOptions(['--route', lab + '?code=tok-a', '--dpr=2', '--dry-run'])
    const target = new URL(options.url)
    expect(target.hash).toBe('#/gis/lab?code=tok-a')
    const page = { url: () => target.href }
    expect(matchesTarget(page, target)).toBe(true)
    expect(matchesTarget(page, new URL(parseOptions(['--route', lab]).url))).toBe(true)
    for (const suffix of ['', '?code=v1', '?code=tok-a&code=v1']) {
      expect(matchesTarget({ url: () => target.origin + '/#' + lab + suffix }, target)).toBe(false)
    }
    const report = await verify(options)
    expect(report.dpr).toBe(2)
    expect(JSON.stringify(report)).not.toContain('tok-a')
    expect(report.routeId).not.toBe(
      (await verify(parseOptions(['--route', lab + '?code=v1', '--dry-run']))).routeId
    )
  })

  it.each([
    { args: [] },
    { args: ['--route', 'v1'] },
    { args: ['--route', '//app.example.test'] },
    { args: ['--route', '/v1?q=v1'] },
    { args: ['--route', '/v1?code=v1'] },
    { args: ['--route', '/gis/lab?code='] },
    { args: ['--route', '/gis/lab?code=v1&code=v1'] },
    { args: ['--route', '/gis/lab?code=v1#v1'] },
    { args: ['--route', '/gis/lab?code=v1?code=v1'] },
    { args: ['--route', '/gis/lab?code=v1%26x=v1'] },
    { args: ['--route', '/gis/lab?code=../v1'] },
    { args: ['--route', '/gis/lab?code=v1 v1'] },
    { args: [...args, '--dpr'] },
    { args: [...args, '--dpr='] },
    { args: [...args, '--dpr=02'] },
    { args: [...args, '--dpr=2.0'] },
    { args: [...args, '--dpr=0'] },
    { args: [...args, '--dpr=1.5'] },
    { args: [...args, '--dpr=3'] },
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
    expect(help.stdout).toContain('--interactive')
    expect(cli('--dry-run').status).toBe(1)
  })

  it('prints eight unique plans in stable order without creating the output directory', () => {
    const out = output()
    const run = cli('--', ...args, '--out', out, '--dry-run', '--interactive')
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

describe('Chrome fallback', () => {
  const mac = '/Applications/Google Chrome.app/Contents/MacOS/Google Chrome'
  it('tries an absolute override first, skips missing files and deduplicates system paths', () => {
    const custom = resolve('v1')
    const available = (file: string) => [custom, mac].includes(file)
    vi.stubEnv('CHROME_PATH', custom)
    expect(chromeCandidates(undefined, available)).toEqual([custom, mac])
    expect(chromeCandidates('v1', available)).toEqual([mac])
    expect(chromeCandidates(mac, available)).toEqual([mac])
    expect(chromeCandidates(custom, () => false)).toEqual([])
    expect(chromeCandidates(dirname(custom))).not.toContain(dirname(custom))
  })

  it('retries a missing Playwright binary with the same headed launch options', async () => {
    vi.stubEnv('CHROME_PATH', process.execPath)
    vi.stubGlobal('fetch', vi.fn().mockResolvedValue({}))
    launch.mockRejectedValueOnce(new Error('v1')).mockResolvedValueOnce({
      newPage: vi.fn().mockRejectedValue(new Error('v1')),
      close: vi.fn()
    })
    await verify(parseOptions([...args, '--out', output(), '--login', '--dpr=2']))
    const browser = await launch.mock.results[1].value
    expect(browser.newPage).toHaveBeenCalledWith({ deviceScaleFactor: 2 })
    expect(launch).toHaveBeenCalledTimes(2)
    expect(launch.mock.calls[0][0]).toEqual({ headless: false, timeout: 8000 })
    expect(launch.mock.calls[1][0]).toEqual({
      ...launch.mock.calls[0][0],
      executablePath: process.execPath
    })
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
// jsdom handles real selectors and computed styles. Supply only layout and rendered text.
function fixture(markup: string, text = 'v1', width = 390, dark = false) {
  const win = new JSDOM('<div id="app" data-v-app>' + markup + '</div>').window
  const doc = win.document
  doc.documentElement.lang = 'zh'
  doc.documentElement.classList.toggle('dark', dark)
  Object.defineProperties(doc.documentElement, {
    clientWidth: { value: width - 10 },
    scrollWidth: { value: width + 1, configurable: true }
  })
  Object.defineProperty(doc.body, 'innerText', { value: text })
  Object.defineProperty(doc.querySelector('#app'), 'innerText', { value: text })
  Object.assign(win.Element.prototype, {
    getBoundingClientRect(this: HTMLElement) {
      const width = Number(this.dataset.w ?? 40)
      const height = Number(this.dataset.h ?? 40)
      const left = Number(this.dataset.x ?? 0)
      const top = Number(this.dataset.y ?? 0)
      return { width, height, left, top, right: left + width, bottom: top + height }
    },
    checkVisibility(this: HTMLElement) {
      return !this.closest('[hidden]')
    }
  })
  vi.stubGlobal('document', doc)
  vi.stubGlobal('innerWidth', width)
  vi.stubGlobal('innerHeight', 844)
  vi.stubGlobal('getComputedStyle', win.getComputedStyle.bind(win))
  return doc
}

describe('visual measurements', () => {
  it('only reports a zero-width image once loading has completed', () => {
    const doc = fixture('<img>')
    const image = doc.querySelector('img')!
    let complete = false
    Object.defineProperty(image, 'complete', { get: () => complete })
    expect(image.naturalWidth).toBe(0)
    expect(measurePage().brokenImages).toBe(0)
    expect(issuesFor(matrix()[1], { ...clean, ...measurePage() })).toEqual([])
    complete = true
    expect(measurePage().brokenImages).toBe(1)
    expect(issuesFor(matrix()[1], { ...clean, ...measurePage() })).toEqual(['broken-image'])
  })

  it('uses the viewport with 1px tolerance and ignores hidden, zero-sized and loaded images', () => {
    const doc = fixture('<img><img hidden><img data-w="0"><img id="loaded">')
    Object.defineProperty(doc.querySelector('#loaded'), 'naturalWidth', { value: 40 })
    expect(measurePage()).toMatchObject({
      horizontalOverflow: false,
      clientWidth: 380,
      innerWidth: 390,
      brokenImages: 1
    })
    expect(issuesFor(matrix()[1], { ...clean, ...measurePage() })).toEqual(['broken-image'])
    Object.defineProperty(doc.documentElement, 'scrollWidth', { value: 392 })
    const checks = { ...clean, ...measurePage() }
    expect(checks.horizontalOverflow).toBe(true)
    expect(issuesFor(matrix()[1], checks)).toEqual(['horizontal-overflow', 'broken-image'])
  })

  it.each(['undefined', 'NaN', '[object Object]', '{{ user.name }}', '{{\nv1\n}}'])(
    'flags a standalone %s in rendered copy',
    (token) => {
      fixture('', 'v1 (' + token + ')')
      const checks = { ...clean, ...measurePage() }
      expect(checks.rawCopyLeaks).toBe(1)
      expect(issuesFor(matrix()[1], checks)).toEqual(['raw-copy-leak'])
    }
  )

  it('counts only whole developer tokens in rendered text without returning the text', () => {
    fixture(
      '<span hidden>NaN</span>',
      'tok-a undefined NaN [object Object] {{ user.name }} {{\nv1\n}}'
    )
    const checks = { ...clean, ...measurePage() }
    expect(checks.rawCopyLeaks).toBe(5)
    expect(issuesFor(matrix()[1], checks)).toEqual(['raw-copy-leak'])
    expect(JSON.stringify(checks)).not.toContain('tok-a')
    fixture('<span hidden>undefined</span>', 'undefinedValue isNaN v1 {name}')
    expect(measurePage().rawCopyLeaks).toBe(0)
  })

  it('only flags large opaque solid white backgrounds on dark pages', () => {
    const markup =
      [
        'background:rgb(241,242,255)',
        'background:rgb(240,255,255)',
        'background:rgba(255,255,255,0.5)',
        'background:white;opacity:0.5',
        'background:white;background-image:linear-gradient(red,blue)'
      ]
        .map((style) => '<section data-w="121" data-h="49" style="' + style + '"></section>')
        .join('') +
      '<div hidden data-w="121" data-h="49" style="background:white"></div>' +
      '<div style="opacity:0.5"><div data-w="121" data-h="49" style="background:white"></div></div>' +
      '<div data-w="120" data-h="49" style="background:white"></div>' +
      '<div data-w="121" data-h="48" style="background:white"></div>'
    fixture(markup)
    expect(measurePage().darkWhiteLeaks).toBe(0)
    fixture(markup, 'v1', 390, true)
    const checks = { ...clean, ...measurePage() }
    expect(checks.darkWhiteLeaks).toBe(1)
    expect(issuesFor(matrix()[3], checks)).toEqual(['dark-white-leak'])
    expect(issuesFor(matrix()[1], { ...checks, dark: false })).toEqual([])
  })

  it.each([
    ['x', -32, -31.5],
    ['x', 390, 389.5],
    ['y', -32, -31.5],
    ['y', 844, 843.5]
  ] as const)('checks targets intersecting the viewport at %s=%i', (axis, outside, inside) => {
    const doc = fixture('<button data-w="32" data-h="32" style="user-select:auto">v1</button>')
    const button = doc.querySelector('button')!
    button.dataset[axis] = String(outside)
    const offscreen = { ...clean, ...measurePage() }
    expect(offscreen).toMatchObject({ tapTargets: 0, smallTapTargets: 0, selectableButtons: 0 })
    expect(issuesFor(matrix()[1], offscreen)).toEqual([])
    button.dataset[axis] = String(inside)
    const partial = { ...clean, ...measurePage() }
    expect(partial).toMatchObject({ tapTargets: 1, smallTapTargets: 1, selectableButtons: 1 })
    expect(issuesFor(matrix()[1], partial)).toEqual(['small-tap-target', 'selectable-button'])
  })

  it('ignores placeholder anchors even with styling or a non-interactive role', () => {
    fixture('<a data-w="12">v1</a><a class="btn" data-w="12" role="presentation">v1</a>')
    const checks = { ...clean, ...measurePage() }
    expect(checks).toMatchObject({ tapTargets: 0, smallTapTargets: 0, selectableButtons: 0 })
    expect(issuesFor(matrix()[1], checks)).toEqual([])
  })

  it.each(['href="/"', 'role="button"', 'role="link"', 'tabindex="0"', 'onclick="void 0"'])(
    'counts an interactive anchor with %s once',
    (attribute) => {
      fixture('<a data-w="30" ' + attribute + '><span class="btn">v1</span></a>')
      expect(measurePage()).toMatchObject({
        tapTargets: 1,
        smallTapTargets: 1,
        selectableButtons: 1
      })
    }
  )

  it('recognizes property handlers and keeps controls inside placeholder anchors', () => {
    const doc = fixture('<a id="action">v1</a><a><button data-w="20">v1</button></a>')
    doc.getElementById('action')!.onclick = vi.fn()
    expect(measurePage()).toMatchObject({ tapTargets: 2, smallTapTargets: 1, selectableButtons: 2 })
  })

  it('ignores tiny selectable descendants, even nested .btn spans in all three control types', () => {
    const label =
      '<span data-w="8"><span class="btn" data-w="4" style="user-select:text">v1</span></span>'
    fixture(
      '<button style="user-select:none">' +
        label +
        '</button>' +
        '<a href="/" style="user-select:none">' +
        label +
        '</a>' +
        '<div class="btn" style="user-select:none">' +
        label +
        '</div>'
    )
    const checks = { ...clean, ...measurePage() }
    expect(checks).toMatchObject({ tapTargets: 3, smallTapTargets: 0, selectableButtons: 0 })
    expect(issuesFor(matrix()[1], checks)).toEqual([])
  })

  it.each([
    ['data-w="35.9" style="user-select:none"', 'small-tap-target'],
    ['data-h="35.9" style="user-select:none"', 'small-tap-target'],
    ['data-w="36" data-h="36" style="user-select:auto"', 'selectable-button']
  ])('checks each mobile violation in isolation (%s)', (attributes, issue) => {
    fixture('<button ' + attributes + '>v1</button>')
    expect(issuesFor(matrix()[1], { ...clean, ...measurePage() })).toEqual([issue])
  })

  it('counts mobile interactive roots once and tests each edge independently at 36px', () => {
    const markup =
      '<button class="btn" data-w="36" data-h="36" style="user-select:none">' +
      '<span class="btn" data-w="10">v1</span></button>' +
      '<a href="/" data-w="35.5" style="user-select:none">v1</a>' +
      '<div class="btn" data-h="35" style="user-select:auto">v1</div><button>v1</button>' +
      '<div inert><button>v1</button></div><button hidden></button><button disabled></button>' +
      '<a href="/" style="pointer-events:none"></a>'
    fixture(markup, 'v1', 430)
    const checks = { ...clean, ...measurePage() }
    expect(checks).toMatchObject({ tapTargets: 4, smallTapTargets: 2, selectableButtons: 2 })
    expect(issuesFor(matrix()[1], checks)).toEqual(['small-tap-target', 'selectable-button'])
    expect(issuesFor(matrix()[0], checks)).toEqual([])
    fixture(markup, 'v1', 431)
    expect(measurePage()).toMatchObject({ tapTargets: 0, smallTapTargets: 0, selectableButtons: 0 })
  })
})

describe('read-only interactions', () => {
  const login = new URL('https://app.example.test/#/auth/login')

  it('clicks the SMS tab and uses the keyboard to restore the account panel', async () => {
    const click = vi.fn()
    const press = vi.fn()
    const waitFor = vi.fn()
    const locator = vi.fn(() => ({ isVisible: async () => true, click, press, waitFor }))
    expect(parseOptions([...args, '--interactive']).interactive).toBe(true)
    expect(await exerciseAuth({ url: () => login.href, locator }, login)).toBe('login-tabs')
    expect(locator.mock.calls.flat()).toEqual([
      '.auth-seg button#auth-tab-sms[type="button"]',
      '#auth-panel-sms[aria-hidden="false"]',
      '#auth-panel-account[aria-hidden="false"]'
    ])
    expect(click).toHaveBeenCalledOnce()
    expect(press).toHaveBeenCalledWith('ArrowLeft', expect.any(Object))
    expect(waitFor).toHaveBeenCalledTimes(2)
  })

  it('checks both theme transitions without touching forms', async () => {
    const target = new URL('https://app.example.test/#/auth/register')
    const click = vi.fn()
    const waitFor = vi.fn()
    const locator = vi.fn(() => ({
      isVisible: async () => true,
      count: async () => 1,
      click,
      waitFor
    }))
    expect(await exerciseAuth({ url: () => target.href, locator }, target)).toBe('theme')
    expect(click).toHaveBeenCalledTimes(2)
    expect(locator.mock.calls.flat()).toEqual([
      '.auth-right-panel button.theme-btn[type="button"]',
      'html.dark',
      'html:not(.dark)',
      'html.dark'
    ])
  })

  it('does not interact with unrelated routes or redirects', async () => {
    const locator = vi.fn()
    const system = new URL('https://app.example.test/#/system/users')
    const page = { url: () => system.href, locator }
    expect(await exerciseAuth(page, system)).toBe('skipped')
    expect(await exerciseAuth(page, login)).toBe('skipped')
    expect(locator).not.toHaveBeenCalled()
  })

  it('skips auth pages with both local controls unavailable', async () => {
    const click = vi.fn()
    const locator = () => ({ isVisible: async () => false, click })
    expect(await exerciseAuth({ url: () => login.href, locator }, login)).toBe('skipped')
    expect(click).not.toHaveBeenCalled()
  })

  it.each(['/auth/login', '/auth/register'])(
    'stops before a second action if %s redirects after the first click',
    async (route) => {
      const target = new URL('https://app.example.test/#' + route)
      let current = target.href
      const click = vi.fn(() => {
        current = 'https://app.example.test/#/system/users'
      })
      const press = vi.fn()
      const locator = () => ({
        isVisible: async () => true,
        count: async () => 0,
        waitFor: vi.fn(),
        click,
        press
      })
      expect(await exerciseAuth({ url: () => current, locator }, target)).toBe('failed')
      expect(click).toHaveBeenCalledOnce()
      expect(press).not.toHaveBeenCalled()
    }
  )
})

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
      ['failedRequests', 1, 'http-error'],
      ['interaction', 'failed', 'interaction-failed'],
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

  it.each(['clean', 'events', 'interactive'])(
    'captures all cases and persists aggregate and per-page checks (%s)',
    async (scenario) => {
      const fail = scenario === 'events'
      const interactive = scenario === 'interactive'
      const out = output()
      vi.stubGlobal('fetch', vi.fn().mockResolvedValue({}))
      const options = parseOptions([
        '--route',
        fail ? route : '/auth/login',
        '--out',
        out,
        ...(scenario === 'clean' ? ['--dpr=2'] : []),
        ...(scenario === 'clean' ? [] : ['--interactive'])
      ])
      const click = vi.fn()
      const press = vi.fn()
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
          const brokenMobile = interactive && index === 4
          expect(config.viewport).toEqual(item.viewport)
          expect(config.deviceScaleFactor).toBe(scenario === 'clean' ? 2 : 1)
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
                for (const status of [399, 400, 499, 500, 599])
                  page.emit('response', {
                    status: () => status,
                    url: () => 'https://app.example.test/tok-a'
                  })
              }
            },
            waitForLoadState: vi.fn().mockResolvedValue(undefined),
            locator: () => ({
              filter: () => ({ first: () => ({ waitFor: async () => true }) }),
              isVisible: async () => true,
              click,
              press,
              waitFor: async () => {
                if (brokenMobile) throw new Error('tok-a')
              }
            }),
            screenshot: async ({ scale }: { scale: string }) => {
              expect(scale).toBe(scenario === 'clean' ? 'device' : 'css')
              return Buffer.from('v1')
            },
            evaluate: async () => ({
              extra: 'tok-a',
              nonBlank: true,
              innerWidth: item.viewport.width,
              tapTargets: item.viewport.width === 390 ? 5 : 0,
              scrollWidth: item.viewport.width + (brokenMobile ? 2 : 1),
              clientWidth: item.viewport.width,
              brokenImages: brokenMobile ? 1 : 0,
              rawCopyLeaks: brokenMobile ? 2 : 0,
              darkWhiteLeaks: brokenMobile ? 3 : 0,
              smallTapTargets: brokenMobile ? 4 : 0,
              selectableButtons: brokenMobile ? 5 : 0,
              vue: true,
              lang: item.lang,
              dark: item.theme === 'dark'
            })
          })
        })
      })
      const report = await verify(options)
      expect(close).toHaveBeenCalledOnce()
      expect(report.ok).toBe(scenario === 'clean')
      expect(click).toHaveBeenCalledTimes(interactive ? 8 : 0)
      expect(press).toHaveBeenCalledTimes(interactive ? 7 : 0)
      expect(JSON.stringify(report)).not.toContain('tok-a')
      expect(report.summary).toEqual({
        total: 8,
        passed: scenario === 'clean' ? 8 : 7,
        failed: scenario === 'clean' ? 0 : 1,
        pending: 0
      })
      expect(report.results[0]).toMatchObject({
        status: fail ? 'failed' : 'passed',
        screenshot: 'zh-light-1440x900.png',
        issues: fail ? ['console-error', 'page-error', 'http-error'] : [],
        metrics: {
          innerWidth: 1440,
          horizontalOverflow: false,
          consoleErrors: fail ? 1 : 0,
          pageErrors: fail ? 1 : 0,
          failedRequests: fail ? 2 : 0
        },
        checks: {
          ...(fail ? { interaction: 'skipped' } : {}),
          nonBlank: true,
          consoleErrors: fail ? 1 : 0,
          pageErrors: fail ? 1 : 0,
          httpErrors: fail ? [400, 499, 500, 599] : []
        }
      })
      expect(report.results[1].metrics).toMatchObject({
        innerWidth: 390,
        tapTargets: 5,
        smallTapTargets: 0,
        selectableButtons: 0
      })
      if (interactive) {
        expect(report.results[0].checks.interaction).toBe('login-tabs')
        expect(report.results[3]).toMatchObject({
          status: 'failed',
          screenshot: 'zh-dark-390x844.png',
          checks: { interaction: 'failed' },
          issues: [
            'horizontal-overflow',
            'broken-image',
            'dark-white-leak',
            'raw-copy-leak',
            'small-tap-target',
            'selectable-button',
            'interaction-failed'
          ],
          metrics: {
            horizontalOverflow: true,
            brokenImages: 1,
            rawCopyLeaks: 2,
            darkWhiteLeaks: 3,
            smallTapTargets: 4,
            selectableButtons: 5
          }
        })
      }
      expect(readdirSync(out).sort()).toEqual(
        ['report.json', ...cases.map(({ file }: { file: string }) => file)].sort()
      )
      expect(JSON.parse(readFileSync(join(out, 'report.json'), 'utf8'))).toEqual(report)
    }
  )
})
