#!/usr/bin/env node
import { createHash } from 'node:crypto'
import fs, { mkdirSync, mkdtempSync, rmSync, unlinkSync, writeFileSync } from 'node:fs'
import { isAbsolute, join } from 'node:path'
import { pathToFileURL } from 'node:url'
import { parseArgs } from 'node:util'
import { outputDirectory, outputFile, OutputPathError } from './output-path.mjs'

const help = [
  'pnpm run verify:visual --route /system/purchase-order [options]',
  '  --route     Hash router path (required). GIS lab also accepts /gis/lab?code=poi',
  '  --dpr       Pixel ratio: 1 (default) or 2 (2880x1800 desktop PNG)',
  '  --base-url  Dev server, default http://127.0.0.1:3006',
  '  --out       Dedicated directory for PNGs and report.json, default test-results/visual',
  '  --login     Open a fresh window for manual sign-in (up to 120s)',
  '  --interactive  Exercise reversible controls on supported auth pages only',
  '  --dry-run   Print the 8 planned cases without network, browser or files',
  '  --help, -h  Show this help',
  'Checks zh/en × light/dark × 1440x900/390x844. Use neutral test data only.',
  'If Playwright cannot launch Chromium, tries CHROME_PATH and system Chrome.'
].join('\n')

export function parseOptions(argv) {
  const { values } = parseArgs({
    args: argv[0] === '--' ? argv.slice(1) : argv,
    options: {
      route: { type: 'string' },
      dpr: { type: 'string', default: '1' },
      'base-url': { type: 'string', default: 'http://127.0.0.1:3006' },
      out: { type: 'string', default: 'test-results/visual' },
      login: { type: 'boolean' },
      interactive: { type: 'boolean' },
      'dry-run': { type: 'boolean' },
      help: { type: 'boolean', short: 'h' }
    }
  })
  if (values.help) return { help: true }
  if (!['1', '2'].includes(values.dpr)) throw new Error('Expected --dpr 1 or 2.')
  const route = values.route
  const path = route?.split('?')[0]
  if (
    !path?.startsWith('/') ||
    path.includes('//') ||
    /[\\#\s\p{Cc}]/u.test(route) ||
    path.split('/').some((segment) => segment === '.' || segment === '..') ||
    (route !== path && !/^\/gis\/lab\?code=[A-Za-z0-9_-]+$/.test(route))
  ) {
    throw new Error('Expected a route path without query or hash, or /gis/lab?code=poi.')
  }
  const raw = values['base-url']
  const base = URL.parse(raw)
  if (
    !/^https?:\/\//i.test(raw) ||
    !base ||
    !['http:', 'https:'].includes(base.protocol) ||
    base.username ||
    base.password ||
    /[?#]/.test(raw)
  ) {
    throw new Error(
      'Expected --base-url http(s)://host[:port][/path/] without credentials, query or hash.'
    )
  }
  if (!base.pathname.endsWith('/')) base.pathname += '/'
  base.hash = route
  return {
    route,
    dpr: Number(values.dpr),
    url: base.href,
    out: checkOutput(values.out),
    dryRun: !!values['dry-run'],
    interactive: !!values.interactive,
    login: !!values.login
  }
}

export function matrix() {
  return ['zh', 'en'].flatMap((lang) =>
    ['light', 'dark'].flatMap((theme) =>
      [
        { width: 1440, height: 900 },
        { width: 390, height: 844 }
      ].map((viewport) => ({
        lang,
        theme,
        viewport,
        file: [lang, theme, viewport.width + 'x' + viewport.height].join('-') + '.png'
      }))
    )
  )
}

// All filenames are fixed by the matrix, independent of the URL. Check even
// dangling links, including on preview and again after the browser has closed.
function checkOutput(value) {
  const root = outputDirectory(value)
  for (const { file } of matrix()) outputFile(join(root, file))
  outputFile(join(root, 'report.json'))
  return root
}

function publish(out, files) {
  const root = checkOutput(out)
  mkdirSync(root, { recursive: true, mode: 0o700 })
  outputDirectory(root)
  const stage = mkdtempSync(join(root, '.visual-'))
  const undo = []
  let cleanup = true
  try {
    for (const [name, content] of files) {
      writeFileSync(join(stage, name), content, { flag: 'wx', mode: 0o600 })
    }
    // Publish only complete files, with the report last. Restore a previous
    // run on an I/O failure and leave unrelated files alone.
    for (const name of files.keys()) {
      outputDirectory(stage)
      const target = join(root, name)
      const backup = join(stage, name + '.previous')
      if (outputFile(target)) {
        fs.renameSync(target, backup)
        undo.push(() => fs.renameSync(backup, target))
      }
      fs.renameSync(join(stage, name), target)
      undo.push(() => unlinkSync(target))
    }
  } catch (error) {
    for (const restore of undo.reverse()) {
      try {
        outputDirectory(stage)
        restore()
      } catch {
        // Preserve any backup that could not be restored.
        cleanup = false
      }
    }
    throw error
  } finally {
    if (cleanup) rmSync(outputDirectory(stage), { recursive: true })
  }
}

function summarize({ route, dryRun, dpr }, results, error = null) {
  const passed = results.filter((r) => r.status === 'passed').length
  const failed = results.filter((r) => r.status === 'failed').length
  const total = matrix().length
  return {
    schemaVersion: 1,
    // Even path segments can carry identifiers. Never echo the URL or page text.
    routeId: createHash('sha256').update(route).digest('hex').slice(0, 12),
    ...(dpr === 2 ? { dpr } : {}),
    dryRun,
    ok: !error && (dryRun ? null : passed === total && failed === 0),
    summary: { total, passed, failed, pending: total - passed - failed },
    results,
    error
  }
}

function isExecutable(file) {
  try {
    fs.accessSync(file, fs.constants.X_OK)
    return fs.statSync(file).isFile()
  } catch {
    return false
  }
}

export function chromeCandidates(chromePath = process.env.CHROME_PATH, available = isExecutable) {
  const paths = new Set([
    chromePath,
    '/Applications/Google Chrome.app/Contents/MacOS/Google Chrome',
    '/usr/bin/google-chrome',
    '/usr/bin/google-chrome-stable',
    '/usr/bin/chromium',
    '/usr/bin/chromium-browser'
  ])
  return [...paths].filter((path) => path && isAbsolute(path) && available(path))
}

async function launch(login) {
  const { chromium } = await import('@playwright/test')
  const options = { headless: !login, timeout: 8000 }
  try {
    return await chromium.launch(options)
  } catch {
    for (const executablePath of chromeCandidates()) {
      try {
        return await chromium.launch({ ...options, executablePath })
      } catch {
        // An installed browser may not start. Keep trying without logging paths or launch output.
      }
    }
    throw new Error('Chromium missing')
  }
}

// Read the running app's storage version. The package release has a different version.
// Only the two presentation preferences are seeded. No account state is exported.
async function prepare(browser, options) {
  // The signed-in tab is reused for all eight captures, including its pixel ratio.
  const page = await browser.newPage(options.login ? { deviceScaleFactor: options.dpr } : undefined)
  await page.goto(options.url, { waitUntil: 'domcontentloaded', timeout: 15000 })
  if (options.login) {
    console.error('Sign in to the test account in the browser window within 120s.')
    await page.locator('.art-page-view').first().waitFor({ timeout: 120000 })
  } else {
    await page
      .waitForFunction(
        () => localStorage.getItem('sys-version') || document.querySelector('#app[data-v-app]'),
        null,
        { timeout: 3000 }
      )
      .catch(() => {})
  }
  // StorageConfig skips the version write on 1.0.0.
  const version = await page.evaluate(() => localStorage.getItem('sys-version') || '1.0.0')
  if (!options.login) await page.close()
  return { version, tab: options.login ? page : null }
}

function setPreferences({ version, lang, theme, origin }) {
  if (location.origin !== origin || window.top !== window) return
  const update = (name, patch) => {
    const key = 'sys-v' + version + '-' + name
    localStorage.setItem(
      key,
      JSON.stringify({ ...JSON.parse(localStorage.getItem(key) || '{}'), ...patch })
    )
  }
  localStorage.setItem('sys-theme', theme)
  update('user', { language: lang })
  update('setting', { systemThemeMode: theme, systemThemeType: theme })
}

// Executed in the page. Return measurements only, never DOM text, response URLs or logs.
export function measurePage() {
  const html = document.documentElement
  const app = document.querySelector('#app')
  const content = app?.querySelector('.layout-content')
  const root = content ? content.querySelector('.art-page-view') : app
  const visible = (el, rect = el.getBoundingClientRect()) =>
    rect.width > 0 &&
    rect.height > 0 &&
    el.checkVisibility({ opacityProperty: true, visibilityProperty: true })
  const nonBlank =
    !!root &&
    visible(root) &&
    (!!root.innerText.trim() ||
      [...root.querySelectorAll('img,svg,canvas,video,input,iframe')].some((el) => visible(el)))
  const innerWidth = globalThis.innerWidth ?? html.clientWidth
  const innerHeight = globalThis.innerHeight ?? html.clientHeight
  const dark = html.classList.contains('dark')
  const mobile = innerWidth <= 430
  const controls = 'button, a, .btn'
  const selector = dark ? '*' : mobile ? 'img, ' + controls : 'img'
  const interactiveRoles = new Set([
    'button',
    'link',
    'tab',
    'checkbox',
    'radio',
    'switch',
    'option',
    'menuitem',
    'menuitemcheckbox',
    'menuitemradio',
    'treeitem',
    'combobox',
    'slider',
    'spinbutton',
    'textbox',
    'searchbox'
  ])
  const isControl = (el) => {
    if (!el.matches('a')) return el.matches('button, .btn')
    return (
      el.matches('[href], [tabindex], [onclick]') ||
      typeof el.onclick === 'function' ||
      interactiveRoles.has(el.getAttribute('role')?.trim().toLowerCase())
    )
  }
  // A placeholder anchor must neither count as a control nor mask a real control inside it.
  const isControlRoot = (el) => {
    if (!isControl(el)) return false
    for (let parent = el.parentElement; parent; parent = parent.parentElement) {
      if (isControl(parent)) return false
    }
    return true
  }
  // Opacity is composited on ancestors, not inherited by the child's computed style.
  const opaqueAncestors = (el) => {
    for (let parent = el.parentElement; parent; parent = parent.parentElement) {
      if (getComputedStyle(parent).opacity !== '1') return false
    }
    return true
  }
  let brokenImages = 0
  let darkWhiteLeaks = 0
  let tapTargets = 0
  let smallTapTargets = 0
  let selectableButtons = 0
  // Include the body and document background in dark mode.
  const elements = document.body ? document.querySelectorAll(selector) : []
  for (const el of elements) {
    const rect = el.getBoundingClientRect()
    const large = dark && rect.width > 120 && rect.height > 48
    const image = el.tagName === 'IMG' && el.complete && el.naturalWidth === 0
    const control =
      mobile &&
      rect.bottom > 0 &&
      rect.top < innerHeight &&
      rect.right > 0 &&
      rect.left < innerWidth &&
      isControlRoot(el) &&
      !el.matches(':disabled') &&
      !el.closest('[inert]')
    if (!(large || image || control) || !visible(el, rect)) continue
    if (image) brokenImages++
    if (!large && !control) continue
    const style = getComputedStyle(el)
    if (large && style.backgroundImage === 'none' && style.opacity === '1') {
      // Chromium serializes opaque sRGB as rgb() and translucent colors as rgba().
      const rgb = /^rgb\((\d+),\s*(\d+),\s*(\d+)\)$/.exec(style.backgroundColor)
      if (rgb && rgb.slice(1).every((channel) => Number(channel) > 240) && opaqueAncestors(el)) {
        darkWhiteLeaks++
      }
    }
    if (control && style.pointerEvents !== 'none') {
      tapTargets++
      if (rect.width < 36 || rect.height < 36) smallTapTargets++
      if (style.userSelect !== 'none') selectableButtons++
    }
  }
  const rawCopyLeaks =
    document.body?.innerText.match(/\b(?:undefined|NaN)\b|\[object Object\]|\{\{[^{}]+\}\}/g)
      ?.length ?? 0
  return {
    nonBlank,
    innerWidth,
    horizontalOverflow: html.scrollWidth > innerWidth + 1,
    brokenImages,
    darkWhiteLeaks,
    rawCopyLeaks,
    tapTargets,
    smallTapTargets,
    selectableButtons,
    scrollWidth: html.scrollWidth,
    clientWidth: html.clientWidth,
    exception: !!app?.querySelector('.exception-layout'),
    lang:
      ['zh', 'en'].find((lang) => html.lang === lang || html.lang.startsWith(lang + '-')) ?? null,
    dark,
    vue: !!app?.hasAttribute('data-v-app')
  }
}

export function issuesFor(item, checks) {
  const issues = []
  if (checks.consoleErrors) issues.push('console-error')
  if (checks.pageErrors) issues.push('page-error')
  if (checks.httpErrors?.length || checks.failedRequests) issues.push('http-error')
  if (!checks.nonBlank) issues.push('blank-root')
  // Legacy callers only supplied the two document widths.
  const overflow =
    checks.innerWidth == null
      ? checks.scrollWidth > checks.clientWidth
      : checks.scrollWidth > checks.innerWidth + 1
  if (checks.horizontalOverflow ?? overflow) issues.push('horizontal-overflow')
  if (checks.brokenImages) issues.push('broken-image')
  if (checks.darkWhiteLeaks && item.theme === 'dark') issues.push('dark-white-leak')
  if (checks.rawCopyLeaks) issues.push('raw-copy-leak')
  if (item.viewport.width <= 430) {
    if (checks.smallTapTargets) issues.push('small-tap-target')
    if (checks.selectableButtons) issues.push('selectable-button')
  }
  if (!checks.sameRoute || checks.exception) issues.push('route-mismatch')
  if (!checks.vue) issues.push('app-not-mounted')
  if (checks.vue && checks.lang !== item.lang) issues.push('language-mismatch')
  if (checks.vue && checks.dark !== (item.theme === 'dark')) issues.push('theme-mismatch')
  if (checks.interaction === 'failed') issues.push('interaction-failed')
  return issues
}

export function matchesTarget(page, target) {
  const actual = new URL(page.url())
  // A requested lab scene must survive navigation. Plain paths still allow router-added queries.
  const hash = target.hash.includes('?') ? actual.hash : actual.hash.split('?')[0]
  return (
    actual.origin === target.origin && actual.pathname === target.pathname && hash === target.hash
  )
}

// Use only local UI controls. Never guess a submit button, follow links or send an SMS.
export async function exerciseAuth(page, target) {
  if (!matchesTarget(page, target)) return 'skipped'
  const timeout = 2500
  if (target.hash === '#/auth/login') {
    const sms = page.locator('.auth-seg button#auth-tab-sms[type="button"]')
    if (await sms.isVisible()) {
      if (!matchesTarget(page, target)) return 'skipped'
      await sms.click({ timeout })
      await page.locator('#auth-panel-sms[aria-hidden="false"]').waitFor({ timeout })
      if (!matchesTarget(page, target)) return 'failed'
      await sms.press('ArrowLeft', { timeout })
      await page.locator('#auth-panel-account[aria-hidden="false"]').waitFor({ timeout })
      return 'login-tabs'
    }
  }
  if (!['#/auth/login', '#/auth/register', '#/auth/forget-password'].includes(target.hash)) {
    return 'skipped'
  }
  const toggle = page.locator('.auth-right-panel button.theme-btn[type="button"]')
  if (!(await toggle.isVisible())) return 'skipped'
  const dark = (await page.locator('html.dark').count()) > 0
  for (const expected of [!dark, dark]) {
    if (!matchesTarget(page, target)) return 'failed'
    await toggle.click({ timeout })
    await page.locator(expected ? 'html.dark' : 'html:not(.dark)').waitFor({ timeout })
  }
  return 'theme'
}

// Only forward numeric fields and booleans, never text or arbitrary page properties.
function metricsFor(checks, measurement) {
  const metrics = {
    consoleErrors: checks.consoleErrors,
    pageErrors: checks.pageErrors,
    failedRequests: checks.httpErrors.filter((status) => status >= 500).length
  }
  if (!measurement) return metrics
  const innerWidth = Number(measurement.innerWidth ?? checks.clientWidth)
  return {
    ...metrics,
    innerWidth,
    scrollWidth: checks.scrollWidth,
    clientWidth: checks.clientWidth,
    horizontalOverflow: checks.scrollWidth > innerWidth + 1,
    brokenImages: Number(measurement.brokenImages ?? 0),
    darkWhiteLeaks: Number(measurement.darkWhiteLeaks ?? 0),
    rawCopyLeaks: Number(measurement.rawCopyLeaks ?? 0),
    tapTargets: Number(measurement.tapTargets ?? 0),
    smallTapTargets: Number(measurement.smallTapTargets ?? 0),
    selectableButtons: Number(measurement.selectableButtons ?? 0)
  }
}

async function capture(browser, options, session, item, files) {
  const { viewport, lang, theme, file } = item
  const page =
    session.tab ??
    (await browser.newPage({
      viewport,
      locale: lang === 'en' ? 'en-US' : 'zh-CN',
      colorScheme: theme,
      deviceScaleFactor: options.dpr
    }))
  const checks = { consoleErrors: 0, pageErrors: 0, httpErrors: [] }
  const onConsole = (message) => {
    if (message.type() === 'error') checks.consoleErrors++
  }
  const onError = () => checks.pageErrors++
  const onResponse = (response) => {
    const status = response.status()
    if (status >= 400) checks.httpErrors.push(status)
  }
  let stage = 'preferences'
  try {
    const target = new URL(options.url)
    const prefs = { version: session.version, lang, theme, origin: target.origin }
    if (session.tab) {
      // A real sign-in stays in the original tab. Force a full boot even for a hash-only change.
      await page.evaluate(setPreferences, prefs)
      await page.goto('about:blank', { timeout: 3000 })
      await page.setViewportSize(viewport)
      await page.emulateMedia({ colorScheme: theme, reducedMotion: 'reduce' })
    } else {
      await page.emulateMedia({ reducedMotion: 'reduce' })
      await page.addInitScript(setPreferences, prefs)
    }
    page.on('console', onConsole)
    page.on('pageerror', onError)
    page.on('response', onResponse)
    stage = 'navigation'
    await page.goto(options.url, { waitUntil: 'domcontentloaded', timeout: 15000 })
    // Long polling must not hold the runner open.
    await page.waitForLoadState('networkidle', { timeout: 4000 }).catch(() => {})
    const busy = page
      .locator('#app .art-table-skeleton, #app .el-loading-mask, #app .el-skeleton')
      .filter({ visible: true })
    const loading = await busy
      .first()
      .waitFor({ state: 'hidden', timeout: 4000 })
      .then(
        () => false,
        () => true
      )
    stage = 'screenshot'
    const png = await page.screenshot({
      type: 'png',
      animations: 'disabled',
      caret: 'hide',
      scale: options.dpr === 2 ? 'device' : 'css',
      timeout: 6000
    })
    const measurement = await page.evaluate(measurePage)
    checks.nonBlank = measurement.nonBlank === true
    checks.scrollWidth = Number(measurement.scrollWidth)
    checks.clientWidth = Number(measurement.clientWidth)
    checks.exception = measurement.exception === true
    checks.lang = ['zh', 'en'].includes(measurement.lang) ? measurement.lang : null
    checks.dark = measurement.dark === true
    checks.vue = measurement.vue === true
    checks.sameRoute = matchesTarget(page, target)
    // Retain the baseline screenshot and measurements even if the interaction times out.
    if (options.interactive) {
      checks.interaction =
        loading || !checks.vue || checks.exception
          ? 'skipped'
          : await exerciseAuth(page, target).catch(() => 'failed')
      checks.sameRoute = checks.sameRoute && matchesTarget(page, target)
    }
    const metrics = metricsFor(checks, measurement)
    const issues = issuesFor(item, { ...checks, ...metrics })
    if (loading) issues.push('still-loading')
    files.set(file, png)
    return {
      ...item,
      status: issues.length ? 'failed' : 'passed',
      checks,
      metrics,
      issues,
      screenshot: file
    }
  } catch {
    return {
      ...item,
      status: 'failed',
      checks,
      metrics: metricsFor(checks),
      issues: [stage],
      screenshot: null
    }
  } finally {
    page.off('console', onConsole)
    page.off('pageerror', onError)
    page.off('response', onResponse)
    if (!session.tab) await page.close()
  }
}

export async function verify(options) {
  const results = matrix().map((item) => ({ ...item, status: 'planned' }))
  const out = checkOutput(options.out)
  if (options.dryRun) return summarize(options, results)
  const files = new Map()
  let browser
  let error = null
  let failure = 'Dev server unavailable. Run pnpm dev and check --base-url.'
  try {
    const response = await fetch(options.url, {
      signal: AbortSignal.timeout(3000),
      redirect: 'manual'
    })
    await response.body?.cancel()
    failure =
      'Chromium missing or unable to start. Set CHROME_PATH or run pnpm exec playwright install chromium and check browser permissions.'
    browser = await launch(options.login)
    failure = options.login
      ? 'Sign-in failed or timed out. Check the account and menu permissions.'
      : 'Could not open the app. Check --base-url and the dev server.'
    const session = await prepare(browser, options)
    failure = 'Browser closed before all cases finished.'
    for (const [index, item] of results.entries()) {
      results[index] = await capture(browser, options, session, item, files)
    }
  } catch {
    error = failure
  } finally {
    try {
      await browser?.close()
    } catch {
      error ??= 'Could not close the browser cleanly.'
    }
  }
  const report = summarize(options, results, error)
  files.set('report.json', JSON.stringify(report, null, 2) + '\n')
  publish(out, files)
  return report
}

async function main() {
  let options
  try {
    options = parseOptions(process.argv.slice(2))
  } catch (error) {
    console.error(error.code ? 'Invalid arguments or output path. See --help.' : error.message)
    process.exitCode = 1
    return
  }
  if (options.help) return console.log(help)
  const report = await verify(options)
  console.log(JSON.stringify(report, null, 2))
  if (report.ok === false) {
    process.exitCode = 1
    console.error(
      report.error ??
        'Visual checks failed. See report.json. For protected routes, use --login and confirm menu access.'
    )
  }
}

if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) {
  main().catch((error) => {
    console.error(
      error instanceof OutputPathError
        ? error.message
        : 'Visual verification failed. Check the output directory and browser.'
    )
    process.exitCode = 1
  })
}
