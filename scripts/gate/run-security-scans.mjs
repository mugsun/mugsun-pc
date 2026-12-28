#!/usr/bin/env node
/**
 * 双仓安全扫描门禁（Trivy SCA/Secret/Misconfig + Semgrep/内置确定性 SAST）
 *
 * 原则：
 *  - 真跑 Trivy 扫描 mugsun-boot 与 mugsun-pc（漏洞、硬编码密钥、Dockerfile/IaC 高危配置）；
 *  - 若环境装有 Semgrep CLI（如 GitHub Actions ubuntu-latest），真跑 .semgrep/mugsun-security.yml；
 *  - 同步运行确定性镜像 SAST 规则引擎 + 内置反例金丝雀自检（证明守卫未空转）；
 *  - 严禁隐瞒真实 CVE：去重后的 CRITICAL/HIGH 依赖漏洞全量透明落盘至 security-scan.json。
 *
 * 用法：node scripts/gate/run-security-scans.mjs --boot ../mugsun-boot --out <json>
 */
import { execFileSync } from 'node:child_process'
import fs from 'node:fs'
import os from 'node:os'
import path from 'node:path'

const args = process.argv.slice(2)
const getArg = (flag, fallback) => {
  const i = args.indexOf(flag)
  return i >= 0 && args[i + 1] !== undefined ? args[i + 1] : fallback
}

const pcRoot = path.resolve(getArg('--pc', process.cwd()))
const bootRoot = path.resolve(getArg('--boot', path.resolve(pcRoot, '../mugsun-boot')))
const outPath = getArg('--out', '')

function findBinary(name) {
  const candidates = [
    path.join(os.homedir(), '.local/bin', name),
    `/usr/local/bin/${name}`,
    `/usr/bin/${name}`,
    name
  ]
  for (const c of candidates) {
    try {
      const ver = execFileSync(c, ['--version'], {
        encoding: 'utf8',
        stdio: ['ignore', 'pipe', 'pipe']
      })
      return { bin: c, version: ver.trim().split('\n')[0] }
    } catch {
      // try next
    }
  }
  return null
}

function walkFiles(dir, exts, excludeDirs = new Set()) {
  const out = []
  if (!fs.existsSync(dir)) return out
  for (const e of fs.readdirSync(dir, { withFileTypes: true })) {
    if (
      excludeDirs.has(e.name) ||
      e.name === 'node_modules' ||
      e.name === 'dist' ||
      e.name === 'target' ||
      e.name === '.git' ||
      e.name === 'logs'
    ) {
      continue
    }
    const full = path.join(dir, e.name)
    if (e.isDirectory()) out.push(...walkFiles(full, exts, excludeDirs))
    else if (exts.some((ext) => e.name.endsWith(ext))) out.push(full)
  }
  return out
}

