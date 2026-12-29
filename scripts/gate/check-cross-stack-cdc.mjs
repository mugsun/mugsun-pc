#!/usr/bin/env node
/**
 * 跨仓消费者驱动契约门禁（Cross-Stack CDC Validator）
 *
 * 检查内容：
 *  1. 权限码子集对齐：mugsun-pc 全仓 v-perm / hasPerm / v-auth / hasAuth 使用的权限码，
 *     必须 100% 存在于 mugsun-boot（@SaCheckPermission / StpUtil.*Permission / *Constants.PERM_* / Flyway SQL sys_menu.perms）；
 *  2. 离线图标对齐：校验 offline-icons.json 覆盖后端迁移菜单图标；
 *  3. 实时 OpenAPI 端点对齐（后端在线时可选核查 /v3/api-docs）；
 *  4. 内置反例金丝雀自检（注入虚假权限码 sys:canary:nonexistent_perm 必须被检出），证明守卫未空转。
 *
 * 用法：node scripts/gate/check-cross-stack-cdc.mjs --boot ../mugsun-boot --out <json>
 */
import fs from 'node:fs'
import path from 'node:path'

function walkFiles(dir, exts) {
  const out = []
  if (!fs.existsSync(dir)) return out
  for (const entry of fs.readdirSync(dir, { withFileTypes: true })) {
    if (
      entry.name === 'node_modules' ||
      entry.name === 'target' ||
      entry.name === 'dist' ||
      entry.name === '.git'
    ) {
      continue
    }
    const full = path.join(dir, entry.name)
    if (entry.isDirectory()) {
      out.push(...walkFiles(full, exts))
    } else if (exts.some((ext) => entry.name.endsWith(ext))) {
      out.push(full)
    }
  }
  return out
}

