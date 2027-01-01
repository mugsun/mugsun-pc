#!/usr/bin/env node
/**
 * 构建期 AST 野生按钮与错标扫描器（check-wild-buttons-ast.mjs）
 *
 * 使用 @vue/compiler-sfc 解析 Vue SFC <template> AST 与 <script>/<script setup>，
 * 并同步扫描 src/views 与 modules 下所有 .ts 渲染辅助文件（如 row-actions.ts / *Columns.ts）：
 *  1. 扫描所有 <el-button> / <ElButton> / <ArtButtonTable> 及其动态绑定与 h(...) 渲染调用；
 *  2. 严格校验 data-gate-action 白名单值（create/edit/delete/query/toggle/export/import/submit/special）；
 *  3. 严禁给带权限码（v-perm / hasPerm）的按钮标 data-gate-ignore="shell"；
 *  4. 严禁将破坏性权限（remove/delete/reset/kick/unlock/clear 等）降级错标（含动态绑定）；
 *  5. 内置反例金丝雀自检（嵌套插槽 + 动态绑定错标 + 权限按钮偷标 shell + .ts 野生 h()）。
 *
 * 用法：node scripts/gate/check-wild-buttons-ast.mjs [--out <json>]
 */
import fs from 'node:fs'
import path from 'node:path'
import { fileURLToPath } from 'node:url'
import { parse } from '@vue/compiler-sfc'

const TABLE_TYPE_TO_ACTION = {
  add: 'create',
  edit: 'edit',
  delete: 'delete',
  view: 'query',
  more: 'query'
}

const VALID_ACTIONS = new Set([
  'create',
  'edit',
  'delete',
  'query',
  'toggle',
  'export',
  'import',
  'submit',
  'special'
])

const DESTRUCTIVE_PERM_RE =
  /:(remove|delete|reset|kick|unlock|clear|clean|cancel|revoke|purge|drop|terminate|force|rollback|ban|disable|stop|reject|withdraw|unbind)\b/i