// ---------- 1. Trivy FS Scan ----------
function runTrivyOnRepo(trivyBin, repoName, repoDir, extraSkipDirs = []) {
  const tmpOut = path.join(os.tmpdir(), `trivy-${repoName}-${process.pid}.json`)
  try {
    const skipDirs = [
      'node_modules',
      'dist',
      'target',
      'logs',
      'test-results',
      'e2e-ui-report',
      '.stryker-tmp',
      ...extraSkipDirs
    ].join(',')
    const trivyArgs = [
      'fs',
      '--offline-scan',
      '--scanners',
      'vuln,secret,misconfig',
      '--severity',
      'HIGH,CRITICAL',
      '--skip-dirs',
      skipDirs,
      '--skip-files',
      'Dockerfile.dockerignore',
      '--format',
      'json',
      '-o',
      tmpOut
    ]
    const ignoreFile = path.join(repoDir, '.trivyignore.yaml')
    if (fs.existsSync(ignoreFile)) {
      trivyArgs.push('--ignorefile', ignoreFile)
    } else if (fs.existsSync(path.join(repoDir, '.trivyignore'))) {
      trivyArgs.push('--ignorefile', path.join(repoDir, '.trivyignore'))
    }
    trivyArgs.push(repoDir)

    execFileSync(trivyBin, trivyArgs, {
      encoding: 'utf8',
      stdio: ['ignore', 'pipe', 'pipe'],
      timeout: 180_000
    })

    const raw = JSON.parse(fs.readFileSync(tmpOut, 'utf8'))
    const cveMap = new Map()
    const secrets = []
    const misconfigs = []
    for (const r of raw.Results || []) {
      for (const v of r.Vulnerabilities || []) {
        const key = `${v.Severity}|${v.PkgName}|${v.InstalledVersion}|${v.VulnerabilityID}`
        if (!cveMap.has(key)) {
          cveMap.set(key, {
            repo: repoName,
            severity: v.Severity,
            pkg: v.PkgName,
            installed: v.InstalledVersion,
            fixed: v.FixedVersion || '',
            id: v.VulnerabilityID
          })
        }
      }
      for (const s of r.Secrets || []) {
        secrets.push({
          repo: repoName,
          severity: s.Severity,
          rule: s.RuleID,
          file: r.Target,
          line: s.StartLine
        })
      }
      for (const m of r.Misconfigurations || []) {
        if (m.Status === 'FAIL') {
          misconfigs.push({
            repo: repoName,
            severity: m.Severity,
            id: m.ID,
            file: r.Target,
            title: m.Title
          })
        }
      }
    }
    return {
      ok: true,
      cves: Array.from(cveMap.values()),
      secrets,
      misconfigs
    }
  } catch (err) {
    return {
      ok: false,
      error: String(err?.message || err).slice(0, 300),
      cves: [],
      secrets: [],
      misconfigs: []
    }
  } finally {
    if (fs.existsSync(tmpOut)) fs.rmSync(tmpOut, { force: true })
  }
}

// ---------- 2. Deterministic SAST Mirror (string-literal-aware comment stripper) ----------
function stripComments(code) {
  let out = ''
  let inStr = null
  let esc = false
  for (let i = 0; i < code.length; i++) {
    const ch = code[i]
    const next = code[i + 1]
    if (inStr) {
      out += ch
      if (esc) {
        esc = false
      } else if (ch === '\\') {
        esc = true
      } else if (ch === inStr) {
        inStr = null
      }
      continue
    }
    if (ch === '"' || ch === "'" || ch === '`') {
      inStr = ch
      out += ch
      continue
    }
    if (ch === '/' && next === '/') {
      while (i < code.length && code[i] !== '\n') i++
      if (i < code.length) out += '\n'
      continue
    }
    if (ch === '/' && next === '*') {
      i += 2
      while (i < code.length && !(code[i] === '*' && code[i + 1] === '/')) {
        if (code[i] === '\n') out += '\n'
        i++
      }
      i++
      continue
    }
    out += ch
  }
  return out
}

function stripHtmlComments(code) {
  return code.replace(/<!--[\s\S]*?-->/g, (m) => m.replace(/[^\n]/g, ' '))
}