function collectPcPermissions(pcRoot, { includeCloud = true } = {}) {
  const found = new Map() // perm -> [{file, line}]
  const dirs = [path.join(pcRoot, 'src'), path.join(pcRoot, 'modules')]
  const files = dirs
    .flatMap((d) => walkFiles(d, ['.vue', '.ts']))
    .filter((f) => {
      if (includeCloud) return true
      const rel = path.relative(pcRoot, f).replace(/\\/g, '/')
      return !rel.startsWith('modules/cloud/')
    })

  const patterns = [
    /v-(?:perm|auth)\s*=\s*"'([a-zA-Z0-9:_-]+)'"/g,
    /v-(?:perm|auth)\s*=\s*'\s*"([a-zA-Z0-9:_-]+)"\s*'/g,
    /\b(?:hasPerm|hasAuth)\(\s*['"]([a-zA-Z0-9:_-]+)['"]\s*\)/g
  ]

  for (const file of files) {
    const rel = path.relative(pcRoot, file)
    const lines = fs.readFileSync(file, 'utf8').split('\n')
    lines.forEach((line, idx) => {
      for (const re of patterns) {
        re.lastIndex = 0
        let m
        while ((m = re.exec(line)) !== null) {
          const perm = m[1]
          // 只统计包含冒号的真实权限码（排除 v-auth="'add'" 这类组件演示短串）
          if (!perm.includes(':')) continue
          if (!found.has(perm)) found.set(perm, [])
          found.get(perm).push({ file: rel, line: idx + 1 })
        }
      }
    })
  }
  return found
}

function collectBootPermissions(bootRoot) {
  const perms = new Set()
  const javaFiles = walkFiles(bootRoot, ['.java']).filter((f) =>
    f.includes(`${path.sep}src${path.sep}main${path.sep}java${path.sep}`)
  )
  const sqlFiles = walkFiles(bootRoot, ['.sql']).filter((f) => f.includes('migration'))

  const javaPatterns = [
    /@(?:[a-zA-Z0-9_.]+\.)?SaCheckPermission\((?:value\s*=\s*)?(?:\{([^}]+)\}|"([^"]+)")/g,
    /StpUtil\.(?:checkPermission|hasPermission|checkPermissionOr|hasPermissionOr)\(([^)]+)\)/g,
    /PERM_[A-Z0-9_]+\s*=\s*"([a-zA-Z0-9:_-]+)"/g
  ]

  for (const file of javaFiles) {
    const content = fs.readFileSync(file, 'utf8')
    for (const re of javaPatterns) {
      re.lastIndex = 0
      let m
      while ((m = re.exec(content)) !== null) {
        const chunk = m[1] || m[2] || ''
        for (const sm of chunk.matchAll(/["']([a-zA-Z0-9:_-]+:[a-zA-Z0-9:_-]+)["']/g)) {
          perms.add(sm[1])
        }
        if (chunk.includes(':') && !chunk.includes('"') && !chunk.includes("'")) {
          perms.add(chunk.trim())
        }
      }
    }
  }

  for (const file of sqlFiles) {
    const content = fs.readFileSync(file, 'utf8')
    for (const m of content.matchAll(/'([a-z]+:[a-z0-9-]+:[a-z0-9:-]+)'/g)) {
      perms.add(m[1])
    }
  }

  return perms
}

function evaluatePermissionSubset(pcPermMap, bootPerms) {
  const missing = []
  let matched = 0
  for (const [perm, locations] of pcPermMap.entries()) {
    if (bootPerms.has(perm)) {
      matched++
    } else {
      missing.push({ perm, count: locations.length, sample: locations.slice(0, 3) })
    }
  }
  return { total: pcPermMap.size, matched, missing }
}

function checkOfflineIcons(pcRoot, bootRoot) {
  const iconJsonPath = path.join(pcRoot, 'src/assets/icons/offline-icons.json')
  if (!fs.existsSync(iconJsonPath)) {
    return { ok: false, total_boot_icons: 0, missing: ['offline-icons.json missing'] }
  }
  const bundle = JSON.parse(fs.readFileSync(iconJsonPath, 'utf8'))
  const available = new Set()
  const collections = Array.isArray(bundle) ? bundle : [bundle]
  for (const col of collections) {
    if (col?.prefix && col?.icons) {
      for (const name of Object.keys(col.icons)) {
        available.add(`${col.prefix}:${name}`)
      }
    }
  }

  const sqlFiles = walkFiles(bootRoot, ['.sql']).filter((f) => f.includes('migration'))
  const bootIcons = new Set()
  for (const file of sqlFiles) {
    const content = fs.readFileSync(file, 'utf8')
    for (const m of content.matchAll(/'((?:ri|ep|mdi|carbon|lucide|solar|tabler):[a-z0-9-]+)'/g)) {
      bootIcons.add(m[1])
    }
  }

  const missing = [...bootIcons].filter((icon) => !available.has(icon)).sort()
  return {
    ok: missing.length === 0 && bootIcons.size > 0,
    total_boot_icons: bootIcons.size,
    available_count: available.size,
    missing
  }
}

async function checkLiveOpenApi(baseUrl) {
  if (!baseUrl) return { checked: false, ok: false, paths_count: 0, note: 'live openapi skipped' }
  try {
    const res = await fetch(`${baseUrl}/v3/api-docs`, { signal: AbortSignal.timeout(5000) })
    if (!res.ok) {
      return { checked: true, ok: false, paths_count: 0, note: `HTTP ${res.status}` }
    }
    const doc = await res.json()
    const paths = Object.keys(doc?.paths || {})
    return { checked: true, ok: paths.length >= 100, paths_count: paths.length }
  } catch (err) {
    return { checked: false, ok: false, paths_count: 0, note: String(err?.message || err) }
  }
}

// ---------- CLI ----------
const args = process.argv.slice(2)
const getArg = (flag, fallback) => {
  const i = args.indexOf(flag)
  return i >= 0 && args[i + 1] !== undefined ? args[i + 1] : fallback
}

const pcRoot = path.resolve(getArg('--pc', process.cwd()))
const bootRoot = path.resolve(getArg('--boot', path.resolve(pcRoot, '../mugsun-boot')))
const cloudRootArg = getArg('--cloud', path.resolve(pcRoot, '../mugsun-cloud'))
const hasCloudRepo = Boolean(cloudRootArg) && fs.existsSync(cloudRootArg)
const outPath = getArg('--out', '')
const skipOpenApi = args.includes('--skip-openapi')
const apiBase = skipOpenApi
  ? ''
  : getArg('--api-base', process.env.PROBE_BASE || 'http://localhost:8080')

const pcPerms = collectPcPermissions(pcRoot, { includeCloud: hasCloudRepo })
const bootPerms = collectBootPermissions(bootRoot)
if (hasCloudRepo) {
  for (const p of collectBootPermissions(cloudRootArg)) bootPerms.add(p)
}
const permResult = evaluatePermissionSubset(pcPerms, bootPerms)
const iconResult = checkOfflineIcons(pcRoot, bootRoot)
const openApiResult = await checkLiveOpenApi(apiBase)

// 反例金丝雀自检：故意注入 1 个不存在的权限码，校验评估函数必能拦截
const canaryMap = new Map(pcPerms)
canaryMap.set('sys:canary:nonexistent_perm', [{ file: 'canary.vue', line: 1 }])
const canaryEval = evaluatePermissionSubset(canaryMap, bootPerms)
const canaryVerified = canaryEval.missing.some((x) => x.perm === 'sys:canary:nonexistent_perm')

const ok =
  canaryVerified &&
  permResult.total >= 50 &&
  permResult.missing.length === 0 &&
  iconResult.ok &&
  (!apiBase || openApiResult.ok)

const report = {
  generated_at: new Date().toISOString(),
  pc_root: pcRoot,
  boot_root: bootRoot,
  canary_verified: canaryVerified,
  sample_count: permResult.total + iconResult.total_boot_icons,
  permissions: {
    pc_unique_count: permResult.total,
    boot_known_count: bootPerms.size,
    matched_count: permResult.matched,
    missing_count: permResult.missing.length,
    missing: permResult.missing
  },
  offline_icons: iconResult,
  live_openapi: openApiResult,
  ok
}

if (outPath) {
  fs.mkdirSync(path.dirname(path.resolve(outPath)), { recursive: true })
  fs.writeFileSync(outPath, JSON.stringify(report, null, 2))
}

console.log(
  `[CDC] perms=${permResult.matched}/${permResult.total} missing=${permResult.missing.length} | icons=${iconResult.total_boot_icons} missing=${iconResult.missing.length} | openapi=${openApiResult.paths_count} | canary=${canaryVerified} | ok=${ok}`
)
if (permResult.missing.length > 0) {
  console.error('[CDC] 缺失的跨仓权限码:', JSON.stringify(permResult.missing.slice(0, 15), null, 2))
}
if (iconResult.missing.length > 0) {
  console.error('[CDC] 缺失的离线图标:', iconResult.missing.slice(0, 15))
}
if (!ok) process.exit(1)