function checkMislabel(perm, action, isDynamicExpr = false) {
  if (!isDynamicExpr && action && !VALID_ACTIONS.has(action)) {
    return `ACTION_MISLABEL_TAMPER: 非法 data-gate-action="${action}"，仅允许 ${Array.from(VALID_ACTIONS).join('/')}`
  }
  // 动态表达式也必须验证三元分支（? 之后）字符串字面量，防止 :data-gate-action="x ? 'bogus' : 'edit'" 绕过白名单
  if (isDynamicExpr && action) {
    const qIdx = action.indexOf('?')
    const branchExpr = qIdx >= 0 ? action.slice(qIdx + 1) : action
    const literals = Array.from(branchExpr.matchAll(/['"]([a-zA-Z0-9_-]+)['"]/g)).map((m) => m[1])
    if (literals.length > 0) {
      const invalid = literals.filter((v) => !VALID_ACTIONS.has(v))
      if (invalid.length > 0) {
        return `ACTION_MISLABEL_TAMPER: 动态 data-gate-action 包含非法值 ${invalid.join(',')}，仅允许 ${Array.from(VALID_ACTIONS).join('/')}`
      }
    }
  }
  if (DESTRUCTIVE_PERM_RE.test(perm)) {
    if (isDynamicExpr || action !== 'delete') {
      return `ACTION_MISLABEL_TAMPER: 破坏性权限 ${perm} 必须静态标为 delete，禁止标为 ${action}`
    }
  }
  return null
}

function extractBalancedObject(src, openBraceIdx) {
  let depth = 0
  let inStr = null
  let escaped = false
  for (let i = openBraceIdx; i < src.length; i++) {
    const ch = src[i]
    if (escaped) {
      escaped = false
      continue
    }
    if (inStr) {
      if (ch === '\\') escaped = true
      else if (ch === inStr) inStr = null
      continue
    }
    if (ch === '"' || ch === "'" || ch === '`') {
      inStr = ch
      continue
    }
    if (ch === '{') depth++
    else if (ch === '}') {
      depth--
      if (depth === 0) return src.slice(openBraceIdx, i + 1)
    }
  }
  return src.slice(openBraceIdx)
}

function walkTemplateAst(node, visitor) {
  if (!node) return
  visitor(node)
  if (Array.isArray(node.children)) {
    for (const child of node.children) walkTemplateAst(child, visitor)
  }
  if (Array.isArray(node.branches)) {
    for (const br of node.branches) walkTemplateAst(br, visitor)
  }
}

function scanScriptForHButtons(fileLabel, scriptContent, lineOffset) {
  let inspectedButtons = 0
  const wildButtons = []
  const mislabels = []

  const hCallRe = /h\(\s*(ElButton|ArtButtonTable)\s*,\s*\{/g
  let hm
  while ((hm = hCallRe.exec(scriptContent)) !== null) {
    const comp = hm[1]
    const openBraceIdx = hm.index + hm[0].length - 1
    const objBody = extractBalancedObject(scriptContent, openBraceIdx)
    if (!/\bonClick\b/.test(objBody)) continue
    inspectedButtons++
    const lineNo = lineOffset + scriptContent.slice(0, hm.index).split('\n').length
    const isTableWithType = comp === 'ArtButtonTable' && /\b(?:type|gateAction)\s*:/.test(objBody)
    const actionMatch = objBody.match(/['"]data-gate-action['"]\s*:\s*['"]([a-z-]+)['"]/)
    const tableTypeMatch =
      comp === 'ArtButtonTable'
        ? objBody.match(/\b(?:gateAction|type)\s*:\s*['"]([a-z-]+)['"]/)
        : null
    const rawTableVal = tableTypeMatch?.[1] || ''
    const mappedTableVal = TABLE_TYPE_TO_ACTION[rawTableVal] || rawTableVal
    const effectiveAction = actionMatch?.[1] || mappedTableVal || ''
    const isShell = /['"]data-gate-ignore['"]\s*:\s*['"]shell['"]/.test(objBody)
    const lookbackRaw = scriptContent.slice(Math.max(0, hm.index - 220), hm.index)
    const branchCut = Math.max(
      lookbackRaw.lastIndexOf(': null'),
      lookbackRaw.lastIndexOf('),'),
      lookbackRaw.lastIndexOf(';')
    )
    const lookback = branchCut >= 0 ? lookbackRaw.slice(branchCut + 1) : lookbackRaw
    const permMatches = Array.from(lookback.matchAll(/hasPerm\(\s*['"]([^'"]+)['"]\s*\)/g))
    const permMatch = permMatches.length > 0 ? permMatches[permMatches.length - 1] : null

    if (permMatch && isShell) {
      mislabels.push({
        file: fileLabel,
        line: lineNo,
        perm: permMatch[1],
        action: 'ignore:shell',
        reason: `ACTION_MISLABEL_TAMPER: h(${comp}) 带权限码 ${permMatch[1]} 严禁标为 ignore:shell`
      })
    }
    if (!actionMatch && !isTableWithType && !isShell) {
      wildButtons.push({
        file: fileLabel,
        line: lineNo,
        kind: `h(${comp})`,
        snippet: objBody.replace(/\s+/g, ' ').slice(0, 120)
      })
    }
    if (effectiveAction) {
      const err = checkMislabel(permMatch?.[1] || '', effectiveAction, false)
      if (err) {
        mislabels.push({
          file: fileLabel,
          line: lineNo,
          perm: permMatch?.[1] || '',
          action: effectiveAction,
          reason: err
        })
      }
    }
  }

  return { inspectedButtons, wildButtons, mislabels }
}

export function scanVueSource(fileLabel, content) {
  let inspectedButtons = 0
  const wildButtons = []
  const mislabels = []

  const { descriptor } = parse(content, { filename: fileLabel })

  // 1) 模板层（真实 AST，完整穿透 <template #footer> / <template #left> 等嵌套插槽）
  if (descriptor.template?.ast) {
    walkTemplateAst(descriptor.template.ast, (node) => {
      if (node.type !== 1) return
      const tag = node.tag
      if (
        tag !== 'el-button' &&
        tag !== 'ElButton' &&
        tag !== 'ArtButtonTable' &&
        tag !== 'art-button-table'
      ) {
        return
      }
      inspectedButtons++
      const lineNo = node.loc?.start?.line || 0
      const props = node.props || []
      let actionVal = ''
      let isDynamicAction = false
      let isIgnoredShell = false
      let permVal = ''
      let tableHasType = false

      for (const p of props) {
        if (p.type === 6) {
          if (p.name === 'data-gate-action') actionVal = p.value?.content || ''
          if (p.name === 'data-gate-ignore' && p.value?.content === 'shell') isIgnoredShell = true
          if (
            (tag === 'ArtButtonTable' || tag === 'art-button-table') &&
            (p.name === 'type' || p.name === 'gateAction' || p.name === 'gate-action')
          ) {
            tableHasType = true
          }
        } else if (p.type === 7) {
          if (p.name === 'bind' && p.arg?.content === 'data-gate-action') {
            const expr = (p.exp?.content || '').trim()
            const lit = expr.match(/^['"]([a-z-]+)['"]$/)
            if (lit) {
              actionVal = lit[1]
            } else {
              actionVal = expr || 'dynamic'
              isDynamicAction = true
            }
          }
          if (p.name === 'bind' && p.arg?.content === 'data-gate-ignore') {
            if ((p.exp?.content || '').includes('shell')) isIgnoredShell = true
          }
          if (
            (tag === 'ArtButtonTable' || tag === 'art-button-table') &&
            p.name === 'bind' &&
            (p.arg?.content === 'type' ||
              p.arg?.content === 'gateAction' ||
              p.arg?.content === 'gate-action')
          ) {
            tableHasType = true
          }
          if (p.name === 'perm' || p.name === 'auth') {
            const m = (p.exp?.content || '').match(/['"]([^'"]+)['"]/)
            if (m) permVal = m[1]
          }
        }
      }

      if (permVal && isIgnoredShell) {
        mislabels.push({
          file: fileLabel,
          line: lineNo,
          perm: permVal,
          action: 'ignore:shell',
          reason: `ACTION_MISLABEL_TAMPER: 带权限码 ${permVal} 的按钮严禁标为 data-gate-ignore="shell"`
        })
      }
      if (!actionVal && !tableHasType && !isIgnoredShell) {
        wildButtons.push({
          file: fileLabel,
          line: lineNo,
          kind: `<${tag}>`,
          snippet: (node.loc?.source || '').replace(/\s+/g, ' ').slice(0, 120)
        })
      }
      if (actionVal) {
        const err = checkMislabel(permVal, actionVal, isDynamicAction)
        if (err) {
          mislabels.push({
            file: fileLabel,
            line: lineNo,
            perm: permVal,
            action: actionVal,
            reason: err
          })
        }
      }
    })
  }

  // 2) 脚本层：同时扫描 <script> 与 <script setup>
  for (const block of [descriptor.script, descriptor.scriptSetup]) {
    if (!block?.content) continue
    const startLine = (block.loc?.start?.line || 1) - 1
    const r = scanScriptForHButtons(fileLabel, block.content, startLine)
    inspectedButtons += r.inspectedButtons
    wildButtons.push(...r.wildButtons)
    mislabels.push(...r.mislabels)
  }

  return { inspectedButtons, wildButtons, mislabels }
}

function walkSourceFiles(dir) {
  const out = []
  if (!fs.existsSync(dir)) return out
  for (const entry of fs.readdirSync(dir, { withFileTypes: true })) {
    if (entry.name === 'node_modules' || entry.name === 'dist' || entry.name === '.git') continue
    const full = path.join(dir, entry.name)
    if (entry.isDirectory()) out.push(...walkSourceFiles(full))
    else if (entry.name.endsWith('.vue') || entry.name.endsWith('.ts')) out.push(full)
  }
  return out
}

// ---------- CLI ----------
// 单个 SFC 可复用上面的扫描函数。命令行仍执行全站样本量检查和反例自检。
if (process.argv[1] && fs.realpathSync(process.argv[1]) === fileURLToPath(import.meta.url)) {
  runCli()
}

function runCli() {
  const args = process.argv.slice(2)
  const getArg = (flag, fallback) => {
    const i = args.indexOf(flag)
    return i >= 0 && args[i + 1] !== undefined ? args[i + 1] : fallback
  }

  const pcRoot = path.resolve(getArg('--pc', process.cwd()))
  const outPath = getArg('--out', '')

  // 全站硬门禁：扫描 src/views 与 modules 下全部 .vue 与 .ts 渲染辅助文件
  const targetFiles = [
    ...walkSourceFiles(path.join(pcRoot, 'src/views')),
    ...walkSourceFiles(path.join(pcRoot, 'modules'))
  ]
    .map((abs) => path.relative(pcRoot, abs))
    .sort()

  let totalInspected = 0
  const allWild = []
  const allMislabels = []
  const perFile = []

  for (const rel of targetFiles) {
    const abs = path.resolve(pcRoot, rel)
    if (!fs.existsSync(abs)) continue
    const src = fs.readFileSync(abs, 'utf8')
    const res = rel.endsWith('.vue') ? scanVueSource(rel, src) : scanScriptForHButtons(rel, src, 0)
    totalInspected += res.inspectedButtons
    allWild.push(...res.wildButtons)
    allMislabels.push(...res.mislabels)
    perFile.push({
      file: rel,
      inspected: res.inspectedButtons,
      wild: res.wildButtons.length,
      mislabels: res.mislabels.length
    })
  }

  // 内置反例金丝雀自检（嵌套插槽 + 动态绑定错标 + 权限按钮偷标 shell + .ts 野生 h()）
  const canarySrc = `<template>
    <div>
      <template #left><ElButton v-perm="'sys:user:remove'" :data-gate-action="isBad ? 'query' : 'edit'" @click="del">错标删除</ElButton></template>
      <template #footer>
        <ElButton v-perm="'sys:user:add'" data-gate-ignore="shell" @click="sneak">偷逃权限按钮</ElButton>
        <ElButton @click="rogue">嵌套弹窗野生按钮</ElButton>
      </template>
    </div>
  </template>`
  const canaryRes = scanVueSource('canary.vue', canarySrc)
  const canaryTsRes = scanScriptForHButtons(
    'canary.ts',
    `h(ElButton, { onClick: () => run() }, () => 'wild')`,
    0
  )
  const canaryVerified =
    canaryRes.inspectedButtons === 3 &&
    canaryRes.mislabels.length === 2 &&
    canaryRes.wildButtons.length === 1 &&
    canaryTsRes.wildButtons.length === 1

  const minRequiredSamples = 500
  const ok =
    canaryVerified &&
    totalInspected >= minRequiredSamples &&
    allWild.length === 0 &&
    allMislabels.length === 0

  const report = {
    generated_at: new Date().toISOString(),
    scope: 'full-site',
    canary_verified: canaryVerified,
    sample_count: totalInspected,
    files_scanned_count: perFile.length,
    files_scanned: perFile.filter((f) => f.inspected > 0 || f.wild > 0 || f.mislabels > 0),
    wild_buttons_count: allWild.length,
    mislabels_count: allMislabels.length,
    wild_buttons: allWild,
    mislabels: allMislabels,
    ok
  }

  if (outPath) {
    fs.mkdirSync(path.dirname(path.resolve(outPath)), { recursive: true })
    fs.writeFileSync(outPath, JSON.stringify(report, null, 2))
  }

  console.log(
    `[AST-GATE] files=${perFile.length} inspected=${totalInspected} wild=${allWild.length} mislabels=${allMislabels.length} canary=${canaryVerified} ok=${ok}`
  )
  if (allWild.length) console.error('[AST-GATE] 野生按钮:', JSON.stringify(allWild, null, 2))
  if (allMislabels.length)
    console.error('[AST-GATE] 错标作弊:', JSON.stringify(allMislabels, null, 2))
  if (!ok) process.exit(1)
}