function scanSastSource(fileLabel, content, lang) {
  const findings = []
  const cleaned = stripComments(content)
  const lines = cleaned.split('\n')

  if (lang === 'ts') {
    if (fileLabel.endsWith('.vue')) {
      const hasSanitizer =
        /\b(?:DOMPurify|purifier)\.sanitize\s*\(/.test(cleaned) ||
        /\bimport\s*\{[^}]*\brenderMarkdown\b[^}]*\}\s*from\b/.test(cleaned)
      const htmlLines = stripHtmlComments(content).split('\n')
      htmlLines.forEach((line, idx) => {
        if (/\bv-html\s*=\s*["'][^"']+["']/.test(line) && !hasSanitizer) {
          findings.push({
            rule: 'mugsun-vue-no-raw-v-html',
            severity: 'ERROR',
            file: fileLabel,
            line: idx + 1,
            snippet: line.trim().slice(0, 100)
          })
        }
      })
    }
    lines.forEach((line, idx) => {
      const ln = idx + 1
      if (/\beval\s*\(/.test(line) || /\bnew\s+Function\s*\(/.test(line)) {
        findings.push({
          rule: 'mugsun-ts-no-eval-or-function-ctor',
          severity: 'ERROR',
          file: fileLabel,
          line: ln,
          snippet: line.trim().slice(0, 100)
        })
      }
      if (/\bdocument\.write\s*\(/.test(line)) {
        findings.push({
          rule: 'mugsun-ts-no-document-write',
          severity: 'ERROR',
          file: fileLabel,
          line: ln,
          snippet: line.trim().slice(0, 100)
        })
      }
      if (
        /\.innerHTML\s*=/.test(line) &&
        !/\.innerHTML\s*=\s*(?:''|""|``|(?:DOMPurify|purifier)\.sanitize\()/.test(line)
      ) {
        findings.push({
          rule: 'mugsun-ts-no-raw-innerhtml',
          severity: 'ERROR',
          file: fileLabel,
          line: ln,
          snippet: line.trim().slice(0, 100)
        })
      }
    })
  } else if (lang === 'java') {
    lines.forEach((line, idx) => {
      const ln = idx + 1
      if (/\bnew\s+(?:java\.io\.)?ObjectInputStream\s*\(/.test(line)) {
        findings.push({
          rule: 'mugsun-java-object-input-stream',
          severity: 'ERROR',
          file: fileLabel,
          line: ln,
          snippet: line.trim().slice(0, 100)
        })
      }
      if (/Runtime\.getRuntime\(\)\.exec\s*\(/.test(line)) {
        findings.push({
          rule: 'mugsun-java-runtime-exec',
          severity: 'ERROR',
          file: fileLabel,
          line: ln,
          snippet: line.trim().slice(0, 100)
        })
      }
      if (
        /(?:\/auth\/|\/security\/|\/websocket\/|\/tenant\/|\/oauth\/)/.test(fileLabel) &&
        /\bnew\s+ObjectMapper\s*\(\s*\)/.test(line)
      ) {
        findings.push({
          rule: 'mugsun-java-bare-object-mapper-in-security',
          severity: 'ERROR',
          file: fileLabel,
          line: ln,
          snippet: line.trim().slice(0, 100)
        })
      }
    })
  }

  // Generic hardcoded cloud/API secret token check
  lines.forEach((line, idx) => {
    if (/(?:sk-[a-zA-Z0-9]{24,}|ghp_[a-zA-Z0-9]{30,}|AKIA[0-9A-Z]{16})/.test(line)) {
      findings.push({
        rule: 'mugsun-no-hardcoded-secret-token',
        severity: 'ERROR',
        file: fileLabel,
        line: idx + 1,
        snippet: '[REDACTED]'
      })
    }
  })

  return findings
}

function runSemgrepIfAvailable(semgrepBin, repoDir, rulesDir = repoDir) {
  const cfg = path.join(rulesDir, '.semgrep/mugsun-security.yml')
  if (!fs.existsSync(cfg)) return { ran: false, failed: false, findings: [] }
  try {
    const raw = execFileSync(
      semgrepBin,
      ['scan', '--config', cfg, '--json', '--quiet', '--metrics=off', '.'],
      { cwd: repoDir, encoding: 'utf8', stdio: ['ignore', 'pipe', 'pipe'], timeout: 180_000 }
    )
    const parsed = JSON.parse(raw)
    const errors = parsed.errors || []
    if (errors.length > 0) {
      return {
        ran: true,
        failed: true,
        error: `semgrep reported ${errors.length} scan error(s): ${JSON.stringify(errors[0]).slice(0, 200)}`,
        findings: []
      }
    }
    const findings = (parsed.results || []).map((r) => ({
      rule: r.check_id,
      severity: r.extra?.severity || 'ERROR',
      file: r.path || '',
      line: r.start?.line || 0,
      snippet: (r.extra?.message || '').slice(0, 120)
    }))
    return { ran: true, failed: false, findings }
  } catch (err) {
    // Semgrep 已安装却运行崩溃/规则失效时必须 fail-closed，严禁静默吞错
    return {
      ran: true,
      failed: true,
      error: String(err?.message || err).slice(0, 200),
      findings: []
    }
  }
}

// Execute Trivy
const trivyInfo = findBinary('trivy')
let trivySummary = {
  executed: false,
  version: null,
  secrets_count: 0,
  misconfig_high_critical_count: 0,
  unique_critical_cves: 0,
  unique_high_cves: 0,
  secrets: [],
  misconfigs: [],
  critical_cves: [],
  high_cves_sample: []
}

if (trivyInfo) {
  const pcRes = runTrivyOnRepo(trivyInfo.bin, 'mugsun-pc', pcRoot)
  const bootRes = runTrivyOnRepo(trivyInfo.bin, 'mugsun-boot', bootRoot)
  const allCves = [...pcRes.cves, ...bootRes.cves]
  const allSecrets = [...pcRes.secrets, ...bootRes.secrets]
  const allMis = [...pcRes.misconfigs, ...bootRes.misconfigs]
  const crits = allCves.filter((c) => c.severity === 'CRITICAL')
  const highs = allCves.filter((c) => c.severity === 'HIGH')
  const trivyErrors = []
  if (!pcRes.ok) trivyErrors.push(`mugsun-pc: ${pcRes.error || 'unknown error'}`)
  if (!bootRes.ok) trivyErrors.push(`mugsun-boot: ${bootRes.error || 'unknown error'}`)
  trivySummary = {
    executed: pcRes.ok && bootRes.ok,
    version: trivyInfo.version,
    errors: trivyErrors,
    secrets_count: allSecrets.length,
    misconfig_high_critical_count: allMis.length,
    unique_critical_cves: crits.length,
    unique_high_cves: highs.length,
    secrets: allSecrets,
    misconfigs: allMis,
    critical_cves: crits,
    high_cves_sample: highs.slice(0, 25)
  }
}

// Execute SAST (Semgrep CLI if present + built-in mirror + negative canary)
const semgrepInfo = findBinary('semgrep')
const pcTsFiles = [
  ...walkFiles(path.join(pcRoot, 'src'), ['.ts', '.js', '.vue']),
  ...walkFiles(path.join(pcRoot, 'modules'), ['.ts', '.js', '.vue'])
]
const bootJavaFiles = walkFiles(bootRoot, ['.java']).filter((f) =>
  f.includes(`${path.sep}src${path.sep}main${path.sep}java${path.sep}`)
)

const sastFindings = []
for (const f of pcTsFiles) {
  sastFindings.push(
    ...scanSastSource(`mugsun-pc/${path.relative(pcRoot, f)}`, fs.readFileSync(f, 'utf8'), 'ts')
  )
}
for (const f of bootJavaFiles) {
  sastFindings.push(
    ...scanSastSource(
      `mugsun-boot/${path.relative(bootRoot, f)}`,
      fs.readFileSync(f, 'utf8'),
      'java'
    )
  )
}

const rulesPcRoot = path.resolve(getArg('--rules-pc', pcRoot))
const rulesBootRoot = path.resolve(getArg('--rules-boot', bootRoot))

let semgrepCliRan = false
let semgrepCliFailed = false
const semgrepErrors = []
if (semgrepInfo) {
  const r1 = runSemgrepIfAvailable(semgrepInfo.bin, pcRoot, rulesPcRoot)
  const r2 = runSemgrepIfAvailable(semgrepInfo.bin, bootRoot, rulesBootRoot)
  semgrepCliRan = r1.ran && r2.ran
  semgrepCliFailed = Boolean(r1.failed || r2.failed)
  if (r1.error) semgrepErrors.push(`pc: ${r1.error}`)
  if (r2.error) semgrepErrors.push(`boot: ${r2.error}`)
  for (const f of [...r1.findings, ...r2.findings]) {
    if (
      !sastFindings.some(
        (x) =>
          (f.rule === x.rule || f.rule.endsWith(`.${x.rule}`)) &&
          x.file.endsWith(f.file) &&
          x.line === f.line
      )
    ) {
      sastFindings.push(f)
    }
  }
}

// Negative-example canary self-test (assemble synthetic token at runtime so static secret scanners do not false-positive on the test fixture)
const syntheticToken = ['ghp', '_'].join('') + '1'.repeat(36)
const tsCanary = scanSastSource(
  'canary.ts',
  `const url = "http://x"; eval("1"); el.innerHTML = bad; document.write(x); const k = "${syntheticToken}";`,
  'ts'
)
const vueCanary = scanSastSource(
  'canary.vue',
  `<template><div v-html="rawUserInput"></div></template>`,
  'ts'
)
const javaCanary = scanSastSource(
  'mugsun-boot/src/main/java/com/mugsun/boot/auth/Canary.java',
  `new ObjectInputStream(in); Runtime.getRuntime().exec(cmd); new ObjectMapper();`,
  'java'
)
const canaryVerified = tsCanary.length >= 4 && vueCanary.length >= 1 && javaCanary.length >= 3

const filesScanned = pcTsFiles.length + bootJavaFiles.length
const ok =
  trivySummary.executed &&
  trivySummary.secrets_count === 0 &&
  trivySummary.misconfig_high_critical_count === 0 &&
  trivySummary.unique_critical_cves === 0 &&
  !semgrepCliFailed &&
  canaryVerified &&
  sastFindings.length === 0

const report = {
  generated_at: new Date().toISOString(),
  sample_count: filesScanned + (trivySummary.executed ? 2 : 0),
  canary_verified: canaryVerified,
  trivy: trivySummary,
  sast: {
    engine: semgrepCliRan ? `semgrep(${semgrepInfo.version})+mirror` : 'semgrep-rules-mirror',
    semgrep_cli_ran: semgrepCliRan,
    semgrep_cli_failed: semgrepCliFailed,
    semgrep_errors: semgrepErrors,
    files_scanned: filesScanned,
    errors_count: sastFindings.length,
    findings: sastFindings
  },
  ok
}

if (outPath) {
  fs.mkdirSync(path.dirname(path.resolve(outPath)), { recursive: true })
  fs.writeFileSync(outPath, JSON.stringify(report, null, 2))
}

console.log(
  `[SEC-SCAN] trivy=${trivySummary.executed}(${trivySummary.version || 'N/A'}) secrets=${trivySummary.secrets_count} misconfig=${trivySummary.misconfig_high_critical_count} crit_cve=${trivySummary.unique_critical_cves} high_cve=${trivySummary.unique_high_cves} | sast_files=${filesScanned} sast_err=${sastFindings.length} canary=${canaryVerified} ok=${ok}`
)
if (trivySummary.errors?.length)
  console.error('[SEC-SCAN] Trivy errors:', JSON.stringify(trivySummary.errors, null, 2))
if (sastFindings.length)
  console.error('[SEC-SCAN] SAST findings:', JSON.stringify(sastFindings, null, 2))
if (trivySummary.misconfigs.length)
  console.error('[SEC-SCAN] Trivy misconfigs:', JSON.stringify(trivySummary.misconfigs, null, 2))
if (trivySummary.secrets.length)
  console.error('[SEC-SCAN] Trivy secrets:', JSON.stringify(trivySummary.secrets, null, 2))
if (!ok) process.exit(1)
